---
title: "repository"
description: "リポジトリのイントロスペクションと管理"
slug: "/ja/docs/cli/repository"
locale: "ja"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

リポジトリクラスを解析・検証するためのリポジトリイントロスペクションおよび管理ツールです。

## コマンド {#commands}

| コマンド | 説明 |
| -------- | -------------------------------------------- |
| `list` | プロジェクト内のすべてのリポジトリクラスを一覧表示 |
| `inspect` | リポジトリの詳細を検査 |
| `validate` | データベースに対してスキーマを検証 |
| `methods` | 利用可能なリポジトリメソッドを表示 |

## list {#list}

プロジェクト内で見つかったすべてのリポジトリクラスを一覧表示します。

```bash
kysera repository list [options]
```

### オプション {#options}

| オプション | 説明 |
| ------------------------ | ------------------------------------------------------- |
| `-d, --directory <path>` | スキャンするディレクトリ（デフォルト: src） |
| `-p, --pattern <glob>` | マッチさせるファイルパターン（デフォルト: \**/*Repository.ts） |
| `--show-methods` | リポジトリメソッドを表示 |
| `--show-schemas` | エンティティスキーマを表示 |
| `--json` | JSON 形式で出力 |
| `--config <path>` | 設定ファイルのパス |

### 使用例 {#examples}

```bash
# List all repositories
kysera repository list

# List with method details
kysera repository list --show-methods

# List with schema information
kysera repository list --show-schemas

# Scan a different directory
kysera repository list --directory lib

# Custom file pattern
kysera repository list --pattern "**/*Repo.ts"

# Output as JSON for scripting
kysera repository list --json
```

### 出力 {#output}

**テーブル表示（デフォルト）:**

| リポジトリ | テーブル | パス | メソッド数 | 機能 |
| -------------- | -------- | --------------------------- | ---------- | -------- |
| UserRepository | users | src/repos/UserRepository.ts | 12 | V P S |

機能インジケーター:

- `V` - バリデーションあり（Zod/Valibot）
- `P` - ページネーションあり
- `S` - ソフトデリート（論理削除）あり

**詳細表示（`--show-methods` または `--show-schemas` 指定時）:**

```
UserRepository
  Path: src/repos/UserRepository.ts
  Table: users
  Entity: UserEntity
  Stats:
    Lines: 150
    Methods: 12
    [OK] Has validation
    [OK] Has pagination
    [OK] Has soft delete

  Methods:
    * findById()
    * findByEmail()
    * create()
    * update()
    ...
```

### サマリー {#summary}

このコマンドでは以下のサマリーが表示されます:

- 検出されたリポジトリの総数
- バリデーションを備えている割合
- ページネーションを備えている割合
- ソフトデリートを備えている割合

## inspect {#inspect}

特定のリポジトリの詳細を検査します。

```bash
kysera repository inspect [options]
```

リポジトリは `-f/--file` または `-c/--className` で指定します（位置引数はありません）。

### オプション {#options-1}

| オプション | 説明 |
| ------------------------ | -------------------------- |
| `-f, --file <path>` | 検査するリポジトリファイル |
| `-c, --className <name>` | リポジトリクラス名 |
| `--show-ast` | 抽象構文木（AST）を表示 |
| `--show-dependencies` | 依存関係グラフを表示 |
| `--show-complexity` | 複雑度メトリクスを表示 |
| `--show-database` | データベーステーブル情報を表示 |
| `--json` | JSON 形式で出力 |
| `--config <path>` | 設定ファイルのパス |

### 使用例 {#examples-1}

```bash
# Inspect by class name
kysera repository inspect -c UserRepository

# Inspect a specific file
kysera repository inspect -f src/repos/UserRepository.ts

# Include dependency graph and complexity metrics
kysera repository inspect -c UserRepository --show-dependencies --show-complexity

