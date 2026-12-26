---
title: Releasing Kysera
description: Prepare a tagged Kysera batch, require CI and verify the registry and GitHub Release through Xec.
---

# Releasing Kysera {#releasing-kysera}

Kysera publishes its libraries and `@kysera/cli` together. One version,
one commit and one set of archives identify the release. Keep those
archives until Xec confirms both the registry and GitHub.

## Prerequisites {#private-registry-release}

Work from a clean checkout of `main` with the full Git history, Node.js
22.18 or newer, the pnpm version pinned in `package.json`, npm and `tar`.
Check that `origin` points to the Kysera repository and that you can push
the branch and tag. Authenticate `gh` with permission to read workflow runs
and create releases.

Set `VERSION` to the stable version in `MAJOR.MINOR.PATCH` form without
a `v` prefix. Use the local Omnitron controller for publication, outside
CI. [Package installation](/docs/getting-started#prerequisites) and
registry verification use public access.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

Check the inventory for all 13 libraries and the CLI. Review each
`--dry-run` before using `--yes`. The preview checks the local plan only.
It makes no changes and cannot confirm remote tags, CI, registry contents
or a GitHub Release.

## Release with remote Git changes {#release-with-remote-git-changes}

**1. Prepare locally.** Commit the intended changes and release notes
before starting. Xec commits version changes, validates a clean snapshot
and creates the local release tag after the archives pass verification.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

Review the commit, `v$VERSION` tag and `release.json` in
`.release-artifacts/<version>/<commit>/`. Back up that directory with
the archives. Keep the checkout clean and on the release commit.

**2. Push the reviewed commit and tag.** Stay on `main`. Xec pushes the
branch and the selected tag to `origin` atomically. This step publishes
neither packages nor a GitHub Release.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Wait for the latest `push` run of `.github/workflows/ci.yml` on `main`
at that exact commit to succeed. A pull request check, a tag build or
a successful run at a different commit cannot satisfy this requirement.

**3. Publish and verify both destinations.** Use the original checkout
and the saved archives.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Check the final JSON for the reviewed version and commit, the expected
package count, `sources` containing `registry` and `github`, and the
GitHub Release URL. A successful tag push alone leaves the release
unfinished.

## Release boundaries {#release-boundaries}

- **Preparation.** The shared `workspaceRelease` command updates public
  package versions and finalizes applicable changelog entries. It uses
  the frozen lockfile for the workspace and an isolated copy of the
  commit. Kysera's `xec run release:check` runs
  `pnpm -r --include-workspace-root rebuild --pending`, builds with Turbo,
  audits locked versions, checks README examples and runs package tests
  with at most two Turbo tasks in parallel.
  The audit contacts OSV. The optional `--offline` flag on `--prepare`
  limits pnpm installation to the local store.
- **CLI acceptance.** Xec checks the packed files. An isolated consumer
  unpacks the candidate CLI, runs its executable with `--version`,
  imports the public API and checks configuration and seed types against
  the packaged declarations. A failed check blocks the local tag.
- **Publication.** Xec compares the local, remote and GitHub tag objects,
  checks the repository and any existing release, then requires successful
  CI. Only missing uploads need a publisher session. Xec verifies the
  metadata, distribution channel and SHA-512 of fresh public downloads
  for the entire batch. A newer `latest` is preserved.
- **GitHub.** After registry verification, Xec creates a missing release
  and reads it back to check its tag, URL, publication state, release
  kind and notes. An existing draft or different body requires review.
  Xec leaves it untouched.

GitHub notes include the package list and committed history. To describe
only changes since a verified published ancestor, add `--notes-from`
with its full lowercase commit ID to both shipping commands. Use the same
base for every retry and GitHub recovery.

The latest stable GitHub Release requests a separate Pages deployment.
Confirm the **verify** job in the **Deploy Documentation** run on `main`
and open its Pages URL. To retry or include documentation changes, follow
the [website publishing guide](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish).

To build a CLI image, dispatch `cli-image.yml`
manually on the stable release tag `v$VERSION`. It checks the published
release and CLI manifest, then pushes `ghcr.io/kysera-dev/cli:$VERSION`
without creating another GitHub Release.

## Recover a partial release {#recover-a-partial-release}

First establish which step completed. Preserve `release.json`, the exact
archives and any `publication.jsonl` receipts. Never move a published
tag or replace a published version.

| Last known result | Next action |
| --- | --- |
| Preparation failed before tagging | Inspect the local commit and the first failed check. Correct the cause and review preparation again. |
| Push outcome is unclear | Compare the branch and tag with `origin`. Repeat `--push` on the same commit if needed. |
| CI is pending or failed | Wait for a successful push run on the exact commit. A source change needs a fresh candidate. |
| An upload or GitHub request lost its response | Repeat the same `--ship --managed-registry` operation. `--resume --managed-registry` selects the same path. |
| A saved archive is absent or its digest differs | Restore the original batch from backup. If the published bytes conflict, stop and investigate before selecting a new version. |

Uploads are individually visible. On a retry Xec checks existing packages
and recorded uploads before sending any missing ones. If the registry is
still indexing an upload, retain its receipt and retry verification later.

**GitHub-only recovery.** Use this when the remote tag exists and the
entire package set has already been published. Review the local plan first.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

The confirmed command can create a missing GitHub Release. It rechecks
the published batch anonymously without uploading, requesting a publisher
session, moving tags or requiring a new CI run. A missing package blocks
recovery. Use the normal shipping path to finish an incomplete upload.

To recover an older release from newer tooling, add
`--workspace /path/to/clean-tagged-checkout` to both GitHub-only commands.
The historical checkout must contain the original tag, commit and saved
batch. This option applies only to `--github-only`.

## Verify the tooling {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

The local checks cover the project commands and README examples. The
tests group also runs the workspace suite. For the separate integration
environment, see [testing across databases](/docs/guides/multi-database#testing-across-databases).
