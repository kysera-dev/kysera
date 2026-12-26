---
title: "分页"
description: "分页工具 API 参考"
slug: "/zh/docs/api/core/pagination"
locale: "zh"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# 分页 {#pagination}

基于偏移量（offset）和基于游标（cursor）的分页工具。

## paginate {#paginate}

针对查询的基于偏移量的分页。

<!-- doc-snippet: skip -->
```typescript
async function paginate<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

### PaginationOptions {#paginationoptions}

```typescript
interface PaginationOptions {
  page?: number // Page number (default: 1, max: 1,000,000)
  limit?: number // Items per page (default: 20, max: 10,000)
  cursor?: string // Cursor string for cursor-based pagination
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  count?: 'exact' | 'none' | 'estimated' // Total-count strategy (default: 'exact')
}
```

### 计数策略 {#count-strategies}

在大表上，计算 `total` 背后的 `COUNT(*)` 开销可能比获取分页数据本身还要大。`count` 选项用于选择计数策略：

| 模式 | 行为 |
| --- | --- |
| `'exact'`（默认） | 执行 `COUNT(*)`。保持原有的传统行为。 |
| `'none'` | 完全跳过计数。省略 `total`/`totalPages`；通过获取 `limit + 1` 行来推导 `hasNext`。 |
| `'estimated'` | 仅限 PostgreSQL：读取查询基表的规划器统计信息（`pg_class.reltuples`），而不是执行计数。在其他方言、非单表 FROM、从未分析过的表（`reltuples = -1`）或估算查询失败时，会回退到 `'exact'`。`hasNext` 仍通过 `limit + 1` 探测得到。 |

传入 `count` 时，实际产生结果的策略会报告在 `pagination.countMode` 中（请求 `'estimated'` 但发生回退时会报告 `'exact'`）。

:::caution{title="估算计数为全表统计信息"}
`'estimated'` 反映的是 ANALYZE/autovacuum 上次观察到的基表行数——它会忽略你的 `WHERE`/`JOIN` 子句，且可能过时。
请仅将其用于 UI 提示（如“约 12,400 条结果”），切勿用于对正确性敏感的逻辑。请注意该统计信息是全表范围的，因此在行级安全（row-level security）下，估算值不会按调用方可见的行进行限定。
:::

```typescript
// Skip the COUNT on an infinite-scroll feed
const feed = await paginate(query, { page: 1, limit: 50, count: 'none' })
feed.pagination.hasNext // derived from limit + 1 probe
feed.pagination.total // undefined

// Planner-statistics estimate on PostgreSQL
const approx = await paginate(query, {
  page: 1,
  limit: 50,
  dialect: 'postgres',
  count: 'estimated'
})
approx.pagination.countMode // 'estimated' (or 'exact' if it fell back)
```

### PaginatedResult {#paginatedresult}

```typescript
interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string
    prevCursor?: string
    countMode?: 'exact' | 'none' | 'estimated' // Present when `count` was passed
  }
}
```

### 示例 {#example}

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(db.selectFrom('users').selectAll().where('status', '=', 'active'), {
  page: 1,
  limit: 20
})

console.log(result)
// {
//   data: [...],
//   pagination: {
//     page: 1,
//     limit: 20,
//     total: 150,
//     totalPages: 8,
//     hasNext: true,
//     hasPrev: false
//   }
// }
```

## paginateCursor {#paginatecursor}

用于高效处理大数据集的基于游标的分页。

<!-- doc-snippet: skip -->
```typescript
async function paginateCursor<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options: CursorOptions<O>
): Promise<PaginatedResult<O>>
```

### CursorOptions {#cursoroptions}

```typescript
interface CursorOptions<O> {
  orderBy: Array<{
    column: keyof O & string
    direction: 'asc' | 'desc'
  }>
  limit?: number // Default: 20, max: 10,000
  cursor?: string // Cursor from previous page
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  security?: CursorSecurityOptions // Security options for cursor signing/encryption
}
```

