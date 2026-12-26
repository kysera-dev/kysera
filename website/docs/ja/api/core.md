---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "コアユーティリティパッケージ API リファレンス"
slug: "/ja/docs/api/core"
locale: "ja"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Kysely を用いたデータベース操作のための最小限のコアユーティリティです。

**バージョン:** 0.10.7

## インストール {#installation}

```bash
npm install @kysera/core
```

## 概要 {#overview}

**依存関係:** `@kysera/executor`（ランタイム依存関係として宣言されていますが、型のインポートにのみ使用され、ランタイムのコードパスは追加されません）（peer: kysely >=0.29.0）
**対応データベース:** PostgreSQL, MySQL, SQLite, MSSQL

## エクスポート {#exports}

```typescript
// Error handling
export * from './errors'
export * from './error-codes'

// Pagination
export * from './pagination'

// Query Helpers
export * from './helpers'

// Types and Logger
export * from './types'
export * from './logger'

// Cursor Security (only the type is re-exported from main entry)
export type { CursorSecurityOptions } from './cursor-crypto'
// Functions available via '@kysera/core/cursor-crypto' subpath import

// Dialect Detection
export * from './dialect-detection'

// Plugin Base Utilities
export * from './plugin-base'

// Version
export * from './version'
```

:::info{title="別パッケージへ移行されたモジュール"}
以下のモジュールは、ツリーシェイキングの向上と関心事の分離のため、専用パッケージへ移行されました。

- **デバッグユーティリティ** → [`@kysera/debug`](/ja/docs/api/debug)
- **ヘルスチェック、リトライ、サーキットブレーカー、シャットダウン** → [`@kysera/infra`](/ja/docs/api/infra)
- **テストユーティリティ** → [`@kysera/testing`](/ja/docs/api/testing)
  :::

## モジュール {#modules}

### [エラー](/ja/docs/api/core/errors) {#errors}

型付きエラーを備えたマルチデータベース対応のエラー解析です。

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

統一されたエラーコード体系もインポートできます。

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - すべての統一エラーコードを含む定数オブジェクト（`DB_*`、`VALIDATION_*`、`RESOURCE_*`、`MIGRATION_*`、`PLUGIN_*` など）
- `ErrorCode` - すべてのコード文字列のユニオン型
- `isValidErrorCode(code)` - 未知の文字列に対する型ガード
- `getErrorCategory(code)` - コードのカテゴリプレフィックスを返します（例: `'DB'`、`'VALIDATION'`。プレフィックスがない場合は `'UNKNOWN'`）

### [ページネーション](/ja/docs/api/core/pagination) {#pagination}

設定可能な上限を備えたオフセットベースおよびカーソルベースのページネーションです。

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(query, { page: 1, limit: 20 })

// Cursor pagination
const result = await paginateCursor(query, {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20
})
```

**ページネーションの上限**（内部定数 — 自動的に適用され、エクスポートされません）:
- 最大ページ番号: 1,000,000
- 1ページあたりの最大件数: 10,000
- デフォルトの上限: 20件
- `limit: 0` は特殊なケースとして扱われ、行は取得されません（`data: []`）。`paginate()` は COUNT クエリを引き続き実行し、`totalPages: 0` を返します
- これらの上限により、過剰なデータベース負荷やメモリ使用を防止します

### クエリヘルパー {#query-helpers}

一般的なクエリパターン向けの軽量なユーティリティ関数です。

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Lightweight offset pagination (without COUNT(*))
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Date range filtering
const posts = await applyDateRange(db.selectFrom('posts').selectAll(), 'created_at', {
  from: new Date('2024-01-01'),
  to: new Date('2024-12-31')
}).execute()

// Combine helpers for paginated date-filtered results
const analytics = await applyOffset(
  applyDateRange(db.selectFrom('events').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: startDate,
    to: endDate
  }),
  { limit: 100, offset: 0 }
).execute()
```

### [ロガー](/ja/docs/api/core/logger) {#logger}

設定可能なロギングインターフェースです。

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### カーソルセキュリティ {#cursor-security}

HMAC 署名と AES-256-GCM 暗号化によってページネーションカーソルを保護するための暗号関数です。

