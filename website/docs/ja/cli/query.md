---
title: "query"
description: "データベースクエリユーティリティおよびツール"
slug: "/ja/docs/cli/query"
locale: "ja"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

タイムスタンプベースのクエリ、ソフトデリート（論理削除）されたレコードの管理、およびクエリ解析のためのデータベースクエリユーティリティです。

## コマンド {#commands}

| コマンド | 説明 |
| -------------- | ------------------------------------ |
| `by-timestamp` | タイムスタンプ範囲でレコードを検索 |
| `soft-deleted` | ソフトデリートされたレコードを管理 |
| `analyze` | クエリパフォーマンスを解析 |
| `explain` | クエリ実行計画を表示 |

## by-timestamp {#by-timestamp}

柔軟な日付範囲を指定してタイムスタンプでレコードを検索します。

```bash
kysera query by-timestamp [options]
```

### オプション {#options}

| オプション | 説明 |
| --------------------- | ------------------------------------------------------ |
| `-t, --table <name>` | クエリ対象のテーブル名（必須） |
| `-c, --column <name>` | タイムスタンプカラム名（デフォルト: created_at） |
| `--from <date>` | 開始日時（ISO 形式） |
| `--to <date>` | 終了日時（ISO 形式） |
| `--last <duration>` | 直近 N 時間/日/週/月（例: 24h, 7d, 2w, 1m） |
| `--order <dir>` | 並び順: asc または desc（デフォルト: desc） |
| `-l, --limit <n>` | 取得件数の上限（デフォルト: 100） |
| `--json` | JSON 形式で出力 |
| `--config <path>` | 設定ファイルのパス |

### 期間の指定形式 {#duration-format}

`--last` オプションでは以下の形式を指定できます:

- `Nh` - 直近 N 時間（例: `24h`）
- `Nd` - 直近 N 日（例: `7d`）
- `Nw` - 直近 N 週間（例: `2w`）
- `Nm` - 直近 N か月（例: `1m`）

### 使用例 {#examples}

```bash
# Query users created in the last 24 hours
kysera query by-timestamp --table users --last 24h

# Query orders from last 7 days
kysera query by-timestamp --table orders --last 7d

# Query with specific date range
kysera query by-timestamp --table posts \
  --from "2025-01-01" \
  --to "2025-01-31"

# Query by updated_at column
kysera query by-timestamp --table products \
  --column updated_at \
  --last 1w

# Query oldest first
kysera query by-timestamp --table logs --last 24h --order asc

# Output as JSON
kysera query by-timestamp --table events --last 1h --json
```

### 出力 {#output}

結果はクエリ対象テーブルのすべてのカラムを含む整形されたテーブルとして表示されます。NULL 値はグレーで表示され、日付は ISO 文字列としてフォーマットされます。

## soft-deleted {#soft-deleted}

`@kysera/soft-delete` プラグインを使用しているテーブル内のソフトデリートされたレコードを管理します。

```bash
kysera query soft-deleted [options]
```

### オプション {#options-1}

| オプション | 説明 |
| --------------------- | ------------------------------------------------ |
| `-t, --table <name>` | クエリ対象のテーブル名（必須） |
| `-c, --column <name>` | ソフトデリートカラム名（デフォルト: deleted_at） |
| `-r, --restore <id>` | ID を指定してソフトデリートされたレコードを復元 |
| `--purge` | ソフトデリートされたすべてのレコードを完全に削除 |
| `--force` | 完全削除（purge）時の確認をスキップ |
| `-l, --limit <n>` | 取得件数の上限（デフォルト: 100） |
| `--json` | JSON 形式で出力 |
| `--config <path>` | 設定ファイルのパス |
| `-s, --schema <name>` | PostgreSQL スキーマ名（デフォルト: public） |

### 使用例 {#examples-1}

```bash
# List soft-deleted users
kysera query soft-deleted -t users

# List soft-deleted records with custom column
kysera query soft-deleted -t users -c deleted_at

# Restore a specific record
kysera query soft-deleted -t users --restore 123

# Purge all soft-deleted records (with confirmation)
kysera query soft-deleted -t users --purge

# Purge without confirmation
kysera query soft-deleted -t users --purge --force
```

