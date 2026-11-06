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
import { Modal, Platform, StyleSheet, useColorScheme, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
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
import { CloseButton } from './CloseButton'
import {
  BACKGROUND_COLORS,
  CLOSE_BUTTON_DELAY_MS,
  CLOSE_GRACE_MS,
  LINK_LOAD_TIMEOUT_MS,
  LOADER_DELAY_MS
} from './constants'
import { openExternally } from './external'
import { Loader } from './Loader'
import { decideNavigation, decideNewWindow, isForeignTopFrameDocument } from './navigation'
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
  stopLoading: () => void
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
    const [showLoader, setShowLoader] = useState(false)
    // Covers the WebView while a foreign top-frame document is being sent back.
    const [ejecting, setEjecting] = useState(false)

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
    // Set when the current top-frame document failed after Link loaded. That
    // error page is same-origin but has no Link close control, so the native
    // close must stay until the next navigation starts.
    const navigationFailedRef = useRef(false)
    // Set while a foreign top-frame document is being sent back to Link, so the
    // repeated events for that one navigation do not call `goBack` twice.
    const ejectingRef = useRef(false)
    // Set when a session ends while `visible` is still true, so Link does not
    // reopen until the host sets `visible` to false and back.
    const awaitingHideRef = useRef(false)
    // Set when the host hides Link during the current session. A session that
    // ends after the host hid it and showed it again must not wait for a hide.
    const hiddenByHostRef = useRef(false)
    const loadTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const graceTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const closeButtonTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const loaderTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

    const trimmedToken = typeof token === 'string' ? token.trim() : ''
    const trimmedClientId = typeof clientId === 'string' ? clientId.trim() : ''

    const clearTimers = useCallback(() => {
      clearTimeout(loadTimerRef.current)
      clearTimeout(graceTimerRef.current)
      clearTimeout(closeButtonTimerRef.current)
      clearTimeout(loaderTimerRef.current)
      loadTimerRef.current = undefined
      graceTimerRef.current = undefined
      closeButtonTimerRef.current = undefined
      loaderTimerRef.current = undefined
    }, [])

    const finish = useCallback(
      (outcome: Outcome) => {
        if (doneRef.current || !sessionRef.current) {
          return
        }
        doneRef.current = true
        clearTimers()
        sessionRef.current = null
        awaitingHideRef.current = visibleRef.current && !hiddenByHostRef.current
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
      // The host asked to close, so a slow load must not turn it into an error.
      clearTimeout(loadTimerRef.current)
      loadTimerRef.current = undefined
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
        hiddenByHostRef.current = true
        requestClose()
        return
      }
      if (session || sessionRef.current || awaitingHideRef.current) {
        return
      }
      // A misconfigured integration is reported, not thrown: a render-time throw
      // would take down the host app.
      const missing = !trimmedToken ? 'token' : !trimmedClientId ? 'clientId' : null
      if (missing) {
        awaitingHideRef.current = true
        propsRef.current.onError?.({ code: 'load-error', message: `${missing} is required.` })
        return
      }
      const { href, origin } = buildLinkUrl(
        trimmedToken,
        trimmedClientId,
        options ?? {},
        colorScheme
      )
      const theme = options?.theme ?? 'system'
      const next: Session = {
        id: nextSessionId++,
        href,
        origin,
        dark: theme === 'dark' || (theme === 'system' && colorScheme === 'dark')
      }
      doneRef.current = false
      closingRef.current = false
      hiddenByHostRef.current = false
      loadedRef.current = false
      canGoBackRef.current = false
      navigationFailedRef.current = false
      ejectingRef.current = false
      sessionRef.current = next
      setShowCloseButton(false)
      setShowLoader(false)
      setEjecting(false)
      setSession(next)
      closeButtonTimerRef.current = setTimeout(
        () => setShowCloseButton(true),
        CLOSE_BUTTON_DELAY_MS
      )
      loaderTimerRef.current = setTimeout(() => setShowLoader(true), LOADER_DELAY_MS)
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
    }, [
      visible,
      session,
      trimmedToken,
      trimmedClientId,
      options,
      colorScheme,
      finish,
      requestClose
    ])

    // Unmount: tear down silently.
    useEffect(
      () => () => {
        doneRef.current = true
        sessionRef.current = null
        clearTimers()
      },
      [clearTimers]
    )

    // Once the host has asked to close, it was promised `onExit`. A WebView that
    // fails during the grace period can no longer answer, so end it right away.
    const fail = useCallback(
      (code: LinkError['code'], message: string) =>
        finish(
          closingRef.current
            ? { kind: 'exit', status: 'canceled' }
            : { kind: 'error', error: { code, message } }
        ),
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
          clearTimeout(loaderTimerRef.current)
          loadedRef.current = true
          navigationFailedRef.current = false
          setShowCloseButton(false)
          setShowLoader(false)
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
      const decision = decideNavigation(request.url, request.isTopFrame, current.origin)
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

    const onNavigationStateChange = useCallback(
      (navigation: WebViewNavigation) => {
        const current = sessionRef.current
        canGoBackRef.current = navigation.canGoBack
        if (!current) {
          return
        }
        // Second origin gate: Android never routes POST navigations through
        // onShouldStartLoadWithRequest, so a foreign page (e.g. a `target=_top`
        // form in an iframe) can commit in the main frame. Never leave it there.
        if (isForeignTopFrameDocument(navigation.url, current.origin)) {
          if (!ejectingRef.current) {
            ejectingRef.current = true
            setEjecting(true)
            setShowCloseButton(true)
            webViewRef.current?.stopLoading()
            if (navigation.canGoBack) {
              webViewRef.current?.goBack()
            } else {
              fail('session-interrupted', 'Link navigated to a page outside its origin.')
            }
          }
          return
        }
        if (ejectingRef.current) {
          ejectingRef.current = false
          setEjecting(false)
        }
        if (loadedRef.current) {
          // Link draws its own close; the native one is only needed on an error page.
          setShowCloseButton(navigationFailedRef.current)
        }
      },
      [fail]
    )

    // Android back: WebView history first, then close. While a foreign document is
    // being sent back, a second `goBack` would skip past Link, so close instead.
    const onRequestClose = useCallback(() => {
      if (canGoBackRef.current && !closingRef.current && !ejectingRef.current) {
        webViewRef.current?.goBack()
      } else {
        requestClose()
      }
    }, [requestClose])

    // A new top-frame navigation replaces any failed document.
    const onLoadStart = useCallback(() => {
      navigationFailedRef.current = false
    }, [])
    const onLoad = useCallback(() => clearTimeout(loadTimerRef.current), [])
    // Before Link has loaded, a failed page means Link could not be shown. After
    // that, a failed navigation must not discard a session the user may be
    // halfway through: surface the native close button instead.
    const onLoadFailed = useCallback(() => {
      if (loadedRef.current && !closingRef.current) {
        navigationFailedRef.current = true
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

    return (
      <Modal
        visible
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={onRequestClose}
      >
        {/* A Modal is a separate native view hierarchy on iOS, so the app-root
            provider never reaches it. Without one here the SafeAreaView reads its
            insets once on mount and never follows rotation or inset changes. */}
        <SafeAreaProvider>
          <SafeAreaView style={[styles.container, { backgroundColor }]}>
            {/* The overlays are positioned against this view, not the SafeAreaView:
                absolute children ignore its padding and would sit under the status bar. */}
            <View style={styles.content}>
              <WebView
                key={session.id}
                ref={webViewRef}
                testID="meshpay-link-webview"
                source={{ uri: session.href }}
                style={[styles.webView, { backgroundColor: webViewBackground(backgroundColor) }]}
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
                bounces={false}
                webviewDebuggingEnabled={__DEV__}
                onMessage={onMessage}
                onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
                onOpenWindow={onOpenWindow}
                onNavigationStateChange={onNavigationStateChange}
                onLoadStart={onLoadStart}
                onLoad={onLoad}
                onError={onLoadFailed}
                onHttpError={onLoadFailed}
                onContentProcessDidTerminate={onProcessGone}
                onRenderProcessGone={onProcessGone}
              />
              {ejecting ? (
                <View
                  testID="meshpay-link-shield"
                  style={[StyleSheet.absoluteFill, { backgroundColor }]}
                />
              ) : null}
              {showLoader ? <Loader color={foregroundColor} /> : null}
              {showCloseButton ? (
                <CloseButton color={foregroundColor} onPress={requestClose} />
              ) : null}
            </View>
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    )
  }
)

// An opaque background makes WKWebView paint white until Link's first paint, which
// hides the light close on the dark theme. Clear lets the container's colour show.
function webViewBackground(color: string) {
  return Platform.OS === 'ios' ? 'transparent' : color
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  content: {
    flex: 1
  },
  webView: {
    flex: 1
  }
})
