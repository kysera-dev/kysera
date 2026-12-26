---
title: "@kysera/executor"
description: "統合実行レイヤー API リファレンス"
slug: "/ja/docs/api/executor"
locale: "ja"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Kysera のための統合実行レイヤー（Unified Execution Layer）— Repository パターンと DAL パターンの両方でプラグインをシームレスに動作させる、プラグイン対応の Kysely ラッパーです。

## インストール {#installation}

```bash
npm install @kysera/executor kysely
```

## 概要 {#overview}

**依存関係:** なし（peer: kysely >=0.29.0）

`@kysera/executor` は、Repository パターンと DAL パターンの両方でシームレスに動作する統合プラグインシステムを提供します。プラグインが有効でないときの完全な型安全性とゼロオーバーヘッドを維持しながら、Kysely インスタンスをプラグインによるインターセプト機能でラップします。

## 主な機能 {#key-features}

- **統合プラグインシステム** - Repository と DAL の両方に対応する単一のプラグインアーキテクチャ
- **ゼロオーバーヘッド** - インターセプタープラグインが登録されていない場合、パフォーマンスへの影響はありません
- **型安全** - Kysely の型を保持したまま完全な TypeScript サポートを提供
- **トランザクションサポート** - プラグインはトランザクションを通じて自動的に伝播します
- **プラグイン検証** - 競合、依存関係の不足、循環依存を検出します
- **クロスランタイム** - Node.js、Bun、Deno で動作します

## クイックスタート {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**インターセプト対象メソッド:**

executor はプラグインを適用するために以下の Kysely メソッドをインターセプトします：

- `selectFrom(table)` - SELECT クエリ
- `insertInto(table)` - INSERT クエリ
- `updateTable(table)` - UPDATE クエリ
- `deleteFrom(table)` - DELETE クエリ
- `replaceInto(table)` - MySQL の REPLACE クエリ
- `mergeInto(table)` - SQL の MERGE クエリ（Kysely 0.28 以降）

**テーブル参照の形式:**

Kysely が受け付けるすべての文字列形式に対応しています — 許可リストとの照合が維持されるようにプラグインは常に*ベース*テーブル名を受け取り、さらに正確なカラム修飾のためにエイリアスも受け取ります：

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`、`context.alias = 'u'`
- `'auth.users as u'` → `context.schema = 'auth'` を追加
- `['users as u', 'posts']`（クロス結合）→ エントリごとにプラグインを 1 回ずつ実行
- サブクエリ / dynamic-builder 引数はインターセプトせずにそのまま通過します

カラム条件を追加するプラグインは `context.alias ?? context.table` で修飾する必要があります（テーブルにエイリアスが付けられると、SQL は相関名としてそのエイリアスのみを公開するためです）。生の式は `context.tableExpression` として利用でき、カスタムツール向けに `parseTableReference(expression)` がエクスポートされています。

**派生インスタンス（kysely 0.29 対応）:**

派生インスタンスを返す Kysely API は再ラップされるため、プラグインのインターセプトが暗黙のうちに失われることはありません：

- `withSchema()` — スキーマコンテキスト付きで再プロキシ（LRU キャッシュ済み）
- `with()` / `withRecursive()` — CTE コールバックはプラグイン対応の creator を受け取ります。kysely 0.29 の直接式形式（`with(name, query)`）はそのまま通過します
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — 再プロキシ
- `withPlugin()` / `withoutPlugins()` は Kysera インターセプターを保持します。`withoutPlugins()` は `withSchema()` で設定されたスキーマを含め、Kysely プラグインを削除します。スキーマ固有のクエリを実行する前にそのスコープを再適用してください。
- `transaction()` — `setIsolationLevel()` や `setAccessMode()` を含む完全なビルダーサーフェスに対応し、コールバックはプラグイン対応のトランザクションを受け取ります
- `startTransaction()` — `savepoint()` / `rollbackToSavepoint()` / `releaseSavepoint()` コマンドによって返されるトランザクションを含め、制御されたトランザクションもプラグインに対応しています
- `connection()` — コールバックはプラグイン対応の単一接続インスタンスを受け取ります

その他のすべての Kysely メソッドは変更されずに通過します（`db.schema`、`db.fn`、`db.dynamic` などのネイティブな `#private` ゲッターもプロキシ経由で正しく動作します）。

