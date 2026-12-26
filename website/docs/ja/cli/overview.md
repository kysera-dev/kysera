---
title: "CLI の概要"
description: "Kysera CLI ツールの概要とインストール"
slug: "/ja/docs/cli/overview"
locale: "ja"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Kysera 用のコマンドラインインターフェースです。データベース管理、マイグレーション、コード生成などを提供します。

## インストール {#installation}

CLI には Node.js 22.18 以降を使用してください。プロジェクトルートで [Omnitron レジストリ](/ja/docs/getting-started#prerequisites) を設定します。このレジストリは `@xec-sh/kit` も提供し、サードパーティ依存関係をプロキシします。パッケージの読み取りにログインは不要です。

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## クイックスタート {#quick-start}

設定済みのプロジェクトから以下のコマンドを実行します。スターターは独自のレジストリ設定を作成します。新しいディレクトリと空の開発用データベースを使用してください。依存関係をインストールする前にファイルを確認したい場合は、`--no-install` を付けて実行し、その後生成されたプロジェクト内で `npm install` を実行してください。

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## グローバルオプション {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

グローバルフラグはサブコマンドの**前と後のどちらでも**認識されます（`kysera --json migrate status` と `kysera migrate status --json` は同じ動作をします）。サブコマンド側で同じフラグが定義されている場合は、サブコマンドに指定された値が優先されます。

ルートコマンドでは `--version` と `--quiet` をあえてロングオプション専用として登録しているため、`-v` や `-q` などの 1 文字短縮オプションは常に呼び出したサブコマンド側に渡されます。たとえば `kysera migrate status -v` は詳細出力を有効にし、`kysera query analyze -q "SELECT 1"` はクエリを渡します。

## CLI の仕様と保証 {#cli-contracts}

これらはすべてのコマンドに共通する仕様です。安心してスクリプトを構築できます。

- **stdout はデータ、stderr は診断情報。** 結果（JSON、テーブル、生成された SQL）は stdout に出力され、進捗メモ、警告、エラーは stderr に出力されます。`kysera migrate list --json > list.json` でスピナーのノイズが混入することはありません。
- **JSON は出力形式であり、操作の同意ではない。** JSON 結果を返すコマンドは stdout に出力し、エラー時は stderr に JSON ドキュメント（`{ "error": { name, message, code, suggestions } }`）を出力します。JSON モードでは対話的な編集を実行できません。プロジェクトのスキャフォールディングには JSON 結果のコントラクトがないため、`init --json` は書き込み前に失敗します。
- **終了コード。** 成功時は `0`、失敗時は `1` を返します。`--help` および `--version` は `0` で終了します。`kysera doctor` は失敗したチェックがなければ（警告があっても）`0` で終了します。
- **確認は明示的に行う。** 保護されたスキーマの作成や複製、パージ、監査の復元、プラグインの一括変更、設定のリセット、自動修正には明示的な確認が必要です。両方の TTY ストリームがない場合や JSON モードでは、`--force` が指定されない限り `CONFIRMATION_REQUIRED` で失敗します。拒否やプロンプトのキャンセルが同意として扱われることはありません。
- **ドライランのサポートは明示的である。** 選択したコマンドのヘルプに `--dry-run` が記載されている必要があります。記載されていない場合は実行前に `DRY_RUN_UNSUPPORTED` で停止します。マイグレーションや監査/RLS ジェネレーターは書き込みを行わないプレビューを実装しています。
- **起動動作。** コマンドツリーは即時登録され、重い依存関係は遅延ロードされます。
- **パッケージのバージョン。** `kysera --version` は `@kysera/cli` パッケージのバージョンを出力します。

## コマンドグループ {#command-groups}

### [init](/ja/docs/cli/init) {#init}

プロジェクト名を省略すると対話的セットアップが開始され、名前とオプションを指定するとスクリプト実行になります。

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/ja/docs/cli/doctor) {#doctor}

環境、設定、ドライバー、およびデータベースの健全性を診断します。

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/ja/docs/cli/migrate) {#migrate}

`@kysera/migrations` を基盤としたデータベースマイグレーション管理です（アドバイザリーロック、チェックサム検証対応）。

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/ja/docs/cli/generate) {#generate}

データベーススキーマからのコード生成です（エイリアス: `kysera g`）。

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/ja/docs/cli/db) {#db}

データベースユーティリティです。

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/ja/docs/cli/schema) {#schema}

マルチテナントアーキテクチャ向けの PostgreSQL スキーマ管理です。

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/ja/docs/cli/health) {#health}

ヘルスモニタリングです。

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/ja/docs/cli/test) {#test}

テスト環境管理です。

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/ja/docs/cli/audit) {#audit}

監査ログと履歴追跡です。

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/ja/docs/cli/rls) {#rls}

`defineRLSSchema` モジュールからネイティブな PostgreSQL Row-Level Security を生成・管理します。

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/ja/docs/cli/debug) {#debug}

デバッグおよびパフォーマンス分析ツールです。

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/ja/docs/cli/query) {#query}

データベースクエリユーティリティです。

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/ja/docs/cli/repository) {#repository}

リポジトリのイントロスペクションと管理です。

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/ja/docs/cli/plugin) {#plugin}

プラグインの管理と設定です。

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## 設定 {#configuration}

プロジェクトルートに `kysera.config.ts` を作成します。プレーンオブジェクトをエクスポートするか、型チェックのために [`defineConfig`](/ja/docs/cli/configuration#configuration-file) を使用してください。

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

設定は **フラグ > 環境変数 > `.env` > 設定ファイル > デフォルト値** の優先順位で解決されます。作業ディレクトリの `.env` ファイルは自動的に読み込まれます（すでに環境に設定されている変数を上書きすることはありません）。`DATABASE_URL` は設定済みの接続先を上書きし、`--config` が指定されていない場合は `KYSERA_CONFIG` で設定ファイルを指定できます。完全なリファレンスについては[設定](/ja/docs/cli/configuration)を参照してください。

## シェル補完 {#shell-completions}

bash、zsh、fish 用のタブ補完スクリプトは、実際のコマンドツリー（全 15 個のトップレベルコマンドと 61 個のサブコマンド、および各サブコマンドのオプションや列挙値を含む）から生成されています。これらは Kysera リポジトリの [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) にあります。お使いのシェルに対応するファイルを取得してください。

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

補完は列挙型のオプション値にも対応しています。たとえば、`kysera init --database <TAB>` と入力すると `postgres mysql sqlite` が候補として表示されます。

## 対応環境 {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **データベース**: PostgreSQL, MySQL, SQLite
