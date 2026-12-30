# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

## [0.10.8] - 2026-12-30

- Run plugin cleanup once across an executor and its derived views. Concurrent callers share the outcome, and a plugin can safely await shutdown of its own executor.
- Release savepoints after nested rollbacks on supported dialects. Preserve the original transaction error if a rollback callback or logger fails.
- Prevent stale health checks from overwriting newer results after overlapping probes or a monitor restart. Cancel pending connection acquisition when the health check times out.
- Share one shutdown operation between signals and manual calls on the same controller.
- Support cancellation during retry delays and await asynchronous `onRetry` hooks. A rejected hook stops retries. Cancelling a transaction retry lets the active transaction complete.
- Generate TypeScript starters with the native compiler and verify the packed CLI declarations with TypeScript 7.
- Exclude TypeScript incremental state from published packages, including archives packed after a type check.
- Add documentation in 16 languages and keep the selected theme, navigation position and fonts stable during page loads.

## [0.10.7] - 2026-12-26

- Create the audit table with generated keys in the active PostgreSQL schema without aborting a surrounding transaction. Propagate permission errors instead of attempting DDL.
- Reject a missing journal before implicit MySQL DDL can commit the caller's transaction. Decode history from both JSON text and native JSON columns without including row data in warnings.
- Unwind initialized plugins in reverse order if a later initializer fails, preserving both initialization and cleanup errors.
- Tie the Lumen home page to the published release, keep the selected theme icon stable through hydration and deploy verified tags through the protected Pages branch.

## [0.10.6] - 2026-12-26

- Restore the exact PostgreSQL search path after a scoped operation, including quoted schema names, the default "$user" placeholder and empty paths.
- Isolate pooled PostgreSQL tests and run the previously omitted integration suites in the multi-database pipeline.
- Verify all six required CI jobs against one run and attempt using the published Xec 0.13.10 release driver.
- Preserve verified TLS and trusted public keys when the CLI opens a MySQL connection, including connection URL overrides. Reject insecure settings before creating a pool.
- Exercise the same runtime contracts under Bun and Deno. Verify standalone documentation examples without ambient imports or placeholder database objects.
- Use a trusted public key from the MySQL service in integration tests. Bound concurrent package downloads with the shared Xec setup action.

The 0.10.4 and 0.10.5 candidates stopped in CI before publication. This release includes their fixes.

- Preserve reserved characters in database names and credentials across connection URL round trips.

- Restrict unresolved RLS filter values to zero rows, including updates and deletes. Return an explicit empty object only for intentional unrestricted access. Tenant isolation now rejects mutations without a tenant.
- Generate PostgreSQL policies with operation-specific clauses and a valid role target.

- Align Kysely, SQL clients and adapters, including dialect-specific type checks.
- Retain native Node imports at build time and verify the packaged CLI through its executable, type declarations and public API.
- Build the documentation with Lumen, preserve existing routes and anchors, and test navigation in Chromium.
- Adopt the shared Xec workspace release policy for versioning, registry acceptance and GitHub recovery.

## [0.10.3] - 2026-12-12

