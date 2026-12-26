---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "監査ログプラグイン API リファレンス"
slug: "/ja/docs/api/audit"
locale: "ja"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Kysera 向け監査ログプラグイン - 包括的な監査ログ記録により、すべてのデータベース変更を自動的に追跡します。

## インストール {#installation}

```bash
npm install @kysera/audit
```

## 概要 {#overview}

| 項目 | 値 |
| --------------------- | --------------------------------------------------------------------------------- |
| **バンドルサイズ** | ~8 KB (minified) |
| **依存パッケージ** | @kysera/core |
| **ピア依存パッケージ** | @kysera/executor, kysely >=0.29.0, @kysera/repository (任意), zod (任意) |

## エクスポート {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { auditPlugin } from './index'

// Deprecated aliases — each simply calls auditPlugin(), which auto-detects the dialect
/** @deprecated Use auditPlugin() instead */
export { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite }

// Types
export type {
  AuditOptions,
  AuditLogEntry,
  AuditFilters,
  AuditRepositoryExtensions,
  ParsedAuditLogEntry,
  AuditPaginationOptions,
  AuditTimestamp
}

// Schema (optional, requires Zod)
export { AuditOptionsSchema, type AuditOptionsSchemaType } from './schema'
```

| エクスポート | 用途 |
| --- | --- |
| `AuditTimestamp` | 監査タイムスタンプは `Date` または文字列を指定できます |

## auditPlugin {#auditplugin}

監査ログプラグインのインスタンスを作成します。

<!-- doc-snippet: skip -->
```typescript
function auditPlugin(options?: AuditOptions): Plugin
```

### AuditOptions {#auditoptions}

```typescript
interface AuditOptions {
  /**
   * Name of the audit log table
   * @default 'audit_logs'
   */
  auditTable?: string

  /**
   * Name of the primary key column in tracked tables
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Capture old values on UPDATE/DELETE
   * The pre-mutation fetch reads the row via the raw db (v0.10+) and goes
   * through @kysera/core's per-operation row cache, so it is shared with
   * other plugins guarding the same call (e.g. RLS's policy fetch) — one
   * SELECT per operation instead of one per plugin
   * @default true
   */
  captureOldValues?: boolean

  /**
   * Capture new values on INSERT/UPDATE
   * @default true
   */
  captureNewValues?: boolean

  /**
   * Skip audit for system operations (migrations, seeds)
   * @default false
   */
  skipSystemOperations?: boolean

  /**
   * List of tables to audit (whitelist)
   * If not specified, all tables except excludeTables will be audited
   */
  tables?: string[]

  /**
   * List of tables to exclude from auditing (blacklist)
   */
  excludeTables?: string[]

  /**
   * Function to get the current user ID
   */
  getUserId?: () => string | null

  /**
   * Function to get the timestamp for audit entries.
   * By default the plugin stores formatTimestampForDb(new Date(), dialect) —
   * ISO 8601 for PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL.
   * A returned Date is formatted the same way; a returned string is stored as-is.
   */
  getTimestamp?: () => Date | string