## コア関数 {#core-functions}

### createExecutor {#createexecutor}

非同期のプラグイン初期化を伴う、プラグイン対応の executor を作成します。

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**パラメーター:**

- `db` - Kysely データベースインスタンス
- `plugins` - 適用するプラグインの配列（デフォルト: `[]`）
- `config.enabled` - 実行時のプラグインインターセプトの有効/無効（デフォルト: `true`）

**戻り値:** `KyseraExecutor<DB>` - プラグイン対応の Kysely ラッパー

**例:**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**プラグインの初期化:**

プラグインは以下の手順で処理されます：

1. 競合および依存関係の検証
2. 優先度と依存関係によるソート（トポロジカルソート）
3. `onInit` ライフサイクルフックによる初期化（非同期）
4. 効率的なインターセプトのためのキャッシュ

**パフォーマンス:**

- **プラグインなし / インターセプターなし:** `__kysera*` マーカープロパティを追加し、クエリのインターセプトを完全にスキップする軽量な Proxy を返します（ほぼゼロオーバーヘッド）。派生インスタンス API（`transaction()`、`connection()`、`withSchema()`、`with()`）もマーカーとプラグインが保持されるように再ラップされたインスタンスを返します
- **インターセプターあり:** メソッドキャッシュを備えた最適化された Proxy を使用します

### destroyExecutor {#destroyexecutor}

executor を破棄し、すべてのプラグインのクリーンアップフックを呼び出します。

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**パラメーター:**

- `executor` - 破棄する KyseraExecutor インスタンス

**戻り値:** `Promise<void>` - すべてのプラグインの `onDestroy` フックが完了すると解決されます

**例:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**ユースケース:**

- アプリケーションのシャットダウン - プラグインのリソース（接続、タイマーなど）のクリーンアップ
- テスト - テスト間でクリーンな状態を確保
- ホットリロード - 新しい executor を作成する前に古い executor を破棄
- リソース管理 - プラグインリソースの明示的な解放

**動作:**

- 各プラグインの `onDestroy()` フックを逆順（依存先が最後）で呼び出します
- `onDestroy` フックを持たないプラグインは無視します
- `onDestroy` フック内のエラーは収集されます — すべてのフックが引き続き実行され、最後に 1 つの集約エラーがスローされます
- 複数回呼び出すと `onDestroy` フックが再度実行されます — 1 回だけ呼び出すようにしてください

### createExecutorSync {#createexecutorsync}

非同期のプラグイン初期化をスキップする `createExecutor` の同期バージョンです。

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**パラメーター:**

- `db` - Kysely データベースインスタンス
- `plugins` - 適用するプラグインの配列（デフォルト: `[]`）
- `config.enabled` - プラグインインターセプトの有効/無効（デフォルト: `true`）

**戻り値:** `KyseraExecutor<DB>` - プラグイン対応の Kysely ラッパー

**例:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**ユースケース:**

- `onInit` フックを持たないプラグイン
- 初期化のパフォーマンスが重要なパス
- 初期化が不要なテストシナリオ

**制限事項:**

- `plugin.onInit()` フックを呼び出しません
- 非同期初期化を必要とするプラグインは正しく動作しません

### isKyseraExecutor {#iskyseraexecutor}

値が `KyseraExecutor` であるかどうかを確認する型ガードです。

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**パラメーター:**

- `value` - 確認する Kysely または KyseraExecutor インスタンス

**戻り値:** 値が KyseraExecutor の場合は `true`、それ以外の場合は `false`

**例:**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

KyseraExecutor からプラグインのリストを取得します。

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**パラメーター:**

- `executor` - KyseraExecutor インスタンス

**戻り値:** 実行順のプラグイン配列

**例:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

executor から生の Kysely インスタンスを取得し、プラグインインターセプターをバイパスします。

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**パラメーター:**

- `executor` - Kysely または KyseraExecutor インスタンス

**戻り値:** プラグインのインターセプトがない生の Kysely インスタンス

**例:**

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**ユースケース:**

