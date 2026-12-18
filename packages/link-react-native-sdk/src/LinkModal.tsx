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
  WebViewNavigationEvent,
  WebViewOpenWindowEvent
} from 'react-native-webview/lib/WebViewTypes'
import {
  buildCloseRequestedScript,
  buildDocumentStartScript,
  buildLivenessCheckScript,
  buildSdkSpecsScript,
  createNonce,
  parseLinkMessage
} from './bridge'
import { CloseButton } from './CloseButton'
import {
  BACK_EXIT_WINDOW_MS,
  BACKGROUND_COLORS,
  CLOSE_BUTTON_DELAY_MS,
  CLOSE_GRACE_MS,
  LINK_LOAD_TIMEOUT_MS,
  LOADER_DELAY_MS,
  MAX_EJECT_STEPS
} from './constants'
import { createExternalOpener } from './external'
import { Loader } from './Loader'
import {
  decideNavigation,
  decideNewWindow,
  isForeignTopFrameDocument,
  isFragmentNavigation,
  type NavigationDecision
} from './navigation'
import { isFromLinkOrigin } from './origin'
import { resolveNativeTheme } from './theme'
import type { LinkError, LinkExitSummary, LinkModalHandle, LinkModalProps } from './types'
import { buildLinkUrl } from './url'
import { sdkVersion } from './version'

type Session = {
  id: number
  href: string
  origin: string
  dark: boolean
  /** Secret that proves a message came from this session's Link document. */
  nonce: string
  /** Document-start script, kept the same for the whole session. */
  bridgeScript: string
}

type Outcome = { kind: 'exit'; summary: LinkExitSummary } | { kind: 'error'; error: LinkError }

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

let nextSessionId = 1

