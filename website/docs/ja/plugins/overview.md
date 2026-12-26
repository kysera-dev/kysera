---
title: "プラグイン概要"
description: "Kysera のプラグインシステムの概要"
slug: "/ja/docs/plugins/overview"
locale: "ja"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# プラグインシステム {#plugin-system}

Kysera のプラグインシステムを使うと、コアコードを変更することなく Repository の機能を拡張できます。すべてのプラグインは **@kysera/executor** の統合実行レイヤー（Unified Execution Layer）を通じて動作し、Repository パターンと DAL パターンの双方で一貫した挙動を提供します。

## 利用可能なプラグイン {#available-plugins}

| プラグイン | パッケージ | 説明 |
| -------------------------------------------- | --------------------- | ---------------------------------------- |
| [論理削除 (Soft Delete)](/ja/docs/plugins/soft-delete) | `@kysera/soft-delete` | レコードを削除せずに削除済みマークを付与 |
| [監査 (Audit)](/ja/docs/plugins/audit) | `@kysera/audit` | すべてのデータベース変更を履歴として追跡 |
| [タイムスタンプ (Timestamps)](/ja/docs/plugins/timestamps) | `@kysera/timestamps` | `created_at` / `updated_at` の自動設定 |
| [RLS](/ja/docs/plugins/rls) | `@kysera/rls` | マルチテナントアプリ向けの行レベルセキュリティ |

## プラグインの使い方 {#using-plugins}

### Repository パターンでの基本セットアップ {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### DAL パターンでの基本セットアップ {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## プラグインアーキテクチャ {#plugin-architecture}

Kysera のプラグインシステムは、Repository パターンと DAL パターンの両方に統合実行レイヤーを提供する **@kysera/executor** の上に構築されています。プラグインは検証され、依存関係と優先度によってソートされたうえで、複数の方法で機能を拡張できます:

### 1. クエリのインターセプト {#1-query-interception}

実行前にクエリビルダーを変更します。**Repository パターンと DAL パターンの両方で**機能します:

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**インターセプトされる操作:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE、Kysely 0.28 以降)

### 2. Repository の拡張（Repository のみ） {#2-repository-extension-repository-only}

Repository に新しいメソッドを追加します:

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### プラグインのライフサイクル {#plugin-lifecycle}

プラグインは Executor によって管理される一連のライフサイクルを経ます:

1. **検証（Validation）**: 依存関係、競合、および循環参照についてプラグインが検証されます
2. **順序決定（Ordering）**: 優先度付きのトポロジカルソートによってプラグインの実行順序が解決されます
3. **初期化（Initialization）**: 各プラグインの `onInit()` が順番に呼び出されます
4. **実行（Execution）**: クエリのインターセプトと Repository 拡張が適用されます
5. **クリーンアップ（Cleanup）**: Executor が破棄される際に `onDestroy()` が呼び出されます（実装されている場合）

### 動作の仕組み {#how-it-works}

1. **createORM** または **createExecutor** がプラグインを検証して初期化します
2. **Executor** がクエリ構築メソッドをインターセプトする Proxy で Kysely をラップします
3. **クエリのインターセプト**は次のメソッドに適用されます: `selectFrom`、`insertInto`、`updateTable`、`deleteFrom`、`replaceInto`、`mergeInto`
4. **Repository 拡張**は `extendRepository()` を通じてメソッドを追加します
5. **トランザクションのラッピング**により、トランザクション内でもプラグインの挙動が維持されます
6. **クリーンアップ**は、Executor の破棄時に `onDestroy()` によって実行されます

**インターセプトされるメソッド:**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## プラグインインターフェース {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="エイリアスが付けられたテーブル"}
`interceptQuery` でカラム条件を追加する際は、`context.alias ?? context.table` で修飾してください。テーブルにエイリアスが付けられると、SQL では相関名としてそのエイリアスのみが公開されるためです。
:::

## プラグインの順序 {#plugin-order}

プラグインの順序は `resolvePluginOrder` アルゴリズムによって決定されます:

1. **トポロジカルソート**: 依存関係を持つプラグインは、必ずその依存先より後に実行されます
2. **優先度**: 同じレベル内では、`priority` が高いものが先に実行されます（デフォルト: 0）
3. **同順位の解決**: 安定性のために名前のアルファベット順で並べられます

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="優先度のガイドライン"}

- **1100**: コンテキストプラグイン（スキーマルーティング、リクエストスコープ設定） - セキュリティプラグインが解決済みコンテキストを参照できるよう、セキュリティより前に実行されます。`@kysera/executor` の組み込み `schemaPlugin` はここで実行されます
- **1000**: セキュリティプラグイン（RLS） - 他の何よりも先にアクセス制御ポリシーを強制する必要があります
- **500**: フィルタープラグイン（soft-delete） - セキュリティの後にレコードをフィルタリングします
- **100**: 変換プラグイン（timestamps） - データを変更します
- **50**: 監査プラグイン（audit） - すべての変換が行われた後の最終状態を記録します
- **0**: デフォルト優先度
- **-100**: デバッグプラグイン - ログ出力やプロファイリング（最後に実行されます）

これらのティアは `@kysera/core` から `PLUGIN_PRIORITIES`（`CONTEXT`、`SECURITY`、`FILTER`、`TRANSFORM`、`AUDIT`、`DEFAULT`、`DEBUG`）としてエクスポートされています。
:::

## プラグインの検証 {#plugin-validation}

**@kysera/executor** パッケージは、正確性を保証するために初期化時にプラグインを検証します:

**検証項目:**

- ✅ プラグイン名の重複がないこと
- ✅ すべての依存プラグインが存在すること
- ✅ 循環依存がないこと（DFS により検出）
- ✅ 競合するプラグインがないこと

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**検証は以下のタイミングで自動的に行われます:**

- `createORM(db, plugins)` を呼び出したとき（`createExecutor` 経由）
- `createExecutor(db, plugins)` を直接呼び出したとき

Executor の作成中にプラグインの `onInit()` が例外をスローした場合、その失敗は `'INITIALIZATION_FAILED'` タイプの `PluginValidationError` として表面化します。

## カスタムプラグインの作成 {#creating-custom-plugins}

独自のプラグインを作成するための詳細な手順については、[プラグイン作成ガイド](/ja/docs/plugins/authoring-guide)を参照してください。

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
