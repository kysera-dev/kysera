---
title: "故障排查与常见问题"
description: "Kysera 的常见问题、解决方案与常见问答"
slug: "/zh/docs/guides/troubleshooting"
locale: "zh"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# 故障排查与常见问题 {#troubleshooting-faq}

本指南涵盖在使用 Kysera 时可能遇到的常见问题，并提供相应的解决方案与变通方法。

## 故障排查 {#troubleshooting}

### 常见错误 {#common-errors}

#### “OFFSET/FETCH NEXT is not supported without ORDER BY”（MSSQL） {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**原因：** Microsoft SQL Server 在使用偏移分页（offset pagination）时要求必须包含 `ORDER BY` 子句。

**解决方案：** 在调用分页方法之前，始终先包含 `.orderBy()`：

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

使用分页辅助函数时：

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### “Invalid pagination cursor”错误 {#invalid-pagination-cursor-errors}

**原因：** 游标来自不同的查询，或者已被损坏/篡改。

**解决方案：** 确保游标与 `orderBy` 中指定的列相匹配：

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**重要提示：** 游标是特定于查询的，无法在不同的查询或不同的列排序之间复用。

---

#### “Cannot find module '@kysera/executor'” {#cannot-find-module-kyseraexecutor}

**原因：** 缺少依赖项。插件功能需要依赖 executor 包。

**解决方案：** 安装 executor 包：

```bash
pnpm add @kysera/executor
```

确保所有相关包均为最新版本：

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### 插件未拦截查询 {#plugin-not-intercepting-queries}

**原因：** 使用了原始 Kysely 实例，而不是执行器（executor）。

**解决方案：** 使用你的插件创建并使用执行器：

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

对于 Repository 模式：

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

对于 DAL 模式：

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### 方言特定代码的类型错误 {#type-errors-with-dialect-specific-code}

**原因：** 不同数据库之间对布尔值和数据类型（data type）的处理方式存在差异。

**解决方案：** 使用特定于方言的值或工具函数：

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### MSSQL 连接超时 {#connection-timeout-with-mssql}

**原因：** 数据库不存在、连接字符串错误或存在网络问题。

**解决方案：** 验证你的 Tedious 配置并确认数据库存在：

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

如果数据库不存在，请先创建：

```sql
CREATE DATABASE kysera_test;
```

---

### 性能问题 {#performance-issues}

#### 大数据集上的偏移分页缓慢 {#slow-offset-pagination-on-large-datasets}

**问题：** 随着偏移量（offset）增大，偏移分页会越来越慢，因为数据库必须扫描并跳过前面所有的行。

**解决方案：** 对大数据集使用基于游标的分页：

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**性能基准：** 无论处于哪个位置，游标分页都能保持约 1–2ms 的查询耗时，而偏移分页在大偏移量下可能会退化到 100ms 以上。

---

#### 大型结果集导致的内存问题 {#memory-issues-with-large-result-sets}

**问题：** 将数千行数据一次性加载到内存中会导致内存溢出（OOM）错误。

**解决方案：** 使用 Kysely 原生的流式查询（streaming）或限制单页大小：

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**注意：** Kysera 不提供单独的 `executeStream` 工具函数。如需流式处理大数据集，请直接使用 Kysely 内置的 `.stream()` 方法。

---

#### 启用插件后查询缓慢 {#slow-queries-with-plugins}

**问题：** 串联多个插件后导致查询变慢。

**解决方案：** 插件的执行顺序由 `priority` 固定决定（数值越大越先执行：RLS 1000 → soft-delete 500 → timestamps 100 → audit 50）——你传入数组的顺序并不影响执行顺序。可通过以下方式优化：

1. 在插件过滤的列上创建数据库索引
2. 使用 `@kysera/debug` 中的 `withDebug` 进行性能分析

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## 常见问题 {#faq}

### 常规问题 {#general-questions}

#### 问：可以不使用执行器（executor）直接使用 Kysera 吗？ {#q-can-i-use-kysera-without-the-executor}

**答：** 可以，但插件不会拦截查询。核心工具（分页、错误解析、日志记录）可直接搭配原始 Kysely 使用：

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

如需完整的插件功能（如软删除、RLS、审计等），请使用 `createExecutor()`。

---

#### 问：支持哪些数据库？ {#q-which-databases-are-supported}

**答：** Kysera 支持 Kysely 所支持的所有数据库：

| 数据库 | 测试状态 | 说明 |
| ------------------ | ------ | ------------------------------ |
| PostgreSQL | ✅ | 主要开发目标 |
| MySQL | ✅ | 完整支持 |
| SQLite | ✅ | 布尔值使用 1/0 |
| MSSQL (SQL Server) | ✅ | OFFSET 需要配合 ORDER BY 使用 |
| PlanetScale | ⚠️ | 兼容 MySQL |
| CockroachDB | ⚠️ | 兼容 PostgreSQL |
| Oracle | ❓ | 尚未测试，理论上可通过 Kysely 正常运行 |

