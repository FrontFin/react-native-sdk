import { SDK_PLATFORM } from './constants'
import { ALLOWED_ABOUT_PAGES } from './origin'
import type { LinkExitSummary, LinkLoadSummary, LinkVerifyResult } from './types'

/**
 * Messages from Link that the SDK acts on. Link also posts `transferFinished`,
 * `withdrawalRequested` and `brokerageAccountAccessToken` to React Native hosts;
 * they are dropped, because their payloads carry user data and broker credentials.
 * `alive` is the answer to a liveness check, sent by the SDK's own wrapper.
 */
export type LinkMessage =
  | { type: 'close'; summary: LinkExitSummary }
  | { type: 'loaded'; summary: LinkLoadSummary }
  | { type: 'alive'; id: number }

// Every message from Link's main-frame document carries this prefix and the
// session nonce. A subframe, or a page that is not Link, cannot read the nonce,
// so it cannot forge a message, whatever URL the native event reports.
const ENVELOPE_PREFIX = 'meshpay-bridge:'

// First statement of every injected function that holds the nonce or a check id.
// A strict function cannot be reached through `fn.caller` or a stack trace's
// `getFunction()`, so a foreign page that hooked a built-in it calls (such as
// `toLowerCase`) cannot read the function's source.
const STRICT = "'use strict';"

