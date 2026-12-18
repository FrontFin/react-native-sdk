import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { createRef } from 'react'
import * as ReactNative from 'react-native'
import { Linking, Platform } from 'react-native'
import { buildDocumentStartScript, buildLivenessCheckScript } from './bridge'
import {
  BACK_EXIT_WINDOW_MS,
  BACKGROUND_COLORS,
  CLOSE_BUTTON_DELAY_MS,
  CLOSE_GRACE_MS,
  EXTERNAL_OPEN_INTERVAL_MS,
  LINK_LOAD_TIMEOUT_MS,
  LOADER_DELAY_MS,
  MAX_EJECT_STEPS
} from './constants'
import { LinkModal } from './LinkModal'
import type { LinkModalHandle, LinkModalProps } from './types'
import { sdkVersion } from './version'

const NONCE = 'testnonce'
jest.mock('./bridge', () => ({ ...jest.requireActual('./bridge'), createNonce: () => 'testnonce' }))

jest.mock('react-native-webview', () => {
  const React = require('react')
  const { View } = require('react-native')
  const state = {
    props: null as Record<string, unknown> | null,
    injectJavaScript: jest.fn(),
    goBack: jest.fn(),
    stopLoading: jest.fn()
  }
  const WebView = React.forwardRef((props: Record<string, unknown>, ref: unknown) => {
    state.props = props
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: state.injectJavaScript,
      goBack: state.goBack,
      stopLoading: state.stopLoading
    }))
    return React.createElement(View, { testID: props.testID })
  })
  return { WebView, __mock: state }
})

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native')
  return { SafeAreaProvider: View, SafeAreaView: View }
})

type MockWebView = {
  props: Record<string, (...args: unknown[]) => unknown> & { source: { uri: string } }
  injectJavaScript: jest.Mock
  goBack: jest.Mock
  stopLoading: jest.Mock
}

const webView = (): MockWebView => require('react-native-webview').__mock

const LINK_PAGE = 'https://link.meshpay.com/'
const CLOSE_REQUESTED = `window.postMessage({"type":"closeRequested"}, '*');true;`

function setup(overrides: Partial<LinkModalProps> = {}) {
  const onExit = jest.fn()
  const onError = jest.fn()
  const ref = createRef<LinkModalHandle>()
  const props: LinkModalProps = {
    visible: true,
    token: 'tok_123',
    clientId: 'cid_456',
    onExit,
    onError,
    ...overrides
  }
  const view = render(<LinkModal ref={ref} {...props} />)
  const rerender = (next: Partial<LinkModalProps>) =>
    view.rerender(<LinkModal ref={ref} {...props} {...next} />)
  return { onExit, onError, ref, rerender, unmount: view.unmount }
}

// What Link's `postMessage` becomes after the SDK's bridge wrapper: the nonce envelope.
const wrap = (data: string, nonce = NONCE) => `meshpay-bridge:${nonce}:${data}`

// `null` sends an event with no url (a default would replace `undefined`).
function postRaw(data: string, url: string | null = LINK_PAGE) {
  act(() => {
    webView().props.onMessage?.({ nativeEvent: { data, url: url ?? undefined } })
  })
}

function postFromLink(data: unknown, url = LINK_PAGE) {
  postRaw(wrap(typeof data === 'string' ? data : JSON.stringify(data)), url)
}

const isOpen = () => screen.queryByTestId('meshpay-link-webview') !== null

const navigate = (url: string, isTopFrame = true) =>
  webView().props.onShouldStartLoadWithRequest?.({ url, isTopFrame })

// Lets the modal see the page that is on screen, as the WebView does.
const startAt = (url: string, canGoBack = false) =>
  act(() => {
    webView().props.onLoadStart?.({ nativeEvent: { url, canGoBack } })
  })

const openWindow = (targetUrl: string) =>
  act(() => {
    webView().props.onOpenWindow?.({ nativeEvent: { targetUrl } })
  })

