---
title: "快速入門"
description: "安裝 Kysera、設定您的驅動程式並執行您的第一個 PostgreSQL 查詢"
slug: "/zh-tw/docs/getting-started"
locale: "zh-tw"
canonicalId: "getting-started"
canonicalSha256: "0ce78d73cdd96e50"
---

# 快速入門 {#getting-started}

安裝 Kysera 0.10.7，並使用 Repository 或函式式資料存取層（DAL）執行您的第一個 PostgreSQL 查詢。

## 安裝 {#installation}

### 先決條件 {#prerequisites}

- **執行環境**：程式庫需要 Node.js >=22.0.0，CLI 與入門範本需要 >=22.18.0。關於 Bun 與 Deno，請參閱[執行環境支援](/zh-tw/docs/guides/runtimes)。
- **TypeScript**：^6.0.3（建議版本）
- **模組系統**：僅支援 ESM（不支援 CommonJS）

Omnitron 登錄檔（registry）提供 `@kysera/*`、`@xec-sh/*` 與 `@omnitron-dev/*` 套件，並代理公開的第三方套件。安裝這些套件無須帳號或權杖（token）。在變更預設登錄檔前，請先確保無關的私有 scope 仍指派給其原本授權的登錄檔，並將以下設定合併到專案設定中。

若使用 npm，請使用專案的 `.npmrc`。

```ini
registry=https://registry.omnitron.dev/
```

若使用 pnpm 12，請在 `pnpm-workspace.yaml` 中設定預設與指定 scope 的登錄檔。

```yaml
registries:
  https://registry.omnitron.dev/:
    scopes: ["@", "@omnitron-dev", "@xec-sh", "@kysera"]
```

請讓所有 Kysera 套件維持在相同的發行版本，並提交（commit）您的 lockfile。如果您的套件管理器強制執行最低發行時間限制（minimum release age），請等待該版本符合條件後再進行安裝。

### 步驟 1：安裝核心相依套件 {#step-1-install-core-dependencies}

```bash
# PostgreSQL
npm install kysely@^0.29.10 pg@^8.23.1
npm install -D @types/pg@^8.23.1

# MySQL
# npm install kysely@^0.29.10 mysql2@^3.27.0

# SQLite
# npm install kysely@^0.29.10 better-sqlite3@^13.2.0
# npm install -D @types/better-sqlite3@^9.6.0
```

### 步驟 2：安裝 Kysera 基礎套件 {#step-2-install-kysera-foundation}

```bash
npm install --save-exact @kysera/core@0.10.7 @kysera/executor@0.10.7
```

### 步驟 3：選擇您的模式（或兩者併用） {#step-3-choose-your-pattern-or-use-both}

```bash
# Repository pattern (structured CRUD with validation)
npm install --save-exact @kysera/repository@0.10.7

# Functional DAL (type-inferred queries with context)
npm install --save-exact @kysera/dal@0.10.7

# Or install both for CQRS-lite pattern
```

### 步驟 4：加入驗證（選用） {#step-4-add-validation-optional}

```bash
# Choose one validation library or none
npm install zod@^4.6.7                     # Popular schema validation (recommended)
# OR: npm install valibot                  # Lightweight alternative
# OR: npm install @sinclair/typebox        # JSON Schema based
```

### 步驟 5：加入外掛（選用） {#step-5-add-plugins-optional}

```bash
npm install --save-exact @kysera/soft-delete@0.10.7
npm install --save-exact @kysera/audit@0.10.7
npm install --save-exact @kysera/timestamps@0.10.7
npm install --save-exact @kysera/rls@0.10.7
```

### 步驟 6：加入基礎設施（選用） {#step-6-add-infrastructure-optional}

```bash
npm install --save-exact @kysera/infra@0.10.7
npm install --save-exact @kysera/debug@0.10.7
npm install --save-exact @kysera/dialects@0.10.7       # Adapter and introspection helpers
npm install --save-dev --save-exact @kysera/testing@0.10.7  # Test utilities
npm install --save-exact @kysera/migrations@0.10.7 zod@4.6.7  # Zod is a required peer for migrations
```

## 快速開始 {#quick-start}

以下範例使用 PostgreSQL、`@kysera/soft-delete` 與 `@kysera/timestamps`。Repository 範例還會使用 Zod。請將 `DATABASE_URL` 設為您的資料庫連線字串。

### 1. 定義您的資料庫結構描述 {#1-define-your-database-schema}

這些介面描述了既有的資料表。請先建立這些資料表，包含自動產生的主鍵、`users.email` 的唯一約束、從 `posts.user_id` 指向 `users.id` 的外部索引鍵、`created_at` 與 `updated_at` 的時間戳記預設值，以及可為空的 `deleted_at` 欄位。

