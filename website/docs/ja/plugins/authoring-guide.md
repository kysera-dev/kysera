---
title: "プラグイン作成ガイド"
description: "Kysera向けのカスタムプラグインを作成する方法"
slug: "/ja/docs/plugins/authoring-guide"
locale: "ja"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# プラグイン作成ガイド {#plugin-authoring-guide}

**@kysera/executor** の統合実行レイヤー（Unified Execution Layer）を使用して、Kysera の機能を拡張するカスタムプラグインを作成する方法を学びます。

## プラグインアーキテクチャ {#plugin-architecture}

Kysera プラグインは、Repository パターンと DAL パターンの両方に統合実行レイヤーを提供する **@kysera/executor** によって支えられています。このアーキテクチャは次の要素を組み合わせています：

- **クエリインターセプション**: 実行前にクエリを変更します（両パターンで動作）
- **メソッドオーバーライド**: リポジトリメソッドの追加やラップを行います（Repository のみ）
- **ライフサイクルフック**: `onInit` でプラグインを初期化します
- **型安全性**: 全体にわたる完全な TypeScript サポート
- **依存関係管理**: 自動検証、順序付け、競合検出

プラグインはインターセプションとメソッドオーバーライドの両方を併用できるため、予測可能性を維持しながら柔軟性を確保できます。

## プラグインインターフェース {#plugin-interface}

必須なのは `name` と `version` のみです。先に読み込む必要があるプラグインには `dependencies` を、互換性のないプラグインには `conflictsWith` を宣言します。`onInit` は生のデータベースを受け取ります。`extendRepository` はリポジトリメソッドをラップできます。このプラグインは Repository と DAL の両方で**ビルダー生成**をカウントするため、実際には実行しないクエリであってもカウンターが増加します。

```typescript standalone
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

function countQueries() {
  const counts = new Map<QueryBuilderContext['operation'], number>()
  const plugin = {
    name: 'query-counts',
    version: '1.0.0',
    priority: 10, // higher priorities run first
    onInit() {
      counts.clear()
    },
    interceptQuery<QB>(builder: QB, { operation }: QueryBuilderContext): QB {
      counts.set(operation, (counts.get(operation) ?? 0) + 1)
      return builder
    },
    onDestroy() {
      counts.clear()
    }
  } satisfies Plugin
  return { plugin, counts }
}
```

**コンテキストプロパティ:**

- **`schema`**: ユーザーが `executor.withSchema('schema_name')` を呼び出したときに設定されます。マルチテナントアプリケーションでユーザー指定のスキーマにアクセスするために使用します。
- **`alias` / `tableExpression`**: カラム条件を `context.alias ?? context.table` で修飾してください — テーブルにエイリアスが付けられると、SQL は相関名としてエイリアスのみを公開するためです。
- **`metadata`**: プラグイン間通信用であり、`withPluginMetadata(executor, {...})` を通じてアプリケーションコードから設定することもできます。プラグインはこのチャネルから*動作上の*オプトアウト（行の可視性、詳細度）を尊重しても構いませんが、セキュリティバイパスを尊重してはなりません — このチャネルは executor を保持するすべての呼び出し元からアクセス可能です。

### インターセプト対象のメソッド {#intercepted-methods}

executor はプラグイン処理のために次の Kysely メソッドをインターセプトします：

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → operation: 'select'
  'insertInto',   // INSERT queries → operation: 'insert'
  'updateTable',  // UPDATE queries → operation: 'update'
  'deleteFrom',   // DELETE queries → operation: 'delete'
  'replaceInto',  // MySQL REPLACE → operation: 'replace'
  'mergeInto'     // SQL MERGE → operation: 'merge'
] as const
```

## プラグインの作成 {#creating-a-plugin}

### ステップ1: オプションを定義する {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### ステップ2: プラグインファクトリを作成する {#step-2-create-plugin-factory}

```typescript example standalone
// src/plugin.ts
import { isRepositoryLike, type Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}