beforeEach(() => {
  jest.useFakeTimers()
  // The React Native preset already mocks Linking, so its calls must be reset here.
  jest.clearAllMocks()
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

describe('LinkModal – opening', () => {
  it('renders nothing while not visible', () => {
    setup({ visible: false })
    expect(isOpen()).toBe(false)
  })

  it('loads the Link URL and announces the host at document start', () => {
    setup({ options: { environment: 'sbx', language: 'es' } })
    expect(isOpen()).toBe(true)
    expect(webView().props.source).toEqual({
      uri: 'https://link.sbx.meshpay.com/?token=tok_123&clientId=cid_456&lng=es'
    })
    expect(webView().props.injectedJavaScriptBeforeContentLoaded).toBe(
      buildDocumentStartScript(sdkVersion, 'https://link.sbx.meshpay.com', NONCE)
    )
    expect(webView().props.originWhitelist).toEqual(['*'])
    // incognito wipes the host app's cookies on Android and Link's storage on iOS.
    expect(webView().props.incognito).toBeUndefined()
  })

  it.each([
    ['token', { token: '  ' }],
    ['clientId', { clientId: '' }]
  ])('reports a blank %s through onError instead of opening Link', (field, overrides) => {
    const { onError, rerender } = setup(overrides)
    expect(isOpen()).toBe(false)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith({ code: 'load-error', message: `${field} is required.` })
    rerender({ ...overrides, options: {} })
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('uses the dark background for the dark theme', () => {
    jest.replaceProperty(Platform, 'OS', 'android')
    setup({ options: { theme: 'dark' } })
    expect(webView().props.style).toEqual(
      expect.arrayContaining([{ backgroundColor: BACKGROUND_COLORS.dark }])
    )
  })

  it('takes the background from the session token for the system theme', () => {
    jest.replaceProperty(Platform, 'OS', 'android')
    // base64url of {"v":1,"c":"abc123","th":"LINK_THEME_DARK"}
    const token = 'eyJ2IjoxLCJjIjoiYWJjMTIzIiwidGgiOiJMSU5LX1RIRU1FX0RBUksifQ'
    setup({ token, options: { theme: 'system' } })
    expect(webView().props.style).toEqual(
      expect.arrayContaining([{ backgroundColor: BACKGROUND_COLORS.dark }])
    )
    expect(webView().props.source.uri).toContain('&th=system')
  })

  it('lets an explicit theme beat the session token', () => {
    jest.replaceProperty(Platform, 'OS', 'android')
    // base64url of {"v":1,"c":"abc123","th":"LINK_THEME_DARK"}
    const token = 'eyJ2IjoxLCJjIjoiYWJjMTIzIiwidGgiOiJMSU5LX1RIRU1FX0RBUksifQ'
    setup({ token, options: { theme: 'light' } })
    expect(webView().props.style).toEqual(
      expect.arrayContaining([{ backgroundColor: BACKGROUND_COLORS.light }])
    )
  })

  it('follows the device when the session token has no theme', () => {
    jest.replaceProperty(Platform, 'OS', 'android')
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('dark')
    setup()
    expect(webView().props.style).toEqual(
      expect.arrayContaining([{ backgroundColor: BACKGROUND_COLORS.dark }])
    )
  })

  it('keeps the WebView clear on iOS so the themed background shows while Link loads', () => {
    jest.replaceProperty(Platform, 'OS', 'ios')
    setup({ options: { theme: 'dark' } })
    expect(webView().props.style).toEqual(
      expect.arrayContaining([{ backgroundColor: 'transparent' }])
    )
  })
})

describe('LinkModal – bridge', () => {
  it('sends the meshSDKSpecs handshake and never shows the native close once Link loads', () => {
    setup()
    expect(screen.queryByTestId('meshpay-link-close')).toBeNull()
    postFromLink({ type: 'loaded' })
    expect(webView().injectJavaScript).toHaveBeenCalledWith(
      `window.postMessage({"type":"meshSDKSpecs","payload":{"platform":"reactNative","version":${JSON.stringify(sdkVersion)}}}, '*');true;`
    )
    act(() => jest.advanceTimersByTime(CLOSE_BUTTON_DELAY_MS))
    expect(screen.queryByTestId('meshpay-link-close')).toBeNull()
    expect(screen.queryByTestId('meshpay-link-loader')).toBeNull()
  })

  it('shows the loader, then the native close, after delays while Link has not loaded', () => {
    setup()
    act(() => jest.advanceTimersByTime(LOADER_DELAY_MS - 1))
    expect(screen.queryByTestId('meshpay-link-loader')).toBeNull()
    act(() => jest.advanceTimersByTime(1))
    expect(screen.getByRole('progressbar', { name: 'Loading', busy: true })).toBeTruthy()
    act(() => jest.advanceTimersByTime(CLOSE_BUTTON_DELAY_MS - LOADER_DELAY_MS - 1))
    expect(screen.queryByTestId('meshpay-link-close')).toBeNull()
    act(() => jest.advanceTimersByTime(1))
    expect(screen.getByTestId('meshpay-link-close')).toBeTruthy()
    expect(screen.getByTestId('meshpay-link-loader')).toBeTruthy()
  })

  it('hides the native close and loader once Link loads late', () => {
    setup()
    act(() => jest.advanceTimersByTime(CLOSE_BUTTON_DELAY_MS))
    postFromLink({ type: 'loaded' })
    expect(screen.queryByTestId('meshpay-link-close')).toBeNull()
    expect(screen.queryByTestId('meshpay-link-loader')).toBeNull()
  })

  it.each([
    [{ type: 'close', payload: { status: 'success' } }, 'success'],
    [{ type: 'close' }, 'canceled']
  ])('ends the session on close: %j', (message, status) => {
    const { onExit, onError } = setup()
    postFromLink(message)
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(onExit).toHaveBeenCalledWith({ status })
    expect(onError).not.toHaveBeenCalled()
    expect(isOpen()).toBe(false)
  })

  it('passes the new close fields to onExit, including unknown values', () => {
    const { onExit } = setup()
    postFromLink({
      type: 'close',
      payload: {
        page: 'done',
        status: 'canceled',
        step: 'done',
        outcome: 'pending',
        flow: 'deposit',
        transferId: 'tr_1',
        failureReason: 'NOT_A_KNOWN_CODE'
      }
    })
    expect(onExit).toHaveBeenCalledWith({
      status: 'canceled',
      step: 'done',
      outcome: 'pending',
      flow: 'deposit',
      transferId: 'tr_1',
      failureReason: 'NOT_A_KNOWN_CODE'
    })
  })

  it('ends the session as canceled on a malformed close payload', () => {
    const { onExit } = setup()
    postFromLink({ type: 'close', payload: 'oops' })
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
    expect(isOpen()).toBe(false)
  })

  it('calls onLoad once per session with the mode and tier', () => {
    const onLoad = jest.fn()
    const { rerender } = setup({ onLoad })
    expect(onLoad).not.toHaveBeenCalled()
    postFromLink({ type: 'loaded', payload: { mode: 'normal', tier: 1 } })
    postFromLink({ type: 'loaded', payload: { mode: 'normal', tier: 1 } })
    expect(onLoad).toHaveBeenCalledTimes(1)
    expect(onLoad).toHaveBeenCalledWith({ mode: 'normal', tier: 1 })
    postFromLink({ type: 'close' })
    rerender({ visible: false })
    rerender({ visible: true })
    postFromLink({ type: 'loaded' })
    expect(onLoad).toHaveBeenCalledTimes(2)
  })

  it('does not call onLoad for a loaded message from another origin', () => {
    const onLoad = jest.fn()
    setup({ onLoad })
    postFromLink({ type: 'loaded' }, 'https://evil.example/')
    expect(onLoad).not.toHaveBeenCalled()
  })

  it('ignores messages from another origin, and unknown or malformed ones', () => {
    const { onExit } = setup()
    postFromLink({ type: 'close' }, 'https://evil.example/')
    postFromLink({ type: 'transferFinished', payload: { userId: 'u' } })
    postFromLink('{oops')
    expect(onExit).not.toHaveBeenCalled()
    expect(isOpen()).toBe(true)
  })

  it('does not reopen until visible goes false and true again', () => {
    const { onExit, rerender } = setup()
    postFromLink({ type: 'close' })
    expect(onExit).toHaveBeenCalledTimes(1)
    rerender({ visible: true })
    expect(isOpen()).toBe(false)
    rerender({ visible: false })
    rerender({ visible: true })
    expect(isOpen()).toBe(true)
  })
})

describe('LinkModal – load errors', () => {
  it('reports load-timeout when Link does not load in time', () => {
    const { onError, onExit } = setup()
    act(() => jest.advanceTimersByTime(LINK_LOAD_TIMEOUT_MS))
    expect(onError).toHaveBeenCalledWith({
      code: 'load-timeout',
      message: `Link did not load within ${LINK_LOAD_TIMEOUT_MS}ms.`
    })
    expect(onExit).not.toHaveBeenCalled()
    expect(isOpen()).toBe(false)
  })

  it('stops the load timer once the Link page loads', () => {
    const { onError } = setup()
    act(() => {
      webView().props.onLoad?.({ nativeEvent: { url: LINK_PAGE } })
    })
    act(() => jest.advanceTimersByTime(LINK_LOAD_TIMEOUT_MS * 2))
    expect(onError).not.toHaveBeenCalled()
  })

  it('keeps the load timer when a page from another origin loads', () => {
    const { onError } = setup()
    act(() => {
      webView().props.onLoad?.({ nativeEvent: { url: 'https://attacker.example/login' } })
    })
    act(() => jest.advanceTimersByTime(LINK_LOAD_TIMEOUT_MS))
    expect(onError).toHaveBeenCalledWith({
      code: 'load-timeout',
      message: `Link did not load within ${LINK_LOAD_TIMEOUT_MS}ms.`
    })
  })

  it.each([
    ['onError', 'load-error'],
    ['onHttpError', 'load-error'],
    ['onRenderProcessGone', 'session-interrupted'],
    ['onContentProcessDidTerminate', 'session-interrupted']
  ])('%s reports %s once', (handler, code) => {
    const { onError } = setup()
    act(() => {
      webView().props[handler]?.({ nativeEvent: {} })
    })
    act(() => jest.advanceTimersByTime(LINK_LOAD_TIMEOUT_MS))
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code }))
  })

  it.each(['onError', 'onHttpError'])(
    '%s after Link has loaded keeps the session and shows the native close',
    handler => {
      const { onError } = setup()
      postFromLink({ type: 'loaded' })
      expect(screen.queryByTestId('meshpay-link-close')).toBeNull()
      act(() => {
        webView().props[handler]?.({ nativeEvent: {} })
      })
      expect(onError).not.toHaveBeenCalled()
      expect(isOpen()).toBe(true)
      expect(screen.getByTestId('meshpay-link-close')).toBeTruthy()
    }
  )

  it('keeps the native close on a same-origin error page until Link loads again', () => {
    setup()
    postFromLink({ type: 'loaded' })
    // The native order for a failed navigation: start, HTTP error, then finish.
    act(() => {
      webView().props.onLoadStart?.({ nativeEvent: { url: `${LINK_PAGE}missing` } })
      webView().props.onHttpError?.({ nativeEvent: { statusCode: 500 } })
      webView().props.onNavigationStateChange?.({ url: `${LINK_PAGE}missing`, canGoBack: true })
    })
    expect(screen.getByTestId('meshpay-link-close')).toBeTruthy()
    act(() => {
      webView().props.onLoadStart?.({ nativeEvent: { url: LINK_PAGE } })
      webView().props.onNavigationStateChange?.({ url: LINK_PAGE, canGoBack: false })
    })
    // The new document has not proven it is Link yet.
    expect(screen.getByTestId('meshpay-link-close')).toBeTruthy()
    postFromLink({ type: 'loaded' })
    expect(screen.queryByTestId('meshpay-link-close')).toBeNull()
  })
})

describe('LinkModal – host-initiated close', () => {
  it('visible=false asks Link to close, stays mounted, then reports canceled after the grace period', () => {
    const { onExit, rerender } = setup()
    rerender({ visible: false })
    expect(webView().injectJavaScript).toHaveBeenCalledWith(CLOSE_REQUESTED)
    expect(isOpen()).toBe(true)
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
    expect(isOpen()).toBe(false)
  })

  it('reopens when visible goes false and back true within the grace period', () => {
    const { onExit, rerender } = setup()
    rerender({ visible: false })
    rerender({ visible: true })
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
    expect(isOpen()).toBe(true)
  })

  it("uses Link's reported status when it answers within the grace period", () => {
    const { onExit, ref } = setup()
    act(() => ref.current?.close())
    act(() => ref.current?.close())
    expect(webView().injectJavaScript).toHaveBeenCalledTimes(1)
    postFromLink({ type: 'close', payload: { status: 'success' } })
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(onExit).toHaveBeenCalledWith({ status: 'success' })
  })

  it('a close just before the load timeout still reports canceled, not load-timeout', () => {
    const { onExit, onError, ref } = setup()
    act(() => jest.advanceTimersByTime(LINK_LOAD_TIMEOUT_MS - CLOSE_GRACE_MS / 2))
    act(() => ref.current?.close())
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
    expect(onError).not.toHaveBeenCalled()
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })

  it.each([
    ['onError', false],
    ['onHttpError', false],
    ['onHttpError', true],
    ['onRenderProcessGone', false],
    ['onContentProcessDidTerminate', true]
  ])(
    '%s during the grace period (loaded: %s) reports canceled at once, not an error',
    (handler, loaded) => {
      const { onExit, onError, ref } = setup()
      if (loaded) {
        postFromLink({ type: 'loaded' })
      }
      act(() => ref.current?.close())
      act(() => {
        webView().props[handler]?.({ nativeEvent: {} })
      })
      expect(onError).not.toHaveBeenCalled()
      expect(onExit).toHaveBeenCalledTimes(1)
      expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
      expect(isOpen()).toBe(false)
      act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
      expect(onExit).toHaveBeenCalledTimes(1)
    }
  )

  it('the native close button runs the same close sequence', () => {
    const { onExit } = setup()
    act(() => jest.advanceTimersByTime(CLOSE_BUTTON_DELAY_MS))
    fireEvent.press(screen.getByTestId('meshpay-link-close'))
    expect(webView().injectJavaScript).toHaveBeenCalledWith(CLOSE_REQUESTED)
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })

  it('close() without an open session does nothing', () => {
    const { ref, onExit } = setup({ visible: false })
    act(() => ref.current?.close())
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
    expect(onExit).not.toHaveBeenCalled()
  })

  it('unmounting while open calls no callback', () => {
    const { onExit, onError, unmount } = setup()
    unmount()
    act(() => jest.advanceTimersByTime(LINK_LOAD_TIMEOUT_MS))
    expect(onExit).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })
})

describe('LinkModal – navigation', () => {
  const waitOutRateLimit = () => act(() => jest.advanceTimersByTime(EXTERNAL_OPEN_INTERVAL_MS))

  it('loads the Link origin and subframes in the WebView', () => {
    setup()
    expect(navigate('https://link.meshpay.com/deposit')).toBe(true)
    expect(navigate('https://newassets.hcaptcha.com/', false)).toBe(true)
    expect(Linking.openURL).not.toHaveBeenCalled()
  })

  it('blocks custom schemes from subframes without opening anything', () => {
    setup()
    startAt(LINK_PAGE)
    expect(navigate('metamask://wc?uri=1', false)).toBe(false)
    expect(Linking.openURL).not.toHaveBeenCalled()
  })

  it('opens a cross-origin iframe navigation externally on Android, where every request is top-frame', () => {
    setup()
    startAt(LINK_PAGE)
    expect(navigate('https://newassets.hcaptcha.com/challenge', true)).toBe(false)
    expect(Linking.openURL).toHaveBeenCalledWith('https://newassets.hcaptcha.com/challenge')
  })

  it('hands other pages and wallet links to the OS', () => {
    setup()
    startAt(LINK_PAGE)
    expect(navigate('https://www.coinbase.com/oauth')).toBe(false)
    waitOutRateLimit()
    expect(navigate('metamask://wc?uri=1')).toBe(false)
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.coinbase.com/oauth')
    expect(Linking.openURL).toHaveBeenCalledWith('metamask://wc?uri=1')
  })

  it('blocks unsafe schemes without opening anything', () => {
    setup()
    startAt(LINK_PAGE)
    expect(navigate('javascript:alert(1)')).toBe(false)
    expect(Linking.openURL).not.toHaveBeenCalled()
  })

  it('opens only the https fallback of an intent URL', () => {
    setup()
    startAt(LINK_PAGE)
    expect(
      navigate(
        'intent://wc#Intent;scheme=metamask;S.browser_fallback_url=https%3A%2F%2Fmetamask.app.link%2Fwc;end'
      )
    ).toBe(false)
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
    expect(Linking.openURL).toHaveBeenCalledWith('https://metamask.app.link/wc')
  })

  it('swallows a failed open', async () => {
    jest.mocked(Linking.openURL).mockRejectedValue(new Error('no app'))
    setup()
    startAt(LINK_PAGE)
    navigate('metamask://wc')
    waitOutRateLimit()
    navigate('trust://open')
    await act(async () => {})
    expect(Linking.openURL).toHaveBeenCalledTimes(2)
  })

  it('opens new windows externally', () => {
    setup()
    startAt(LINK_PAGE)
    openWindow('https://pay.example/checkout')
    openWindow('javascript:void(0)')
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
    expect(Linking.openURL).toHaveBeenCalledWith('https://pay.example/checkout')
  })

  it('opens at most one app per rate-limit interval', () => {
    setup()
    startAt(LINK_PAGE)
    navigate('metamask://wc?uri=1')
    openWindow('https://pay.example/checkout')
    navigate('trust://open')
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
    waitOutRateLimit()
    navigate('trust://open')
    expect(Linking.openURL).toHaveBeenCalledTimes(2)
  })
})

describe('LinkModal, hand-off gate', () => {
  const WALLET = 'metamask://wc?uri=abc'
  const FOREIGN = 'https://attacker.example/login'

  // The gate decides the open, not the load: the request is still not loaded.
  const expectNoOpen = () => {
    expect(navigate(WALLET)).toBe(false)
    openWindow(WALLET)
    expect(Linking.openURL).not.toHaveBeenCalled()
  }

  it('opens a wallet link with no user tap from the Link page', () => {
    setup()
    startAt(LINK_PAGE)
    expect(navigate(WALLET)).toBe(false)
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
    expect(Linking.openURL).toHaveBeenCalledWith(WALLET)
  })

  it('opens a wallet link from a new window with no user tap', () => {
    setup()
    startAt(LINK_PAGE)
    openWindow(WALLET)
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
    expect(Linking.openURL).toHaveBeenCalledWith(WALLET)
  })

  it('opens nothing before any page has started loading', () => {
    setup()
    expectNoOpen()
  })

  it('opens nothing once the session has ended', () => {
    setup()
    startAt(LINK_PAGE)
    const { onShouldStartLoadWithRequest, onOpenWindow } = webView().props
    postFromLink({ type: 'close', status: 'success' })
    expect(isOpen()).toBe(false)
    expect(onShouldStartLoadWithRequest?.({ url: WALLET, isTopFrame: true })).toBe(false)
    act(() => {
      onOpenWindow?.({ nativeEvent: { targetUrl: WALLET } })
    })
    expect(Linking.openURL).not.toHaveBeenCalled()
  })

  it('opens nothing after the host asks to close', () => {
    const { ref } = setup()
    startAt(LINK_PAGE)
    act(() => ref.current?.close())
    expectNoOpen()
  })

  it('opens nothing after the host hides Link', () => {
    const { rerender } = setup()
    startAt(LINK_PAGE)
    rerender({ visible: false })
    expectNoOpen()
  })

  it('opens nothing while a foreign page is being sent back, then again once Link is back', () => {
    setup()
    postFromLink({ type: 'loaded' })
    startAt(FOREIGN, true)
    expect(webView().goBack).toHaveBeenCalledTimes(1)
    expectNoOpen()
    startAt(LINK_PAGE)
    postFromLink({ type: 'loaded' })
    expect(navigate(WALLET)).toBe(false)
    expect(Linking.openURL).toHaveBeenCalledWith(WALLET)
  })

  it('opens nothing while a step back is pending, even when the page on screen is Link again', () => {
    setup()
    postFromLink({ type: 'loaded' })
    startAt(FOREIGN, true)
    expect(webView().goBack).toHaveBeenCalledTimes(1)
    startAt(LINK_PAGE)
    expectNoOpen()
    postFromLink({ type: 'loaded' })
    expect(navigate(WALLET)).toBe(false)
    expect(Linking.openURL).toHaveBeenCalledWith(WALLET)
  })

  it('opens nothing while the page on screen is not the Link origin', () => {
    setup()
    startAt('about:blank')
    expectNoOpen()
  })

  it('does not gate loads', () => {
    setup()
    expect(navigate('https://link.meshpay.com/deposit')).toBe(true)
    expect(navigate('https://newassets.hcaptcha.com/', false)).toBe(true)
  })
})

describe('LinkModal – top-frame origin check (SR-8)', () => {
  const FOREIGN = 'https://attacker.example/login'
  // A load start reaches onLoadStart and then onNavigationStateChange (Android:
  // `doUpdateVisitedHistory`); a load finish only onNavigationStateChange.
  const startAt = (url: string, canGoBack: boolean) =>
    act(() => {
      webView().props.onLoadStart?.({ nativeEvent: { url, canGoBack } })
      webView().props.onNavigationStateChange?.({ url, canGoBack })
    })
  const finishAt = (url: string, canGoBack: boolean) =>
    act(() => {
      webView().props.onNavigationStateChange?.({ url, canGoBack })
    })
  const shield = () => screen.queryByTestId('meshpay-link-shield')

  it('stops a foreign top-frame document and goes back to Link once for its load events', () => {
    const { onExit, onError } = setup()
    postFromLink({ type: 'loaded' })
    // A POST never reached onShouldStartLoadWithRequest; Android reports the
    // commit and then the finish of that one document.
    startAt(FOREIGN, true)
    finishAt(FOREIGN, true)
    finishAt(FOREIGN, true)
    expect(webView().stopLoading).toHaveBeenCalledTimes(1)
    expect(webView().goBack).toHaveBeenCalledTimes(1)
    expect(Linking.openURL).not.toHaveBeenCalled()
    expect(shield()).toBeTruthy()
    expect(screen.getByTestId('meshpay-link-close')).toBeTruthy()

    // Link's reload has no UI until it reports `loaded`.
    startAt(LINK_PAGE, false)
    expect(shield()).toBeTruthy()
    expect(screen.getByTestId('meshpay-link-close')).toBeTruthy()
    postFromLink({ type: 'loaded' })
    expect(shield()).toBeNull()
    expect(screen.queryByTestId('meshpay-link-close')).toBeNull()
    expect(onExit).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it("ignores the foreign document's load finish when it arrives after Link's reload started", () => {
    const { onError } = setup()
    postFromLink({ type: 'loaded' })
    startAt(FOREIGN, true)
    startAt(LINK_PAGE, false)
    finishAt(FOREIGN, false)
    expect(webView().stopLoading).toHaveBeenCalledTimes(1)
    expect(webView().goBack).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()
    expect(isOpen()).toBe(true)
    postFromLink({ type: 'loaded' })
    expect(shield()).toBeNull()
  })

  it('steps back again when the step lands on another foreign entry', () => {
    const { onError } = setup()
    postFromLink({ type: 'loaded' })
    // The foreign page pushed entries of its own before the first step back ran.
    startAt(FOREIGN, true)
    startAt(`${FOREIGN}#1`, true)
    startAt(FOREIGN, true)
    expect(webView().goBack).toHaveBeenCalledTimes(3)
    expect(shield()).toBeTruthy()
    startAt(LINK_PAGE, false)
    postFromLink({ type: 'loaded' })
    expect(shield()).toBeNull()
    expect(onError).not.toHaveBeenCalled()
  })

  it(`ends the session after ${MAX_EJECT_STEPS} steps back without reaching Link`, () => {
    const { onError } = setup()
    for (let step = 0; step <= MAX_EJECT_STEPS; step++) {
      startAt(FOREIGN, true)
    }
    expect(webView().goBack).toHaveBeenCalledTimes(MAX_EJECT_STEPS)
    expect(onError).toHaveBeenCalledWith({
      code: 'session-interrupted',
      message: 'Link navigated to a page outside its origin.'
    })
    expect(isOpen()).toBe(false)
  })

  it('handles a foreign document reported only by a load finish', () => {
    setup()
    postFromLink({ type: 'loaded' })
    finishAt(FOREIGN, true)
    finishAt(FOREIGN, true)
    expect(webView().stopLoading).toHaveBeenCalledTimes(1)
    expect(webView().goBack).toHaveBeenCalledTimes(1)
  })

  it('checks again for the next foreign navigation after returning to Link', () => {
    setup()
    postFromLink({ type: 'loaded' })
    startAt(FOREIGN, true)
    startAt(LINK_PAGE, false)
    postFromLink({ type: 'loaded' })
    startAt('https://other.example/', true)
    expect(webView().stopLoading).toHaveBeenCalledTimes(2)
    expect(webView().goBack).toHaveBeenCalledTimes(2)
  })

  it('ends the session when there is no Link page to go back to', () => {
    const { onError } = setup()
    startAt(FOREIGN, false)
    expect(webView().stopLoading).toHaveBeenCalledTimes(1)
    expect(webView().goBack).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith({
      code: 'session-interrupted',
      message: 'Link navigated to a page outside its origin.'
    })
    expect(isOpen()).toBe(false)
  })

  it('reports canceled instead when the host is already closing', () => {
    const { onExit, onError, ref } = setup()
    act(() => ref.current?.close())
    startAt(FOREIGN, false)
    expect(onError).not.toHaveBeenCalled()
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })

  it('Android back while going back to Link closes, and asks Link once it is back', () => {
    const { onExit } = setup()
    postFromLink({ type: 'loaded' })
    startAt(FOREIGN, true)
    act(() => {
      screen.UNSAFE_getByType(require('react-native').Modal).props.onRequestClose()
    })
    expect(webView().goBack).toHaveBeenCalledTimes(1)
    // The foreign document must not get the request.
    expect(webView().injectJavaScript).not.toHaveBeenCalledWith(CLOSE_REQUESTED)
    startAt(LINK_PAGE, false)
    postFromLink({ type: 'loaded' })
    expect(webView().injectJavaScript).toHaveBeenCalledWith(CLOSE_REQUESTED)
    postFromLink({ type: 'close', payload: { status: 'success' } })
    expect(onExit).toHaveBeenCalledWith({ status: 'success' })
  })

  it('shows the native close on an about: top-frame page, which has no Link UI', () => {
    setup()
    postFromLink({ type: 'loaded' })
    finishAt('about:blank', true)
    expect(shield()).toBeNull()
    expect(screen.getByTestId('meshpay-link-close')).toBeTruthy()
    finishAt(LINK_PAGE, true)
    expect(screen.queryByTestId('meshpay-link-close')).toBeNull()
  })

  it.each([
    'https://link.sbx.meshpay.com/',
    'https://link.meshpay.com:8443/',
    'http://link.meshpay.com/',
    'https://link.meshpay.com@attacker.example/'
  ])('treats %s as foreign', url => {
    setup()
    startAt(url, true)
    expect(webView().stopLoading).toHaveBeenCalledTimes(1)
  })

  it.each([LINK_PAGE, `${LINK_PAGE}deposit?step=2`, 'about:blank'])('leaves %s alone', url => {
    setup()
    startAt(url, true)
    expect(webView().stopLoading).not.toHaveBeenCalled()
    expect(webView().goBack).not.toHaveBeenCalled()
    expect(shield()).toBeNull()
  })
})

describe('LinkModal – Android back', () => {
  const pressBack = () =>
    act(() => {
      screen.UNSAFE_getByType(require('react-native').Modal).props.onRequestClose()
    })

  it('goes back in WebView history first, then asks Link to close', () => {
    setup()
    postFromLink({ type: 'loaded' })
    act(() => {
      webView().props.onNavigationStateChange?.({ url: LINK_PAGE, canGoBack: true })
    })
    pressBack()
    expect(webView().goBack).toHaveBeenCalledTimes(1)
    act(() => {
      webView().props.onNavigationStateChange?.({ url: LINK_PAGE, canGoBack: false })
    })
    pressBack()
    expect(webView().injectJavaScript).toHaveBeenCalledWith(CLOSE_REQUESTED)
  })

  it('keeps the exit prompt open: no force-close timer after Back on a loaded Link', () => {
    const { onExit } = setup()
    postFromLink({ type: 'loaded' })
    pressBack()
    expect(webView().injectJavaScript).toHaveBeenCalledWith(CLOSE_REQUESTED)
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS * 5))
    expect(onExit).not.toHaveBeenCalled()
    expect(isOpen()).toBe(true)
  })

  it('a second Back within the window closes at once', () => {
    const { onExit } = setup()
    postFromLink({ type: 'loaded' })
    pressBack()
    act(() => jest.advanceTimersByTime(BACK_EXIT_WINDOW_MS - 1))
    pressBack()
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })

  it('a second Back after the window asks Link again', () => {
    const { onExit } = setup()
    postFromLink({ type: 'loaded' })
    pressBack()
    act(() => jest.advanceTimersByTime(BACK_EXIT_WINDOW_MS))
    ;(webView().injectJavaScript as jest.Mock).mockClear()
    pressBack()
    expect(webView().injectJavaScript).toHaveBeenCalledWith(CLOSE_REQUESTED)
    expect(onExit).not.toHaveBeenCalled()
  })

  it('Link answering the request ends the session with its status', () => {
    const { onExit } = setup()
    postFromLink({ type: 'loaded' })
    pressBack()
    postFromLink({ type: 'close', payload: { status: 'success' } })
    expect(onExit).toHaveBeenCalledWith({ status: 'success' })
  })

  // A later Link document (e.g. an OAuth return) starts: no `alive` reply yet.
  const startLaterLinkDocument = (canGoBack: boolean) =>
    act(() => {
      webView().props.onLoadStart?.({ nativeEvent: { url: `${LINK_PAGE}callback`, canGoBack } })
      webView().props.onNavigationStateChange?.({ url: `${LINK_PAGE}callback`, canGoBack })
    })

  it('while a later Link document loads, Back goes back in history', () => {
    const { onExit } = setup()
    postFromLink({ type: 'loaded' })
    startLaterLinkDocument(true)
    pressBack()
    expect(webView().goBack).toHaveBeenCalledTimes(1)
    expect(onExit).not.toHaveBeenCalled()
  })

  it('while a later Link document loads with no history, Back asks Link to close', () => {
    const { onExit } = setup()
    postFromLink({ type: 'loaded' })
    startLaterLinkDocument(false)
    pressBack()
    expect(webView().injectJavaScript).toHaveBeenCalledWith(CLOSE_REQUESTED)
    expect(onExit).not.toHaveBeenCalled()
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })

  it('before Link loads, one Back closes at once', () => {
    const { onExit } = setup()
    pressBack()
    expect(webView().injectJavaScript).not.toHaveBeenCalledWith(CLOSE_REQUESTED)
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })

  it('on a failed page after load, one Back closes at once', () => {
    const { onExit } = setup()
    postFromLink({ type: 'loaded' })
    act(() => {
      webView().props.onHttpError?.({ nativeEvent: { statusCode: 500 } })
    })
    pressBack()
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })

  it('during a host close on a loaded Link, Back is ignored', () => {
    const { onExit, ref } = setup()
    postFromLink({ type: 'loaded' })
    act(() => ref.current?.close())
    pressBack()
    expect(onExit).not.toHaveBeenCalled()
    postFromLink({ type: 'close', payload: { status: 'success' } })
    expect(onExit).toHaveBeenCalledWith({ status: 'success' })
  })

  it('a host close after Back still ends after the grace period', () => {
    const { onExit, ref } = setup()
    postFromLink({ type: 'loaded' })
    pressBack()
    act(() => ref.current?.close())
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })
})

describe('LinkModal: forged bridge messages', () => {
  const FULL_URL = `${LINK_PAGE}?token=tok_123&clientId=cid_456`
  const FORGED_CLOSE = '{"type":"close","payload":{"status":"success"}}'

  it.each([
    ['the full Link URL', FULL_URL],
    ['the bare origin', 'https://link.meshpay.com'],
    ['no url', null]
  ])('rejects a message without the nonce, event url: %s', (_label, url) => {
    const { onExit } = setup()
    postRaw(FORGED_CLOSE, url)
    postRaw('{"type":"loaded"}', url)
    expect(onExit).not.toHaveBeenCalled()
    // `loaded` was not taken either: the native close still shows after its delay.
    act(() => jest.advanceTimersByTime(CLOSE_BUTTON_DELAY_MS))
    expect(screen.getByTestId('meshpay-link-close')).toBeTruthy()
  })

  it('rejects a message with the wrong nonce', () => {
    const { onExit } = setup()
    postRaw(wrap(FORGED_CLOSE, 'guess'))
    expect(onExit).not.toHaveBeenCalled()
  })

  it('rejects a message that carries the nonce from a non-Link url', () => {
    const { onExit } = setup()
    postRaw(wrap(FORGED_CLOSE), 'https://evil.example/')
    expect(onExit).not.toHaveBeenCalled()
  })

  it('accepts the same message through the wrapper', () => {
    const { onExit } = setup()
    postRaw(wrap(FORGED_CLOSE))
    expect(onExit).toHaveBeenCalledWith({ status: 'success' })
  })
})

describe('LinkModal: every document must prove it is Link', () => {
  const OTHER = `${LINK_PAGE}other`
  const PDF = `${LINK_PAGE}terms.pdf`
  const closeButton = () => screen.queryByTestId('meshpay-link-close')
  const startAt = (url: string) =>
    act(() => {
      webView().props.onLoadStart?.({ nativeEvent: { url, canGoBack: true } })
    })
  const loadAt = (url: string, loading = false) =>
    act(() => {
      webView().props.onLoad?.({ nativeEvent: { url, canGoBack: true, loading } })
    })
  const navState = (url: string) =>
    act(() => {
      webView().props.onNavigationStateChange?.({ url, canGoBack: true })
    })
  const injected = () => webView().injectJavaScript.mock.calls.map(([script]) => String(script))
  const lastCheckId = () => {
    const ids = injected().flatMap(script => [...script.matchAll(/meshAliveCheck\((\d+)\)/g)])
    return Number(ids.at(-1)?.[1])
  }
  const alive = (id: number) => postFromLink({ type: 'alive', id })
  const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms))

  describe('on Android', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'android')
    })

    it('runs the install script again and checks the document at load start', () => {
      const { onExit } = setup()
      postFromLink({ type: 'loaded' })
      webView().injectJavaScript.mockClear()
      startAt(OTHER)
      const bridge = webView().props.injectedJavaScriptBeforeContentLoaded as unknown as string
      expect(webView().injectJavaScript).toHaveBeenCalledWith(
        bridge + buildLivenessCheckScript(lastCheckId())
      )
      expect(onExit).not.toHaveBeenCalled()
    })

    it('keeps the close hidden on a same-document change that answers at once', () => {
      setup()
      postFromLink({ type: 'loaded' })
      startAt(OTHER)
      alive(lastCheckId())
      navState(OTHER)
      wait(CLOSE_BUTTON_DELAY_MS * 2)
      expect(closeButton()).toBeNull()
    })

    it('shows the native close for a document that cannot answer, and keeps it', () => {
      setup()
      postFromLink({ type: 'loaded' })
      startAt(PDF)
      wait(CLOSE_BUTTON_DELAY_MS - 1)
      expect(closeButton()).toBeNull()
      wait(1)
      expect(closeButton()).toBeTruthy()
      navState(PDF)
      expect(closeButton()).toBeTruthy()
    })

    it('ignores a late reply while a foreign page is being sent back', () => {
      setup()
      postFromLink({ type: 'loaded' })
      startAt(OTHER)
      const early = lastCheckId()
      startAt('https://attacker.example/')
      expect(screen.getByTestId('meshpay-link-shield')).toBeTruthy()
      alive(early)
      expect(screen.getByTestId('meshpay-link-shield')).toBeTruthy()
    })

    it("counts Link's reply when the foreign page's load finish comes late", () => {
      setup()
      postFromLink({ type: 'loaded' })
      startAt('https://attacker.example/')
      startAt(LINK_PAGE)
      const check = lastCheckId()
      loadAt('https://attacker.example/')
      alive(check)
      expect(screen.queryByTestId('meshpay-link-shield')).toBeNull()
      postFromLink({ type: 'loaded' })
      // The late foreign load must not leave Link's page looking foreign.
      const wallet = 'metamask://wc?uri=abc'
      expect(navigate(wallet)).toBe(false)
      expect(Linking.openURL).toHaveBeenCalledTimes(1)
      wait(EXTERNAL_OPEN_INTERVAL_MS)
      openWindow(wallet)
      expect(Linking.openURL).toHaveBeenCalledTimes(2)
      expect(Linking.openURL).toHaveBeenLastCalledWith(wallet)
    })

    it("opens again when the foreign page's load finish comes after Link's reply", () => {
      setup()
      postFromLink({ type: 'loaded' })
      startAt('https://attacker.example/')
      startAt(LINK_PAGE)
      alive(lastCheckId())
      loadAt('https://attacker.example/')
      const wallet = 'metamask://wc?uri=abc'
      expect(navigate(wallet)).toBe(false)
      expect(Linking.openURL).toHaveBeenCalledWith(wallet)
    })

    it('still blocks opens when a foreign page reports a load with no start', () => {
      setup()
      postFromLink({ type: 'loaded' })
      startAt(LINK_PAGE)
      loadAt('https://attacker.example/')
      navState('https://attacker.example/')
      expect(navigate('metamask://wc?uri=abc')).toBe(false)
      expect(Linking.openURL).not.toHaveBeenCalled()
    })

    it('does not inject the bridge script into a page outside Link', () => {
      setup()
      postFromLink({ type: 'loaded' })
      webView().injectJavaScript.mockClear()
      startAt('about:blank')
      loadAt('about:blank')
      loadAt('https://attacker.example/')
      expect(webView().injectJavaScript).not.toHaveBeenCalled()
    })

    it('ignores a reply to an older check', () => {
      setup()
      postFromLink({ type: 'loaded' })
      startAt(OTHER)
      const stale = lastCheckId()
      startAt(PDF)
      alive(stale)
      wait(CLOSE_BUTTON_DELAY_MS)
      expect(closeButton()).toBeTruthy()
    })
  })

  describe('on iOS', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'ios')
    })

    it('does not check at load start, which runs before the document commits', () => {
      setup()
      postFromLink({ type: 'loaded' })
      webView().injectJavaScript.mockClear()
      startAt(PDF)
      expect(injected().some(script => script.includes('meshAliveCheck('))).toBe(false)
    })

    it('ignores the old document answering, then shows the close for a PDF', () => {
      setup()
      postFromLink({ type: 'loaded' })
      loadAt(LINK_PAGE)
      const oldDocumentCheck = lastCheckId()
      startAt(PDF)
      alive(oldDocumentCheck)
      loadAt(PDF)
      navState(PDF)
      wait(CLOSE_BUTTON_DELAY_MS)
      expect(closeButton()).toBeTruthy()
      navState(PDF)
      expect(closeButton()).toBeTruthy()
    })

    it('does not check on a history change reported while a new document is loading', () => {
      setup()
      postFromLink({ type: 'loaded' })
      loadAt(LINK_PAGE)
      startAt(PDF)
      webView().injectJavaScript.mockClear()
      loadAt(LINK_PAGE, true)
      expect(injected().some(script => script.includes('meshAliveCheck('))).toBe(false)
      // Whatever the old page answers, the close still shows for the PDF.
      alive(lastCheckId())
      loadAt(PDF)
      wait(CLOSE_BUTTON_DELAY_MS)
      expect(closeButton()).toBeTruthy()
    })

    it('keeps the close hidden when the new document answers after the commit', () => {
      setup()
      postFromLink({ type: 'loaded' })
      startAt(OTHER)
      loadAt(OTHER)
      alive(lastCheckId())
      wait(CLOSE_BUTTON_DELAY_MS * 2)
      expect(closeButton()).toBeNull()
    })

    it('does not arm for a pushState, which only reports a finished load', () => {
      setup()
      postFromLink({ type: 'loaded' })
      loadAt(OTHER)
      wait(CLOSE_BUTTON_DELAY_MS * 2)
      expect(closeButton()).toBeNull()
    })

    it('does not arm for a fragment-only change', () => {
      setup()
      postFromLink({ type: 'loaded' })
      loadAt(OTHER)
      startAt(`${OTHER}#section`)
      wait(CLOSE_BUTTON_DELAY_MS * 2)
      expect(closeButton()).toBeNull()
    })

    it('arms for a reload of the same URL', () => {
      setup()
      postFromLink({ type: 'loaded' })
      loadAt(OTHER)
      startAt(OTHER)
      wait(CLOSE_BUTTON_DELAY_MS)
      expect(closeButton()).toBeTruthy()
    })

    it('hides the close again once the new Link document reports loaded', () => {
      setup()
      postFromLink({ type: 'loaded' })
      startAt(OTHER)
      wait(CLOSE_BUTTON_DELAY_MS)
      expect(closeButton()).toBeTruthy()
      postFromLink({ type: 'loaded' })
      expect(closeButton()).toBeNull()
    })

    it('does not arm the load timeout again for a later document', () => {
      const { onError } = setup()
      postFromLink({ type: 'loaded' })
      startAt(PDF)
      wait(LINK_LOAD_TIMEOUT_MS * 2)
      expect(onError).not.toHaveBeenCalled()
      expect(closeButton()).toBeTruthy()
    })
  })
})
