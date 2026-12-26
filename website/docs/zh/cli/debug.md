---
title: "debug"
description: "调试与性能分析工具"
slug: "/zh/docs/cli/debug"
locale: "zh"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

用于 SQL 查询和数据库操作的调试与性能分析工具。

:::warning{title="请使用 --query 传入查询，而非 -q"}
短参数 `-q` 会被全局静默标志占用，因此 `kysera debug profile -q "SELECT 1"` 会因 "too many arguments" 而失败。请始终使用完整形式 `--query`（下方示例均采用此方式）。
:::

## 命令 {#commands}

| 命令                | 说明                         |
| ----------------- | ---------------------------- |
| `sql`             | 实时 SQL 查询监控与调试      |
| `profile`         | 查询性能剖析与分析           |
| `errors`          | 错误分析与诊断               |
| `circuit-breaker` | 熔断器状态查看与管理         |
| `analyzer`        | 查询模式分析器               |

## sql {#sql}

实时 SQL 查询监控与调试。

```bash
kysera debug sql [options]
```

### 选项 {#options}

| 选项                        | 说明                                   |
| --------------------------- | -------------------------------------- |
| `-w, --watch`               | 监听模式 —— 实时监控查询               |
| `-f, --filter <pattern>`    | 按模式（正则表达式）过滤查询           |
| `-h, --highlight <keyword>` | 高亮显示特定关键字                     |
| `--show-params`             | 显示查询参数                           |
| `--show-duration`           | 显示查询执行耗时                       |
| `-l, --limit <n>`           | 限制显示的查询数量（默认：50）         |
| `-c, --config <path>`       | 配置文件路径                           |

### 示例 {#examples}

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

### 输出 {#output}

在监听模式下，每条查询将显示以下信息：

- 时间戳
- 查询 ID 及状态（✓ 成功 / ✗ 失败）
- 耗时（启用 `--show-duration` 时）
- 返回行数
- 带语法高亮的 SQL
- 参数（启用 `--show-params` 时）

该命令还会提供汇总统计信息：

- 按频率排序的高频查询模式
- 慢查询（>1s）
- 带错误信息的失败查询
- 成功率、平均耗时、P95 耗时

## profile {#profile}

提供统计指标的查询性能剖析与分析。

```bash
kysera debug profile [options]
```

### 选项 {#options-1}

| 选项                     | 说明                                         |
| ------------------------ | -------------------------------------------- |
| `-q, --query <sql>`      | 要剖析的 SQL 查询                            |
| `-t, --table <name>`     | 剖析特定表上的查询                           |
| `-o, --operation <type>` | 操作类型：select、insert、update、delete     |
| `-i, --iterations <n>`   | 迭代次数（默认：100）                        |
| `-w, --warmup <n>`       | 预热运行次数（默认：10）                     |
| `--show-plan`            | 显示查询执行计划                             |
| `--compare <query>`      | 与另一条查询进行对比                         |
| `--json`                 | 以 JSON 格式输出                             |
| `-c, --config <path>`    | 配置文件路径                                 |

### 示例 {#examples-1}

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

### 输出 {#output-1}

性能剖析结果包含：

**性能指标：**

- 平均耗时
- 最小/最大耗时
- P50（中位数）、P95、P99 百分位数
- 标准差

**响应时间分布：**

- 展示耗时分布的直方图

**执行计划**（启用 `--show-plan` 时）：

- PostgreSQL：EXPLAIN ANALYZE 输出
- MySQL：EXPLAIN 输出
- SQLite：EXPLAIN QUERY PLAN 输出

**分析：**

- 性能评级（优秀/良好/一般/较差）
- 基于标准差的稳定性评级

## errors {#errors}

错误分析与诊断。

```bash
kysera debug errors [options]
```

### 选项 {#options-2}

| 选项                     | 说明                                                           |
| ------------------------ | -------------------------------------------------------------- |
| `-s, --since <datetime>` | 显示指定时间之后的错误（ISO 8601）                             |
| `--until <datetime>`     | 显示指定时间之前的错误（ISO 8601）                             |
| `-l, --limit <n>`        | 限制结果数量（默认：100）                                      |
| `-p, --pattern <regex>`  | 按模式过滤错误                                                 |
| `-g, --group-by <field>` | 分组字段：error、table、operation、user（默认：error）         |
| `--show-queries`         | 显示失败的查询                                                 |
| `--json`                 | 以 JSON 格式输出                                               |
| `-c, --config <path>`    | 配置文件路径                                                   |

