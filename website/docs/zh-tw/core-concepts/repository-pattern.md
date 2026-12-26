---
title: "Repository 模式"
description: "認識 Kysera 中的 Repository 模式"
slug: "/zh-tw/docs/core-concepts/repository-pattern"
locale: "zh-tw"
canonicalId: "core-concepts/repository-pattern"
canonicalSha256: "43e0bd80eb874d4f"
---

# Repository 模式 {#repository-pattern}


Kysera 的 Repository 模式為資料庫操作提供了簡潔的抽象層，並內建型別安全與驗證機制。Repository 建構於 **@kysera/executor** 基礎層之上，藉此實現統一的外掛支援。

## 建立 Repository {#creating-repositories}

### 搭配外掛使用 createORM（建議） {#using-createorm-with-plugins-recommended}

建議的做法——`createORM` 內部使用 `createExecutor()` 以支援外掛：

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

### 替代方案：使用 Repository 工廠函式（無外掛） {#alternative-using-repository-factory-no-plugins}

適用於不需要外掛的較簡單使用情境：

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

### Repository 設定 {#repository-configuration}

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
`schemas` 屬性使用 `ValidationSchema` 介面。請使用 `zodAdapter()`、`valibotAdapter()`、`typeboxAdapter()` 包裝您的 schema，或使用 `nativeAdapter()` 以略過驗證。
:::

## Repository 方法 {#repository-methods}

每個 Repository 都提供以下標準方法：

### 單筆資料操作 {#single-record-operations}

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

### 批次操作 {#batch-operations}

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

### 查詢操作 {#query-operations}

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

### 分頁查詢 {#pagination}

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

## Repository 組合包 {#repository-bundles}

### 搭配 createORM 與外掛 {#with-createorm-and-plugins}

建立共享相同外掛的多個 Repository：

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

:::warning{title="Repository 不會自動加入交易"}
透過 `orm.createRepository()` 建立的 Repository 會保持綁定於基礎執行器（executor）。在 `orm.transaction()` 內直接呼叫 `userRepo.create()` 會在交易**之外**執行——該寫入不會隨交易一起復原（rollback）。請務必在回呼函式內使用 `repo.withTransaction(trx)` 重新綁定；重新綁定後的 Repository 會保留所有外掛。
:::

### 不使用外掛（工廠模式） {#without-plugins-factory-pattern}

適用於不需要外掛的較簡單使用情境：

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

## 自訂主鍵 {#custom-primary-keys}

支援不同的主鍵型別：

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

## 資料列映射 {#row-mapping}

將資料庫資料列（row）轉換為領域實體（domain entity）：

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

## 交易支援 {#transaction-support}

Repository 可與交易（transaction）無縫搭配運作：

### 使用 createORM（建議） {#with-createorm-recommended}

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

:::warning{title="請勿在交易內呼叫外部 Repository"}
`userRepo` 與 `postRepo` 仍然綁定於基礎執行器。在 `orm.transaction()` 內直接呼叫 `userRepo.create()` 會在交易**之外**執行，因此若交易失敗，這些寫入不會被復原。請使用 `repo.withTransaction(trx)` 重新綁定——重新綁定後的 Repository 會保留所有外掛行為。
:::

### 不使用 createORM（Repository 工廠函式） {#without-createorm-repository-factory}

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

## 最佳實踐 {#best-practices}

### 1. 保持 Repository 精簡 {#1-keep-repositories-thin}

Repository 應只專注於資料存取：

<!-- doc-snippet: skip -->
```typescript
// Good - data access only
const user = await userRepo.findById(userId)

// Bad - business logic in repository
const user = await userRepo.findByIdWithValidationAndNotifications(userId)
```

### 2. 定義清楚的 Schema 邊界 {#2-define-clear-schema-boundaries}

為不同操作區分各自的 schema：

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

### 3. 使用工廠模式進行相依性注入（DI） {#3-use-factory-pattern-for-di}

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
