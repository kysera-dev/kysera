---
title: "query"
description: "Các tiện ích và công cụ truy vấn cơ sở dữ liệu"
slug: "/vi/docs/cli/query"
locale: "vi"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Các tiện ích truy vấn cơ sở dữ liệu cho truy vấn theo dấu thời gian, bản ghi đã xóa mềm và phân tích truy vấn.

## Các lệnh {#commands}

| Lệnh           | Mô tả                                      |
| -------------- | ------------------------------------------ |
| `by-timestamp` | Truy vấn bản ghi theo khoảng dấu thời gian |
| `soft-deleted` | Quản lý các bản ghi đã xóa mềm             |
| `analyze`      | Phân tích hiệu năng truy vấn               |
| `explain`      | Hiển thị kế hoạch thực thi truy vấn        |

## by-timestamp {#by-timestamp}

Truy vấn bản ghi theo dấu thời gian với khoảng ngày linh hoạt.

```bash
kysera query by-timestamp [options]
```

### Tùy chọn {#options}

| Tùy chọn              | Mô tả                                                         |
| --------------------- | ------------------------------------------------------------- |
| `-t, --table <name>`  | Tên bảng cần truy vấn (bắt buộc)                              |
| `-c, --column <name>` | Tên cột dấu thời gian (mặc định: created_at)                  |
| `--from <date>`       | Ngày bắt đầu (định dạng ISO)                                  |
| `--to <date>`         | Ngày kết thúc (định dạng ISO)                                 |
| `--last <duration>`   | N giờ/ngày/tuần/tháng gần nhất (ví dụ: 24h, 7d, 2w, 1m)       |
| `--order <dir>`       | Thứ tự sắp xếp: asc hoặc desc (mặc định: desc)                |
| `-l, --limit <n>`     | Giới hạn kết quả (mặc định: 100)                              |
| `--json`              | Xuất kết quả dạng JSON                                        |
| `--config <path>`     | Đường dẫn đến tệp cấu hình                                    |

### Định dạng khoảng thời gian {#duration-format}

Tùy chọn `--last` chấp nhận các định dạng sau:

- `Nh` - N giờ gần nhất (ví dụ: `24h`)
- `Nd` - N ngày gần nhất (ví dụ: `7d`)
- `Nw` - N tuần gần nhất (ví dụ: `2w`)
- `Nm` - N tháng gần nhất (ví dụ: `1m`)

### Ví dụ {#examples}

```bash
# Query users created in the last 24 hours
kysera query by-timestamp --table users --last 24h

# Query orders from last 7 days
kysera query by-timestamp --table orders --last 7d

# Query with specific date range
kysera query by-timestamp --table posts \
  --from "2025-01-01" \
  --to "2025-01-31"

# Query by updated_at column
kysera query by-timestamp --table products \
  --column updated_at \
  --last 1w

# Query oldest first
kysera query by-timestamp --table logs --last 24h --order asc

# Output as JSON
kysera query by-timestamp --table events --last 1h --json
```

### Đầu ra {#output}

Kết quả được hiển thị dưới dạng bảng có định dạng, thể hiện tất cả các cột từ bảng được truy vấn. Các giá trị NULL được hiển thị bằng màu xám, ngày tháng được định dạng dưới dạng chuỗi ISO.

## soft-deleted {#soft-deleted}

Quản lý các bản ghi đã xóa mềm trong các bảng sử dụng plugin @kysera/soft-delete.

```bash
kysera query soft-deleted [options]
```

### Tùy chọn {#options-1}

| Tùy chọn              | Mô tả                                           |
| --------------------- | ----------------------------------------------- |
| `-t, --table <name>`  | Tên bảng cần truy vấn (bắt buộc)                |
| `-c, --column <name>` | Tên cột xóa mềm (mặc định: deleted_at)          |
| `-r, --restore <id>`  | Khôi phục một bản ghi đã xóa mềm theo ID        |
| `--purge`             | Xóa vĩnh viễn tất cả các bản ghi đã xóa mềm     |
| `--force`             | Bỏ qua bước xác nhận khi xóa vĩnh viễn          |
| `-l, --limit <n>`     | Giới hạn kết quả (mặc định: 100)                |
| `--json`              | Xuất kết quả dạng JSON                          |
| `--config <path>`     | Đường dẫn đến tệp cấu hình                      |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: public)        |

### Ví dụ {#examples-1}

```bash
# List soft-deleted users
kysera query soft-deleted -t users

# List soft-deleted records with custom column
kysera query soft-deleted -t users -c deleted_at

# Restore a specific record
kysera query soft-deleted -t users --restore 123

# Purge all soft-deleted records (with confirmation)
kysera query soft-deleted -t users --purge

# Purge without confirmation
kysera query soft-deleted -t users --purge --force
```

