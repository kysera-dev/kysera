---
title: "監査"
description: "Kysera の監査ログプラグイン"
slug: "/ja/docs/plugins/audit"
locale: "ja"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# 監査プラグイン {#audit-plugin}

包括的な監査ログによってデータベースの変更を自動的に追跡します。これは**リポジトリレベルのプラグイン**であり、`extendRepository()` を介してリポジトリの変更（ミューテーション）メソッドをラップすることで動作し、クエリインターセプターは持ちません。そのため、リポジトリ経由で実行された変更のみが監査対象となります。

## インストール {#installation}

```bash
npm install @kysera/audit
```

## 基本的な使い方 {#basic-usage}

### リポジトリパターンでの使用 {#with-repository-pattern}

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

### Executor への直接書き込みは監査されません {#direct-executor-writes-are-not-audited}

このプラグインには `interceptQuery` フックがないため、監査はリポジトリメソッドのラッパー内でのみ行われます。Executor に対して直接発行された書き込み（または DAL のミューテーションによる書き込み）は通常どおり実行されますが、**監査ログエントリは生成されません**。これはエラーにならず静かに処理され、監査証跡に行が記録されないだけとなります。

```typescript
import { createExecutor } from '@kysera/executor'
import { auditPlugin } from '@kysera/audit'

const executor = await createExecutor(db, [
  auditPlugin({
    getUserId: () => currentUser?.id || null
  })
])

// Executes fine — but NO audit entry is written (silent audit-trail loss)
const user = await executor
  .insertInto('users')
  .values({ email: 'john@example.com', name: 'John' })
  .returningAll()
  .executeTakeFirst()
```

:::warning
完全な監査証跡が重要な場合は、**すべての変更操作**をリポジトリ経由で行い、Executor や DAL の直接利用は読み取り専用に留めてください。
:::

## 設定 {#configuration}

```typescript
interface AuditOptions {
  auditTable?: string // Default: 'audit_logs'
  primaryKeyColumn?: string // Default: 'id'
  captureOldValues?: boolean // Default: true
  captureNewValues?: boolean // Default: true
  skipSystemOperations?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getUserId?: () => string | null
  getTimestamp?: () => Date | string
  metadata?: () => Record<string, unknown> // Custom metadata
  logger?: KyseraLogger
}
```

### 設定例 {#configuration-examples}

```typescript standalone
import { auditPlugin } from '@kysera/audit'

interface RequestInfo { userId: string; requestId: string; ip: string; userAgent: string }

function auditOptions(current: () => RequestInfo | undefined) {
  const getUserId = () => current()?.userId ?? null
  return {
    basic: auditPlugin({ getUserId }),
    detailed: auditPlugin({
      getUserId,
      captureOldValues: true,
      captureNewValues: true,
      metadata: () => ({
        ip: current()?.ip,
        userAgent: current()?.userAgent,
        requestId: current()?.requestId
      }),
      excludeTables: ['sessions', 'audit_logs']
    }),
    uuid: auditPlugin({ primaryKeyColumn: 'uuid', getUserId })
  }
}
```

## 監査ログの構造 {#audit-log-structure}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  old_values: string | null // JSON
  new_values: string | null // JSON
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON
}
```

## 追加されるメソッド {#added-methods}

| メソッド | 説明 | 戻り値 |
| ------------------------------------- | ---------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | エンティティの変更履歴を取得します | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | `getAuditHistory` のエイリアス | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | 特定の監査ログエントリ（生の値）を取得します | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | フィルターを指定してテーブル全体の監査ログをクエリします | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | 指定ユーザーが対象リポジトリのテーブルに行った変更を取得します | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | エンティティを以前の状態に復元します | `T`                      |

:::info{title="パース済みと生の値"}
履歴メソッドは `ParsedAuditLogEntry[]` を返します。これらは JSON テキストとデータベースドライバーによってデコードされたオブジェクトの両方に対応しています。`restoreFromAudit()` はどちらの形式でもタグ付きの日付（Date）や BigInt を復元します。`getAuditLog()` は生の行を返し、デフォルトのテキスト列では文字列、ネイティブ JSON 列ではドライバー固有の値になります。
:::

## 監査ログのクエリ {#querying-audit-logs}

<!-- doc-snippet: skip -->
```typescript
// Get history for specific entity
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Get specific audit entry
const entry = await userRepo.getAuditLog(auditLogId)

// Values are already parsed from JSON -- no JSON.parse needed
console.log(history[0].old_values) // Record<string, unknown> | null
console.log(history[0].new_values) // Record<string, unknown> | null
```

### テーブル全体のクエリ {#table-wide-queries}

```typescript
// Query audit logs across the entire table with filters
const logs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  startDate: new Date('2025-01-01'),
  endDate: new Date('2025-01-31'),
  limit: 100
})

