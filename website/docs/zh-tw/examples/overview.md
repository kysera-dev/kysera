---
title: "範例概覽"
description: "可用於生產環境的範例應用程式"
slug: "/zh-tw/docs/examples/overview"
locale: "zh-tw"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# 範例 {#examples}

展示 Kysera 設計模式且可用於生產環境的範例應用程式。

:::info{title="文件與原始碼對照"}
本文件展示使用完整 Kysera API（包含外掛程式）的**建議生產環境模式**。位於 `/examples/` 中的實際範例應用程式為**簡化的示範專案**，可能不會使用此處介紹的所有功能。請將這些文件作為建構生產環境應用程式的指南。
:::

## 可用範例 {#available-examples}

### [部落格應用程式](/zh-tw/docs/examples/blog-app) {#blog-application}

展示 Kysera 核心功能的基礎範例。

**功能特色：**

- 搭配 Zod 驗證的 Repository 模式
- 軟刪除與還原
- 分頁（偏移量分頁與游標分頁）
- 健康檢查整合
- 交易管理

**最適合：** 學習基礎概念與簡單的 CRUD 應用程式。

### [電子商務應用程式](/zh-tw/docs/examples/e-commerce) {#e-commerce-application}

適用於生產環境電子商務系統的進階模式。

**功能特色：**

- 複雜的 ACID 交易
- 具備鎖定機制的庫存管理
- 購物車操作
- 訂單生命週期（狀態機）
- 庫存驗證

**最適合：** 了解交易處理與複雜的商業邏輯。

### [多租戶 SaaS](/zh-tw/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

企業級多租戶架構模式。

**功能特色：**

- 租戶隔離（辨識欄位）
- 自動租戶篩選
- 請求範圍上下文
- 跨租戶保護
- 個別租戶稽核日誌

**最適合：** SaaS 應用程式與企業系統。

## 學習路徑 {#learning-path}

1. **從部落格應用程式開始** - 學習 Repository 模式、驗證與基本 CRUD
2. **進階至電子商務應用程式** - 了解交易、狀態機與鎖定機制
3. **探索多租戶架構** - 掌握租戶隔離、RLS 與上下文管理

## 常見模式 {#common-patterns}

### Repository 工廠 {#repository-factory}

所有範例皆使用手寫的 Repository 工廠模式：

```typescript example
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'
import { z } from 'zod'

// Validation schemas
export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Repository factory function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number) {
      // ... implementation
    },
    async create(input: unknown) {
      const validated = CreateUserSchema.parse(input)
      // ... implementation
    }
    // ... other methods
  }
}
```

### 交易用法 {#transaction-usage}

```typescript
await db.transaction().execute(async trx => {
  // Create repositories with transaction executor
  const userRepo = createUserRepository(trx)
  const postRepo = createPostRepository(trx)

  const user = await userRepo.create({
    email: 'user@example.com',
    name: 'John Doe'
  })

  await postRepo.create({
    user_id: user.id,
    title: 'My First Post',
    content: 'Hello World'
  })

  // Both succeed or both fail
})
```

### 驗證策略 {#validation-strategy}

```typescript standalone
import { z } from 'zod'
import type { Generated, Selectable } from 'kysely'

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
type Input = z.infer<typeof CreateUserSchema>
type UsersTable = Input & { id: Generated<number>; created_at: Generated<Date> }
type User = Input & { id: number; createdAt: Date }

// Row mapper for domain types
const mapUserRow = (row: Selectable<UsersTable>): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  createdAt: row.created_at
})
```

## 執行範例 {#running-examples}

```bash
# Clone repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera

# Install dependencies
pnpm install

# Navigate to example
cd examples/blog-app

# Set up database
createdb blog_example
cp .env.example .env

# Run migrations
pnpm migrate

# Start example
pnpm dev
```
