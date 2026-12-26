---
title: "audit"
description: "監査ログの記録および履歴追跡コマンドのリファレンス"
slug: "/ja/docs/cli/audit"
locale: "ja"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

監査ログの閲覧、管理、および分析を行うための監査ログおよび履歴追跡コマンドです。

## コマンド {#commands}

| コマンド  | 説明                                               |
| --------- | -------------------------------------------------- |
| `init`    | 監査テーブルを作成するマイグレーションを生成します |
| `logs`    | フィルターを指定して監査ログをクエリします         |
| `history` | エンティティの履歴タイムラインを表示します         |
| `restore` | 監査ログからエンティティを復元します               |
| `stats`   | 監査ログの統計情報を表示します                     |
| `cleanup` | 古い監査ログをクリーンアップします                 |
| `compare` | エンティティのバージョン間を比較します             |
| `diff`    | バージョン間の差分を表示します                     |

## init {#init}

監査ログテーブルを作成するマイグレーションを生成します。これは、[@kysera/audit](/ja/docs/plugins/audit) に初回使用時の自動テーブル作成を行わせる代わりに、スキーマ管理下でテーブルを作成する方法です。

```bash
kysera audit init
```

### オプション {#options}

| オプション            | 説明                                                                       |
| --------------------- | -------------------------------------------------------------------------- |
| `--table <name>`      | 監査テーブル名（デフォルト: 設定値または `audit_logs`）                    |
| `--dialect-ddl`       | プラグインのポータブルスキーマではなく、方言に最適化された DDL を出力する  |
| `-d, --dir <path>`    | マイグレーションディレクトリ（デフォルト: 設定値）                         |
| `-c, --config <path>` | 設定ファイルへのパス                                                       |

### ポータブル DDL と方言向け最適化 DDL {#portable-vs-dialect-tuned-ddl}

デフォルトでは、生成されるマイグレーションはプラグインが自動作成する**ポータブル**スキーマと一致します。すべての列に `TEXT` を使用し、JSON ペイロードはシリアライズされたテキストとして、`changed_at` は ISO-8601 文字列として保存されます。これは PostgreSQL、MySQL、および SQLite で同一に動作します。

`--dialect-ddl` は、ポータビリティと引き換えに、設定された方言でのクエリ性を高めます。

| 方言       | 最適化された型                                          | 追加要素                                                |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------- |
| PostgreSQL | `JSONB` ペイロード、`TIMESTAMPTZ`、`IDENTITY` 主キー    | `(table_name, entity_id)` および `changed_at` のインデックス |
| MySQL      | `JSON` ペイロード、`DATETIME(3)`、`AUTO_INCREMENT`      | 同上のインデックス                                      |
| SQLite     | ポータブルな型（`TEXT` がネイティブ型のため）           | 同上のインデックス                                      |

どちらの場合もプラグインは同じ値を書き込みます（JSON 文字列や ISO タイムスタンプはデータベースによって変換されます）が、方言向けに最適化されたマイグレーションはその方言に依存します。`--dialect-ddl` を使用するには、設定に `database.dialect` が必要です。

### 例 {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

このコマンドは、グローバルの `--dry-run`（ファイルに書き込まず結果を報告）および `--json`（`{ file, table, mode, dialect }` を出力。`mode` は `"portable"` または `"dialect"`）に対応しています。同名のマイグレーションファイルが既に存在する場合は上書きを拒否します。

## logs {#logs}

柔軟なフィルタリングオプションを使用して監査ログをクエリします。

```bash
kysera audit logs [options]
```

### オプション {#options-1}

