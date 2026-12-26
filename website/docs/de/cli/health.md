---
title: "health"
description: "Befehle zur Zustandsüberwachung"
slug: "/de/docs/cli/health"
locale: "de"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Datenbank-Zustandsüberwachung und Metriken.

## Befehle {#commands}

### check {#check}

Führt einen Health-Check durch.

```bash
kysera health check
```

**Optionen:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**Ausgabe:**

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

Kontinuierlicher Überwachungsmodus. Löscht den Bildschirm und aktualisiert die Ergebnisse in jedem Intervall. Als eigenständiger Befehl oder über `check --watch` verfügbar:

```bash
kysera health watch
kysera health check --watch
```

**Optionen:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Drücken Sie `Ctrl+C`, um die Überwachung zu beenden.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Detaillierter Metrikbericht.

```bash
kysera health metrics
```

**Optionen:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**Ausgabe:**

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

## Gesundheitsstatus {#health-status}

| Status    | Bedingung                  |
| --------- | -------------------------- |
| HEALTHY   | Latenz < 100ms             |
| DEGRADED  | 100ms < Latenz < 500ms     |
| UNHEALTHY | Latenz > 500ms oder Fehler |

## JSON-Ausgabe {#json-output}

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

Jeder `checks`-Eintrag enthält `name`, `status` und `message`. Das `metrics`-Objekt erhält `databaseVersion`, `poolMetrics` und `queryMetrics`, sofern Dialekt und Konfiguration diese bereitstellen.

## Einsatz in CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Integration über HTTP-Endpunkte {#http-endpoint-integration}

Verwenden Sie die CLI für Kubernetes-Probes:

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
