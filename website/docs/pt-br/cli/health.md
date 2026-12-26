---
title: "health"
description: "Comandos de monitoramento de saúde"
slug: "/pt-br/docs/cli/health"
locale: "pt-br"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Monitoramento de saúde e métricas do banco de dados.

## Comandos {#commands}

### check {#check}

Executa uma verificação de saúde.

```bash
kysera health check
```

**Opções:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**Saída:**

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

Modo de monitoramento contínuo. Limpa a tela e atualiza os resultados a cada intervalo. Disponível como comando autônomo ou via `check --watch`:

```bash
kysera health watch
kysera health check --watch
```

**Opções:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Pressione `Ctrl+C` para parar o monitoramento.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Relatório detalhado de métricas.

```bash
kysera health metrics
```

**Opções:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**Saída:**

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

## Status de Saúde {#health-status}

| Status    | Condição                  |
| --------- | ------------------------- |
| HEALTHY   | Latência < 100ms          |
| DEGRADED  | 100ms < Latência < 500ms  |
| UNHEALTHY | Latência > 500ms ou erros |

## Saída JSON {#json-output}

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

Cada entrada em `checks` contém `name`, `status` e `message`. O objeto `metrics` recebe `databaseVersion`, `poolMetrics` e `queryMetrics` quando o dialeto e a configuração os expõem.

## Uso em CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Integração com Endpoints HTTP {#http-endpoint-integration}

Use a CLI para sondas (probes) do Kubernetes:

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