- インターセプターをトリガーすべきではないプラグイン内部クエリ
- 二重フィルタリングの回避（例：自身のレコードを確認するソフトデリートプラグイン）
- 完全なデータベースアクセスを必要とする管理操作
- プラグインのオーバーヘッドを回避する必要があるパフォーマンス重視のクエリ

**安全性:**

注意して使用してください — プラグインをバイパスすると、削除済みレコードの露出や RLS ポリシー違反などにつながる可能性があります。
**1 つのプラグインの動作のみをオプトアウトする必要がある場合は、`withPluginMetadata` の使用を優先してください** — `getRawDb` はすべてのプラグインを一度に無効にします。

### withPluginMetadata {#withpluginmetadata}

指定したメタデータでプラグインコンテキストを開始する executor を派生させます — `getRawDb` に代わる安全でスコープが限定された手段です。

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**パラメーター:**

- `executor` - Kysely または KyseraExecutor インスタンス（KyseraExecutor でない場合はそのまま返されます）
- `metadata` - すべての `QueryBuilderContext.metadata` にマージされるベースメタデータ

**例:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**ユースケース:**

- そのプラグイン自身の述語のみをスキップする必要があるプラグイン内部クエリ（ソフトデリートの `findAllWithDeleted`/`restore`/`hardDelete` はまさにこれを使用しています）
- プラグインが `context.metadata` から読み取る、呼び出しごとの*動作*フラグの受け渡し

:::danger{title="プラグイン作成者向けのセキュリティ契約"}
このチャネルは、**認証コンテキストなし**で executor を保持するすべての呼び出し元からアクセス可能です。プラグインはここで動作上のオプトアウト（ソフトデリートされた行の可視性、詳細度など）を尊重しても構いませんが、セキュリティのバイパスを尊重しては**なりません**。`@kysera/rls` はこのチャネルを意図的に完全に無視します — 唯一のバイパス手段は、コンテキストに紐付けられ監査可能なもの（`ctx.auth.isSystem`、`bypassRoles`、`repo.withoutRLS()`）のみです。
:::

### wrapTransaction {#wraptransaction}

executor のプラグインでトランザクションをラップします。

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**パラメーター:**

- `trx` - Kysely トランザクションインスタンス
- `plugins` - 適用するプラグインの配列

**戻り値:** `KyseraTransaction<DB>` - プラグイン対応のトランザクション

**例:**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**注意:** 通常は不要です — `executor.transaction()` は自動的にトランザクションをラップします。

### applyPlugins {#applyplugins}

クエリビルダーにプラグインを手動で適用します。

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**パラメーター:**

- `qb` - クエリビルダーインスタンス
- `plugins` - 適用するプラグインの配列
- `context` - クエリコンテキスト（operation、table、metadata）

**戻り値:** 変更されたクエリビルダー

**例:**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**ユースケース:**

- 自動インターセプトが機能しない動的なクエリ構築
- カスタムクエリビルダーパターン
- プラグインの動作を分離した状態でのテスト

### validatePlugins {#validateplugins}

プラグインの競合、依存関係、および循環依存を検証します。

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**パラメーター:**

- `plugins` - 検証するプラグインの配列

**スロー:** 検証に失敗した場合は `PluginValidationError`

**例:**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**検証チェック:**

1. **重複名** - 各プラグインは一意の名前を持つ必要があります
2. **依存関係の不足** - すべての依存関係が登録されている必要があります
3. **競合** - 競合するプラグインを同時に読み込むことはできません
4. **循環依存** - 依存関係グラフは非巡回である必要があります

**エラー型:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

優先度付きのトポロジカルソートを使用してプラグインの実行順序を解決します。

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**パラメーター:**

- `plugins` - ソートするプラグインの配列

**戻り値:** 実行順にソートされたプラグインの配列

**例:**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**順序付けアルゴリズム:**

1. **トポロジカルソート** - 依存関係を持つプラグインは、その依存先の後に実行されます
2. **優先度** - 同じレベル内では、優先度の高いものが先に実行されます（デフォルト: 0）
3. **タイブレーク** - 安定性のために名前順（アルファベット順）

**優先度のガイドライン:**