| オプション               | 説明                                       |
| ------------------------ | ------------------------------------------ |
| `-t, --table <name>`     | テーブル名でフィルター                     |
| `-u, --user <id>`        | ユーザー ID でフィルター                   |
| `-a, --action <type>`    | 操作種別でフィルター: INSERT, UPDATE, DELETE |
| `-l, --limit <n>`        | 結果の最大件数（デフォルト: 50）           |
| `--since <datetime>`     | 指定日時以降のログを表示（ISO 8601）       |
| `--until <datetime>`     | 指定日時以前のログを表示（ISO 8601）       |
| `-e, --entity-id <id>`   | エンティティ ID でフィルター               |
| `--json`                 | JSON 形式で出力                            |
| `-v, --verbose`          | 変更内容を含む詳細情報を表示               |
| `-c, --config <path>`    | 設定ファイルへのパス                       |
| `-s, --schema <name>`    | PostgreSQL スキーマ名（デフォルト: public） |

### 例 {#examples}

```bash
# View recent audit logs
kysera audit logs

# Filter by table
kysera audit logs --table users

# Filter by action type
kysera audit logs --action UPDATE

# Filter by user
kysera audit logs --user "admin-123"

# Filter by time range
kysera audit logs --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by entity
kysera audit logs --table orders --entity-id "order-456"

# Verbose output with change details
kysera audit logs --table users --verbose

# Output as JSON
kysera audit logs --json
```

### 出力 {#output}

**テーブル表示（デフォルト）:**

| ID  | 時刻               | テーブル | 操作 | エンティティ | ユーザー | 変更数 |
| --- | ------------------ | -------- | ---- | ------------ | -------- | ------ |
| 123 | `2025-01-15 10:00` | users    | ~    | user-1       | admin    | 3      |
| 122 | `2025-01-15 09:45` | orders   | +    | order-5      | system   | -      |

操作シンボル:

- `+` INSERT（緑）
- `~` UPDATE（黄）
- `-` DELETE（赤）

**詳細表示（`--verbose` 指定時）:**

```
Audit Log #123
--------------------------------------------------
  Timestamp: 2025-01-15 10:00:00
  Table: users
  Action: UPDATE
  Entity ID: user-1
  User: admin

  Changes:
      email: "old@example.com" -> "new@example.com"
      name: "Old Name" -> "New Name"
      updated_at: 2025-01-14... -> 2025-01-15...
```

## history {#history}

特定のエンティティに関する完全な履歴タイムラインを表示します。

```bash
kysera audit history <table> <id> [options]
```

### 引数 {#arguments}

| 引数    | 説明           |
| ------- | -------------- |
| `table` | テーブル名     |
| `id`    | エンティティ ID |

### オプション {#options-2}

| オプション            | 説明                                       |
| --------------------- | ------------------------------------------ |
| `-l, --limit <n>`     | 結果の最大件数（デフォルト: 20）           |
| `--show-values`       | 変更された値を表示                         |
| `--json`              | JSON 形式で出力                            |
| `--reverse`           | 古い順に表示（デフォルト: 新しい順）       |
| `-c, --config <path>` | 設定ファイルへのパス                       |
| `-s, --schema <name>` | PostgreSQL スキーマ名（デフォルト: public） |

### 例 {#examples-1}

```bash
# View entity history
kysera audit history users user-123

# Show with change details
kysera audit history users user-123 --show-values

# Show more history
kysera audit history orders order-456 --limit 50

# Chronological order
kysera audit history users user-123 --reverse
```

### 出力 {#output-1}

```
Entity History: users #user-123

Current State
  {"id": "user-123", "email": "current@example.com", ...}

|- 2025-01-15 10:00:00 | UPDATE | admin
|   Audit #123
|   Changed fields:
|     email: "old@example.com" -> "current@example.com"
|
|- 2025-01-10 14:30:00 | UPDATE | system
|   Audit #120
|   Changed fields:
|     last_login: NULL -> 2025-01-10...
|
+- 2025-01-01 09:00:00 | INSERT | admin
    Audit #100
    Created with:
      id: "user-123"
      email: "original@example.com"
      ...

--------------------------------------------------
Summary:
  Total Changes: 3
  Time Span: 14 days, 1 hours
  Actions: INSERT (1), UPDATE (2)
  Top Users: admin (2), system (1)
```

## restore {#restore}

