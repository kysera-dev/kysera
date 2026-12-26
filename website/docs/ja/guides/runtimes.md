---
title: "Node.js、Bun、Deno"
description: "各 JavaScript ランタイムでの Kysera の実行 — 動作保証の範囲、テスト対象、ランタイム別セットアップ"
slug: "/ja/docs/guides/runtimes"
locale: "ja"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js、Bun、Deno {#node-js-bun-and-deno}

Kysera は 3 つの主要なサーバーサイド JavaScript ランタイムすべてを対象としています。このガイドでは、各パッケージにおける「クロスランタイム」の具体的な意味、ランタイム固有となる部分（主にドライバー）、および各ランタイムでのセットアップ手順について説明します。

## 本ガイドにおけるクロスランタイムの意味 {#what-cross-runtime-means-here}

- **ESM 専用。** すべてのパッケージは `"type": "module"` を指定し、ESM エクスポートのみを提供します（CommonJS ビルドはありません）。
- **プラットフォーム非依存のビルド。** パッケージは Node 固有のシムや CJS 相互運用コードを含まないプレーンなモダン ESM としてバンドルされており、ランタイム固有の部分（Node 組み込みモジュールやデータベースドライバー）はバンドルの外部に残されます。
- **Kysely は 13 個のライブラリのピア依存関係（peer dependency）です。** 使用するデータベースのドライバーと一緒にインストールしてください。CLI は Kysely とサポート対象ドライバーを直接依存関係として宣言しています。
- **Node 組み込みモジュールは最小限にとどめ、`node:` プレフィックス付きで使用しています。** これにより Node、Bun、Deno のすべてで解決できます。
  - `node:crypto` は、`@kysera/core/cursor-crypto` での署名付きカーソルページネーション、および CLI と `@kysera/testing` での公開鍵検証に使用されます。
  - `node:async_hooks` — `@kysera/rls` でのコンテキスト伝播に `AsyncLocalStorage` を使用します。3 つのランタイムすべてでサポートされています。
- **環境が真に異なる箇所では、ランタイムの決め打ちではなく実行時検出を行います。** 環境変数には `getEnv`（後述）を使用し、`@kysera/infra` のシャットダウンヘルパーはプロセスシグナルのサポート有無を確認し、利用できない場合は警告を出して手動シャットダウン（`createShutdownController`）へフォールバックします。

ライブラリ群は **Node.js >= 22** および **Bun >= 1.0** を動作要件として宣言しています。CLI と CLI が生成するプロジェクトでは **Node.js >= 22.18.0** が必要です。Deno には `engines` に相当する指定がありませんが、`npm:` 指定子をサポートする最近のバージョンの Deno を前提としています。

### テスト済み vs 動作見込み {#tested-vs-expected-to-work}

動作保証の範囲を正確に示します。

- フルテストスイート（ユニットテスト + PostgreSQL、MySQL、SQLite に対するマルチデータベース統合テスト）は **Node.js** 上で実行されます。CI では Node 22.x および 24.x を使用しています。
- **Bun** と **Deno** は共通のスモークテスト（`test/runtime-compatibility.mjs`）で検証されています。各ランタイム上で 13 パッケージすべてをインポートし、ランタイム依存の機能（`node:crypto` によるカーソル署名、`node:async_hooks` による RLS コンテキスト）をテストします。

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- データベース**ドライバー**の自動テストは Node 上でのみ実行されています。Bun および Deno では、下記のドライバーは各ランタイム自身のサポート状況に従って動作すると見込まれますが、本リポジトリの自動テストマトリクスには含まれていません。

## 環境変数: `getEnv` {#environment-variables-getenv}

`@kysera/core` の `getEnv` は、どのランタイムでも環境変数を読み取ります（Node.js と Bun では `process.env`、Deno では `Deno.env.get()`）。ブラウザ環境や、`--allow-env` なしで実行された Deno では、例外をスローせず `undefined` を返します。

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## ランタイム固有の部分はドライバー {#drivers-are-the-runtime-specific-part}

Kysera 自体はダイアレクト非依存であり、ランタイム上の制約は Kysely のダイアレクトとその下位ドライバーに由来します。Kysely 0.29 には `PostgresDialect`（`pg`）、`MysqlDialect`（`mysql2`）、`SqliteDialect`（`better-sqlite3` 互換ハンドル）、`MssqlDialect`（`tedious` + `tarn`）が同梱されています。

| ダイアレクト / ドライバー | Node.js ≥ 22 | Bun ≥ 1.0 | Deno |
| --- | --- | --- | --- |
| `PostgresDialect` + `pg` | 本リポジトリでテスト済み | 動作見込み | `npm:pg` 経由で動作見込み |
| `SqliteDialect` + `better-sqlite3` | 本リポジトリでテスト済み | 動作見込み（Node-API） | 非推奨（ネイティブアドオン） |
| `MysqlDialect` + `mysql2` | 本リポジトリでテスト済み | 動作見込み | 本ドキュメントの対象外 |
| `MssqlDialect` + `tedious` | サポート対象 | 本ドキュメントの対象外 | 本ドキュメントの対象外 |

:::tip

Bun で SQLite を使用する場合は `better-sqlite3` を推奨します。これは本リポジトリ自身のテストスイートで使用しているドライバーであり、Bun は通常の Node-API モジュールとして読み込みます。Bun 組み込みの `bun:sqlite` を使用する場合はサードパーティ製の Kysely ダイアレクトが必要になりますが、本プロジェクトでは使用もテストも行っていません。採用する場合は、ご自身のワークロードで十分に検証してください。

:::

Deno ではネイティブアドオンを避け、SQLite ではなくネットワークデータベース（`npm:pg` 経由の PostgreSQL が最も手軽です）を選択してください。

## ランタイム別のブートストラップ {#per-runtime-bootstrap}

Kysera のコード自体はどこでも同じように動作し、異なるのはドライバーのインポートと接続セットアップだけです。

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (better-sqlite3 経由の SQLite) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

`bun run app.ts` で実行できます。ビルド手順は不要で、Bun が TypeScript を直接実行します。

### Deno (npm: 指定子経由の PostgreSQL) {#deno-postgresql-via-npm-specifiers}

`npm:` インポートを解決する前に、プロジェクトの `.npmrc` が [Omnitron レジストリ](/ja/docs/getting-started#prerequisites) を指すように設定してください。生成された Deno ロックファイルはコミットしてください。

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

大規模なプロジェクトでは、`npm:` 指定子を `deno.json` の `imports` マップに移すことで、ソースファイル側では素の `kysely` / `@kysera/*` インポートを使い、ランタイム間のポータビリティを維持できます。

Deno に関する 2 つの注意点:

- `getEnv` には `--allow-env` が必要です。指定しない場合、例外をスローする代わりに `undefined` を返します。
- Deno では組み込みモジュールのインポートに `node:` プレフィックスが必要です。Kysera の公開ビルドではビルド後処理でバンドラーが除去したプレフィックスを復元しているため、この点はすでに保証されており、`@kysera/core/cursor-crypto` と `@kysera/rls` は Deno でも問題なく読み込めます。

## 関連ドキュメント {#related}

- [はじめに](/ja/docs/getting-started)
- [マルチデータベース設定](/ja/docs/guides/multi-database) — ダイアレクトごとの詳細な接続セットアップ
- [本番運用](/ja/docs/guides/production) — ヘルスチェック、レジリエンス、シャットダウン
- [トラブルシューティング](/ja/docs/guides/troubleshooting)