function myPlugin(options: MyPluginOptions = {}): Plugin {
  const { enabled = true, customField = 'queryCount', logger = silentLogger } = options
  const counts = new Map<string, number>()
  let interval: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() {
      if (!enabled || interval !== undefined) return
      interval = setInterval(() => {
        logger.debug('Builder counts', Object.fromEntries(counts))
        counts.clear()
      }, 60000)
    },
    interceptQuery(qb, context) {
      // A builder may never execute. Count constructions, not database requests.
      if (enabled) {
        const count = (counts.get(context.table) ?? 0) + 1
        counts.set(context.table, count)
        context.metadata[customField] = count
      }
      return qb
    },
    extendRepository(repo) {
      if (!enabled || !isRepositoryLike(repo)) return repo
      const table = repo.tableName
      return { ...repo, builderCount: () => counts.get(table) ?? 0 }
    },
    onDestroy() {
      if (interval !== undefined) clearInterval(interval)
      interval = undefined
      counts.clear()
    }
  }
}
```

### ステップ3: プラグインをエクスポートする {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## プラグインパターン {#plugin-patterns}

### 1. クエリインターセプション（フィルタリングに推奨） {#1-query-interception-recommended-for-filtering}

実行前にクエリを変更します。**Repository と DAL の両方のパターン**で動作します：

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Delegate alias handling and scoped opt-outs to the existing filter.
// Register this plugin once, in place of a separate softDeletePlugin instance.
function loggedFilter(): Plugin {
  const visibility = softDeletePlugin({ tables: ['users'] })
  const apply = visibility.interceptQuery
  if (!apply) throw new Error('Missing visibility filter')

  return {
    ...visibility,
    interceptQuery(qb, context) {
      if (context.operation === 'insert') console.debug('Insert into', context.table)
      // QB is generic. Only the filter needs to know which builders support where().
      return apply(qb, context)
    }
  }
}
```

**インターセプトされるメソッド:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. リポジトリ拡張（新規メソッドに推奨） {#2-repository-extension-recommended-for-new-methods}

リポジトリメソッドを追加または置き換えます（Repository パターンのみ）：

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

// Wrap findAll so that the original mapping and query filters still run.
const listMetrics: Plugin = {
  name: '@myorg/list-metrics',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo) || !repo.findAll) return repo
    const list = repo.findAll.bind(repo)
    let lastCount = 0
    return {
      ...repo,
      async findAll() {
        const rows = await list()
        lastCount = rows.length
        return rows
      },
      lastListSize: () => lastCount
    }
  }
}
```

### 3. withPluginMetadata を使ったスコープ付きオプトアウト {#3-scoped-opt-outs-with-withpluginmetadata}

拡張メソッドは、自身のプラグインが通常隠蔽している行を参照する必要がある場合があります — たとえば、`findWithDeleted()` はソフトデリートフィルタをスキップしなければなりません。この目的で executor をバイパスして**はいけません**。`withPluginMetadata` でメタデータスコープ付きの executor を派生させ、インターセプターがそのフラグを尊重するようにしてください：

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
}

// Bind the supplied executor to both soft-delete and RLS at startup.
function userVisibility(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),
    findActive: (id: number) =>
      executor.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
  }
}
```

メタデータチャネルはスコープが限定されています：明示的にキーを読み取るプラグインのみがそれに反応し、他のすべてのインターセプターは引き続き実行されます。ファーストパーティの soft-delete プラグインや audit プラグインが `findWithDeleted()`、`restore()`、および旧値のキャプチャを実装するのもこの仕組みです。プラグインはこの方法で*動作上の*オプトアウト（行の可視性、詳細度）を尊重できますが、セキュリティバイパスは決して尊重してはなりません — このチャネルは executor を保持するすべての呼び出し元からアクセス可能です。

:::danger{title="getRawDb はすべてのプラグインをバイパスします"}
`getRawDb(executor)` は、セキュリティプラグインを含め、**すべての**インターセプションが無効化された生の Kysely インスタンスを返します。`getRawDb` を使って `findWithDeleted()` を実装するのは、まさに Kysera 0.9 で削除されたアンチパターンです：RLS と組み合わせると、他テナントの行が漏洩しました。`getRawDb` は本質的にプラグイン不要な内部処理（方言の検出など）にのみ使用し、行の可視性のオプトアウトには決して使わないでください。
:::

## プラグインツールキット（@kysera/core） {#plugin-toolkit-kyseracore}

`@kysera/core` は、ファーストパーティプラグインの基盤となっている小さなプラグインベースツールキットをエクスポートします。一貫したオプション、デフォルト値、テーブルフィルタリングを実現するために使用してください：

