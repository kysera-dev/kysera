---
title: "health"
description: "Команди моніторингу стану бази даних"
slug: "/uk/docs/cli/health"
locale: "uk"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Моніторинг стану бази даних і збір метрик.

## Команди {#commands}

### check {#check}

Виконання перевірки стану.

```bash
kysera health check
```

**Параметри:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**Вивід:**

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

Режим безперервного моніторингу. Очищує екран та оновлює результати через заданий інтервал. Доступна як окрема команда або через `check --watch`:

```bash
kysera health watch
kysera health check --watch
```

**Параметри:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Натисніть `Ctrl+C`, щоб зупинити моніторинг.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Детальний звіт із метриками.

```bash
kysera health metrics
```

**Параметри:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**Вивід:**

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

## Стан працездатності {#health-status}

| Статус    | Умова                       |
| --------- | --------------------------- |
| HEALTHY   | Затримка < 100 мс           |
| DEGRADED  | 100 мс < Затримка < 500 мс  |
| UNHEALTHY | Затримка > 500 мс або помилки |

## Вивід у форматі JSON {#json-output}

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

Кожен запис у `checks` містить поля `name`, `status` і `message`. Об'єкт `metrics` доповнюється полями `databaseVersion`, `poolMetrics` і `queryMetrics`, якщо діалект і конфігурація надають ці дані.

## Використання в CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Інтеграція з HTTP-ендпоїнтом {#http-endpoint-integration}

Використовуйте CLI для проб (probes) Kubernetes:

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
