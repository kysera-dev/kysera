---
title: "疑難排解與常見問題"
description: "Kysera 的常見問題、解決方案與常見問答集"
slug: "/zh-tw/docs/guides/troubleshooting"
locale: "zh-tw"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# 疑難排解與常見問題 {#troubleshooting-faq}

本指南涵蓋使用 Kysera 時可能會遇到的常見問題，並提供解決方案與替代做法。

## 疑難排解 {#troubleshooting}

### 常見錯誤 {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**原因：** Microsoft SQL Server 在使用偏移量分頁（offset pagination）時需要搭配 `ORDER BY` 子句。

**解決方案：** 在呼叫分頁方法之前，務必先包含 `.orderBy()`：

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

使用分頁輔助函式時：

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### "Invalid pagination cursor" 錯誤 {#invalid-pagination-cursor-errors}

**原因：** 游標（cursor）來自不同的查詢，或者已損毀／遭到竄改。

**解決方案：** 確保游標與 `orderBy` 中指定的欄位一致：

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

**重要：** 游標是針對特定查詢產生的，無法跨不同查詢或不同的欄位排序重複使用。

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**原因：** 缺少相依套件。外掛功能需要 `@kysera/executor` 套件。

**解決方案：** 安裝 executor 套件：

```bash
pnpm add @kysera/executor
```

確保所有套件皆已更新至最新版本：

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### 外掛未攔截查詢 {#plugin-not-intercepting-queries}

**原因：** 使用了原生的 Kysely 實例，而非 executor。

**解決方案：** 建立並使用帶有外掛的 executor：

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

使用 Repository 模式時：

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

使用 DAL 模式時：

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### 特定資料庫方言程式碼的型別錯誤 {#type-errors-with-dialect-specific-code}

**原因：** 布林值與資料型別的處理方式因資料庫而異。

**解決方案：** 使用特定資料庫方言的值或工具函式：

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

#### MSSQL 連線逾時 {#connection-timeout-with-mssql}

**原因：** 資料庫不存在、連線字串不正確或網路問題。

**解決方案：** 確認您的 Tedious 設定無誤且資料庫確實存在：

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

如果資料庫不存在，請先建立資料庫：

```sql
CREATE DATABASE kysera_test;
```

---

### 效能問題 {#performance-issues}

#### 大型資料集上的偏移量分頁效能緩慢 {#slow-offset-pagination-on-large-datasets}

**問題：** 隨著偏移量（offset）增加，偏移量分頁會變得越來越慢，因為資料庫必須掃描並跳過先前的資料列。

**解決方案：** 針對大型資料集使用游標分頁（cursor-based pagination）：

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

**效能基準：** 游標分頁無論位於哪個位置都能維持約 1-2ms 的查詢時間，而偏移量分頁在較大的偏移量時可能會退化至 100ms 以上。

---

#### 大型結果集導致記憶體不足 {#memory-issues-with-large-result-sets}

**問題：** 一次將數千筆資料列載入記憶體會導致記憶體不足（out-of-memory）錯誤。

**解決方案：** 使用 Kysely 原生的串流功能或限制分頁大小：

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

**注意：** Kysera 並未另外提供 `executeStream` 工具函式。若要串流處理大型資料集，請直接使用 Kysely 內建的 `.stream()` 方法。

---

#### 搭配外掛時查詢緩慢 {#slow-queries-with-plugins}

**問題：** 串連多個外掛導致查詢速度變慢。

**解決方案：** 外掛的執行順序由 `priority` 固定決定（數值越高越先執行：RLS 1000 → 軟刪除（soft-delete）500 → 時間戳記（timestamps）100 → 稽核（audit）50）——您傳入的陣列順序並不影響執行順序。請透過以下方式最佳化：

1. 在外掛過濾的欄位上建立資料庫索引
2. 使用 `@kysera/debug` 中的 `withDebug` 進行效能分析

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

## 常見問題 {#faq}

### 一般問題 {#general-questions}

#### 問：我可以不使用 executor 就使用 Kysera 嗎？ {#q-can-i-use-kysera-without-the-executor}

**答：** 可以，但外掛將不會攔截查詢。核心工具（分頁、錯誤解析、日誌記錄）仍可搭配原生的 Kysely 運作：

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

若要使用完整的外掛功能（軟刪除、RLS、稽核等），請使用 `createExecutor()`。

---

#### 問：支援哪些資料庫？ {#q-which-databases-are-supported}

**答：** Kysera 支援所有 Kysely 支援的資料庫：

| 資料庫             | 已測試 | 備註                           |
| ------------------ | ------ | ------------------------------ |
| PostgreSQL         | ✅     | 主要開發目標                   |
| MySQL              | ✅     | 完整支援                       |
| SQLite             | ✅     | 布林值使用 1/0                 |
| MSSQL (SQL Server) | ✅     | 使用 OFFSET 時需要搭配 ORDER BY |
| PlanetScale        | ⚠️     | 相容於 MySQL                   |
| CockroachDB        | ⚠️     | 相容於 PostgreSQL              |
| Oracle             | ❓     | 尚未測試，應可透過 Kysely 運作 |

---

