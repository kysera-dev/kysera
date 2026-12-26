---
title: "debug"
description: "Các công cụ gỡ lỗi và phân tích hiệu năng"
slug: "/vi/docs/cli/debug"
locale: "vi"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Các công cụ gỡ lỗi và phân tích hiệu năng cho truy vấn SQL và thao tác cơ sở dữ liệu.

:::warning{title="Truyền truy vấn bằng --query, không dùng -q"}
Cờ ngắn `-q` được cờ quiet toàn cục sử dụng, nên `kysera debug profile -q "SELECT 1"` sẽ thất bại với lỗi "too many arguments". Luôn sử dụng dạng đầy đủ `--query` (như các ví dụ bên dưới).
:::

## Các lệnh {#commands}

| Lệnh              | Mô tả                                                  |
| ----------------- | ------------------------------------------------------ |
| `sql`             | Giám sát và gỡ lỗi truy vấn SQL theo thời gian thực    |
| `profile`         | Đo lường truy vấn (profiling) và phân tích hiệu năng   |
| `errors`          | Phân tích và chẩn đoán lỗi                             |
| `circuit-breaker` | Trạng thái và quản lý circuit breaker                  |
| `analyzer`        | Trình phân tích mẫu truy vấn                           |

## sql {#sql}

Giám sát và gỡ lỗi truy vấn SQL theo thời gian thực.

```bash
kysera debug sql [options]
```

### Tùy chọn {#options}

| Tùy chọn                    | Mô tả                                                    |
| --------------------------- | -------------------------------------------------------- |
| `-w, --watch`               | Chế độ theo dõi - giám sát truy vấn theo thời gian thực  |
| `-f, --filter <pattern>`    | Lọc truy vấn theo mẫu (regex)                            |
| `-h, --highlight <keyword>` | Tô sáng các từ khóa cụ thể                               |
| `--show-params`             | Hiển thị tham số truy vấn                                |
| `--show-duration`           | Hiển thị thời gian thực thi truy vấn                      |
| `-l, --limit <n>`           | Giới hạn số lượng truy vấn hiển thị (mặc định: 50)       |
| `-c, --config <path>`       | Đường dẫn tới tệp cấu hình                               |

### Ví dụ {#examples}

```bash
# Watch queries in real-time
kysera debug sql --watch

# Watch with duration display
kysera debug sql --watch --show-duration

# Filter queries by pattern
kysera debug sql --watch --filter "SELECT.*users"

# Highlight specific keywords
kysera debug sql --watch --highlight "JOIN"

# Show query parameters
kysera debug sql --watch --show-params

# Analyze recent queries from logs
kysera debug sql --limit 100
```

### Đầu ra {#output}

Trong chế độ theo dõi, mỗi truy vấn được hiển thị kèm theo:

- Dấu thời gian (Timestamp)
- ID truy vấn và trạng thái (✓ thành công / ✗ lỗi)
- Thời lượng (nếu có `--show-duration`)
- Số dòng trả về
- SQL được tô sáng cú pháp
- Tham số (nếu có `--show-params`)

Lệnh này cũng cung cấp thống kê tổng hợp:

- Các mẫu truy vấn phổ biến nhất theo tần suất
- Truy vấn chậm (>1s)
- Truy vấn thất bại kèm lỗi
- Tỉ lệ thành công, thời lượng trung bình, thời lượng P95

## profile {#profile}

Đo lường truy vấn và phân tích hiệu năng kèm các chỉ số thống kê.

```bash
kysera debug profile [options]
```

### Tùy chọn {#options-1}

| Tùy chọn                 | Mô tả                                                |
| ------------------------ | ---------------------------------------------------- |
| `-q, --query <sql>`      | Truy vấn SQL cần đo lường                            |
| `-t, --table <name>`     | Đo lường các truy vấn trên bảng cụ thể               |
| `-o, --operation <type>` | Loại thao tác: select, insert, update, delete        |
| `-i, --iterations <n>`   | Số lần lặp (mặc định: 100)                           |
| `-w, --warmup <n>`       | Số lần chạy khởi động (mặc định: 10)                 |
| `--show-plan`            | Hiển thị kế hoạch thực thi truy vấn                  |
| `--compare <query>`      | So sánh với một truy vấn khác                        |
| `--json`                 | Xuất kết quả dưới dạng JSON                          |
| `-c, --config <path>`    | Đường dẫn tới tệp cấu hình                           |

### Ví dụ {#examples-1}

```bash
# Profile a specific query
kysera debug profile --query "SELECT * FROM users WHERE status = 'active'"

# Profile table operations
kysera debug profile --table users --operation select

# Profile with execution plan
kysera debug profile --query "SELECT * FROM orders" --show-plan

# Compare two queries
kysera debug profile \
  --query "SELECT * FROM users WHERE id = 1" \
  --compare "SELECT * FROM users WHERE email = 'test@example.com'"

# Custom iterations
kysera debug profile --query "SELECT 1" --iterations 1000 --warmup 50
```

