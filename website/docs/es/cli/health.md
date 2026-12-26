---
title: "health"
description: "Comandos de monitorización de estado de salud"
slug: "/es/docs/cli/health"
locale: "es"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Monitorización de estado de salud y métricas de la base de datos.

## Comandos {#commands}

### check {#check}

Realiza una comprobación de estado de salud.

```bash
kysera health check
```

**Opciones:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**Salida:**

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

Modo de monitorización continua. Limpia la pantalla y actualiza los resultados en cada intervalo. Disponible como comando independiente o mediante `check --watch`:

```bash
kysera health watch
kysera health check --watch
```

**Opciones:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Pulsa `Ctrl+C` para detener la monitorización.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Informe detallado de métricas.

```bash
kysera health metrics
```

**Opciones:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**Salida:**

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

## Estado de salud {#health-status}

| Estado    | Condición                    |
| --------- | ---------------------------- |
| HEALTHY   | Latencia < 100ms             |
| DEGRADED  | 100ms < Latencia < 500ms     |
| UNHEALTHY | Latencia > 500ms o errores   |

## Salida JSON {#json-output}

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

Cada entrada de `checks` incluye `name`, `status` y `message`. El objeto `metrics` añade `databaseVersion`, `poolMetrics` y `queryMetrics` cuando el dialecto y la configuración los exponen.

## Uso en CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Integración con endpoints HTTP {#http-endpoint-integration}

Usa la CLI para sondas de Kubernetes:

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