#### 問：如何在不同資料庫間處理不同的布林型別？ {#q-how-do-i-handle-different-boolean-types-across-databases}

**答：** 使用特定資料庫方言的值或建立抽象化工具函式：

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

#### 問：我可以同時使用多個外掛嗎？ {#q-can-i-use-multiple-plugins-together}

**答：** 可以，請將陣列傳入 `createExecutor()`：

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

請注意，`timestampsPlugin` 與 `auditPlugin` 僅透過 `extendRepository` 運作——在直接的 executor 或 DAL 查詢上不會有任何作用。若要取得自動時間戳記與稽核日誌功能，請使用 `createORM()` 以及透過 `orm.createRepository()` 建立的 Repository。

陣列的順序並不影響結果：執行順序是依據每個外掛的 `priority` 解析的（RLS 1000 → 軟刪除 500 → 時間戳記 100 → 稽核 50）。

---

#### 問：如何針對多個資料庫執行測試？ {#q-how-do-i-run-tests-against-multiple-databases}

請在本機有 Docker 引擎與 Compose 的環境下，於 Kysera 程式碼庫的根目錄執行以下指令。預覽（preview）會列出步驟而不會實際連線至 Docker。

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

`test:docker` 指令碼會呼叫 `xec test-docker`。它會啟動一個拋棄式的 PostgreSQL 與 MySQL 專案、等待服務就緒、執行序列化的測試套件並於結束後清理環境。`--mssql` 選項則會加入實驗性的 SQL Server。詳情請參閱 [Docker 設定](/zh-tw/docs/guides/multi-database#docker-setup)。

若要使用現有的專用測試服務，請先設定其主機與連接埠。使用 `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db` 來選擇 PostgreSQL 並停用其他網路服務的探索。未設定旗標可能會觸發本機連接埠探測。

在獨立的應用程式測試套件中，請為每個服務明確設定啟用旗標。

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

#### 問：分頁大小上限是多少？ {#q-whats-the-maximum-page-size}

**答：** 上限為**每頁 10,000 筆項目**。超過的限制會在內部被截斷（clamped）——此上限為模組私有，因此無法匯入或設定：

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**為什麼會有這個限制？**

- 防止意外的記憶體問題
- 保護資料庫免受高成本查詢的影響
- 鼓勵對大型資料集使用游標分頁

**覆寫方式（不建議）：**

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

### Repository 與 DAL 問題 {#repository--dal-questions}

#### 問：我應該使用 Repository 還是 DAL？ {#q-should-i-use-repository-or-dal}

**答：** 兩者搭配使用（輕量級 CQRS 模式）：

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

**適合使用 Repository 的時機：**
- CRUD 操作
- 需要 Zod 驗證
- 型別安全的變更操作（mutations）
- 處理單一實體

**適合使用 DAL 的時機：**
- 複雜的 join 查詢
- 彙總（Aggregations）
- 自訂查詢
- 唯讀操作

---

#### 問：如何在 Repository 與 DAL 之間共用外掛？ {#q-how-do-i-share-plugins-between-repository-and-dal}

**答：** Executor 讓外掛得以共用：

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

#### 問：我可以針對特定查詢停用外掛嗎？ {#q-can-i-disable-plugins-for-specific-queries}

**答：** 可以——使用原生的 Kysely 實例來略過所有外掛，或是透過單次查詢的中繼資料（per-query metadata）停用單一外掛的行為：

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

或者，使用單次查詢的外掛中繼資料——當設定了 `includeDeleted` 時，軟刪除會略過其過濾條件：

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

### 外掛問題 {#plugin-questions}

#### 問：如何建立自訂外掛？ {#q-how-do-i-create-custom-plugins}

**答：** 實作來自 `@kysera/executor` 的 `Plugin` 介面：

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

Kysera 外掛攔截的是**查詢建構器（`interceptQuery`）**，而非查詢 AST。`transformQuery` 勾點屬於 Kysely 自身的 `KyselyPlugin` API——如果您需要 AST 層級的轉換，請撰寫 Kysely 外掛並透過 `db.withPlugin()` 附加。

請參閱現有外掛以取得範例：
- `@kysera/soft-delete` - 簡單的 WHERE 子句注入
- `@kysera/rls` - 基於租戶（Tenant）的過濾
- `@kysera/audit` - Repository 擴充方法（稽核日誌 + 還原）

---

#### 問：外掛在交易（transactions）中有效嗎？ {#q-do-plugins-work-with-transactions}

**答：** 是的，外掛在交易中會被保留：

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

Repository 的交易寫法：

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

## 其他資源 {#additional-resources}

- [核心概念](/zh-tw/docs/core-concepts/overview)
- [分頁指南](/zh-tw/docs/guides/pagination)
- [錯誤處理指南](/zh-tw/docs/core-concepts/error-handling)
- [外掛開發](/zh-tw/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**仍有問題嗎？** [在 GitHub 上建立 Issue](https://github.com/kysera-dev/kysera/issues/new) 並附上以下資訊：
- Kysera 版本（`@kysera/core`、`@kysera/executor` 等）
- 資料庫類型與版本
- 最小重現程式碼
- 錯誤訊息與堆疊追蹤（stack traces）
