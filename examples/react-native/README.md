# React Native example — `@meshpayhq/link-react-native-sdk`

A bare React Native app that opens Link with `LinkModal`. Paste the client ID and a
session token minted for it, set any options (environment, theme, language, display fiat
currency, integration ID, Link URL), and press **Open Link**. The result (`onExit` status
or `onError` code) is shown above the button.

The app uses the SDK straight from `packages/link-react-native-sdk/src`, so SDK changes
show up on reload with no build step.

## Running

Set up your machine for React Native first:
[Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment).

From the repo root:

```bash
pnpm install
cd examples/react-native/ios && pod install && cd ..
pnpm start          # Metro, in one terminal
pnpm ios            # or: pnpm android
```

## Getting a session token

The environment defaults to **Production**. Mint a session token the way your backend does (an
OAuth client-credentials grant, then `POST /v2/sessions`) and paste it into the app with
the client ID it was minted for.

**The client secret must never reach app code.** Keep the exchange on a backend or your
own machine.
