# @meshpayhq/link-react-native-sdk

Open the hosted Meshpay Link UI full screen in a React Native app.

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
| `clientId` | `string` | Your client ID. Required; a blank value throws. |
| `options` | `LinkOptions` | See below. |
| `onExit` | `(summary: LinkExitSummary) => void` | The session ended. `summary.status` is `'success'` or `'canceled'`. |
| `onError` | `(error: LinkError) => void` | Link could not be shown or could not continue. |

### Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `environment` | `'prod' \| 'sbx' \| 'dev'` | `'prod'` | Which Link deployment to open. |
| `language` | `string` | — | UI language, e.g. `'en'`. |
| `theme` | `'light' \| 'dark' \| 'system'` | — | `system` follows the device appearance. |
| `flow` | `LinkFlowConfig` | Link's configured start screen | Which screen Link opens on. |
| `integrationId` | `string` | — | Pre-select a wallet or exchange. |
| `displayFiatCurrency` | `string` | — | ISO 4217 code, e.g. `'DKK'`. A hint; Link validates it. |
| `linkUrl` | `string` | — | **Testing only.** Load Link from a LocalCan tunnel (`https://*.localcan.dev`). Any other value is ignored. |

## Session status

`success` means the user completed the target action (submitted a deposit or transfer,
finished a verify-only or connect-only flow, confirmed a withdrawal, created a fiat ramp
transfer). Anything else is `canceled`, including when Link reports no status. Use it to
drive your UI, not as proof of payment: confirm the outcome server-side.

## Closing from your app

Set `visible` to `false`, or call `close()` on a ref:

```tsx
const linkRef = useRef<LinkModalHandle>(null)
<LinkModal ref={linkRef} … />
linkRef.current?.close()
```

The SDK asks Link to close, waits up to 1 s for Link to report the status, then calls
`onExit`. Unmounting `LinkModal` while it is open tears down without a callback.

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