// Filter by specific operations
const deletions = await userRepo.getTableAuditLogs({
  operation: 'DELETE',
  limit: 50
})
```

### ユーザーアクティビティの追跡 {#user-activity-tracking}

```typescript
// Get changes made by a specific user to THIS repository's table
// (scoped with WHERE table_name = 'users' — query each repo for cross-table activity)
const userActivity = await userRepo.getUserChanges('admin-123', {
  limit: 100,
  offset: 0
})

// Track what a user modified
for (const change of userActivity) {
  console.log(`${change.operation} on ${change.entity_id} at ${change.changed_at}`)
}
```

### フィルター型 {#filter-types}

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type */
  operation?: 'INSERT' | 'UPDATE' | 'DELETE'
  /** Filter by user ID (changed_by field) */
  userId?: string
  /** Filter by start date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter by end date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of records to return */
  limit?: number
  /** Number of records to skip */
  offset?: number
}
```

## 監査ログからの復元 {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

復元時の動作は、監査エントリに記録された操作によって異なります。

| エントリの操作 | 復元の動作 |
| --------------- | ---------------------------------------------------------------------- |
| `UPDATE`        | 監査対象の更新（update）を通じてエンティティを `old_values` に戻します。監査対象の変更後に行がソフトデリートされていた場合でも動作します（更新は `includeDeleted` スコープの Executor 経由で再ディスパッチされます）。 |
| `DELETE`        | 監査対象の作成（create）を通じて `old_values` からエンティティを再作成します。 |
| `INSERT`        | `AuditRestoreError` をスローします（エンティティはすでに存在し、戻すべき以前の状態がないため）。 |

復元は監査対象の作成・更新パスを通じて実行されるため、新しい監査エントリが生成され、他の変更操作と同様にアトミックに処理されます。

## データベーススキーマ {#database-schema}

`onInit` の実行時、プラグインは `auditTable`（デフォルトは `audit_logs`）を確認します。既存のテーブルは変更しません。テーブルが存在しない場合は、自動生成される整数主キー（PostgreSQL では `GENERATED BY DEFAULT AS IDENTITY`、MySQL では `AUTO_INCREMENT`）と、監査フィールド用の `TEXT` 列を作成します。セカンダリインデックスは作成しません。

MySQL では、**トランザクションを開始する前に**データベース上でプラグインを初期化するか、マイグレーションでテーブルを作成してください。MySQL の DDL は保留中の書き込みを暗黙的にコミットするため、トランザクション内での初期化では存在しないテーブルの作成は拒否され、既存のテーブルのみが受け入れられます。

手動でのテーブル作成は任意です。データベース固有の型（PostgreSQL の `JSONB` など）を使用したい場合や、マイグレーションシステムでスキーマを管理したい場合は手動で作成してください。

```sql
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

### 明示的なトランザクション外での原子性 {#atomicity-outside-explicit-transactions}

**ルート Executor**（トランザクションが開かれていない状態）で変更操作が実行されると、プラグインは完全なプラグインチェーンを再適用した暗黙的トランザクション内でその操作を再ディスパッチし、変更操作と監査エントリが**一体となって**コミットまたはロールバックされるようにします。

- **明示的なトランザクションの内部**: 呼び出し側がすでに原子性を制御しているため、変更操作と監査エントリは同じトランザクション上で書き込まれます。
- **暗黙的トランザクションが利用できない場合**（トランザクション上でリポジトリを再構築できない場合など）: プラグインはベストエフォートの逐次ログ記録（まず変更操作を実行し、その後に監査エントリを記録）にフォールバックします。

## バルク操作の最適化 {#bulk-operation-optimization}

:::tip{title="パフォーマンス最適化 (v0.7.3)"}
監査プラグインにはバッチ操作向けの大幅なパフォーマンス最適化が含まれており、大規模なバッチにおいて従来の実装と比較して**約 100 倍高速**な実行を実現しています。
:::

監査プラグインは、すべての監査エントリに対してバッチ INSERT を使用することでバルク操作を最適化しています。

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])
// 1 query to fetch old values
// 1 query to update
// 1 query to insert audit logs (batch INSERT)
```

### パフォーマンス比較 {#performance-comparison}

| アプローチ | 100 レコード | クエリ数 |
| -------- | ----------- | ----------- |
| **旧方式 (N+1)** | 100 回の INSERT クエリ | 約 102 クエリ |
| **新方式 (バッチ)** | 1 回のバッチ INSERT | 約 3 クエリ |
| **改善効果** | **約 100 倍高速** | **クエリ数を約 97% 削減** |

### 最適化されたメソッド {#optimized-methods}

監査プラグインは、ベースリポジトリのバルクメソッドをバッチ監査ログ記録でラップします。

