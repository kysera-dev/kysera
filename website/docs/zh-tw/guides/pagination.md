---
title: "分頁"
description: "分頁策略與實作"
slug: "/zh-tw/docs/guides/pagination"
locale: "zh-tw"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# 分頁 {#pagination}

使用 Kysera 實作高效率的分頁。

## 輕量級偏移分頁 (applyOffset) {#lightweight-offset-applyoffset}

當您不需要總筆數時，使用 `applyOffset` 可獲得約 50% 的效能提升：

```typescript
import { applyOffset } from '@kysera/core'

// Simple pagination without COUNT(*)
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Infinite scroll pattern
async function loadMore(offset: number) {
  const posts = await applyOffset(
    db.selectFrom('posts').selectAll().where('published', '=', true).orderBy('created_at', 'desc'),
    { limit: 20, offset }
  ).execute()

  return {
    posts,
    hasMore: posts.length === 20 // If full page, might be more
  }
}
```

**主要特性：**

- 不執行 COUNT(\*) 查詢
- 筆數上限（Limit）：1-100（自動限制邊界；`applyOffset` 內部上限為 100）
- 相容於 PostgreSQL、MySQL、SQLite 與 MSSQL

**邊界檢查：**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## 偏移分頁（Offset Pagination） {#offset-pagination}

包含總筆數的傳統頁碼式分頁。

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('posts').selectAll().where('status', '=', 'published'),
  { page: 1, limit: 20 }
)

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

### 邊界檢查 {#bounds-checking}

Kysera 會自動強制執行安全上限以防止效能問題：

```typescript
// Page bounds (internal max = 1,000,000)
paginate(query, { page: 0 }) // Uses page 1 (minimum)
paginate(query, { page: 15000 }) // Uses page 15000 (within bounds)
paginate(query, { page: 2_000_000 }) // Uses page 1,000,000 (max)
paginate(query, { page: -5 }) // Uses page 1 (minimum)

// Limit bounds (internal max = 10,000 for paginate/paginateCursor)
paginate(query, { page: 1, limit: 0 }) // Uses limit 0 (special case: no results)
paginate(query, { page: 1, limit: 20000 }) // Uses limit 10,000 (max)
paginate(query, { page: 1, limit: -10 }) // Uses limit 1 (minimum)

// MSSQL requires ORDER BY for offset pagination
paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

**重要提醒：** 在偏移分頁中使用較大的頁碼會略過大量資料列並導致效能下降。對於大型資料集或高頁碼情境，請改用游標分頁（Cursor Pagination）。

### 適用情境 {#when-to-use}

- 需要頁碼顯示（例如「第 3 頁，共 10 頁」）
- 中小型資料集
- 需要隨機跳轉至特定頁面
- 管理後台、簡易清單

### 優缺點 {#pros-and-cons}

| 優點 | 缺點 |
| ------------------- | ------------------------------ |
| 實作簡單 | 高頁碼時效能為 O(n) |
| 提供頁碼 | 資料變動時結果不一致 |
| 可跳轉至任意頁面 | 效能隨頁數增加而下降 |
| 內建邊界檢查 | 每頁最大上限為 10,000 筆資料 |

## 游標分頁（Cursor Pagination） {#cursor-pagination}

基於鍵集（Keyset）的高效率分頁。

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Always include unique tie-breaker
  ],
  limit: 20
})

// Next page
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### 邊界檢查 {#bounds-checking-1}

游標分頁同樣會為了安全性而強制限制筆數邊界：

<!-- doc-snippet: skip -->
```typescript
// Limit bounds automatically enforced (internal max = 10,000)
paginateCursor(query, { orderBy: [...], limit: 0 }) // Uses 0 (special case: no results)
paginateCursor(query, { orderBy: [...], limit: 20000 }) // Uses 10,000 (max)
paginateCursor(query, { orderBy: [...], limit: -10 }) // Uses 1 (minimum)

// No page limit - cursor pagination scales to any dataset size
const millionthPage = await paginateCursor(query, {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  cursor: lastCursor // Still O(log n) performance!
})