## analyze {#analyze}

Phân tích hiệu năng truy vấn và xác định các cơ hội tối ưu hóa.

```bash
kysera query analyze [options]
```

Truy vấn được truyền qua `-q/--query` hoặc đọc từ tệp bằng `-f/--file` — không có tham số theo vị trí.

### Tùy chọn {#options-2}

| Tùy chọn                | Mô tả                                                         |
| ----------------------- | ------------------------------------------------------------- |
| `-q, --query <sql>`     | Truy vấn SQL cần phân tích                                    |
| `-f, --file <path>`     | Đọc truy vấn từ tệp                                           |
| `--format <type>`       | Định dạng đầu ra: simple, detailed, json (mặc định: simple)   |
| `-i, --show-indexes`    | Hiển thị thông tin sử dụng chỉ mục (index)                    |
| `-s, --show-statistics` | Hiển thị thống kê bảng                                        |
| `--suggestions`         | Hiển thị các đề xuất tối ưu hóa (mặc định: true)              |
| `-b, --benchmark <n>`   | Đo hiệu năng truy vấn N lần (mặc định: 1)                     |
| `--json`                | Xuất kết quả dạng JSON (tương đương `--format json`)          |
| `-c, --config <path>`   | Đường dẫn đến tệp cấu hình                                    |

### Ví dụ {#examples-2}

```bash
# Analyze a SELECT query
kysera query analyze -q "SELECT * FROM users WHERE status = 'active'"

# Analyze a query stored in a file
kysera query analyze -f ./queries/dashboard.sql

# Detailed report with index usage and statistics
kysera query analyze -q "SELECT * FROM orders" --format detailed -i -s

# Benchmark the query 10 times
kysera query analyze -q "SELECT * FROM users" -b 10

# Machine-readable output
kysera query analyze -q "SELECT * FROM users" --format json
```

### Đầu ra {#output-1}

Báo cáo phân tích bao gồm:

- Phát hiện loại truy vấn
- Các tham chiếu bảng
- Khuyến nghị sử dụng chỉ mục (index)
- Các vấn đề hiệu năng tiềm ẩn
- Các đề xuất tối ưu hóa

## explain {#explain}

Hiển thị kế hoạch thực thi truy vấn từ cơ sở dữ liệu.

```bash
kysera query explain [options]
```

Tương tự `analyze`, truy vấn được cung cấp qua `-q/--query` hoặc `-f/--file` — không có tham số theo vị trí.

### Tùy chọn {#options-3}

| Tùy chọn              | Mô tả                                                            |
| --------------------- | ---------------------------------------------------------------- |
| `-q, --query <sql>`   | Truy vấn SQL cần giải thích (explain)                            |
| `-f, --file <path>`   | Đọc truy vấn từ tệp                                              |
| `-a, --analyze`       | Thực thi truy vấn và hiển thị thời gian thực tế (EXPLAIN ANALYZE) |
| `-v, --verbose`       | Hiển thị đầu ra chi tiết                                         |
| `--format <type>`     | Định dạng đầu ra: text, json, tree, yaml (mặc định: text)        |
| `--buffers`           | Hiển thị mức sử dụng bộ đệm (PostgreSQL)                         |
| `--costs`             | Hiển thị ước tính chi phí (mặc định: true)                       |
| `--timing`            | Hiển thị thông tin thời gian (mặc định: true)                    |
| `--summary`           | Hiển thị tóm tắt ở cuối (mặc định: true)                         |
| `--json`              | Xuất kết quả dạng JSON (tương đương `--format json`)             |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình                                       |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: public)                         |

### Ví dụ {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Kế hoạch riêng theo từng cơ sở dữ liệu {#database-specific-plans}

**PostgreSQL:**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL:**

```
EXPLAIN <query>
```

**SQLite:**

```
EXPLAIN QUERY PLAN <query>
```

## Các trường hợp sử dụng {#use-cases}

### Kiểm tra hoạt động gần đây {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Quản lý xóa mềm {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Khắc phục sự cố hiệu năng {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Cấu hình {#configuration}

Các lệnh truy vấn sử dụng cấu hình cơ sở dữ liệu từ `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Xem thêm {#see-also}

- [Các lệnh Debug](/vi/docs/cli/debug) - Gỡ lỗi và phân tích hiệu năng truy vấn
- [@kysera/soft-delete](/vi/docs/plugins/soft-delete) - Plugin xóa mềm
- [Hướng dẫn phân trang](/vi/docs/guides/pagination) - Phân trang bằng con trỏ (cursor) và offset
