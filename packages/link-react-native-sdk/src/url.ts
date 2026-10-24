import { LINK_URLS } from './constants'
import { getOrigin } from './origin'
import type { LinkOptions, LinkTheme } from './types'

export type BuiltLinkUrl = {
  href: string
  /** Origin of the Link page. Bridge messages from any other origin are ignored. */
  origin: string
}

/** The device appearance, as reported by `useColorScheme()`. */
export type DeviceColorScheme = 'light' | 'dark' | null | undefined

/**
 * Build the Link UI URL exactly like `buildLinkUrl` in `@meshpayhq/link-web-sdk`:
 * parameters in the order `token`, `clientId`, `lng`, `th`, `flow`,
 * `integrationId`, `fiatCur`, each only when set, form-encoded.
 *
 * Throws when `token` or `clientId` is blank, so a misconfigured integration
 * fails at call time instead of opening a broken Link.
 */
export function buildLinkUrl(
  token: string,
  clientId: string,
  options: LinkOptions,
  colorScheme: DeviceColorScheme
): BuiltLinkUrl {
  const trimmedToken = typeof token === 'string' ? token.trim() : ''
  if (trimmedToken.length === 0) {
    throw new Error('LinkModal: token is required')
  }
  const trimmedClientId = typeof clientId === 'string' ? clientId.trim() : ''
  if (trimmedClientId.length === 0) {
    throw new Error('LinkModal: clientId is required')
  }

  const {
    environment = 'prod',
    language,
    theme,
    flow,
    integrationId,
    displayFiatCurrency,
    linkUrl
  } = options

  // `linkUrl` (advanced/testing) overrides the environment→URL map, but ONLY for a
  // LocalCan tunnel (https://*.localcan.dev). Anything else is ignored in favour of
  // the environment default, so a stray or untrusted value can never redirect Link
  // to an arbitrary origin.
  const base =
    linkUrl && isLocalCanTunnel(linkUrl) ? linkUrl : (LINK_URLS[environment] ?? LINK_URLS.prod)

  const params: Array<[string, string]> = [
    ['token', trimmedToken],
    ['clientId', trimmedClientId]
  ]
  if (language) {
    params.push(['lng', language])
  }
  if (theme) {
    params.push(['th', resolveTheme(theme, colorScheme)])
  }
  if (flow) {
    params.push(['flow', JSON.stringify(flow)])
  }
  if (integrationId) {
    params.push(['integrationId', integrationId])
  }
  // `fiatCur` is legacy Link's own parameter name, kept so one host URL works on
  // both Link versions. Passed through unvalidated on purpose: Link and the API
  // validate it.
  if (displayFiatCurrency) {
    params.push(['fiatCur', displayFiatCurrency])
  }

  const href = appendQuery(base, params)
  // `base` is either a constant or an origin-checked tunnel URL, so it always has one.
  const origin = getOrigin(href) as string
  return { href, origin }
}

/** `light` or `dark`; `system` follows the device appearance (light when unknown). */
export function resolveTheme(theme: LinkTheme, colorScheme: DeviceColorScheme): 'light' | 'dark' {
  if (theme !== 'system') {
    return theme
  }
  return colorScheme === 'dark' ? 'dark' : 'light'
}

/** True only for an `https://*.localcan.dev` tunnel URL. Subdomains only: the
 *  apex `localcan.dev` is the vendor site, not a tunnel. */
function isLocalCanTunnel(value: string): boolean {
  const origin = getOrigin(value)
  if (!origin?.startsWith('https://')) {
    return false
  }
  const host = origin.slice('https://'.length).split(':')[0] ?? ''
  return host.endsWith('.localcan.dev')
}

function appendQuery(base: string, params: Array<[string, string]>): string {
  const hashIndex = base.indexOf('#')
  const withoutHash = hashIndex === -1 ? base : base.slice(0, hashIndex)
  const hash = hashIndex === -1 ? '' : base.slice(hashIndex)
  // `new URL('https://host').toString()` is `https://host/`; match it.
  const withPath = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*$/i.test(withoutHash)
    ? `${withoutHash}/`
    : withoutHash
  const query = params.map(([key, value]) => `${formEncode(key)}=${formEncode(value)}`).join('&')
  const separator = withPath.includes('?') ? '&' : '?'
  return `${withPath}${separator}${query}${hash}`
}

/** application/x-www-form-urlencoded, byte-for-byte like `URLSearchParams`. */
function formEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()~]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+')
}
