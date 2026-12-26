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

## Keep links stable

Add articles to `src/data/sidebars.json` and record public paths and
stable heading IDs in `src/data/route-contract.json`. Preserve existing
IDs when renaming headings. After a route change, regenerate the sitemap,
review `website/static/sitemap.xml` and verify a fresh build.

```sh
pnpm exec xec verify --level sitemap
pnpm exec xec verify --level website
```

The route check compares `website/dist/` with the contract and inspects
links, assets, search, Pagefind, `llms.txt`, `robots.txt` and the custom
domain in `static/CNAME`. The sitemap covers all rendered routes except
`404.html`. Keep links on the error page root-relative for missing nested
URLs.

## Publish

[Workspace CI](../.github/workflows/ci.yml) verifies documentation and
examples. The [Pages workflow](../.github/workflows/deploy-docs.yml)
runs the website checks before uploading `website/dist/`. Only the
deployment job publishes the Pages artifact. Keep local build output,
browser traces and credentials out of Git.

Package publication uses the separate [Xec release process](docs/guides/releasing.md).
A successful Pages deployment does not establish that the registry and
GitHub Release match the candidate.
