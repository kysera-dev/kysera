---
title: Releasing Kysera
description: Prepare, verify and resume a Kysera release in the Omnitron registry
---

# Releasing Kysera {#releasing-kysera}

## Registry release with local Git refs {#private-registry-release}

Use the package manager pinned in `package.json` and a clean checkout of the release branch. Kysera publishes packages to `https://registry.omnitron.dev/`. [Public installation](/docs/getting-started#prerequisites) needs no account. The release workflow uses the repository lockfile and a separate build environment. Keep publisher credentials outside the checkout, use them only for publishing verified archives and check downloads again in an anonymous consumer project.

Set `VERSION` to the exact target semver without the `v` prefix. Run commands from the repository root after `pnpm install --frozen-lockfile`. Xec previews every release unless you pass `--apply`. Combining `--apply` with `--dry-run` fails before the release worker starts. The following steps use a local tag. They check `origin` for a conflicting tag and leave remote Git refs unchanged.

```bash
# Preview the local release plan.
pnpm exec xec release "$VERSION" --registry-only --skip-publish --dry-run

# Prepare a local release commit, sealed archives and a tag.
pnpm exec xec release "$VERSION" --registry-only --skip-publish --apply

# Check the tagged checkout and review archive digests and registry state.
pnpm exec xec release "$VERSION" --registry-only --resume-from . --dry-run

# Use the separate publisher configuration for this step only.
pnpm exec xec release "$VERSION" --registry-only --resume-from . --apply
```

`--registry-only` requires an explicit version. It rejects `--force`, `--skip-build`, `--skip-tests`, `--list-packages`, `--github-only` and `--github-release`. The preparation step still runs the dependency audit when `--skip-publish` is set. The resume step uses the exact archives and cannot be combined with `--skip-publish`.

For a stable release on a workstation with an installed Omnitron controller, use these two commands **instead of** the two resume commands above. Run from the root of the clean, tagged checkout. Store the archives in a real `.release-artifacts/<version>/<commit>/` directory under that checkout. The managed publisher rejects symlinked paths.

```bash
pnpm exec xec release "$VERSION" --registry-only --resume-from . --managed-registry --dry-run
pnpm exec xec release "$VERSION" --registry-only --resume-from . --managed-registry --apply
```

The preview reads the registry without requesting a publisher session. When you apply the plan, the worker checks the sealed archives and the local tag before requesting a session for a missing package. Only the `npm publish` process receives a temporary publisher configuration. If the controller is unavailable, restore access and resume with the same verified archives. Do not put a publisher token in the project.

## Release with remote Git changes {#release-with-remote-git-changes}

Use this path when publishing both the branch and tag. It requires write access to `origin` and an authenticated `gh` CLI. For a stable release with a local Omnitron controller, start by checking that the planned versions are available for publication. The preparation command below validates the archives and pushes the release commit and tag together. It defers the registry conflict check and uploads to the resume step.

```bash
pnpm exec xec release "$VERSION" --skip-publish --dry-run
pnpm exec xec release "$VERSION" --skip-publish --apply
```

A push to `main` starts CI. Changes to the root manifest, website or documentation build inputs also trigger the Pages workflow. Check both workflows against the exact release commit. Keep the checkout clean and on its tag. Confirm the matching remote tag before proceeding, since `--registry-only` allows a local tag even if no remote tag exists.

```bash
# Review all archives before requesting a publisher session.
pnpm exec xec release "$VERSION" --registry-only --resume-from . --managed-registry --dry-run
pnpm exec xec release "$VERSION" --registry-only --resume-from . --managed-registry --apply

# Create the release page after confirming the downloads.
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --apply
```

For a separate npm publisher configuration, `--github-release` combines the push, uploads and GitHub Release in one run. This path does not wait for hosted CI. The `pnpm release:ci "$VERSION"` shorthand selects `--github-release --yes` and still previews by default. Use `--apply` to enable changes. Add `--yes` to accept prompts during an explicit application.

## Release boundaries {#release-boundaries}

1. Require a clean working tree, validate the version, check dependency ordering
   and inspect only the selected remote tag. A conflicting release tag stops the
   run before publication. A new candidate requires `main` or `master`. The release worker rejects older versions.
2. Update versions and release notes. Preserve all `workspace:` dependency forms,
   including optional dependencies.
   Synchronize the lockfile and installed workspace immediately after the version bump.
3. Commit only the release manifests, lockfile and changelog locally. Build,
   test and audit the clean candidate. A failing test leaves
   the candidate ready to retry with the same command. Look for the first failed
   assertion in `.release-artifacts/<version>/validation/tests-*.log`. All test
   packages with successful prerequisites run, with at most two packages and
   two Vitest workers per package. Executor tests check builder identity, cached
   methods and the exact number of interceptor calls. To measure throughput, run
   `pnpm bench` on an idle host. It reports warmed samples and latency percentiles
   for marker-only plugins, interceptor stacks, construction and SQL operations. An existing tag must
   point at the exact current commit. A resume must not publish changed source
   under an old version.
4. Before creating the tag, pack every publishable package, including runs with
   `--skip-publish`. Save exact archives into `.release-artifacts/<version>/<commit>/`, without
   rerunning lifecycle scripts after validation. Validate exported entry points
   and reject remaining local dependency references. An isolated consumer loads
   the packed CLI, checks its executable version and type-checks a config and
   a seed against its exported declarations. The check resolves third-party
   dependencies from the frozen workspace install. Verify all existing npm
   archives by SHA-512 before publishing any package.
5. Tag the validated commit locally. In the remote Git workflow, atomically push its branch and **that one release tag**. Historical
   tags and other branches are excluded, including when `push.followTags` is set.
   A failed or declined push leaves a locally prepared release and stops before npm publication.
6. Publish the saved archives in dependency order and verify their npm integrity
   afterwards. A confirmed package has matching exact-version metadata and a fresh
   tarball download with the sealed SHA-512. Its distribution tag can also point
   to a newer release. Only a registry `E404` means absent. Authentication, network and
   server failures abort rather than being treated as permission to publish.
   Prereleases use `next` and stable releases use `latest`. The publisher rejects an upload that would move its tag backwards.
7. With `--github-release`, create the missing GitHub Release using notes from
   the immutable tagged changelog. An existing release is preserved.

`--skip-publish` still requires the build, tests, dependency audit and archive checks.
Git and changelog read errors stop the run, and
only a genuinely absent changelog is treated as empty. One writer holds
`.release-artifacts/running`; after an abrupt termination, inspect its `owner.json`
and confirm that process has stopped before removing the lock. Publication across multiple npm packages
is not atomic: a partial run is resumed, never rolled back by deleting versions.

## Recover a partial release {#recover-a-partial-release}

Keep `.release-artifacts` until publication is complete, and retain it with CI
artifacts if the checkout is ephemeral. Cache records use relative archive paths,
so the cache can be restored under a different checkout directory at the same
release commit. A resume verifies and reuses the same
archives rather than repacking a potentially different build. A missing or
modified saved archive is a failure. A registry checksum mismatch never permits
overwriting npm: recover the original archive or release a new version. Even a
change to JSON key order changes the archive checksum; the script does not infer
that different archives are equivalent.

For a registry-only release or a managed publication after a push, repeat the `--registry-only --resume-from` steps above with the original version, publication mode and sealed archives. The local tag must match the checkout. A missing remote tag is allowed in this mode, but any remote tag for that version must match the local tag.

For a standalone npm publisher, once the tag is on the remote, point the publisher at a clean checkout
of that exact commit. The publisher may run from a newer checkout. The release
checkout supplies its manifests, saved archives and upload receipts. Preview the
whole batch first, then confirm publication in the terminal.

```bash
pnpm exec xec release "$VERSION" --resume-from /path/to/tagged-checkout --dry-run
pnpm exec xec release "$VERSION" --resume-from /path/to/tagged-checkout --github-release --apply
```

Use `--resume-from .` when the current checkout contains both the publisher
and the tagged release. Recovery checks the remote tag object, every package
version, each sealed archive and its SHA-512 before the first upload. Restore
any missing release records from the original backup. A missing remote tag
requires completing the original Git push first.

A successful upload or an HTTP 409 for a reserved version can precede availability to registry readers. The release saves a receipt next to its archive and checks the
registry every 15 seconds for up to 30 minutes per package. Progress identifies
the outstanding check. Version metadata may be visible before npm can resolve
the exact version for installation. An `ETARGET` from this download waits for
the npm version index. The publisher then compares the downloaded bytes and
checks the distribution tag. Rerun the recovery command after a timeout. A matching receipt resumes the
checks without submitting the archive again. Treat a checksum mismatch as a terminal error for this batch.

If npm and the tag already succeeded and only the GitHub page is missing:

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --apply
```

This mode can run from a later tools-fix commit. It verifies that local and remote
release tags match, reads notes from the tag and creates only the missing GitHub
Release. It never rebuilds packages, changes versions, republishes npm, pushes
branches or replaces old tags. Cancellation leaves external state unchanged.

A historical `git push --tags` failure can have partially succeeded: inspect the
selected tag and npm versions before retrying. The release script no longer sends
all local tags. Conflicting old tags do not prevent a new release.

## Verify the tooling {#verify-the-tooling}

```bash
pnpm exec xec verify
pnpm test:release
pnpm exec tsc -p scripts/tsconfig.json --noEmit
pnpm exec eslint scripts/release.ts scripts/release-options.ts scripts/release-safety.ts scripts/release.test.ts scripts/release-artifacts.ts scripts/release-managed.ts scripts/release-artifacts.test.ts --max-warnings 0
```

The regression suite uses disposable local Git repositories to check tag
conflicts, atomic push, repeatability and protection of unrelated refs. It never
publishes test packages or GitHub releases.