---

#### 问：如何处理不同数据库之间的布尔类型差异？ {#q-how-do-i-handle-different-boolean-types-across-databases}

**答：** 使用特定于方言的值，或编写抽象工具函数：

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### 问：可以同时使用多个插件吗？ {#q-can-i-use-multiple-plugins-together}

**答：** 可以，向 `createExecutor()` 传入一个插件数组即可：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

请注意，`timestampsPlugin` 和 `auditPlugin` 仅通过 `extendRepository` 生效——它们在直接执行器查询或 DAL 查询中不会起任何作用。要获得自动时间戳和审计日志功能，请使用 `createORM()` 及通过 `orm.createRepository()` 创建的 Repository。

数组顺序无关紧要：执行顺序会根据每个插件的 `priority` 自动解析（RLS 1000 → soft-delete 500 → timestamps 100 → audit 50）。

---

#### 问：如何针对多个数据库运行测试？ {#q-how-do-i-run-tests-against-multiple-databases}

在本地已安装 Docker 引擎和 Compose 的情况下，于 Kysera 源码根目录运行以下命令。预览命令会列出执行步骤，而不会实际连接 Docker。

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

`test:docker` 脚本会调用 `xec test-docker`。它会启动一个临时的 PostgreSQL 和 MySQL 项目，等待服务就绪，运行串行测试套件并自动清理。`--mssql` 选项会添加实验性的 SQL Server 支持。详见 [Docker 配置](/zh/docs/guides/multi-database#docker-setup)。

如果已有专用的测试服务，请先设置其主机和端口。使用 `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db` 可选择仅运行 PostgreSQL 并禁用其他网络服务的自动发现。未设置的标志可能会触发本地端口探测。

在独立的应用测试套件中，请为每个服务显式启用选择标志。

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### 问：最大分页大小是多少？ {#q-whats-the-maximum-page-size}

**答：** 最大值为**每页 10,000 条**。更大的限制值会在内部被截断为上限——该上限为模块私有常量，无法导入或配置：

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**为什么会有这个限制？**

- 防止意外的内存溢出问题
- 保护数据库免受高开销查询的冲击
- 鼓励在大数据集上使用游标分页

**如需覆盖该限制（不推荐）：**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Repository 与 DAL 相关问题 {#repository--dal-questions}

#### 问：我应该使用 Repository 还是 DAL？ {#q-should-i-use-repository-or-dal}

**答：** 建议两者结合使用（轻量级 CQRS 模式）：

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**以下场景使用 Repository：**
- CRUD 操作
- 需要 Zod 校验
- 类型安全的变更操作
- 处理单个实体

**以下场景使用 DAL：**
- 复杂连表（join）
- 聚合查询
- 自定义查询
- 只读操作

---

#### 问：如何在 Repository 和 DAL 之间共享插件？ {#q-how-do-i-share-plugins-between-repository-and-dal}

**答：** 通过执行器（executor）即可实现插件共享：

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### 问：可以为特定查询禁用插件吗？ {#q-can-i-disable-plugins-for-specific-queries}

**答：** 可以——你既可以使用原始 Kysely 实例绕过所有插件，也可以通过单次查询的元数据选择退出某个插件的行为：

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

或者使用单次查询插件元数据——例如当设置 `includeDeleted` 时，软删除插件会跳过过滤条件：

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### 插件相关问题 {#plugin-questions}

#### 问：如何创建自定义插件？ {#q-how-do-i-create-custom-plugins}

**答：** 实现来自 `@kysera/executor` 的 `Plugin` 接口即可：

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Kysera 插件拦截的是**查询构建器**（`interceptQuery`），而不是查询 AST。`transformQuery` 钩子属于 Kysely 自身的 `KyselyPlugin` API——如果你需要 AST 级别的转换，请编写 Kysely 插件并通过 `db.withPlugin()` 挂载。

可参考现有插件示例：
- `@kysera/soft-delete` - 简单的 WHERE 子句注入
- `@kysera/rls` - 基于租户的过滤
- `@kysera/audit` - Repository 扩展方法（审计日志 + 恢复）

---

#### 问：插件在事务中有效吗？ {#q-do-plugins-work-with-transactions}

**答：** 有效，插件会在事务中保留：

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

对于 Repository：

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## 更多资源 {#additional-resources}

- [核心概念](/zh/docs/core-concepts/overview)
- [分页指南](/zh/docs/guides/pagination)
- [错误处理指南](/zh/docs/core-concepts/error-handling)
- [插件开发](/zh/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**仍有问题？** [在 GitHub 上提交 Issue](https://github.com/kysera-dev/kysera/issues/new)，并附上：
- Kysera 版本（`@kysera/core`、`@kysera/executor` 等）
- 数据库类型与版本
- 最小可复现代码
- 错误信息与堆栈追踪
