---
title: "debug"
description: "デバッグとパフォーマンス分析ツール"
slug: "/ja/docs/cli/debug"
locale: "ja"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

SQL クエリおよびデータベース操作のためのデバッグとパフォーマンス分析ツールです。

:::warning{title="-q ではなく --query でクエリを渡してください"}
短縮形の `-q` はグローバルの quiet フラグとして解釈されるため、`kysera debug profile -q "SELECT 1"` は "too many arguments" エラーで失敗します。常にロングフォームの `--query` を使用してください（以下の例も同様です）。
:::

## コマンド {#commands}

| コマンド | 説明 |
| ----------------- | -------------------------------------------- |
| `sql` | リアルタイムの SQL クエリ監視とデバッグ |
| `profile` | クエリプロファイリングとパフォーマンス分析 |
| `errors` | エラー分析と診断 |
| `circuit-breaker` | サーキットブレーカーの状態確認と管理 |
| `analyzer` | クエリパターンアナライザー |

## sql {#sql}

リアルタイムの SQL クエリ監視とデバッグを行います。

```bash
kysera debug sql [options]
```

### オプション {#options}

| オプション | 説明 |
| --------------------------- | --------------------------------------------- |
| `-w, --watch` | ウォッチモード - クエリをリアルタイムで監視 |
| `-f, --filter <pattern>` | パターン（正規表現）でクエリをフィルタリング |
| `-h, --highlight <keyword>` | 特定のキーワードをハイライト表示 |
| `--show-params` | クエリパラメータを表示 |
| `--show-duration` | クエリ実行時間を表示 |
| `-l, --limit <n>` | 表示するクエリ数の上限（デフォルト: 50） |
| `-c, --config <path>` | 設定ファイルのパス |

### 例 {#examples}

```bash
# Watch queries in real-time
kysera debug sql --watch

# Watch with duration display
kysera debug sql --watch --show-duration

# Filter queries by pattern
kysera debug sql --watch --filter "SELECT.*users"

# Highlight specific keywords
kysera debug sql --watch --highlight "JOIN"

# Show query parameters
kysera debug sql --watch --show-params

# Analyze recent queries from logs
kysera debug sql --limit 100
```

### 出力 {#output}

ウォッチモードでは、各クエリについて以下が表示されます:

- タイムスタンプ
- クエリ ID とステータス（✓ 成功 / ✗ エラー）
- 実行時間（`--show-duration` 指定時）
- 行数
- シンタックスハイライト付きの SQL
- パラメータ（`--show-params` 指定時）

また、このコマンドはサマリー統計も出力します:

- 頻度順の上位クエリパターン
- スロークエリ（1 秒超）
- エラーを伴う失敗したクエリ
- 成功率、平均実行時間、P95 実行時間

## profile {#profile}

統計メトリクスを用いたクエリプロファイリングとパフォーマンス分析を行います。

```bash
kysera debug profile [options]
```

### オプション {#options-1}

| オプション | 説明 |
| ------------------------ | ---------------------------------------------- |
| `-q, --query <sql>` | プロファイリングする SQL クエリ |
| `-t, --table <name>` | 特定のテーブルに対するクエリをプロファイリング |
| `-o, --operation <type>` | 操作タイプ: select, insert, update, delete |
| `-i, --iterations <n>` | 反復回数（デフォルト: 100） |
| `-w, --warmup <n>` | ウォームアップ実行回数（デフォルト: 10） |
| `--show-plan` | クエリ実行計画を表示 |
| `--compare <query>` | 別のクエリと比較 |
| `--json` | JSON 形式で出力 |
| `-c, --config <path>` | 設定ファイルのパス |

### 例 {#examples-1}

