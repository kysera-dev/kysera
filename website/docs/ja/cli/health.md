---
title: "health"
description: "ヘルスモニタリング用 CLI コマンドのリファレンス"
slug: "/ja/docs/cli/health"
locale: "ja"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

データベースのヘルスモニタリングとメトリクス取得を行います。

## コマンド {#commands}

### check {#check}

ヘルスチェックを実行します。

```bash
kysera health check
```

**オプション:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**出力例:**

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

継続的なモニタリングモードです。指定間隔ごとに画面をクリアして結果を更新します。独立したコマンドとしても、`check --watch` としても利用できます。

```bash
kysera health watch
kysera health check --watch
```

**オプション:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

モニタリングを終了するには `Ctrl+C` を押してください。

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

詳細なメトリクスレポートを表示します。

```bash
kysera health metrics
```

**オプション:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**出力例:**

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

## ヘルスステータス {#health-status}

| ステータス | 条件 |
| --------- | ------------------------- |
| HEALTHY   | レイテンシ < 100ms |
| DEGRADED  | 100ms < レイテンシ < 500ms |
| UNHEALTHY | レイテンシ > 500ms またはエラー |

## JSON 出力 {#json-output}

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

`checks` の各エントリには `name`、`status`、`message` が含まれます。ダイアレクトと設定によってメトリクスが公開されている場合、`metrics` オブジェクトには `databaseVersion`、`poolMetrics`、`queryMetrics` が追加されます。

## CI/CD での利用 {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## HTTP エンドポイントとの連携 {#http-endpoint-integration}

Kubernetes のプローブとして CLI を使用します。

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