### Đầu ra {#output-1}

Kết quả đo lường bao gồm:

**Chỉ số hiệu năng:**

- Thời lượng trung bình
- Thời lượng tối thiểu/tối đa
- Phân vị P50 (Trung vị), P95, P99
- Độ lệch chuẩn

**Phân bố thời gian phản hồi:**

- Biểu đồ histogram hiển thị phân bố thời gian

**Kế hoạch thực thi** (với `--show-plan`):

- PostgreSQL: đầu ra `EXPLAIN ANALYZE`
- MySQL: đầu ra `EXPLAIN`
- SQLite: đầu ra `EXPLAIN QUERY PLAN`

**Phân tích:**

- Đánh giá hiệu năng (Xuất sắc/Tốt/Trung bình/Kém)
- Đánh giá độ ổn định dựa trên độ lệch chuẩn

## errors {#errors}

Phân tích và chẩn đoán lỗi.

```bash
kysera debug errors [options]
```

### Tùy chọn {#options-2}

| Tùy chọn                 | Mô tả                                                           |
| ------------------------ | --------------------------------------------------------------- |
| `-s, --since <datetime>` | Hiển thị lỗi kể từ thời điểm (ISO 8601)                         |
| `--until <datetime>`     | Hiển thị lỗi đến thời điểm (ISO 8601)                           |
| `-l, --limit <n>`        | Giới hạn số lượng kết quả (mặc định: 100)                       |
| `-p, --pattern <regex>`  | Lọc lỗi theo mẫu                                                |
| `-g, --group-by <field>` | Nhóm theo: error, table, operation, user (mặc định: error)      |
| `--show-queries`         | Hiển thị các truy vấn bị lỗi                                    |
| `--json`                 | Xuất kết quả dưới dạng JSON                                     |
| `-c, --config <path>`    | Đường dẫn tới tệp cấu hình                                      |

### Ví dụ {#examples-2}

```bash
# Show recent errors
kysera debug errors

# Show errors in a time window
kysera debug errors --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by pattern and show the failing queries
kysera debug errors --pattern "unique" --show-queries

# Group errors by table
kysera debug errors --group-by table
```

## circuit-breaker {#circuit-breaker}

Trạng thái và quản lý circuit breaker.

```bash
kysera debug circuit-breaker [options]
```

### Tùy chọn {#options-3}

| Tùy chọn               | Mô tả                                                    |
| ---------------------- | -------------------------------------------------------- |
| `-a, --action <type>`  | Hành động: status, reset, open, close (mặc định: status) |
| `-s, --service <name>` | Tên dịch vụ: database, cache, api                        |
| `-w, --watch`          | Chế độ theo dõi - giám sát theo thời gian thực           |
| `--force`              | Xác nhận đặt lại mà không cần nhắc hỏi                   |
| `--json`               | Xuất kết quả dưới dạng JSON                              |
| `-c, --config <path>`  | Đường dẫn tới tệp cấu hình                               |

### Ví dụ {#examples-3}

```bash
# Check circuit breaker status
kysera debug circuit-breaker --action status

# Check specific service
kysera debug circuit-breaker --service database

# Reset circuit breaker
kysera debug circuit-breaker --action reset

# Manually open circuit breaker
kysera debug circuit-breaker --action open --service database

# Close circuit breaker
kysera debug circuit-breaker --action close --service database

# Watch mode - real-time monitoring
kysera debug circuit-breaker --watch

# Configure threshold and timeout
kysera debug circuit-breaker --threshold 10 --timeout 60000
```

### Trạng thái Circuit Breaker {#circuit-breaker-states}

| Trạng thái  | Mô tả                                               |
| ----------- | --------------------------------------------------- |
| `CLOSED`    | Hoạt động bình thường, các yêu cầu được đi qua      |
| `OPEN`      | Mạch đang mở, các yêu cầu thất bại nhanh (fail fast) |
| `HALF_OPEN` | Đang kiểm tra xem dịch vụ đã khôi phục chưa         |

Thao tác đặt lại (reset) yêu cầu cờ `--force` tường minh trong chế độ không tương tác hoặc JSON. Các thao tác đọc và ghi sử dụng cùng một cơ sở dữ liệu trong `--config`; chỉ các dịch vụ được chọn mới bị thay đổi. Kết quả thành công được báo cáo sau khi quá trình lưu trữ hoàn tất. Trạng thái bị thiếu sẽ được báo cáo như một quan sát trống, và lỗi kết nối hoặc ghi sẽ làm lệnh thất bại thay vì tự tạo các giá trị mặc định khỏe mạnh.

