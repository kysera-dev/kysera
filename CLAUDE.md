# Kysera

Kysera adds repositories, a functional data access layer and plugins to Kysely.

## Quick Start

Use Node.js 22.18 or newer for Xec and the pnpm version pinned in the
root `package.json`. Run these commands from the workspace root.

```bash
pnpm install --frozen-lockfile
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec turbo run build --filter=@kysera/core...
```

Use Turbo to schedule package builds and cache their outputs. For a
workspace-wide review, inspect `pnpm exec xec verify --ci --dry-run`
and follow the [website setup](website/README.md) for Chromium.

## Monorepo Structure

```
kysera/
├── packages/           # 13 published packages
│   ├── core/          # Errors, pagination, types, logger, dialect detection
│   ├── executor/      # Unified Execution Layer (plugin interception)
│   ├── repository/    # Repository pattern + Zod validation
│   ├── dal/           # Functional Data Access Layer
│   ├── dialects/      # Dialect adapters (postgres/mysql/sqlite/mssql helpers)
│   ├── soft-delete/   # Soft delete plugin
│   ├── audit/         # Audit logging with restore
│   ├── timestamps/    # Auto created_at/updated_at
│   ├── migrations/    # Migration system (advisory-locked runner)
│   ├── rls/           # Row-Level Security
│   ├── debug/         # Query logging & profiling
│   ├── infra/         # Health checks, retry, circuit breaker
│   └── testing/       # Transaction isolation, factories
├── apps/cli/          # @kysera/cli - CLI tool
├── examples/          # blog-app, e-commerce, multi-tenant-saas
├── website/           # Lumen documentation and Prism UI
├── test/fixtures/database/ # Shared SQL fixtures for PostgreSQL and MySQL
└── .xec/              # Project commands, configuration, checks and tests
```

## Version Info

Read the public package versions and supported Kysely ranges from their
manifests. The root `packageManager` field pins pnpm. Use `pnpm-lock.yaml`
for exact tool and database driver versions. Keep workspace ranges intact
when updating packages.

## Automation boundaries

- Xec owns project automation. Reuse its public commands, tasks, pipelines
  and release API. Keep Kysera-specific checks in `.xec/lib/` and their
  tests in `.xec/tests/`. Avoid parallel runners and shell wrappers.
- Use `workspaceRelease` from `@xec-sh/cli/release`. Kysera supplies release
  policy, the `release:check` task and the packaged CLI acceptance check.
  Version changes, tagging, transport, publication and recovery belong to
  Xec. The CLI ships in the same batch as the libraries.
- Keep package build and test commands local to their package. Turbo owns
  dependency ordering. CI provisions runners and services and invokes the
  same verification commands as the local checkout.

## Critical Rules

### Must Follow

- ESM-only (`"type": "module"`)
- TypeScript strict mode (all flags enabled)
- Zero runtime dependencies in core packages
- Cross-runtime compatibility (Node, Bun, Deno)
- 95% test coverage minimum
- No `any` types

### Must Not Do

- CommonJS exports
- External runtime dependencies in core
- Mutable state
- Synchronous I/O
- Runtime-specific code

## Code Patterns

### Unified Execution Layer

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor (works with both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Plugins automatically apply to all queries
const users = await executor.selectFrom('users').selectAll().execute()
```

### Repository with Plugins

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Repository methods have soft-delete extensions
await userRepo.softDelete(1)
await userRepo.restore(1)
```

### DAL Pattern with Plugins

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL queries automatically get plugin filters
const getUser = createQuery((ctx, id: string) =>
  ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
)

const ctx = createContext(executor) // Pass executor, not raw db
const user = await getUser(ctx, '1') // soft-delete filter applied!

// Transactions preserve plugins
await withTransaction(executor, async txCtx => {
  await getUser(txCtx, userId) // plugins still work in transaction
})
```

### CQRS-lite Pattern (Repository + DAL)

```typescript
const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  // Repository for writes
  const userRepo = orm.createRepository(createUserRepository)
  const user = await userRepo.create({ name: 'Alice' })

  // DAL for complex reads (same transaction, same plugins)
  const stats = await getDashboardStats(ctx, user.id)
})
```

### Error Handling

```typescript
import { parseDatabaseError, DatabaseError } from '@kysera/core'

