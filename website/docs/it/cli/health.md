---
title: "health"
description: "Comandi per il monitoraggio dello stato di salute"
slug: "/it/docs/cli/health"
locale: "it"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Monitoraggio dello stato di salute e metriche del database.

## Comandi {#commands}

### check {#check}

Esegue un controllo dello stato di salute.

```bash
kysera health check
```

**Opzioni:**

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

Modalità di monitoraggio continuo. Pulisce lo schermo e aggiorna i risultati a ogni intervallo. Disponibile come comando autonomo o tramite `check --watch`:

```bash
kysera health watch
kysera health check --watch
```

**Opzioni:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Premi `Ctrl+C` per interrompere il monitoraggio.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Report dettagliato delle metriche.

```bash
kysera health metrics
```

**Opzioni:**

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

## Stato di salute {#health-status}

| Stato     | Condizione                |
| --------- | ------------------------- |
| HEALTHY   | Latenza < 100ms           |
| DEGRADED  | 100ms < Latenza < 500ms   |
| UNHEALTHY | Latenza > 500ms o errori  |

## Output JSON {#json-output}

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

Ogni voce di `checks` contiene `name`, `status` e `message`. L'oggetto `metrics` include `databaseVersion`, `poolMetrics` e `queryMetrics` quando il dialetto e la configurazione li espongono.

## Uso in CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Integrazione con endpoint HTTP {#http-endpoint-integration}

Usa la CLI per i probe di Kubernetes:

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
