const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/**
 * The theme carried in the session token, or `undefined` when it carries none.
 *
 * The token is either a raw code (legacy) or a base64url-encoded JSON envelope such
 * as `{"v":1,"c":"<code>","th":"LINK_THEME_DARK"}`. It is parsed the way Link parses
 * it: valid only as an object with a numeric `v` and a non-empty string `c`. Only
 * `LINK_THEME_LIGHT` and `LINK_THEME_DARK` count. Never throws, never logs.
 */
export function readTokenTheme(token: string): 'light' | 'dark' | undefined {
  const json = decodeBase64Url(token)
  if (json === undefined) {
    return undefined
  }
  let envelope: unknown
  try {
    envelope = JSON.parse(json)
  } catch {
    return undefined
  }
  if (typeof envelope !== 'object' || envelope === null || Array.isArray(envelope)) {
    return undefined
  }
  const { v, c, th } = envelope as Record<string, unknown>
  if (typeof v !== 'number' || typeof c !== 'string' || c.length === 0) {
    return undefined
  }
  if (th === 'LINK_THEME_LIGHT') {
    return 'light'
  }
  if (th === 'LINK_THEME_DARK') {
    return 'dark'
  }
  return undefined
}

/**
 * base64url (padding optional) to a UTF-8 string, or `undefined` when the input is
 * not valid base64. A pure decoder: `atob` is missing on some supported engines.
 */
export function decodeBase64Url(input: string): string | undefined {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/')
  while (base64.length % 4 !== 0) {
    base64 += '='
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    return undefined
  }
  // Padded to a multiple of 4 with at most two `=`, so no dangling 6-bit group is left.
  const data = base64.replace(/=+$/, '')
  let encoded = ''
  let buffer = 0
  let bits = 0
  for (const char of data) {
    buffer = ((buffer << 6) | BASE64_ALPHABET.indexOf(char)) & 0xffff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      encoded += `%${((buffer >> bits) & 0xff).toString(16).padStart(2, '0')}`
    }
  }
  try {
    return decodeURIComponent(encoded)
  } catch {
    // Not UTF-8, so not a JSON envelope.
    return undefined
  }
}