```bash
# Profile a specific query
kysera debug profile --query "SELECT * FROM users WHERE status = 'active'"

# Profile table operations
kysera debug profile --table users --operation select

# Profile with execution plan
kysera debug profile --query "SELECT * FROM orders" --show-plan

# Compare two queries
kysera debug profile \
  --query "SELECT * FROM users WHERE id = 1" \
  --compare "SELECT * FROM users WHERE email = 'test@example.com'"

# Custom iterations
kysera debug profile --query "SELECT 1" --iterations 1000 --warmup 50
```

### 出力 {#output-1}

プロファイル結果には以下が含まれます:

**パフォーマンスメトリクス:**

- 平均実行時間
- 最小/最大実行時間
- P50（中央値）、P95、P99 パーセンタイル
- 標準偏差

**レスポンス時間分布:**

- 時間分布を示すヒストグラム

**実行計画**（`--show-plan` 指定時）:

- PostgreSQL: EXPLAIN ANALYZE の出力
- MySQL: EXPLAIN の出力
- SQLite: EXPLAIN QUERY PLAN の出力

**分析:**

- パフォーマンス評価（Excellent/Good/Moderate/Poor）
- 標準偏差に基づく一貫性評価

## errors {#errors}

エラー分析と診断を行います。

```bash
kysera debug errors [options]
```

### オプション {#options-2}

| オプション | 説明 |
| ------------------------ | -------------------------------------------------------- |
| `-s, --since <datetime>` | 指定日時以降のエラーを表示（ISO 8601） |
| `--until <datetime>` | 指定日時以前のエラーを表示（ISO 8601） |
| `-l, --limit <n>` | 結果数の上限（デフォルト: 100） |
| `-p, --pattern <regex>` | パターンでエラーをフィルタリング |
| `-g, --group-by <field>` | グループ化: error, table, operation, user（デフォルト: error） |
| `--show-queries` | 失敗したクエリを表示 |
| `--json` | JSON 形式で出力 |
| `-c, --config <path>` | 設定ファイルのパス |

### 例 {#examples-2}

```bash
# Show recent errors
kysera debug errors

# Show errors in a time window
kysera debug errors --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by pattern and show the failing queries
kysera debug errors --pattern "unique" --show-queries

# Group errors by table
kysera debug errors --group-by table
```

## circuit-breaker {#circuit-breaker}

サーキットブレーカーの状態確認と管理を行います。

```bash
kysera debug circuit-breaker [options]
```

### オプション {#options-3}

| オプション | 説明 |
| ---------------------- | ---------------------------------------------------- |
| `-a, --action <type>` | アクション: status, reset, open, close（デフォルト: status） |
| `-s, --service <name>` | サービス名: database, cache, api |
| `-w, --watch` | ウォッチモード - リアルタイムで監視 |
| `--force` | プロンプトなしでリセットを確定 |
| `--json` | JSON 形式で出力 |
| `-c, --config <path>` | 設定ファイルのパス |

### 例 {#examples-3}

```bash
# Check circuit breaker status
kysera debug circuit-breaker --action status

# Check specific service
kysera debug circuit-breaker --service database

# Reset circuit breaker
kysera debug circuit-breaker --action reset

# Manually open circuit breaker
kysera debug circuit-breaker --action open --service database

# Close circuit breaker
kysera debug circuit-breaker --action close --service database

# Watch mode - real-time monitoring
kysera debug circuit-breaker --watch

# Configure threshold and timeout
kysera debug circuit-breaker --threshold 10 --timeout 60000
```

### サーキットブレーカーの状態 {#circuit-breaker-states}

| 状態 | 説明 |
| ----------- | --------------------------------------- |
| `CLOSED` | 通常動作、リクエストは通過します |
| `OPEN` | サーキットが開いており、リクエストは即座に失敗します |
| `HALF_OPEN` | サービスが回復したかテスト中です |

非対話モードや JSON モードでリセットするには、明示的な `--force` が必要です。読み取りと書き込みには同じ `--config` データベースが使用され、選択されたサービスのみが変更されます。成功は永続化の完了後に報告されます。状態が存在しない場合は空の観測結果として報告され、接続エラーや書き込みエラーが発生した場合は健全なデフォルト値を捏造するのではなくコマンドが失敗します。

