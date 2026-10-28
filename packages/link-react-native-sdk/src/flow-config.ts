// Mirrors `packages/link-web-sdk/src/flow-config.ts` in FrontFin/web-sdk, so the
// web and React Native SDKs accept the same `flow` shape. Keep the two in sync.
//
// Copied from @mesh/api (`packages/api/src/flow.ts` in the MFS link monorepo)
// so this package has no workspace dependency. Only the type is needed here —
// the SDK passes `flow` straight through to the Link UI as a query param and
// never inspects or validates it, so the runtime helpers that live alongside
// this type upstream (DEFAULT_FLOW_CONFIG, isLinkFlowConfig,
// parseLinkFlowConfig) are deliberately not copied.
//
// UPSTREAM IS TEMPORARY. The original carries this note:
//
//   "Hand-authored until POST /v2/sessions/{id}:exchange ships `flowConfig`.
//    Once the OpenAPI spec includes it, replace this file's exports with
//    generated aliases (e.g. components['schemas']['LinkFlowConfig'])."
//
// When that lands upstream, this copy must be reconciled by hand — it will not
// follow automatically.

export type LoginEntry =
  | { type: 'catalog' }
  | { type: 'deposit-home'; showBuyOption?: boolean }
  | { type: 'deposit-home-integrations'; showBuyOption?: boolean }

type FlowMode =
  | { flow: 'login'; entry: LoginEntry }
  | {
      flow: 'enter-amount'
      /** When true, the "Pay with" drawer renders a deposit-home-style list:
       *  top integrations, "Other wallets & exchanges", QR code deposit (if a
       *  manual address is configured), and Buy crypto (if `showBuyOption`). */
      depositHomeDrawer?: boolean
      /** Adds a "Buy crypto" option to the rich drawer. Only honored when
       *  `depositHomeDrawer` is true. */
      showBuyOption?: boolean
    }
  /** Fiat on-ramp (SPEI/PIX "Buy") flow. Routes straight to the on-ramp screen
   *  whenever this flow is selected, via the session's `start_screen` or this
   *  option. A self-contained flow: no sub-config. */
  | { flow: 'fiatOnRamp' }
  /** Fiat off-ramp (SPEI/PIX "Sell") flow. Routes straight to the off-ramp screen
   *  whenever this flow is selected, via the session's `start_screen` or this
   *  option. A self-contained flow: no sub-config. */
  | { flow: 'fiatOffRamp' }

export type LinkFlowConfig = FlowMode
