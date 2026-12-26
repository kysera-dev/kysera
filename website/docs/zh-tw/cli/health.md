---
title: "health"
description: "健康檢查監控指令"
slug: "/zh-tw/docs/cli/health"
locale: "zh-tw"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

資料庫健康檢查監控與指標。

## 指令 {#commands}

### check {#check}

執行健康檢查。

```bash
kysera health check
```

**選項：**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**輸出：**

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

持續監控模式。會在每個間隔清除畫面並更新結果。可作為獨立指令使用，或透過 `check --watch` 執行：

```bash
kysera health watch
kysera health check --watch
```

**選項：**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

按下 `Ctrl+C` 即可停止監控。

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

詳細的指標報告。

```bash
kysera health metrics
```

**選項：**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**輸出：**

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

## 健康狀態 {#health-status}

| 狀態      | 條件                    |
| --------- | ----------------------- |
| HEALTHY   | 延遲 < 100ms            |
| DEGRADED  | 100ms < 延遲 < 500ms    |
| UNHEALTHY | 延遲 > 500ms 或發生錯誤 |

## JSON 輸出 {#json-output}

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

每個 `checks` 項目都會包含 `name`、`status` 與 `message`。當方言與設定有提供相關資訊時，`metrics` 物件會額外包含 `databaseVersion`、`poolMetrics` 與 `queryMetrics`。

## 在 CI/CD 中使用 {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## HTTP 端點整合 {#http-endpoint-integration}

將 CLI 用於 Kubernetes 探針（probes）：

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
