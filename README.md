<p align="center">
  <img src="website/static/img/logo.png" alt="Kysera" width="120" />
</p>

<h1 align="center">Kysera</h1>

<p align="center">
  <strong>The type-safe data layer for <a href="https://kysely.dev">Kysely</a>.</strong><br/>
  Repositories, functional queries and plugins for TypeScript services.
</p>

<p align="center">
  <a href="https://github.com/kysera-dev/kysera/blob/main/LICENSE"><img src="https://img.shields.io/github/license/kysera-dev/kysera?color=0d9488" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/TypeScript-strict-0d9488" alt="TypeScript strict">
  <img src="https://img.shields.io/badge/runtime-Node%2022%2B%20%7C%20Bun%20%7C%20Deno-0d9488" alt="Cross-runtime">
</p>

<p align="center">
  <a href="https://kysera.dev">Documentation</a> &bull;
  <a href="https://kysera.dev/docs/getting-started">Getting Started</a> &bull;
  <a href="https://kysera.dev/docs/api/overview">API Reference</a> &bull;
  <a href="https://github.com/kysera-dev/kysera/tree/main/examples">Examples</a>
</p>

---

Kysera adds repositories, query filters and transaction helpers to Kysely. You supply the database schema and driver. A shared executor intercepts supported query builders, and repositories add operations such as soft deletion and audit history.

Use the executor for both repository and functional queries. A raw Kysely instance, raw SQL and queries that bypass the executor also bypass its interceptors. Repository extensions run only when called through the extended repository. Where you need enforcement for every database client, configure permissions and policies in the database itself.

## Architecture

```
Layer 5  Plugins          @kysera/soft-delete · audit · timestamps · rls
Layer 4  Data access      @kysera/repository (structured CRUD) | @kysera/dal (functional)
Layer 3  Execution        @kysera/executor — shared query interception
Layer 2  Operations       @kysera/migrations · infra · debug · testing · dialects · cli
Layer 1  Core             @kysera/core — errors, pagination, types, logging
Layer 0  Kysely           untouched underneath — always reachable
```

Plugins declare priority tiers and run in a fixed, inspectable order —
`CONTEXT (1100) → SECURITY (1000) → FILTER (500) → TRANSFORM (100) → AUDIT (50) → DEBUG (−100)`.
Plugin dependencies can constrain this order.

## Packages

The 13 libraries expect Kysely as a peer dependency. The CLI installs its own Kysely and drivers. Migrations require Zod. For the other libraries, install Zod when using the corresponding validation features.