  /**
   * Function to get additional metadata for audit entries
   */
  metadata?: () => Record<string, unknown>

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### 設定例 {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { auditPlugin } from '@kysera/audit'

// Basic setup
const plugin = auditPlugin({
  getUserId: () => currentUser?.id
})

// Full setup with metadata
const plugin = auditPlugin({
  getUserId: () => currentUser?.id,
  captureOldValues: true,
  captureNewValues: true,
  metadata: () => ({
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
    sessionId: session?.id
  }),
  excludeTables: ['sessions', 'audit_logs']
})

// UUID primary keys
const plugin = auditPlugin({
  primaryKeyColumn: 'uuid',
  getUserId: () => currentUser?.uuid
})

// Only specific tables
const plugin = auditPlugin({
  tables: ['users', 'orders', 'payments'],
  getUserId: () => currentUser?.id
})

// Custom audit table name
const plugin = auditPlugin({
  auditTable: 'change_history',
  getUserId: () => currentUser?.id
})
```

## リポジトリメソッド {#repository-methods}

監査プラグインによってリポジトリが拡張されると、以下のメソッドが追加されます。

### AuditRepositoryExtensions インターフェース {#auditrepositoryextensions-interface}

```typescript
interface AuditRepositoryExtensions<T> {
  /**
   * Get change history for an entity
   * Returns parsed entries with old_values/new_values as objects
   */
  getAuditHistory(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Alias for getAuditHistory
   */
  getAuditLogs(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Get a specific audit log entry by ID (raw, unparsed)
   */
  getAuditLog(auditId: number): Promise<AuditLogEntry | null>

  /**
   * Get all audit logs for this table with optional filters
   * Returns parsed entries with old_values/new_values as objects
   */
  getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>

  /**
   * Get all changes made by a specific user
   * Returns parsed entries with old_values/new_values as objects
   */
  getUserChanges(
    userId: string,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Restore entity to a previous state from an audit log
   */
  restoreFromAudit(auditId: number): Promise<T>
}
```

### getAuditHistory {#getaudithistory}

特定のエンティティの変更履歴を取得します。

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**パラメータ:**

- `entityId` - エンティティの主キー
- `options.limit` - 取得するエントリの最大数
- `options.offset` - スキップするエントリ数

**戻り値:** パースされた監査ログエントリの配列（新しい順）。`old_values`、`new_values`、`metadata` フィールドは、JSON テキストまたはドライバーによってデコードされたオブジェクトを受け付けます。

**例:**

<!-- doc-snippet: skip -->
```typescript
// Get full history
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Access changes - values are already parsed (no JSON.parse needed)
history.forEach(entry => {
  console.log(`${entry.operation} by ${entry.changed_by} at ${entry.changed_at}`)
  if (entry.old_values) {
    console.log('Before:', entry.old_values) // Already an object
  }
  if (entry.new_values) {
    console.log('After:', entry.new_values) // Already an object
  }
})
```

### getAuditLogs {#getauditlogs}

`getAuditHistory` のエイリアスです。

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

特定の監査ログエントリを取得します。

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**パラメータ:**

- `auditId` - 監査ログエントリの ID

**戻り値:** 監査ログエントリ、または `null`

**例:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

オプションのフィルターを指定して、テーブルのすべての監査ログを取得します。

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**パラメータ:**

- `filters` - クエリ用のオプションフィルター

**戻り値:** フィルターに一致する、パースされた監査ログエントリの配列

**例:**

```typescript
// Get all audit logs for the users table
const allLogs = await userRepo.getTableAuditLogs()

// Filter by operation type
const insertLogs = await userRepo.getTableAuditLogs({
  operation: 'INSERT'
})

// Filter by date range
const recentLogs = await userRepo.getTableAuditLogs({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-01-31')
})

// Filter by user
const userLogs = await userRepo.getTableAuditLogs({
  userId: 'user-123'
})

// Combine multiple filters with pagination
const filteredLogs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  userId: 'admin',
  limit: 50,
  offset: 0
})
```

### getUserChanges {#getuserchanges}

このテーブル全体で特定のユーザーが行ったすべての変更を取得します。

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**パラメータ:**

- `userId` - 変更履歴を取得するユーザーの ID（文字列）
- `options.limit` - 取得するエントリの最大数
- `options.offset` - スキップするエントリ数

**戻り値:** 対象ユーザーの、パースされた監査ログエントリの配列

**例:**

```typescript
// Get all changes made by a specific user
const userChanges = await userRepo.getUserChanges('admin-user-id')

// With pagination
const recentChanges = await userRepo.getUserChanges('admin-user-id', {
  limit: 20,
  offset: 0
})

// Review what a user changed
userChanges.forEach(entry => {
  console.log(`${entry.operation} on entity ${entry.entity_id}`)
  console.log(`At: ${entry.changed_at}`)
})
```

### restoreFromAudit {#restorefromaudit}

監査ログエントリからエンティティを以前の状態に復元します。

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**パラメータ:**

- `auditId` - 復元元となる監査ログエントリの ID

**戻り値:** 復元されたエンティティ

**操作種別ごとの動作:**

- `UPDATE` エントリ — エンティティをエントリの `old_values` の状態に更新し、変更を元に戻します。監査対象の更新後にその行が論理削除（ソフトデリート）されていた場合でも動作します。復元は監査対象の `update()` を通じて実行されるため、復元操作に対しても新しい監査エントリが記録されます。
- `DELETE` エントリ — 監査対象の `create()` を介して `old_values` からエンティティを再作成し、新しい `INSERT` エントリを記録します。
- `INSERT` エントリ — 復元できません（エンティティはすでに存在します）。`AuditRestoreError` をスローします。

**スローされるエラー:**

- `NotFoundError` — 指定された ID の監査ログエントリが存在しない場合
- `AuditMissingValuesError` — エントリに `old_values` がない（またはパースできない）場合
- `AuditRestoreError` — `INSERT` エントリの場合、`old_values` に主キーが欠落している場合、またはリポジトリに必要な `create`/`update` メソッドがない場合

これら 3 つのエラークラスはすべて `@kysera/core` からエクスポートされています。

**例:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

監査ログエントリの構造です。

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: string | null // JSON string
  new_values: string | null // JSON string
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON string
}
```

`operation` はプレーンな `string` として型付けされています（エクスポートされた `AuditOperation` 型はありません）。プラグインは慣例的な値として `'INSERT'`、`'UPDATE'`、`'DELETE'` を書き込みます。

## AuditFilters {#auditfilters}

監査ログをクエリするためのフィルターです。

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type ('INSERT', 'UPDATE', 'DELETE') */
  operation?: string
  /** Filter by user who made the change */
  userId?: string
  /** Filter changes from this date - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter changes until this date - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of entries to return */
  limit?: number
  /** Number of entries to skip */
  offset?: number
}
```

### ParsedAuditLogEntry {#parsedauditlogentry}

クエリメソッド（`getAuditHistory`、`getAuditLogs`、`getTableAuditLogs`、`getUserChanges`）は `ParsedAuditLogEntry[]` を返します。ドライバーが JSON テキストを返したかデコード済みオブジェクトを返したかにかかわらず、`old_values`、`new_values`、`metadata` はオブジェクトまたは `null` になります。

```typescript
interface ParsedAuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: Record<string, unknown> | null  // Parsed from JSON
  new_values: Record<string, unknown> | null  // Parsed from JSON
  changed_by: string | null
  changed_at: Date | string
  metadata: Record<string, unknown> | null    // Parsed from JSON
}
```

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'

async function compareValues(repo: AuditRepositoryExtensions, userId: number) {
  const history = await repo.getAuditHistory(userId)
  // Values are already parsed. Never log private row contents.
  return history.map(entry => ({ before: entry.old_values, after: entry.new_values }))
}
```