- **1100**: スキーマ/コンテキストプラグイン - 他の処理が実行される前にコンテキストを確立します
- **1000**: セキュリティプラグイン（RLS） - 他のプラグインがデータを参照する前にフィルタリングする必要があります
- **500**: フィルタープラグイン（ソフトデリート） - 行の可視性
- **100**: 変換プラグイン（タイムスタンプ） - 値の変更
- **50**: 監査プラグイン - 最終状態の記録
- **0**: 標準プラグイン（デフォルト）

### parseTableReference {#parsetablereference}

テーブル式文字列を Kysely とまったく同じ方法で解析します。式からベーステーブル名を解決する必要があるカスタムプラグインやツールで役立ちます。

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**例:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Kysely 自身の文法（`parseAliasedTable`）を反映しており、エイリアス区切り文字はリテラルの**小文字**文字列 `' as '` であり（`'users AS u'` は分割されません）、スキーマ区切り文字は `.` です。
## 型 {#types}

### Plugin {#plugin}

Kysera の機能を拡張するためのプラグインインターフェースです。

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**interceptQuery におけるエラーのラップ:**

プラグインの `interceptQuery` がエラーをスローした場合、executor はコンテキスト情報を付加した汎用 `Error` でそれをラップします。元のエラーは `error.cause` として保持されます。

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

これは、（Proxy による）自動インターセプトと手動での `applyPlugins()` 呼び出しの両方に適用されます。ラップされるため、プラグイン独自のエラークラスに対する `instanceof` チェックは、捕捉したエラー自体ではなく `error.cause` に対して行う必要があります。（`onInit` からスローされたエラーは別の方法でラップされ、`INITIALIZATION_FAILED` 型の `PluginValidationError` になります。）

**プラグインフック:**

| フック               | 呼び出されるタイミング                        | ユースケース                             |
| -------------------- | --------------------------------------------- | ---------------------------------------- |
| `onInit`             | `createExecutor` 実行時に 1 回                | セットアップ、バリデーション、スキーマチェック |
| `onDestroy`          | クリーンアップ時（手動またはシャットダウン時） | 接続のクローズ、リソースの解放           |
| `interceptQuery`     | クエリ実行前                                  | WHERE 句の追加、クエリの変更             |
| `extendRepository`   | リポジトリ作成時（Repository パターンのみ）   | カスタムメソッドの追加                   |

**例:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

`interceptQuery` フックに渡されるコンテキストです。

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**スキーマコンテキスト:**

`executor.withSchema()` を使用すると、`schema` プロパティに現在のスキーマ名が格納されます。これにより、プラグインはスキーマコンテキストに応じて動作を調整できます。

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**例:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**メタデータの使用:**

`metadata` オブジェクトには 2 つの目的があります。1 つはチェーン内の他のプラグインが読み取る値をプラグインが書き込むこと、もう 1 つはアプリケーションコードが `withPluginMetadata(executor, {...})` を通じて値をシードし、特定のプラグインの動作をオプトアウトすること（例: ソフトデリート用の `{ includeDeleted: true }`）です。

:::note{title="セキュリティ上の契約"}
`metadata` チャネルは、認証コンテキストを持たない、executor を保持するあらゆる呼び出し元から到達可能です。プラグインはこのチャネルからの*動作上*のオプトアウト（行の可視性、出力詳細度など）を尊重してもかまいませんが、セキュリティのバイパスを尊重しては**なりません** — `@kysera/rls` は意図的にこのチャネルを完全に無視します。
:::

プラグインは `context.metadata` を使用して相互に連携できます。

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

プラグイン対応の Kysely ラッパー型です。

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**プロパティ:**

- `__kysera` - 型マーカー（常に `true`）
- `__plugins` - 実行順に登録されたプラグイン
- `__rawDb` - インターセプターをバイパスする生の Kysely インスタンス
- `__schema` - 現在のスキーマコンテキスト（`withSchema()` が使用された場合）

**例:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

プラグイン対応の Transaction ラッパー型です。

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

`KyseraExecutor` から作成されたトランザクションは、自動的にプラグインを継承します。

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

executor 作成時の設定です。

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**例:**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

プラグインのバリデーションが失敗したときにスローされるエラーです。

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**例:**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

プラグインによって拡張可能なリポジトリ風オブジェクトの基底インターフェースです。

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

このインターフェースは、プラグインによって拡張されるためにリポジトリ風オブジェクトが満たすべき最小限の契約を表します。`@kysera/repository` パターンとカスタムリポジトリ実装の両方で動作するように設計されています。

