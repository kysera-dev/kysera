---
title: "アーキテクチャ"
description: "Kyseraのアーキテクチャ設計とパターンの理解"
slug: "/ja/docs/core-concepts/architecture"
locale: "ja"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# アーキテクチャ {#architecture}


Kysera は、柔軟性、型安全性、本番環境への対応力を考慮して設計された、モジュール式のレイヤードアーキテクチャを採用しています。このアーキテクチャは、**コアユーティリティ** → **Executor（基盤）** → **データアクセスパターン（DAL/Repository）** という3つのコアレイヤーで構成されています。

## 設計原則 {#design-principles}

### 1. 最小限のコア、すべてオプショナル {#1-minimal-core-optional-everything}

コアパッケージは意図的に最小限（約8KB）に抑えられています：

- エラーハンドリングとエラーコード
- ページネーションヘルパー（オフセットベースおよびカーソルベース）
- 型定義（Executor、Timestamps など）
- ロガーインターフェース

インフラストラクチャユーティリティ（ヘルスチェック、リトライ、デバッグ、テスト）は、オプトインの別パッケージになっています：

- `@kysera/infra` - ヘルスチェック、リトライ、サーキットブレーカー、シャットダウン
- `@kysera/debug` - クエリロギング、プロファイリング、SQL フォーマット
- `@kysera/testing` - テストユーティリティ（トランザクションロールバック、ファクトリ）

その他すべて（リポジトリパターン、プラグイン）はオプショナルであり、ツリーシェイク可能です。

### 2. 最小限の外部依存関係 {#2-minimal-external-dependencies}

コアパッケージのランタイム依存関係は最小限です：

- `@kysera/executor` はランタイム依存関係がゼロです（ピア依存関係として `kysely` のみ）
- `@kysera/core` は `@kysera/executor` を依存関係として記載していますが、そこから型のみをインポートします
- その他のコアパッケージはすべて、Kysera の内部パッケージのみに依存します

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

これにより次のメリットが得られます：

- 最小限のセキュリティ対象領域
- 間接的な依存関係による肥大化の排除
- コード実行の完全な制御
- ツリーシェイク可能なエクスポート

### 3. ESM専用アーキテクチャ {#3-esm-only-architecture}

Kysera はモダンな環境向けに ESM 専用となっています：

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

メリット：

- モジュール読み込みの高速化
- より優れたツリーシェイキング
- Deno および Bun との互換性
- CommonJS のオーバーヘッドなし

### 4. TypeScript Strictモード {#4-typescript-strict-mode}

すべてのパッケージで最も厳格な TypeScript 設定を使用しています：

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## 3層アーキテクチャ {#3-layer-architecture}

モダンなアーキテクチャでは、**@kysera/executor** が基盤レイヤーとなります：

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

実線のパスがクエリパスです：アプリケーションがリポジトリまたは DAL クエリを呼び出すと、executor が登録されたプラグインをクエリビルダーに適用し、最終的な SQL が Kysely を通じてデータベースに対して実行されます。図が省略している詳細：

- **プラグイン**は executor に一度登録すると（`createExecutor(db, [...])`）、それ以降、どのデータアクセスパターンが発行したかにかかわらず、すべてのクエリをインターセプトします。
- **@kysera/executor** は約8KBでランタイム依存関係がゼロです。その `KyseraExecutor` 型は `Kysely<DB>` を拡張しているため、Kysely インスタンスが期待される場所ならどこにでもそのまま渡せます。
- **ユーティリティパッケージ**はクエリパスの内部ではなく、スタックの横に配置されます：`@kysera/core`（約8KB）はパターンパッケージおよびプラグインパッケージのランタイム依存関係であり、`@kysera/infra`、`@kysera/debug`、`@kysera/testing` はオプトインで、他のどのパッケージからも依存されていません。

### 依存関係フロー {#dependency-flow}

矢印は、あるパッケージからその依存先を指しています：

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

2つのエッジについて補足します：`@kysera/core` は `@kysera/executor` を依存関係に記載していますが型のみをインポートするため、コアバンドルに executor のコードは含まれません。また、`@kysera/audit`、`@kysera/rls`、`@kysera/timestamps` はリポジトリ拡張のために `@kysera/repository` をピア依存関係として追加宣言していますが、`@kysera/soft-delete` には不要です。

## リポジトリファクトリパターン {#repository-factory-pattern}

ファクトリパターンにより、クリーンな依存性注入が可能になります：

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## プラグインアーキテクチャ {#plugin-architecture}

プラグインは `@kysera/executor` 基盤レイヤーを通じて機能を拡張します：

### Executorを通じたプラグインフロー {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. クエリインターセプター（Repository と DAL の両方で動作） {#1-query-interceptors-work-with-both-repository--dal}

executor を通じて実行前にクエリを変更します：

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. リポジトリ拡張（Repository のみで動作） {#2-repository-extensions-work-with-repository-only}

リポジトリに新しいメソッドを追加します：

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## パフォーマンス特性 {#performance-characteristics}

| パッケージ         | サイズ      | オーバーヘッド            | 依存関係     |
| ------------------ | ----------- | ------------------------- | ------------ |
| @kysera/core       | 約8KB       | 最小                      | executor     |
| @kysera/executor   | 約8KB       | &lt;0.1ms（インターセプターなし） | 0            |
|                    |             | &lt;0.2ms（インターセプターあり） | (kysely peer)|
| @kysera/repository | 約22KB      | クエリあたり &lt;0.3ms    | executor, dal, core|
| @kysera/dal        | 約4KB       | クエリあたり &lt;0.2ms    | executor, core|
| @kysera/infra      | 約12KB      | クエリあたり &lt;0.2ms    | core         |
| @kysera/debug      | 約5KB       | クエリあたり &lt;0.1ms    | core         |
| @kysera/testing    | 約6KB       | 開発時のみ                | core         |
| プラグイン         | 各4-12KB    | クエリあたり &lt;0.1ms    | executor, core|

### ベンチマーク {#benchmarks}

- カーソルページネーション: 72K クエリ/秒
- デバッグプラグイン: メモリ管理込みで 18K クエリ/秒
- カーソルエンコーディング: 4-5M 操作/秒
