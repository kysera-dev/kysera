# Getting Started with Kysera

Build a PostgreSQL application with Kysely, repositories and transaction-scoped plugins. Use a disposable development database for the migration and write examples. See the [Omnitron registry guide](../README.md#registry-and-installation) before installing dependencies.

## Installation

```bash
# Install core packages (zod is optional for validation)
pnpm add kysely@^0.29.10 @kysera/core @kysera/executor @kysera/repository
pnpm add zod@^4.6.7  # Used by the examples and required by migrations

# Install database driver (choose one)
pnpm add pg@^8.23.1 && pnpm add -D @types/pg@^8.23.1  # PostgreSQL
pnpm add mysql2@^3.27.0                              # MySQL
pnpm add better-sqlite3@^13.2.0 && pnpm add -D @types/better-sqlite3@^9.6.0  # SQLite

# Install optional plugins
pnpm add @kysera/audit @kysera/soft-delete @kysera/timestamps @kysera/migrations @kysera/infra
pnpm add -D @kysera/testing vitest
```

## Quick Start

Set `DATABASE_URL` to your PostgreSQL connection string. TypeScript interfaces describe the tables. Run the [migrations below](#database-migrations) after opening the connection and before using the repositories.

### 1. Define Your Database Schema

```typescript
import type { Generated } from 'kysely'

// Define your database schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    created_at: Generated<Date>
    updated_at: Date | null
  }
}
```

### 2. Create Database Connection

```typescript
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10
    })
  })
})
```

### 3. Create Repositories

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

// Define schemas for validation
const userSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1)
})

const postSchema = z.object({
  user_id: z.number(),
  title: z.string().min(1),
  content: z.string()
})

// Create factory
const factory = createRepositoryFactory(db)

// Create repositories
const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => row,
  schemas: {
    create: zodAdapter(userSchema),
    update: zodAdapter(userSchema.partial())
  }
})

const postRepo = factory.create({
  tableName: 'posts' as const,
  mapRow: row => row,
  schemas: {
    create: zodAdapter(postSchema),
    update: zodAdapter(postSchema.partial())
  }
})
```

### 4. Use Repositories

```typescript
// Create a user
const user = await userRepo.create({
  email: 'john@example.com',
  name: 'John Doe'
})

// Find user by ID
const foundUser = await userRepo.findById(user.id)

// Update user
const updated = await userRepo.update(user.id, {
  name: 'John Smith'
})

// List users with pagination
const { items, total } = await userRepo.findAndCount({
  orderBy: 'id',
  limit: 10,
  offset: 0
})

// Delete user
await userRepo.delete(user.id)
```

## Using Transactions

```typescript
// Rebind each repository so that neither write escapes the transaction.
await db.transaction().execute(async trx => {
  const repos = {
    users: userRepo.withTransaction(trx),
    posts: postRepo.withTransaction(trx)
  }

  // All operations are atomic
  const user = await repos.users.create({
    email: 'jane@example.com',
    name: 'Jane Doe'
  })

  await repos.posts.create({
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  })

  // If error occurs, both operations roll back
})
```

## Using Plugins

Register plugins once. The factory passed to `orm.createRepository` receives the shared executor. An earlier factory bound to the original database would bypass query interception. The assertions below describe the methods added at runtime by the registered plugins.

```typescript
import { createORM, type Repository } from '@kysera/repository'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Selectable } from 'kysely'

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

const orm = await createORM(db, [
  auditPlugin({ tables: ['users'] }),
  softDeletePlugin({ tables: ['users'] }),
  timestampsPlugin({ tables: ['posts'] })
])
const users = orm.createRepository(exec =>
  createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(userSchema), update: zodAdapter(userSchema.partial()) }
  })
) as Repository<User, Database> & SoftDeleteMethods<User> & AuditRepositoryExtensions<User>
```

### Audit Plugin

The audit plugin records repository mutations. Reads and writes issued directly through Kysely do not create repository audit events. Review [audit table setup](../packages/audit/README.md) before using this plugin in production.

```typescript
const author = await users.create({ email: 'author@example.com', name: 'Author' })
const history = await users.getAuditHistory(author.id)
```

### Soft Delete Plugin

```typescript
await users.softDelete(author.id)
const visible = await users.findById(author.id) // null
const archived = await users.findWithDeleted(author.id)
await users.restore(author.id)
```

Use `hardDelete` only when permanent deletion is intended. Ordinary `delete` also removes a live row permanently.

### Timestamps Plugin

Validate the application fields before passing input to the timestamped repository. The example uses the native adapter internally so the timestamp fields added by the plugin survive input parsing.

```typescript
import { nativeAdapter } from '@kysera/repository'
import type { Insertable, Updateable } from 'kysely'

const posts = orm.createRepository(exec =>
  createRepositoryFactory(exec).create({
    tableName: 'posts',
    mapRow: row => row,
    schemas: {
      create: nativeAdapter<Insertable<Database['posts']>>(),
      update: nativeAdapter<Updateable<Database['posts']>>()
    }
  })
) as Repository<Post, Database> & TimestampMethods<Post>