**注記** — `getAuditLog(auditId)` は生の行をそのまま返します。`AuditLogEntry` 型はデフォルトのテキストカラムを記述していますが、ドライバーによってはネイティブ JSON カラムに対してオブジェクトを返す場合があります。一貫したパース済みの値を得るには、履歴取得メソッドを使用してください。

### BigInt と Date のシリアライズ {#bigint-and-date-serialization}

`old_values` と `new_values` は JSON として保存されます。JSON がネイティブに表現できない値はタグ付き形式で書き込まれ、`restoreFromAudit()` によって透過的に復元されます。

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

復元時には、タグ付きの Date は `Date` オブジェクトとして、タグ付きの BigInt は `bigint` 値として戻ります。そのため、文字列への劣化（`Date`）やシリアライズ時のエラー送出（`BigInt`）が発生しません。

## 自動監査ログ記録 {#automatic-audit-logging}

プラグインは INSERT、UPDATE、DELETE 操作の変更を自動的に記録します。

### INSERT 時 {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### UPDATE 時 {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### DELETE 時 {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## 仕組み {#how-it-works}

このプラグインには **クエリインターセプターがなく**、すべて `extendRepository()` フックを通じて動作します。リポジトリが作成されると、プラグインはそのミューテーションメソッド（`create`、`update`、`delete`、それらの一括操作バリアント、および存在する場合は論理削除メソッド）をラップし、各呼び出しで変更前後の値をキャプチャして監査エントリを書き込みます。

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async update(id, input) {
      const oldValues = await repo.findById(id) // capture old values
      const result = await originalUpdate(id, input)
      await insertAuditEntry({
        operation: 'UPDATE',
        old_values: oldValues,
        new_values: result
      })
      return result
    }
    // create/delete/bulk methods are wrapped the same way
  }
}
```

プラグインはクエリをインターセプトするのではなくリポジトリメソッドをラップするため、エグゼキューターや DAL を直接経由したミューテーション（`executor.updateTable(...)` や生の Kysely クエリなど）は監査**されません**。監査されるのはリポジトリメソッドのみです。

## プラグインコンテナでの使用 {#usage-with-plugin-container}

```typescript standalone
import { createORM } from '@kysera/repository'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function auditChanges(db: Kysely<Database>, actor: () => string | null) {
  const orm = await createORM<Database>(db, [
    auditPlugin({ getUserId: actor, captureOldValues: true, captureNewValues: true })
  ])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  const users = base as typeof base & AuditRepositoryExtensions<Database['users']>
  const created = await users.create({ email: 'john@example.com', name: 'John' })
  await users.update(created.id, { name: 'John Smith' })
  await users.delete(created.id)
  return users.getAuditHistory(created.id)
}
```

## データベース固有のプラグイン（非推奨） {#database-specific-plugins-deprecated}

:::warning{title="非推奨"}
v0.8.7 以降、`auditPlugin()` は方言を自動的に検出し、タイムスタンプを正しくフォーマットします。すべてのデータベースで `auditPlugin()` を使用してください。`auditPluginPostgreSQL`、`auditPluginMySQL`、`auditPluginSQLite` は単に `auditPlugin()` を呼び出すだけの薄いエイリアスであり、固有の方言別動作は含まれていません。
:::

```typescript
// Recommended: works with all databases
import { auditPlugin } from '@kysera/audit'