## analyze {#analyze}

クエリのパフォーマンスを解析し、最適化の余地を特定します。

```bash
kysera query analyze [options]
```

クエリは `-q/--query` で直接渡すか、`-f/--file` でファイルから読み込みます（位置引数はありません）。

### オプション {#options-2}

| オプション | 説明 |
| ------------------------ | ---------------------------------------------------- |
| `-q, --query <sql>` | 解析する SQL クエリ |
| `-f, --file <path>` | ファイルからクエリを読み込む |
| `--format <type>` | 出力形式: simple, detailed, json（デフォルト: simple） |
| `-i, --show-indexes` | インデックスの使用状況を表示 |
| `-s, --show-statistics` | テーブルの統計情報を表示 |
| `--suggestions` | 最適化の提案を表示（デフォルト: true） |
| `-b, --benchmark <n>` | クエリを N 回ベンチマーク実行（デフォルト: 1） |
| `--json` | 結果を JSON 形式で出力（`--format json` と同等） |
| `-c, --config <path>` | 設定ファイルのパス |

### 使用例 {#examples-2}

```bash
# Analyze a SELECT query
kysera query analyze -q "SELECT * FROM users WHERE status = 'active'"

# Analyze a query stored in a file
kysera query analyze -f ./queries/dashboard.sql

# Detailed report with index usage and statistics
kysera query analyze -q "SELECT * FROM orders" --format detailed -i -s

# Benchmark the query 10 times
kysera query analyze -q "SELECT * FROM users" -b 10

# Machine-readable output
kysera query analyze -q "SELECT * FROM users" --format json
```

### 出力 {#output-1}

解析結果には以下が含まれます:

- クエリ種別の検出
- 参照テーブル
- インデックス使用の推奨事項
- 潜在的なパフォーマンス上の問題
- 最適化の提案

## explain {#explain}

データベースからクエリ実行計画を取得して表示します。

```bash
kysera query explain [options]
```

`analyze` と同様に、クエリは `-q/--query` または `-f/--file` で指定します（位置引数はありません）。

### オプション {#options-3}

| オプション | 説明 |
| --------------------- | ------------------------------------------------------ |
| `-q, --query <sql>` | 実行計画を表示する SQL クエリ |
| `-f, --file <path>` | ファイルからクエリを読み込む |
| `-a, --analyze` | クエリを実行し、実測時間を表示（EXPLAIN ANALYZE） |
| `-v, --verbose` | 詳細な出力を表示 |
| `--format <type>` | 出力形式: text, json, tree, yaml（デフォルト: text） |
| `--buffers` | バッファ使用量を表示（PostgreSQL） |
| `--costs` | コスト見積もりを表示（デフォルト: true） |
| `--timing` | タイミング情報を表示（デフォルト: true） |
| `--summary` | 末尾にサマリーを表示（デフォルト: true） |
| `--json` | 結果を JSON 形式で出力（`--format json` と同等） |
| `-c, --config <path>` | 設定ファイルのパス |
| `-s, --schema <name>` | PostgreSQL スキーマ名（デフォルト: public） |

### 使用例 {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### データベース固有の実行計画 {#database-specific-plans}

**PostgreSQL:**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL:**

```
EXPLAIN <query>
```

**SQLite:**

```
EXPLAIN QUERY PLAN <query>
```

## ユースケース {#use-cases}

### 最近のアクティビティの監査 {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### ソフトデリートの管理 {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### パフォーマンスのトラブルシューティング {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## 設定 {#configuration}

`query` コマンドは `kysera.config.ts` のデータベース設定を使用します:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## 関連項目 {#see-also}

- [Debug コマンド](/ja/docs/cli/debug) - クエリのデバッグとプロファイリング
- [@kysera/soft-delete](/ja/docs/plugins/soft-delete) - ソフトデリートプラグイン
- [ページネーションガイド](/ja/docs/guides/pagination) - カーソルページネーションとオフセットページネーション