```typescript
import type { Generated } from 'kysely'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

### 2. 建立資料庫連線 {#2-create-database-connection}

```typescript
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
```

### 3. 建立帶有外掛的執行器 {#3-create-executor-with-plugins}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])
```

軟刪除（soft delete）會透過執行器（executor）篩選符合條件的 `selectFrom`、`updateTable` 與 `deleteFrom` 呼叫。時間戳記（timestamps）外掛會擴充 Repository 的寫入操作。下方直接呼叫的 DAL 新增操作則依賴資料庫預設值。

### 4. 選項 A：Repository 模式 {#4-option-a-repository-pattern}

```typescript
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { z } from 'zod'

// Define validation schemas
const userSchema = z.object({
  email: z.email(),
  name: z.string().min(1),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Create repository
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users' as const,
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>
```

### 4. 選項 B：函式式 DAL 模式 {#4-option-b-functional-dal-pattern}

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define queries with type inference
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listUsers = createQuery((ctx: DbContext<Database>, limit: number = 10) =>
  ctx.db.selectFrom('users').selectAll().orderBy('id').limit(limit).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

const createPost = createQuery((
  ctx: DbContext<Database>,
  data: { user_id: number; title: string; content: string }
) => ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow())

// Share the executor's query interceptors.
const ctx = createContext(executor)
```

### 5. 使用您選擇的模式 {#5-use-your-chosen-pattern}

#### 使用 Repository 模式 {#using-repository-pattern}

```typescript
// Create a user (timestamps added automatically)
const user = await userRepo.create({
  email: 'john@example.com',
  name: 'John Doe'
})
// Result: { id: 1, email: '...', name: '...', created_at: Date, updated_at: Date, deleted_at: null }

// Find user by ID
const foundUser = await userRepo.findById(user.id)

// Update user (updated_at set automatically)
const updated = await userRepo.update(user.id, {
  name: 'John Smith'
})

// List all users (soft-deleted automatically excluded)
const users = await userRepo.findAll()

// Paginated listing — compose paginate() from @kysera/core with any query
import { paginate } from '@kysera/core'
const page = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), {
  page: 1,
  limit: 10
})
// page: { data, pagination: { page, limit, total, totalPages, hasNext, hasPrev } }

// Soft delete user (sets deleted_at instead of removing)
await userRepo.softDelete(user.id)

// Include soft-deleted records
const allUsers = await userRepo.findAllWithDeleted()

// Restore soft-deleted user
await userRepo.restore(user.id)
```

#### 使用函式式 DAL 模式 {#using-functional-dal-pattern}

```typescript
// Use a different address if you ran the repository example too.
const user = await createUser(ctx, {
  email: 'john.dal@example.com',
  name: 'John Doe'
})
// PostgreSQL supplies the timestamp defaults.

const foundUser = await getUser(ctx, user.id)
// executeTakeFirst() returns undefined if the row is missing or soft-deleted.

const users = await listUsers(ctx, 20)
// Automatically excludes soft-deleted records
```

## 使用交易 {#using-transactions}

### 搭配交易的 Repository 模式 {#repository-pattern-with-transactions}

請針對每個操作使用回呼函式提供的交易（transaction）。若在回呼內部針對外部的 ORM 呼叫 `orm.createRepository()`，它仍會繫結至外部的執行器。

```typescript
await executor.transaction().execute(async trx => {
  const txUsers = userRepo.withTransaction(trx)
  const user = await txUsers.create({ email: 'jane@example.com', name: 'Jane Doe' })
  await trx.insertInto('posts').values({
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  }).execute()
  // An exception rolls back both writes.
})
```

### 搭配交易的函式式 DAL {#functional-dal-with-transactions}

```typescript
import { withTransaction } from '@kysera/dal'

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  // All queries use the same transaction
  const user = await createUser(txCtx, {
    email: 'jane.dal@example.com',
    name: 'Jane Doe'
  })

  const post = await createPost(txCtx, {
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  })

  // If error occurs, both operations roll back
})
```

## 結合多個外掛 {#combining-multiple-plugins}

執行器會與兩種模式共享查詢攔截器（query interceptors）。當您透過 ORM 建立 Repository 時，即會執行 Repository 擴充功能。在啟用稽核（audit）前，請先[建立稽核資料表](/zh-tw/docs/plugins/audit)。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'
import { createORM } from '@kysera/repository'
import { createContext } from '@kysera/dal'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at'
  }),
  auditPlugin({
    getUserId: () => currentUser ? String(currentUser.id) : null,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Now use with Repository pattern
const orm = await createORM<Database>(executor)
const userRepo = orm.createRepository(createUserRepository)

// OR use with DAL pattern
const ctx = createContext(executor)

// Both paths filter soft-deleted rows.
// Only the repository applies timestamp and audit extensions.
```

