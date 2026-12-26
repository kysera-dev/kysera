# Kysera

Type-safe data access toolkit for TypeScript, built on Kysely. Repository pattern, Functional DAL, and plugin ecosystem — not an ORM.

## Quick Start

```bash
pnpm install        # Install dependencies
pnpm build          # Build all packages
pnpm test           # Run tests
pnpm dev            # Watch mode
pnpm typecheck      # Type checking
pnpm lint           # ESLint
pnpm format         # Prettier
```

**Package-specific:**

```bash
pnpm --filter @kysera/core build      # Build single package
turbo build --filter=@kysera/core     # With Turborepo
```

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
└── scripts/           # Release & automation
```

## Version Info

| Tool               | Version  |
| ------------------ | -------- |
| Kysera packages    | 0.8.8    |
| Kysely (peer)      | >=0.29.0 (dev: ^0.29.4) |
| TypeScript         | ^6.0.3   |
| Turbo              | ^2.10.8  |
| Vitest             | ^4.1.10  |
| Zod (optional)     | ^4.4.3   |
| pnpm               | >=10.0.0 |
| Node.js            | >=22.0.0 |
| Bun                | >=1.0.0  |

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

**Test commands:**

```bash
pnpm test                          # All tests
pnpm test:coverage                 # With coverage
pnpm test:multi-db                 # PostgreSQL/MySQL/SQLite (serialized: shared test DB)
pnpm test:docker                   # Docker containers
```

**Multi-DB runs** need the docker containers and env toggles:

```bash
pnpm docker:up
TEST_POSTGRES=true TEST_MYSQL=true pnpm test:multi-db
```

**Coverage thresholds (vitest.config.ts, per package):**

- Standard: Lines 95% / Functions 95% / Branches 85% / Statements 95%
- Exceptions (ratchet floors, raised as coverage grows): `migrations` 84/84/72/84,
  `dialects` 60/75/55/60 (real-DB surface covered by `test:multi-db`)

**Test file locations:** `packages/*/test/`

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

```bash
pnpm exec xec verify                           # Offline smoke checks
pnpm exec xec verify --ci --dry-run            # Review CI gates
pnpm exec xec verify --level website           # Lumen and Chromium before Pages deployment
pnpm exec xec release "$VERSION" --dry-run     # Preview remote Git and package publication
```

See [release and recovery](website/docs/guides/releasing.md) for the explicit `--apply` step and the separate registry-only workflow. A new release always builds and tests the candidate.

## CI/CD

GitHub Actions workflows (`.github/workflows/`):

- `ci.yml` - Workspace validation (Node 22.x and 24.x)
- `cli-release.yml` - CLI releases
- `deploy-docs.yml` - Verify the Lumen site and publish its checked build to GitHub Pages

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
| Specifications  | `specs/`           |
| Release scripts | `scripts/`         |

## Troubleshooting

**Build issues:**

```bash
turbo daemon clean          # Clear Turborepo cache
pnpm install --force        # Force reinstall
```

**Test database:**

```bash
pnpm docker:up              # Start PostgreSQL/MySQL
pnpm docker:down            # Stop containers
```
