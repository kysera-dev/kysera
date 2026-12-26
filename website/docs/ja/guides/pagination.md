---
title: "ページネーション"
description: "ページネーション戦略と実装方法"
slug: "/ja/docs/guides/pagination"
locale: "ja"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# ページネーション {#pagination}

Kysera を用いた効率的なページネーションの実装方法を解説します。

## 軽量オフセット（applyOffset） {#lightweight-offset-applyoffset}

総件数が不要な場合は、`applyOffset` を使用することでパフォーマンスを約 50% 向上させることができます。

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

**主な特徴:**

- COUNT(\*) クエリを実行しない
- 取得件数（Limit）: 1〜100（自動的に範囲制限されます。`applyOffset` は内部上限として 100 を使用します）
- PostgreSQL、MySQL、SQLite、MSSQL に対応

**境界チェック:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## オフセットページネーション {#offset-pagination}

総件数付きの従来型のページベースページネーションです。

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

### 境界チェック {#bounds-checking}

Kysera はパフォーマンス低下を防ぐため、安全な上限・下限を自動的に適用します。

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

**重要:** オフセットページネーションで大きなページ番号を指定すると、多数の行をスキップすることになりパフォーマンスが低下します。大規模なデータセットや大きなページ番号を扱う場合は、代わりにカーソルページネーションを使用してください。

### 使用すべき場面 {#when-to-use}

- ページ番号の表示が必要な場合（例: 「10 ページ中 3 ページ目」）
- 小〜中規模のデータセット
- 任意のページへのランダムアクセスが必要な場合
- 管理画面やシンプルな一覧表示

### メリットとデメリット {#pros-and-cons}

| メリット | デメリット |
| --- | --- |
| 実装がシンプル | 後ろのページほど O(n) で遅くなる |
| ページ番号を表示できる | データ変更時に不整合が起きやすい |
| 任意のページへ直接移動可能 | パフォーマンスが劣化する |
| 組み込みの境界チェック | 1 ページあたり最大 10,000 行の制限 |

## カーソルページネーション {#cursor-pagination}

効率的なキーセット（keyset）ベースのページネーションです。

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

### 境界チェック {#bounds-checking-1}

カーソルページネーションでも、安全のため取得件数の境界チェックが適用されます。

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

### 使用すべき場面 {#when-to-use-1}

- 大規模なデータセット
- 無限スクロール UI
- リアルタイムデータ（挿入・削除が頻繁に発生する場合）
- API レスポンス
- モバイルアプリ
- データセットのサイズに関わらず一貫したパフォーマンスが必要な場合

### メリットとデメリット {#pros-and-cons-1}

| メリット | デメリット |
| --- | --- |
| インデックス併用で O(log n) | ページ番号を表示できない |
| データ変更に対しても安定 | 順次アクセスのみ可能 |
| 一貫したパフォーマンス | 実装がやや複雑 |
| ページ数の上限がない | 一意な並び順が必要 |

## リポジトリでのページネーション {#repository-pagination}

リポジトリメソッドを使用する方法:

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

## API の実装 {#api-implementation}

### オフセット方式の REST API {#rest-api-with-offset}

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

### カーソル方式の REST API {#rest-api-with-cursor}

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

## 日付範囲でのフィルタリング {#date-range-filtering}

ページネーションと組み合わせて結果を絞り込む方法:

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

## データベース固有の挙動 {#database-specific-behavior}

### サポートされているデータベース {#supported-databases}

Kysera のページネーションは **PostgreSQL**、**MySQL**、**SQLite**、**MSSQL** をサポートしています。ダイアレクトは自動検出**されません**。`paginate` と `paginateCursor` は `dialect` オプションのみを参照し、デフォルトでは標準の `LIMIT/OFFSET` SQL を生成します。MSSQL で有効な SQL を生成するには、必ず `dialect: 'mssql'` を渡す必要があります。

### MSSQL の要件と最適化 {#mssql-requirements-and-optimizations}

MSSQL にはページネーション固有の要件と最適化があります。

#### オフセットページネーション {#offset-pagination-1}

MSSQL でオフセットページネーションを使用する場合、`ORDER BY` 句が**必須**です。Kysera は MSSQL の `OFFSET/FETCH NEXT` 構文を使用します。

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

#### カーソルページネーション {#cursor-pagination-1}

MSSQL のカーソルページネーションでは、効率的なクエリのために `TOP` 句を使用します。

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

**なぜ limit 20 に対して TOP 21 なのか？** 次のページが存在するか（`hasNext`）を判定するため、1 行余分に取得しています。