// MSSQL uses TOP clause for cursor pagination
paginateCursor(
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
```

### 適用情境 {#when-to-use-1}

- 大型資料集
- 無限捲動介面
- 即時資料（頻繁新增或刪除）
- API 回應
- 行動應用程式
- 需要在任何資料集大小下都保持穩定效能時

### 優缺點 {#pros-and-cons-1}

| 優點 | 缺點 |
| ------------------------ | ---------------------- |
| 搭配索引可達 O(log n) | 無頁碼 |
| 資料變動時仍保持穩定 | 僅支援循序存取 |
| 效能一致且穩定 | 實作較複雜 |
| 無頁數限制 | 需要唯一排序鍵 |

## Repository 分頁 {#repository-pagination}

使用 Repository 方法：

```typescript
// Offset
const page = await userRepo.paginate({
  limit: 20,
  offset: 0,
  orderBy: 'created_at',
  orderDirection: 'desc'
})

// Cursor
const result = await userRepo.paginateCursor({
  limit: 20,
  cursor: null,
  orderBy: 'created_at',
  orderDirection: 'desc'
})
```

## API 實作 {#api-implementation}

### 使用偏移分頁的 REST API {#rest-api-with-offset}

```typescript
app.get('/posts', async (req, res) => {
  const page = parseInt(req.query.page) || 1
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)

  const result = await paginate(db.selectFrom('posts').selectAll(), { page, limit })

  res.json({
    data: result.data,
    meta: {
      page: result.pagination.page,
      limit: result.pagination.limit,
      total: result.pagination.total,
      totalPages: result.pagination.totalPages
    },
    links: {
      self: `/posts?page=${page}&limit=${limit}`,
      first: `/posts?page=1&limit=${limit}`,
      last: `/posts?page=${result.pagination.totalPages}&limit=${limit}`,
      next: result.pagination.hasNext ? `/posts?page=${page + 1}&limit=${limit}` : null,
      prev: result.pagination.hasPrev ? `/posts?page=${page - 1}&limit=${limit}` : null
    }
  })
})
```

### 使用游標分頁的 REST API {#rest-api-with-cursor}

```typescript
app.get('/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit,
    cursor
  })

  res.json({
    data: result.data,
    meta: {
      hasMore: result.pagination.hasNext
    },
    cursors: {
      next: result.pagination.nextCursor,
      prev: result.pagination.prevCursor
    }
  })
})
```

## 日期範圍篩選 {#date-range-filtering}

與分頁結合以取得篩選後的結果：

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Get posts from last month, paginated
const result = await applyOffset(
  applyDateRange(db.selectFrom('posts').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: new Date('2024-01-01'),
    to: new Date('2024-01-31')
  }),
  { limit: 50 }
).execute()

// Last N days helper
function getLastNDays(days: number) {
  const now = new Date()
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  return { from, to: now }
}

const recentPosts = await applyDateRange(
  db.selectFrom('posts').selectAll(),
  'created_at',
  getLastNDays(7)
).execute()
```

## 資料庫特定行為 {#database-specific-behavior}

### 支援的資料庫 {#supported-databases}

Kysera 分頁支援 **PostgreSQL**、**MySQL**、**SQLite** 與 **MSSQL**。方言（dialect）**不會**自動偵測：`paginate` 與 `paginateCursor` 只會讀取 `dialect` 選項，並預設產生標準的 `LIMIT/OFFSET` SQL。在 MSSQL 上，您**必須**傳入 `dialect: 'mssql'` 才能產生有效的 SQL。

### MSSQL 需求與最佳化 {#mssql-requirements-and-optimizations}

MSSQL 對於分頁有特定的需求與最佳化機制：

#### 偏移分頁 {#offset-pagination-1}

MSSQL 在使用偏移分頁時**必須**包含 `ORDER BY` 子句。Kysera 會使用 MSSQL 的 `OFFSET/FETCH NEXT` 語法：

<!-- doc-snippet: skip -->
```typescript
import { paginate } from '@kysera/core'

// CORRECT: ORDER BY required for MSSQL
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required!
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

// WRONG: Will fail without ORDER BY
const result = await paginate(
  db.selectFrom('users').selectAll(), // Missing ORDER BY
  { page: 1, limit: 20, dialect: 'mssql' }
)
// Kysera emits the OFFSET/FETCH SQL as-is; SQL Server rejects it:
// "Invalid usage of the option NEXT in the FETCH statement."
```

#### 游標分頁 {#cursor-pagination-1}

MSSQL 游標分頁會使用 `TOP` 子句以實現高效率查詢：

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

**為什麼 limit 為 20 時會查詢 TOP 21？** 多擷取的那一筆資料是用來判斷是否還有下一頁（`hasNext`）。

### 多欄位游標條件 {#multi-column-cursor-conditions}

多欄位游標會產生複合 OR 條件——無論欄位的排序方向為何，在所有方言上都會產生相同的 SQL 結構：