### 示例 {#examples-2}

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

熔断器状态查看与管理。

```bash
kysera debug circuit-breaker [options]
```

### 选项 {#options-3}

| 选项                   | 说明                                             |
| ---------------------- | ------------------------------------------------ |
| `-a, --action <type>`  | 操作：status、reset、open、close（默认：status） |
| `-s, --service <name>` | 服务名称：database、cache、api                   |
| `-w, --watch`          | 监听模式 —— 实时监控                             |
| `--force`              | 无需确认提示直接重置                             |
| `--json`               | 以 JSON 格式输出                                 |
| `-c, --config <path>`  | 配置文件路径                                     |

### 示例 {#examples-3}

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

### 熔断器状态 {#circuit-breaker-states}

| 状态        | 说明                             |
| ----------- | -------------------------------- |
| `CLOSED`    | 正常运行，请求正常通过           |
| `OPEN`      | 熔断开启，请求快速失败           |
| `HALF_OPEN` | 正在探测服务是否已恢复           |

在非交互模式或 JSON 模式下，重置操作必须显式传入 `--force`。读取和写入均使用同一个 `--config` 数据库；仅会修改所选服务的状态。持久化完成后才会报告成功。若状态缺失，将报告为空观测结果；连接或写入错误会直接导致命令失败，而不会伪造健康的默认状态。

`--watch` 是一个交互式状态视图。它会在每次刷新完成 1 秒后重新读取所选数据库，因此查询绝不会重叠，较慢或失败的读取也不会被显示为最新的健康快照。按下 Ctrl+C 或发送 SIGTERM 会在清理完正在进行的读取后停止该视图。JSON 自动化脚本应使用单次 `--json` 快照；将 JSON 输出或变更操作与 `--watch` 组合使用会在建立连接前即被拒绝。错误阈值和重试间隔从持久化的运行时状态中观测获取；此命令不负责配置这些参数。

## analyzer {#analyzer}

用于识别优化机会、索引使用情况和性能洞察的查询分析器。

```bash
kysera debug analyzer [options]
```

### 选项 {#options-4}

| 选项                  | 说明                               |
| --------------------- | ---------------------------------- |
| `-q, --query <sql>`   | 要分析的 SQL 查询                  |
| `-t, --table <name>`  | 分析特定表的查询                   |
| `-e, --explain`       | 显示执行计划                       |
| `-s, --suggestions`   | 显示优化建议（默认：true）         |
| `-i, --indexes`       | 分析索引使用情况                   |
| `--statistics`        | 显示表统计信息                     |
| `--json`              | 以 JSON 格式输出                   |
| `-c, --config <path>` | 配置文件路径                       |

### 示例 {#examples-4}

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

### 输出 {#output-2}

**查询分析：**

- 预估成本与行数
- 索引建议
- 缺失索引检测
- 查询复杂度评分

**索引分析（启用 `--indexes` 时）：**

- 索引使用统计
- 未使用索引
- 重复索引
- 推荐索引

**表统计信息（启用 `--statistics` 时）：**

- 行数
- 表大小
- 索引大小
- 平均行大小

## 配置 {#configuration}

调试命令使用 `kysera.config.ts` 中的数据库配置：

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## 前置条件 {#requirements}

部分调试功能需要额外配置：

### 查询日志表 {#query-logging-table}

用于非监听模式下的 `debug sql`：

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Kysera Debug 插件 {#kysera-debug-plugin}

若要自动记录查询日志，请使用 `@kysera/debug` 提供的 `withDebug` 包装你的数据库实例：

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

还可以传入自定义的 `logger`，将输出路由到你自己的日志系统中。

## 相关文档 {#see-also}

- [健康检查命令](/zh/docs/cli/health) - 数据库健康监控
- [@kysera/debug](/zh/docs/api/debug) - 调试插件 API
- [@kysera/infra](/zh/docs/api/infra) - 熔断器与弹性机制