- `bulkCreate(inputs)` - 監査エントリを単一のバッチ INSERT で記録
- `bulkUpdate(updates)` - 旧値をバッチ取得し、バッチ INSERT で監査ログを記録
- `bulkDelete(ids)` - 削除前プローブをバッチ実行（旧値の取得も兼ねる）し、バッチ INSERT で監査ログを記録

:::warning{title="createMany / updateMany は監査対象外です"}
`createMany()` と `updateMany()` は **Timestamps プラグイン**によって追加され、Executor を通じて直接書き込まれるため、監査ラッパーを通過せず監査エントリは生成されません。監査対象のバルク書き込みには `bulkCreate()` / `bulkUpdate()` / `bulkDelete()` を使用してください。
:::

### 他プラグインとの行フェッチ共有 (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

`update()`、`delete()`、`bulkUpdate()` における旧値の取得は、`@kysera/core` の**操作単位の行キャッシュ**を通じて実行され、生の db（プラグインのインターセプトをバイパス）から行を読み取ります。`@kysera/rls` と併用した場合、保護された 1 回の変更操作で発行される事前フェッチの SELECT は 1 回だけとなり（監査プラグインの旧値取得と RLS の値ポリシーチェックが同じ行を再利用）、プラグインごとに SELECT を発行する無駄がなくなります。このキャッシュのスコープは 1 回のリポジトリ呼び出しに厳密に限定されており、呼び出しをまたいで再利用されることはありません。

監査エントリは変更操作が実際に成功したときにのみ書き込まれるため（成功した行は、変更時点で RLS フィルターやソフトデリート述語などすべての SQL レベルの絞り込み条件を満たしている）、フェッチ先を生の db に切り替えても書き込まれるエントリの対象は変わりません。check-then-act の競合ウィンドウにおいても、取得される `old_values` はフィルターされて `null` になるのではなく、その行の正確な変更前イメージとなります。

### ソフトデリート操作のカバレッジ {#soft-delete-operation-coverage}

同じリポジトリをソフトデリートプラグインで拡張している場合（優先度が高いため先に実行されます）、監査プラグインはそのメソッドもラップします。

| メソッド | 監査記録上の操作 |
| ---------------------------------------- | ---------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`   |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`   |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`   |

これらのエントリの旧値は `includeDeleted` スコープの Executor を通じて取得されるため、ソフトデリートフィルターによって非表示になっている行（復元や物理削除の対象）も監査エントリ用に読み取ることができます。その際、他のすべてのプラグイン（RLS など）は引き続き有効です。`softDelete(id)` と `restore(id)` では、この取得処理も操作単位の行キャッシュを経由します。ソフトデリートプラグイン自身の `restore()` 存在確認プローブも同一の可視性を持つためキャッシュを再利用し、2 回の SELECT が 1 回の共有 SELECT に統合されます。

## データベース固有プラグイン {#database-specific-plugins}

最適な互換性を得るため、データベース固有の監査プラグインに関する以下の点をご確認ください。

:::info{title="ダイアレクトの自動検出"}
v0.8.7 以降、`auditPlugin()` は `@kysera/core` の `detectDialect()` を使用してデータベースのダイアレクトを自動検出し、各データベースに適した形式でタイムスタンプをフォーマットします。ダイアレクト固有のバリアントは非推奨となりました。
:::

| データベース | プラグイン | 備考 |
| ---------- | -------------------------- | -------------------------------- |
| すべて | `auditPlugin()`            | ダイアレクトを自動検出し、タイムスタンプを正しくフォーマットします |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **非推奨** — `auditPlugin()` を使用してください |
| MySQL      | ~~`auditPluginMySQL()`~~      | **非推奨** — `auditPlugin()` を使用してください |
| SQLite     | ~~`auditPluginSQLite()`~~     | **非推奨** — `auditPlugin()` を使用してください |

### 推奨される使い方（すべてのデータベース） {#recommended-usage-all-databases}

```typescript
import { auditPlugin } from '@kysera/audit'

// Works with PostgreSQL, MySQL, SQLite — dialect auto-detected
const plugins = [
  auditPlugin({
    getUserId: () => getCurrentUserId()
  })
]

const executor = await createExecutor(db, plugins)
```

### 非推奨のデータベース固有バリアント {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
現在、すべてのデータベース固有プラグインは、各データベースに適したタイムスタンプ形式を持つ同一のコア実装を使用しています。汎用の `auditPlugin()` もすべてのデータベースで動作します。データベース固有のバリアントは、将来の最適化および型の明示性のために提供されています。
:::

## ベストプラクティス {#best-practices}

### 1. 監査テーブル自体を監査対象から除外する {#1-exclude-audit-table-from-auditing}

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
    userAgent: request.headers['user-agent']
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

## 関連項目 {#see-also}

- [@kysera/audit API リファレンス](/ja/docs/api/audit)
- [Timestamps プラグインガイド](/ja/docs/plugins/timestamps)
