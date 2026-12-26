---
title: "audit"
description: "Ghi nhật ký kiểm toán và theo dõi lịch sử"
slug: "/vi/docs/cli/audit"
locale: "vi"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Các lệnh ghi nhật ký kiểm toán (audit log) và theo dõi lịch sử để xem, quản lý và phân tích nhật ký kiểm toán.

## Các lệnh {#commands}

| Lệnh      | Mô tả                                              |
| --------- | -------------------------------------------------- |
| `init`    | Tạo migration để khởi tạo bảng audit               |
| `logs`    | Truy vấn nhật ký kiểm toán với các bộ lọc          |
| `history` | Hiển thị dòng thời gian lịch sử của thực thể       |
| `restore` | Khôi phục thực thể từ nhật ký kiểm toán            |
| `stats`   | Thống kê nhật ký kiểm toán                         |
| `cleanup` | Dọn dẹp nhật ký kiểm toán cũ                       |
| `compare` | So sánh các phiên bản của thực thể                 |
| `diff`    | Hiển thị sự khác biệt giữa các phiên bản           |

## init {#init}

Tạo một migration để khởi tạo bảng nhật ký kiểm toán — giải pháp thay thế được quản lý bằng schema thay vì để [@kysera/audit](/vi/docs/plugins/audit) tự động tạo bảng trong lần sử dụng đầu tiên.

```bash
kysera audit init
```

### Tùy chọn {#options}

| Tùy chọn              | Mô tả                                                                      |
| --------------------- | -------------------------------------------------------------------------- |
| `--table <name>`      | Tên bảng audit (mặc định: từ cấu hình hoặc `audit_logs`)                   |
| `--dialect-ddl`       | Xuất DDL được tinh chỉnh theo dialect thay vì schema di động của plugin    |
| `-d, --dir <path>`    | Thư mục chứa migration (mặc định: từ cấu hình)                             |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình                                                 |

### DDL di động và DDL tinh chỉnh theo dialect {#portable-vs-dialect-tuned-ddl}

Mặc định, migration khớp với schema **di động** (portable) mà plugin tự động tạo: toàn bộ các cột đều là `TEXT`, payload JSON được lưu dưới dạng văn bản tuần tự hóa, `changed_at` là chuỗi ISO-8601. Cách này hoạt động giống hệt nhau trên PostgreSQL, MySQL và SQLite.

`--dialect-ddl` đánh đổi tính di động để lấy khả năng truy vấn tốt hơn trên dialect đã cấu hình:

| Dialect    | Kiểu dữ liệu tinh chỉnh                                    | Bổ sung                                                       |
| ---------- | ---------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | Payload `JSONB`, `TIMESTAMPTZ`, khóa chính `IDENTITY`      | Chỉ mục trên `(table_name, entity_id)` và `changed_at`        |
| MySQL      | Payload `JSON`, `DATETIME(3)`, `AUTO_INCREMENT`            | Các chỉ mục tương tự                                          |
| SQLite     | Kiểu dữ liệu di động (dù sao TEXT cũng là kiểu gốc)        | Các chỉ mục tương tự                                          |

Plugin vẫn ghi cùng các giá trị đó ở cả hai cách (chuỗi JSON và timestamp ISO được cơ sở dữ liệu tự ép kiểu) — nhưng migration tinh chỉnh theo dialect sẽ gắn chặt với dialect đó. `--dialect-ddl` yêu cầu `database.dialect` trong cấu hình của bạn.

### Ví dụ {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

Lệnh này tuân theo cờ toàn cục `--dry-run` (báo cáo mà không ghi tệp) và `--json` (xuất `{ file, table, mode, dialect }`, trong đó `mode` là `"portable"` hoặc `"dialect"`). Lệnh sẽ từ chối ghi đè lên tệp migration cùng tên đã tồn tại.

## logs {#logs}

Truy vấn nhật ký kiểm toán với các tùy chọn lọc linh hoạt.

```bash
kysera audit logs [options]
```

### Tùy chọn {#options-1}

