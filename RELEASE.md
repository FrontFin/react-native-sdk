# Releasing

1. Run the `bump-version` Claude Code skill
   ([`.claude/commands/bump-version.md`](.claude/commands/bump-version.md)). It sets
   `version` in `packages/link-react-native-sdk/package.json` and adds a `## X.Y.Z`
   entry to [`CHANGELOG.md`](CHANGELOG.md). CI fails a PR whose version has no
   changelog entry.
2. Open a PR and merge it to `main`.
3. Ask someone from `oss-team` to approve the `npm-publish` deployment in the
   workflow run. Slack gets a message when it's ready. You can't approve your own.

[`release.yml`](.github/workflows/release.yml) then runs CI, publishes the package to
npm, creates the `vX.Y.Z` tag and GitHub release, and posts the result to Slack. It releases
when the version is newer than the latest `vX.Y.Z` tag.

## If it fails

- **Before the npm publish:** nothing was released. Fix it in a new PR.
- **After the npm publish:** use **Re-run failed jobs**, not all jobs, which would ask
  for the `npm-publish` approval again. It skips the publish and creates the tag and
  release.

## Setup

- npm publishes through trusted publishing, with no token. npm trusts only
  `release.yml` in the `npm-publish` environment, so renaming either means updating
  the package's settings on npmjs.com.
- Slack: the `GH_ACTIONS_SLACK_APP_TOKEN` secret in the `release-notify` environment,
  and the repository variables `RELEASE_SLACK_AUDIENCE` (channel ID),
  `RELEASE_SUCCESS_MENTION`, `RELEASE_FAILURE_MENTION` and `RELEASE_APPROVAL_MENTION`
  (usergroup IDs to ping).
