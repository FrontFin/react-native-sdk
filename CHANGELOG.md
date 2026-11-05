# Changelog

All notable changes to the Meshpay React Native SDK are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.1.3

### Fixed
- iOS: the native close button no longer hides under the status bar while Link loads

### Security
- `linkUrl` is now ignored in release builds (`__DEV__` is false). Release builds always load Link from the environment URL

## 0.1.2

### Added
- Initial loading enhancements: a loading spinner appears after 1s.

## 0.1.1

### Removed
- `flow` from `LinkOptions`, along with the `LinkFlowConfig` and `LoginEntry` types. Link's start screen now comes from the session configuration only

## 0.1.0

### Added
- `LinkModal` component that opens the hosted Meshpay Link UI full screen in a WebView, with `onExit({ status })` and `onError(error)` callbacks
- `LinkOptions` for environment, language, theme, start screen (`flow`), pre-selected integration, display fiat currency and LocalCan testing URLs
- Host-initiated close through `visible={false}` or `ref.close()`, reporting the status Link returns
- Wallet deep links and external pages open in the wallet app or browser
