---
title: "audit"
description: "稽核日誌與歷史追蹤指令參考"
slug: "/zh-tw/docs/cli/audit"
locale: "zh-tw"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

用於檢視、管理與分析稽核紀錄的稽核日誌與歷史追蹤指令。

## 指令 {#commands}

| 指令      | 說明                                     |
| --------- | ---------------------------------------- |
| `init`    | 產生建立稽核資料表的遷移檔案             |
| `logs`    | 使用篩選條件查詢稽核紀錄                 |
| `history` | 顯示實體的歷史時間軸                     |
| `restore` | 從稽核紀錄還原實體                       |
| `stats`   | 稽核紀錄統計資訊                         |
| `cleanup` | 清理舊的稽核紀錄                         |
| `compare` | 比較實體的兩個版本                       |
| `diff`    | 顯示版本之間的差異                       |

## init {#init}

產生建立稽核紀錄資料表的遷移檔案——相較於讓 [@kysera/audit](/zh-tw/docs/plugins/audit) 在首次使用時自動建立資料表，這是受架構遷移管理的替代方案。

```bash
kysera audit init
```

### 選項 {#options}

| 選項                  | 說明                                                             |
| --------------------- | ---------------------------------------------------------------- |
| `--table <name>`      | 稽核資料表名稱（預設：取自設定檔或 `audit_logs`）                |
| `--dialect-ddl`       | 輸出針對資料庫方言調校的 DDL，而非外掛的可攜式結構定義           |
| `-d, --dir <path>`    | 遷移檔案目錄（預設：取自設定檔）                                 |
| `-c, --config <path>` | 設定檔路徑                                                       |

### 可攜式與針對方言最佳化的 DDL {#portable-vs-dialect-tuned-ddl}

預設情況下，遷移檔案會對應外掛自動建立的**可攜式**結構定義：所有欄位皆使用 `TEXT` 型別、JSON 負載以序列化文字儲存、`changed_at` 採用 ISO-8601 字串。此方式在 PostgreSQL、MySQL 與 SQLite 上皆可一致運作。

`--dialect-ddl` 則會捨棄跨資料庫可攜性，以換取在已設定方言上的查詢便利性：

| 方言       | 調校後的型別                                            | 額外項目                                                      |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | `JSONB` 負載、`TIMESTAMPTZ`、`IDENTITY` 主鍵            | 在 `(table_name, entity_id)` 與 `changed_at` 上建立索引       |
| MySQL      | `JSON` 負載、`DATETIME(3)`、`AUTO_INCREMENT`            | 相同索引                                                      |
| SQLite     | 可攜式型別（TEXT 本身即為原生型別）                     | 相同索引                                                      |

無論採用哪種方式，外掛寫入的值都相同（JSON 字串與 ISO 時間戳記會由資料庫自動轉型）——但針對方言調校的遷移檔案會綁定該特定方言。使用 `--dialect-ddl` 時，設定檔中必須有 `database.dialect`。

### 範例 {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

此指令支援全域 `--dry-run`（僅回報結果而不實際寫入）與全域 `--json`（輸出 `{ file, table, mode, dialect }`，其中 `mode` 為 `"portable"` 或 `"dialect"`）。若同名的遷移檔案已存在，將會拒絕覆寫。

## logs {#logs}

使用彈性的篩選選項查詢稽核紀錄。

```bash
kysera audit logs [options]
```

### 選項 {#options-1}

| 選項                   | 說明                                       |
| ---------------------- | ------------------------------------------ |
| `-t, --table <name>`   | 依資料表名稱篩選                           |
| `-u, --user <id>`      | 依使用者 ID 篩選                           |
| `-a, --action <type>`  | 依動作篩選：INSERT、UPDATE、DELETE         |
| `-l, --limit <n>`      | 限制回傳筆數（預設：50）                   |
| `--since <datetime>`   | 顯示指定時間之後的紀錄（ISO 8601）         |
| `--until <datetime>`   | 顯示指定時間之前的紀錄（ISO 8601）         |
| `-e, --entity-id <id>` | 依實體 ID 篩選                             |
| `--json`               | 以 JSON 格式輸出                           |
| `-v, --verbose`        | 顯示包含變更內容的詳細資訊                 |
| `-c, --config <path>`  | 設定檔路徑                                 |
| `-s, --schema <name>`  | PostgreSQL schema 名稱（預設：public）     |

### 範例 {#examples}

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

### 輸出 {#output}

**表格檢視（預設）：**

| ID  | Time             | Table  | Action | Entity  | User   | Changes |
| --- | ---------------- | ------ | ------ | ------- | ------ | ------- |
| 123 | `2025-01-15 10:00` | users  | ~      | user-1  | admin  | 3       |
| 122 | `2025-01-15 09:45` | orders | +      | order-5 | system | -       |

動作符號：

- `+` INSERT（綠色）
- `~` UPDATE（黃色）
- `-` DELETE（紅色）

**詳細檢視（搭配 `--verbose`）：**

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

顯示特定實體的完整歷史時間軸。

```bash
kysera audit history <table> <id> [options]
```

### 參數 {#arguments}

| 參數    | 說明       |
| ------- | ---------- |
| `table` | 資料表名稱 |
| `id`    | 實體 ID    |

### 選項 {#options-2}