```typescript example
import {
  createPluginConfig,
  createPluginMetadata,
  shouldApplyToTable,
  PLUGIN_PRIORITIES,
  type BasePluginOptionsWithPrimaryKey
} from '@kysera/core'
import type { Plugin } from '@kysera/executor'

// Extend the base options: logger + tables/excludeTables (+ primaryKeyColumn)
export interface MyPluginOptions extends BasePluginOptionsWithPrimaryKey {
  myColumn?: string
}

export const myPlugin = (options: MyPluginOptions = {}): Plugin => {
  // Resolve defaults once: logger → silentLogger, primaryKeyColumn → 'id', ...
  const config = createPluginConfig('my-plugin', options)

  return {
    ...createPluginMetadata('@myorg/my-plugin', '1.0.0', {
      priority: PLUGIN_PRIORITIES.FILTER // 500
    }),

    interceptQuery(qb, context) {
      // Consistent whitelist/blacklist filtering across the ecosystem
      if (!shouldApplyToTable(context.table, config)) {
        return qb
      }
      // ... plugin logic
      return qb
    }
  }
}
```

| エクスポート | 目的 |
| ------ | ------- |
| `BasePluginOptions` | すべてのプラグインが受け入れるべき標準オプション：`logger` と `TableFilterConfig` のフィールド（`tables`、`excludeTables`） |
| `BasePluginOptionsWithPrimaryKey` | `primaryKeyColumn`（デフォルト `'id'`）を追加 |
| `createPluginConfig(name, options)` | デフォルト値を適用してオプションを設定オブジェクトに解決 |
| `createPluginMetadata(name, version, options?)` | `name`/`version`/`priority`/`dependencies`/`conflictsWith` ブロックを構築 |
| `PLUGIN_PRIORITIES` | 優先度ティア：`CONTEXT` 1100、`SECURITY` 1000、`FILTER` 500、`TRANSFORM` 100、`AUDIT` 50、`DEFAULT` 0、`DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | ホワイトリスト/ブラックリストのマッチング — `tables` ホワイトリストは `excludeTables` より優先されます |

## 型安全性 {#type-safety}

### 拡張リポジトリ型を定義する {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### オプションスキーマをエクスポートする {#export-options-schema}

```typescript example standalone
import { z } from 'zod'

export const SoftDeleteOptionsSchema = z.object({
  deletedAtColumn: z.string().default('deleted_at'),
  includeDeleted: z.boolean().default(false),
  tables: z.array(z.string()).optional(),
  primaryKeyColumn: z.string().default('id')
})

export type SoftDeleteOptions = z.infer<typeof SoftDeleteOptionsSchema>
```

## プラグインのテスト {#testing-plugins}

### ユニットテスト {#unit-tests}

```typescript
import { describe, it, expect } from 'vitest'
import { myPlugin } from '../src'

describe('MyPlugin', () => {
  it('should create plugin with default options', () => {
    const plugin = myPlugin()

    expect(plugin.name).toBe('@myorg/my-plugin')
    expect(plugin.version).toBe('1.0.0')
  })

  it('should extend repository', () => {
    const plugin = myPlugin()

    const repo = {
      tableName: 'users',
      executor: {} as any,
      findAll: async () => []
    }

    const extended = plugin.extendRepository!(repo)

    expect(extended).toHaveProperty('myCustomMethod')
  })
})
```

### 統合テスト {#integration-tests}

```typescript
import { createORM } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { myPlugin } from '../src'

describe('MyPlugin Integration', () => {
  it('should work with createORM', async () => {
    const orm = await createORM(db, [myPlugin()])

    const repo = orm.createRepository(createUserRepository)

    const result = await repo.myCustomMethod()
    expect(result).toBe('result')
  })

  it('should work with executor directly', async () => {
    const executor = await createExecutor(db, [myPlugin()])

    // Query interception works with executor
    const users = await executor.selectFrom('users').selectAll().execute()

    // Plugin filtering applied automatically
    expect(users.every(u => u.is_active === true)).toBe(true)
  })
})
```

## ベストプラクティス {#best-practices}

### 1. セマンティックバージョニングを使用する {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. 制限事項をドキュメント化する {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. エラーを適切に処理する {#3-handle-errors-gracefully}

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

const descriptions: Plugin = {
  name: '@myorg/descriptions',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo)) return repo
    return { ...repo, describeTable: () => repo.tableName }
  }
}
```