```typescript
// All columns DESC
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

// Generated SQL (PostgreSQL shown):
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21

// Mixed directions work the same way - each column gets its own operator
const mixed = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'asc' } // asc compares with >, desc with <
    ],
    limit: 20
  }
)

// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id > $2)
// ORDER BY created_at DESC, id ASC
// LIMIT 21
```

只要建立與 ORDER BY 相符的多欄位索引，這些複合條件在任何分頁深度下都能保持高效率。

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

兩者皆支援搭配標準 WHERE 子句的游標分頁：

```typescript
// MySQL cursor pagination
const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [{ column: 'id', direction: 'asc' }],
    limit: 20,
    dialect: 'mysql'
  }
)

// MySQL query:
// SELECT * FROM posts
// WHERE id > ?
// ORDER BY id ASC
// LIMIT 20
```

### 指定方言 {#specifying-the-dialect}

`dialect` 選項負責控制 SQL 的產生——`paginate` 與 `paginateCursor` 永遠不會檢查您的 Kysely 實例。當省略此選項時，它們會輸出標準的 `LIMIT/OFFSET` SQL，這在 PostgreSQL、MySQL 與 SQLite 上皆可正常運作。MSSQL 則是例外：您必須明確傳入 `dialect: 'mssql'`，否則產生的 SQL 在伺服器上執行將會失敗：

```typescript
// PostgreSQL / MySQL / SQLite: no dialect needed
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20 }
)

// MSSQL: dialect is REQUIRED
const mssqlResult = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

若要在執行時期推斷方言（例如在多資料庫程式碼中），請使用 `@kysera/core` 提供的 `detectDialect`：

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## 資料庫最佳化 {#database-optimization}

### 游標分頁的索引 {#indexes-for-cursor-pagination}

```sql
-- PostgreSQL / MySQL / MSSQL
CREATE INDEX idx_posts_created_at ON posts (created_at DESC);

-- Multi-column (recommended for cursor pagination)
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- With filtering (all databases)
CREATE INDEX idx_posts_status_created ON posts (status, created_at DESC, id DESC);

-- MSSQL with INCLUDE columns (for covering index)
CREATE INDEX idx_posts_cursor_mssql ON posts (created_at DESC, id DESC)
INCLUDE (title, content, author_id);
```

### 部分索引（Partial Indexes） {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## 游標安全性 {#cursor-security}

透過簽章與加密防止游標遭竄改。

### 為什麼游標安全性很重要 {#why-cursor-security-matters}

游標是經過 base64 編碼的值，用戶端可以對其解碼並進行修改。若未加以保護，惡意使用者可能會：

- 竄改游標值以存取未經授權的資料
- 跳轉至結果集中的任意位置
- 繞過分頁上限限制
- 存取超出其權限範圍的資料

### HMAC 簽章（建議使用） {#hmac-signing-recommended}

使用 HMAC 為游標簽章以偵測竄改：

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!, // Minimum 32 characters
    algorithm: 'sha256' // Default: sha256, options: sha256 | sha384 | sha512
  }
})

// Cursor format: base64-cursor.signature
// Example: aWQ=:MTA=.a1b2c3d4e5f6...

// Next page with same security options
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor,
  security: {
    secret: process.env.CURSOR_SECRET!,
    algorithm: 'sha256'
  }
})
```

**遭到竄改的游標會拋出 `BadRequestError`：**

<!-- doc-snippet: skip -->
```typescript
try {
  await paginateCursor(query, {
    orderBy: [...],
    cursor: tamperedCursor,
    security: { secret: process.env.CURSOR_SECRET! }
  })
} catch (error) {
  // BadRequestError: Invalid cursor signature: cursor has been tampered with
}
```

### AES-256-GCM 加密（最高安全性） {#aes-256-gcm-encryption-maximum-security}

將游標加密以完全隱藏其內容：

```typescript
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!,
    encrypt: true, // Enable AES-256-GCM encryption
    algorithm: 'sha384' // Optional: defaults to sha256
  }
})

// Cursor format: iv.encrypted.authTag.signature
// Values are completely hidden from client
```

**加密的優點：**

- 用戶端無法解碼游標
- 完全隱藏分頁狀態
- 防止資訊外洩
- 仍可透過 HMAC 簽章偵測竄改

**效能考量：**

| 方法 | 速度 | 安全性 | 游標大小 |
| --------------- | ------ | ---------- | ----------- |
| 無安全性保護 | 最快 | 無 | 最小 |
| HMAC 簽章 | 快 | 高 | +64 位元組 |
| AES-256-GCM | 良好 | 最高 | +128 位元組 |