:::caution{title="シークレット長の要件"}
すべてのカーソル暗号関数は、シークレットが32文字未満の場合に**例外をスロー**します。強力なシークレットを生成し（例: `openssl rand -hex 32`）、設定を通じて指定してください。
:::

```typescript
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'

// Secret must be at least 32 characters (throws otherwise)
const secret = process.env.CURSOR_SECRET! // e.g. 64 hex chars from `openssl rand -hex 32`

// Sign a cursor with HMAC
const signed = signCursor(cursor, secret)

// Verify and extract cursor
const original = verifyCursor(signed, secret)

// Encrypt cursor with AES-256-GCM
const encrypted = encryptCursor(cursor, secret)

// Decrypt cursor
const decrypted = decryptCursor(encrypted, secret)
```

**エクスポート:**
- `signCursor(cursor, secret, algorithm?)` - HMAC でカーソルに署名します
- `verifyCursor(signedCursor, secret, algorithm?)` - カーソルを検証して抽出します
- `encryptCursor(cursor, secret)` - AES-256-GCM でカーソルを暗号化します
- `decryptCursor(encryptedCursor, secret)` - カーソルを復号します
- `CursorSecurityOptions` - セキュリティオプションの型

**CursorSecurityOptions**（`paginateCursor` の `security` オプションで指定）:

```typescript
interface CursorSecurityOptions {
  /** Secret key for signing/encryption - MUST be at least 32 characters (functions throw otherwise) */
  secret: string
  /** Enable AES-256-GCM encryption in addition to HMAC signing (default: false) */
  encrypt?: boolean
  /** HMAC algorithm for signing (default: 'sha256') */
  algorithm?: 'sha256' | 'sha384' | 'sha512'
}
```

### ダイアレクト検出 {#dialect-detection}

Kysely インスタンスからデータベースダイアレクトを自動検出します。

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**エクスポート:**
- `detectDialect(executor)` - Kysely インスタンスからデータベースダイアレクトを検出します
- `Dialect` - サポートされているダイアレクトの型

### バージョン {#version}

パッケージのバージョン情報です。

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**エクスポート:**
- `VERSION` - 現在のパッケージバージョン定数

## 型 {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

素の Kysely インスタンスやトランザクションだけでなく、プラグイン対応エグゼキューターも受け入れるべき関数のための正しいパラメータ型です。（`@kysera/executor` の）`KyseraExecutor` が渡される可能性がある場合は、常に `Executor<DB>` の代わりにこちらを使用してください。

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### 共通インターフェース {#common-interfaces}

```typescript
interface Timestamps {
  created_at: Date
  updated_at?: Date
}

interface SoftDelete {
  deleted_at: Date | null
}

interface AuditFields {
  created_by?: number
  updated_by?: number
}
```

### ロガーインターフェース {#logger-interface}

```typescript
interface KyseraLogger {
  trace(message: string, ...args: unknown[]): void
  debug(message: string, ...args: unknown[]): void
  info(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  error(message: string, ...args: unknown[]): void
  fatal(message: string, ...args: unknown[]): void
}
```

### クエリヘルパーインターフェース {#query-helper-interfaces}

```typescript
interface OffsetOptions {
  /** Maximum rows to return (max: 100). No default - omitting it applies no LIMIT */
  limit?: number
  /** Rows to skip (default: 0) */
  offset?: number
  /** Database dialect - lets the SQLite OFFSET workaround be skipped for other databases */
  dialect?: Dialect
}

interface DateRangeOptions {
  /** Start of date range (inclusive) */
  from?: Date
  /** End of date range (inclusive) */
  to?: Date
}
```

## クエリヘルパー API {#query-helpers-api}

### applyOffset {#applyoffset}

総件数をカウントせずにクエリへ limit/offset を適用します。`paginate()` の軽量な代替手段です。

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**特徴:**