| Tùy chọn                 | Mô tả                                               |
| ------------------------ | --------------------------------------------------- |
| `-t, --table <name>`     | Lọc theo tên bảng                                   |
| `-u, --user <id>`        | Lọc theo ID người dùng                              |
| `-a, --action <type>`    | Lọc theo hành động: INSERT, UPDATE, DELETE          |
| `-l, --limit <n>`        | Giới hạn số lượng kết quả (mặc định: 50)            |
| `--since <datetime>`     | Hiển thị nhật ký kể từ thời điểm (ISO 8601)         |
| `--until <datetime>`     | Hiển thị nhật ký cho đến thời điểm (ISO 8601)       |
| `-e, --entity-id <id>`   | Lọc theo ID thực thể                                |
| `--json`                 | Xuất ra định dạng JSON                              |
| `-v, --verbose`          | Hiển thị thông tin chi tiết bao gồm các thay đổi    |
| `-c, --config <path>`    | Đường dẫn đến tệp cấu hình                          |
| `-s, --schema <name>`    | Tên schema PostgreSQL (mặc định: public)            |

### Ví dụ {#examples}

```bash
# View recent audit logs
kysera audit logs

# Filter by table
kysera audit logs --table users

# Filter by action type
kysera audit logs --action UPDATE

# Filter by user
kysera audit logs --user "admin-123"

# Filter by time range
kysera audit logs --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by entity
kysera audit logs --table orders --entity-id "order-456"

# Verbose output with change details
kysera audit logs --table users --verbose

# Output as JSON
kysera audit logs --json
```

### Kết quả đầu ra {#output}

**Chế độ xem bảng (mặc định):**

| ID  | Thời gian          | Bảng   | Hành động | Thực thể | Người dùng | Thay đổi |
| --- | ------------------ | ------ | --------- | -------- | ---------- | -------- |
| 123 | `2025-01-15 10:00` | users  | ~         | user-1   | admin      | 3        |
| 122 | `2025-01-15 09:45` | orders | +         | order-5  | system     | -        |

Ký hiệu hành động:

- `+` INSERT (xanh lá)
- `~` UPDATE (vàng)
- `-` DELETE (đỏ)

**Chế độ xem chi tiết (với `--verbose`):**

```
Audit Log #123
--------------------------------------------------
  Timestamp: 2025-01-15 10:00:00
  Table: users
  Action: UPDATE
  Entity ID: user-1
  User: admin

  Changes:
      email: "old@example.com" -> "new@example.com"
      name: "Old Name" -> "New Name"
      updated_at: 2025-01-14... -> 2025-01-15...
```

## history {#history}

Hiển thị dòng thời gian lịch sử đầy đủ cho một thực thể cụ thể.

```bash
kysera audit history <table> <id> [options]
```

### Tham số {#arguments}

| Tham số | Mô tả       |
| ------- | ----------- |
| `table` | Tên bảng    |
| `id`    | ID thực thể |

### Tùy chọn {#options-2}

| Tùy chọn              | Mô tả                                                  |
| --------------------- | ------------------------------------------------------ |
| `-l, --limit <n>`     | Giới hạn số lượng kết quả (mặc định: 20)               |
| `--show-values`       | Hiển thị các giá trị đã thay đổi                       |
| `--json`              | Xuất ra định dạng JSON                                 |
| `--reverse`           | Hiển thị cũ nhất trước (mặc định: mới nhất trước)      |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình                             |
| `-s, --schema <name>` | Tên schema PostgreSQL (mặc định: public)               |

### Ví dụ {#examples-1}

```bash
# View entity history
kysera audit history users user-123

# Show with change details
kysera audit history users user-123 --show-values

# Show more history
kysera audit history orders order-456 --limit 50

# Chronological order
kysera audit history users user-123 --reverse
```

### Kết quả đầu ra {#output-1}

```
Entity History: users #user-123

Current State
  {"id": "user-123", "email": "current@example.com", ...}

|- 2025-01-15 10:00:00 | UPDATE | admin
|   Audit #123
|   Changed fields:
|     email: "old@example.com" -> "current@example.com"
|
|- 2025-01-10 14:30:00 | UPDATE | system
|   Audit #120
|   Changed fields:
|     last_login: NULL -> 2025-01-10...
|
+- 2025-01-01 09:00:00 | INSERT | admin
    Audit #100
    Created with:
      id: "user-123"
      email: "original@example.com"
      ...

--------------------------------------------------
Summary:
  Total Changes: 3
  Time Span: 14 days, 1 hours
  Actions: INSERT (1), UPDATE (2)
  Top Users: admin (2), system (1)
```

