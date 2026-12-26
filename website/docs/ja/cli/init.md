---
title: "init"
description: "新しい Kysera プロジェクトを初期化する"
slug: "/ja/docs/cli/init"
locale: "ja"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

対話プロンプトまたはコマンドラインオプションを使用して、[Kysera CLI](/ja/docs/cli/overview#installation) でスタータープロジェクトを生成します。CLI は新しいプロジェクトの `.npmrc` に [Omnitron レジストリ URL](/ja/docs/getting-started#prerequisites) を書き込みます。また、pnpm の場合は `pnpm-workspace.yaml`、Yarn の場合は `.yarnrc.yml` も生成します。生成される設定には認証情報は含まれず、既存のユーザー設定は変更されません。

スターターには Node.js 22.18.0 以降が必要です。Kysera パッケージは CLI のバージョンに固定され、Kysely および選択したドライバーには CLI の依存関係バージョン範囲が使用されます。PostgreSQL および SQLite の TypeScript テンプレートには、各ドライバーの型定義が含まれています。

生成される `checkConnection()` は `SELECT 1` を実行するため、最初のマイグレーション前でも動作します。クエリが失敗すると、basic スターターはゼロ以外のステータスコードで終了し、REST のヘルスルートは HTTP 503 を返し、GraphQL のヘルスリゾルバは `unhealthy` を返します。

## 使い方 {#usage}

```bash
kysera init [project-name]
```

ターミナルで対話的にセットアップする場合は、プロジェクト名を省略してください。スクリプトで使用する場合は、プロジェクト名とオプションを明示的に指定します。`--json` はサポートされておらず、ファイルが書き込まれる前にエラーで終了します。

:::caution{title="カレントディレクトリ"}
名前を指定するディレクトリは新規作成されるもの、または空である必要があります。`kysera init .` は無関係なファイルと共存できます。書き込み前に予定パスをチェックし、既存ファイルの上書きを拒否します。パッケージマネージャーの設定ファイル、ロックファイル、または `node_modules` が存在すると `REGISTRY_CONFLICT` が発生することがあります。その場合は新しいディレクトリを選択してください。

Git が有効な場合、既存の `.git` や環境内の明示的な Git ターゲットがあると `GIT_TARGET_CONFLICT` が発生します。初期化時は生成されたファイルのみをコミットしようとします。Git コミットやインストールを実行する前にファイルを確認したい場合は、`--no-git --no-install` を使用してください。インストーラーが失敗した場合は、報告された問題を修正してから、生成されたプロジェクト内で選択したパッケージマネージャーのインストールコマンドを実行してください。
:::

## オプション {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## テンプレート {#templates}

以下のツリーは TypeScript テンプレートを示しています。すべてにデータベースモジュールとサンプルの環境変数ファイルが含まれます。PostgreSQL および MySQL プロジェクトには `SECURITY.md` も含まれます。

### basic {#basic}

コアパッケージのみを含む最小構成：

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Express.js REST API 構成：

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Apollo GraphQL サーバー構成：

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

モノレポのディレクトリ構成：

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

monorepo テンプレートでは、`--package-manager pnpm` を指定すると `pnpm-workspace.yaml` に `apps/*` と `packages/*` が追加されます。その他の pnpm テンプレートでは `.` が使用されます。タスクのオーケストレーションが必要な場合は、独自の Turbo 設定を追加してください。

## 利用可能なプラグイン {#available-plugins}

選択したパッケージは依存関係として追加され、CLI 設定で有効としてマークされます。スターターの `database` モジュールは Kysely インスタンスを作成します。プラグインのランタイム動作を有効にするには、[`createExecutor`](/ja/docs/api/executor) または [`createORM`](/ja/docs/api/repository) でプラグインを登録してください。

- `timestamps` - 自動的な created_at / updated_at 管理
- `soft-delete` - 論理削除機能
- `audit` - 監査ログ記録
- `rls` - 行レベルセキュリティ（Row-Level Security）

## 使用例 {#examples}

### 対話モード {#interactive-mode}

```bash
kysera init
```

### 非対話モード {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### JavaScript プロジェクト {#javascript-projects}

Kysera 0.10.7 以降、`--no-typescript` を指定すると ESM 形式の JavaScript ソースファイル、`kysera.config.js`、および `eslint.config.js` が生成されます。`tsconfig.json`、TypeScript のビルド／型チェックスクリプト、および TypeScript 専用の開発依存関係は省略されます。生成されるマイグレーションファイルは `{timestamp}_{name}.js` パターンになります。

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

生成される `migrate:create` スクリプトは `--no-ts` を渡します。CLI を直接呼び出す場合は `kysera migrate create create_users --no-ts` を使用してください。アプリケーションは `src/index.js` から実行され、`npm run dev` は Node のウォッチモードを使用します。

## 生成されるファイル {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

マイグレーションの状態はデフォルトの `migrations` テーブルで追跡されます。別のテーブル名が必要な場合のみ `migrations.tableName` を設定してください。

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

このファイルを `.env` にコピーし、既存のデータベース用の認証情報を設定してください。CLI は作業ディレクトリの `.env` を読み込み、環境変数にすでに設定されている値は保持します。スタンドアロンスターターは `process.env` を参照します。コンパイル済みの TypeScript スターターで Node を実行する場合は、このファイルを明示的に読み込んでください。

```bash
npm run build
node --env-file=.env dist/index.js
```
