// Known values of the open strings Link sends in its `close` message. Link may
// add values at any time, so the matching `LinkExitSummary` fields are typed as
// plain `string`: compare against these constants and handle anything else.

/** Known values of `LinkExitSummary.outcome`. */
export const LINK_EXIT_OUTCOMES = {
  /** Deposit (or read-only) flow succeeded. */
  SUCCEEDED: 'succeeded',
  /** Withdrawal flow succeeded: the withdrawal was requested. */
  WITHDRAWAL_REQUESTED: 'withdrawal_requested',
  /** Verify flow succeeded. */
  VERIFIED: 'verified',
  /**
   * Money may have moved, but the result is unknown. Read the transfer by
   * `transferId` or wait for the webhook.
   */
  PENDING: 'pending',
  /** The user closed Link. */
  CANCELED: 'canceled',
  /** An error, an expired session, a region block or a spent link. */
  FAILED: 'failed'
} as const

/** Known values of `LinkExitSummary.flow`. */
export const LINK_EXIT_FLOWS = {
  DEPOSIT: 'deposit',
  WITHDRAWAL: 'withdrawal',
  VERIFY: 'verify',
  READ_ONLY: 'read-only'
} as const
