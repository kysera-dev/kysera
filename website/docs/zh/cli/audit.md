---
title: "audit"
description: "审计日志记录与历史追踪"
slug: "/zh/docs/cli/audit"
locale: "zh"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

用于查看、管理和分析审计日志的审计日志记录与历史追踪命令。

## 命令 {#commands}

| 命令 | 说明 |
| --------- | -------------------------------------------------- |
| `init`    | 生成用于创建审计表的迁移文件 |
| `logs`    | 使用筛选条件查询审计日志 |
| `history` | 显示实体历史时间线 |
| `restore` | 从审计日志恢复实体 |
| `stats`   | 审计日志统计信息 |
| `cleanup` | 清理旧审计日志 |
| `compare` | 比较实体版本 |
| `diff`    | 显示版本之间的差异 |

## init {#init}

生成用于创建审计日志表的迁移文件——这是让 [@kysera/audit](/zh/docs/plugins/audit) 在首次使用时自动建表之外的、由 schema 管理的替代方案。

```bash
kysera audit init
```

### 选项 {#options}

| 选项 | 说明 |
| --------------------- | ------------------------------------------------------------ |
| `--table <name>`      | 审计表名称（默认值：来自配置或 `audit_logs`） |
| `--dialect-ddl`       | 生成针对特定方言调优的 DDL，而非插件的可移植 schema |
| `-d, --dir <path>`    | 迁移文件目录（默认值：来自配置） |
| `-c, --config <path>` | 配置文件路径 |

### 可移植 DDL 与方言调优 DDL {#portable-vs-dialect-tuned-ddl}

默认情况下，迁移文件与插件自动创建的**可移植** schema 保持一致：全部使用 `TEXT` 列，JSON 负载以序列化文本形式存储，`changed_at` 为 ISO-8601 字符串。这在 PostgreSQL、MySQL 和 SQLite 上的行为完全相同。

`--dialect-ddl` 以牺牲可移植性为代价，换取所配置方言上更好的可查询性：

| 方言 | 调优后的类型 | 额外特性 |
| ---------- | -------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | `JSONB` 负载、`TIMESTAMPTZ`、`IDENTITY` 主键 | 在 `(table_name, entity_id)` 和 `changed_at` 上建立索引 |
| MySQL      | `JSON` 负载、`DATETIME(3)`、`AUTO_INCREMENT` | 相同索引 |
| SQLite     | 可移植类型（`TEXT` 本身就是原生类型） | 相同索引 |

无论哪种方式，插件写入的值都是相同的（JSON 字符串和 ISO 时间戳会由数据库进行类型转换）——但经过方言调优的迁移文件会绑定到该方言。使用 `--dialect-ddl` 需要在配置中设置 `database.dialect`。

### 示例 {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

该命令支持全局 `--dry-run`（仅报告而不写入文件）和全局 `--json`（输出 `{ file, table, mode, dialect }`，其中 `mode` 为 `"portable"` 或 `"dialect"`）。如果已存在同名迁移文件，该命令会拒绝覆盖。

## logs {#logs}

使用灵活的筛选选项查询审计日志。

```bash
kysera audit logs [options]
```

### 选项 {#options-1}

| 选项 | 说明 |
| ------------------------ | ------------------------------------------- |
| `-t, --table <name>`     | 按表名筛选 |
| `-u, --user <id>`        | 按用户 ID 筛选 |
| `-a, --action <type>`    | 按操作类型筛选：INSERT、UPDATE、DELETE |
| `-l, --limit <n>`        | 限制结果数量（默认值：50） |
| `--since <datetime>`     | 显示指定时间之后的日志（ISO 8601） |
| `--until <datetime>`     | 显示指定时间之前的日志（ISO 8601） |
| `-e, --entity-id <id>`   | 按实体 ID 筛选 |
| `--json`                 | 以 JSON 格式输出 |
| `-v, --verbose`          | 显示包含变更详情在内的详细信息 |
| `-c, --config <path>`    | 配置文件路径 |
| `-s, --schema <name>`    | PostgreSQL schema 名称（默认值：public） |

### 示例 {#examples}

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

### 输出 {#output}

**表格视图（默认）：**

| ID  | 时间 | 表 | 操作 | 实体 | 用户 | 变更数 |
| --- | ---------------- | ------ | ------ | ------- | ------ | ------- |
| 123 | `2025-01-15 10:00` | users  | ~      | user-1  | admin  | 3       |
| 122 | `2025-01-15 09:45` | orders | +      | order-5 | system | -       |

操作符号：

- `+` INSERT（绿色）
- `~` UPDATE（黄色）
- `-` DELETE（红色）

**详细视图（使用 `--verbose`）：**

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

显示特定实体的完整历史时间线。

```bash
kysera audit history <table> <id> [options]
```

### 参数 {#arguments}

| 参数 | 说明 |
| -------- | ----------- |
| `table`  | 表名 |
| `id`     | 实体 ID |

### 选项 {#options-2}

