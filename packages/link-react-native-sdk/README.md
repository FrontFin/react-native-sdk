# @meshpayhq/link-react-native-sdk

Open the hosted Mesh Link UI full screen in a React Native app.

## Install

```bash
npm install @meshpayhq/link-react-native-sdk react-native-webview react-native-safe-area-context
```

`react-native-webview` and `react-native-safe-area-context` are native modules: run
`pod install` in `ios/` afterwards. Both ship with Expo, so no config plugin is needed there.

Requires React 18.3+ and React Native 0.76+, with `react-native-webview` 13.12+ and
`react-native-safe-area-context` 4+.

## Usage

Mint a session token on **your backend** (never put your client secret in the app), send
it to the app, then render `LinkModal`:

```tsx
import { LinkModal } from '@meshpayhq/link-react-native-sdk'

function Deposit({ token, clientId }: { token: string; clientId: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button title="Deposit" onPress={() => setOpen(true)} />
      <LinkModal
        visible={open}
        token={token}
        clientId={clientId}
        options={{ theme: 'system', language: 'en' }}
        onExit={({ status }) => {
          setOpen(false)
          console.log('Link closed:', status) // 'success' | 'canceled'
        }}
        onError={error => {
          setOpen(false)
          console.error(error.code, error.message)
        }}
      />
    </>
  )
}
```

Link opens when `visible` becomes `true`. Exactly one of `onExit` / `onError` fires per
session; set `visible` back to `false` in both.

## Props

| Prop | Type | Description |
| --- | --- | --- |
| `visible` | `boolean` | Opens Link when it becomes `true`; setting it to `false` closes the session. |
| `token` | `string` | Session token from `POST /v2/sessions`. Required. |
| `clientId` | `string` | Your client ID. Required; when blank, Link does not open and `onError` gets `load-error`. |
| `options` | `LinkOptions` | See below. |
| `onLoad` | `(summary: LinkLoadSummary) => void` | Link loaded. Fires once per session with `{ mode, tier }`. |
| `onExit` | `(summary: LinkExitSummary) => void` | The session ended. See [Session outcome](#session-outcome). |
| `onError` | `(error: LinkError) => void` | Link could not be shown or could not continue. |

### Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `environment` | `'prod' \| 'sbx' \| 'dev'` | `'prod'` | Which Link deployment to open. |
| `language` | `string` | — | UI language, e.g. `'en'`. |
| `theme` | `'light' \| 'dark' \| 'system'` | — | `system` follows the device appearance. |
| `integrationId` | `string` | — | Pre-select a wallet or exchange. |
| `displayFiatCurrency` | `string` | — | ISO 4217 code, e.g. `'DKK'`. A hint; Link validates it. |

## Session outcome

> **Never credit funds from an SDK callback.** `onExit` drives your UI only. Confirm every
> transfer on your backend from Mesh webhooks.

`onExit` gets a `LinkExitSummary`. Only `status` is always set. Older Link builds, and some
early exits, leave the other fields out.

| Field | Type | Description |
| --- | --- | --- |
| `status` | `'success' \| 'canceled'` | `success` means the user completed the target action. Anything else is `canceled`, including when Link reports no status. |
| `outcome` | `string` | How the session ended. See below. |
| `flow` | `string` | `deposit`, `withdrawal`, `verify` or `read-only`. Missing when Link closed before its options loaded. |
| `step` | `string` | The last screen Link showed, e.g. `'preview.submittingWallet'`. |
| `failureReason` | `string` | `USER_CLOSED` with `canceled`. A code with `failed`, or missing when Link has none. Never set on `pending` or a success. |
| `transferId` | `string` | The transfer this session points at, when there is exactly one. |
| `verifyResult` | `LinkVerifyResult` | Verify flow only, with `verified`, and not always: `{ address, message, signedMessageHash, timeStamp, isVerified }`. `timeStamp` is in epoch ms. |

| `outcome` | Constant | Meaning |
| --- | --- | --- |
| `succeeded` | `LinkExitOutcome.SUCCEEDED` | Deposit (or read-only) flow succeeded. |
| `withdrawal_requested` | `LinkExitOutcome.WITHDRAWAL_REQUESTED` | Withdrawal requested. |
| `verified` | `LinkExitOutcome.VERIFIED` | Wallet verified. |
| `pending` | `LinkExitOutcome.PENDING` | Money may have moved, but the result is unknown. Read the transfer by `transferId`, or wait for the webhook. |
| `canceled` | `LinkExitOutcome.CANCELED` | The user closed Link. |
| `failed` | `LinkExitOutcome.FAILED` | An error, an expired session, a region block or a spent link. |

`outcome`, `flow` and `failureReason` are plain strings, not closed types: Link may add
values at any time, and the SDK passes them through unchanged. Compare them with the
exported constants (`LinkExitOutcome`, `LinkFlow`, `LinkFailureReason`) and handle values
you don't know, for example with a `default` branch:

```tsx
import { LinkExitOutcome, type LinkExitSummary } from '@meshpayhq/link-react-native-sdk'

function onExit({ outcome, transferId }: LinkExitSummary) {
  switch (outcome) {
    case LinkExitOutcome.SUCCEEDED:
      showWaitingForConfirmation()
      break
    case LinkExitOutcome.PENDING:
      checkTransferOnBackend(transferId) // money may have moved
      break
    default:
      showClosed()
  }
}
```

`LinkFailureReason` keys replace the `.` in a code with `_`: `LinkFailureReason.RAMP_KYC_REQUIRED`
is `'RAMP.KYC_REQUIRED'`.

## Load

`onLoad` fires once per session, when Link first reports it has loaded, with
`{ mode: 'normal' | 'backup', tier: 1 | 2 }`. Link sends `normal` / `1` today. An older Link
that sends no payload reads as `normal` / `1`.

## Closing from your app

Set `visible` to `false`, or call `close()` on a ref:

```tsx
const linkRef = useRef<LinkModalHandle>(null)
<LinkModal ref={linkRef} … />
linkRef.current?.close()
```

The SDK asks Link to close, waits up to 1 s for Link to report the status, then calls
`onExit`, even if Link opens an exit prompt. Unmounting `LinkModal` while it is open tears
down without a callback.

On Android, the Back button goes through the WebView history first. Once Link has loaded,
Back then asks Link to close. If Link opens its exit prompt, it stays open until the user
answers; a second Back within 2 s closes Link at once. Before Link loads, or after a page
fails to load, Back closes Link at once.

## Errors

| `error.code` | Meaning |
| --- | --- |
| `load-error` | The Link page failed to load. |
| `load-timeout` | The Link page did not load within 15 s. |
| `session-interrupted` | The WebView's content process stopped and the session cannot resume. |

## Wallet apps

Wallet deep links and external pages (OAuth, on-ramps) open in the wallet app or the
browser. Configure your app's own deep link so users can return to it afterwards.

## License

MIT
