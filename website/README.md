# Kysera documentation

[kysera.dev](https://kysera.dev/) is a static Lumen site. The React layout uses Prism. Source articles live in `docs/`, standalone pages in `pages/`, and the layout and browser entry point in `src/site/`. The site configuration is `lumen.config.ts`.

## Run locally

Use Node.js 22.18 or later and the pnpm version in the repository's `packageManager` field. Follow the [workspace setup](../README.md#development) and run the following commands from the repository root. Use the browser cache configured for your development machine.

```sh
pnpm install --frozen-lockfile
pnpm --dir website exec playwright install chromium
pnpm --dir website start
```

## Verify a change

Run the project checks from the repository root.

```sh
pnpm exec xec verify --level website --dry-run
pnpm exec xec verify --level website
```

Xec runs TypeScript and Lumen diagnostics, builds the production site,
checks the rendered routes and then runs Chromium against that same output.
The first failed step stops the plan. Playwright starts its own Lumen
server at `127.0.0.1:4318`. Set `PLAYWRIGHT_BROWSERS_PATH` consistently
for browser installation and testing if you use a custom browser cache.

For a single check, choose the appropriate level.

| Command | Scope |
| --- | --- |
| `pnpm exec xec verify --level readmes` | Compile README examples against the workspace sources. |
| `pnpm exec xec verify --level snippets` | Check website code examples. |
| `pnpm exec xec verify --level routes` | Inspect an existing Lumen build. |
| `pnpm exec xec verify --level docs` | Run the website and example checks, build library declarations and type-check the three example projects. |

Use `pnpm --dir website serve` to inspect the built site manually.

To verify a second build independently, set `LUMEN_OUT_DIR` to a dedicated
absolute path and `LUMEN_TEST_PORT` to a free local port before running
`pnpm exec xec verify --level website`. The build, route checks and Chromium
use that same directory. Lumen verifies and snapshots the site before it
starts accepting requests. An isolated preview has up to 15 minutes to
start on external storage. Each browser test still has 45 seconds.

## Keep links stable

Add articles to `src/data/sidebars.json` and record public paths and
stable heading IDs in `src/data/route-contract.json`. Preserve existing
IDs when renaming headings. After a route change, regenerate the sitemap,
review `website/static/sitemap.xml` and verify a fresh build.

```sh
pnpm exec xec verify --level sitemap
pnpm exec xec verify --level website
```

The route check compares `website/dist/` with the contract across all 16 locales (`en` default plus `ru`, `uk`, `es`, `fr`, `de`, `ja`, `zh`, `pt-br`, `ko`, `zh-tw`, `pl`, `it`, `tr`, `vi`, `id`), validates `hreflang`/canonical metadata and directory collisions, and inspects links, assets, search, Pagefind, `llms.txt`, `robots.txt` and the custom domain in `static/CNAME`. The sitemap covers all rendered routes except `404.html` and localized `404.html` pages. Keep links on error pages root-relative for missing nested URLs.

## Publish

[Workspace CI](../.github/workflows/ci.yml) verifies documentation and
examples. Once the [Xec release process](docs/guides/releasing.md) publishes
the latest stable GitHub Release, it triggers a separate [Pages workflow](../.github/workflows/deploy-docs.yml)
on `main`. The workflow builds the tagged source, checks it in Chromium
and uploads `website/dist/` for deployment.

For a retry or a documentation update, open **Actions** → **Deploy Documentation**
→ **Run workflow**. Select `main` and supply the latest published stable
tag including the leading `v`.

- Leave `include_docs` off to rebuild the tagged source.
- Enable `include_docs` to build the current `main` after its `ci.yml`
  push run succeeds. Both `apps/` and `packages/` must match the tag exactly.

Before uploading to Pages, **build** opens the generated home page in
offline Chromium with JavaScript disabled. It checks the visible version
and exact GitHub release link using the same rules as the live check.
If a tagged page fails this check, review the fix on `main` and rerun with
`include_docs` after the required push CI succeeds.

The **verify** job checks the public home page in Chrome with JavaScript
disabled. It waits up to 12 minutes for the release number and its GitHub
link, then checks them again on a second navigation. A successful package
upload alone does not confirm that the new version is visible. If the old
page persists, inspect the deployment and cache before retrying Pages.

If `main` moved during verification, review the new commit and run again.
Keep the package versions and published tag unchanged.
