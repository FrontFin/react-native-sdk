---
name: bump-version
description: >
  Bumps the @meshpayhq/link-react-native-sdk version using semantic versioning, then
  writes short, human-readable release notes in CHANGELOG.md. Use this skill whenever the
  user asks to bump the version, release a new version, update the version number,
  prepare a release, or update the changelog. Also trigger when the user says things like
  "we're ready to release" or "what version should this be?".

  Steps: diff HEAD against the latest git tag → classify changes as MAJOR/MINOR/PATCH →
  increment the `version` field in packages/link-react-native-sdk/package.json → write
  the release notes in CHANGELOG.md.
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
- An exported type in `src/types.ts` is **deleted or renamed**
  (`LinkOptions`, `LinkModalProps`, `LinkModalHandle`, `LinkExitSummary`, `LinkExitStatus`,
  `LinkError`, `LinkErrorCode`, …)
- A **required prop** is added to `LinkModalProps`, or an existing prop or option is removed
- A value is removed from `LinkErrorCode`, `LinkExitStatus`, `LinkEnvironment` or `LinkTheme`
- `LinkModal` behaviour changes in a breaking way (callback signature, close semantics)
- A peer dependency's minimum version is raised

#### MINOR — any of (and no MAJOR):
- A new **optional** prop or option is added
- A new exported type, or a new value in a public union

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

### Step 4 — Write the release notes in CHANGELOG.md

Follow [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) for the sections
and the writing, with one house rule: the heading is the bare version, `## X.Y.Z`. This
section **is** the release notes: `release.yml` copies it into the GitHub release, so
write it for an app developer deciding whether and how to upgrade, not as a commit log.

PRs add their notes under a `## Unreleased` section at the top of the file, so first
check for one:

```bash
grep -n '^## ' CHANGELOG.md | head -3
```

- **`## Unreleased` exists** — rename that heading to `## X.Y.Z`. Keep its entries, add a
  bullet for each consumer-visible change in the commit log that is not there yet, and
  rewrite or drop any bullet that breaks the writing rules below. Do **not** prepend a
  second section: the release notes are the lines between `## X.Y.Z` and the next `## `
  heading, so notes left under a separate `## Unreleased` would be missing from the
  release.
- **No `## Unreleased`** — prepend a new `## X.Y.Z` section at the very top, under the
  file intro.

Either way the result is one section for the release, directly under the file intro:

```markdown
## X.Y.Z

### Added
- `onLoad({ mode, tier })` is called once per session when Link loads.

### Fixed
- Link no longer opens dark on a light device when no theme is set.
```

Format rules:
- The heading is exactly `## X.Y.Z`: no brackets, no date. CI and the release workflow
  look for that exact line, and fail the PR or the release without it.
- No `## Unreleased` section is left behind; the next PR adds a fresh one.
- Group changes under these sub-headings, in this order, omitting empty ones:
  `### Added` (new features), `### Changed` (changes to existing behaviour),
  `### Deprecated` (soon-to-be removed), `### Removed`, `### Fixed`, `### Security`.
  At least one is required.
- Newest version first. Never edit the notes of a version that has a tag.

Writing rules (required, so the notes stay short and human-readable):
- **Short.** One sentence per bullet, about 100 characters at most. A release usually
  fits in 1–5 bullets; merge related commits into one bullet.
- **For the reader.** Say what the developer can now do, what behaves differently, or
  what they must change. Not how it was implemented.
- **Plain words.** Name public API in backticks (`onExit`, `LinkConfiguration`). No internal
  classes or files, commit hashes or author names.
- **No tickets.** Never mention a ticket in the notes: no ticket IDs (`PRG-123`), ticket
  links, or PR or issue numbers (`#20`), even when the commit or PR title has one.
- **Breaking changes say what to do:** "`foo` is removed; use `bar`."
- **Leave out** refactors, tests, CI, build and dependency updates, the example app,
  `README.md` and `CLAUDE.md` changes, unless a developer using the SDK would notice.
  If nothing is consumer-visible, write one bullet, e.g. under `### Fixed`:
  "Internal fixes; no API or behaviour changes."

| ❌ Not this | ✅ This |
|---|---|
| Pushed fiatCur onto the params array in url.ts (PRG-1831, #40) | `displayFiatCurrency` picks the currency Link quotes in. |
| Bump a dependency to a new patch version | *(left out)* |
| Fixed bug | Link no longer opens dark on a light device when no theme is set. |

Before reporting, reread the section as an app developer and rewrite any bullet that
breaks these rules. Then check it for ticket references and remove every one this
prints (a name that only looks like one, such as `UTF-8`, can stay):

```bash
awk -v v="X.Y.Z" '$0 == "## " v {f=1; next} f && /^## /{exit} f' CHANGELOG.md \
  | grep -nE '\b[A-Z][A-Z0-9]+-[0-9]+\b|#[0-9]+|linear\.app|atlassian\.net'
```

---

### Step 5 — Report to the user

After writing the files, summarise:

```
Bumped version: 0.1.0 → 0.2.0  (MINOR)

Reason: added `displayFiatCurrency` option to LinkOptions.

Files updated:
  • packages/link-react-native-sdk/package.json   (version field)
  • CHANGELOG.md                                   (## Unreleased renamed to ## 0.2.0)

Release notes:

### Added
- `onLoad({ mode, tier })` is called once per session when Link loads.
```

Always print the new changelog section as above, so the user can review the notes
before committing.

Then ask the user:

> Would you like me to commit these changes?

If they say yes, stage only the two modified files and create a commit:

```bash
git add packages/link-react-native-sdk/package.json CHANGELOG.md
git commit -m "chore: bump version to X.Y.Z"
```

If they say no, leave the files as-is.