`--watch` là chế độ xem trạng thái tương tác. Chế độ này đọc lại cơ sở dữ liệu đã chọn sau mỗi lần làm mới hoàn tất một giây, nhờ đó các truy vấn không bao giờ chồng chéo và một lần đọc chậm hoặc thất bại không thể bị hiển thị thành ảnh chụp trạng thái khỏe mạnh mới. Ctrl+C hoặc SIGTERM sẽ dừng chế độ xem sau khi mọi thao tác đọc đang chạy được dọn dẹp. Tự động hóa bằng JSON sử dụng các ảnh chụp `--json` riêng lẻ; việc kết hợp JSON hoặc một thao tác thay đổi trạng thái với `--watch` sẽ bị từ chối trước khi kết nối. Ngưỡng lỗi và khoảng thời gian thử lại được quan sát từ trạng thái runtime đã lưu; lệnh này không cấu hình các giá trị đó.

## analyzer {#analyzer}

Trình phân tích truy vấn giúp xác định cơ hội tối ưu hóa, mức độ sử dụng chỉ mục (index) và thông tin chi tiết về hiệu năng.

```bash
kysera debug analyzer [options]
```

### Tùy chọn {#options-4}

| Tùy chọn              | Mô tả                                                 |
| --------------------- | ----------------------------------------------------- |
| `-q, --query <sql>`   | Truy vấn SQL cần phân tích                            |
| `-t, --table <name>`  | Phân tích các truy vấn cho bảng cụ thể                |
| `-e, --explain`       | Hiển thị kế hoạch thực thi                            |
| `-s, --suggestions`   | Hiển thị gợi ý tối ưu hóa (mặc định: true)            |
| `-i, --indexes`       | Phân tích việc sử dụng chỉ mục                        |
| `--statistics`        | Hiển thị thống kê bảng                                |
| `--json`              | Xuất kết quả dưới dạng JSON                           |
| `-c, --config <path>` | Đường dẫn tới tệp cấu hình                            |

### Ví dụ {#examples-4}

```bash
# Analyze a specific query
kysera debug analyzer --query "SELECT * FROM users WHERE email = 'test@example.com'"

# Analyze with execution plan
kysera debug analyzer --query "SELECT * FROM orders" --explain

# Analyze table indexes
kysera debug analyzer --table users --indexes

# Show table statistics
kysera debug analyzer --table orders --statistics

# Get optimization suggestions
kysera debug analyzer --query "SELECT * FROM users" --suggestions

# Full analysis with all features
kysera debug analyzer --table users --indexes --statistics --suggestions

# Output as JSON
kysera debug analyzer --table users --json
```

### Đầu ra {#output-2}

**Phân tích truy vấn:**

- Chi phí và số dòng ước tính
- Đề xuất chỉ mục
- Phát hiện chỉ mục bị thiếu
- Điểm độ phức tạp của truy vấn

**Phân tích chỉ mục (với `--indexes`):**

- Thống kê sử dụng chỉ mục
- Chỉ mục không được sử dụng
- Chỉ mục bị trùng lặp
- Chỉ mục được đề xuất

**Thống kê bảng (với `--statistics`):**

- Số dòng
- Kích thước bảng
- Kích thước chỉ mục
- Kích thước trung bình mỗi dòng

## Cấu hình {#configuration}

Các lệnh gỡ lỗi sử dụng cấu hình cơ sở dữ liệu từ `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Yêu cầu {#requirements}

Một số tính năng gỡ lỗi yêu cầu thiết lập bổ sung:

### Bảng ghi log truy vấn {#query-logging-table}

Đối với `debug sql` khi không dùng chế độ theo dõi:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Plugin Kysera Debug {#kysera-debug-plugin}

Để tự động ghi log truy vấn, hãy bọc cơ sở dữ liệu của bạn bằng `withDebug` từ `@kysera/debug`:

```typescript
import { withDebug } from '@kysera/debug'

const db = withDebug(baseDb, {
  logQuery: true, // Log every query (default: true)
  logParams: false, // Include bound parameters
  slowQueryThreshold: 1000, // ms; slower queries are flagged
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms): ${sql}`)
  },
  maxMetrics: 1000 // Metrics buffer size
})
```

Bạn cũng có thể truyền vào một `logger` tùy chỉnh để định tuyến đầu ra qua hệ thống ghi log của riêng mình.

## Xem thêm {#see-also}

- [Các lệnh Health](/vi/docs/cli/health) - Giám sát sức khỏe cơ sở dữ liệu
- [@kysera/debug](/vi/docs/api/debug) - API của plugin Debug
- [@kysera/infra](/vi/docs/api/infra) - Circuit breaker và khả năng phục hồi (resilience)
