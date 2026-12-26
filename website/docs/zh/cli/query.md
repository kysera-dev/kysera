---
title: "query"
description: "数据库查询实用程序与工具"
slug: "/zh/docs/cli/query"
locale: "zh"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

用于基于时间戳的查询、软删除记录管理以及查询分析的数据库查询实用工具。

## 命令 {#commands}

| 命令 | 说明 |
| ---- | ---- |
| `by-timestamp` | 按时间戳范围查询记录 |
| `soft-deleted` | 管理软删除记录 |
| `analyze` | 分析查询性能 |
| `explain` | 显示查询执行计划 |

## by-timestamp {#by-timestamp}

使用灵活的日期范围按时间戳查询记录。

```bash
kysera query by-timestamp [options]
```

### 选项 {#options}

| 选项 | 说明 |
| ---- | ---- |
| `-t, --table <name>` | 要查询的表名（必填） |
| `-c, --column <name>` | 时间戳列名（默认：`created_at`） |
| `--from <date>` | 开始日期（ISO 格式） |
| `--to <date>` | 结束日期（ISO 格式） |
| `--last <duration>` | 最近 N 小时/天/周/月（例如 `24h`、`7d`、`2w`、`1m`） |
| `--order <dir>` | 排序方向：asc 或 desc（默认：desc） |
| `-l, --limit <n>` | 限制返回结果数量（默认：100） |
| `--json` | 以 JSON 格式输出 |
| `--config <path>` | 配置文件路径 |

### 时长格式 {#duration-format}

`--last` 选项接受以下格式：

- `Nh` - 最近 N 小时（例如 `24h`）
- `Nd` - 最近 N 天（例如 `7d`）
- `Nw` - 最近 N 周（例如 `2w`）
- `Nm` - 最近 N 个月（例如 `1m`）

### 示例 {#examples}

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

### 输出 {#output}

结果将以格式化表格显示所查询表的所有列。NULL 值以灰色显示，日期格式化为 ISO 字符串。

## soft-deleted {#soft-deleted}

管理使用 `@kysera/soft-delete` 插件的表中的软删除记录。

```bash
kysera query soft-deleted [options]
```

### 选项 {#options-1}

| 选项 | 说明 |
| ---- | ---- |
| `-t, --table <name>` | 要查询的表名（必填） |
| `-c, --column <name>` | 软删除列名（默认：`deleted_at`） |
| `-r, --restore <id>` | 按 ID 恢复软删除记录 |
| `--purge` | 永久删除所有软删除记录 |
| `--force` | 跳过永久删除确认 |
| `-l, --limit <n>` | 限制返回结果数量（默认：100） |
| `--json` | 以 JSON 格式输出 |
| `--config <path>` | 配置文件路径 |
| `-s, --schema <name>` | PostgreSQL schema 名称（默认：`public`） |

### 示例 {#examples-1}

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

分析查询性能并识别优化机会。

```bash
kysera query analyze [options]
```

查询语句通过 `-q/--query` 传入或使用 `-f/--file` 从文件读取，不支持位置参数。

### 选项 {#options-2}

| 选项 | 说明 |
| ---- | ---- |
| `-q, --query <sql>` | 要分析的 SQL 查询 |
| `-f, --file <path>` | 从文件读取查询 |
| `--format <type>` | 输出格式：simple、detailed、json（默认：simple） |
| `-i, --show-indexes` | 显示索引使用信息 |
| `-s, --show-statistics` | 显示表统计信息 |
| `--suggestions` | 显示优化建议（默认：true） |
| `-b, --benchmark <n>` | 对查询进行 N 次基准测试（默认：1） |
| `--json` | 以 JSON 格式输出结果（与 `--format json` 相同） |
| `-c, --config <path>` | 配置文件路径 |

### 示例 {#examples-2}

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

### 输出 {#output-1}

分析结果包括：

- 查询类型检测
- 表引用
- 索引使用建议
- 潜在性能问题
- 优化建议

## explain {#explain}

显示来自数据库的查询执行计划。

```bash
kysera query explain [options]
```

与 `analyze` 一样，查询语句通过 `-q/--query` 传入或使用 `-f/--file` 从文件读取，不支持位置参数。

### 选项 {#options-3}

| 选项 | 说明 |
| ---- | ---- |
| `-q, --query <sql>` | 要查看执行计划的 SQL 查询 |
| `-f, --file <path>` | 从文件读取查询 |
| `-a, --analyze` | 执行查询并显示实际耗时（EXPLAIN ANALYZE） |
| `-v, --verbose` | 显示详细输出 |
| `--format <type>` | 输出格式：text、json、tree、yaml（默认：text） |
| `--buffers` | 显示缓冲区使用情况（PostgreSQL） |
| `--costs` | 显示成本估算（默认：true） |
| `--timing` | 显示耗时信息（默认：true） |
| `--summary` | 在末尾显示摘要（默认：true） |
| `--json` | 以 JSON 格式输出结果（与 `--format json` 相同） |
| `-c, --config <path>` | 配置文件路径 |
| `-s, --schema <name>` | PostgreSQL schema 名称（默认：`public`） |

### 示例 {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### 数据库特定执行计划 {#database-specific-plans}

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

## 使用场景 {#use-cases}

### 审计近期活动 {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### 管理软删除记录 {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### 性能故障排查 {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## 配置 {#configuration}

查询命令使用 `kysera.config.ts` 中的数据库配置：

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## 另请参阅 {#see-also}

- [Debug 命令](/zh/docs/cli/debug) - 查询调试与性能分析
- [@kysera/soft-delete](/zh/docs/plugins/soft-delete) - 软删除插件
- [分页指南](/zh/docs/guides/pagination) - 游标分页与偏移分页