### isRepositoryLike {#isrepositorylike}

オブジェクトがリポジトリ風オブジェクトであるかどうかを判定する型ガードです。

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**パラメーター:**

- `obj` - チェック対象のオブジェクト

**戻り値:** オブジェクトがリポジトリ風であれば `true`、そうでなければ `false`

**例:**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## インターセプトされるメソッド {#intercepted-methods}

executor はプラグインを適用するために、以下の Kysely メソッドをインターセプトします。

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

メソッドから操作種別へのマッピングは内部的に処理されます。

| メソッド      | 操作        |
| ------------- | ----------- |
| `selectFrom`  | `'select'`  |
| `insertInto`  | `'insert'`  |
| `updateTable` | `'update'`  |
| `deleteFrom`  | `'delete'`  |
| `replaceInto` | `'replace'` |
| `mergeInto`   | `'merge'`   |

**メソッドのインターセプト:**

| Kysely メソッド          | 操作タイプ | プラグイン適用 |
| ------------------------ | ---------- | -------------- |
| `selectFrom(table)`      | `'select'` | ✅ あり        |
| `insertInto(table)`      | `'insert'` | ✅ あり        |
| `updateTable(table)`     | `'update'` | ✅ あり        |
| `deleteFrom(table)`      | `'delete'` | ✅ あり        |
| `replaceInto(table)`     | `'replace'` | ✅ あり       |
| `mergeInto(table)`       | `'merge'`  | ✅ あり        |
| 上記以外のメソッド       | 該当なし   | ❌ パススルー（ターゲットにバインド） |

**これが意味すること:**

