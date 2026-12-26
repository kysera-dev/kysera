---
title: "はじめに"
description: "Kysely向けの型安全なリポジトリ、関数型クエリ、プラグイン"
slug: "/ja/docs/introduction"
locale: "ja"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

単一のKyselyエグゼキュータを共有しながら、バリデーション付きの書き込みにはリポジトリを、読み取りには関数型クエリを使用できます。

## Kyseraとは？ {#what-is-kysera}

Kyseraは [Kysely](https://kysely.dev) を基盤として構築されています。テーブル型を定義し、使用するリポジトリ、クエリ、プラグインを選択できます。Kyseraはエンティティの追跡、遅延読み込み、トランザクション境界の管理をアプリケーション側に委ねます。

- **統合実行レイヤー** (`@kysera/executor`) - あらゆるクエリパターンを横断するプラグインインターセプションの基盤
- **リポジトリパターン** - バリデーション非依存の設計（Zod、Valibot、TypeBox、またはネイティブに対応）
- **関数型DAL** - 型推論されたクエリとコンテキストベースのトランザクション
- **プラグインシステム** - 論理削除、監査ログ、タイムスタンプ、RLS向けの共有クエリインターセプタおよびリポジトリ固有の拡張機能
- **インフラストラクチャユーティリティ**（ヘルスチェック、リトライ、サーキットブレーカー）をオプトインパッケージとして提供
- **外部依存ゼロ**（コアパッケージにおいて）
- **完全なTypeScript対応**（strictモードをサポート）
- **クロスランタイム互換性** - Node.js >=22.0.0、Bun >=1.0.0、Deno（実験的サポート）

## 設計思想 {#philosophy}

> 「最小限から始め、必要に応じて拡張し、透明性を保つ。」

### コア原則 {#core-principles}

1. **最小限のコア、すべてはオプトイン**
   - コアには必須ユーティリティ（~8KB）のみを収録：エラー、ページネーション、型、ロガー
   - インフラストラクチャ（ヘルスチェック、リトライ、シャットダウン）は独立したオプトインパッケージ
   - リポジトリパターンは任意
   - すべての機能がオプトインのプラグイン
   - ツリーシェイキング可能なESMアーキテクチャ

2. **暗黙より明示**
   - すべての操作が追跡可能
   - 隠れたコンテキスト伝播なし
   - トランザクション境界が明確
   - 自動的な暗黙的挙動なし

3. **バリデーション非依存の設計**
   - 任意のバリデーションライブラリを使用可能：Zod、Valibot、TypeBox、またはなし
   - ライブラリから独立するための `ValidationSchema` アダプタインターフェース
   - 既存のZodスキーマとの後方互換性

4. **デュアルAPIアプローチ**
   - **リポジトリパターン**: 構造化されたアクセスのためのバリデーション付きCRUD操作
   - **関数型DAL**: 複雑な操作のためのコンテキスト受け渡しを伴う型推論クエリ

5. **プロダクションファースト設計**
   - `@kysera/infra` によるヘルスチェック（オプトイン）
   - グレースフルシャットダウンのサポート
   - サーキットブレーカーとリトライロジック
   - 包括的なエラーハンドリング

## パッケージ概要 {#package-overview}

### コアパッケージ {#core-packages}

| パッケージ                                 | 説明                                                   | サイズ |
| ------------------------------------------ | ------------------------------------------------------ | ------ |
| [@kysera/core](/ja/docs/api/core)          | エラーハンドリング、ページネーション、型、ロガー       | ~8KB   |
| [@kysera/executor](/ja/docs/api/executor)  | 統合実行レイヤー（プラグイン基盤）                     | ~9KB   |
| [@kysera/repository](/ja/docs/api/repository) | バリデーションアダプタを備えたリポジトリパターン    | ~22KB  |
| [@kysera/dal](/ja/docs/api/dal)            | 関数型データアクセスレイヤー（DAL）                    | ~4KB   |

### インフラストラクチャパッケージ（オプトイン） {#infrastructure-packages-opt-in}

| パッケージ                                     | 説明                                                       | サイズ |
| ---------------------------------------------- | ---------------------------------------------------------- | ------ |
| [@kysera/dialects](/ja/docs/api/dialects)      | データベースアダプタとスキーマイントロスペクション         | ~22KB  |
| [@kysera/infra](/ja/docs/api/infra)            | ヘルスチェック、リトライ、サーキットブレーカー、シャットダウン | ~12KB  |
| [@kysera/debug](/ja/docs/api/debug)            | クエリログ、プロファイリング、SQLフォーマット              | ~5KB   |
| [@kysera/testing](/ja/docs/api/testing)        | テストユーティリティ（トランザクションロールバック、ファクトリ） | ~6KB   |
| [@kysera/migrations](/ja/docs/api/migrations)  | ドライラン対応のマイグレーションシステム                   | ~14KB  |

### プラグイン {#plugins}

| パッケージ                                           | 説明                       | サイズ |
| ---------------------------------------------------- | -------------------------- | ------ |
| [@kysera/soft-delete](/ja/docs/plugins/soft-delete)  | 論理削除プラグイン         | ~4KB   |
| [@kysera/audit](/ja/docs/plugins/audit)              | 監査ログプラグイン         | ~11KB  |
| [@kysera/timestamps](/ja/docs/plugins/timestamps)    | 自動タイムスタンププラグイン | ~4KB   |
| [@kysera/rls](/ja/docs/plugins/rls)                  | 行レベルセキュリティプラグイン | ~53KB  |

## アーキテクチャ {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## クイックサンプル {#quick-example}

### プラグイン付きリポジトリパターン {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### プラグイン付き関数型DAL {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## 動作要件 {#requirements}

- **ランタイム**: Node.js >=22.0.0、Bun >=1.0.0、またはDeno（実験的サポート）
- **TypeScript**: ^6.0.3（最適な型推論のために推奨）
- **Kysely**: >=0.29.0（ピア依存関係）
- **リポジトリバリデーション**は任意です。Zod ^4.3.6、Valibot、TypeBox、またはカスタムアダプタを使用できます。`@kysera/migrations` には Zod ^4.3.6 が必要です。
- **モジュールシステム**: ESMのみ（CommonJS非対応）

## サポート対象データベース {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## 次のステップ {#next-steps}

- [クイックスタート](/ja/docs/getting-started) - 5分で完了するセットアップガイド
- [コアコンセプト](/ja/docs/core-concepts/overview) - アーキテクチャの理解
- [APIリファレンス](/ja/docs/api/overview) - すべてのパッケージを閲覧
- [CLI](/ja/docs/cli/overview) - プロジェクトの初期化とマイグレーションの実行
