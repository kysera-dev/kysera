---
title: "簡介"
description: "適用於 Kysely 的型別安全儲存庫、函式化查詢與外掛程式"
slug: "/zh-tw/docs/introduction"
locale: "zh-tw"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

使用儲存庫進行經驗證的寫入，並使用函式化查詢進行讀取，同時共用單一 Kysely 執行器。

## 什麼是 Kysera？ {#what-is-kysera}

Kysera 建構於 [Kysely](https://kysely.dev) 之上。您可以定義資料表型別，並自由選擇要使用的儲存庫、查詢與外掛程式。Kysera 將實體追蹤、延遲載入與交易邊界交由應用程式自行控制。

- **統一執行層**（`@kysera/executor`）- 支援所有查詢模式進行外掛程式攔截的基礎
- **儲存庫模式（Repository Pattern）**，採用無關特定驗證函式庫的設計（Zod、Valibot、TypeBox 或原生）
- **函式化資料存取層（Functional DAL）**，支援型別推斷查詢與基於上下文的交易
- **外掛程式系統**，提供共用的查詢攔截器及針對軟刪除、稽核、時間戳記與 RLS 的儲存庫專屬擴充功能
- **基礎設施公用程式**（健康檢查、重試、斷路器）作為選用套件提供
- 核心套件**零外部相依性**
- **完整 TypeScript** 支援（含嚴格模式）
- **跨執行環境相容性** - Node.js >=22.0.0、Bun >=1.0.0、Deno（實驗性）

## 設計理念 {#philosophy}

> 「從精簡開始，按需擴充，保持透明。」

### 核心原則 {#core-principles}

1. **精簡核心，一切皆為選用**
   - 核心僅包含必要公用程式（~8KB）：錯誤處理、分頁、型別、日誌記錄器
   - 基礎設施（健康檢查、重試、關閉處理）為獨立的選用套件
   - 儲存庫模式為選用項目
   - 所有功能皆為選用外掛程式
   - 支援 Tree-shaking 的 ESM 架構

2. **明確勝於隱含**
   - 每項操作皆可追蹤
   - 無隱藏的上下文傳遞
   - 交易邊界清晰明確
   - 無未預期的自動行為

3. **無關特定驗證函式庫的設計**
   - 可使用任何驗證函式庫：Zod、Valibot、TypeBox 或不使用
   - 透過 ValidationSchema 配接器介面實現函式庫獨立性
   - 向下相容於既有的 Zod 結構定義

4. **雙重 API 設計**
   - **儲存庫模式（Repository Pattern）**：具備驗證機制的 CRUD 操作，適用於結構化存取
   - **函式化資料存取層（Functional DAL）**：具備型別推斷的查詢與上下文傳遞，適用於複雜操作

5. **正式環境優先設計**
   - 透過 @kysera/infra 提供健康檢查（選用）
   - 支援優雅關閉（Graceful shutdown）
   - 斷路器與重試邏輯
   - 完整的錯誤處理機制

## 套件概覽 {#package-overview}

### 核心套件 {#core-packages}

| 套件                                       | 說明                               | 大小  |
| ------------------------------------------ | ---------------------------------- | ----- |
| [@kysera/core](/zh-tw/docs/api/core)             | 錯誤處理、分頁、型別、日誌記錄器   | ~8KB  |
| [@kysera/executor](/zh-tw/docs/api/executor)     | 統一執行層（外掛程式基礎）         | ~9KB  |
| [@kysera/repository](/zh-tw/docs/api/repository) | 具備驗證配接器的儲存庫模式         | ~22KB |
| [@kysera/dal](/zh-tw/docs/api/dal)               | 函式化資料存取層                   | ~4KB  |

### 基礎設施套件（選用） {#infrastructure-packages-opt-in}

| 套件                                       | 說明                               | 大小  |
| ------------------------------------------ | ---------------------------------- | ----- |
| [@kysera/dialects](/zh-tw/docs/api/dialects)     | 資料庫配接器與結構描述內省         | ~22KB |
| [@kysera/infra](/zh-tw/docs/api/infra)           | 健康檢查、重試、斷路器、關閉處理   | ~12KB |
| [@kysera/debug](/zh-tw/docs/api/debug)           | 查詢日誌、效能剖析、SQL 格式化     | ~5KB  |
| [@kysera/testing](/zh-tw/docs/api/testing)       | 測試公用程式（交易回滾、工廠函式） | ~6KB  |
| [@kysera/migrations](/zh-tw/docs/api/migrations) | 支援乾跑（dry-run）的遷移系統      | ~14KB |

### 外掛程式 {#plugins}

| 套件                                                   | 說明                       | 大小  |
| ------------------------------------------------------ | -------------------------- | ----- |
| [@kysera/soft-delete](/zh-tw/docs/plugins/soft-delete) | 軟刪除外掛程式             | ~4KB  |
| [@kysera/audit](/zh-tw/docs/plugins/audit)             | 稽核日誌外掛程式           | ~11KB |
| [@kysera/timestamps](/zh-tw/docs/plugins/timestamps)   | 自動時間戳記外掛程式       | ~4KB  |
| [@kysera/rls](/zh-tw/docs/plugins/rls)                 | 資料列層級安全性外掛程式   | ~53KB |

## 架構 {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## 快速範例 {#quick-example}

### 搭配外掛程式的儲存庫模式 {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### 搭配外掛程式的函式化資料存取層 {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## 系統需求 {#requirements}

- **執行環境**：Node.js >=22.0.0、Bun >=1.0.0 或 Deno（實驗性）
- **TypeScript**：^6.0.3（建議版本，以獲得最佳型別推斷）
- **Kysely**：>=0.29.0（同級相依性 peer dependency）
- **儲存庫驗證**為選用項目。可使用 Zod ^4.3.6、Valibot、TypeBox 或自訂配接器。`@kysera/migrations` 需要 Zod ^4.3.6。
- **模組系統**：僅限 ESM（不支援 CommonJS）

## 資料庫支援 {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## 下一步 {#next-steps}

- [快速入門](/zh-tw/docs/getting-started) - 5 分鐘快速設定指南
- [核心概念](/zh-tw/docs/core-concepts/overview) - 了解整體架構
- [API 參考](/zh-tw/docs/api/overview) - 瀏覽所有套件
- [CLI](/zh-tw/docs/cli/overview) - 初始化專案並執行遷移
