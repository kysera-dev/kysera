---
title: "简介"
description: "为 Kysely 提供类型安全的仓储（Repository）、函数式查询与插件"
slug: "/zh/docs/introduction"
locale: "zh"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

使用仓储（Repository）执行带校验的写入，使用函数式查询执行读取，并共享同一个 Kysely 执行器。

## 什么是 Kysera？ {#what-is-kysera}

Kysera 构建于 [Kysely](https://kysely.dev) 之上。你只需定义表类型，并选择要使用的仓储、查询与插件。Kysera 将实体追踪、延迟加载与事务边界交由应用自身掌控。

- **统一执行层**（`@kysera/executor`）- 跨所有查询模式实现插件拦截的基础设施
- **仓储模式（Repository Pattern）** - 具备校验无关（validation-agnostic）设计（支持 Zod、Valibot、TypeBox 或原生方案）
- **函数式 DAL** - 提供类型推断查询与基于上下文的事务
- **插件系统** - 提供共享查询拦截器，以及面向软删除、审计、时间戳和 RLS 的仓储专属扩展
- **基础设施工具**（健康检查、重试、熔断器）- 作为可选独立包提供
- **核心包零外部依赖**
- **完整的 TypeScript 支持** - 支持严格模式（strict mode）
- **跨运行时兼容性** - Node.js >=22.0.0、Bun >=1.0.0、Deno（实验性）

## 设计哲学 {#philosophy}

> "Start minimal, grow as needed, stay transparent."（从简起步，按需扩展，保持透明。）

### 核心原则 {#core-principles}

1. **极简核心，全量可选**
   - 核心仅包含必要工具（约 8KB）：错误处理、分页、类型定义、日志记录器
   - 基础设施（健康检查、重试、优雅停机）拆分为独立的可选包
   - 仓储模式为可选项
   - 所有功能均为按需启用的插件
   - 支持 Tree-shaking 的 ESM 架构

2. **显式优于隐式**
   - 每个操作均可追踪
   - 无隐藏的上下文传播
   - 事务边界清晰明确
   - 无隐式自动行为

3. **校验无关设计**
   - 可搭配任意校验库：Zod、Valibot、TypeBox 或不使用校验库
   - 提供 `ValidationSchema` 适配器接口，实现与具体校验库的解耦
   - 向后兼容现有的 Zod schema

4. **双 API 方案**
   - **仓储模式（Repository Pattern）**：面向结构化数据访问的带校验 CRUD 操作
   - **函数式 DAL**：面向复杂操作的类型推断查询与显式上下文传递

5. **生产优先设计**
   - 通过 `@kysera/infra`（可选）提供健康检查
   - 支持优雅停机
   - 内置熔断器与重试逻辑
   - 完善的错误处理

## 包概览 {#package-overview}

### 核心包 {#core-packages}

| 包名                                          | 说明                                   | 体积  |
| --------------------------------------------- | -------------------------------------- | ----- |
| [@kysera/core](/zh/docs/api/core)             | 错误处理、分页、类型定义、日志记录器   | ~8KB  |
| [@kysera/executor](/zh/docs/api/executor)     | 统一执行层（插件基础）                 | ~9KB  |
| [@kysera/repository](/zh/docs/api/repository) | 带校验适配器的仓储模式                 | ~22KB |
| [@kysera/dal](/zh/docs/api/dal)               | 函数式数据访问层（DAL）                | ~4KB  |

### 基础设施包（可选） {#infrastructure-packages-opt-in}

| 包名                                          | 说明                                   | 体积  |
| --------------------------------------------- | -------------------------------------- | ----- |
| [@kysera/dialects](/zh/docs/api/dialects)     | 数据库适配器与 schema 内省             | ~22KB |
| [@kysera/infra](/zh/docs/api/infra)           | 健康检查、重试、熔断器、优雅停机       | ~12KB |
| [@kysera/debug](/zh/docs/api/debug)           | 查询日志、性能分析、SQL 格式化         | ~5KB  |
| [@kysera/testing](/zh/docs/api/testing)       | 测试工具（事务回滚、工厂函数）         | ~6KB  |
| [@kysera/migrations](/zh/docs/api/migrations) | 支持演练模式（dry-run）的迁移系统      | ~14KB |

### 插件 {#plugins}

| 包名                                                | 说明             | 体积  |
| --------------------------------------------------- | ---------------- | ----- |
| [@kysera/soft-delete](/zh/docs/plugins/soft-delete) | 软删除插件       | ~4KB  |
| [@kysera/audit](/zh/docs/plugins/audit)             | 审计日志插件     | ~11KB |
| [@kysera/timestamps](/zh/docs/plugins/timestamps)   | 自动时间戳插件   | ~4KB  |
| [@kysera/rls](/zh/docs/plugins/rls)                 | 行级安全（RLS）插件 | ~53KB |

## 架构 {#architecture}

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

## 快速示例 {#quick-example}

### 搭配插件的仓储模式 {#repository-pattern-with-plugins}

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

### 搭配插件的函数式 DAL {#functional-dal-with-plugins}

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

## 环境要求 {#requirements}

- **运行时**：Node.js >=22.0.0、Bun >=1.0.0 或 Deno（实验性）
- **TypeScript**：^6.0.3（推荐以获得最佳类型推断体验）
- **Kysely**：>=0.29.0（peer dependency）
- **仓储校验**为可选项。可使用 Zod ^4.3.6、Valibot、TypeBox 或自定义适配器。`@kysera/migrations` 需要 Zod ^4.3.6。
- **模块系统**：仅支持 ESM（不支持 CommonJS）

## 支持的数据库 {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## 下一步 {#next-steps}

- [快速开始](/zh/docs/getting-started) - 5 分钟快速上手指南
- [核心概念](/zh/docs/core-concepts/overview) - 了解整体架构
- [API 参考](/zh/docs/api/overview) - 浏览所有包
- [CLI](/zh/docs/cli/overview) - 初始化项目并运行迁移
