import { LINK_URLS } from './constants'
import type { LinkOptions, LinkTheme } from './types'

export type BuiltLinkUrl = {
  href: string
  /** Origin of the Link page. Bridge messages from any other origin are ignored. */
  origin: string
}

/** The device appearance, as reported by `useColorScheme()`. */
export type DeviceColorScheme = 'light' | 'dark' | null | undefined

/**
 * Build the Link UI URL per the shared Link URL contract: parameters in the
 * order `token`, `clientId`, `lng`, `th`, `integrationId`, `fiatCur`, each only
 * when set, form-encoded.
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

  const { environment = 'prod', language, theme, integrationId, displayFiatCurrency } = options
  // A bare origin, so it is also the origin bridge messages must come from. An own-key
  // check, so an untyped value such as 'constructor' falls back to prod instead of
  // reaching Object.prototype. Not Object.hasOwn: JSC on Android and iOS < 15.4 lack it.
  const origin = Object.keys(LINK_URLS).includes(environment)
    ? LINK_URLS[environment]
    : LINK_URLS.prod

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
  if (integrationId) {
    params.push(['integrationId', integrationId])
  }
  if (displayFiatCurrency) {
    params.push(['fiatCur', displayFiatCurrency])
  }

  const query = params.map(([key, value]) => `${formEncode(key)}=${formEncode(value)}`).join('&')
  // `new URL(origin).toString()` adds the trailing `/`; match it.
  const href = `${origin}/?${query}`
  return { href, origin }
}

/** `light` or `dark`; `system` follows the device appearance (light when unknown). */
export function resolveTheme(theme: LinkTheme, colorScheme: DeviceColorScheme): 'light' | 'dark' {
  if (theme !== 'system') {
    return theme
  }
  return colorScheme === 'dark' ? 'dark' : 'light'
}

/** application/x-www-form-urlencoded, byte-for-byte like `URLSearchParams`. */
function formEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()~]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+')
}
