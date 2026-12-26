---
title: "debug"
description: "除錯與效能分析工具"
slug: "/zh-tw/docs/cli/debug"
locale: "zh-tw"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

用於 SQL 查詢與資料庫操作的除錯和效能分析工具。

:::warning{title="請使用 --query 而非 -q 傳遞查詢"}
短旗標 `-q` 會被全域靜音旗標消耗，因此執行 `kysera debug profile -q "SELECT 1"` 會失敗並顯示「too many arguments」（引數過多）錯誤。請務必使用完整形式的 `--query`（以下範例皆採用此寫法）。
:::

## 指令 {#commands}

| 指令 | 說明 |
| ----------------- | -------------------------------------------- |
| `sql` | 即時 SQL 查詢監控與除錯 |
| `profile` | 查詢效能剖析與分析 |
| `errors` | 錯誤分析與診斷 |
| `circuit-breaker` | 斷路器狀態與管理 |
| `analyzer` | 查詢模式分析器 |

## sql {#sql}

即時 SQL 查詢監控與除錯。

```bash
kysera debug sql [options]
```

### 選項 {#options}

| 選項 | 說明 |
| --------------------------- | --------------------------------------------- |
| `-w, --watch` | 監看模式 —— 即時監控查詢 |
| `-f, --filter <pattern>` | 依模式（正規表示式）篩選查詢 |
| `-h, --highlight <keyword>` | 醒目提示特定關鍵字 |
| `--show-params` | 顯示查詢參數 |
| `--show-duration` | 顯示查詢執行時間 |
| `-l, --limit <n>` | 限制顯示的查詢數量（預設：50） |
| `-c, --config <path>` | 設定檔路徑 |

### 範例 {#examples}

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

### 輸出 {#output}

在監看模式下，每筆查詢會顯示以下資訊：

- 時間戳記
- 查詢 ID 與狀態（✓ 成功 / ✗ 錯誤）
- 執行時間（若有指定 `--show-duration`）
- 資料列數
- 具備語法醒目提示的 SQL
- 參數（若有指定 `--show-params`）

此指令也會提供摘要統計資訊：

- 依頻率排序的熱門查詢模式
- 慢查詢（>1s）
- 失敗的查詢與錯誤訊息
- 成功率、平均執行時間、P95 執行時間

## profile {#profile}

提供統計指標的查詢效能剖析與分析。

```bash
kysera debug profile [options]
```

### 選項 {#options-1}

| 選項 | 說明 |
| ------------------------ | ---------------------------------------------- |
| `-q, --query <sql>` | 要剖析的 SQL 查詢 |
| `-t, --table <name>` | 針對特定資料表剖析查詢 |
| `-o, --operation <type>` | 操作類型：select、insert、update、delete |
| `-i, --iterations <n>` | 執行反覆次數（預設：100） |
| `-w, --warmup <n>` | 暖機執行次數（預設：10） |
| `--show-plan` | 顯示查詢執行計畫 |
| `--compare <query>` | 與另一筆查詢進行比較 |
| `--json` | 以 JSON 格式輸出 |
| `-c, --config <path>` | 設定檔路徑 |

### 範例 {#examples-1}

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

### 輸出 {#output-1}

效能剖析結果包含：

**效能指標：**

- 平均執行時間
- 最小 / 最大執行時間
- P50（中位數）、P95、P99 百分位數
- 標準差

**回應時間分佈：**

- 顯示時間分佈的直方圖

**執行計畫**（搭配 `--show-plan`）：

- PostgreSQL：EXPLAIN ANALYZE 輸出
- MySQL：EXPLAIN 輸出
- SQLite：EXPLAIN QUERY PLAN 輸出

**分析：**

- 效能評級（極佳 / 良好 / 普通 / 較差）
- 依據標準差計算的一致性評級

## errors {#errors}

錯誤分析與診斷。

```bash
kysera debug errors [options]
```

### 選項 {#options-2}

| 選項 | 說明 |
| ------------------------ | -------------------------------------------------------- |
| `-s, --since <datetime>` | 顯示指定日期時間之後的錯誤（ISO 8601） |
| `--until <datetime>` | 顯示指定日期時間之前的錯誤（ISO 8601） |
| `-l, --limit <n>` | 限制結果數量（預設：100） |
| `-p, --pattern <regex>` | 依模式篩選錯誤 |
| `-g, --group-by <field>` | 分組依據：error、table、operation、user（預設：error） |
| `--show-queries` | 顯示失敗的查詢 |
| `--json` | 以 JSON 格式輸出 |
| `-c, --config <path>` | 設定檔路徑 |