- COUNT(\*) クエリなし（大きなテーブルでは `paginate()` より約50%高速）
- デフォルトの limit なし — `limit` を省略するとクエリは無制限になり、指定された場合は 1〜100 の範囲にクランプされます（意図しない大規模クエリを防止）
- offset は非負である必要があります
- SQLite 互換: SQLite では OFFSET に LIMIT が必須なため、`limit` なしで `offset` が使用された場合は大きな LIMIT が自動的に追加されます。このワークアラウンドはダイアレクトが不明な場合にも適用されます（安全なデフォルト） — SQLite 以外であることがわかっているデータベースでは `dialect` を渡してスキップしてください

**ユースケース:** 無限スクロール、「もっと見る」ボタン、総件数を必要としないシンプルな一覧表示。

### formatTimestampForDb {#formattimestampfordb}

`Date` をデータベース互換のタイムスタンプ文字列としてフォーマットします。

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**ダイアレクト固有の出力:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — これらのデータベースは DATETIME/TIMESTAMP カラムで ISO 8601 の `T` 区切り文字および `Z` サフィックスを受け付けません
- `postgres` / `sqlite`（およびデフォルト）: ISO 8601（`YYYY-MM-DDTHH:MM:SS.mmmZ`）

**例:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

タイムスタンプを手動で書き込む際は、ダイアレクト間で形式が正しく保たれるように、`new Date().toISOString()` の代わりにこちらを使用してください。

### applyDateRange {#applydaterange}

クエリに日付範囲フィルターを適用します。

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**特徴:**

- 両方の境界を含む（`>=` および `<=`）
- Date オブジェクトを処理（ISO 文字列に変換）
- `from` も `to` も指定されない場合はクエリを変更せずに返します

### executeCount {#executecount}

カウントクエリを実行し、数値の結果を返します。

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**例:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

グループ化されたカウントクエリを実行し、グループごとの件数を返します。

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**例:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

`id` カラムを昇順で使用するシンプルなカーソルベースのページネーションです。`paginateCursor` の便利なラッパーです。

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**例:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## プラグインベースユーティリティ {#plugin-base-utilities}

`@kysera/core` は、Kysera プラグインを作成するための基本抽象を提供し、ボイラープレートを削減してプラグインエコシステム全体で一貫した動作を保証します。

### BasePluginOptions {#basepluginoptions}

すべての Kysera プラグインで共有される共通オプションです。

```typescript
import type { BasePluginOptions, BasePluginOptionsWithPrimaryKey } from '@kysera/core'

// Define plugin-specific options by extending base options
interface MyPluginOptions extends BasePluginOptions {
  customOption: string
  anotherOption?: number
}

// With primary key support
interface AuditPluginOptions extends BasePluginOptionsWithPrimaryKey {
  auditTable?: string
  captureOldValues?: boolean
}
```

**BasePluginOptions インターフェース:**

```typescript
interface BasePluginOptions extends TableFilterConfig {
  /** Logger for plugin operations. @default silentLogger */
  logger?: KyseraLogger
  /** Tables to apply plugin to (whitelist) */
  tables?: string[]
  /** Tables to exclude from plugin processing */
  excludeTables?: string[]
}

interface BasePluginOptionsWithPrimaryKey extends BasePluginOptions {
  /** Primary key column name. @default 'id' */
  primaryKeyColumn?: string
}
```

### createPluginConfig() {#createpluginconfig}

デフォルト値が適用された解決済みのプラグイン設定を作成します。

```typescript standalone
import { createPluginConfig, type BasePluginOptionsWithPrimaryKey } from '@kysera/core'
import { softDeletePlugin } from '@kysera/soft-delete'

interface SoftDeleteOptions extends BasePluginOptionsWithPrimaryKey {
  deletedAtColumn?: string
}

function configureSoftDelete(options: SoftDeleteOptions = {}) {
  const config = createPluginConfig('soft-delete', options)
  config.logger.debug('Initializing soft-delete plugin')
  // Keep the resolved table selection and primary key (default: id).
  return softDeletePlugin({ ...options, primaryKeyColumn: config.primaryKeyColumn })
}
```

**戻り値:**

```typescript
interface ResolvedPluginConfig {
  readonly name: string
  readonly logger: KyseraLogger
  readonly tables: string[] | undefined
  readonly excludeTables: string[]
  readonly primaryKeyColumn: string
}
```

