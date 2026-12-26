---
title: "示例概览"
description: "可用于生产环境的示例应用"
slug: "/zh/docs/examples/overview"
locale: "zh"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# 示例 {#examples}

展示 Kysera 常见模式的生产级示例应用。

:::info{title="文档与源代码的差异"}
本文档展示的是使用完整 Kysera API（包含插件）的**推荐生产级模式**。`/examples/` 目录下的实际示例应用是**简化版演示**，可能不会用到此处展示的全部特性。请将本文档作为构建生产应用的指南。
:::

## 可用示例 {#available-examples}

### [博客应用](/zh/docs/examples/blog-app) {#blog-application}

展示 Kysera 核心特性的基础示例。

**特性：**

- 结合 Zod 验证的 Repository 模式
- 支持恢复的软删除
- 分页（基于偏移量和基于游标）
- 健康检查集成
- 事务管理

**最适合：** 学习基础知识、简单的 CRUD 应用。

### [电商应用](/zh/docs/examples/e-commerce) {#e-commerce-application}

适用于生产环境电商系统的高级模式。

**特性：**

- 复杂的 ACID 事务
- 带锁机制的库存管理
- 购物车操作
- 订单生命周期（状态机）
- 库存校验

**最适合：** 理解事务与复杂业务逻辑。

### [多租户 SaaS](/zh/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

企业级多租户架构模式。

**特性：**

- 租户隔离（判别列）
- 自动租户过滤
- 请求作用域上下文
- 跨租户访问防护
- 按租户隔离的审计日志

**最适合：** SaaS 应用、企业级系统。

## 学习路径 {#learning-path}

1. **从博客应用开始** - 学习 Repository 模式、数据验证和基础 CRUD
2. **进阶到电商应用** - 理解事务、状态机和锁机制
3. **探索多租户应用** - 掌握租户隔离、RLS（行级安全）和上下文管理

## 常见模式 {#common-patterns}

### Repository 工厂 {#repository-factory}

所有示例均采用手写的 Repository 工厂模式：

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

### 事务用法 {#transaction-usage}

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

### 验证策略 {#validation-strategy}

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

## 运行示例 {#running-examples}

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