/**
 * Opens the hosted Mesh Link UI full screen in a WebView.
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

    // One opener per modal, so its rate limit is not shared between instances.
    const [openExternal] = useState(createExternalOpener)

    const webViewRef = useRef<WebViewHandle>(null)
    const propsRef = useRef(props)
    propsRef.current = props
    const visibleRef = useRef(visible)
    visibleRef.current = visible
    const sessionRef = useRef<Session | null>(null)
    const doneRef = useRef(false)
    const closingRef = useRef(false)
    // Link has loaded at least once in this session.
    const loadedRef = useRef(false)
    // `onLoad` has fired for this session; it fires once, on Link's first `loaded`.
    const loadReportedRef = useRef(false)
    // The current top-frame document is a Link that reported `loaded`. False from
    // the start of a new document until it proves itself, so the native close is
    // never hidden for a page that cannot answer (a PDF, a static file, an error).
    const liveRef = useRef(false)
    // Id of the newest liveness check. A reply to an older one is ignored.
    const checkIdRef = useRef(0)
    // The last top-frame URL seen, to tell a fragment change from a new document.
    const lastUrlRef = useRef<string | undefined>(undefined)
    const canGoBackRef = useRef(false)
    // When Android Back last asked a loaded Link to close; null if it has not.
    const lastBackCloseRequestAtRef = useRef<number | null>(null)
    // Set when the current top-frame document failed after Link loaded. That
    // error page is same-origin but has no Link close control, so the native
    // close must stay until the next navigation starts.
    const navigationFailedRef = useRef(false)
    // History steps taken back from foreign top-frame documents since Link last
    // reported `loaded`; 0 when none is being sent back.
    const ejectStepsRef = useRef(0)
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
          propsRef.current.onExit?.(outcome.summary)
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
      // A foreign document is not Link and must not get the request. Link is
      // asked again when it reports `loaded`.
      if (ejectStepsRef.current === 0) {
        webViewRef.current?.injectJavaScript(buildCloseRequestedScript())
      }
      graceTimerRef.current = setTimeout(
        () => finish({ kind: 'exit', summary: { status: 'canceled' } }),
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
      const { href, origin } = buildLinkUrl(trimmedToken, trimmedClientId, options ?? {})
      const nonce = createNonce()
      const next: Session = {
        id: nextSessionId++,
        href,
        origin,
        dark: resolveNativeTheme(options?.theme, trimmedToken, colorScheme) === 'dark',
        nonce,
        bridgeScript: buildDocumentStartScript(sdkVersion, origin, nonce)
      }
      doneRef.current = false
      closingRef.current = false
      hiddenByHostRef.current = false
      loadedRef.current = false
      loadReportedRef.current = false
      liveRef.current = false
      lastUrlRef.current = undefined
      canGoBackRef.current = false
      lastBackCloseRequestAtRef.current = null
      navigationFailedRef.current = false
      ejectStepsRef.current = 0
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
            ? { kind: 'exit', summary: { status: 'canceled' } }
            : { kind: 'error', error: { code, message } }
        ),
      [finish]
    )

    // The current document is a loaded Link: it draws its own close and UI.
    const markLive = useCallback(() => {
      clearTimeout(loadTimerRef.current)
      clearTimeout(closeButtonTimerRef.current)
      clearTimeout(loaderTimerRef.current)
      loadedRef.current = true
      liveRef.current = true
      navigationFailedRef.current = false
      ejectStepsRef.current = 0
      setEjecting(false)
      setShowCloseButton(false)
      setShowLoader(false)
    }, [])

    // Runs the document-start script again (Android runs it too early or not at
    // all) and, with a `checkId`, asks the document whether Link has loaded. Only a
    // page on Link's origin gets the script, because it holds the session nonce.
    const injectBridge = useCallback((current: Session, url: string, checkId?: number) => {
      if (!isFromLinkOrigin(url, current.origin)) {
        return
      }
      webViewRef.current?.injectJavaScript(
        checkId === undefined
          ? current.bridgeScript
          : current.bridgeScript + buildLivenessCheckScript(checkId)
      )
    }, [])

    const onMessage = useCallback(
      (event: WebViewMessageEvent) => {
        const current = sessionRef.current
        if (!current || !isFromLinkOrigin(event.nativeEvent.url, current.origin)) {
          return
        }
        const message = parseLinkMessage(event.nativeEvent.data, current.nonce)
        if (message?.type === 'close') {
          finish({ kind: 'exit', summary: message.summary })
        } else if (message?.type === 'alive') {
          if (message.id === checkIdRef.current) {
            markLive()
          }
        } else if (message?.type === 'loaded') {
          markLive()
          webViewRef.current?.injectJavaScript(buildSdkSpecsScript(sdkVersion))
          // Link (re)loaded after the host asked to close (a slow first load, or
          // the reload after a foreign document was sent back): ask it again.
          if (closingRef.current) {
            webViewRef.current?.injectJavaScript(buildCloseRequestedScript())
          }
          if (!loadReportedRef.current) {
            loadReportedRef.current = true
            propsRef.current.onLoad?.(message.summary)
          }
        }
      },
      [finish, markLive]
    )

    // Hand a page's request to open another app to the OS. Only the Link page that
    // is on screen, in a live session, may do this: not after the session ends or
    // starts to close, not while a foreign page is being sent back, and not from
    // any other page.
    const handOff = useCallback(
      (decision: NavigationDecision) => {
        const current = sessionRef.current
        if (
          decision.action === 'open-external' &&
          current &&
          !closingRef.current &&
          ejectStepsRef.current === 0 &&
          isFromLinkOrigin(lastUrlRef.current, current.origin)
        ) {
          openExternal(decision)
        }
      },
      [openExternal]
    )

    const onShouldStartLoadWithRequest = useCallback(
      (request: ShouldStartLoadRequest) => {
        const current = sessionRef.current
        if (!current) {
          return false
        }
        const decision = decideNavigation(request.url, request.isTopFrame, current.origin)
        handOff(decision)
        return decision.action === 'load'
      },
      [handOff]
    )

    const onOpenWindow = useCallback(
      (event: WebViewOpenWindowEvent) => handOff(decideNewWindow(event.nativeEvent.targetUrl)),
      [handOff]
    )

    // Second origin gate: Android never routes POST navigations through
    // onShouldStartLoadWithRequest, so a foreign page (e.g. a `target=_top` form in
    // an iframe) can commit in the main frame. Never leave it there: take one
    // history step back, and end the session when there is no step left.
    const stepBackFromForeign = useCallback(
      (canGoBack: boolean) => {
        if (ejectStepsRef.current === 0) {
          setEjecting(true)
          setShowCloseButton(true)
        }
        ejectStepsRef.current += 1
        webViewRef.current?.stopLoading()
        if (canGoBack && ejectStepsRef.current <= MAX_EJECT_STEPS) {
          webViewRef.current?.goBack()
        } else {
          fail('session-interrupted', 'Link navigated to a page outside its origin.')
        }
      },
      [fail]
    )

    // A load start is one history change: a new document, a same-document entry
    // (`pushState`) or the step back itself. A foreign one gets its own step back,
    // so a page that pushed entries of its own cannot hold the WebView.
    const onLoadStart = useCallback(
      (event: WebViewNavigationEvent) => {
        // A new top-frame navigation replaces any failed document.
        navigationFailedRef.current = false
        // Every load start voids the checks in flight, a foreign one too, so a
        // late reply cannot count while a foreign page is being sent back.
        const checkId = ++checkIdRef.current
        const current = sessionRef.current
        const { url, canGoBack } = event.nativeEvent
        const sameDocument = isFragmentNavigation(url, lastUrlRef.current)
        lastUrlRef.current = url
        if (!current) {
          return
        }
        // Every foreign load start gets its own step back, a fragment change too.
        if (isForeignTopFrameDocument(url, current.origin)) {
          stepBackFromForeign(canGoBack)
          return
        }
        if (sameDocument) {
          return
        }
        // A new document must prove it is a loaded Link, or the native close shows.
        // The first document has its own timers from session open.
        if (loadedRef.current) {
          liveRef.current = false
          clearTimeout(closeButtonTimerRef.current)
          closeButtonTimerRef.current = setTimeout(
            () => setShowCloseButton(true),
            CLOSE_BUTTON_DELAY_MS
          )
        }
        // Android reports the start after the commit, so the check reaches the new
        // document. iOS reports it before the commit, when the old document would
        // still answer, so it checks in `onLoad` only.
        injectBridge(current, url, Platform.OS === 'android' ? checkId : undefined)
      },
      [stepBackFromForeign, injectBridge]
    )

    const onNavigationStateChange = useCallback(
      (navigation: WebViewNavigation) => {
        const current = sessionRef.current
        canGoBackRef.current = navigation.canGoBack
        if (!current) {
          return
        }
        if (isForeignTopFrameDocument(navigation.url, current.origin)) {
          // Load starts were handled in onLoadStart, which runs first, and a load
          // finish repeats the document already being sent back, even when it
          // arrives after Link's reload has started. Only a document reported
          // without a start (e.g. a failed load) still needs a step.
          if (ejectStepsRef.current === 0) {
            stepBackFromForeign(navigation.canGoBack)
          }
          return
        }
        // Until Link reports `loaded`, keep the cover and the native close: Link's
        // reload has no UI yet, and a late event from the foreign page must not
        // be taken for a new one.
        if (ejectStepsRef.current === 0 && liveRef.current) {
          // Link draws its own close; the native one is needed on an error page and
          // on an `about:` page, which has no Link UI.
          setShowCloseButton(
            navigationFailedRef.current || !isFromLinkOrigin(navigation.url, current.origin)
          )
        }
      },
      [stepBackFromForeign]
    )

    const cancel = useCallback(
      () => finish({ kind: 'exit', summary: { status: 'canceled' } }),
      [finish]
    )

    // Android back. While a foreign document is being sent back, a further `goBack`
    // would skip past Link, so close with the grace timer. Before Link has loaded,
    // or on a failed page, nothing can answer a close request: close at once.
    // During a host close, Back is ignored: Link's `close` or the grace timer ends it.
    // Otherwise go back in history first. A later Link document that has not
    // confirmed yet gets a close request with the grace timer. A live Link gets one
    // with no timer, so its exit prompt can stay open; a second Back within
    // BACK_EXIT_WINDOW_MS closes at once.
    const onRequestClose = useCallback(() => {
      if (ejectStepsRef.current !== 0) {
        requestClose()
      } else if (!loadedRef.current || navigationFailedRef.current) {
        cancel()
      } else if (closingRef.current) {
        return
      } else if (canGoBackRef.current) {
        webViewRef.current?.goBack()
      } else if (!liveRef.current) {
        requestClose()
      } else {
        const last = lastBackCloseRequestAtRef.current
        if (last !== null && Date.now() - last < BACK_EXIT_WINDOW_MS) {
          cancel()
        } else {
          lastBackCloseRequestAtRef.current = Date.now()
          webViewRef.current?.injectJavaScript(buildCloseRequestedScript())
        }
      }
    }, [requestClose, cancel])

    // Only Link's own page stops the load timer: a foreign page that finishes while
    // it is being sent back must not keep a stalled Link reload from timing out.
    // iOS reports a finished load after the commit, so the check here reaches the
    // new document; same-document changes (`pushState`) also end here.
    const onLoad = useCallback(
      (event: WebViewNavigationEvent) => {
        const current = sessionRef.current
        if (!current) {
          return
        }
        const onLinkOrigin = isFromLinkOrigin(event.nativeEvent.url, current.origin)
        // Load start records foreign pages. A foreign finish, which can arrive late,
        // must not replace the Link page the hand-off gate relies on.
        if (onLinkOrigin) {
          lastUrlRef.current = event.nativeEvent.url
          clearTimeout(loadTimerRef.current)
        }
        // iOS also reports `onLoad` for the old page's history changes while a new
        // document is still loading. That page would answer, and the answer would
        // cancel the close timer for a document that may never load Link. The new
        // document's own `onLoad` checks it.
        if (event.nativeEvent.loading || !onLinkOrigin) {
          return
        }
        injectBridge(current, event.nativeEvent.url, ++checkIdRef.current)
      },
      [injectBridge]
    )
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
                injectedJavaScriptBeforeContentLoaded={session.bridgeScript}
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
