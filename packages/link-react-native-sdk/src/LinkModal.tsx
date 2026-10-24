import {
  type ComponentProps,
  type ComponentType,
  forwardRef,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from 'react'
import { Modal, Pressable, StyleSheet, useColorScheme, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { WebView as BaseWebView } from 'react-native-webview'
import type {
  ShouldStartLoadRequest,
  WebViewMessageEvent,
  WebViewNavigation,
  WebViewOpenWindowEvent
} from 'react-native-webview/lib/WebViewTypes'
import {
  buildCloseRequestedScript,
  buildDocumentStartScript,
  buildSdkSpecsScript,
  isFromLinkOrigin,
  parseLinkMessage
} from './bridge'
import {
  BACKGROUND_COLORS,
  CLOSE_BUTTON_DELAY_MS,
  CLOSE_GRACE_MS,
  LINK_LOAD_TIMEOUT_MS
} from './constants'
import { openExternally } from './external'
import { decideNavigation, decideNewWindow } from './navigation'
import { getOrigin } from './origin'
import type { LinkError, LinkExitStatus, LinkModalHandle, LinkModalProps } from './types'
import { buildLinkUrl } from './url'
import { sdkVersion } from './version'

type Session = {
  id: number
  href: string
  origin: string
  dark: boolean
}

type Outcome = { kind: 'exit'; status: LinkExitStatus } | { kind: 'error'; error: LinkError }

/** The WebView methods the SDK calls. */
type WebViewHandle = {
  injectJavaScript: (script: string) => void
  goBack: () => void
}

// The package's cross-platform typing is a plain FunctionComponent with no ref;
// the platform implementations forward one with these methods.
const WebView = BaseWebView as unknown as ComponentType<
  ComponentProps<typeof BaseWebView> & { ref?: Ref<WebViewHandle> }
>

const DOCUMENT_START_SCRIPT = buildDocumentStartScript(sdkVersion)

let nextSessionId = 1

/**
 * Opens the hosted Meshpay Link UI full screen in a WebView.
 *
 * Link opens when `visible` becomes `true`. Exactly one of `onExit` / `onError`
 * fires per session. After it fires, set `visible` to `false`; Link reopens only
 * on the next `false` → `true` change.
 *
 * Closing from the host (`visible` → `false`, or `ref.current.close()`) asks Link
 * to close gracefully, waits up to `CLOSE_GRACE_MS` for its answer, then tears
 * down and calls `onExit` with the status Link reported (or `canceled`). The
 * modal stays mounted during that wait so the request can reach Link.
 * Unmounting while open tears down silently, with no callback.
 */
export const LinkModal = forwardRef<LinkModalHandle, LinkModalProps>(
  function LinkModal(props, ref) {
    const { visible, token, clientId, options } = props
    const colorScheme = useColorScheme()

    const [session, setSession] = useState<Session | null>(null)
    const [showCloseButton, setShowCloseButton] = useState(false)

    const webViewRef = useRef<WebViewHandle>(null)
    const propsRef = useRef(props)
    propsRef.current = props
    const visibleRef = useRef(visible)
    visibleRef.current = visible
    const sessionRef = useRef<Session | null>(null)
    const doneRef = useRef(false)
    const closingRef = useRef(false)
    const loadedRef = useRef(false)
    const canGoBackRef = useRef(false)
    // Set when a session ends while `visible` is still true, so Link does not
    // reopen until the host sets `visible` to false and back.
    const awaitingHideRef = useRef(false)
    const loadTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const graceTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const closeButtonTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

    // Fail fast on a misconfigured integration: throws during render.
    if (visible) {
      buildLinkUrl(token, clientId, options ?? {}, colorScheme)
    }

    const clearTimers = useCallback(() => {
      clearTimeout(loadTimerRef.current)
      clearTimeout(graceTimerRef.current)
      clearTimeout(closeButtonTimerRef.current)
      loadTimerRef.current = undefined
      graceTimerRef.current = undefined
      closeButtonTimerRef.current = undefined
    }, [])

    const finish = useCallback(
      (outcome: Outcome) => {
        if (doneRef.current || !sessionRef.current) {
          return
        }
        doneRef.current = true
        clearTimers()
        sessionRef.current = null
        awaitingHideRef.current = visibleRef.current
        setSession(null)
        if (outcome.kind === 'exit') {
          propsRef.current.onExit?.({ status: outcome.status })
        } else {
          propsRef.current.onError?.(outcome.error)
        }
      },
      [clearTimers]
    )

    const requestClose = useCallback(() => {
      if (!sessionRef.current || doneRef.current || closingRef.current) {
        return
      }
      closingRef.current = true
      webViewRef.current?.injectJavaScript(buildCloseRequestedScript())
      graceTimerRef.current = setTimeout(
        () => finish({ kind: 'exit', status: 'canceled' }),
        CLOSE_GRACE_MS
      )
    }, [finish])

    useImperativeHandle(ref, () => ({ close: requestClose }), [requestClose])

    // Open a session when `visible` turns true; close it when it turns false.
    useEffect(() => {
      if (!visible) {
        awaitingHideRef.current = false
        requestClose()
        return
      }
      if (session || sessionRef.current || awaitingHideRef.current) {
        return
      }
      const { href, origin } = buildLinkUrl(token, clientId, options ?? {}, colorScheme)
      const theme = options?.theme ?? 'system'
      const next: Session = {
        id: nextSessionId++,
        href,
        origin,
        dark: theme === 'dark' || (theme === 'system' && colorScheme === 'dark')
      }
      doneRef.current = false
      closingRef.current = false
      loadedRef.current = false
      canGoBackRef.current = false
      sessionRef.current = next
      setShowCloseButton(false)
      setSession(next)
      closeButtonTimerRef.current = setTimeout(
        () => setShowCloseButton(true),
        CLOSE_BUTTON_DELAY_MS
      )
      loadTimerRef.current = setTimeout(
        () =>
          finish({
            kind: 'error',
            error: {
              code: 'load-timeout',
              message: `Link did not load within ${LINK_LOAD_TIMEOUT_MS}ms.`
            }
          }),
        LINK_LOAD_TIMEOUT_MS
      )
    }, [visible, session, token, clientId, options, colorScheme, finish, requestClose])

    // Unmount: tear down silently.
    useEffect(
      () => () => {
        doneRef.current = true
        sessionRef.current = null
        clearTimers()
      },
      [clearTimers]
    )

    const fail = useCallback(
      (code: LinkError['code'], message: string) =>
        finish({ kind: 'error', error: { code, message } }),
      [finish]
    )

    const onMessage = useCallback(
      (event: WebViewMessageEvent) => {
        const current = sessionRef.current
        if (!current || !isFromLinkOrigin(event.nativeEvent.url, current.origin)) {
          return
        }
        const message = parseLinkMessage(event.nativeEvent.data)
        if (message?.type === 'close') {
          finish({ kind: 'exit', status: message.status })
        } else if (message?.type === 'loaded') {
          clearTimeout(loadTimerRef.current)
          clearTimeout(closeButtonTimerRef.current)
          loadedRef.current = true
          setShowCloseButton(false)
          webViewRef.current?.injectJavaScript(buildSdkSpecsScript(sdkVersion))
        }
      },
      [finish]
    )

    const onShouldStartLoadWithRequest = useCallback((request: ShouldStartLoadRequest) => {
      const current = sessionRef.current
      if (!current) {
        return false
      }
      const decision = decideNavigation(request.url, request.isTopFrame ?? true, current.origin)
      if (decision.action === 'open-external') {
        openExternally(decision)
      }
      return decision.action === 'load'
    }, [])

    const onOpenWindow = useCallback((event: WebViewOpenWindowEvent) => {
      const decision = decideNewWindow(event.nativeEvent.targetUrl)
      if (decision.action === 'open-external') {
        openExternally(decision)
      }
    }, [])

    const onNavigationStateChange = useCallback((navigation: WebViewNavigation) => {
      const current = sessionRef.current
      canGoBackRef.current = navigation.canGoBack
      if (current && loadedRef.current) {
        // Link draws its own close; the native one is the way out everywhere else.
        setShowCloseButton(getOrigin(navigation.url) !== current.origin)
      }
    }, [])

    // Android back: WebView history first, then close.
    const onRequestClose = useCallback(() => {
      if (canGoBackRef.current && !closingRef.current) {
        webViewRef.current?.goBack()
      } else {
        requestClose()
      }
    }, [requestClose])

    const onLoad = useCallback(() => clearTimeout(loadTimerRef.current), [])
    // Before Link has loaded, a failed page means Link could not be shown. After
    // that, a failed navigation must not discard a session the user may be
    // halfway through: surface the native close button instead.
    const onLoadFailed = useCallback(() => {
      if (loadedRef.current) {
        setShowCloseButton(true)
      } else {
        fail('load-error', 'The Link page failed to load.')
      }
    }, [fail])
    const onProcessGone = useCallback(
      () => fail('session-interrupted', 'The Link WebView stopped and the session cannot resume.'),
      [fail]
    )

    if (!session) {
      return null
    }

    const backgroundColor = session.dark ? BACKGROUND_COLORS.dark : BACKGROUND_COLORS.light
    const foregroundColor = session.dark ? BACKGROUND_COLORS.light : BACKGROUND_COLORS.dark
    const closeTint = { backgroundColor: foregroundColor }

    return (
      <Modal
        visible
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={onRequestClose}
      >
        <SafeAreaView style={[styles.container, { backgroundColor }]}>
          <WebView
            key={session.id}
            ref={webViewRef}
            testID="meshpay-link-webview"
            source={{ uri: session.href }}
            style={[styles.webView, { backgroundColor }]}
            // Every URL reaches onShouldStartLoadWithRequest; the policy decides.
            // A narrower whitelist would let react-native-webview route the rest
            // through `Linking.canOpenURL`, which drops wallet deep links.
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            injectedJavaScriptBeforeContentLoaded={DOCUMENT_START_SCRIPT}
            injectedJavaScriptBeforeContentLoadedForMainFrameOnly
            setSupportMultipleWindows
            javaScriptCanOpenWindowsAutomatically
            allowFileAccess={false}
            mixedContentMode="never"
            incognito
            bounces={false}
            webviewDebuggingEnabled={__DEV__}
            onMessage={onMessage}
            onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
            onOpenWindow={onOpenWindow}
            onNavigationStateChange={onNavigationStateChange}
            onLoad={onLoad}
            onError={onLoadFailed}
            onHttpError={onLoadFailed}
            onContentProcessDidTerminate={onProcessGone}
            onRenderProcessGone={onProcessGone}
          />
          {showCloseButton ? (
            <Pressable
              testID="meshpay-link-close"
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={12}
              onPress={requestClose}
              style={styles.closeButton}
            >
              <View style={[styles.closeBackdrop, closeTint]} />
              <View style={[styles.closeLine, styles.closeLineDown, closeTint]} />
              <View style={[styles.closeLine, styles.closeLineUp, closeTint]} />
            </Pressable>
          ) : null}
        </SafeAreaView>
      </Modal>
    )
  }
)

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  webView: {
    flex: 1
  },
  closeButton: {
    position: 'absolute',
    top: 46,
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center'
  },
  // Tinted with the foreground colour so the circle reads on both themes.
  closeBackdrop: {
    ...StyleSheet.absoluteFill,
    opacity: 0.08
  },
  closeLine: {
    position: 'absolute',
    width: 16,
    height: 1,
    borderRadius: 1
  },
  closeLineDown: {
    transform: [{ rotate: '45deg' }]
  },
  closeLineUp: {
    transform: [{ rotate: '-45deg' }]
  }
})