/** Random per-session secret, made here so it never depends on the token. */
export function createNonce(): string {
  const bytes = new Uint8Array(16)
  const random = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => unknown } })
    .crypto
  if (typeof random?.getRandomValues === 'function') {
    random.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Parse a message that came through the SDK's `window.ReactNativeWebView` wrapper.
 * Anything without the session nonce, with invalid JSON, a non-object or an
 * unknown `type` yields `null` and never throws.
 */
export function parseLinkMessage(data: unknown, nonce: string): LinkMessage | null {
  const head = `${ENVELOPE_PREFIX}${nonce}:`
  if (!nonce || typeof data !== 'string' || !data.startsWith(head)) {
    return null
  }
  let message: unknown
  try {
    message = JSON.parse(data.slice(head.length))
  } catch {
    return null
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) {
    return null
  }
  const { type, payload, id } = message as { type?: unknown; payload?: unknown; id?: unknown }
  if (type === 'close') {
    return { type: 'close', summary: parseExitSummary(payload) }
  }
  if (type === 'loaded') {
    return { type: 'loaded', summary: parseLoadSummary(payload) }
  }
  if (type === 'alive' && typeof id === 'number') {
    return { type: 'alive', id }
  }
  return null
}

/**
 * Reads the `close` payload. Older Link builds post `close` with no payload, or
 * with only `page` and `status`. Only an explicit `success` counts, so `success`
 * is never reported unless Link says so. `outcome`, `flow` and `failureReason`
 * are open strings and pass through as sent. A field of the wrong type is left
 * out, never thrown on.
 */
export function parseExitSummary(payload: unknown): LinkExitSummary {
  const fields = asRecord(payload)
  const summary: LinkExitSummary = {
    status: fields.status === 'success' ? 'success' : 'canceled'
  }
  const outcome = asString(fields.outcome)
  const flow = asString(fields.flow)
  const step = asString(fields.step)
  const failureReason = asString(fields.failureReason)
  const transferId = asString(fields.transferId)
  const verifyResult = asVerifyResult(fields.verifyResult)
  if (outcome !== undefined) {
    summary.outcome = outcome
  }
  if (flow !== undefined) {
    summary.flow = flow
  }
  if (step !== undefined) {
    summary.step = step
  }
  if (failureReason !== undefined) {
    summary.failureReason = failureReason
  }
  if (transferId !== undefined) {
    summary.transferId = transferId
  }
  if (verifyResult !== undefined) {
    summary.verifyResult = verifyResult
  }
  return summary
}

/**
 * Reads the `loaded` payload. Older Link builds post `loaded` with no payload;
 * they are the normal Link, so a missing or unknown value reads as `normal` / 1.
 */
export function parseLoadSummary(payload: unknown): LinkLoadSummary {
  const fields = asRecord(payload)
  return {
    mode: fields.mode === 'backup' ? 'backup' : 'normal',
    tier: fields.tier === 2 ? 2 : 1
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

// A partial or mistyped proof is dropped whole, so a host never checks a
// signature against the wrong message.
function asVerifyResult(value: unknown): LinkVerifyResult | undefined {
  const fields = asRecord(value)
  const { address, message, signedMessageHash, timeStamp, isVerified } = fields
  if (
    typeof address !== 'string' ||
    typeof message !== 'string' ||
    typeof signedMessageHash !== 'string' ||
    typeof timeStamp !== 'number' ||
    !Number.isFinite(timeStamp) ||
    isVerified !== true
  ) {
    return undefined
  }
  return { address, message, signedMessageHash, timeStamp, isVerified }
}

/**
 * Run at document start in the main frame. On Link's origin it announces the host
 * before any of Link's code runs (`isLegacySdk()` and Link's analytics read these
 * globals) and wraps `window.ReactNativeWebView`, so each message carries the
 * nonce. Any other top-frame document (one that slipped past
 * `onShouldStartLoadWithRequest`, such as an Android POST) is stopped and emptied
 * before its own scripts run, while the native side sends it back to Link. On
 * iOS this runs before any page script. On Android it is best effort, because
 * react-native-webview evaluates it from `onPageStarted`, so the SDK runs it
 * again on load events.
 *
 * The wrapper keeps the original bridge object and calls it as a method: the
 * Android bridges throw when `postMessage` is called detached. It builds the
 * envelope by plain concatenation, and it tracks, per document, whether Link has
 * posted `loaded`, so `meshAliveCheck` can answer a liveness check. Running the
 * script again in the same document changes nothing. The function is strict, so a
 * foreign page cannot read the nonce from it through a hooked built-in.
 */
export function buildDocumentStartScript(
  version: string,
  linkOrigin: string,
  nonce: string
): string {
  return (
    `(function () {${STRICT}` +
    `if (location.origin === ${JSON.stringify(linkOrigin)}) {` +
    `window.meshSdkPlatform = ${JSON.stringify(SDK_PLATFORM)};` +
    `window.meshSdkVersion = ${JSON.stringify(version)};` +
    'var orig = window.ReactNativeWebView;' +
    "if (orig && typeof orig.postMessage === 'function' && typeof orig.meshAliveCheck !== 'function') {" +
    `var head = ${JSON.stringify(`${ENVELOPE_PREFIX}${nonce}:`)};` +
    'var parse = JSON.parse;' +
    'var loaded = false;' +
    'var wrapper = {' +
    'postMessage: function (data) {' +
    "if (typeof data !== 'string') { return; }" +
    "try { var m = parse(data); if (m && m.type === 'loaded') { loaded = true; } } catch (e) {}" +
    'orig.postMessage(head + data);' +
    '},' +
    'meshAliveCheck: function (id) {' +
    'if (loaded) { orig.postMessage(head + \'{"type":"alive","id":\' + id + \'}\'); }' +
    '}' +
    '};' +
    // Not frozen: react-native-webview writes `injectedObjectJson` onto the bridge.
    'window.ReactNativeWebView = wrapper;' +
    '}' +
    `} else if (${JSON.stringify(ALLOWED_ABOUT_PAGES)}.indexOf(location.href.toLowerCase()) === -1) {` +
    'window.stop();' +
    "if (document.documentElement) { document.documentElement.innerHTML = ''; }" +
    '}' +
    '})();true;'
  )
}

/**
 * Asks the current document whether it is a Link that has loaded. Only a Link
 * document that has seen `loaded` answers, with `alive` and the same `id`.
 */
export function buildLivenessCheckScript(id: number): string {
  return (
    `(function () {${STRICT}` +
    'var bridge = window.ReactNativeWebView;' +
    `if (bridge && typeof bridge.meshAliveCheck === 'function') { bridge.meshAliveCheck(${id}); }` +
    '})();true;'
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
