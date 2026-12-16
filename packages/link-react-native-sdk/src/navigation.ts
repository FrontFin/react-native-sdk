import { getOrigin, getScheme, isAllowedAboutPage, isFromLinkOrigin } from './origin'

export type NavigationDecision =
  | { action: 'load' }
  | { action: 'block' }
  /** Hand `url` to the OS (wallet app, exchange app or browser). */
  | { action: 'open-external'; url: string }

/**
 * Schemes never loaded or handed to the OS from web content. `javascript:` and
 * `data:` execute in whatever context receives them; `file:` and `content:`
 * reach local storage; `android-app:` addresses an arbitrary component;
 * `blob:` is meaningless outside the page; `http:` is cleartext. `itms-services`
 * installs enterprise apps. Call, text, video call and email handlers (`tel`,
 * `telprompt`, `callto`, `sms`, `smsto`, `mms`, `mmsto`, `wtai`, `facetime`,
 * `facetime-audio`, `facetime-prompt` and `mailto`) start calls, texts and
 * emails. Link never sends them.
 */
const BLOCKED_SCHEMES = new Set([
  'javascript',
  'data',
  'file',
  'content',
  'android-app',
  'blob',
  'http',
  'itms-services',
  'tel',
  'sms',
  'facetime',
  'mailto',
  'telprompt',
  'callto',
  'facetime-audio',
  'facetime-prompt',
  'smsto',
  'mms',
  'mmsto',
  'wtai'
])

const LOAD: NavigationDecision = { action: 'load' }
const BLOCK: NavigationDecision = { action: 'block' }

/**
 * Where a WebView navigation request goes (solution design §2.6, vectors N1 to N8, N10 to N12).
 *
 * - The session's own Link origin loads in the WebView; any other `https` page in
 *   the main frame (OAuth, on-ramp, exchange handoff) opens externally, so
 *   universal links and App Links can reach the wallet or exchange app.
 * - Subframes may load any `https` page (captcha, payment iframes) and the allowed
 *   `about:` pages. Nothing else loads or opens from a subframe. On Android,
 *   react-native-webview always reports `isTopFrame: true` and drops
 *   `isForMainFrame`, so a navigation inside an iframe (a click, some redirects)
 *   is treated as main-frame and opens externally. An iframe's initial load never
 *   reaches this callback on Android, so captcha and payment iframes still load.
 * - Custom schemes (wallet deep links) go to the OS, from the top frame only.
 */
export function decideNavigation(
  url: string,
  isTopFrame: boolean,
  linkOrigin: string
): NavigationDecision {
  const scheme = getScheme(url)
  if (!scheme || BLOCKED_SCHEMES.has(scheme)) {
    return BLOCK
  }
  if (scheme === 'about') {
    return isAllowedAboutPage(url) ? LOAD : BLOCK
  }
  if (scheme === 'https') {
    if (!isTopFrame || isFromLinkOrigin(url, linkOrigin)) {
      return LOAD
    }
    return { action: 'open-external', url }
  }
  // Only the top frame may start another app.
  return isTopFrame ? externalAppDecision(url, scheme) : BLOCK
}

/**
 * Whether a top-frame document that has already started loading is outside the
 * session's Link origin, so it must not stay in the WebView.
 *
 * Second gate behind `decideNavigation`. On Android, react-native-webview backs
 * `onShouldStartLoadWithRequest` with `shouldOverrideUrlLoading`, which Android
 * never calls for POST navigations (e.g. a `target=_top` form in an iframe), and
 * which the library lets through when JS does not answer in time. Every other
 * page in the main frame is opened externally, so a foreign document here got
 * past the first gate.
 */
export function isForeignTopFrameDocument(url: string, linkOrigin: string): boolean {
  return !isAllowedAboutPage(url) && !isFromLinkOrigin(url, linkOrigin)
}

/**
 * Whether `url` differs from the `previous` top-frame URL only by its fragment,
 * which is a same-document navigation. The same URL again is a reload, not this,
 * and so is a URL with no fragment: a browser always loads that as a new document.
 * Used for liveness only, never to trust a page.
 */
export function isFragmentNavigation(url: string, previous: string | undefined): boolean {
  return (
    previous !== undefined &&
    url !== previous &&
    url.includes('#') &&
    url.split('#', 1)[0] === previous.split('#', 1)[0]
  )
}

/**
 * Where a `window.open()` / `target="_blank"` request goes. A new window never
 * opens inside the SDK: `https` and wallet schemes leave the app, anything else
 * is dropped.
 */
export function decideNewWindow(url: string): NavigationDecision {
  const scheme = getScheme(url)
  if (!scheme || BLOCKED_SCHEMES.has(scheme) || scheme === 'about') {
    return BLOCK
  }
  if (scheme === 'https') {
    return { action: 'open-external', url }
  }
  return externalAppDecision(url, scheme)
}

function externalAppDecision(url: string, scheme: string): NavigationDecision {
  if (scheme === 'intent') {
    return intentDecision(url)
  }
  // Deliberately not gated on `Linking.canOpenURL`: on Android 11+ it is
  // package-visibility filtered and answers false for wallets the integrator's
  // manifest does not list, and iOS caps `LSApplicationQueriesSchemes` at 50.
  return { action: 'open-external', url }
}

/**
 * Android `intent://` URL: only its `https` `S.browser_fallback_url` is opened,
 * or the URL is blocked when it has none. The intent's own scheme, package,
 * component, selector and extras are ignored: the named package may be absent,
 * and then another app could claim the scheme.
 *
 * `intent://wc#Intent;scheme=metamask;S.browser_fallback_url=https%3A%2F%2Fa.example;end`
 * opens `https://a.example`
 */
function intentDecision(url: string): NavigationDecision {
  const fragmentIndex = url.indexOf('#Intent;')
  if (fragmentIndex === -1) {
    return BLOCK
  }
  const key = 'S.browser_fallback_url='
  const field = url
    .slice(fragmentIndex + '#Intent;'.length)
    .split(';')
    .find(part => part.startsWith(key))
  const fallbackUrl = decodeFallback(field?.slice(key.length))
  return fallbackUrl ? { action: 'open-external', url: fallbackUrl } : BLOCK
}

function decodeFallback(value: string | undefined): string | undefined {
  if (!value) {
    return undefined
  }
  try {
    const decoded = decodeURIComponent(value)
    return getScheme(decoded) === 'https' && getOrigin(decoded) ? decoded : undefined
  } catch {
    return undefined
  }
}
