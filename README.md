# Mesh React Native SDK

React Native SDK for opening the Mesh Link UI.

Published on npm as
[`@meshpayhq/link-react-native-sdk`](https://www.npmjs.com/package/@meshpayhq/link-react-native-sdk).
Consumer documentation lives in the [package README](packages/link-react-native-sdk/README.md);
this file is for working on the repo itself.

## Packages

| Package | Description |
| --- | --- |
| [`@meshpayhq/link-react-native-sdk`](packages/link-react-native-sdk) | The SDK. Opens the hosted Link UI full screen in a WebView. |

## Examples

| Example | Description |
| --- | --- |
| [`examples/react-native`](examples/react-native) | Bare React Native app wiring up `LinkModal`. |

## Development

Requires **Node 24** (see `.nvmrc`) and **pnpm 11** via Corepack.

```bash
corepack enable
pnpm install
```

| Command | Does |
| --- | --- |
| `pnpm build` | Build the SDK into `packages/link-react-native-sdk/dist` |
| `pnpm test` | Run tests |
| `pnpm test:coverage` | Tests with coverage thresholds |
| `pnpm typecheck` | Type-check the SDK and the example |
| `pnpm check` | Biome lint + format check |
| `pnpm check:fix` | Biome lint + format, writing fixes |

### Dependency installs enforce a 24h cooldown

`minimumReleaseAge` in [`pnpm-workspace.yaml`](pnpm-workspace.yaml) blocks any version
published in the last 24 hours (SR-16). If you bump a dependency to a version released
today, the install fails by design: wait, or pick an older version.

## CI

[`ci.yml`](.github/workflows/ci.yml) runs on pull requests to `main`: type check, lint,
unit tests with coverage, build, build check, and
the unused-dependency, licence and circular-dependency checks. [`release.yml`](.github/workflows/release.yml)
calls the same workflow before publishing, so a release is gated by every PR check.

## Releasing

The release workflow follows the other Mesh mobile SDKs: run the
`bump-version` Claude Code skill ([`.claude/commands/bump-version.md`](.claude/commands/bump-version.md)),
merge the PR, and `release.yml` publishes from `main`.

`release.yml` reports each release to Slack, configured with repository variables:

| Variable | Value |
| --- | --- |
| `RELEASE_SLACK_AUDIENCE` | Slack channel ID (`C…`) for the post. Unset means no post, flagged in the run summary. |
| `RELEASE_SUCCESS_MENTION` | Space-separated Slack usergroup IDs (`S…`) pinged on a successful release. |
| `RELEASE_FAILURE_MENTION` | Space-separated Slack usergroup IDs (`S…`) pinged on a failed release. |

The Slack bot token is the `GH_ACTIONS_SLACK_APP_TOKEN` secret of the `release-notify`
environment, which only `main` can deploy to.

## License

[MIT](LICENSE)