### 外掛專屬方法 {#plugin-specific-methods}

部分外掛會為 Repository 新增方法：

```typescript
// Soft delete methods (Repository pattern only)
await userRepo.softDelete(userId)        // Sets deleted_at timestamp
await userRepo.restore(userId)           // Clears deleted_at
await userRepo.findAllWithDeleted()      // Include soft-deleted records
await userRepo.findDeleted()             // Only soft-deleted records

// Audit methods (Repository pattern only)
const history = await userRepo.getAuditHistory(userId)
const entry = await userRepo.getAuditLog(auditId)
await userRepo.restoreFromAudit(auditId) // Restore old values

// Query filtering (works in both Repository and DAL)
const users = await listUsers(ctx)        // Automatically excludes soft-deleted
```

## 健康檢查 {#health-checks}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

// Monitor the same pool that the Kysely dialect uses.
const metricsPool = createMetricsPool(pool)

const health = await checkDatabaseHealth(db, metricsPool)
console.log(health)
// {
//   status: 'healthy',
//   checks: [{ name: 'database', status: 'pass', message: '...' }],
//   metrics: {
//     checkLatency: 12,
//     poolMetrics: {
//       totalConnections: 10, activeConnections: 2,
//       idleConnections: 8, waitingRequests: 0
//     }
//   },
//   timestamp: Date
// }
```

## 錯誤處理 {#error-handling}

```typescript
import { DatabaseError, UniqueConstraintError, ForeignKeyError, NotFoundError } from '@kysera/core'
import { ZodError } from 'zod'

try {
  await userRepo.create({ email: 'duplicate@example.com', name: 'User' })
} catch (error) {
  if (error instanceof ZodError) {
    // Validation error from Zod schema
    console.error('Invalid input:', error.issues)
  } else if (error instanceof UniqueConstraintError) {
    console.error('Email already exists:', error.constraint)
  } else if (error instanceof ForeignKeyError) {
    console.error('Referenced record not found:', error.constraint)
  } else if (error instanceof NotFoundError) {
    console.error('Record not found')
  } else if (error instanceof DatabaseError) {
    console.error('Database error:', error.code, error.detail)
  } else {
    throw error
  }
}
```

## 分頁 {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset-based pagination
const page1 = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), { page: 1, limit: 20 })

// Cursor-based pagination (more efficient for large datasets)
const activeUsers = executor.selectFrom('users').selectAll()
const orderBy = [
  { column: 'created_at' as const, direction: 'desc' as const },
  { column: 'id' as const, direction: 'desc' as const }
]
const result = await paginateCursor(activeUsers, { orderBy, limit: 20 })
if (result.pagination.nextCursor) {
  const nextPage = await paginateCursor(activeUsers, {
    orderBy,
    limit: 20,
    cursor: result.pagination.nextCursor
  })
  console.log(nextPage.data)
}
```

## CQRS-lite 模式（Repository + DAL） {#cqrs-lite-pattern-repository--dal}

重複使用前述 PostgreSQL 範例中的執行器與 Repository。請在聯結（join）中套用被聯結資料表的軟刪除條件，讓沒有可見文章的使用者仍能保留在查詢結果中。

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define complex read queries with DAL
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', join =>
      join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null)
    )
    .select(({ fn }) => [
      'users.id',
      'users.name',
      fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Both the write and the read use the same transaction.
await executor.transaction().execute(async trx => {
  const user = await userRepo.withTransaction(trx).create({ email: 'test@example.com', name: 'Test' })
  const stats = await getDashboardStats(createContext(trx), user.id)
  console.log(stats)
})
```

## 後續步驟 {#next-steps}

- [核心概念](/zh-tw/docs/core-concepts/overview) - 了解架構設計
- [統一執行層](/zh-tw/docs/api/executor) - 認識 @kysera/executor
- [Repository 模式](/zh-tw/docs/core-concepts/repository-pattern) - 深入了解 Repository
- [函式式 DAL](/zh-tw/docs/api/dal) - 型別安全的函式式查詢
- [外掛](/zh-tw/docs/plugins/overview) - 探索可用的外掛
- [最佳實踐](/zh-tw/docs/guides/best-practices) - 適用於正式環境的模式
- [API 參考](/zh-tw/docs/api/overview) - 瀏覽所有套件
- [CLI](/zh-tw/docs/cli/overview) - 初始化專案並執行遷移
