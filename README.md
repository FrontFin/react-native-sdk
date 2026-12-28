# @meshpayhq/link-react-native-sdk

Open the Mesh Link UI full screen in a React Native app.

## Install

```bash
npm install @meshpayhq/link-react-native-sdk react-native-webview react-native-safe-area-context
```

Then run `pod install` in `ios/`: `react-native-webview` and `react-native-safe-area-context`
are native modules. Expo already includes both, so no config plugin is needed there.

| Requires | Version |
| --- | --- |
| React | 18.3+ |
| React Native | 0.76+ |
| `react-native-webview` | 13.12+ |
| `react-native-safe-area-context` | 4+ |

## Usage

1. On **your backend**, mint a session token with `POST /v2/sessions`. Never put your client
   secret in the app.
2. Send the token to the app.
3. Render `LinkModal`:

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

Link opens when `visible` becomes `true`. Each session ends with exactly one call, to
either `onExit` or `onError`, so set `visible` back to `false` in both.

## Props

| Prop | Type | Description |
| --- | --- | --- |
| `visible` | `boolean` | `true` opens Link; `false` closes the session. |
| `token` | `string` | **Required.** Session token from `POST /v2/sessions`. |
| `clientId` | `string` | **Required.** Your client ID. If blank, Link does not open and `onError` gets `load-error`. |
| `options` | `LinkOptions` | See [Options](#options). |
| `onLoad` | `(summary: LinkLoadSummary) => void` | Link has loaded. See [Load](#load). |
| `onExit` | `(summary: LinkExitSummary) => void` | The session ended. See [Session outcome](#session-outcome). |
| `onError` | `(error: LinkError) => void` | Link could not open or could not continue. See [Errors](#errors). |

### Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `environment` | `'prod' \| 'sbx' \| 'dev'` | `'prod'` | Which Link deployment to open. |
| `language` | `string` | — | UI language, e.g. `'en'`. |
| `theme` | `'light' \| 'dark' \| 'system'` | — | `'system'` follows the device appearance. |
| `integrationId` | `string` | — | Pre-selects a wallet or exchange. |
| `displayFiatCurrency` | `string` | — | ISO 4217 code, e.g. `'DKK'`. A hint only; Link validates it. |

## Session outcome

**Never credit funds based on an SDK callback.** Use `onExit` to update your UI only.
Confirm every transfer on your backend from Mesh webhooks.

`onExit` receives a `LinkExitSummary`. Only `status` is always present: older Link
versions, and some early exits, leave out the other fields.

| Field | Type | Description |
| --- | --- | --- |
| `status` | `'success' \| 'canceled'` | Legacy. `success` means the user completed the action; anything else, including no status at all, is `canceled`. A `pending` session can report `success`, so check `outcome` instead. |
| `outcome` | `string` | How the session ended. See the table below. |
| `flow` | `string` | `deposit`, `withdrawal`, `verify` or `read-only`. Missing if Link closed before it loaded its options. |
| `step` | `string` | The last screen Link showed, e.g. `'preview.submittingWallet'`. |
| `failureReason` | `string` | `USER_CLOSED` when `canceled`. An error code when `failed`, if Link has one. Never set for `pending` or a success. |
| `transferId` | `string` | The session's transfer, when there is exactly one. |
| `verifyResult` | `LinkVerifyResult` | Verify flow only, sometimes present with `verified`: `{ address, message, signedMessageHash, timeStamp, isVerified }`. `timeStamp` is epoch ms. |

| `outcome` | Constant | Meaning |
| --- | --- | --- |
| `succeeded` | `LINK_EXIT_OUTCOMES.SUCCEEDED` | The deposit (or read-only) flow succeeded. |
| `withdrawal_requested` | `LINK_EXIT_OUTCOMES.WITHDRAWAL_REQUESTED` | A withdrawal was requested. |
| `verified` | `LINK_EXIT_OUTCOMES.VERIFIED` | The wallet was verified. |
| `pending` | `LINK_EXIT_OUTCOMES.PENDING` | Money may have moved, but the result is unknown. Look up the transfer by `transferId`, or wait for the webhook. |
| `canceled` | `LINK_EXIT_OUTCOMES.CANCELED` | The user closed Link. |
| `failed` | `LINK_EXIT_OUTCOMES.FAILED` | An error, an expired session, a region block or an already-used link. |

Link can add new values to `outcome`, `flow` and `failureReason` (e.g. `'SESSION_EXPIRED'`)
at any time, and the SDK passes them through as plain strings. Compare against the exported
constants (`LINK_EXIT_OUTCOMES`, `LINK_EXIT_FLOWS`) and always handle unknown values:

```tsx
import { LINK_EXIT_OUTCOMES, type LinkExitSummary } from '@meshpayhq/link-react-native-sdk'

function onExit({ outcome, transferId }: LinkExitSummary) {
  switch (outcome) {
    case LINK_EXIT_OUTCOMES.SUCCEEDED:
      showWaitingForConfirmation()
      break
    case LINK_EXIT_OUTCOMES.PENDING:
      checkTransferOnBackend(transferId) // money may have moved
      break
    default:
      showClosed()
  }
}
```

## Load

`onLoad` fires once per session, when Link first reports that it has loaded. It receives
`{ mode: 'normal' | 'backup', tier: 1 | 2 }`. Link currently always sends `normal` and `1`,
and older Link versions that send nothing are reported the same way.

## Closing Link from your app

Set `visible` to `false`, or call `close()` on a ref:

```tsx
const linkRef = useRef<LinkModalHandle>(null)
<LinkModal ref={linkRef} … />
linkRef.current?.close()
```

The SDK asks Link to close, waits up to 1 s for Link to report how the session ended, then
calls `onExit`. It does this even if Link shows an exit prompt. If you unmount `LinkModal`
while it is open, it closes without calling any callback.

**Android Back button:**

- Back first goes back through the WebView history.
- Once Link has loaded, Back asks Link to close. If Link shows its exit prompt, the prompt
  stays until the user answers; pressing Back again within 2 s closes Link immediately.
- Before Link loads, or after a page fails to load, Back closes Link immediately.

## Errors

| `error.code` | Meaning |
| --- | --- |
| `load-error` | The Link page failed to load. |
| `load-timeout` | The Link page did not load within 15 s. |
| `session-interrupted` | The WebView process stopped and the session cannot continue. |

## Wallet apps

Wallet deep links open in the wallet app, and external pages (OAuth, on-ramps) open in the
browser. Set up a deep link for your app so users can come back to it afterwards.

## Example app

[`examples/react-native`](https://github.com/FrontFin/react-native-sdk/tree/main/examples/react-native)
is a bare React Native app that opens Link. Paste in a client ID and a session token, pick
options, and press **Open Link**; the result is shown on screen. It uses the SDK source
directly, so your SDK changes show up on reload.

Set up your machine for React Native first
([guide](https://reactnative.dev/docs/set-up-your-environment)), then from the repo root:

```bash
pnpm install
cd examples/react-native/ios && pod install && cd ..
pnpm start          # Metro, in one terminal
pnpm ios            # or: pnpm android
```

The environment defaults to production. Mint the token the way your backend does (OAuth
client-credentials grant, then `POST /v2/sessions`), and keep the client secret out of the
app.

The app also opens Link from `mfs-rn://link?token=<link token>`, the link
[mesh-link-token-cli](https://github.com/FrontFin/mesh-link-token-cli) sends for
`--app mfs-rn`. The link token is the Link URL, base64-encoded
(`https://link.<env>.meshpay.com/?token=…&clientId=…`): the app reads the session token,
client ID and environment from it, fills the form and opens Link, closing a session
already open. Tokens on a host other than a Mesh Link host are ignored.

```bash
mesh-token --env sandbox --app mfs-rn
adb shell am start -a android.intent.action.VIEW -d "'mfs-rn://link?token=<url-encoded link token>'" com.meshpay.reactnative.example
xcrun simctl openurl booted 'mfs-rn://link?token=<url-encoded link token>'
```

## Development

You need Node 24 and pnpm 11 (`corepack enable`), then `pnpm install`.

| Command | What it does |
| --- | --- |
| `pnpm test` | Run the tests (`pnpm test:coverage` with coverage thresholds) |
| `pnpm typecheck` | Type-check the SDK and the example app |
| `pnpm check` | Lint and format check (`pnpm check:fix` to fix) |
| `pnpm build` | Build the package into `packages/link-react-native-sdk/dist` |

`pnpm install` refuses dependency versions published less than 24 hours ago. If it fails
right after a dependency bump, wait a day or pick an older version.

Releases are published from `main`; see
[RELEASE.md](https://github.com/FrontFin/react-native-sdk/blob/main/RELEASE.md).

## License

[MIT](https://github.com/FrontFin/react-native-sdk/blob/main/LICENSE)
