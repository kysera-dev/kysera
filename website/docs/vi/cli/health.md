---
title: "health"
description: "Các lệnh giám sát sức khỏe cơ sở dữ liệu"
slug: "/vi/docs/cli/health"
locale: "vi"
canonicalId: "cli/health"
canonicalSha256: "4a3eddb8d65a9bf0"
---

# kysera health {#kysera-health}

Giám sát sức khỏe và các chỉ số của cơ sở dữ liệu.

## Các lệnh {#commands}

### check {#check}

Thực hiện kiểm tra sức khỏe.

```bash
kysera health check
```

**Tùy chọn:**

```
--json                    Output as JSON
--watch                   Continuous monitoring mode
--interval <ms>           Check interval in ms (default: 5000)
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

**Kết quả đầu ra:**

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

Chế độ giám sát liên tục. Xóa màn hình và cập nhật kết quả theo từng khoảng thời gian. Có sẵn dưới dạng lệnh độc lập hoặc thông qua `check --watch`:

```bash
kysera health watch
kysera health check --watch
```

**Tùy chọn:**

```
--interval <ms>           Check interval in ms (default: 5000)
--json                    Output as JSON
--log <file>              Log results to file
-v, --verbose             Show detailed metrics
-c, --config <path>       Path to configuration file
```

Nhấn `Ctrl+C` để dừng giám sát.

```bash
# Watch and append results to a log file
kysera health watch --log health.log
```

### metrics {#metrics}

Báo cáo chỉ số chi tiết.

```bash
kysera health metrics
```

**Tùy chọn:**

```
--json                    Output as JSON
--period <duration>       Time period (1h, 24h, 7d; default: 1h)
-c, --config <path>       Path to configuration file
```

**Kết quả đầu ra:**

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

## Trạng thái sức khỏe {#health-status}

| Trạng thái | Điều kiện                 |
| ---------- | ------------------------- |
| HEALTHY    | Độ trễ < 100ms            |
| DEGRADED   | 100ms < Độ trễ < 500ms    |
| UNHEALTHY  | Độ trễ > 500ms hoặc có lỗi |

## Đầu ra JSON {#json-output}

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

Mỗi mục trong `checks` mang các trường `name`, `status` và `message`. Đối tượng `metrics` được bổ sung `databaseVersion`, `poolMetrics` và `queryMetrics` khi dialect và cấu hình cung cấp chúng.

## Sử dụng trong CI/CD {#use-in-cicd}

```bash
# Exit with error if unhealthy
kysera health check || exit 1

# Check with timeout
timeout 30s kysera health check
```

## Tích hợp HTTP Endpoint {#http-endpoint-integration}

Sử dụng CLI cho các probe của Kubernetes:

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
