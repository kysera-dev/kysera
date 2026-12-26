---
title: "部落格應用程式"
description: "使用 Kysera 的基礎 CRUD 範例"
slug: "/zh-tw/docs/examples/blog-app"
locale: "zh-tw"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# 部落格應用程式 {#blog-application}

一個展示部落格平台核心 Kysera 模式的基礎範例。

## 功能特色 {#features}

- 結合 Zod 驗證的 Repository 模式
- 具備還原功能的軟刪除（Soft delete）
- 分頁（位移分頁與游標分頁）
- 健康檢查整合
- 交易管理
- 錯誤處理

## 資料庫結構描述 {#database-schema}

blog-app 使用 TypeScript 型別來定義結構描述（而非 SQL CREATE TABLE 陳述式）：

```typescript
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
    published: boolean // Note: boolean, not status enum
    created_at: Generated<Date>
    updated_at: Date | null
    deleted_at: Date | null
  }
  comments: {
    id: Generated<number>
    post_id: number
    user_id: number
    content: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

## 資料庫連線 {#database-connection}

此範例使用 `@kysera/infra` 與 `@kysera/debug` 來建立適用於正式環境的資料庫設定：

```typescript example
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { gracefulShutdown, createMetricsPool } from '@kysera/infra'
import { withDebug } from '@kysera/debug'
import type { Database } from './schema.js'

// Create base pool
const basePool = new Pool({
  connectionString: process.env['DATABASE_URL'] || 'postgresql://localhost/blog_example',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})

// Wrap pool with metrics (for health checks)
export const pool = createMetricsPool(basePool)

// Create Kysely instance
const baseDb = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: basePool }),
  log: process.env['NODE_ENV'] === 'development' ? ['query', 'error'] : ['error']
})

// Add debug wrapper in development
export const db = withDebug(baseDb, {
  logQuery: process.env['NODE_ENV'] === 'development',
  logParams: false,
  slowQueryThreshold: 100,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms):`, sql)
  }
})
```

### 替代方案：搭配外掛 {#alternative-with-plugins}

若需自動軟刪除過濾與其他外掛功能：

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
export const executor = await createExecutor(db, [softDeletePlugin()])

// Use executor instead of db in repositories
const userRepo = createUserRepository(executor)

// Queries automatically filter deleted records
const users = await userRepo.findAll() // WHERE deleted_at IS NULL applied automatically
```

## Repository 實作 {#repository-implementation}

此範例展示使用顯式 Kysely 查詢的**手寫 Repository**。範例中示範了手動軟刪除過濾，但您也可以透過外掛實現自動過濾（請參閱下方的替代模式）：

### 使用者 Repository {#user-repository}

```typescript example
import type { Selectable } from 'kysely'
import { z } from 'zod'
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'

// Domain types
export type User = Selectable<UsersTable>

// Validation schemas
export const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  created_at: z.date(),
  deleted_at: z.date().nullable()
})

export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Mapper function
function mapUserRow(row: Selectable<UsersTable>): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    created_at: row.created_at,
    deleted_at: row.deleted_at
  }
}

// Repository function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('deleted_at', 'is', null) // Manual soft-delete filtering
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .where('deleted_at', 'is', null)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          deleted_at: null
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set(validated)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

### 替代模式：搭配外掛 {#alternative-pattern-with-plugins}

使用 `@kysera/executor` 實現自動軟刪除過濾：

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Executor } from '@kysera/core'
import { z } from 'zod'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository function (no manual deleted_at filtering needed)
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        // No manual deleted_at filter needed!
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        // No manual deleted_at filter needed!
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    // Soft delete and restore still implemented manually
    // (plugin only provides filtering, not extension methods)
    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

**主要優點：**

- 對所有 SELECT 查詢自動套用 `deleted_at IS NULL` 過濾條件
- 不必擔心在撰寫新查詢時遺漏過濾條件
- 在所有查詢中維持一致的行為
- 仍可透過 `getRawDb(executor)` 存取原始 db 以執行內部查詢

## CLI 使用方式 {#cli-usage}

