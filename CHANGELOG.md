# Changelog

All notable changes to the Mesh React Native SDK are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Security
- Accept `close` and `loaded` only from Link's main page.
- `intent:` URLs open only their `https` fallback page. With no valid fallback they are blocked.
- Link opens another app or the browser only while a session is open and Link's own page is on screen. On Android, a frame inside Link's page can still do this, because the WebView does not say which frame asked.
- Link opens at most one app or browser per second.
- Call, text, mail and FaceTime links (`tel:`, `sms:`, `mailto:`, `facetime:` and similar) and `itms-services:` are blocked.

### Fixed
- Show the native close button when a later page never loads Link.

## 1.0.1

### Fixed
- Fixed some theme edge cases.
- On Android, Back no longer closes Link's exit prompt after 1 s. A second Back within 2 s closes Link.
- On Android, Back closes Link at once before it loads or after a page fails to load.

## 1.0.0

### Changed
- First stable release. The public API (`LinkModal`, `LinkModalProps`, `LinkOptions`, `LinkModalHandle` and the exported types) now follows Semantic Versioning: breaking changes ship only in a new major version.
- `LinkErrorCode` may gain new codes in minor releases. Handle unknown codes, for example with a `default` branch.

## 0.2.0

### Removed
- `linkUrl` from `LinkOptions`. Link always loads from the environment URL.

### Fixed
- The native close button has a correct position on iOS.
- On Android, a page from another origin can no longer stay full screen inside Link.

## 0.1.2

### Added
- Initial loading enhancements: a loading spinner appears after 1s.

## 0.1.1

### Removed
- `flow` from `LinkOptions`, along with the `LinkFlowConfig` and `LoginEntry` types. Link's start screen now comes from the session configuration only

## 0.1.0

### Added
- `LinkModal` component that opens the hosted Mesh Link UI full screen in a WebView, with `onExit({ status })` and `onError(error)` callbacks
- `LinkOptions` for environment, language, theme, start screen (`flow`), pre-selected integration, display fiat currency and LocalCan testing URLs
- Host-initiated close through `visible={false}` or `ref.close()`, reporting the status Link returns
- Wallet deep links and external pages open in the wallet app or browser