# Cross-check against the database table
kysera repository inspect -c UserRepository --show-database
```

### 出力 {#output-1}

検査では以下の情報が出力されます:

- ファイルパスと位置情報
- テーブル名
- エンティティ型
- シグネチャ付きのすべてのメソッド
- 依存関係
- 使用中のプラグイン
- バリデーションスキーマの詳細

## validate {#validate}

実際のデータベーススキーマに対してリポジトリスキーマを検証します。

```bash
kysera repository validate [options]
```

### オプション {#options-2}

| オプション | 説明 |
| ------------------------ | ------------------------------------------------------- |
| `-d, --directory <path>` | スキャンするディレクトリ（デフォルト: src） |
| `-p, --pattern <glob>` | マッチさせるファイルパターン（デフォルト: \**/*Repository.ts） |
| `--fix` | 問題の自動修正を試行 |
| `--force` | 確認プロンプトなしで自動修正を確定 |
| `--strict` | 厳格な検証（警告でも失敗させる） |
| `--show-details` | 詳細な検証結果を表示 |
| `--json` | JSON 形式で出力 |
| `--config <path>` | 設定ファイルのパス |

### 使用例 {#examples-2}

```bash
# Validate all repositories
kysera repository validate

# Strict validation with details
kysera repository validate --strict --show-details

# Validate a different directory
kysera repository validate -d lib

# Attempt automatic fixes
kysera repository validate --fix
```

### 検証項目 {#validation-checks}

バリデーターは以下をチェックします:

| チェック項目 | 説明 |
| -------------- | ---------------------------------------------- |
| カラムの存在 | スキーマのプロパティがデータベースのカラムと一致するか |
| 型の互換性 | TypeScript の型が SQL の型と一致するか |
| NULL 許容フィールド | オプショナルなプロパティが NULL 制約と一致するか |
| 主キー | ID フィールドが主キー定義と一致するか |
| 外部キー | 参照が外部キー制約と一致するか |

### 出力 {#output-2}

```
Validating repositories against database schema...

UserRepository → users
  [OK] All 8 columns match

OrderRepository → orders
  [WARN] Column 'shipping_address' is nullable in DB but required in schema
  [ERR] Column 'legacy_id' exists in DB but not in schema

ProductRepository → products
  [OK] All 12 columns match

Summary:
  Validated: 3 repositories
  Passed: 2
  Warnings: 1
  Errors: 1
```

## methods {#methods}

すべてのリポジトリで利用可能なメソッドを表示します。

```bash
kysera repository methods [options]
```

### オプション {#options-3}

| オプション | 説明 |
| ------------------------- | --------------------------------------------------------------- |
| `-r, --repository <name>` | リポジトリクラス名 |
| `-f, --file <path>` | リポジトリファイルのパス |
| `-g, --group-by <type>` | グループ化基準: visibility, type, category（デフォルト: visibility） |
| `--filter <pattern>` | 名前パターンでメソッドをフィルタリング |
| `--show-signatures` | 完全なメソッドシグネチャを表示 |
| `--show-examples` | 使用例を表示 |
| `--show-complexity` | 複雑度メトリクスを表示 |
| `--markdown` | Markdown ドキュメントとして出力 |
| `--json` | JSON 形式で出力 |
| `--config <path>` | 設定ファイルのパス |

### 使用例 {#examples-3}

```bash
# List all methods
kysera repository methods

# Show full signatures
kysera repository methods --show-signatures

# Filter by pattern
kysera repository methods --filter "find*"

# Group by method type
kysera repository methods --group-by type

# Methods of a single repository, as markdown docs
kysera repository methods -r UserRepository --markdown
```

### 出力 {#output-3}

**デフォルト表示:**

```
Repository Methods

UserRepository:
  • findById
  • findByEmail
  • findActive
  • create
  • update
  • delete
  • softDelete

OrderRepository:
  • findById
  • findByUser
  • findByStatus
  • create
  • updateStatus
  ...
```

**シグネチャ付き:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## ユースケース {#use-cases}

### コードレビュー {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### データベース同期 {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### ドキュメント作成 {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### オンボーディング {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## 設定 {#configuration}

`repository` コマンドは、`-d/--directory` で指定されたディレクトリ（デフォルト: `src`）を `-p/--pattern` の glob（デフォルト: `**/*Repository.ts`）でスキャンします。生成されるコードの出力先は `kysera.config.ts` の `generate` セクションから取得されます:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## 関連項目 {#see-also}

- [Generate コマンド](/ja/docs/cli/generate) - リポジトリコードの生成
- [@kysera/repository](/ja/docs/api/repository) - リポジトリ API
- [リポジトリパターン](/ja/docs/core-concepts/repository-pattern) - リポジトリのコンセプト