| 选项 | 说明 |
| --------------------- | ----------------------------------------- |
| `-l, --limit <n>`     | 限制结果数量（默认值：20） |
| `--show-values`       | 显示变更后的值 |
| `--json`              | 以 JSON 格式输出 |
| `--reverse`           | 按从旧到新顺序显示（默认：从新到旧） |
| `-c, --config <path>` | 配置文件路径 |
| `-s, --schema <name>` | PostgreSQL schema 名称（默认值：public） |

### 示例 {#examples-1}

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

### 输出 {#output-1}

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

从审计日志将实体恢复到之前的某个状态。

```bash
kysera audit restore <audit-id> [options]
```

### 参数 {#arguments-1}

| 参数 | 说明 |
| ---------- | ---------------------------- |
| `audit-id` | 要恢复自哪条审计日志的 ID |

### 选项 {#options-3}

| 选项 | 说明 |
| --------------------- | --------------------------------- |
| `--dry-run`           | 预览恢复操作而不实际执行 |
| `--force`             | 跳过确认提示 |
| `--json`              | 以 JSON 格式输出 |
| `-c, --config <path>` | 配置文件路径 |

### 示例 {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### 输出 {#output-2}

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

显示审计日志统计与洞察信息。

```bash
kysera audit stats [options]
```

### 选项 {#options-4}

| 选项 | 说明 |
| ------------------------- | -------------------------------------------------- |
| `-t, --table <name>`      | 按表名筛选统计数据 |
| `-u, --user <id>`         | 按用户 ID 筛选统计数据 |
| `-p, --period <duration>` | 时间范围：1h、1d、1w、1m（默认值：1d） |
| `-f, --format <type>`     | 输出格式：table、json、chart（默认值：table） |
| `-c, --config <path>`     | 配置文件路径 |

### 示例 {#examples-3}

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

### 输出 {#output-3}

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

清理旧的审计日志以管理存储空间。

```bash
kysera audit cleanup [options]
```

### 选项 {#options-5}

| 选项 | 说明 |
| ------------------------- | --------------------------------------------- |
| `--older-than <duration>` | 删除早于指定时长的日志（30d、3m、1y） |
| `-t, --table <name>`      | 仅清理特定表 |
| `--dry-run`               | 预览清理操作而不实际删除 |
| `--force`                 | 跳过确认提示 |
| `--batch-size <n>`        | 分批删除（默认值：1000） |
| `-c, --config <path>`     | 配置文件路径 |

### 示例 {#examples-4}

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

### 输出 {#output-4}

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

比较实体的两个版本。

```bash
kysera audit compare <id1> <id2> [options]
```

### 参数 {#arguments-2}

| 参数 | 说明 |
| -------- | ------------------- |
| `id1`    | 第一个审计日志 ID |
| `id2`    | 第二个审计日志 ID |

### 选项 {#options-6}

| 选项 | 说明 |
| --------------------- | -------------------------- |
| `--json`              | 以 JSON 格式输出 |
| `--show-values`       | 显示完整字段值 |
| `-c, --config <path>` | 配置文件路径 |

### 示例 {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

显示实体版本之间的差异。

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### 参数 {#arguments-3}

| 参数 | 说明 |
| -------- | --------------------------------------------------------- |
| `table`  | 表名 |
| `id`     | 实体 ID |
| `from`   | 起始审计日志 ID 或时间戳（可选） |
| `to`     | 目标审计日志 ID 或时间戳（可选，默认值：当前版本） |

### 选项 {#options-7}

| 选项 | 说明 |
| --------------------- | -------------------------- |
| `--json`              | 以 JSON 格式输出 |
| `-u, --unified`       | 显示统一 diff 格式 |
| `--no-color`          | 禁用彩色输出 |
| `-c, --config <path>` | 配置文件路径 |

### 示例 {#examples-6}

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

## 要求 {#requirements}

查询命令（`logs`、`history`、`restore`、`stats`、`cleanup`、`compare`、`diff`）适用于 `@kysera/audit` 写入的表——包含 `operation`、`changed_by` 和 `changed_at` 列，JSON 负载以文本形式存储——支持 **PostgreSQL、MySQL 和 SQLite**（表存在性通过数据库自省检查，而非 `information_schema`）。表名遵循配置中的 `plugins.audit.auditTable`（默认为 `audit_logs`）。如果表不存在，你将看到一条简短的初始化提示而非错误。

要创建该表，请生成并运行迁移：

```bash
kysera audit init
kysera migrate up
```

:::note{title="0.9 之前版本的 Kysera 审计表"}
非常早期的审计表使用的是 `action`、`user_id` 和 `created_at` 列。如今查询命令使用的是当前插件 schema（`operation` / `changed_by` / `changed_at`）；针对 0.9 之前的旧表执行命令时，会因未知列而报错。请通过重命名列来迁移这些表（例如 `ALTER TABLE audit_logs RENAME COLUMN action TO operation`，并同样将 `user_id` 改为 `changed_by`、`created_at` 改为 `changed_at`）。
:::

## 另请参阅 {#see-also}

- [@kysera/audit](/zh/docs/plugins/audit) - 审计插件配置
- [历史查询命令](/zh/docs/cli/query) - 按时间戳查询
- [调试命令](/zh/docs/cli/debug) - 错误分析