監査ログからエンティティを過去の状態に復元します。

```bash
kysera audit restore <audit-id> [options]
```

### 引数 {#arguments-1}

| 引数       | 説明                       |
| ---------- | -------------------------- |
| `audit-id` | 復元元となる監査ログの ID  |

### オプション {#options-3}

| オプション            | 説明                             |
| --------------------- | -------------------------------- |
| `--dry-run`           | 実行せずに復元内容をプレビュー   |
| `--force`             | 確認プロンプトをスキップ         |
| `--json`              | JSON 形式で出力                  |
| `-c, --config <path>` | 設定ファイルへのパス             |

### 例 {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### 出力 {#output-2}

```
Restoring from Audit Log #123

Table: users
Entity ID: user-123
Restore Point: 2025-01-15 10:00:00

Changes to apply:
  email: "current@example.com" -> "old@example.com"
  name: "Current Name" -> "Old Name"

? Proceed with restore? (y/N)
```

## stats {#stats}

監査ログの統計情報と分析結果を表示します。

```bash
kysera audit stats [options]
```

### オプション {#options-4}

| オプション                | 説明                                                    |
| ------------------------- | ------------------------------------------------------- |
| `-t, --table <name>`      | テーブル名で統計をフィルター                            |
| `-u, --user <id>`         | ユーザー ID で統計をフィルター                          |
| `-p, --period <duration>` | 集計期間: 1h, 1d, 1w, 1m（デフォルト: 1d）              |
| `-f, --format <type>`     | 出力形式: table, json, chart（デフォルト: table）       |
| `-c, --config <path>`     | 設定ファイルへのパス                                    |

### 例 {#examples-3}

```bash
# Overall statistics for last day
kysera audit stats

# Statistics for last week
kysera audit stats --period 1w

# Statistics for specific table
kysera audit stats --table users

# Statistics for specific user
kysera audit stats --user "admin-123"

# Output as JSON
kysera audit stats --format json

# Statistics for last month as chart
kysera audit stats --period 1m --format chart
```

### 出力 {#output-3}

```
Audit Log Statistics
──────────────────────────────────────────────────

Time Range: 2025-01-01 to 2025-01-15

Total Entries: 15,432

By Action:
  INSERT: 5,234 (33.9%)
  UPDATE: 8,456 (54.8%)
  DELETE: 1,742 (11.3%)

By Table:
  orders:    8,234 (53.4%)
  users:     4,567 (29.6%)
  products:  2,631 (17.0%)

By User:
  system:    9,000 (58.3%)
  admin:     4,432 (28.7%)
  api-user:  2,000 (13.0%)

Peak Activity:
  Day: Monday (3,456 entries)
  Hour: 14:00-15:00 (1,234 entries)

Storage:
  Total Size: 45.2 MB
  Avg Entry Size: 2.9 KB
```

## cleanup {#cleanup}

ストレージを管理するために古い監査ログをクリーンアップします。

```bash
kysera audit cleanup [options]
```

### オプション {#options-5}

| オプション                | 説明                                                 |
| ------------------------- | ---------------------------------------------------- |
| `--older-than <duration>` | 指定期間より古いログを削除（30d, 3m, 1y）            |
| `-t, --table <name>`      | 特定のテーブルのみをクリーンアップ                   |
| `--dry-run`               | 削除せずにクリーンアップ内容をプレビュー             |
| `--force`                 | 確認プロンプトをスキップ                             |
| `--batch-size <n>`        | バッチ単位で削除（デフォルト: 1000）                 |
| `-c, --config <path>`     | 設定ファイルへのパス                                 |

### 例 {#examples-4}

```bash
# Preview cleanup of logs older than 90 days
kysera audit cleanup --older-than 90d --dry-run

# Clean logs older than 3 months
kysera audit cleanup --older-than 3m

# Clean specific table
kysera audit cleanup --table users --older-than 30d

# Force cleanup without confirmation
kysera audit cleanup --older-than 90d --force

# Cleanup in smaller batches
kysera audit cleanup --older-than 1y --batch-size 500
```