### 複数カラムのカーソル条件 {#multi-column-cursor-conditions}

複数カラムのカーソルは複合 `OR` 条件を生成します。これはカラムのソート方向に関わらず、すべてのダイアレクトで同じ SQL 形式になります。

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

`ORDER BY` に一致する複数カラムインデックスを作成しておけば、ページがどれだけ深くなってもこれらの複合条件の効率は維持されます。

### MySQL と SQLite {#mysql-and-sqlite}

MySQL と SQLite は標準の `LIMIT/OFFSET` 構文を使用します。

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

いずれも標準の `WHERE` 句によるカーソルページネーションをサポートしています。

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

### ダイアレクトの指定 {#specifying-the-dialect}

SQL の生成を制御するのは `dialect` オプションです。`paginate` と `paginateCursor` は Kysely インスタンスの中身を検査しません。省略した場合は標準の `LIMIT/OFFSET` SQL が出力され、PostgreSQL、MySQL、SQLite でそのまま動作します。例外は MSSQL であり、明示的に `dialect: 'mssql'` を渡さないとサーバー側で SQL エラーになります。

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

実行時にダイアレクトを判別したい場合（マルチデータベース対応コードなど）は、`@kysera/core` の `detectDialect` を使用してください。

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## データベースの最適化 {#database-optimization}

### カーソルページネーション用のインデックス {#indexes-for-cursor-pagination}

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

### 部分インデックス {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## カーソルのセキュリティ {#cursor-security}

署名と暗号化によってカーソルの改ざんを防止します。

### カーソルのセキュリティが重要な理由 {#why-cursor-security-matters}

カーソルは Base64 エンコードされた値であり、クライアント側でデコードおよび改変が可能です。保護を行わない場合、悪意のあるユーザーによって次のような行為が行われるおそれがあります。

- カーソル値を改ざんして権限のないデータにアクセスする
- 結果セット内の任意の位置へスキップする
- ページネーションの上限を回避する
- 自身の権限スコープ外のデータにアクセスする

### HMAC 署名（推奨） {#hmac-signing-recommended}

HMAC でカーソルに署名し、改ざんを検知します。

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

**改ざんされたカーソルは `BadRequestError` をスローします:**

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

### AES-256-GCM 暗号化（最高レベルのセキュリティ） {#aes-256-gcm-encryption-maximum-security}

カーソルを暗号化して内容を完全に隠蔽します。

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

**暗号化のメリット:**

- クライアントからカーソルをデコードできない
- ページネーションの状態を完全に隠蔽できる
- 情報漏洩を防止できる
- HMAC 署名による改ざん検知も引き続き機能する

**パフォーマンスの考慮事項:**

| 方式 | 速度 | セキュリティ | カーソルサイズ |
| --- | --- | --- | --- |
| セキュリティなし | 最速 | なし | 最小 |
| HMAC 署名 | 高速 | 高 | +64 bytes |
| AES-256-GCM | 良好 | 最高 | +128 bytes |

### セキュリティを組み込んだ API 実装 {#api-implementation-with-security}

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

### シークレットキーの管理 {#secret-key-management}

**ベストプラクティス:**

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

**安全なシークレットの生成:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**環境変数への追加:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### アルゴリズムの選択 {#algorithm-selection}

セキュリティ要件に応じて HMAC アルゴリズムを選択します。

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### 署名なしカーソルからの移行 {#migration-from-unsigned-cursors}

切り替え時に旧カーソルを失効させてください。クライアントにはページネーションを最初からやり直すよう求め、シークレットはサーバー側で保管します。無効な署名は拒否してください。検証なしで再試行すると、整合性チェックが黙って無効化されてしまいます。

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

## ベストプラクティス {#best-practices}

### 1. 常にタイブレーカーを含める {#1-always-include-tie-breaker}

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

### 2. 最大ページサイズを制限する {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. 大規模データセットにはカーソルを使用する {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. 総件数をキャッシュする {#4-cache-total-count}

この件数はテナント内で公開される値となります。キャッシュキーにはすべての可視性制約を含め、長時間稼働するプロセスではキャッシュサイズに上限を設け、厳密な鮮度が求められる場合は書き込み時にキャッシュを無効化してください。

オフセットページネーションでは、総件数の取得クエリが高コストになる場合があります。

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

### 5. 遅延ページネーション（Deferred Pagination）を検討する {#5-consider-deferred-pagination}

複雑なクエリの場合は、先に ID のみを取得します。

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