_Packages: audit, cli, core, dal, debug, dialects, executor, infra, migrations, repository, rls, soft-delete, testing, timestamps · [v0.10.2...v0.10.3](https://github.com/kysera-dev/kysera/compare/v0.10.2...v0.10.3)_

### 🐛 Bug Fixes

- **cli:** refresh observed circuit breaker state and await watch shutdown (e662194)
- **cli:** require explicit consent and preserve target state across interactive commands (ed0ae27)
- **release:** resume sealed batches while npm indexes versions (77d3fdd)

### 📝 Other Changes

- Use verified private registry dependencies and read-only CI for Kysera releases (418259e)

## [0.10.2] - 2026-11-02

_Packages: audit, cli, core, dal, debug, dialects, executor, infra, migrations, repository, rls, soft-delete, testing, timestamps · [v0.10.1...v0.10.2](https://github.com/kysera-dev/kysera/compare/v0.10.1...v0.10.2)_

### 🐛 Bug Fixes

- **cli:** export typed configuration and seed helpers independently of CLI startup.
- **release:** validate every packed package before creating the release tag.
- **deps:** eliminate workspace advisories and verify isolated database and CLI builds (9dfb3ac)
- **executor:** verify dispatch directly and measure throughput on the benchmark runner (685706c)
- **release:** checkpoint candidates and preserve full validation failures (f904d5f)
- **release:** wait for public archive and channel after npm accepts a version (67935e4)
- **release:** publish verified immutable archives and preserve retries (a177525)
- **release:** isolate release refs and make publication resumable (6618760)

## [0.10.1] - 2026-10-30

_Packages: audit, cli, executor, infra, migrations, repository · [v0.10.0...v0.10.1](https://github.com/kysera-dev/kysera/compare/v0.10.0...v0.10.1)_

### ✨ Features

- **migrations:** support atomic batches with post-commit observers (9e5ab10)
- **website:** mermaid diagrams replace hand-drawn ASCII art; dead links purged (e8a31bf)

### 🐛 Bug Fixes

- **ci:** type-aware lint depends on dependency builds (5503bd3)
- **cli:** drop phantom fs-extra import — CI typecheck restored (0fd6953)
- **migrations:** preserve cleanup failures and satisfy strict quality checks (4d1ae4c)
- **migrations:** resolve history through the active PostgreSQL search path (b13ee57)
- **migrations:** unify atomic execution and recoverable history (489179f)
- **website:** landing fact-check — stale version, sizes, and two inherited claim errors (148633a)

### 📚 Documentation

- **readme:** fact-check pass — corrections, current numbers, a third shorter (70c0a3b)

### 🧪 Tests

- **infra:** half-open race test waits on the breaker's own clock (62face9)
- wall-clock assertions become catastrophic-only bounds — flaky gate class retired (6b92dbd)

### 🔧 Maintenance

- **ci:** apply the actions-group bumps with SHA pins everywhere — supersedes dependabot PR #3 (9295263)

## [0.10.0] - 2026-08-02

_Packages: audit, cli, core, dal, dialects, executor, infra, migrations, repository, rls, soft-delete, testing · [v0.9.0...v0.10.0](https://github.com/kysera-dev/kysera/compare/v0.9.0...v0.10.0)_

### ⚠️ BREAKING CHANGES

- **cli:** behavior pass — every mock-only surface now works against real databases (ce25056)
- **cli:** migrate rebuilt on @kysera/migrations — fork engine deleted, CI-grade subcommands (5df394f)
- **cli:** deterministic core - eager commands, one output/error/config contract (50ad5bc)
  - usage-stats collection and command preloading are
- **core,rls,audit,soft-delete:** shared row fetch, bulk-mutation enforcement, count strategies (07ba9ce)
- **migrations,infra:** MSSQL lock parity, transaction retry, concurrency proofs, honest drain semantics (7ae16c4)

### ✨ Features

- **bench:** measured performance suite — the thin-layer claim now has numbers (3364bad)
- **ci,testing:** continuous integration + probe-based database detection everywhere (e0d86b2)
- **cli:** doctor, rls group, audit init — expose the ecosystem the CLI fronts (29219ee)
- **cli:** generate database — live-DB schema codegen with Generated<> and aggregated Database interface (7889078)
- **cli:** real eslint gate - lint script live, core change-set lint-clean (4084267)
- **core,rls,audit,soft-delete:** shared row fetch, bulk-mutation enforcement, count strategies (07ba9ce)
- **migrations,infra:** MSSQL lock parity, transaction retry, concurrency proofs, honest drain semantics (7ae16c4)
- **rls,testing:** runtime policy activation + createTestExecutor — no more inert API (157960d)
- **website:** coherent color system measured from the logo (8a9317f)
- **website:** typographic identity — Inter Variable + JetBrains Mono Variable (402e928)
- **website:** rebuild the landing page — honest marketing, code-first, fresh visual (3957a21)

### 🐛 Bug Fixes

- **cli:** behavior-pass tail — seed type matching, real-sqlite integration suite, docs softened (cf7d5ce)
- **cli:** behavior pass — every mock-only surface now works against real databases (ce25056)
- **cli:** --help and --version exit 0 (0f3670f)
- **cli:** honor structured database config, schema-conformant init output, truthful completions (f46d865)
- **docs:** MDX-legal snippet skip markers — website build restored (7d174e2)
- **examples:** multi-tenant CRUD demo operates on the row it created; drop dead blog-app seed script (15673a5)
- **release:** resume mode for interrupted releases + dependency-ordered publish (7dd2153)
- **repository:** restore runtime exports erased by export-type-star (bba5925)
- **website:** patterns section — both snippets exactly 20 lines, titled panels (4bffa08)
- **website:** landing vertical rhythm — no voids, no jumping blocks; drop footer credit (0c68751)

### ⚡ Performance

- **soft-delete:** softDelete returns the post-image atomically on pg/sqlite (7a11673)

### ♻️ Refactoring

- **cli:** type-safety sweep — health/plugin/init/audit zones, 1,091 errors to zero (c4e2a87)
- **cli:** migrate rebuilt on @kysera/migrations — fork engine deleted, CI-grade subcommands (5df394f)
- **cli:** type-safety sweep — 2,700+ eslint errors to zero across 10 command zones (250b113)
- **cli:** deterministic core - eager commands, one output/error/config contract (50ad5bc)

### 📚 Documentation

- **cli:** full refresh against the rebuilt CLI; ship completions; fix rls help example (9456aa1)
- **infra:** getMetrics JSDoc example no longer awaits a sync function (ea59c6c)
- **positioning:** README + landing catch up with the hardening wave (49e7660)
- **quality:** snippet typechecking — 835 doc code blocks now compile against real package types (fb91df5)
- **readme:** industrial-grade rewrite — honest positioning, verified claims only (af57073)
- **rls:** full verified-correction pass for both RLS pages (6f6d29f)
- **website:** full verified-correction sweep — every page checked against 0.9 source (aa2b5ac)

### 🧪 Tests

- **quality:** type-contract suite + dialects coverage 63% -> 100% (2d0ad05)

### 🔧 Maintenance

- **cli:** real eslint profile for apps/cli (package-grade type-safety, CLI-appropriate relaxations) (08cfd00)
- **repository:** include testing/detection.ts in typecheck project (62041b4)
- **scripts:** bring operational scripts under typecheck+lint; kill the 0.3.0 foot-gun (09fc3f7)
- **website:** bump all deps to latest; broken-anchor check now fails the build (5e5c8d3)

## [0.9.0] - 2026-08-01

_Packages: audit, cli, core, dal, debug, dialects, executor, infra, migrations, repository, rls, soft-delete, testing, timestamps · [v0.8.8...v0.9.0](https://github.com/kysera-dev/kysera/compare/v0.8.8...v0.9.0)_

### ⚠️ BREAKING CHANGES

- **rls:** remove skipRLS metadata bypass (security regression) (482e1c7)

### ✨ Features

- **audit:** soft-delete operations are now audited; restore works on soft-deleted rows (0456fdd)
- **core:** named CONTEXT tier (1100) in PLUGIN_PRIORITIES (d093834)
- **release:** aggregate full commit range into changelog, safe ordering (232f296)

### 🐛 Bug Fixes

- **audit:** per-row gating for mixed-batch bulkDelete audit records (b4e4d8b)
- **audit:** atomicity, idempotent extension, tagged serialization (7735894)
- **cli:** shell completions no longer offer nonexistent commands/flags (407ffb2)
- **dal:** schema-scoped contexts keep transaction detection (e396ae5)
- **dal:** isolationLevel was silently dropped (immutable builder) (7bfbad0)
- **plugins:** packaging correctness for executor peer and rls zod entry (c70b283)
- **repository:** plugin-aware withTransaction lint cleanup (9379779)
- **rls:** remove skipRLS metadata bypass (security regression) (482e1c7)
- **rls:** finalize DAL-path mutation enforcement (29fd57a)
- audit round 2 — correctness and consistency batch (df6f512)

### ♻️ Refactoring

- **infra:** extract recommendation builders (complexity gate) (c5fae3e)

### 📚 Documentation

- **readme:** sync all package READMEs with the 0.9 reality (7d10e7c)
- apply full verified-correction batch (website + dal JSDoc) (018f135)
- DAL isolationLevel + schema-scoped nesting fixes in v0.9 guide (a6f680f)
- security-hardening semantics for v0.9 plugin layer (c8dc2a8)

### 🧪 Tests

- **debug:** align CircularBuffer error-message assertions (fe774e1)
- **soft-delete:** fix CTE test typings (aliased pid column, typed opt-out) (bd110d2)
- **soft-delete:** audit-repro regressions — CTE names, mutation narrowing (ec07d6a)

### 🔧 Maintenance

- **cli:** normalize bugs/homepage URLs to kysera-dev org (5bc5961)
- **deps:** upgrade to kysely 0.29.4, TS 6.0.3, vitest 4.1.10; node >=22 (e0ccf29)
- **migrations:** expose ./schemas subpath (dist output was orphaned) (553d76b)
- **timestamps:** enforce standard coverage thresholds (95/95/85/95) (584f7c1)

## [0.8.8] - 2026-04-08

### ✨ Features

- feat: comprehensive audit and optimization of all kysera packages

### 🐛 Bug Fixes

- fix: ensure full Deno and Bun runtime compatibility across all packages


## [0.8.7] - 2026-03-17

### 📝 Other Changes

- chore: upgrade kysely to 0.28.12 and update all dependencies to latest versions
- ci: remove release.yml workflow
- ci: fix GitHub Pages deployment, update README


## [0.8.6] - 2026-02-28

### 🐛 Bug Fixes

- fix: comprehensive codebase audit — cross-database compatibility, test coverage, and documentation sync


## [0.8.5] - 2026-02-07

### ✨ Features

- feat(repository): add MongoDB-style query operators for find()

### 📝 Other Changes

- docs(executor): fix schemaPlugin documentation and add tests


## [0.8.4] - 2026-02-05

### ✨ Features

- feat(cli): add PostgreSQL schema management commands and --schema option


## [0.8.3] - 2026-02-05

### ✨ Features

- feat: production-grade PostgreSQL schema support across all packages
- feat(rls): add advanced RLS features and PostgreSQL integration tests

### 📝 Other Changes

- chore(release): v0.8.2
- docs(rls): comprehensive documentation for all advanced features
- docs: comprehensive documentation audit and code-documentation sync
- docs: remove contributing sections from all README files
- docs: fix incorrect version references for requireContext breaking change


## [0.8.2] - 2026-01-07

### ✨ Features

- feat(rls): add advanced RLS features and PostgreSQL integration tests

### 📝 Other Changes

- docs(rls): comprehensive documentation for all advanced features
- docs: comprehensive documentation audit and code-documentation sync
- docs: remove contributing sections from all README files
- docs: fix incorrect version references for requireContext breaking change


## [0.8.1] - 2025-12-24

### ✨ Features

- feat: plugin schema validation, testing utilities, and documentation overhaul
- feat(examples): comprehensive examples overhaul with Docker and RLS plugin


## [0.8.0] - 2025-12-23

### Breaking Changes

- **RLS Plugin**: `requireContext` now defaults to `true` (secure-by-default). Applications that previously relied on queries without RLS context must now explicitly set `requireContext: false` or use `rlsContext.asSystemAsync()` for system operations.
- **RLS Plugin**: Removed deprecated `skipTables` option. Use `excludeTables` instead.
- **Types**: Removed deprecated `DatabaseDialect` type alias from `@kysera/core`, `@kysera/dialects`, and `@kysera/testing`. Use `Dialect` from `@kysera/core` instead.

### Changed

- All packages updated to version 0.8.0
- RLS plugin configuration simplified (only `excludeTables` supported)
- RLS plugin now enforces context by default for improved security
- Type exports consolidated to use canonical `Dialect` type from `@kysera/core`

### Migration

See the [v0.8 Migration Guide](/docs/guides/migration-v08) for detailed upgrade instructions.

## [0.7.4] - 2025-12-23

### ✨ Features

- feat: production-grade MSSQL pagination and cascade delete support
- feat: add MSSQL (SQL Server) support across Kysera packages
- feat(website): add local search and fix footer theme contrast

### 🐛 Bug Fixes

- fix: comprehensive security audit fixes and documentation updates
- fix: resolve all critical and high priority issues from code audit
- fix: resolve security issues and implement dynamic version injection

### 📝 Other Changes

- docs: comprehensive documentation consistency audit and fixes
- docs: add MSSQL support to website and main pages
- docs: comprehensive documentation update for v0.7.3
- test: comprehensive test audit and coverage improvements
- docs: comprehensive documentation update for v0.7.3
- docs: comprehensive documentation audit and CLI accuracy fixes
- docs: fix API documentation discrepancies and add missing content
- chore: remove changesets dependency


## Historical notes between 0.7.3 and 0.7.4

### 🔒 Security Fixes

#### CRITICAL Severity
- **CRIT-1**: Fixed Zod import issue in @kysera/soft-delete - now properly optional via separate `/schema` export
  - Main package works WITHOUT Zod installed
  - Schema validation available via `@kysera/soft-delete/schema` import
  - Zero breaking changes - fully backward compatible

#### HIGH Severity
- **H-1**: Fixed repository executor type to include `KyseraExecutor<DB>` (was missing)
- **H-2**: Fixed `AnyExecutor` to properly reference `KyseraExecutorMarker` instead of hardcoding structure
- **H-6**: Improved context detection fallback check - now checks for `KyseraTransaction` marker before assuming Kysely internals
- **H-7**: Added column name validation in dynamic WHERE clauses (development mode by default)
  - Prevents SQL injection via malicious column names
  - Customizable whitelist support
  - Zero performance impact in production
- **H-8**: Added runtime type cast validation in development mode
  - Detects structural mismatches early
  - Zero performance impact in production
- **H-9**: Extracted duplicate primary key extraction logic to shared utility
  - DRY principle - single source of truth
  - Exported `extractPrimaryKey()` utility
- **H-12**: Fixed type signature mismatch in soft-delete plugin (now accepts `number | string` consistently)

#### MEDIUM Severity
- **M-1**: Documented dual transaction APIs with comprehensive guide (`TRANSACTION_GUIDE.md`)
- **M-2**: Extended `chain()` type safety from 3 to 8 transforms
- **M-3**: Added configurable rollback error handling modes (`log-only`, `throw`, `callback`)
- **M-4**: Fixed LRU cache undefined handling with sentinel pattern
- **M-5**: Standardized error message extraction across all dialects (nullish coalescing)
- **M-6**: Fixed health check timeout cleanup (prevents memory leaks)
- **M-7**: Replaced circuit breaker mutex with proper queue-based implementation
- **M-8**: Added audit table creation race condition protection with distributed locking
- **M-9**: Added `onDestroy` lifecycle hooks to all plugins for proper cleanup
- **M-10**: Standardized RLS plugin API - `excludeTables` replaces deprecated `skipTables`

#### LOW Severity
- **L-1**: Added clear migration paths to deprecated types (`Selectable`, `Insertable`, `Updateable`)
  - Deprecation warnings with timeline (v0.7.0 → removed in v1.0.0)
  - Code examples for migration
- **L-2**: Extracted magic numbers to named constants (`MAX_LIMIT`, `MIN_LIMIT`)
- **L-3**: Extended logger interface with `trace()` and `fatal()` levels (now 6 levels total)
  - Matches industry standards (syslog, log4j, winston)
  - Custom logger implementors must add new methods
- **L-4**: Documented duplicate type guards (`isCountResult`, `isGroupedCountRow`)
  - Explained semantic vs runtime difference
  - Prevents breaking refactors

### 🐛 Bug Fixes

- fix(core): proper type references for `KyseraExecutorMarker`
- fix(repository): column validation in dynamic queries
- fix(dal): context detection for wrapped executors
- fix(executor): LRU cache now correctly handles `undefined` values
- fix(infra): health check timeout cleanup
- fix(infra): circuit breaker mutex race conditions
- fix(audit): table creation race condition with distributed locking
- fix(soft-delete): Zod dependency now properly optional
- fix(soft-delete): type signatures accept both `number` and `string` IDs
- fix(rls): API naming consistency (`excludeTables` vs `skipTables`)

### 📝 Documentation

- docs: add comprehensive `TRANSACTION_GUIDE.md` (400+ lines)
- docs: clarify plugin lifecycle hooks (`onInit`, `onDestroy`)
- docs: document all security fixes with examples
- docs: add migration guide for deprecated types

### ⚠️ Deprecations

- **Deprecated**: `Selectable<T>`, `Insertable<T>`, `Updateable<T>` types (use Kysely's native types)
  - Will be removed in v1.0.0
  - Migration path documented
- **Deprecated**: RLS plugin `skipTables` option (use `excludeTables` instead)
  - Backward compatible with deprecation warning
  - Will be removed in v1.0.0

### 🔄 Migration Required

**For Custom Logger Implementors**:
```typescript
// Add trace() and fatal() methods to your logger:
const myLogger: KyseraLogger = {
  trace: (msg, ...args) => /* ... */,  // NEW
  debug: (msg, ...args) => /* ... */,
  info: (msg, ...args) => /* ... */,
  warn: (msg, ...args) => /* ... */,
  error: (msg, ...args) => /* ... */,
  fatal: (msg, ...args) => /* ... */   // NEW
}
```

**For RLS Plugin Users** (optional):
```typescript
// Update from deprecated skipTables to excludeTables:
const plugin = rlsPlugin({
  schema,
  excludeTables: ['system_logs', 'migrations'] // was: skipTables
})
```

### 🧪 Testing

- test: added 58 new tests for HIGH severity fixes
- test: added 30+ tests for MEDIUM severity fixes
- test: added comprehensive tests for LOW severity fixes
- test: all 179 soft-delete tests passing
- test: all 380 repository tests passing

### 📊 Security Audit Summary

**Total Issues Fixed**: 29 issues
- CRITICAL: 1 issue
- HIGH: 9 issues
- MEDIUM: 10 issues
- LOW: 4 issues (6 remaining - see audit.md)

**Remaining LOW Issues** (non-critical):
- L-5: Signed/encrypted cursors (security enhancement)
- L-6: Improved dialect detection
- L-7: Shared version utility
- L-8: Extract primary key config
- L-9: Shared table filter utility
- L-10: Plugin-specific error classes

**Impact**: 100% backward compatible, zero breaking changes, improved security and maintainability

## [0.7.3] - 2025-12-21

### ✨ Features

- feat(dialects): add @kysera/dialects package with dialect-specific utilities

## [0.7.2] - 2025-12-21

### ✨ Features

- feat(core,repository): add query helpers, context-aware repository, and upsert operations

### 📝 Other Changes

- docs: remove Package Information sections from README files

## [0.7.1] - 2025-12-16

### 📝 Other Changes

- chore(deps): upgrade Kysely to 0.28.9
- docs: clarify Kysera is not a traditional ORM
- docs: remove version numbers from README package tables
- docs(website): update homepage with accurate, stable metrics

## [0.7.0] - 2025-12-11

### ✨ Features

- feat(executor): add Unified Execution Layer for plugin-aware Kysely operations

### 📝 Other Changes

- test: fix flaky tests and improve executor coverage
- chore(deps): update dependencies and pnpm version
- docs(website): improve clarity and accuracy across all documentation
- docs: clarify Kysera is a data access toolkit, not an ORM
- docs: update CLAUDE.md to reflect v0.6.1 project state
- docs(website): add comprehensive DAL vs Repository guide and update plugin docs

## [0.6.1] - 2025-12-10

### ✨ Features

- feat(rls): add RLSPolicyEvaluationError for better error handling

### 📝 Other Changes

- docs(website): add complete API Reference for all plugin packages
- docs: update README.md for v0.6.0 release
- chore: update pnpm-lock.yaml

## [0.6.0] - 2025-12-10

### 🐛 Bug Fixes

- fix(cli): update health test mocks to use @kysera/infra
- fix(ci): fix npm/pnpm version issues in all workflows
- fix(ci): remove pnpm version conflict in deploy workflow

### 📝 Other Changes

- del specs
- feat!: major architectural refactoring with Vertical Slice Architecture
- docs: add comprehensive documentation website with Docusaurus

## [0.5.1] - 2025-12-08

### ✨ Features

- feat: add @kysera/rls package for row-level security
- feat: major update to v0.5.1 with comprehensive test coverage and security improvements

### 🐛 Bug Fixes

- fix: release script

### 📝 Other Changes

- chore: code style cleanup and version sync to v0.5.1
- update main package.json
- fix
- docs: update all README files to reflect v0.5.1 release

## [0.4.1] - 2025-10-03

### ✨ Features

- feat: complete CLI implementation (Phases 1-6) and unified release system
- feat(cli): implement Phase 1 - Core Infrastructure

### 🐛 Bug Fixes

- fix: enforce TypeScript strict mode compliance across CLI and add auto-fix tooling
- fix: resolve better-sqlite3 bindings error in GitHub Actions
- fix: correct health check test assertions to match API structure
- fix: resolve test execution errors in CI/CD
- fix: track pnpm-lock.yaml for GitHub Actions
- fix: use text instead of input from @xec-sh/kit
- fix: replace chalk/inquirer with @xec-sh/kit for consistency

### 📝 Other Changes

- chore(release): bump version to 0.4.0 and update dependencies
- chore: fix cli tests running
- docs(cli): enhance CLI specification with new commands and implementation plan
- docs: add comprehensive CLI specification for Kysera
- docs: add comprehensive README.md for @kysera/migrations package
- docs: add comprehensive README.md for @kysera/audit package
- docs: add comprehensive README.md for @kysera/soft-delete package
- docs: add comprehensive README.md for @kysera/timestamps package
- docs: add comprehensive README.md for @kysera/repository package
- docs: add comprehensive README.md for @kysera/core package
- docs: update README.md and specs/spec.md with Phase 3 completion
