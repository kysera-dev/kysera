---
title: "Repository-Muster"
description: "Das Repository-Muster in Kysera verstehen"
slug: "/de/docs/core-concepts/repository-pattern"
locale: "de"
canonicalId: "core-concepts/repository-pattern"
canonicalSha256: "43e0bd80eb874d4f"
---

# Repository-Muster {#repository-pattern}


Das Repository-Muster von Kysera bietet eine saubere Abstraktion über Datenbankoperationen mit integrierter Typsicherheit und Validierung. Repositories bauen auf der Basisschicht **@kysera/executor** auf und ermöglichen dadurch eine einheitliche Plugin-Unterstützung.

## Repositories erstellen {#creating-repositories}

### createORM mit Plugins verwenden (empfohlen) {#using-createorm-with-plugins-recommended}

Der empfohlene Ansatz – `createORM` verwendet intern `createExecutor()` für die Plugin-Unterstützung:

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function archiveAndRestore(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const hidden = await users.findById(id) // null
  const restored = await users.restore(id)
  return { hidden, restored }
}
```

### Alternative: Repository Factory verwenden (ohne Plugins) {#alternative-using-repository-factory-no-plugins}

Für einfachere Anwendungsfälle ohne Plugins:

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

// Create factory
const factory = createRepositoryFactory(db)

// Create repository (no plugin support)
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(CreateUserSchema),
    update: zodAdapter(UpdateUserSchema)
  }
})
```

### Repository-Konfiguration {#repository-configuration}

```typescript
interface RepositoryConfig<Table, Entity> {
  tableName: string
  schema?: string                        // PostgreSQL schema (e.g., 'auth', 'tenant_123')
  primaryKey?: PrimaryKeyColumn          // Default: 'id'
  primaryKeyType?: PrimaryKeyTypeHint    // Default: 'number'
  dialect?: DialectConfig                // Database dialect config
  mapRow: (row: Selectable<Table>) => Entity
  schemas: {
    entity?: ValidationSchema<Entity>    // Optional result validation
    create: ValidationSchema             // Required input validation
    update?: ValidationSchema            // Optional (uses create.partial() if omitted)
  }
  validateDbResults?: boolean            // Default: NODE_ENV === 'development'
  validationStrategy?: 'none' | 'strict' // Default: 'strict'
}
```

:::info
Die Eigenschaft `schemas` nutzt die Schnittstelle `ValidationSchema`. Kapseln Sie Ihre Schemas mit `zodAdapter()`, `valibotAdapter()`, `typeboxAdapter()`, oder verwenden Sie `nativeAdapter()` für den Verzicht auf Validierung.
:::

## Repository-Methoden {#repository-methods}

Jedes Repository stellt diese Standardmethoden bereit:

### Operationen für einzelne Datensätze {#single-record-operations}

```typescript
// Find by ID
const user = await userRepo.findById(1)

// Create new record
const newUser = await userRepo.create({
  email: 'john@example.com',
  name: 'John Doe'
})

// Update record
const updated = await userRepo.update(1, { name: 'John Smith' })

// Delete record
const deleted = await userRepo.delete(1)
```

### Batch-Operationen {#batch-operations}

```typescript
// Find multiple by IDs
const users = await userRepo.findByIds([1, 2, 3])

// Bulk create (single query on PostgreSQL/SQLite; sequential inserts on MySQL)
const newUsers = await userRepo.bulkCreate([
  { email: 'user1@example.com', name: 'User 1' },
  { email: 'user2@example.com', name: 'User 2' }
])

// Bulk update (processed sequentially; throws NotFoundError if any record is missing)
const updated = await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } }
])

// Bulk delete
const count = await userRepo.bulkDelete([1, 2, 3])
```

### Abfrageoperationen {#query-operations}