const post = await posts.create(postSchema.parse({
  user_id: author.id,
  title: 'My Post',
  content: 'Content'
}))
await posts.update(post.id, postSchema.partial().parse({ title: 'Updated Title' }))
await posts.touch(post.id)
```

## Database Migrations

```typescript
import { createMigrationRunner, createMigration } from '@kysera/migrations'
import { sql } from 'kysely'

// Define migrations
const migrations = [
  createMigration<Database>(
    '001_create_users',
    async db => {
      await db.schema
        .createTable('users')
        .addColumn('id', 'serial', col => col.primaryKey())
        .addColumn('email', 'varchar(255)', col => col.notNull().unique())
        .addColumn('name', 'varchar(100)', col => col.notNull())
        .addColumn('deleted_at', 'timestamp')
        .addColumn('created_at', 'timestamp', col =>
          col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`)
        )
        .execute()
    },
    async db => {
      await db.schema.dropTable('users').execute()
    }
  ),

  createMigration<Database>(
    '002_create_posts',
    async db => {
      await db.schema
        .createTable('posts')
        .addColumn('id', 'serial', col => col.primaryKey())
        .addColumn('user_id', 'integer', col =>
          col.notNull().references('users.id').onDelete('cascade')
        )
        .addColumn('title', 'varchar(255)', col => col.notNull())
        .addColumn('content', 'text', col => col.notNull())
        .addColumn('updated_at', 'timestamp')
        .addColumn('created_at', 'timestamp', col =>
          col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`)
        )
        .execute()
    },
    async db => {
      await db.schema.dropTable('posts').execute()
    }
  )
]

// Create migration runner
const runner = createMigrationRunner(db, migrations)

// Run all pending migrations
await runner.up()

// Check migration status
await runner.status()

```

Create a separate runner with `createMigrationRunner(db, migrations, { dryRun: true })` to preview a migration plan. On a disposable database you can call `runner.down(1)` to reverse one migration or `runner.reset()` to roll back the full set. Here the down migrations drop tables and their data.

## Health Checks

```typescript
import { checkDatabaseHealth } from '@kysera/infra'

const health = await checkDatabaseHealth(db)
console.log(health.status, health.metrics?.checkLatency)
```

Pass `createMetricsPool(pool)` from `@kysera/infra` as the second argument to include metrics from the same pool used by the database.

## Testing Utilities

Run this test against an isolated database with the schema already applied. The helper rolls back the transaction when the callback finishes.

```typescript
import { expect, it } from 'vitest'
import { testInTransaction, createFactory } from '@kysera/testing'

it('reads a newly inserted user', async () => {
  const buildUser = createFactory({ email: 'test@example.com', name: 'Test' })
  await testInTransaction(db, async trx => {
    const scoped = userRepo.withTransaction(trx)
    const input = buildUser({ name: 'Ada' })
    const created = await scoped.create(input)
    expect(await scoped.findById(created.id)).toMatchObject(input)
  })
})
```

## Error Handling

Validate input separately from driver failures. For a raw PostgreSQL error, use the dialect-aware parser. Preserve the original error for unexpected failures.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const input = userSchema.parse({ email: 'another@example.com', name: 'Ada' })
try {
  await db.insertInto('users').values(input).execute()
} catch (error) {
  const parsed = parseDatabaseError(error, 'postgres')
  if (!(parsed instanceof UniqueConstraintError)) throw error
  console.error('A unique value already exists')
}
```

## Pagination

Use `find` for an array of rows and `findAndCount` for both the rows and total count. For keyset pagination order by a stable, unique key and read the next cursor from `pagination`.

```typescript
import { paginateCursor } from '@kysera/core'

const page = await userRepo.find({ orderBy: 'id', limit: 10, offset: 10 })
const query = db.selectFrom('users').selectAll()
const orderBy = [{ column: 'id', direction: 'asc' }] as const
const first = await paginateCursor(query, { orderBy: [...orderBy], limit: 10 })
if (first.pagination.nextCursor) {
  const second = await paginateCursor(query, {
    orderBy: [...orderBy],
    limit: 10,
    cursor: first.pagination.nextCursor
  })
  console.log(second.data)
}
```

## Best Practices

- Bind every repository in a transaction to its transaction executor.
- Validate input at the service boundary and enforce uniqueness in the database.
- Use parameterized Kysely expressions for values. Select identifiers from an allowlist.
- Close the pool with `await db.destroy()` in the application's shutdown path or a script's `finally` block.

## Next Steps

- [API reference](https://kysera.dev/docs/api/overview)
- [Example blog application](../examples/blog-app)
- [Plugin authoring guide](./PLUGIN_AUTHORING_GUIDE.md)
- [Best practices](./BEST_PRACTICES.md)
- [GitHub issues](https://github.com/kysera-dev/kysera/issues)