## restore {#restore}

Khôi phục một thực thể về trạng thái trước đó từ nhật ký kiểm toán.

```bash
kysera audit restore <audit-id> [options]
```

### Tham số {#arguments-1}

| Tham số    | Mô tả                                   |
| ---------- | --------------------------------------- |
| `audit-id` | ID nhật ký kiểm toán dùng để khôi phục  |

### Tùy chọn {#options-3}

| Tùy chọn              | Mô tả                                         |
| --------------------- | --------------------------------------------- |
| `--dry-run`           | Xem trước quá trình khôi phục mà không thực thi |
| `--force`             | Bỏ qua lời nhắc xác nhận                      |
| `--json`              | Xuất ra định dạng JSON                        |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình                    |

### Ví dụ {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Kết quả đầu ra {#output-2}

```
Restoring from Audit Log #123

Table: users
Entity ID: user-123
Restore Point: 2025-01-15 10:00:00

Changes to apply:
  email: "current@example.com" -> "old@example.com"
  name: "Current Name" -> "Old Name"

? Proceed with restore? (y/N)
```

## stats {#stats}

Hiển thị số liệu thống kê và thông tin phân tích về nhật ký kiểm toán.

```bash
kysera audit stats [options]
```

### Tùy chọn {#options-4}

| Tùy chọn                  | Mô tả                                                 |
| ------------------------- | ----------------------------------------------------- |
| `-t, --table <name>`      | Lọc thống kê theo tên bảng                            |
| `-u, --user <id>`         | Lọc thống kê theo ID người dùng                       |
| `-p, --period <duration>` | Khoảng thời gian: 1h, 1d, 1w, 1m (mặc định: 1d)       |
| `-f, --format <type>`     | Định dạng đầu ra: table, json, chart (mặc định: table) |
| `-c, --config <path>`     | Đường dẫn đến tệp cấu hình                            |

### Ví dụ {#examples-3}

```bash
# Overall statistics for last day
kysera audit stats

# Statistics for last week
kysera audit stats --period 1w

# Statistics for specific table
kysera audit stats --table users

# Statistics for specific user
kysera audit stats --user "admin-123"

# Output as JSON
kysera audit stats --format json

# Statistics for last month as chart
kysera audit stats --period 1m --format chart
```

### Kết quả đầu ra {#output-3}

```
Audit Log Statistics
──────────────────────────────────────────────────

Time Range: 2025-01-01 to 2025-01-15

Total Entries: 15,432

By Action:
  INSERT: 5,234 (33.9%)
  UPDATE: 8,456 (54.8%)
  DELETE: 1,742 (11.3%)

By Table:
  orders:    8,234 (53.4%)
  users:     4,567 (29.6%)
  products:  2,631 (17.0%)

By User:
  system:    9,000 (58.3%)
  admin:     4,432 (28.7%)
  api-user:  2,000 (13.0%)

Peak Activity:
  Day: Monday (3,456 entries)
  Hour: 14:00-15:00 (1,234 entries)

Storage:
  Total Size: 45.2 MB
  Avg Entry Size: 2.9 KB
```

## cleanup {#cleanup}

Dọn dẹp nhật ký kiểm toán cũ để quản lý dung lượng lưu trữ.

```bash
kysera audit cleanup [options]
```

### Tùy chọn {#options-5}

| Tùy chọn                  | Mô tả                                              |
| ------------------------- | -------------------------------------------------- |
| `--older-than <duration>` | Xóa nhật ký cũ hơn khoảng thời gian (30d, 3m, 1y)  |
| `-t, --table <name>`      | Chỉ dọn dẹp một bảng cụ thể                        |
| `--dry-run`               | Xem trước quá trình dọn dẹp mà không xóa           |
| `--force`                 | Bỏ qua lời nhắc xác nhận                           |
| `--batch-size <n>`        | Xóa theo từng lô (mặc định: 1000)                  |
| `-c, --config <path>`     | Đường dẫn đến tệp cấu hình                         |

### Ví dụ {#examples-4}