| 選項                  | 說明                                       |
| --------------------- | ------------------------------------------ |
| `-l, --limit <n>`     | 限制回傳筆數（預設：20）                   |
| `--show-values`       | 顯示變更的值                               |
| `--json`              | 以 JSON 格式輸出                           |
| `--reverse`           | 由舊到新排序（預設：由新到舊）             |
| `-c, --config <path>` | 設定檔路徑                                 |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：public）     |

### 範例 {#examples-1}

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

### 輸出 {#output-1}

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

從稽核紀錄將實體還原至先前的狀態。

```bash
kysera audit restore <audit-id> [options]
```

### 參數 {#arguments-1}

| 參數       | 說明                   |
| ---------- | ---------------------- |
| `audit-id` | 要從中還原的稽核紀錄 ID |

### 選項 {#options-3}

| 選項                  | 說明                   |
| --------------------- | ---------------------- |
| `--dry-run`           | 預覽還原而不實際執行   |
| `--force`             | 略過確認提示           |
| `--json`              | 以 JSON 格式輸出       |
| `-c, --config <path>` | 設定檔路徑             |

### 範例 {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### 輸出 {#output-2}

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

顯示稽核紀錄的統計數據與分析洞察。

```bash
kysera audit stats [options]
```

### 選項 {#options-4}

| 選項                      | 說明                                             |
| ------------------------- | ------------------------------------------------ |
| `-t, --table <name>`      | 依資料表名稱篩選統計資料                         |
| `-u, --user <id>`         | 依使用者 ID 篩選統計資料                         |
| `-p, --period <duration>` | 時間區間：1h、1d、1w、1m（預設：1d）             |
| `-f, --format <type>`     | 輸出格式：table、json、chart（預設：table）      |
| `-c, --config <path>`     | 設定檔路徑                                       |

### 範例 {#examples-3}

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

### 輸出 {#output-3}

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

清理舊的稽核紀錄以管理儲存空間。

```bash
kysera audit cleanup [options]
```

### 選項 {#options-5}

| 選項                      | 說明                                         |
| ------------------------- | -------------------------------------------- |
| `--older-than <duration>` | 刪除早於指定時間範圍的紀錄（30d、3m、1y）    |
| `-t, --table <name>`      | 僅清理指定的資料表                           |
| `--dry-run`               | 預覽清理而不實際刪除                         |
| `--force`                 | 略過確認提示                                 |
| `--batch-size <n>`        | 分批刪除的筆數（預設：1000）                 |
| `-c, --config <path>`     | 設定檔路徑                                   |

### 範例 {#examples-4}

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

### 輸出 {#output-4}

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

比較實體的兩個版本。

```bash
kysera audit compare <id1> <id2> [options]
```

### 參數 {#arguments-2}

| 參數  | 說明             |
| ----- | ---------------- |
| `id1` | 第一筆稽核紀錄 ID |
| `id2` | 第二筆稽核紀錄 ID |

### 選項 {#options-6}

| 選項                  | 說明             |
| --------------------- | ---------------- |
| `--json`              | 以 JSON 格式輸出 |
| `--show-values`       | 顯示完整欄位值   |
| `-c, --config <path>` | 設定檔路徑       |

### 範例 {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

顯示實體版本之間的差異。

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### 參數 {#arguments-3}

| 參數    | 說明                                                 |
| ------- | ---------------------------------------------------- |
| `table` | 資料表名稱                                           |
| `id`    | 實體 ID                                              |
| `from`  | 起始稽核紀錄 ID 或時間戳記（選填）                   |
| `to`    | 結束稽核紀錄 ID 或時間戳記（選填，預設：目前狀態）   |

### 選項 {#options-7}

| 選項                  | 說明                   |
| --------------------- | ---------------------- |
| `--json`              | 以 JSON 格式輸出       |
| `-u, --unified`       | 顯示統一差異（unified diff）格式 |
| `--no-color`          | 停用彩色輸出           |
| `-c, --config <path>` | 設定檔路徑             |

### 範例 {#examples-6}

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

## 系統需求 {#requirements}

查詢指令（`logs`、`history`、`restore`、`stats`、`cleanup`、`compare`、`diff`）適用於 `@kysera/audit` 寫入的資料表——包含 `operation`、`changed_by` 與 `changed_at` 欄位，且 JSON 負載以文字儲存——並支援 **PostgreSQL、MySQL 與 SQLite**（存在性檢查是透過資料庫內省進行，而非 `information_schema`）。資料表名稱會依據設定檔中的 `plugins.audit.auditTable`（預設為 `audit_logs`）。若缺少該資料表，系統會顯示簡短的設定提示，而非直接拋出錯誤。

若要建立資料表，請產生並執行遷移檔案：

```bash
kysera audit init
kysera migrate up
```

:::note{title="Kysera 0.9 之前版本的稽核資料表"}
非常早期的稽核資料表使用的是 `action`、`user_id` 與 `created_at` 欄位。查詢指令現在採用目前的外掛結構定義（`operation` / `changed_by` / `changed_at`）；若對 0.9 之前的舊版資料表執行查詢，將會因找不到欄位而失敗。請透過重新命名欄位來遷移這類資料表（例如 `ALTER TABLE audit_logs RENAME COLUMN action TO operation`，並同樣將 `user_id` → `changed_by`、`created_at` → `changed_at`）。
:::

## 延伸閱讀 {#see-also}

- [@kysera/audit](/zh-tw/docs/plugins/audit) - 稽核外掛設定
- [查詢指令](/zh-tw/docs/cli/query) - 依時間戳記查詢
- [除錯指令](/zh-tw/docs/cli/debug) - 錯誤分析
