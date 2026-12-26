---
title: "query"
description: "資料庫查詢公用程式與工具"
slug: "/zh-tw/docs/cli/query"
locale: "zh-tw"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

用於時間戳記查詢、管理軟刪除記錄與查詢效能分析的資料庫查詢公用程式。

## 指令 {#commands}

| 指令           | 說明                         |
| -------------- | ---------------------------- |
| `by-timestamp` | 依時間戳記範圍查詢記錄       |
| `soft-deleted` | 管理軟刪除（Soft-Deleted）記錄 |
| `analyze`      | 分析查詢效能                 |
| `explain`      | 顯示查詢執行計畫             |

## by-timestamp {#by-timestamp}

使用彈性的日期範圍，依時間戳記查詢記錄。

```bash
kysera query by-timestamp [options]
```

### 選項 {#options}

| 選項                  | 說明                                                     |
| --------------------- | -------------------------------------------------------- |
| `-t, --table <name>`  | 要查詢的資料表名稱（必填）                               |
| `-c, --column <name>` | 時間戳記欄位名稱（預設：`created_at`）                   |
| `--from <date>`       | 起始日期（ISO 格式）                                     |
| `--to <date>`         | 結束日期（ISO 格式）                                     |
| `--last <duration>`   | 最近 N 小時／天／週／月（例如 `24h`、`7d`、`2w`、`1m`） |
| `--order <dir>`       | 排序方向：`asc` 或 `desc`（預設：`desc`）                |
| `-l, --limit <n>`     | 限制回傳筆數（預設：`100`）                              |
| `--json`              | 以 JSON 格式輸出                                         |
| `--config <path>`     | 設定檔路徑                                               |

### 時間區間格式 {#duration-format}

`--last` 選項支援以下格式：

- `Nh` - 最近 N 小時（例如 `24h`）
- `Nd` - 最近 N 天（例如 `7d`）
- `Nw` - 最近 N 週（例如 `2w`）
- `Nm` - 最近 N 個月（例如 `1m`）

### 範例 {#examples}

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

### 輸出 {#output}

結果會以格式化表格顯示所查詢資料表的所有欄位。`NULL` 值會以灰色顯示，日期則格式化為 ISO 字串。

## soft-deleted {#soft-deleted}

使用 `@kysera/soft-delete` 外掛管理資料表中的軟刪除記錄。

```bash
kysera query soft-deleted [options]
```

### 選項 {#options-1}

| 選項                  | 說明                                         |
| --------------------- | -------------------------------------------- |
| `-t, --table <name>`  | 要查詢的資料表名稱（必填）                   |
| `-c, --column <name>` | 軟刪除欄位名稱（預設：`deleted_at`）         |
| `-r, --restore <id>`  | 依 ID 還原軟刪除記錄                         |
| `--purge`             | 永久刪除所有軟刪除記錄                       |
| `--force`             | 略過永久刪除前的確認提示                     |
| `-l, --limit <n>`     | 限制回傳筆數（預設：`100`）                  |
| `--json`              | 以 JSON 格式輸出                             |
| `--config <path>`     | 設定檔路徑                                   |
| `-s, --schema <name>` | PostgreSQL 結構描述名稱（預設：`public`）    |

### 範例 {#examples-1}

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

分析查詢效能並找出最佳化機會。

```bash
kysera query analyze [options]
```

查詢語句需透過 `-q/--query` 傳入，或透過 `-f/--file` 從檔案讀取，沒有位置引數（Positional Argument）。

### 選項 {#options-2}

| 選項                    | 說明                                                      |
| ----------------------- | --------------------------------------------------------- |
| `-q, --query <sql>`     | 要分析的 SQL 查詢                                         |
| `-f, --file <path>`     | 從檔案讀取查詢                                            |
| `--format <type>`       | 輸出格式：`simple`、`detailed`、`json`（預設：`simple`）  |
| `-i, --show-indexes`    | 顯示索引使用資訊                                          |
| `-s, --show-statistics` | 顯示資料表統計資訊                                        |
| `--suggestions`         | 顯示最佳化建議（預設：`true`）                            |
| `-b, --benchmark <n>`   | 對查詢執行 N 次基準測試（預設：`1`）                      |
| `--json`                | 以 JSON 格式輸出結果（與 `--format json` 相同）           |
| `-c, --config <path>`   | 設定檔路徑                                                |

### 範例 {#examples-2}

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

### 輸出 {#output-1}

分析結果包含：

- 查詢類型偵測
- 參照的資料表
- 索引使用建議
- 潛在效能問題
- 最佳化建議

## explain {#explain}

顯示資料庫提供的查詢執行計畫。

```bash
kysera query explain [options]
```

與 `analyze` 相同，查詢語句來自 `-q/--query` 或 `-f/--file`，沒有位置引數。

### 選項 {#options-3}

| 選項                  | 說明                                                          |
| --------------------- | ------------------------------------------------------------- |
| `-q, --query <sql>`   | 要解釋的 SQL 查詢                                             |
| `-f, --file <path>`   | 從檔案讀取查詢                                                |
| `-a, --analyze`       | 執行查詢並顯示實際耗時（`EXPLAIN ANALYZE`）                   |
| `-v, --verbose`       | 顯示詳細輸出                                                  |
| `--format <type>`     | 輸出格式：`text`、`json`、`tree`、`yaml`（預設：`text`）      |
| `--buffers`           | 顯示緩衝區使用情況（PostgreSQL）                              |
| `--costs`             | 顯示成本估算（預設：`true`）                                  |
| `--timing`            | 顯示計時資訊（預設：`true`）                                  |
| `--summary`           | 在結尾顯示摘要（預設：`true`）                                |
| `--json`              | 以 JSON 格式輸出結果（與 `--format json` 相同）               |
| `-c, --config <path>` | 設定檔路徑                                                    |
| `-s, --schema <name>` | PostgreSQL 結構描述名稱（預設：`public`）                     |

### 範例 {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### 特定資料庫的執行計畫 {#database-specific-plans}

**PostgreSQL：**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL：**

```
EXPLAIN <query>
```

**SQLite：**

```
EXPLAIN QUERY PLAN <query>
```

## 使用情境 {#use-cases}

### 稽核近期活動 {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### 管理軟刪除資料 {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### 效能疑難排解 {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## 設定 {#configuration}

Query 指令會使用 `kysera.config.ts` 中的資料庫設定：

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## 延伸閱讀 {#see-also}

- [Debug 指令](/zh-tw/docs/cli/debug) - 查詢偵錯與效能剖析
- [@kysera/soft-delete](/zh-tw/docs/plugins/soft-delete) - 軟刪除外掛
- [分頁指南](/zh-tw/docs/guides/pagination) - 游標分頁與偏移分頁
