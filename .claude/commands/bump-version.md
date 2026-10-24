---
name: bump-version
description: >
  Bumps the @meshpayhq/link-react-native-sdk version using semantic versioning, then updates
  CHANGELOG.md. Use this skill whenever the user asks to bump the version, release a new
  version, update the version number, prepare a release, or update the changelog. Also
  trigger when the user says things like "we're ready to release" or "what version should
  this be?".

  Steps: diff HEAD against the latest git tag → classify changes as MAJOR/MINOR/PATCH →
  increment the `version` field in packages/link-react-native-sdk/package.json → prepend a
  new entry to CHANGELOG.md.
---

## bump-version skill

### Step 1 — Sync with remote, find the latest tag, and build the diff

First, fetch the latest commits and all tags from origin so the diff reflects the true
published state rather than a stale local snapshot:

```bash
git fetch origin main --tags
```

Then find the latest tag (semver-sorted, leading `v` stripped):

```bash
LATEST_TAG=$(git tag --sort=-v:refname | head -n 1)
LATEST_TAG="${LATEST_TAG#v}"
echo "Latest tag: ${LATEST_TAG:-<none>}"
```

If no tags exist, treat the full history as the diff (use `git log --oneline` for context)
and assume the current version in `packages/link-react-native-sdk/package.json` is the
starting point.

```bash
git diff <latest-tag>..HEAD --stat
git diff <latest-tag>..HEAD -- \
  'packages/link-react-native-sdk/src/index.ts' \
  'packages/link-react-native-sdk/src/types.ts' \
  'packages/link-react-native-sdk/src/flow-config.ts' \
  'packages/link-react-native-sdk/src/LinkModal.tsx' \
  'packages/link-react-native-sdk/package.json'
```

Also capture the commit log for the changelog summary:

```bash
git log <latest-tag>..HEAD --oneline
```

---

### Step 2 — Classify the bump

Analyse the diff against these rules (apply the highest matching level):

#### MAJOR — any of:
- An exported type in `src/types.ts` or `src/flow-config.ts` is **deleted or renamed**
  (`LinkOptions`, `LinkModalProps`, `LinkModalHandle`, `LinkExitSummary`, `LinkExitStatus`,
  `LinkError`, `LinkErrorCode`, `LinkFlowConfig`, …)
- A **required prop** is added to `LinkModalProps`, or an existing prop or option is removed
- A value is removed from `LinkErrorCode`, `LinkExitStatus`, `LinkEnvironment` or `LinkTheme`
- `LinkModal` behaviour changes in a breaking way (callback signature, close semantics)
- A peer dependency's minimum version is raised

#### MINOR — any of (and no MAJOR):
- A new **optional** prop or option is added
- A new exported type, or a new value in a public union
- A new `LinkFlowConfig` variant

#### PATCH — everything else:
- Bug fixes, internal refactors, test additions or changes
- README, CHANGELOG, or `CLAUDE.md` edits
- Dependency version bumps that don't affect the public API
- Changes to `examples/`, `tools/`, or CI workflow files

While the version is `0.x`, a MAJOR-class change bumps the minor number instead.

When in doubt between MINOR and PATCH, prefer MINOR. When in doubt between MAJOR and MINOR,
**ask the user** before proceeding — a wrong MAJOR bump is hard to undo after publishing.

---

### Step 3 — Read and bump the version

Read the current version:

```bash
node -p "require('./packages/link-react-native-sdk/package.json').version"
```

Apply the bump:
- **MAJOR**: increment first number, reset others to 0  →  `1.3.0` → `2.0.0`
- **MINOR**: increment second number, reset third to 0  →  `1.3.0` → `1.4.0`
- **PATCH**: increment third number                     →  `1.3.0` → `1.3.1`

Write the new version back using Edit — change only the `"version"` line in
`packages/link-react-native-sdk/package.json`, nothing else.

---

### Step 4 — Update CHANGELOG.md

All changelog entries must follow the [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)
format.

Read `CHANGELOG.md` at the repo root if it exists (it may not).

Prepend a new section at the very top (above any existing entry):

```markdown
## X.Y.Z

### Added
- ...

### Changed
- ...

### Fixed
- ...

### Removed
- ...
```

Rules for the summary:
- Do **not** include a date — use only the version number: `## X.Y.Z`.
- **Always** include at least one `### Added` / `### Changed` / `### Fixed` / `### Removed`
  sub-heading — never write bare bullets directly under a version heading. Omit section
  headings that have no items, but every version block must have at least one.
- Keep each bullet to one line — describe **what changed and why it matters** to a consumer
  of the SDK, not internal implementation details. Example:
  - ✅ `Added \`displayFiatCurrency\` option to choose the currency Link quotes in`
  - ❌ `Pushed fiatCur onto the params array in url.ts`
- Changes in `examples/`, tests, `CLAUDE.md`, and `README.md` go under **Changed** only if
  they affect the developer experience; skip purely internal ones.
- If CHANGELOG.md did not exist, create it with a short header before the first entry:

```markdown
# Changelog

All notable changes to the Meshpay React Native SDK are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## X.Y.Z
...
```

---

### Step 5 — Report to the user

After writing the files, summarise:

```
Bumped version: 0.1.0 → 0.2.0  (MINOR)

Reason: added `displayFiatCurrency` option to LinkOptions.

Files updated:
  • packages/link-react-native-sdk/package.json   (version field)
  • CHANGELOG.md                                   (new entry prepended)
```

Then ask the user:

> Would you like me to commit these changes?

If they say yes, stage only the two modified files and create a commit:

```bash
git add packages/link-react-native-sdk/package.json CHANGELOG.md
git commit -m "chore: bump version to X.Y.Z"
```

If they say no, leave the files as-is.
