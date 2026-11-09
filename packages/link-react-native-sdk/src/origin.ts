// React Native's URL polyfill is incomplete (no reliable `origin`, and
// `searchParams` mutators are not implemented on every version), so URLs are
// handled with these small, strict helpers instead.

const SCHEME = /^([a-z][a-z0-9+.-]*):/i
const SCHEME_AND_AUTHORITY = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i
const HOST_AND_PORT = /^([a-z0-9.-]+)(?::(\d{1,5}))?$/i
const DEFAULT_PORTS: Record<string, string> = { http: '80', https: '443' }

/** Lower-case scheme of `url` (`'https'`, `'metamask'`, …), or `undefined`. */
export function getScheme(url: string): string | undefined {
  if (/\s/.test(url)) {
    return undefined
  }
  return SCHEME.exec(url)?.[1]?.toLowerCase()
}

/**
 * `scheme://host[:port]` of a hierarchical URL, lower-cased with the default port
 * dropped, or `undefined` when there is none. URLs with credentials
 * (`https://a@b`) or whitespace are rejected rather than normalised.
 */
export function getOrigin(url: string): string | undefined {
  if (/\s/.test(url)) {
    return undefined
  }
  const match = SCHEME_AND_AUTHORITY.exec(url)
  const scheme = match?.[1]?.toLowerCase()
  const authority = match?.[2]
  if (!scheme || !authority || authority.includes('@')) {
    return undefined
  }
  const hostAndPort = HOST_AND_PORT.exec(authority)
  const host = hostAndPort?.[1]?.toLowerCase()
  if (!host) {
    return undefined
  }
  const port = hostAndPort?.[2]
  const keepPort = port !== undefined && port !== DEFAULT_PORTS[scheme]
  return `${scheme}://${host}${keepPort ? `:${port}` : ''}`
}

/** `about:` pages a frame may legitimately load (e.g. captcha iframes). */
export const ALLOWED_ABOUT_PAGES: readonly string[] = ['about:blank', 'about:srcdoc']

/** True for the `about:` pages in `ALLOWED_ABOUT_PAGES`, ignoring case. */
export function isAllowedAboutPage(url: string): boolean {
  return ALLOWED_ABOUT_PAGES.includes(url.toLowerCase())
}

/** True when `pageUrl` is on the session's Link origin. */
export function isFromLinkOrigin(pageUrl: string | undefined, linkOrigin: string): boolean {
  return pageUrl !== undefined && getOrigin(pageUrl) === linkOrigin
}
