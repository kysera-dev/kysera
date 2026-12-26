---
title: "ページネーション"
description: "ページネーションユーティリティ API リファレンス"
slug: "/ja/docs/api/core/pagination"
locale: "ja"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# ページネーション {#pagination}

オフセットベースおよびカーソルベースのページネーションユーティリティです。

## paginate {#paginate}

クエリに対するオフセットベースのページネーションです。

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

### カウント戦略 {#count-strategies}

大きなテーブルでは、`total` を取得するための `COUNT(*)` がページデータ自体の取得よりも高コストになる場合があります。`count` オプションでカウント戦略を選択できます。

| モード | 挙動 |
| --- | --- |
| `'exact'`（デフォルト） | `COUNT(*)` を実行します。従来の動作と変わりません。 |
| `'none'` | カウントを完全にスキップします。`total`/`totalPages` は省略され、`hasNext` は `limit + 1` 行を取得することで判定されます。 |
| `'estimated'` | PostgreSQL 専用：カウントを実行する代わりに、クエリのベーステーブルに対するプランナー統計情報（`pg_class.reltuples`）を読み取ります。他のダイアレクト、単一テーブル以外の FROM 句、一度も ANALYZE されていないテーブル（`reltuples = -1`）、または推定クエリが失敗した場合は `'exact'` にフォールバックします。`hasNext` は引き続き `limit + 1` 件の取得によって判定されます。 |

`count` を指定した場合、実際に結果を生成するために使用された戦略が `pagination.countMode` として報告されます（`'estimated'` を指定してフォールバックした場合は `'exact'` になります）。

:::caution{title="推定件数はテーブル全体の統計情報です"}
`'estimated'` は、ANALYZE または autovacuum によって最後に観測されたベーステーブルの行数を反映したものであり、`WHERE` 句や `JOIN` 句は無視され、古い値の可能性もあります。UI 上の目安表示（「約 12,400 件」など）にのみ使用し、正確性が求められるロジックには決して使用しないでください。また、この統計情報はテーブル全体を対象としているため、行レベルセキュリティ（RLS）のもとでは呼び出し元に可視な行のみにスコープされません。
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

### 使用例 {#example}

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

大規模なデータセットを効率的に扱うためのカーソルベースのページネーションです。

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

:::tip{title="カーソルのセキュリティ"}
`security` オプションを使用すると、改ざん防止のためにカーソルへ HMAC 署名や AES-256-GCM 暗号化を有効にできます。詳細は [@kysera/core のカーソルセキュリティセクション](/ja/docs/api/core#cursor-security) を参照してください。
:::

### 使用例 {#example-1}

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

## カーソル形式 {#cursor-format}

カーソルは Base64 エンコードされます。

- **単一カラム:** `base64(column):base64(value)`
- **複数カラム:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## パフォーマンス比較 {#performance-comparison}

| 方式 | 時間計算量 | ユースケース |
| ------ | ------------------- | ----------------------------------- |
| オフセット | 後半ページで O(n) | 小規模データセット、ページ番号が必要な場合 |
| カーソル | インデックスありで O(log n) | 大規模データセット、無限スクロール |

### オフセットを使用すべきケース {#when-to-use-offset}

- ページ番号が必要な場合（例：「10 ページ中 3 ページ目」）
- 小〜中規模のデータセット（10,000 行未満）
- ランダムページアクセスが必要な場合

### カーソルを使用すべきケース {#when-to-use-cursor}

- 大規模なデータセット（10,000 行以上）
- 無限スクロール UI
- リアルタイムデータ（ページネーション中に挿入や削除が発生する場合）
- シーケンシャルアクセスのみの場合

## データベースの最適化 {#database-optimizations}

### 複数カラムのカーソル条件 {#multi-column-cursor-conditions}

複数カラムのカーソルは複合比較条件を生成し、すべてのダイアレクトで同じ形式になります。

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

各 ORDER BY カラムにつき 1 つの OR 分岐が追加されます。現在のカラムに対しては厳密な比較（`<` または `>`）、先行するすべてのカラムに対しては等価比較を行います。後述の適切な複合インデックスを作成することで、これらのルックアップを高速に保てます。

### インデックス作成 {#indexing}

カーソルページネーション用に複合インデックスを作成します。

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

昇順の `id` カラムを使用するシンプルなカーソルページネーションです。`paginateCursor` の便利なラッパーです。

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

内部的には `orderBy: [{ column: 'id', direction: 'asc' }]` を指定して `paginateCursor` を呼び出します。テーブルには `id` カラムが必要です。

## ベストプラクティス {#best-practices}

### 1. 必ずタイブレーカーを含める {#1-always-include-tie-breaker}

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

### 2. 適切なインデックスを作成する {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. 最大ページサイズを制限する {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## データベース固有の挙動 {#database-specific-behavior}

### サポートされているデータベース {#supported-databases}

Kysera のページネーションは PostgreSQL、MySQL、SQLite、および MSSQL をサポートしています。ダイアレクトは通常自動検出されますが、明示的に指定することもできます。

### MSSQL 固有の要件 {#mssql-specific-requirements}

MSSQL にはオフセットページネーションに関する固有の要件があります。

#### オフセットページネーション {#offset-pagination}

MSSQL では、オフセットページネーションを使用する際に `ORDER BY` 句が必須です。Kysera は `OFFSET/FETCH NEXT` 構文を使用します。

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

**重要:** MSSQL で `ORDER BY` 句を指定せずにオフセットページネーションを実行しようとすると、クエリは失敗します。

#### カーソルページネーション {#cursor-pagination}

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

### PostgreSQL {#postgresql}

PostgreSQL は標準の `LIMIT` 構文を使用します。複数カラムのカーソルは他のダイアレクトと同じ複合条件を生成します。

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

（`hasNext` を判定するために `limit: 20` に対して `LIMIT 21` で 1 行多く取得し、その余分な行は破棄されます。）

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

### 自動検出と明示的なダイアレクト指定 {#auto-detection-vs-explicit-dialect}

dialect パラメータは省略可能です。Kysera は通常 Kysely インスタンスからデータベースの種類を自動検出しますが、明示的に上書きすることもできます。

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
