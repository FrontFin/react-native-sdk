import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { createRef } from 'react'
import { Linking, Platform } from 'react-native'
import {
  BACKGROUND_COLORS,
  CLOSE_BUTTON_DELAY_MS,
  CLOSE_GRACE_MS,
  LINK_LOAD_TIMEOUT_MS,
  LOADER_DELAY_MS
} from './constants'
import { LinkModal } from './LinkModal'
import type { LinkModalHandle, LinkModalProps } from './types'
import { sdkVersion } from './version'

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

function postFromLink(data: unknown, url = LINK_PAGE) {
  act(() => {
    webView().props.onMessage?.({
      nativeEvent: { data: typeof data === 'string' ? data : JSON.stringify(data), url }
    })
  })
}

const isOpen = () => screen.queryByTestId('meshpay-link-webview') !== null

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
      `window.meshSdkPlatform = "reactNative";window.meshSdkVersion = ${JSON.stringify(sdkVersion)};true;`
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

  it('stops the load timer once the page loads', () => {
    const { onError } = setup()
    act(() => {
      webView().props.onLoad?.()
    })
    act(() => jest.advanceTimersByTime(LINK_LOAD_TIMEOUT_MS * 2))
    expect(onError).not.toHaveBeenCalled()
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

  it('keeps the native close on a same-origin error page until the next navigation', () => {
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
  const navigate = (url: string, isTopFrame = true) =>
    webView().props.onShouldStartLoadWithRequest?.({ url, isTopFrame })

  it('loads the Link origin and subframes in the WebView', () => {
    setup()
    expect(navigate('https://link.meshpay.com/deposit')).toBe(true)
    expect(navigate('https://newassets.hcaptcha.com/', false)).toBe(true)
    expect(Linking.openURL).not.toHaveBeenCalled()
  })

  it('opens a cross-origin iframe navigation externally on Android, where every request is top-frame', () => {
    setup()
    expect(navigate('https://newassets.hcaptcha.com/challenge', true)).toBe(false)
    expect(Linking.openURL).toHaveBeenCalledWith('https://newassets.hcaptcha.com/challenge')
  })

  it('hands other pages and wallet links to the OS', () => {
    setup()
    expect(navigate('https://www.coinbase.com/oauth')).toBe(false)
    expect(navigate('metamask://wc?uri=1')).toBe(false)
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.coinbase.com/oauth')
    expect(Linking.openURL).toHaveBeenCalledWith('metamask://wc?uri=1')
  })

  it('blocks unsafe schemes without opening anything', () => {
    setup()
    expect(navigate('javascript:alert(1)')).toBe(false)
    expect(Linking.openURL).not.toHaveBeenCalled()
  })

  it('falls back to browser_fallback_url when the wallet is not installed', async () => {
    jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error('no app'))
    setup()
    navigate(
      'intent://wc#Intent;scheme=metamask;S.browser_fallback_url=https%3A%2F%2Fmetamask.app.link%2Fwc;end'
    )
    await act(async () => {})
    expect(Linking.openURL).toHaveBeenNthCalledWith(1, 'metamask://wc')
    expect(Linking.openURL).toHaveBeenNthCalledWith(2, 'https://metamask.app.link/wc')
  })

  it('swallows a failed open with no fallback', async () => {
    jest.mocked(Linking.openURL).mockRejectedValue(new Error('no app'))
    setup()
    navigate(
      'intent://wc#Intent;scheme=metamask;S.browser_fallback_url=https%3A%2F%2Fmetamask.app.link%2Fwc;end'
    )
    navigate('trust://open')
    await act(async () => {})
    expect(Linking.openURL).toHaveBeenCalledTimes(3)
  })

  it('opens new windows externally', () => {
    setup()
    act(() => {
      webView().props.onOpenWindow?.({ nativeEvent: { targetUrl: 'https://pay.example/checkout' } })
      webView().props.onOpenWindow?.({ nativeEvent: { targetUrl: 'javascript:void(0)' } })
    })
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
    expect(Linking.openURL).toHaveBeenCalledWith('https://pay.example/checkout')
  })
})

describe('LinkModal – top-frame origin check (SR-8)', () => {
  const FOREIGN = 'https://attacker.example/login'
  const changeTo = (url: string, canGoBack: boolean) =>
    act(() => {
      webView().props.onNavigationStateChange?.({ url, canGoBack })
    })
  const shield = () => screen.queryByTestId('meshpay-link-shield')

  it('stops a foreign top-frame document and goes back to Link once per navigation', () => {
    const { onExit, onError } = setup()
    postFromLink({ type: 'loaded' })
    // Android reports one navigation several times (history update, page start,
    // page finish); a POST never reached onShouldStartLoadWithRequest.
    changeTo(FOREIGN, true)
    changeTo(FOREIGN, true)
    changeTo(FOREIGN, true)
    expect(webView().stopLoading).toHaveBeenCalledTimes(1)
    expect(webView().goBack).toHaveBeenCalledTimes(1)
    expect(Linking.openURL).not.toHaveBeenCalled()
    expect(shield()).toBeTruthy()
    expect(screen.getByTestId('meshpay-link-close')).toBeTruthy()

    changeTo(LINK_PAGE, false)
    expect(shield()).toBeNull()
    expect(screen.queryByTestId('meshpay-link-close')).toBeNull()
    expect(onExit).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it('checks again for the next foreign navigation after returning to Link', () => {
    setup()
    postFromLink({ type: 'loaded' })
    changeTo(FOREIGN, true)
    changeTo(LINK_PAGE, false)
    changeTo('https://other.example/', true)
    expect(webView().stopLoading).toHaveBeenCalledTimes(2)
    expect(webView().goBack).toHaveBeenCalledTimes(2)
  })

  it('ends the session when there is no Link page to go back to', () => {
    const { onError } = setup()
    changeTo(FOREIGN, false)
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
    changeTo(FOREIGN, false)
    expect(onError).not.toHaveBeenCalled()
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })

  it('Android back while going back to Link closes instead of going back twice', () => {
    setup()
    postFromLink({ type: 'loaded' })
    changeTo(FOREIGN, true)
    act(() => {
      screen.UNSAFE_getByType(require('react-native').Modal).props.onRequestClose()
    })
    expect(webView().goBack).toHaveBeenCalledTimes(1)
    expect(webView().injectJavaScript).toHaveBeenCalledWith(CLOSE_REQUESTED)
  })

  it.each([
    'https://link.sbx.meshpay.com/',
    'https://link.meshpay.com:8443/',
    'http://link.meshpay.com/',
    'https://link.meshpay.com@attacker.example/'
  ])('treats %s as foreign', url => {
    setup()
    changeTo(url, true)
    expect(webView().stopLoading).toHaveBeenCalledTimes(1)
  })

  it.each([LINK_PAGE, `${LINK_PAGE}deposit?step=2`, 'about:blank'])('leaves %s alone', url => {
    setup()
    changeTo(url, true)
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

  it('goes back in WebView history first, then closes', () => {
    const { onExit } = setup()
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
    act(() => jest.advanceTimersByTime(CLOSE_GRACE_MS))
    expect(onExit).toHaveBeenCalledWith({ status: 'canceled' })
  })
})