// @deprecated — aliases of auditPlugin(), kept for backwards compatibility
import { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite } from '@kysera/audit'

const orm = await createORM(db, [
  auditPluginPostgreSQL({
    getUserId: () => currentUser?.id
  })
])
```

## データベーススキーマ {#database-schema}

:::info{title="自動テーブル作成"}
`onInit` 時に、プラグインは `auditTable`（デフォルトは `audit_logs`）を確認します。既存のテーブルは変更されません。テーブルが存在しない場合は、自動生成の整数主キー（PostgreSQL では `GENERATED BY DEFAULT AS IDENTITY`、MySQL では `AUTO_INCREMENT`）と、監査フィールド用の `TEXT` カラムを作成します。セカンダリインデックスは作成されません。

MySQL では、**トランザクションを開始する前に**データベース上でプラグインを初期化するか、マイグレーションでテーブルを作成してください。MySQL の DDL は保留中の書き込みを暗黙的にコミットします。トランザクション内での初期化では、存在しないテーブルの作成は拒否され、既存のテーブルのみが受け入れられます。
:::

ネイティブ JSON カラムやインデックスを使用する場合は、以下のオプションのマイグレーションスキーマのいずれかを使用してください。アプリケーションで別の `audit_logs` スキーマをすでに使用している場合は、異なる `auditTable` 名を選択してください。

```sql
-- PostgreSQL
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSONB,
  new_values JSONB,
  changed_by VARCHAR(255),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSONB
);

-- Indexes for common queries
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at);

-- MySQL
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSON,
  new_values JSON,
  changed_by VARCHAR(255),
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSON
);

-- SQLite
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  old_values TEXT,
  new_values TEXT,
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata TEXT
);
```

## トランザクションサポート {#transaction-support}

監査ログはトランザクションに対応しています。

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### アトミックな監査エントリ（v0.9） {#atomic-audit-entries-v09}

v0.9 以降、**ルートエグゼキューター**（トランザクション外）でのミューテーションは暗黙のトランザクション経由で再ディスパッチされるため、ミューテーションとその監査エントリは一緒にコミットまたはロールバックされます。リポジトリをトランザクションに再バインドできない場合（例: `withTransaction` を持たないカスタムリポジトリ形状）、プラグインはベストエフォートの逐次書き込みにフォールバックします（ミューテーションが先にコミットされ、その後に監査エントリが書き込まれます）。明示的なトランザクション内では、両方の書き込みがそのトランザクションに参加し、呼び出し元がアトミック性を制御します。

## 一括操作の最適化 {#bulk-operation-optimization}

監査プラグインは一括操作を最適化します。

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])

// Execution:
// 1 query to fetch old values (SELECT ... WHERE id IN (1, 2, 3))
// 1 query to update
// 1 query to insert audit logs (bulk insert)
```

## TypeScript 型 {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

