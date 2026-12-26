---
title: "health"
description: "Polecenia monitorowania stanu bazy danych"
slug: "/pl/docs/cli/health"
locale: "pl"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Monitorowanie stanu bazy danych oraz metryk.

## Polecenia {#commands}

### check {#check}

Wykonaj kontrolę stanu.

```bash
kysera health check
```

**Opcje:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**Wyjście:**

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

Tryb ciągłego monitorowania. Czyści ekran i aktualizuje wyniki w każdym interwale. Dostępne jako samodzielne polecenie lub przez `check --watch`:

```bash
kysera health watch
kysera health check --watch
```

**Opcje:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Naciśnij `Ctrl+C`, aby zatrzymać monitorowanie.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Szczegółowy raport metryk.

```bash
kysera health metrics
```

**Opcje:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**Wyjście:**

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

## Status stanu {#health-status}

| Status    | Warunek                   |
| --------- | ------------------------- |
| HEALTHY   | Opóźnienie < 100ms        |
| DEGRADED  | 100ms < Opóźnienie < 500ms |
| UNHEALTHY | Opóźnienie > 500ms lub błędy |

## Wyjście JSON {#json-output}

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

Każdy wpis w `checks` zawiera `name`, `status` oraz `message`. Obiekt `metrics` zyskuje pola `databaseVersion`, `poolMetrics` i `queryMetrics`, gdy dialekt oraz konfiguracja je udostępniają.

## Użycie w CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Integracja z punktem końcowym HTTP {#http-endpoint-integration}

Użyj CLI dla sond Kubernetes:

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