### 範例 {#examples-2}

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

斷路器狀態與管理。

```bash
kysera debug circuit-breaker [options]
```

### 選項 {#options-3}

| 選項 | 說明 |
| ---------------------- | ---------------------------------------------------- |
| `-a, --action <type>` | 動作：status、reset、open、close（預設：status） |
| `-s, --service <name>` | 服務名稱：database、cache、api |
| `-w, --watch` | 監看模式 —— 即時監控 |
| `--force` | 不經提示直接確認重設 |
| `--json` | 以 JSON 格式輸出 |
| `-c, --config <path>` | 設定檔路徑 |

### 範例 {#examples-3}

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

### 斷路器狀態 {#circuit-breaker-states}

| 狀態 | 說明 |
| ----------- | --------------------------------------- |
| `CLOSED` | 正常運作，請求可通過 |
| `OPEN` | 斷路器開啟，請求快速失敗 |
| `HALF_OPEN` | 正在測試服務是否已恢復 |

在非互動模式或 JSON 模式下進行重設時，必須明確指定 `--force`。讀取與寫入皆使用同一個 `--config` 資料庫；僅會變更選定的服務。會在持久化完成後回報成功。若缺少狀態，會回報為空觀察結果；若發生連線或寫入錯誤，指令會直接失敗，而不會偽造健康的預設狀態。

`--watch` 為互動式狀態檢視模式。它會在每次重新整理完成後一秒再次讀取選定的資料庫，因此查詢絕不會重疊，且較慢或失敗的讀取也不會被顯示為最新的健康快照。按下 Ctrl+C 或送出 SIGTERM 時，會在清理任何進行中的讀取後停止檢視。JSON 自動化應使用單次的 `--json` 快照；在連線前就會拒絕將 JSON 或變更操作與 `--watch` 混用。錯誤閾值與重試間隔是從持久化的執行期狀態中觀察而得，此指令不會設定這些參數。

## analyzer {#analyzer}

用於識別最佳化機會、索引使用情況與效能洞見的查詢分析器。

```bash
kysera debug analyzer [options]
```

### 選項 {#options-4}

| 選項 | 說明 |
| --------------------- | --------------------------------------------- |
| `-q, --query <sql>` | 要分析的 SQL 查詢 |
| `-t, --table <name>` | 分析特定資料表的查詢 |
| `-e, --explain` | 顯示執行計畫 |
| `-s, --suggestions` | 顯示最佳化建議（預設：true） |
| `-i, --indexes` | 分析索引使用情況 |
| `--statistics` | 顯示資料表統計資訊 |
| `--json` | 以 JSON 格式輸出 |
| `-c, --config <path>` | 設定檔路徑 |

### 範例 {#examples-4}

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

### 輸出 {#output-2}

**查詢分析：**

- 估計成本與資料列數
- 索引建議
- 缺少索引偵測
- 查詢複雜度分數

**索引分析（搭配 `--indexes`）：**

- 索引使用統計資訊
- 未使用的索引
- 重複的索引
- 建議建立的索引

**資料表統計資訊（搭配 `--statistics`）：**

- 資料列數
- 資料表大小
- 索引大小
- 平均資料列大小

## 設定 {#configuration}

除錯指令會使用來自 `kysera.config.ts` 的資料庫設定：

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## 需求 {#requirements}

部分除錯功能需要額外設定：

### 查詢記錄資料表 {#query-logging-table}

在不使用監看模式的情況下執行 `debug sql` 時：

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Kysera 除錯外掛程式 {#kysera-debug-plugin}

若要啟用自動查詢記錄，請使用來自 `@kysera/debug` 的 `withDebug` 包裝您的資料庫：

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

您也可以提供自訂的 `logger`，將輸出導向至您自己的日誌系統。

## 延伸閱讀 {#see-also}

- [Health 指令](/zh-tw/docs/cli/health) - 資料庫健康狀態監控
- [@kysera/debug](/zh-tw/docs/api/debug) - 除錯外掛程式 API
- [@kysera/infra](/zh-tw/docs/api/infra) - 斷路器與韌性機制