```typescript
// Find all
const allUsers = await userRepo.findAll()

// Find with conditions
const activeUsers = await userRepo.find({
  where: { status: 'active' }
})

// Find one with conditions
const admin = await userRepo.findOne({
  where: { role: 'admin' }
})

// Count records
const count = await userRepo.count({
  where: { status: 'active' }
})

// Check existence
const exists = await userRepo.exists({
  where: { email: 'test@example.com' }
})
```

### Paginierung {#pagination}

```typescript
// Offset-based pagination
const page = await userRepo.paginate({
  limit: 20,
  offset: 0,
  orderBy: 'created_at',
  orderDirection: 'desc'
})
// Returns: { items: User[], total: number, limit: number, offset: number }

// Cursor-based pagination (more efficient for large datasets)
const result = await userRepo.paginateCursor({
  limit: 20,
  cursor: null, // null for first page
  orderBy: 'created_at',
  orderDirection: 'desc'
})
// Returns: { items: User[], nextCursor: { value: Entity[K]; id: PK } | null, hasMore: boolean }
```

## Repository-Bundles {#repository-bundles}

### Mit createORM und Plugins {#with-createorm-and-plugins}

Mehrere Repositories mit gemeinsamen Plugins erstellen:

<!-- doc-snippet: skip -->
```typescript
import type { Transaction } from 'kysely'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create ORM with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Create all repositories
const userRepo = orm.createRepository(createUserRepository)
const postRepo = orm.createRepository(createPostRepository)
const commentRepo = orm.createRepository(createCommentRepository)

// Use repositories (plugins automatically applied)
const user = await userRepo.findById(1)

// Transaction with orm.transaction() - plugins preserved
await orm.transaction(async (ctx) => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction)
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  const user = await txUserRepo.create({ ... })

  // DAL queries take ctx directly (same transaction, same plugins)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::warning{title="Repositories treten Transaktionen nicht automatisch bei"}
Repositories, die mit `orm.createRepository()` erstellt wurden, bleiben an den Basis-Executor gebunden. Ein direkter Aufruf von `userRepo.create()` innerhalb von `orm.transaction()` würde **außerhalb** der Transaktion ausgeführt werden – der Schreibvorgang würde dabei nicht zurückgerollt. Binden Sie das Repository im Callback immer mit `repo.withTransaction(trx)` neu; das neu gebundene Repository behält alle Plugins bei.
:::

### Ohne Plugins (Factory-Muster) {#without-plugins-factory-pattern}

Für einfachere Anwendungsfälle ohne Plugins:

<!-- doc-snippet: skip -->
```typescript
import { createRepositoriesFactory } from '@kysera/repository'

// Define repository creators
const createRepos = createRepositoriesFactory({
  users: (executor) => createUserRepository(executor),
  posts: (executor) => createPostRepository(executor),
  comments: (executor) => createCommentRepository(executor)
})

// Normal usage
const repos = createRepos(db)
const user = await repos.users.findById(1)

// Transaction usage - same API!
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)
  const user = await repos.users.create({ ... })
  await repos.posts.create({ user_id: user.id, ... })
})
```

## Benutzerdefinierte Primärschlüssel {#custom-primary-keys}

Unterstützung für verschiedene Primärschlüsseltypen:

```typescript
// UUID primary key
const postRepo = factory.create({
  tableName: 'posts',
  primaryKey: 'uuid',
  primaryKeyType: 'uuid'
  // ...
})

// Composite primary key
const orderItemRepo = factory.create({
  tableName: 'order_items',
  primaryKey: ['order_id', 'product_id']
  // ...
})

// Custom primary key name
const accountRepo = factory.create({
  tableName: 'accounts',
  primaryKey: 'account_number',
  primaryKeyType: 'string'
  // ...
})
```

## Zeilen-Mapping {#row-mapping}

Datenbankzeilen in Domänen-Entitäten umwandeln:

```typescript standalone
import type { Generated, Kysely } from 'kysely'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'

interface UserRow {
  id: Generated<number>
  email: string
  first_name: string
  last_name: string
  created_at: Generated<Date>
}

interface User {
  id: number
  email: string
  fullName: string
  createdAt: Date
}

interface Database { users: UserRow }

