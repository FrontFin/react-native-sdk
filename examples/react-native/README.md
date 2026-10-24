# React Native example — `@meshpayhq/link-react-native-sdk`

A bare React Native app that opens Link with `LinkModal`. Paste a session token and the
client ID it was minted for, pick a theme and language, and press **Open Link**. The
result (`onExit` status or `onError` code) is shown under the button.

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

This example targets **production**. Mint a token on your machine:

```bash
cp .env.example .env.local   # fill in CLIENT_ID and CLIENT_SECRET
pnpm mint-session
```

It prints the client ID and a session token to paste into the app. The script mirrors
what your backend does: an OAuth client-credentials grant, then `POST /v2/sessions`.

**The client secret must never reach app code.** It stays in `.env.local` (gitignored) and
is only read by the script.