### 4. 設定をサポートする {#4-support-configuration}

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface MyPluginOptions { enabled?: boolean }

function myPlugin({ enabled = true }: MyPluginOptions = {}): Plugin {
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    interceptQuery(qb, context) {
      if (enabled) context.metadata['tracked'] = true
      return qb
    }
  }
}
```

### 5. ロギングを使用する {#5-use-logging}

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

function myPlugin(options: { logger?: KyseraLogger } = {}): Plugin {
  const logger = options.logger ?? silentLogger
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() { logger.debug('Plugin ready') },
    onDestroy() { logger.debug('Plugin stopped') }
  }
}
```

### 6. 依存関係と優先度を宣言する {#6-declare-dependencies-and-priority}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  // Dependencies: Must load after these plugins
  dependencies: ['@kysera/soft-delete'],

  // Conflicts: Cannot be used with these plugins
  conflictsWith: ['@other/similar-plugin'],

  // Priority: Higher runs first (default: 0)
  // 1100: Schema/context plugins
  // 1000: Security plugins (RLS)
  //  500: Filter plugins (soft-delete)
  //  100: Transform plugins (timestamps)
  //   50: Audit plugins
  //    0: Standard plugins (default)
  priority: 100
})
```

**プラグイン順序の解決:**

1. 依存関係によるトポロジカルソート
2. 優先度によるソート（高い順）
3. 名前によるアルファベット順（安定性のため）

**検証:**

- 重複する名前 → `PluginValidationError`
- 不足している依存関係 → `PluginValidationError`
- 循環依存 → `PluginValidationError`
- 競合 → `PluginValidationError`

## 完全な例: ライフサイクルを持つキャッシュプラグイン {#complete-example-cache-plugin-with-lifecycle}

このプラグインは、明示的なキーによって公開文字列値をキャッシュします。返されたオブジェクトを `createExecutor` に登録し、読み取りと書き込みの前後でその `get`、`set`、`invalidate` メソッドを使用してください。プライベートなクエリ結果をこの共有キャッシュに入れないでください。`destroyExecutor` はクリーンアップタイマーを停止し、エントリをクリアします。

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { z } from 'zod'

export const CachePluginOptionsSchema = z.object({
  ttl: z.number().int().positive().default(60000),
  maxSize: z.number().int().positive().default(100),
  enabled: z.boolean().default(true)
})

type CachePluginOptions = z.input<typeof CachePluginOptionsSchema>

function cachePlugin(options: CachePluginOptions = {}) {
  const { ttl, maxSize, enabled } = CachePluginOptionsSchema.parse(options)
  const cache = new Map<string, { value: string; expires: number }>()
  let timer: ReturnType<typeof setInterval> | undefined

  function get(key: string): string | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expires > Date.now()) return entry.value
    cache.delete(key)
    return undefined
  }

  const plugin = {
    name: '@kysera/cache',
    version: '1.0.0',
    onInit() {
      if (!enabled || timer !== undefined) return
      timer = setInterval(() => {
        for (const key of cache.keys()) get(key)
      }, 60000)
    },
    onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      cache.clear()
    }
  } satisfies Plugin

  return {
    ...plugin,
    get,
    set(key: string, value: string) {
      if (timer === undefined) return
      cache.delete(key)
      if (cache.size >= maxSize) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, { value, expires: Date.now() + ttl })
    },
    invalidate(key: string) {
      cache.delete(key)
    }
  }
}
```

### ライフサイクルのベストプラクティス {#lifecycle-best-practices}

1. **onInit**: リソースのセットアップ（接続、インターバル、キャッシュ）
2. **interceptQuery/extendRepository**: プラグイン機能の実装
3. **onDestroy**: メモリリークを防ぐためのリソースのクリーンアップ

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface Resource {
  cleanup(): void
  close(): Promise<void>
}

// Inject an application-owned factory and close only what the plugin opens.
function myPlugin(open: () => Promise<Resource>): Plugin {
  let resource: Resource | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    async onInit() {
      resource = await open()
      timer = setInterval(() => resource?.cleanup(), 60000)
    },
    async onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      await resource?.close()
      resource = undefined
    }
  }
}
```
