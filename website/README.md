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

```sh
pnpm exec xec verify --level website --dry-run
pnpm exec xec verify --level website
```

The website check runs TypeScript and Lumen diagnostics, builds the production site, checks every preserved route and anchor, then exercises the result in Chromium. Playwright starts its own local Lumen server on port 4318. The Xec plan stops at the first failure. Set `PLAYWRIGHT_BROWSERS_PATH` consistently for browser installation and testing if your browser cache is outside the default location.

Use `pnpm exec xec verify --level docs` for the same checks plus README examples, documentation snippets and the three example projects. For focused checks, run individual scripts from the repository root.

```sh
pnpm --dir website typecheck
pnpm --dir website check
pnpm --dir website build
pnpm --dir website test:browser
pnpm --dir website serve
```

## Keep links stable

Add articles to `src/data/sidebars.json` and record their public paths and stable heading IDs in `src/data/route-contract.json`. Keep existing IDs when changing heading text. After Lumen renders the site, `scripts/check-routes.js` checks the contract, internal links, assets, search, the Pagefind runtime, `llms.txt` and the domain in `static/CNAME`. Lumen writes to `website/dist/`. An existing `website/build/` from Docusaurus is left untouched and excluded from deployment. Set `LUMEN_OUT_DIR` when invoking the individual build and route commands directly to inspect a different output directory.

After changing public routes, run `pnpm --dir website sitemap` and commit the
updated `static/sitemap.xml`. The build compares it with every rendered page
except the standalone `404.html`. The error page uses root-relative links so it
also works when GitHub Pages serves it for a missing nested URL.

## Publish

The website job in CI runs the documentation checks. The [Pages workflow](../.github/workflows/deploy-docs.yml) runs the website check before uploading the verified `website/dist/` directory. Only the deployment job can publish the Pages artifact. Keep local build output, browser traces and credentials out of Git.
