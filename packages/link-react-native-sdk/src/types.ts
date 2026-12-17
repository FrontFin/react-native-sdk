/** Which hosted Link deployment to open. */
export type LinkEnvironment = 'dev' | 'prod' | 'sbx'

export type LinkTheme = 'dark' | 'light' | 'system'

/**
 * Why Link can't be shown or can't continue.
 *
 * New codes may be added in minor releases, so handle codes you don't know,
 * for example with a `default` branch in a `switch`. Existing codes keep their
 * meaning across 1.x.
 */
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

/**
 * Proof that the user controls a wallet address, from the verify flow. Sent only
 * with the `verified` outcome, and not always (a proof already on file has none).
 */
export type LinkVerifyResult = {
  address: string
  message: string
  /** The wallet's signature of `message`. */
  signedMessageHash: string
  /** When the message was signed, in epoch milliseconds. */
  timeStamp: number
  isVerified: true
}

/**
 * Passed to `onExit` when the session ends. Only `status` is always set: Link
 * builds before this contract, and some early exits, leave the other fields out.
 *
 * Never credit funds from this callback. Use it to drive your UI, and confirm
 * the result on your backend from Mesh webhooks.
 */
export type LinkExitSummary = {
  status: LinkExitStatus
  /**
   * How the session ended. A plain string: Link may add values, so handle
   * unknown ones. Known values are in `LinkExitOutcome`. `pending` means money
   * may have moved: read the transfer by `transferId` or by webhook.
   */
  outcome?: string
  /**
   * The flow the session ran. A plain string: Link may add values. Known values
   * are in `LinkFlow`. Missing when Link closed before its options loaded.
   */
  flow?: string
  /** The last screen Link showed, e.g. `'preview.submittingWallet'`. */
  step?: string
  /**
   * Why the session did not succeed. `USER_CLOSED` with `canceled`; a code with
   * `failed`, or missing when Link has none. Never set on `pending` or a
   * success. A plain string: known values are in `LinkFailureReason`.
   */
  failureReason?: string
  /** The transfer this session points at, when there is exactly one. */
  transferId?: string
  /** Proof of wallet ownership, only with the `verified` outcome. */
  verifyResult?: LinkVerifyResult
}

/** Which Link build is showing. `backup` is reserved for a backup widget. */
export type LinkLoadMode = 'normal' | 'backup'

/** Passed to `onLoad` when Link has loaded. */
export type LinkLoadSummary = {
  mode: LinkLoadMode
  tier: 1 | 2
}

export type LinkOptions = {
  /** Defaults to `prod`. */
  environment?: LinkEnvironment
  /** UI language as a locale code (e.g. `'es'`, `'pt-BR'`), passed to Link as `lng`. */
  language?: string
  /** `system` is resolved from the device appearance when Link opens. */
  theme?: LinkTheme
  /** Pre-select a wallet integration so Link opens straight to its connect step. */
  integrationId?: string
  /** ISO 4217 code (e.g. `'DKK'`) for the currency Link shows and quotes amounts in. */
  displayFiatCurrency?: string
}

export type LinkModalProps = {
  /** Opens Link when it becomes `true`. Setting it to `false` closes the session. */
  visible: boolean
  /** Session token from `POST /v2/sessions`, minted by your backend. */
  token: string
  /** Your Mesh client ID; required. When blank, Link does not open and `onError` gets `load-error`. */
  clientId: string
  /** Optional Link settings: environment, language, theme and more. */
  options?: LinkOptions
  /** Called once per session, when Link first reports that it has loaded. */
  onLoad?: (summary: LinkLoadSummary) => void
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