### shouldApplyToTable() {#shouldapplytotable}

ホワイトリスト／ブラックリスト設定に従って、プラグインが指定されたテーブルを処理すべきかどうかを確認します。カスタムプラグインでテーブルフィルタリングを手書きする代わりにこちらを使用してください。

<!-- doc-snippet: skip -->
```typescript
function shouldApplyToTable(tableName: string, config: TableFilterConfig): boolean

interface TableFilterConfig {
  /** Tables to apply to (whitelist). When non-empty, takes precedence over excludeTables */
  tables?: string[]
  /** Tables to exclude (blacklist). Only consulted when no whitelist is set */
  excludeTables?: string[]
}
```

**ルール:** 空でない `tables` ホワイトリストが優先されます（リストに含まれるテーブルのみが一致し、`excludeTables` は無視されます）。それ以外の場合、空でない `excludeTables` ブラックリストがそのエントリを除外します。どちらも設定されていない（または空配列の）場合は、すべてのテーブルが一致します。

**例:**

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { shouldApplyToTable, type TableFilterConfig } from '@kysera/core'

const config: TableFilterConfig = { excludeTables: ['migrations', 'audit_logs'] }

shouldApplyToTable('users', config)      // true
shouldApplyToTable('migrations', config) // false

const logPlugin: Plugin = {
  name: 'query-log',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (shouldApplyToTable(context.table, config)) console.log(context.operation, context.table)
    return qb
  }
}
```

`BasePluginOptions` は `TableFilterConfig` を拡張しているため、`createPluginConfig()` で生成された設定オブジェクトをそのまま渡すことができます。

### createPluginMetadata() {#createpluginmetadata}

オプションのデフォルト値を使用してプラグインメタデータを作成します。

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**戻り値:**

```typescript
interface PluginMetadata {
  name: string
  version: string
  dependencies?: readonly string[]
  priority?: number
  conflictsWith?: readonly string[]
}
```

### PLUGIN_PRIORITIES {#plugin_priorities}

各種プラグインタイプ向けの推奨優先度値です。値が大きいほど先に実行されます。

```typescript standalone
import { PLUGIN_PRIORITIES, type PluginPriority } from '@kysera/core'

const priorities = {
  CONTEXT: 1100,   // Schema routing, request scoping - run before security
  SECURITY: 1000,  // RLS, auth filters - run first among enforcement tiers
  FILTER: 500,     // Soft delete, tenant isolation
  TRANSFORM: 100,  // Timestamps, data transformation
  AUDIT: 50,       // Audit logging, change tracking
  DEFAULT: 0,      // Default priority
  DEBUG: -100      // Query logging, profiling - run last
} satisfies Record<keyof typeof PLUGIN_PRIORITIES, PluginPriority>
```

**実行順序:**

1. **CONTEXT (1100)** - スキーマルーティング、リクエストスコーピング（例: `@kysera/executor` の `schemaPlugin`） — セキュリティプラグインが解決済みコンテキスト（`metadata.__resolvedSchema` など）を読み取れるように、セキュリティより先に実行されます
2. **SECURITY (1000)** - RLS、認証フィルター
3. **FILTER (500)** - 論理削除、テナント分離
4. **TRANSFORM (100)** - タイムスタンプ、データ変換
5. **AUDIT (50)** - 監査ログ、変更追跡
6. **DEFAULT (0)** - 明示的な優先度を持たないプラグイン
7. **DEBUG (-100)** - クエリロギング、プロファイリング

**例:**

```typescript standalone
import { PLUGIN_PRIORITIES, createPluginMetadata } from '@kysera/core'

// Security plugin - runs first
const rlsMetadata = createPluginMetadata('rls', '1.0.0', {
  priority: PLUGIN_PRIORITIES.SECURITY
})

// Audit plugin - runs after transforms
const auditMetadata = createPluginMetadata('audit', '1.0.0', {
  priority: PLUGIN_PRIORITIES.AUDIT
})
```

## マイグレーションガイド {#migration-guide}

これらのユーティリティが `@kysera/core` に含まれていた以前のバージョンからアップグレードする場合は、次のように移行してください。

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
