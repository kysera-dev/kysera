---
title: "health"
description: "Perintah pemantauan kesehatan"
slug: "/id/docs/cli/health"
locale: "id"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Pemantauan kesehatan dan metrik basis data.

## Perintah {#commands}

### check {#check}

Lakukan pemeriksaan kesehatan.

```bash
kysera health check
```

**Opsi:**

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

Mode pemantauan berkelanjutan. Membersihkan layar dan memperbarui hasil pada setiap interval. Tersedia sebagai perintah mandiri atau melalui `check --watch`:

```bash
kysera health watch
kysera health check --watch
```

**Opsi:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Tekan `Ctrl+C` untuk menghentikan pemantauan.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Laporan metrik terperinci.

```bash
kysera health metrics
```

**Opsi:**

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

## Status Kesehatan {#health-status}

| Status    | Kondisi                    |
| --------- | -------------------------- |
| HEALTHY   | Latensi < 100ms            |
| DEGRADED  | 100ms < Latensi < 500ms    |
| UNHEALTHY | Latensi > 500ms atau galat |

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

Setiap entri `checks` memuat `name`, `status`, dan `message`. Objek `metrics` mendapatkan `databaseVersion`, `poolMetrics`, dan `queryMetrics` saat dialek dan konfigurasi mengeksposnya.

## Penggunaan dalam CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Integrasi Endpoint HTTP {#http-endpoint-integration}

Gunakan CLI untuk probe Kubernetes:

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
