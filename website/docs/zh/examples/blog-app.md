---
title: "博客应用"
description: "使用 Kysera 的基础 CRUD 示例"
slug: "/zh/docs/examples/blog-app"
locale: "zh"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# 博客应用 {#blog-application}

一个展示博客平台核心 Kysera 模式的基础示例。

## 特性 {#features}

- 带有 Zod 校验的 Repository 模式
- 支持恢复的软删除
- 分页（基于偏移量和基于游标）
- 健康检查集成
- 事务管理
- 错误处理

## 数据库 Schema {#database-schema}

blog-app 使用 TypeScript 类型来定义 Schema（而不是 SQL CREATE TABLE 语句）：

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

## 数据库连接 {#database-connection}

该示例使用 `@kysera/infra` 和 `@kysera/debug` 进行生产就绪的数据库配置：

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

### 备选方案：使用插件 {#alternative-with-plugins}

用于实现自动软删除过滤和其他插件特性：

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

## Repository 实现 {#repository-implementation}

此示例演示了带有显式 Kysely 查询的**手写 Repository**。示例展示了手动软删除过滤，但你也可以使用插件来实现自动过滤（见下方的备选模式）：

### 用户 Repository {#user-repository}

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

### 备选模式：使用插件 {#alternative-pattern-with-plugins}

使用 `@kysera/executor` 实现自动软删除过滤：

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

**核心优势：**

- 对所有 SELECT 查询自动应用 `deleted_at IS NULL` 过滤
- 避免在新查询中遗漏过滤条件的风险
- 所有查询保持一致的行为
- 仍可通过 `getRawDb(executor)` 访问原始数据库以执行内部查询

## CLI 用法 {#cli-usage}

blog-app 是一个 **CLI 演示程序**。此独立变体使用带有软删除插件的 Repository。将 CLI 专用的数据库实例传递给 `main`，它会在退出时关闭该实例。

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

## 演示的核心模式 {#key-patterns-demonstrated}

1. **手写 Repository** - 直接编写 Kysely 查询，不引入包装抽象
2. **工厂模式** - `createUserRepository(executor)` 便于依赖注入
3. **手动软删除** - 在查询中显式使用 `deleted_at` 过滤
4. **Zod 校验** - 使用 `.parse()` 实现类型安全的输入/输出校验
5. **映射函数** - 将数据库行到领域类型的数据映射分离
6. **环境感知校验** - 仅在开发环境中校验数据库结果
7. **分页** - 使用 `@kysera/core` 的 `paginate()` 实现内置偏移量分页
8. **健康检查** - 使用 `@kysera/infra` 的 `checkDatabaseHealth()` 实现生产就绪的监控
9. **调试插桩** - 使用 `@kysera/debug` 进行查询日志记录和性能追踪
10. **优雅关闭** - 使用 `@kysera/infra` 正确清理连接

## 运行示例 {#running-the-example}

完整的可运行应用位于仓库中的 [examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app)。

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

该示例将会：

1. 检查数据库健康状态
2. 创建用户
3. 按邮箱查找用户
4. 更新用户
5. 分页列出用户
6. 软删除并恢复用户

## 项目结构 {#project-structure}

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

## 与传统 ORM 有何不同？ {#whats-different-from-traditional-orms}

Kysera 不是传统的 ORM。与包含实体映射、工作单元（Unit of Work）和身份映射（Identity Map）的 ORM 不同，Kysera 提供：

- **无黑盒魔法** - 显式的 Kysely 查询，而非自动生成的方法
- **类型安全** - 无需装饰器即可获得完整的 TypeScript 类型推断
- **手动控制** - 你编写查询，Kysera 提供工具集
- **轻量级** - 无运行时开销，仅有类型安全的辅助工具
- **灵活性** - 按需取用，多用少用皆可
