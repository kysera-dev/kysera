---
title: "health"
description: "健康检查监控命令"
slug: "/zh/docs/cli/health"
locale: "zh"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

数据库健康监控与指标。

## 命令 {#commands}

### check {#check}

执行健康检查。

```bash
kysera health check
```

**选项：**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**输出：**

```
Database Health Check
=====================

Status: ✓ HEALTHY

Connection
  Status:    Connected
  Latency:   23ms
  Version:   PostgreSQL 14.5

Pool
  Active:    2/10
  Idle:      8
  Waiting:   0

Query Metrics
  Total:     1,234
  Avg Time:  15ms
  Slow:      3
  Errors:    0

Last Check: 2024-01-15 10:30:00
```

### watch {#watch}

持续监控模式。每次间隔都会清屏并更新检查结果。既可以作为独立命令使用，也可以通过 `check --watch` 启用：

```bash
kysera health watch
kysera health check --watch
```

**选项：**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

按 `Ctrl+C` 停止监控。

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

详细的指标报告。

```bash
kysera health metrics
```

**选项：**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**输出：**

```
Database Metrics (Last 24h)
===========================

Queries
  Total:        12,345
  Per Second:   0.14
  Avg Duration: 18ms
  P95:          45ms
  P99:          120ms

Slow Queries (>100ms)
  Count:        23
  Percentage:   0.19%

Errors
  Total:        5
  Rate:         0.04%

Pool Usage
  Peak Active:  8/10
  Avg Active:   3/10
  Timeouts:     0
```

## 健康状态 {#health-status}

| 状态 | 条件 |
| --------- | ------------------------- |
| HEALTHY | 延迟 < 100ms |
| DEGRADED | 100ms < 延迟 < 500ms |
| UNHEALTHY | 延迟 > 500ms 或出现错误 |

## JSON 输出 {#json-output}

```bash
kysera health check --json
```

```json
{
  "status": "healthy",
  "checks": [
    {
      "name": "Database Connection",
      "status": "healthy",
      "message": "Connected successfully (4ms)"
    }
  ],
  "metrics": {
    "checkLatency": 4
  },
  "timestamp": "2026-08-02T11:07:35.927Z"
}
```

每个 `checks` 条目都包含 `name`、`status` 和 `message`。当数据库方言和配置支持时，`metrics` 对象还会包含 `databaseVersion`、`poolMetrics` 和 `queryMetrics`。

## 在 CI/CD 中使用 {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## HTTP 端点集成 {#http-endpoint-integration}

将 CLI 用于 Kubernetes 探针：

```yaml
# kubernetes deployment
livenessProbe:
  exec:
    command:
      - kysera
      - health
      - check
  initialDelaySeconds: 30
  periodSeconds: 10
```