`--watch` は対話型のステータスビューです。各リフレッシュの完了後 1 秒待ってから選択したデータベースを再読み取りするため、クエリが重複することはなく、遅延した読み取りや失敗した読み取りが最新の健全なスナップショットとして表示されることもありません。Ctrl+C または SIGTERM を受け取ると、実行中の読み取りがクリーンアップされた後にビューが停止します。JSON による自動化では個別の `--json` スナップショットを使用します。JSON 出力や状態変更を `--watch` と組み合わせることは接続前に拒否されます。エラーしきい値とリトライ間隔は永続化されたランタイム状態から観測されるものであり、このコマンドで設定するものではありません。

## analyzer {#analyzer}

最適化の機会、インデックス使用状況、パフォーマンスに関するインサイトを特定するためのクエリアナライザーです。

```bash
kysera debug analyzer [options]
```

### オプション {#options-4}

| オプション | 説明 |
| --------------------- | --------------------------------------------- |
| `-q, --query <sql>` | 分析する SQL クエリ |
| `-t, --table <name>` | 特定のテーブルのクエリを分析 |
| `-e, --explain` | 実行計画を表示 |
| `-s, --suggestions` | 最適化の提案を表示（デフォルト: true） |
| `-i, --indexes` | インデックス使用状況を分析 |
| `--statistics` | テーブル統計を表示 |
| `--json` | JSON 形式で出力 |
| `-c, --config <path>` | 設定ファイルのパス |

### 例 {#examples-4}

```bash
# Analyze a specific query
kysera debug analyzer --query "SELECT * FROM users WHERE email = 'test@example.com'"

# Analyze with execution plan
kysera debug analyzer --query "SELECT * FROM orders" --explain

# Analyze table indexes
kysera debug analyzer --table users --indexes

# Show table statistics
kysera debug analyzer --table orders --statistics

# Get optimization suggestions
kysera debug analyzer --query "SELECT * FROM users" --suggestions

# Full analysis with all features
kysera debug analyzer --table users --indexes --statistics --suggestions

# Output as JSON
kysera debug analyzer --table users --json
```

### 出力 {#output-2}

**クエリ分析:**

- 推定コストと行数
- インデックスの推奨事項
- 欠落しているインデックスの検出
- クエリ複雑度スコア

**インデックス分析（`--indexes` 指定時）:**

- インデックス使用統計
- 未使用インデックス
- 重複インデックス
- 推奨インデックス

**テーブル統計（`--statistics` 指定時）:**

- 行数
- テーブルサイズ
- インデックスサイズ
- 平均行サイズ

## 設定 {#configuration}

デバッグコマンドは `kysera.config.ts` のデータベース設定を使用します:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## 要件 {#requirements}

一部のデバッグ機能には追加のセットアップが必要です:

### クエリロギングテーブル {#query-logging-table}

ウォッチモードなしで `debug sql` を使用する場合:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Kysera Debug プラグイン {#kysera-debug-plugin}

クエリを自動的にログ記録するには、`@kysera/debug` の `withDebug` でデータベースをラップします:

```typescript
import { withDebug } from '@kysera/debug'

const db = withDebug(baseDb, {
  logQuery: true, // Log every query (default: true)
  logParams: false, // Include bound parameters
  slowQueryThreshold: 1000, // ms; slower queries are flagged
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms): ${sql}`)
  },
  maxMetrics: 1000 // Metrics buffer size
})
```

カスタムの `logger` を渡して、独自のロギング基盤に出力をルーティングすることもできます。

## 関連項目 {#see-also}

- [ヘルスコマンド](/ja/docs/cli/health) - データベースのヘルス監視
- [@kysera/debug](/ja/docs/api/debug) - Debug プラグイン API
- [@kysera/infra](/ja/docs/api/infra) - サーキットブレーカーとレジリエンス
