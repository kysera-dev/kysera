---
title: "health"
description: "Команды мониторинга состояния базы данных"
slug: "/ru/docs/cli/health"
locale: "ru"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Мониторинг состояния и метрики базы данных.

## Команды {#commands}

### check {#check}

Выполнить проверку состояния.

```bash
kysera health check
```

**Параметры:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**Вывод:**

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

Режим непрерывного мониторинга. Очищает экран и обновляет результаты с заданным интервалом. Доступен как отдельная команда или через `check --watch`:

```bash
kysera health watch
kysera health check --watch
```

**Параметры:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Нажмите `Ctrl+C`, чтобы остановить мониторинг.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Подробный отчёт по метрикам.

```bash
kysera health metrics
```

**Параметры:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**Вывод:**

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

## Статус состояния {#health-status}

| Статус    | Условие                       |
| --------- | ----------------------------- |
| HEALTHY   | Задержка < 100мс              |
| DEGRADED  | 100мс < Задержка < 500мс      |
| UNHEALTHY | Задержка > 500мс или ошибки   |

## Вывод в формате JSON {#json-output}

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

Каждая запись `checks` содержит поля `name`, `status` и `message`. Объект `metrics` дополняется полями `databaseVersion`, `poolMetrics` и `queryMetrics`, если диалект и конфигурация предоставляют эти данные.

## Использование в CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Интеграция с HTTP-эндпоинтами {#http-endpoint-integration}

Используйте CLI для проверок (probes) в Kubernetes:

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