- テーブルを起点とするメソッドのみがプラグインのインターセプトをトリガーします
- ビルダーメソッド（`.where()`, `.select()`, `.join()` など）はそのまま通過します
- 実行メソッド（`.execute()`, `.executeTakeFirst()`）はそのまま通過します
- スキーマメソッド（`.schema`, `.introspection`）はそのまま通過します
- 派生インスタンスを生成するメソッド（`withSchema()`, `transaction()`, `with()` など）は再ラップされるため、インターセプトが暗黙的に失われることはありません — 派生インスタンスの一覧については[クイックスタート](#quick-start)を参照してください

**例:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## 制限事項 {#limitations}

executor は強力なプラグイン機能を提供しますが、注意すべきいくつかの制限事項があります。

### 1. SQL テンプレート文字列 {#1-sql-template-strings-sql}

生の SQL テンプレート文字列はプラグインのインターセプトを完全にバイパスします。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**回避策:** プラグインが必要な場合は、生 SQL ではなく Kysely のクエリビルダーメソッドを使用してください。

### 2. CTE（共通テーブル式） {#2-ctes-common-table-expressions}

`.with()` および `.withRecursive()` を使用した CTE は**インターセプトされます**。executor はコールバックをラップし、CTE 定義内のクエリがプラグイン Proxy を経由するようにし、`.with()` の結果もラップします。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. 動的なクエリ構築 {#3-dynamic-query-building}

executor コンテキスト外で構築されたクエリには、プラグインのインターセプトが適用されません。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**回避策:** クエリは常に生のデータベースインスタンスではなく executor から開始してください。

### 4. サブクエリ {#4-subqueries}

式の中で `.selectFrom()` を使って作成されたサブクエリはインターセプトをトリガーしません。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**回避策:** サブクエリの代わりにジョインを使用するか、プラグインのフィルターを手動で適用してください。

### 5. スキーマイントロスペクション {#5-schema-introspection}

Kysely のスキーマイントロスペクションメソッドはプラグインをバイパスします。

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**注意:** これは意図された動作です — イントロスペクションはメタデータのみを対象としており、フィルタリングされるべきではありません。

## 利用パターン {#usage-patterns}

### Repository パターンとの併用 {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### DAL パターンとの併用 {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### トランザクションへの伝播 {#transaction-propagation}

プラグインはトランザクションを通じて自動的に伝播します。

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### プラグインのバイパス {#bypassing-plugins}

プラグインインターセプターをバイパスするには `getRawDb` を使用します。

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

### カスタムプラグインの例 {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## アーキテクチャ {#architecture}

### 仕組み {#how-it-works}

executor はプラグイン設定に応じて異なる戦略を使用します。

**1. マーカー専用パス**（プラグインなし、または `interceptQuery` を持つプラグインがない場合）:

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

インスタンスが `Object.assign` でミューテートされることは決してありません — Kysely は `#private` フィールドに依存しており、呼び出し元のインスタンスをミューテートするとマーカーがそこにリークしてしまうためです。`__plugins` は（インターセプターがなくても `extendRepository` やライフサイクルフックを提供する場合があるため）渡されたプラグインを常に反映します。

このパスであっても、すべてがそのまま転送されるわけではありません。派生インスタンス API（`transaction()`, `connection()`, `withSchema()`, `with()` など）は再ラップされたインスタンスを返すため、派生後もマーカーとプラグインが維持されます。通常のクエリメソッドは基盤となる Kysely インスタンスにバインドされてそのまま通過します。

**2. Proxy パス**（インターセプターがある場合）:

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### インターセプトされるメソッド {#intercepted-methods-1}

以下のメソッドがプラグインのインターセプトをトリガーします。

| メソッド             | 操作        | コンテキスト             |
| -------------------- | ----------- | ------------------------ |
| `selectFrom(table)`  | `'select'`  | SELECT 用クエリビルダー  |
| `insertInto(table)`  | `'insert'`  | INSERT 用クエリビルダー  |
| `updateTable(table)` | `'update'`  | UPDATE 用クエリビルダー  |
| `deleteFrom(table)`  | `'delete'`  | DELETE 用クエリビルダー  |
| `replaceInto(table)` | `'replace'` | REPLACE 用クエリビルダー |
| `mergeInto(table)`   | `'merge'`   | MERGE 用クエリビルダー   |

上記以外のメソッドはインターセプトされずに通過します（ターゲットにバインドされます）。派生インスタンスを生成するメソッド（`withSchema()`, `transaction()`, `with()` など）は再ラップされたインスタンスを返すため、プラグインが暗黙的に失われることはありません。

:::note{title="共通テーブル式（CTE）内部でのインターセプト"}
`with()` および `withRecursive()` では、コールバックはプラグイン対応のクエリクリエーターを受け取ります。そのコールバック内での `qb.selectFrom('users')` のような物理テーブルの読み取りでは、クエリインターセプターが実行されます。その後続の非修飾な CTE 名の読み取りではインターセプターがスキップされるため、executor が CTE の結果に追加のフィルターを付与することはありません。

スキーマ修飾された物理テーブルや書き込みターゲットでは、CTE と同じ名前であってもインターセプトが実行されます。`with()` に直接渡された構築済みの式は、それを作成したビルダーのルールを維持します。Kysera のフィルターを適用するには、executor を通じて構築してください。
:::

### プラグインのライフサイクル {#plugin-lifecycle}

1. **バリデーション** - `validatePlugins()` が競合、依存関係、循環依存をチェックします
2. **順序決定** - `resolvePluginOrder()` が優先度を考慮したトポロジカルソートを実行します
3. **初期化** - 各プラグインの `onInit()` が順番に呼び出されます（非同期）
4. **フィルタリング** - `interceptQuery` を持つプラグインのみがインターセプターとしてキャッシュされます
5. **実行** - インターセプト対象のメソッドが呼び出されるたびにインターセプターが適用されます

### トランザクション処理 {#transaction-handling}

トランザクションは自動的にプラグインを継承します。

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

`wrapTransaction(trx, plugins)` による手動ラップもサポートされています。

ラップされたトランザクションビルダーおよびコネクションビルダーは、Kysely のビルダーと構造的に互換性がありますが、それらの `instanceof` では**ない**点に注意してください。ライブラリがネイティブクラスを要求する場合は、`__rawDb` をエスケープハッチとして使用できます。これらの型は、`WrappedTransactionBuilder<DB>`（`executor.transaction()` 由来、`setAccessMode` / `setIsolationLevel` / `execute` を備える）および `WrappedControlledTransactionBuilder<DB>`（`executor.startTransaction()` 由来）としてエクスポートされており、独自のシグネチャで使用できます。

## パフォーマンス {#performance}

### ゼロオーバーヘッドのファストパス {#zero-overhead-fast-paths}

executor は複数の最適化戦略を使用しています。

1. **プラグインなし / インターセプターなし:** マーカー専用の Proxy を返します（オーバーヘッドはほぼゼロ）
2. **インターセプターあり:** 以下を備えた最適化済み Proxy を使用します。
   - メソッドキャッシュ（繰り返しの `.bind()` 呼び出しを回避）
   - Set ベースのルックアップ（O(n) ではなく O(1)）
   - キャッシュされたインターセプト対象メソッド
   - キャッシュされたトランザクションラッパー

### ベンチマーク {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## スキーマプラグイン {#schema-plugin}

executor パッケージには、すべてのクエリにわたってスキーマを統一的に管理するための組み込みの Schema Plugin が含まれています。

### schemaPlugin {#schemaplugin}

検証機能と解決機能を備えたスキーマ管理プラグインを作成します。

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### 使用例 {#usage-examples}

**デフォルトスキーマを使用した基本的な使い方:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="検証とメタデータのみ — クエリの書き換えは行いません"}
`schemaPlugin` は、クエリを別のスキーマに書き換え**ません**。`interceptQuery` はスキーマの検証（`allowedSchemas` に対する検証）を行い、解決されたスキーマを後続のプラグイン向けに `context.metadata.__resolvedSchema` へ記録するだけです。実際にクエリを特定のスキーマへルーティングするには、以下のマルチテナントの例のように `executor.withSchema('...')` を使用してください。
:::

**許可スキーマのホワイトリストを使用する場合:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**スキーマのホワイトリストを用いたマルチテナント:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**動的なスキーマ解決（クエリごとのメタデータ）:**

検証や後続プラグインでの利用のために、クエリごとに*解決されたスキーマ*を計算するには `resolveSchema` を使用します。これは SQL がどのスキーマに対して実行されるかを変更するものではありません:

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

解決された値は `allowedSchemas` に対して検証され（`strictValidation` に従ってエラーをスローするかフォールバックします）、`context.metadata.__resolvedSchema` に格納されます。セキュリティプラグインやフィルタリングプラグインは `getResolvedSchema()` を通じてこの値を読み取ることができます。実際のスキーマルーティングを行うには、`executor.withSchema()` と組み合わせて使用してください。

**スキーマ検証を行う場合:**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

クエリコンテキストのメタデータから解決されたスキーマを取得するユーティリティ関数です。

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

他のプラグインから解決されたスキーマにアクセスするために使用されます:

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

スキーマ検証が失敗したときにスローされるエラーです。

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**例:**

`interceptQuery` からスローされた場合、executor はそのエラーを汎用的な `Error` でラップし、元のエラーを `error.cause` として保持します（[interceptQuery でのエラーラップ](#plugin)を参照）。そのため、`error.cause` を確認してください:

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

`createExecutor()` の実行中（つまり `onInit` からスローされた場合。例: 無効な `defaultSchema`）には、代わりに `INITIALIZATION_FAILED` タイプの `PluginValidationError` として表面化します。

### プラグインの詳細 {#plugin-details}

- **名前:** `@kysera/schema`
- **バージョン:** `1.0.0`
- **優先度:** `1100`（CONTEXT ティア — SECURITY/RLS の 1000 より意図的に高く設定されています）

CONTEXT ティアの優先度により、RLS（優先度 1000）のようなセキュリティプラグインや論理削除（優先度 500）のようなフィルタープラグインがクエリを処理する前にスキーマコンテキストが解決されるため、それらのプラグインは `metadata.__resolvedSchema` を読み取ることができます。

## 関連項目 {#see-also}

- [Repository API](/ja/docs/api/repository) - リポジトリパターンのリファレンス
- [DAL API](/ja/docs/api/dal) - 関数型データアクセスレイヤー（DAL）のリファレンス
- [プラグイン概要](/ja/docs/plugins/overview) - プラグインシステムの概要
- [プラグイン作成ガイド](/ja/docs/plugins/authoring-guide) - カスタムプラグインの作成
- [論理削除プラグイン](/ja/docs/api/soft-delete) - 論理削除機能
- [RLS プラグイン](/ja/docs/api/rls) - 行レベルセキュリティ（Row-Level Security）