blog-app 是一個 **CLI 示範程式**。此獨立變體使用搭配軟刪除外掛的 Repository。請將 CLI 專用的資料庫實例傳遞給 `main`，程式結束時會關閉該實例。

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { paginate } from '@kysera/core'
import { checkDatabaseHealth } from '@kysera/infra'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}

async function main(db: Kysely<Database>, pool?: Parameters<typeof checkDatabaseHealth>[1]) {
  try {
    const health = await checkDatabaseHealth(db, pool)
    console.log('Database health:', health)
    const orm = await createORM(db, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<Awaited<ReturnType<typeof base.create>>>

    const user = await users.create({ email: 'john@example.com', name: 'John Doe' })
    const found = await db.selectFrom('users').selectAll()
      .where('email', '=', user.email).where('deleted_at', 'is', null).executeTakeFirstOrThrow()
    console.log('Updated:', await users.update(found.id, { name: 'John Updated' }))

    const query = db.selectFrom('users').selectAll().where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc').orderBy('id', 'desc')
    console.log('Page:', await paginate(query, { page: 1, limit: 10 }))

    await users.softDelete(found.id)
    console.log('After soft delete:', await users.findById(found.id)) // null
    await users.restore(found.id)
    console.log('After restore:', await users.findById(found.id))
  } finally {
    await db.destroy()
  }
}
```

## 展示的關鍵模式 {#key-patterns-demonstrated}

1. **手寫 Repository** - 不經由包裝抽象層的直接 Kysely 查詢
2. **工廠模式** - 透過 `createUserRepository(executor)` 輕鬆實現相依性注入
3. **手動軟刪除** - 在查詢中顯式進行 `deleted_at` 過濾
4. **Zod 驗證** - 使用 `.parse()` 進行型別安全的輸入/輸出驗證
5. **對應函式（Mapper functions）** - 將資料庫資料列至領域型別（domain types）的資料對應分離出來
6. **環境感知驗證** - 僅在開發環境執行資料庫結果驗證
7. **分頁** - 使用 `@kysera/core` 提供的內建 `paginate()` 位移分頁功能
8. **健康檢查** - 透過 `@kysera/infra` 的 `checkDatabaseHealth()` 進行正式環境就緒的監控
9. **除錯儀表化（Debug instrumentation）** - 透過 `@kysera/debug` 進行查詢記錄與效能追蹤
10. **優雅關機** - 透過 `@kysera/infra` 正確清理連線資源

## 執行範例 {#running-the-example}

完整可執行的應用程式位於儲存庫的
[examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app)。

```bash
# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb blog_example
export DATABASE_URL="postgresql://localhost/blog_example"

# Create tables
pnpm migrate

# Build the example
pnpm build

# Run the CLI demonstration
pnpm start
```

此範例將會依序執行以下操作：

1. 檢查資料庫健康狀態
2. 建立使用者
3. 依電子郵件尋找使用者
4. 更新使用者
5. 以分頁方式列出使用者
6. 軟刪除並還原使用者

## 專案結構 {#project-structure}

```text
blog-app/
├── src/
│   ├── db/
│   │   ├── connection.ts    # Database connection with metrics
│   │   ├── schema.ts        # TypeScript schema definitions
│   │   ├── migrations.ts    # Migration functions
│   │   └── migrate.ts       # Migration runner
│   ├── repositories/
│   │   └── user.repository.ts  # User repository implementation
│   └── index.ts             # Main CLI runner
├── package.json
└── tsconfig.json
```

## 與傳統 ORM 有何不同？ {#whats-different-from-traditional-orms}

Kysera 並非傳統的 ORM。不同於具備實體對應（entity mapping）、工作單元（Unit of Work）與識別對應（Identity Map）的 ORM，Kysera 提供：

- **無黑箱魔法** - 顯式的 Kysely 查詢，而非自動產生的方法
- **型別安全** - 無需裝飾器即可享有完整的 TypeScript 型別推斷
- **手動掌控** - 由您編寫查詢，Kysera 則提供實用工具
- **輕量級** - 沒有執行期負擔，僅提供型別安全的輔助函式
- **彈性高** - 依據需求自由決定使用多寡