```bash
# Preview cleanup of logs older than 90 days
kysera audit cleanup --older-than 90d --dry-run

# Clean logs older than 3 months
kysera audit cleanup --older-than 3m

# Clean specific table
kysera audit cleanup --table users --older-than 30d

# Force cleanup without confirmation
kysera audit cleanup --older-than 90d --force

# Cleanup in smaller batches
kysera audit cleanup --older-than 1y --batch-size 500
```

### Kết quả đầu ra {#output-4}

```
Audit Log Cleanup Preview
──────────────────────────────────────────────────

Criteria: Logs older than 90 days (before 2024-10-15)

Entries to delete:
  users:    2,345 entries
  orders:   5,678 entries
  products: 1,234 entries

  Total: 9,257 entries
  Storage freed: ~26.8 MB

? Proceed with cleanup? (y/N)
```

## compare {#compare}

So sánh hai phiên bản của một thực thể.

```bash
kysera audit compare <id1> <id2> [options]
```

### Tham số {#arguments-2}

| Tham số | Mô tả                         |
| ------- | ----------------------------- |
| `id1`   | ID nhật ký kiểm toán thứ nhất |
| `id2`   | ID nhật ký kiểm toán thứ hai  |

### Tùy chọn {#options-6}

| Tùy chọn              | Mô tả                              |
| --------------------- | ---------------------------------- |
| `--json`              | Xuất ra định dạng JSON             |
| `--show-values`       | Hiển thị đầy đủ giá trị các trường |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình         |

### Ví dụ {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Hiển thị sự khác biệt giữa các phiên bản của thực thể.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Tham số {#arguments-3}

| Tham số | Mô tả                                                                   |
| ------- | ----------------------------------------------------------------------- |
| `table` | Tên bảng                                                                |
| `id`    | ID thực thể                                                             |
| `from`  | ID nhật ký kiểm toán hoặc timestamp bắt đầu (tùy chọn)                  |
| `to`    | ID nhật ký kiểm toán hoặc timestamp kết thúc (tùy chọn, mặc định: hiện tại) |

### Tùy chọn {#options-7}

| Tùy chọn              | Mô tả                                  |
| --------------------- | -------------------------------------- |
| `--json`              | Xuất ra định dạng JSON                 |
| `-u, --unified`       | Hiển thị theo định dạng unified diff   |
| `--no-color`          | Tắt màu sắc đầu ra                     |
| `-c, --config <path>` | Đường dẫn đến tệp cấu hình             |

### Ví dụ {#examples-6}

```bash
# Diff from specific audit to current
kysera audit diff users user-123 100

# Diff between two versions
kysera audit diff users user-123 100 123

# Unified diff format
kysera audit diff users user-123 100 --unified

# Output as JSON
kysera audit diff users user-123 100 123 --json
```

## Yêu cầu {#requirements}

Các lệnh truy vấn (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) hoạt động trên bảng mà `@kysera/audit` ghi dữ liệu — gồm các cột `operation`, `changed_by` và `changed_at`, với payload JSON được lưu dưới dạng văn bản — trên **PostgreSQL, MySQL và SQLite** (sự tồn tại của bảng được kiểm tra thông qua nội suy cơ sở dữ liệu, không dùng `information_schema`). Tên bảng tuân theo `plugins.audit.auditTable` trong cấu hình của bạn (mặc định là `audit_logs`). Nếu bảng chưa tồn tại, bạn sẽ thấy một gợi ý thiết lập ngắn gọn thay vì thông báo lỗi.

Để thiết lập bảng, hãy tạo và chạy migration:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Các bảng audit từ phiên bản Kysera trước 0.9"}
Các bảng audit rất cũ từng sử dụng các cột `action`, `user_id` và `created_at`. Hiện tại các lệnh truy vấn làm việc với schema plugin mới (`operation` / `changed_by` / `changed_at`); nếu chạy trên bảng cũ trước phiên bản 0.9, chúng sẽ gặp lỗi không tìm thấy cột (unknown-column). Hãy di chuyển các bảng đó bằng cách đổi tên cột (ví dụ: `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, và tương tự `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Xem thêm {#see-also}

- [@kysera/audit](/vi/docs/plugins/audit) - Cấu hình plugin audit
- [Các lệnh lịch sử](/vi/docs/cli/query) - Truy vấn theo timestamp
- [Các lệnh gỡ lỗi](/vi/docs/cli/debug) - Phân tích lỗi