try {
  await repo.create(data)
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle duplicate
  }
}
```

## Package Dependencies

```
@kysera/executor (0 runtime deps) ← Unified Execution Layer
    │
    ├── @kysera/dal → @kysera/executor, @kysera/core
    │
    └── @kysera/repository → @kysera/executor, @kysera/dal, @kysera/core
            ├── @kysera/soft-delete → @kysera/core (peer: executor)
            ├── @kysera/audit → @kysera/core (peer: executor, repository)
            ├── @kysera/timestamps → @kysera/core (peer: executor, repository)
            └── @kysera/rls → @kysera/core (peer: executor, repository)

@kysera/core → @kysera/executor (type-only)
@kysera/dialects → @kysera/core
@kysera/debug → @kysera/core
@kysera/infra → @kysera/core
@kysera/testing → @kysera/core (peer: executor, better-sqlite3)
@kysera/migrations → @kysera/core
```

**Architecture Note**: `@kysera/executor` is the foundation package that enables plugins to work with both Repository and DAL patterns. Both `@kysera/dal` and `@kysera/repository` depend on it for unified plugin interception.

## Testing

```bash
pnpm exec xec verify --level tests
pnpm test:coverage
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

For a shared host, disable live service discovery with
`TEST_POSTGRES=false TEST_MYSQL=false TEST_MSSQL=false pnpm exec xec verify --level tests`.
For database-backed checks, `test-docker` uses a unique local Compose
project, dynamic loopback ports and serialized tests against PostgreSQL
and MySQL. The `pnpm test:docker` alias invokes `xec test-docker`. Omit
`--mssql` to skip experimental SQL Server. Reuse
`test/fixtures/database/` for the PostgreSQL and MySQL initialization
files in CI. Direct `pnpm test:multi-db` runs require dedicated services.

Read each package's coverage thresholds in its `vitest.config.ts`.
Keep the existing thresholds and strengthen coverage when changing code.
Package tests live in `packages/*/test/`.

## Build Configuration

**tsup.config.ts pattern:**

```typescript
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'], // ESM only
  dts: true,
  minify: true,
  treeshake: true,
  target: 'esnext',
  platform: 'neutral', // Cross-runtime
  external: ['kysely']
})
```

**Package exports pattern:**

```json
{
  "type": "module",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" }
  },
  "sideEffects": false
}
```

## Release Process

Use a clean `main` and a stable `VERSION` without a `v` prefix. Preview
each stage. The preview checks local inputs only.

```bash
pnpm exec xec release --list-packages
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
```

For an authorized release, follow the [release guide](website/docs/guides/releasing.md)
to confirm each stage with `--yes`. Review the sealed archives and local
tag before pushing. Require passing `ci.yml` on the exact `main` push
before managed publication. Retain archives and receipts until Xec
confirms the full registry inventory and matching GitHub Release.
`--github-only --yes` can create a missing release after full public
verification. Keep publisher credentials outside the project.

## CI/CD

- [ci.yml](.github/workflows/ci.yml) checks the workspace, tests,
  database services, runtime compatibility, website and examples.
- [deploy-docs.yml](.github/workflows/deploy-docs.yml) publishes the
  verified Lumen output to GitHub Pages. It has no package publishing role.
- [cli-image.yml](.github/workflows/cli-image.yml) builds an image on manual
  dispatch on an existing stable release tag. It creates no separate release.
- [bench.yml](.github/workflows/bench.yml) collects benchmark results on a
  schedule or on demand. It does not gate a release.

## Decision Framework

Priority order:

1. **Correctness** - Must work correctly
2. **Type Safety** - Fully typed, no any
3. **Simplicity** - Easiest to understand
4. **Performance** - Production-ready
5. **Size** - Smaller is better

## File Locations

| Purpose         | Location           |
| --------------- | ------------------ |
| Source code     | `packages/*/src/`  |
| Tests           | `packages/*/test/` |
| Build output    | `packages/*/dist/` |
| Documentation   | `website/docs/`    |
| Automation      | `.xec/commands/`, `.xec/config.yaml`, `.xec/lib/` |
| Automation tests | `.xec/tests/` |
| SQL fixtures     | `test/fixtures/database/` |

## Troubleshooting

Inspect the first failed verification step with the relevant
`pnpm exec xec verify --level <group> --dry-run`. Compare the installed
pnpm version and workspace lockfile before changing dependencies.

For database failures, inspect the exact Compose project named by
`test-docker`. If cleanup is unconfirmed, check that project's resources
before proceeding. See [database testing](website/docs/guides/multi-database.md#docker-setup).