:::tip{title="游标安全性"}
`security` 选项可为游标启用 HMAC 签名和/或 AES-256-GCM 加密，以防止篡改。详情请参阅 [@kysera/core 中的游标安全性章节](/zh/docs/api/core#cursor-security)。
:::

### 示例 {#example-1}

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Next page using cursor
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### 返回结果 {#result}

<!-- doc-snippet: skip -->
```typescript
{
  data: [...],
  pagination: {
    limit: 20,
    hasNext: true,
    hasPrev: true,
    nextCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...',
    prevCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...'
  }
}
```

## 游标格式 {#cursor-format}

游标采用 base64 编码：

- **单列：** `base64(column):base64(value)`
- **多列：** `base64(JSON.stringify({col1: val1, col2: val2}))`

## 性能对比 {#performance-comparison}

| 方法 | 时间复杂度 | 适用场景 |
| ------ | ------------------- | ----------------------------------- |
| Offset | 页码较大时为 O(n) | 小数据集、需要页码 |
| Cursor | 有索引时为 O(log n) | 大数据集、无限滚动 |

### 何时使用 Offset {#when-to-use-offset}

- 需要页码（例如“第 3 页，共 10 页”）
- 中小型数据集（< 10,000 行）
- 需要随机跳页访问

### 何时使用 Cursor {#when-to-use-cursor}

- 大型数据集（> 10,000 行）
- 无限滚动 UI
- 实时数据（分页期间存在插入/删除操作）
- 仅需顺序访问

## 数据库优化 {#database-optimizations}

### 多列游标条件 {#multi-column-cursor-conditions}

多列游标会生成复合比较条件——在所有方言上的结构都相同：

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

每个 ORDER BY 列都会添加一个 OR 分支：当前列进行严格比较，前面所有列进行等值比较。匹配的复合索引（见下文）可使这些查找保持高效。

### 索引 {#indexing}

为游标分页创建复合索引：

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

简化版游标分页，按升序使用 `id` 列。它是围绕 `paginateCursor` 的便捷封装。

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

内部会以 `orderBy: [{ column: 'id', direction: 'asc' }]` 调用 `paginateCursor`。数据表必须包含 `id` 列。

## 最佳实践 {#best-practices}

### 1. 始终包含决胜列（Tie-Breaker） {#1-always-include-tie-breaker}

```typescript
// Good: Include unique column for consistent ordering
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique tie-breaker
  ]
}

// Bad: May have inconsistent ordering
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. 创建合适的索引 {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. 限制最大页大小 {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## 特定数据库行为 {#database-specific-behavior}

### 支持的数据库 {#supported-databases}

Kysera 分页支持 PostgreSQL、MySQL、SQLite 和 MSSQL。方言通常会自动检测，但也可以显式指定。

### MSSQL 特定要求 {#mssql-specific-requirements}

MSSQL 对偏移量分页有特定要求：

#### 偏移量分页 {#offset-pagination}

MSSQL 在使用偏移量分页时要求包含 `ORDER BY` 子句。Kysera 使用 `OFFSET/FETCH NEXT` 语法：

```typescript
import { paginate } from '@kysera/core'

// MSSQL offset pagination
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // ORDER BY required for MSSQL
  {
    page: 1,
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT * FROM users
// ORDER BY id ASC
// OFFSET 0 ROWS
// FETCH NEXT 20 ROWS ONLY
```

**重要提示：** 如果在 MSSQL 上尝试不带 `ORDER BY` 子句的偏移量分页，查询将会失败。

#### 游标分页 {#cursor-pagination}

MSSQL 游标分页使用 `TOP` 子句来实现高效查询：

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT TOP 21 * FROM posts
// WHERE (created_at < @p1 OR (created_at = @p1 AND id < @p2))
// ORDER BY created_at DESC, id DESC
```

### PostgreSQL {#postgresql}

PostgreSQL 使用标准的 `LIMIT` 语法；多列游标会生成与其他方言相同的复合条件：

```typescript
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20
  }
)

// Generated SQL:
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21
```

（额外的一行——当 `limit: 20` 时为 `LIMIT 21`——会被取出用于计算 `hasNext`，随后被丢弃。）

### MySQL 和 SQLite {#mysql-and-sqlite}

MySQL 和 SQLite 使用标准的 `LIMIT/OFFSET` 语法：

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### 自动检测与显式方言 {#auto-detection-vs-explicit-dialect}

dialect 参数是可选的。Kysera 通常会从 Kysely 实例中自动检测数据库类型，但你也可以覆盖它：

<!-- doc-snippet: skip -->
```typescript
// Auto-detected (recommended)
const result = await paginate(query, { page: 1, limit: 20 })

// Explicit dialect (for testing or specific optimizations)
const result = await paginate(query, {
  page: 1,
  limit: 20,
  dialect: 'mssql'
})
```