### 包含安全機制的 API 實作 {#api-implementation-with-security}

```typescript
import { paginateCursor } from '@kysera/core'
import { BadRequestError } from '@kysera/core'

const CURSOR_SECRET = process.env.CURSOR_SECRET! // Set in environment

app.get('/api/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  try {
    const result = await paginateCursor(
      db.selectFrom('posts').selectAll(),
      {
        orderBy: [
          { column: 'created_at', direction: 'desc' },
          { column: 'id', direction: 'desc' }
        ],
        limit,
        cursor,
        security: {
          secret: CURSOR_SECRET,
          encrypt: true // Optional: use encryption for sensitive data
        }
      }
    )

    res.json({
      data: result.data,
      cursors: {
        next: result.pagination.nextCursor,
        prev: result.pagination.prevCursor
      }
    })
  } catch (error) {
    if (error instanceof BadRequestError) {
      // Tampered cursor detected
      return res.status(400).json({ error: 'Invalid cursor' })
    }
    throw error
  }
})
```

### 密鑰管理 {#secret-key-management}

**最佳實務：**

<!-- doc-snippet: skip -->
```typescript
// ✅ Good: Environment variable
const secret = process.env.CURSOR_SECRET!

// ✅ Good: Key management service
const secret = await kms.getSecret('cursor-secret')

// ❌ Bad: Hard-coded secret
const secret = 'my-secret-key-12345' // Don't do this!

// ❌ Bad: Short secret
const secret = 'short' // Minimum 32 characters required
```

**產生安全密鑰：**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**加入環境變數：**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### 演算法選擇 {#algorithm-selection}

依據安全性需求選擇 HMAC 演算法：

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### 從未簽章游標遷移 {#migration-from-unsigned-cursors}

在切換時使舊版游標失效。要求用戶端重新開始分頁，並將密鑰保留在伺服器端。拒絕無效的簽章。若在未驗證的情況下重試，將會靜默忽略完整性檢查。

```typescript standalone
import type { Kysely } from 'kysely'
import { paginateCursor } from '@kysera/core'

interface Database { posts: { id: number; tenant_id: number } }

function listPosts(db: Kysely<Database>, tenantId: number, secret: string, cursor?: string) {
  if (!secret) throw new Error('Missing cursor secret')
  // Old clients should restart at page one, without their legacy cursor.
  const query = db.selectFrom('posts').where('tenant_id', '=', tenantId).select('id')
  return paginateCursor(query, {
    orderBy: [{ column: 'id', direction: 'asc' }],
    cursor,
    limit: 20,
    security: { secret }
  })
}
```

## 最佳實務 {#best-practices}

### 1. 務必包含決勝欄位（Tie-Breaker） {#1-always-include-tie-breaker}

```typescript
// Good: Unique tie-breaker prevents duplicates
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique!
  ]
}

// Bad: May have inconsistent results
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. 限制每頁最大筆數 {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. 對大型資料集使用游標分頁 {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. 快取總筆數 {#4-cache-total-count}

此總數在租戶內為公開資訊。請在快取鍵中包含所有可見性限制條件、為長期執行的程序設定快取容量上限，並在需要精確即時性時於寫入操作後使快取失效。

在偏移分頁中，總筆數查詢的成本可能很高：

```typescript standalone
import type { Kysely } from 'kysely'

interface Database { posts: { id: number; tenant_id: number; status: string } }

function createCounter(db: Kysely<Database>) {
  const counts = new Map<number, { count: bigint; until: number }>()
  return async (tenantId: number) => {
    const cached = counts.get(tenantId)
    if (cached && cached.until > Date.now()) return cached.count
    const result = await db.selectFrom('posts')
      .where('tenant_id', '=', tenantId)
      .where('status', '=', 'published')
      .select(eb => eb.fn.count('id').as('total'))
      .executeTakeFirstOrThrow()
    const count = BigInt(result.total)
    counts.set(tenantId, { count, until: Date.now() + 60000 })
    return count
  }
}
```

### 5. 考慮使用延遲關聯分頁（Deferred Pagination） {#5-consider-deferred-pagination}

對於複雜的查詢，可先擷取 ID：

```typescript
// Get just IDs (fast with index)
const ids = await db
  .selectFrom('posts')
  .select('id')
  .orderBy('created_at', 'desc')
  .limit(20)
  .offset(offset)
  .execute()

// Fetch full records
const posts = await db
  .selectFrom('posts')
  .selectAll()
  .where(
    'id',
    'in',
    ids.map(r => r.id)
  )
  .execute()
```
