import type { LinkFlowConfig } from './flow-config'

/** Which hosted Link deployment to open. */
export type LinkEnvironment = 'dev' | 'prod' | 'sbx'

export type LinkTheme = 'dark' | 'light' | 'system'

export type LinkErrorCode =
  /**
   * The Link page failed to load (network error or an HTTP error on the page
   * itself), or Link was not opened because `token` or `clientId` is blank.
   */
  | 'load-error'
  /** The Link page did not load within the timeout. */
  | 'load-timeout'
  /** The WebView's content process died mid-session and the session cannot resume. */
  | 'session-interrupted'

/**
 * Reported via `onError` when Link can't be shown or can't continue. `message` is
 * for developers only: it never contains the token, the Link URL or a stack trace.
 */
export type LinkError = {
  code: LinkErrorCode
  message: string
}

/**
 * How the session ended, as reported by Link.
 * - `success` — the user completed the target action (e.g. submitted the
 *   transfer, finished verify / connect).
 * - `canceled` — anything else: the user dropped out, the last attempt failed,
 *   or the session ended without Link reporting a status.
 */
export type LinkExitStatus = 'success' | 'canceled'

/** Passed to `onExit` when the session ends. */
export type LinkExitSummary = {
  status: LinkExitStatus
}

export type LinkOptions = {
  /** Defaults to `prod`. */
  environment?: LinkEnvironment
  /** UI language as a locale code (e.g. `'es'`, `'pt-BR'`), passed to Link as `lng`. */
  language?: string
  /** `system` is resolved from the device appearance when Link opens. */
  theme?: LinkTheme
  /** Which screen Link opens on. Passed to Link as JSON, never validated here. */
  flow?: LinkFlowConfig
  /** Pre-select a wallet integration so Link opens straight to its connect step. */
  integrationId?: string
  /** ISO 4217 code (e.g. `'DKK'`) for the currency Link shows and quotes amounts in. */
  displayFiatCurrency?: string
  /** Advanced / testing only: load Link from a LocalCan tunnel (`https://*.localcan.dev`). */
  linkUrl?: string
}

export type LinkModalProps = {
  /** Opens Link when it becomes `true`. Setting it to `false` closes the session. */
  visible: boolean
  /** Session token from `POST /v2/sessions`, minted by your backend. */
  token: string
  /** Your Mesh client ID; required, throws during render when blank. */
  clientId: string
  /** Optional Link settings: environment, language, theme, flow and more. */
  options?: LinkOptions
  /** Called once when the session ends normally. */
  onExit?: (summary: LinkExitSummary) => void
  /** Called once when Link can't be shown or can't continue. Never called
   *  together with `onExit` for the same session. */
  onError?: (error: LinkError) => void
}

/** Imperative handle for `<LinkModal ref={…}>`. */
export type LinkModalHandle = {
  /** Closes the active session; same as setting `visible` to `false`. */
  close: () => void
}