const CreateUserSchema = z.object({ email: z.email(), first_name: z.string(), last_name: z.string() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: (row): User => ({
      id: row.id,
      email: row.email,
      fullName: `${row.first_name} ${row.last_name}`,
      createdAt: row.created_at
    }),
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
}
```

## Transaktionsunterstützung {#transaction-support}

Repositories arbeiten nahtlos mit Transaktionen zusammen:

### Mit createORM (empfohlen) {#with-createorm-recommended}

<!-- doc-snippet: skip -->
```typescript
import type { Transaction } from 'kysely'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
const postRepo = orm.createRepository(createPostRepository)

// Use orm.transaction() - plugins preserved automatically
await orm.transaction(async (ctx) => {
  // Rebind each repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction)
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)
  const txPostRepo = postRepo.withTransaction(trx)

  const user = await txUserRepo.create({ ... })
  await txPostRepo.create({ user_id: user.id, ... })

  // DAL queries take ctx directly (same transaction, same plugins)
  const stats = await getDashboardStats(ctx, user.id)

  return { user, stats }
})
```

:::warning{title="Äußere Repositories nicht innerhalb der Transaktion aufrufen"}
`userRepo` und `postRepo` bleiben an den Basis-Executor gebunden. Ein direkter Aufruf von `userRepo.create()` innerhalb von `orm.transaction()` wird **außerhalb** der Transaktion ausgeführt, sodass diese Schreibvorgänge bei einem Fehlschlag der Transaktion nicht zurückgerollt werden. Binden Sie sie mit `repo.withTransaction(trx)` neu – das neu gebundene Repository behält das gesamte Plugin-Verhalten bei.
:::

### Ohne createORM (Repository Factory) {#without-createorm-repository-factory}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Using repository bundles (RECOMMENDED)
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)
  // All repos use the same transaction
  const user = await repos.users.create({ ... })
  await repos.posts.create({ user_id: user.id, ... })
})

// Method 2: Using withTransaction for single repository
await db.transaction().execute(async (trx) => {
  const txUserRepo = userRepo.withTransaction(trx)
  const user = await txUserRepo.create({ ... })
})

// Method 3: Using transaction method (starts transaction automatically)
await userRepo.transaction(async (trx) => {
  // Create transactional repository instances
  const txUserRepo = userRepo.withTransaction(trx)
  const txPostRepo = postRepo.withTransaction(trx)

  const user = await txUserRepo.create({ ... })
  await txPostRepo.create({ user_id: user.id, ... })

  // Return value becomes the result of transaction()
  return user
})
```

## Bewährte Praktiken {#best-practices}

### 1. Repositories schlank halten {#1-keep-repositories-thin}

Repositories sollten sich ausschließlich auf den Datenzugriff konzentrieren:

<!-- doc-snippet: skip -->
```typescript
// Good - data access only
const user = await userRepo.findById(userId)

// Bad - business logic in repository
const user = await userRepo.findByIdWithValidationAndNotifications(userId)
```

### 2. Klare Schema-Grenzen definieren {#2-define-clear-schema-boundaries}

Getrennte Schemas für unterschiedliche Operationen:

```typescript
import { zodAdapter } from '@kysera/repository'

const schemas = {
  entity: zodAdapter(z.object({
    id: z.number(),
    email: z.string().email(),
    name: z.string(),
    created_at: z.date()
  })),
  create: zodAdapter(z.object({
    email: z.string().email(),
    name: z.string().min(1)
  })),
  update: zodAdapter(z.object({
    email: z.string().email().optional(),
    name: z.string().min(1).optional()
  }))
}
```

### 3. Factory-Muster für DI verwenden {#3-use-factory-pattern-for-di}

```typescript
// Service with injectable repository
class UserService {
  constructor(private repos = createRepos(db)) {}

  async createUser(data: CreateUserInput) {
    return this.repos.users.create(data)
  }
}

// Easy to test with mock
const testService = new UserService(createRepos(testDb))
```
