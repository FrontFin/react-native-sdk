import { getOrigin, getScheme, isAllowedAboutPage, isFromLinkOrigin } from './origin'

export type NavigationDecision =
  | { action: 'load' }
  | { action: 'block' }
  /** Hand `url` to the OS (wallet app, exchange app or browser). When opening it
   *  fails and `fallbackUrl` is set, open that instead. */
  | { action: 'open-external'; url: string; fallbackUrl?: string }

/**
 * Schemes never loaded or handed to the OS from web content. `javascript:` and
 * `data:` execute in whatever context receives them; `file:` and `content:`
 * reach local storage; `android-app:` addresses an arbitrary component;
 * `blob:` is meaningless outside the page; `http:` is cleartext.
 */
const BLOCKED_SCHEMES = new Set([
  'javascript',
  'data',
  'file',
  'content',
  'android-app',
  'blob',
  'http'
])

const LOAD: NavigationDecision = { action: 'load' }
const BLOCK: NavigationDecision = { action: 'block' }

/**
 * Where a WebView navigation request goes (solution design §2.6, vectors N1–N9).
 *
 * - The session's own Link origin loads in the WebView; any other `https` page in
 *   the main frame (OAuth, on-ramp, exchange handoff) opens externally, so
 *   universal links and App Links can reach the wallet or exchange app.
 * - Subframes may load any `https` page (captcha, payment iframes). On Android,
 *   react-native-webview always reports `isTopFrame: true` and drops
 *   `isForMainFrame`, so a navigation inside an iframe (a click, some redirects)
 *   is treated as main-frame and opens externally. An iframe's initial load never
 *   reaches this callback on Android, so captcha and payment iframes still load.
 * - Custom schemes (wallet deep links) go to the OS.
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
  return externalAppDecision(url, scheme)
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
 * Android `intent://` URL → the plain deep link it describes, plus its
 * `browser_fallback_url`. Only the scheme, path and an `https` fallback are used;
 * `package`, `component` and extras are ignored, so a crafted URL cannot address
 * an arbitrary app component.
 *
 * `intent://wc?uri=x#Intent;scheme=metamask;package=io.metamask;end`
 * → `metamask://wc?uri=x`
 */
function intentDecision(url: string): NavigationDecision {
  const fragmentIndex = url.indexOf('#Intent;')
  if (fragmentIndex === -1) {
    return BLOCK
  }
  const target = url.slice('intent://'.length, fragmentIndex)
  const fields = new Map<string, string>()
  for (const part of url.slice(fragmentIndex + '#Intent;'.length).split(';')) {
    const separator = part.indexOf('=')
    if (separator > 0) {
      fields.set(part.slice(0, separator), part.slice(separator + 1))
    }
  }

  const fallbackUrl = decodeFallback(fields.get('S.browser_fallback_url'))
  const scheme = fields.get('scheme')?.toLowerCase()
  const launchable =
    scheme !== undefined &&
    /^[a-z][a-z0-9+.-]*$/.test(scheme) &&
    !BLOCKED_SCHEMES.has(scheme) &&
    scheme !== 'intent' &&
    scheme !== 'about'

  if (launchable) {
    return fallbackUrl
      ? { action: 'open-external', url: `${scheme}://${target}`, fallbackUrl }
      : { action: 'open-external', url: `${scheme}://${target}` }
  }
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