このパッケージは `AuditRepository` 型をエクスポートしていません。代わりに、`AuditRepositoryExtensions<T>` インターフェースをリポジトリ型と合成してください。

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'
import type { Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

type User = Database['users']
type AuditedUserRepo = Repository<User, Database> & AuditRepositoryExtensions<User>

function getHistory(users: AuditedUserRepo, id: number) {
  return users.getAuditHistory(id)
}
```

### AuditLogEntry {#auditlogentry-1}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string // 'INSERT' | 'UPDATE' | 'DELETE' by convention
  old_values: string | null
  new_values: string | null
  changed_by: string | null
  changed_at: string
  metadata: string | null
}
```

## ベストプラクティス {#best-practices}

### 1. 監査テーブルを監査対象から除外する {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. リクエストコンテキストを含める {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent'],
    requestId: request.id
  })
})
```

### 3. 大規模な監査テーブルをパーティショニングする {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');

CREATE TABLE audit_logs_2024_q2 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
```

### 4. 古い監査ログをアーカイブする {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. よく使われるクエリにインデックスを使用する {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## パフォーマンスに関する考慮事項 {#performance-considerations}

### メモリ管理 {#memory-management}

- 変更前後の値は操作ごとにキャプチャされます
- 不要な場合は `captureOldValues: false` を使用してください
- 不要な場合は `captureNewValues: false` を使用してください

### クエリの最適化 {#query-optimization}

- 一括操作では、変更前の値の取得に単一のクエリを使用します
- 監査エントリは一括挿入（バルクインサート）されます
- `(table_name, entity_id)` へのインデックスが不可欠です

### ストレージの増加 {#storage-growth}

- 監査ログは変更のたびに増加します
- アーカイブやパーティショニングを計画してください
- 古いエントリに対する TTL ポリシーを検討してください

## 他のプラグインとの組み合わせ {#combining-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Auto timestamps
  softDeletePlugin(), // Soft delete (audited)
  auditPlugin({
    // Comprehensive audit
    getUserId: () => currentUser?.id,
    excludeTables: ['audit_logs']
  })
])

// All plugins work together:
// - Soft delete creates audit entry
// - Timestamps are included in audit values
```

### ソフトデリート（論理削除）のカバレッジ {#soft-delete-coverage}

ソフトデリートプラグインを監査プラグインと併用してインストールすると、そのメソッドも監査対象になります。

- `softDelete()` と `restore()`（および `softDeleteMany()` / `restoreMany()`）は `UPDATE` エントリとして記録されます — これらは `deleted_at` カラム上の状態遷移であるためです
- `hardDelete()` と `hardDeleteMany()` は `DELETE` エントリとして記録されます
- 変更前の値は `includeDeleted` スコープ付きのエグゼキューターを通じて取得されるため、対象行がすでに論理削除されている場合（例: 不可視行に対する `restore()` や `hardDelete()`）でもエントリは完全に記録されます

## スキーマバリデーション（オプション） {#schema-validation-optional}

監査プラグインは、設定のバリデーション用にオプションの Zod スキーマを提供しています。これは CLI ツール、設定ファイルのパース、ランタイムバリデーションに役立ちます。

:::info{title="個別エクスポート"}
Zod をオプションの依存関係として維持するため、スキーマは `@kysera/audit/schema` からエクスポートされています。メインの `@kysera/audit` エクスポートは Zod がインストールされていなくても動作します。
:::

### AuditOptionsSchema {#auditoptionsschema}

`AuditOptions` 設定をバリデーションするための Zod スキーマです。

```typescript standalone
import { AuditOptionsSchema } from '@kysera/audit/schema'

// Validate configuration
const result = AuditOptionsSchema.safeParse({
  auditTable: 'audit_logs',
  captureOldValues: true,
  captureNewValues: true,
  excludeTables: ['migrations', 'sessions']
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### スキーマフィールド {#schema-fields}

```typescript
const AuditOptionsSchema = z.object({
  auditTable: z.string().optional(),
  primaryKeyColumn: z.string().optional(),
  captureOldValues: z.boolean().optional(),
  captureNewValues: z.boolean().optional(),
  skipSystemOperations: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getUserId: z.function().optional(),
  getTimestamp: z.function().optional(),
  metadata: z.function().optional()
})
```

### 型推論 {#type-inference}

```typescript standalone
import { AuditOptionsSchema, type AuditOptionsSchemaType } from '@kysera/audit/schema'

// Type inferred from schema
type Options = AuditOptionsSchemaType

// Same as AuditOptions interface
const config: Options = {
  auditTable: 'change_history',
  captureOldValues: true
}
```

## 関連項目 {#see-also}

- [監査プラグインガイド](/ja/docs/plugins/audit)
- [@kysera/repository](/ja/docs/api/repository)
- [@kysera/soft-delete](/ja/docs/api/soft-delete)
