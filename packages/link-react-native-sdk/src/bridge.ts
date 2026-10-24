import { SDK_PLATFORM } from './constants'
import { log } from './logger'
import { getOrigin } from './origin'
import type { LinkExitStatus } from './types'

/**
 * Messages from Link that the SDK acts on. Link also posts `transferFinished`,
 * `withdrawalRequested` and `brokerageAccountAccessToken` to React Native hosts;
 * they are dropped, because their payloads carry user data and broker credentials.
 */
export type LinkMessage = { type: 'close'; status: LinkExitStatus } | { type: 'loaded' }

/**
 * Parse a `window.ReactNativeWebView.postMessage` payload from Link. Anything
 * that is not a known message — invalid JSON, a non-object, a missing `type` —
 * yields `null` and never throws. In development builds every incoming message
 * is logged as received.
 */
export function parseLinkMessage(data: unknown): LinkMessage | null {
  log('message received', data)
  let message: unknown = data
  if (typeof data === 'string') {
    try {
      message = JSON.parse(data)
    } catch {
      return null
    }
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) {
    return null
  }
  const { type, payload } = message as { type?: unknown; payload?: unknown }
  if (type === 'close') {
    // Older Link builds post `close` with no payload. Only an explicit `success`
    // counts, so `success` is never reported unless Link says so.
    const status = (payload as { status?: unknown } | null | undefined)?.status
    return { type: 'close', status: status === 'success' ? 'success' : 'canceled' }
  }
  if (type === 'loaded') {
    return { type: 'loaded' }
  }
  return null
}

/** True when a bridge message came from the session's own Link origin. */
export function isFromLinkOrigin(pageUrl: string | undefined, linkOrigin: string): boolean {
  return pageUrl !== undefined && getOrigin(pageUrl) === linkOrigin
}

/**
 * Run at document start in the main frame: announces the host to Link before
 * any of its code runs. `isLegacySdk()` and Link's analytics read these globals.
 */
export function buildDocumentStartScript(version: string): string {
  return (
    `window.meshSdkPlatform = ${JSON.stringify(SDK_PLATFORM)};` +
    `window.meshSdkVersion = ${JSON.stringify(version)};` +
    'true;'
  )
}

/** The `meshSDKSpecs` handshake, sent after Link reports `loaded`. No `origin`:
 *  the native transport does not need one. */
export function buildSdkSpecsScript(version: string): string {
  return buildPostMessageScript({
    type: 'meshSDKSpecs',
    payload: { platform: SDK_PLATFORM, version }
  })
}

/** Asks Link to close gracefully, so it can report the session status. */
export function buildCloseRequestedScript(): string {
  return buildPostMessageScript({ type: 'closeRequested' })
}

/**
 * In a top-level WebView `window.parent === window`, so a message posted to the
 * page itself passes Link's "came from the host" check. Values are always
 * JSON-encoded, never concatenated into the script.
 */
function buildPostMessageScript(message: Record<string, unknown>): string {
  return `window.postMessage(${JSON.stringify(message)}, '*');true;`
}
