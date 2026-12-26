---
title: "分頁"
description: "分頁工具程式 API 參考"
slug: "/zh-tw/docs/api/core/pagination"
locale: "zh-tw"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# 分頁 {#pagination}

基於 Offset（位移量）與游標（Cursor）的分頁工具程式。

## paginate {#paginate}

用於查詢的 Offset 分頁工具。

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

### 計數策略 {#count-strategies}

在大型資料表上，計算 `total` 背後的 `COUNT(*)` 成本可能會高於擷取該頁資料本身。`count` 選項可讓您選擇計數策略：

| 模式 | 行為 |
| --- | --- |
| `'exact'`（預設） | 執行 `COUNT(*)`。維持與既有版本相同的行為。 |
| `'none'` | 完全略過計數。省略 `total`/`totalPages`；`hasNext` 透過多擷取 `limit + 1` 筆資料來推導。 |
| `'estimated'` | 僅限 PostgreSQL：改為讀取查詢基底資料表的規劃器統計值（`pg_class.reltuples`），而不進行實際計數。於其他方言、非單一資料表的 FROM、從未執行過分析的資料表（`reltuples = -1`）或預估查詢失敗時，會退回使用 `'exact'`。`hasNext` 仍透過 `limit + 1` 探測取得。 |

當傳入 `count` 時，實際產生結果的策略會回報在
`pagination.countMode` 中（若請求 `'estimated'` 但發生退回，則會回報 `'exact'`）。

:::caution{title="預估計數為全資料表統計值"}
`'estimated'` 反映的是上一次 ANALYZE/autovacuum 所見的基底資料表總列數——它會忽略您的 `WHERE`/`JOIN` 子句，且可能並非最新值。
請僅將其用於 UI 提示（例如「約 12,400 筆結果」），切勿用於對正確性敏感的邏輯。請注意該統計值屬於全資料表層級，因此在啟用列級安全性（Row-Level Security）時，預估值不會限縮於呼叫端可見的資料列。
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

### 範例 {#example}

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

用於高效處理大型資料集的游標分頁工具。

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

:::tip{title="游標安全性"}
`security` 選項可為游標啟用 HMAC 簽章與/或 AES-256-GCM 加密，以防止遭到竄改。詳情請參閱 [@kysera/core 中的游標安全性章節](/zh-tw/docs/api/core#cursor-security)。
:::

### 範例 {#example-1}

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

### 結果 {#result}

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

## 游標格式 {#cursor-format}

游標採用 base64 編碼：

- **單欄位：** `base64(column):base64(value)`
- **多欄位：** `base64(JSON.stringify({col1: val1, col2: val2}))`

## 效能比較 {#performance-comparison}

| 方法 | 時間複雜度 | 適用情境 |
| --- | --- | --- |
| Offset | 在高頁數時為 O(n) | 小型資料集、需要顯示頁碼 |
| Cursor | 搭配索引時為 O(log n) | 大型資料集、無限捲動載入 |

### 何時使用 Offset 分頁 {#when-to-use-offset}

- 需要顯示頁碼（例如「第 3 頁，共 10 頁」）
- 中小型資料集（< 10,000 筆資料）
- 需要隨機跳頁存取

### 何時使用游標分頁 {#when-to-use-cursor}

- 大型資料集（> 10,000 筆資料）
- 無限捲動（Infinite Scroll）UI
- 即時資料（分頁期間持續有新增/刪除操作）
- 僅需循序存取

## 資料庫最佳化 {#database-optimizations}

### 多欄位游標條件 {#multi-column-cursor-conditions}

多欄位游標會產生複合比較條件——在所有方言上的結構皆相同：

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

每個 ORDER BY 欄位都會新增一個 OR 分支：對目前欄位進行嚴格比較，並對先前所有欄位進行相等比較。搭配對應的複合索引（如下）可讓這些查詢保持高速。

### 索引設定 {#indexing}

為游標分頁建立複合索引：

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

以 `id` 欄位進行遞增排序的簡化版游標分頁，是 `paginateCursor` 的便利包裝函式。

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

內部會以 `orderBy: [{ column: 'id', direction: 'asc' }]` 呼叫 `paginateCursor`。資料表必須具有 `id` 欄位。

## 最佳實務 {#best-practices}

### 1. 務必包含決勝欄位（Tie-Breaker） {#1-always-include-tie-breaker}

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

### 2. 建立適當的索引 {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. 限制最大分頁大小 {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## 資料庫特定行為 {#database-specific-behavior}

### 支援的資料庫 {#supported-databases}

Kysera 分頁支援 PostgreSQL、MySQL、SQLite 與 MSSQL。方言通常會自動偵測，但也可以明確指定。

### MSSQL 特定需求 {#mssql-specific-requirements}

MSSQL 對 Offset 分頁有特定需求：

#### Offset 分頁 {#offset-pagination}

MSSQL 在使用 Offset 分頁時必須包含 `ORDER BY` 子句。Kysera 會使用 `OFFSET/FETCH NEXT` 語法：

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

**重要事項：** 若您在 MSSQL 上嘗試執行沒有 `ORDER BY` 子句的 Offset 分頁，查詢將會失敗。

#### 游標分頁 {#cursor-pagination}

MSSQL 游標分頁會使用 `TOP` 子句以進行高效查詢：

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

PostgreSQL 使用標準的 `LIMIT` 語法；多欄位游標會產生與其他方言相同的複合條件：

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

（系統會多擷取一筆資料——當 `limit: 20` 時為 `LIMIT 21`——用來計算 `hasNext`，之後再將其捨棄。）

### MySQL 與 SQLite {#mysql-and-sqlite}

MySQL 與 SQLite 使用標準的 `LIMIT/OFFSET` 語法：

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### 自動偵測與明確指定方言 {#auto-detection-vs-explicit-dialect}

方言參數為選用項目。Kysera 通常會從 Kysely 實例自動偵測資料庫類型，但您也可以覆寫此設定：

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