### 出力 {#output-4}

```
Audit Log Cleanup Preview
──────────────────────────────────────────────────

Criteria: Logs older than 90 days (before 2024-10-15)

Entries to delete:
  users:    2,345 entries
  orders:   5,678 entries
  products: 1,234 entries

  Total: 9,257 entries
  Storage freed: ~26.8 MB

? Proceed with cleanup? (y/N)
```

## compare {#compare}

エンティティの 2 つのバージョンを比較します。

```bash
kysera audit compare <id1> <id2> [options]
```

### 引数 {#arguments-2}

| 引数  | 説明                 |
| ----- | -------------------- |
| `id1` | 1 つ目の監査ログ ID  |
| `id2` | 2 つ目の監査ログ ID  |

### オプション {#options-6}

| オプション            | 説明                       |
| --------------------- | -------------------------- |
| `--json`              | JSON 形式で出力            |
| `--show-values`       | フィールドの完全な値を表示 |
| `-c, --config <path>` | 設定ファイルへのパス       |

### 例 {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

エンティティのバージョン間の差分を表示します。

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### 引数 {#arguments-3}

| 引数    | 説明                                                        |
| ------- | ----------------------------------------------------------- |
| `table` | テーブル名                                                  |
| `id`    | エンティティ ID                                             |
| `from`  | 比較元の監査ログ ID またはタイムスタンプ（省略可能）        |
| `to`    | 比較先の監査ログ ID またはタイムスタンプ（省略可能、デフォルト: current） |

### オプション {#options-7}

| オプション            | 説明                         |
| --------------------- | ---------------------------- |
| `--json`              | JSON 形式で出力              |
| `-u, --unified`       | unified diff 形式で表示      |
| `--no-color`          | カラー出力を無効化           |
| `-c, --config <path>` | 設定ファイルへのパス         |

### 例 {#examples-6}

```bash
# Diff from specific audit to current
kysera audit diff users user-123 100

# Diff between two versions
kysera audit diff users user-123 100 123

# Unified diff format
kysera audit diff users user-123 100 --unified

# Output as JSON
kysera audit diff users user-123 100 123 --json
```

## 要件 {#requirements}

クエリコマンド（`logs`、`history`、`restore`、`stats`、`cleanup`、`compare`、`diff`）は、**PostgreSQL、MySQL、および SQLite** 上で `@kysera/audit` が書き込むテーブル（`operation`、`changed_by`、`changed_at` 列を持ち、JSON ペイロードをテキストとして保存するテーブル）に対して動作します（テーブルの存在確認は `information_schema` ではなくデータベースのイントロスペクションによって行われます）。テーブル名は設定の `plugins.audit.auditTable` に従います（デフォルト: `audit_logs`）。テーブルが存在しない場合は、エラーの代わりに短いセットアップのヒントが表示されます。

テーブルをセットアップするには、マイグレーションを生成して実行します。

```bash
kysera audit init
kysera migrate up
```

:::note{title="Kysera 0.9 未満のバージョンで作成された監査テーブル"}
非常に古い監査テーブルでは `action`、`user_id`、`created_at` という列が使用されていました。現在、クエリコマンドは現行のプラグインスキーマ（`operation` / `changed_by` / `changed_at`）を前提としているため、0.9 未満のレガシーテーブルに対して実行すると不明な列エラーで失敗します。このようなテーブルを移行するには、列名を変更してください（例: `ALTER TABLE audit_logs RENAME COLUMN action TO operation`、同様に `user_id` → `changed_by`、`created_at` → `changed_at`）。
:::

## 関連項目 {#see-also}

- [@kysera/audit](/ja/docs/plugins/audit) - 監査プラグインの設定
- [履歴コマンド](/ja/docs/cli/query) - タイムスタンプによるクエリ
- [デバッグコマンド](/ja/docs/cli/debug) - エラー分析
