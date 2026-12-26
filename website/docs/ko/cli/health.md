---
title: "health"
description: "상태 모니터링 명령어"
slug: "/ko/docs/cli/health"
locale: "ko"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

데이터베이스 상태 모니터링 및 메트릭 확인 명령어입니다.

## 명령어 {#commands}

### check {#check}

상태 확인(health check)을 수행합니다.

```bash
kysera health check
```

**옵션:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**출력:**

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

연속 모니터링 모드입니다. 매 간격마다 화면을 지우고 결과를 업데이트합니다. 독립 명령어로 사용하거나 `check --watch`를 통해 사용할 수 있습니다:

```bash
kysera health watch
kysera health check --watch
```

**옵션:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

모니터링을 중지하려면 `Ctrl+C`를 누르세요.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

상세 메트릭 리포트입니다.

```bash
kysera health metrics
```

**옵션:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**출력:**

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

## 헬스 상태 {#health-status}

| 상태      | 조건                        |
| --------- | --------------------------- |
| HEALTHY   | 지연 시간 < 100ms           |
| DEGRADED  | 100ms < 지연 시간 < 500ms   |
| UNHEALTHY | 지연 시간 > 500ms 또는 오류 |

## JSON 출력 {#json-output}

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

각 `checks` 항목에는 `name`, `status`, `message`가 포함됩니다. dialect와 구성에서 해당 정보를 제공하는 경우 `metrics` 객체에 `databaseVersion`, `poolMetrics`, `queryMetrics`가 추가됩니다.

## CI/CD에서 사용하기 {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## HTTP 엔드포인트 통합 {#http-endpoint-integration}

Kubernetes 프로브에 CLI를 사용하세요:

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
