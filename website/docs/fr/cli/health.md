---
title: "health"
description: "Commandes de surveillance de l'état de santé"
slug: "/fr/docs/cli/health"
locale: "fr"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Surveillance de l'état de santé et des métriques de la base de données.

## Commandes {#commands}

### check {#check}

Effectuer une vérification de santé.

```bash
kysera health check
```

**Options :**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**Sortie :**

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

Mode de surveillance continue. Efface l'écran et met à jour les résultats à chaque intervalle. Disponible en tant que commande autonome ou via `check --watch` :

```bash
kysera health watch
kysera health check --watch
```

**Options :**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Appuyez sur `Ctrl+C` pour arrêter la surveillance.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Rapport détaillé des métriques.

```bash
kysera health metrics
```

**Options :**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**Sortie :**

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

## États de santé {#health-status}

| Statut    | Condition                   |
| --------- | --------------------------- |
| HEALTHY   | Latence < 100 ms            |
| DEGRADED  | 100 ms < Latence < 500 ms   |
| UNHEALTHY | Latence > 500 ms ou erreurs |

## Sortie JSON {#json-output}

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

Chaque entrée de `checks` contient `name`, `status` et `message`. L'objet `metrics` reçoit `databaseVersion`, `poolMetrics` et `queryMetrics` lorsque le dialecte et la configuration les exposent.

## Utilisation en CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Intégration avec un point de terminaison HTTP {#http-endpoint-integration}

Utilisez la CLI pour les sondes Kubernetes :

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
