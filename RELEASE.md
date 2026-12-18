# Releasing

`version` in [`packages/link-react-native-sdk/package.json`](packages/link-react-native-sdk/package.json)
is the single source of truth. `src/version.ts` (the version sent to Link) is generated
from it by `tools/update-version.js` and never committed. Tags are `v`-prefixed
(`v1.1.0`); `package.json` holds the bare version.

Releasing is just:

1. **Bump the version.** Run the `bump-version` Claude Code skill
   ([`.claude/commands/bump-version.md`](.claude/commands/bump-version.md)). It diffs
   `HEAD` against the latest tag, classifies the change as MAJOR / MINOR / PATCH from
   the public API, updates `version` in `package.json`, and prepends the `## X.Y.Z`
   entry to [`CHANGELOG.md`](CHANGELOG.md).
2. **Open a PR and merge it to `main`.**
3. **Approve the publish.** The `publish` job waits for a reviewer's approval of the
   `npm-publish` environment by a member of the `oss-team` GitHub team. Self-review
   is blocked, so whoever merged asks another member to approve it.

On merge, [`release.yml`](.github/workflows/release.yml) does the rest:

- `check-version` — reads `version` and the latest `vX.Y.Z` tag. Same version → no
  release (ends green). Lower → fails (downgrade). Validates that `CHANGELOG.md` has a
  line that is exactly `## X.Y.Z`.
- `ci` — re-runs the full PR CI (`ci.yml`) on the release commit and hands the verified
  `dist/` and its SHA-256 digest to `publish`.
- `publish` — checks the downloaded `dist/` against that digest and its manifest
  (name, version, no `scripts`, `publishConfig`), then
  `npm publish --ignore-scripts` through OIDC trusted publishing. No npm token exists;
  npm attaches provenance itself.
- `release` — `gh release create vX.Y.Z --target <release commit>` (this creates the
  tag), with notes from the changelog section, a compare link, and the run's
  dependency records attached (SR-16).
- `notify` — posts the outcome (released, published but no GitHub release, or which
  step failed) to Slack. A Slack failure never turns the release red; the run summary
  says whether it posted.

## When a release fails

- **Before `publish`** (version check, changelog, CI): nothing is on npm. Fix it in a
  new PR; the next merge releases.
- **After `publish`** (GitHub release failed): the version is on npm, which is
  immutable. Re-run the workflow: `publish` sees the version already published from
  the same commit (npm's `gitHead`) and skips, then `release` creates the tag.
- **Version already on npm from another commit** (a later merge kept the version):
  `publish` fails rather than tag code that isn't on npm. Bump the version, or tag
  the published commit as `vX.Y.Z` and create its GitHub release by hand.

## npm trusted publishing

`@meshpayhq/link-react-native-sdk` trusts only this repository's `release.yml` running
in the `npm-publish` environment (package **Settings** → **Trusted publishing** on
npmjs.com). That environment allows deployments from `main` only and requires an
`oss-team` reviewer, so no other branch or workflow can publish. Renaming the
workflow file or the environment breaks publishing until the trusted publisher on
npm is updated.
OIDC needs npm ≥ 11.5.1: the job checks the npm bundled with the `.nvmrc` Node
instead of installing one.

## Secrets and variables

| Name | Kind | Where | Used for |
| --- | --- | --- | --- |
| `GH_ACTIONS_SLACK_APP_TOKEN` | secret | `release-notify` environment (`main` only) | Slack bot token for the release post |
| `RELEASE_SLACK_AUDIENCE` | variable | repository | Slack channel ID (`C…`) for the post; unset = no post (flagged in the run summary) |
| `RELEASE_SUCCESS_MENTION` | variable | repository | Optional space-separated Slack usergroup IDs (`S…`) pinged on success |
| `RELEASE_FAILURE_MENTION` | variable | repository | Optional space-separated Slack usergroup IDs (`S…`) pinged on failure |
