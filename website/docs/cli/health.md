---
title: health
description: Health monitoring commands
---

# kysera health {#kysera-health}

Database health monitoring and metrics.

## Commands {#commands}

### check {#check}

Perform health check.

```bash
kysera health check
```

**Options:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**Output:**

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

Continuous monitoring mode. Clears screen and updates results at each interval. Available as a standalone command or via `check --watch`:

```bash
kysera health watch
kysera health check --watch
```

**Options:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Press `Ctrl+C` to stop monitoring.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Detailed metrics report.

```bash
kysera health metrics
```

**Options:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**Output:**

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

## Health Status {#health-status}

| Status    | Condition                 |
| --------- | ------------------------- |
| HEALTHY   | Latency < 100ms           |
| DEGRADED  | 100ms < Latency < 500ms   |
| UNHEALTHY | Latency > 500ms or errors |

## JSON Output {#json-output}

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

Each `checks` entry carries `name`, `status`, and `message`. The `metrics` object gains `databaseVersion`, `poolMetrics`, and `queryMetrics` when the dialect and configuration expose them.

## Use in CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## HTTP Endpoint Integration {#http-endpoint-integration}

Use CLI for Kubernetes probes:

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