| Package | Purpose |
|---|---|
| [`@kysera/core`](https://kysera.dev/docs/api/core) | Errors, pagination, types, logging, dialect detection, shared row cache |
| [`@kysera/executor`](https://kysera.dev/docs/api/executor) | Unified execution layer — plugin interception |
| [`@kysera/repository`](https://kysera.dev/docs/api/repository) | Repository pattern, validation adapters, upserts, atomic transitions |
| [`@kysera/dal`](https://kysera.dev/docs/api/dal) | Functional data access: composable queries, transactions with savepoints |
| [`@kysera/soft-delete`](https://kysera.dev/docs/plugins/soft-delete) | Read filtering + mutation narrowing to live rows |
| [`@kysera/timestamps`](https://kysera.dev/docs/plugins/timestamps) | `created_at` / `updated_at` on repository writes, bulk included |
| [`@kysera/audit`](https://kysera.dev/docs/plugins/audit) | Row-level history, atomic with the mutation, restore included |
| [`@kysera/rls`](https://kysera.dev/docs/plugins/rls) | Declarative row-level security + native PostgreSQL RLS generation |
| [`@kysera/migrations`](https://kysera.dev/docs/api/migrations) | Advisory-locked, checksum-verified migration runner |
| [`@kysera/infra`](https://kysera.dev/docs/api/infra) | Health checks, retry, transaction retry, circuit breaker, shutdown, pool metrics |
| [`@kysera/debug`](https://kysera.dev/docs/api/debug) | Query logging, slow-query alerts, profiler |
| [`@kysera/testing`](https://kysera.dev/docs/api/testing) | Transaction-rollback isolation, factories, DB detection, plugin test harness |
| [`@kysera/dialects`](https://kysera.dev/docs/api/dialects) | PostgreSQL / MySQL / SQLite / MSSQL adapters, unified error matching |
| [`@kysera/cli`](https://kysera.dev/docs/cli/overview) | `doctor`, live-DB codegen, migrations, RLS DDL, scaffolding |

## Private packages

This workspace installs dependencies from [registry.omnitron.dev](https://registry.omnitron.dev/).
Ask the registry administrator for a read-only account. Create a session in
your user profile. Keep credentials out of Git and build images.

```sh
npm login --auth-type=legacy --registry=https://registry.omnitron.dev/
npm whoami --registry=https://registry.omnitron.dev/
pnpm install --frozen-lockfile
```

Sessions last two hours. Sign in again if the registry returns HTTP 401.
A missing version must be reviewed and imported by the registry operator.
There is no public fallback. CI uses its own reader via the
`OMNITRON_REGISTRY_READ_PASSWORD` Actions secret. Fork jobs have no
access to that secret. Never run unreviewed changes with a registry credential.
Dependency checks send only locked names and versions to the [OSV API](https://google.github.io/osv.dev/post-v1-querybatch/).
A finding or an incomplete response fails the check.

### Publish a tagged batch

From a clean checkout, prepare the release with read access. Review the
commit, local tag and archive digests. Use the publisher only for the
final command. Use a separate npm user configuration for that step.
These commands leave remote Git refs unchanged.

```sh
pnpm exec xec release "$VERSION" --registry-only --skip-publish --dry-run
pnpm exec xec release "$VERSION" --registry-only --skip-publish --apply

# Review the sealed archives with the reader before switching to the publisher.
pnpm exec xec release "$VERSION" --registry-only --resume-from . --dry-run
pnpm exec xec release "$VERSION" --registry-only --resume-from . --apply
```

If the registry allows anonymous reads, a local Omnitron operator can add
`--managed-registry` to both resume commands for stable versions. See the
[managed publisher procedure](website/docs/guides/releasing.md#private-registry-release).

For an interrupted publication, repeat the final command with the same
version and sealed archives. Verify the downloaded bytes before announcing
the release.

## Quick start

Use Node.js 22.18.0 or later for the CLI. Configure the private registry in the consumer project. The example expects `DATABASE_URL` and a PostgreSQL `users` table with a generated primary key, unique email and nullable `deleted_at` column.

```bash
npm install kysely@^0.29.10 pg@^8.23.1 zod@^4.6.7
npm install -D @types/pg@^8.23.1
npm install @kysera/executor @kysera/repository @kysera/soft-delete
```

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string; name: string; deleted_at: Date | null }
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })

try {
  const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
  const base = orm.createRepository(exec =>
    createRepositoryFactory(exec).create({
      tableName: 'users',
      mapRow: row => row,
      schemas: { create: zodAdapter(z.object({ email: z.email(), name: z.string() })) }
    })
  )
  const users = base as typeof base & SoftDeleteMethods<Awaited<ReturnType<typeof base.create>>>
  const user = await users.create({ email: 'ada@example.com', name: 'Ada' })
  await users.softDelete(user.id)
  console.log(await users.findById(user.id)) // null
} finally {
  await db.destroy()
}
```

To try the CLI without running a PostgreSQL server, create a separate SQLite starter.

```bash
npx @kysera/cli init my-app --database sqlite
cd my-app
npx kysera doctor
```

For a transaction, bind the repository to the transaction executor. Both reads and writes below use the same connection. This example runs inside the `try` block above.

```typescript
await orm.executor.transaction().execute(async trx => {
  const transactionUsers = users.withTransaction(trx)
  const created = await transactionUsers.create({ name: 'Grace', email: 'grace@example.com' })
  return trx.selectFrom('users').selectAll().where('id', '=', created.id).executeTakeFirstOrThrow()
})
```

→ [Repository vs DAL, and when to use which](https://kysera.dev/docs/guides/dal-vs-repository)

## Security model

- **RLS** adds row filters to supported queries and checks permissions and input values on repository mutations. Row checks on bulk operations are bounded by `maxBulkRowChecks`. The plugin requires a context by default. See [native PostgreSQL policies](https://kysera.dev/docs/plugins/rls) for database-level enforcement.
- **Soft delete** adds a live-row predicate to intercepted `SELECT`, `UPDATE` and `DELETE` builders. Call `softDelete(id)` to mark a record. The ordinary `delete(id)` still deletes a live record permanently.
- **Scope**. `withPluginMetadata(executor, { includeDeleted: true })` creates a derived executor. Every query through that executor inherits the flag. Keep it local to the intended operation. This flag does not disable RLS.

→ [Multi-tenancy walkthrough](https://kysera.dev/docs/guides/multi-tenancy)

## Operations

- **Migrations**: advisory locks serialize concurrent runners on PostgreSQL
  (`pg_try_advisory_lock`), MySQL (`GET_LOCK`), and MSSQL (`sp_getapplock`); sha256
  checksums detect drift (`migrate verify`); dry-run plans and `migrate baseline` adopt
  existing schemas; stable `--json` shapes for CI.
- **CLI**: `kysera doctor` checks runtime, config, drivers, connectivity, migration state,
  and version drift in one shot; `kysera generate database` turns a live database into a
  typed `Database` interface with `Generated<>` columns; shell completions for bash/zsh/fish.
- **Runtime infra**: health checks and monitoring, retry with backoff,
  `withTransactionRetry` (re-runs whole transactions on serialization failures and
  deadlocks — proven against real PostgreSQL 40001/40P01), circuit breaker, graceful
  shutdown with documented drain semantics, pool metrics with an honest `detected` flag.
- **Debugging**: query logging with parameters omitted by default, slow-query alerts, percentile
  profiling — wraps any Kysely instance.

→ [Production operations guide](https://kysera.dev/docs/guides/production)

## Database & runtime support

| | PostgreSQL | MySQL | SQLite | MSSQL |
|---|---|---|---|---|
| Queries, repositories, DAL, plugins | ✅ | ✅ | ✅ | ✅ |
| Dialect-aware pagination | ✅ | ✅ | ✅ | ✅ (`OFFSET…FETCH` / `TOP`) |
| Error parsing (`parseDatabaseError`) | ✅ | ✅ | ✅ | ✅ |
| Migration advisory locks | ✅ | ✅ | single-writer | ✅ (`sp_getapplock`) |
| Native RLS DDL generation | ✅ | — | — |
| CLI target | ✅ | ✅ | ✅ | ⚠️ not yet |

The libraries declare Node.js 22 or later and Bun 1.0 or later. The CLI requires Node.js 22.18.0 or later. See the [runtime guide](https://kysera.dev/docs/guides/runtimes) for Bun and Deno smoke checks and driver constraints.

CI runs tests on Node.js 22 and 24, checks examples against package declarations, builds the documentation site and exercises database integrations. The documentation checks include website snippets and examples compiled against workspace sources. See [benchmark results](bench/RESULTS.md) for the measured configurations.

## When *not* to use Kysera

- A small CRUD app with one developer — raw Kysely, or an ORM you already know, is simpler.
- You want schema-first modelling with generated entities and relations — that's an ORM's
  job; Kysera keeps your interfaces as the source of truth.
- Your primary database is MSSQL and you need the CLI today — the data layer and locked
  migrations are covered; CLI targeting is still pending.

## Development

Use Node.js 22.18.0 or newer for Xec. Install the frozen workspace once, then use its pinned Xec CLI from the repository root. Turbo handles the build graph and caching.

```bash
pnpm exec xec verify --dry-run       # JSON plan, no checks executed
pnpm exec xec verify                 # fast offline checks
pnpm exec xec verify --ci            # quality, docs and tests in order
pnpm exec xec verify --level docs    # run a single group
```

| Group | Checks |
| --- | --- |
| `local` (default) | Type-check Xec commands, compile README examples in memory and test the automation. |
| `quality` | Check command types, audit dependencies against OSV, then lint and type-check the workspace. |
| `website` | Type-check the Lumen site, check its content, build and verify its routes, then run Chromium. |
| `docs` | Run the website checks, validate README and website snippets, build library declarations and type-check the three example projects. |
| `tests` | Test the automation and release tools, then run the workspace test suite. |

Use either `--ci` or `--level`. Append `--dry-run` to inspect the exact arguments and deadlines. The first failed gate stops the queue. The `website`, `docs` and `--ci` runs require [Chromium for Playwright](website/README.md). Service-backed integration jobs and runtime smoke tests remain separate CI jobs.

```bash
pnpm install --frozen-lockfile  # install workspace
pnpm build          # build all packages
pnpm test           # run all tests (live-DB suites auto-detect docker)
pnpm test:multi-db  # against live PostgreSQL/MySQL (docker compose provided)
pnpm typecheck      # strict TypeScript across the monorepo
pnpm lint           # run workspace lint scripts
pnpm bench          # performance suite → bench/RESULTS.md
```

pnpm + Turborepo monorepo: packages in `packages/*`, the CLI in `apps/cli`, runnable
examples in `examples/*`, documentation in `website/`.

## License

[MIT](LICENSE) © LuxQuant

## Maintainer releases

`pnpm exec xec release "$VERSION"` previews a release. Supply a canonical version without the `v` prefix. `--apply` enables changes. The default release target includes remote Git refs and package publication. For a private registry release with local refs only, follow [Publish a tagged batch](#publish-a-tagged-batch). `--yes` accepts prompts during an explicit application.

See the [release and recovery guide](website/docs/guides/releasing.md) for npm publication,
GitHub Release completion and regression checks.

Build the CLI image from the repository root with
`docker build -f apps/cli/Dockerfile -t kysera-cli .`. The builder uses the
repository's pinned pnpm and lockfile; its final stage contains the isolated CLI
deployment and the database clients. An approved, digest-pinned Node base may be
selected with `--build-arg NODE_IMAGE=...`.
