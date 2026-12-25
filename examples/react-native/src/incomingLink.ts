import type { LinkEnvironment } from '@meshpayhq/link-react-native-sdk'

/** What `mfs-rn://link?token=…` carries, decoded from the link token. */
export interface IncomingLink {
  token: string
  clientId: string
  environment: LinkEnvironment
}

/** Link hosts, as in the SDK and mesh-link-token-cli. Any other host is not a test link. */
const environments: Record<string, LinkEnvironment> = {
  'link.meshpay.com': 'prod',
  'link.sbx.meshpay.com': 'sbx',
  'link.dev.meshpay.com': 'dev'
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/**
 * Reads `mfs-rn://link?token=<link token>`, as `mesh-token --app mfs-rn`
 * (mesh-link-token-cli) sends it. The link token is the Link URL, base64-encoded:
 * `https://link.<env>.meshpay.com/?token=…&clientId=…`; a percent-encoded plain
 * URL also works. Returns `null` for any other URL. Never log the result: it
 * carries a session token.
 */
export function parseIncomingLink(url: string | null | undefined): IncomingLink | null {
  // Parsed by hand: React Native's URL has no working searchParams.
  const linkToken = queryParam(url, /^mfs-rn:\/\/link\/?\?/)
  if (!linkToken) {
    return null
  }
  const linkUrl = linkToken.startsWith('https://') ? linkToken : decodeBase64(linkToken)
  const host = linkUrl?.match(/^https:\/\/([^/?#:]+)[/?]/)?.[1]
  const environment = host ? environments[host] : undefined
  const token = queryParam(linkUrl, /^https:\/\/[^?#]*\?/, 'token')
  const clientId = queryParam(linkUrl, /^https:\/\/[^?#]*\?/, 'clientId')
  if (!environment || !token || !clientId) {
    return null
  }
  return { token, clientId, environment }
}

/** A trimmed, percent-decoded query parameter of `url` after `prefix`, or `null`. */
function queryParam(url: string | null | undefined, prefix: RegExp, name = 'token'): string | null {
  const query = url?.match(prefix) ? url.slice(url.indexOf('?') + 1).split('#')[0] : undefined
  const raw = query
    ?.split('&')
    .find(pair => pair.startsWith(`${name}=`))
    ?.slice(name.length + 1)
  if (!raw) {
    return null
  }
  try {
    return decodeURIComponent(raw).trim() || null
  } catch {
    return null
  }
}

/** Base64 or base64url to a UTF-8 string, or `undefined`. `atob` is not on every engine. */
function decodeBase64(input: string): string | undefined {
  const data = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')
  if (!/^[A-Za-z0-9+/]*$/.test(data)) {
    return undefined
  }
  let encoded = ''
  let buffer = 0
  let bits = 0
  for (const char of data) {
    buffer = ((buffer << 6) | BASE64.indexOf(char)) & 0xffff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      encoded += `%${((buffer >> bits) & 0xff).toString(16).padStart(2, '0')}`
    }
  }
  try {
    return decodeURIComponent(encoded)
  } catch {
    return undefined
  }
}
