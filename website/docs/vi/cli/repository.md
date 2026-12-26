---
title: "repository"
description: "Kiểm tra cấu trúc và quản lý repository"
slug: "/vi/docs/cli/repository"
locale: "vi"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Các công cụ kiểm tra cấu trúc và quản lý repository để phân tích và xác thực các lớp repository của bạn.

## Các lệnh {#commands}

| Lệnh       | Mô tả                                               |
| ---------- | --------------------------------------------------- |
| `list`     | Liệt kê tất cả các lớp repository trong dự án       |
| `inspect`  | Kiểm tra chi tiết một repository                    |
| `validate` | Xác thực các schema so với cơ sở dữ liệu            |
| `methods`  | Hiển thị các phương thức repository khả dụng        |

## list {#list}

Liệt kê tất cả các lớp repository được tìm thấy trong dự án.

```bash
kysera repository list [options]
```

### Tùy chọn {#options}

| Tùy chọn                 | Mô tả                                                  |
| ------------------------ | ------------------------------------------------------ |
| `-d, --directory <path>` | Thư mục cần quét (mặc định: src)                       |
| `-p, --pattern <glob>`   | Mẫu tệp cần khớp (mặc định: \**/*Repository.ts)        |
| `--show-methods`         | Hiển thị các phương thức của repository                |
| `--show-schemas`         | Hiển thị các schema thực thể                           |
| `--json`                 | Xuất kết quả dạng JSON                                 |
| `--config <path>`        | Đường dẫn đến tệp cấu hình                             |

### Ví dụ {#examples}

```bash
# List all repositories
kysera repository list

# List with method details
kysera repository list --show-methods

# List with schema information
kysera repository list --show-schemas

# Scan a different directory
kysera repository list --directory lib

# Custom file pattern
kysera repository list --pattern "**/*Repo.ts"

# Output as JSON for scripting
kysera repository list --json
```

### Đầu ra {#output}

**Dạng bảng (mặc định):**

| Repository     | Bảng  | Đường dẫn                   | Phương thức | Tính năng |
| -------------- | ----- | --------------------------- | ----------- | --------- |
| UserRepository | users | src/repos/UserRepository.ts | 12          | V P S     |

Các ký hiệu tính năng:

- `V` - Có xác thực (Zod/Valibot)
- `P` - Có phân trang
- `S` - Có xóa mềm (soft delete)

**Dạng chi tiết (với `--show-methods` hoặc `--show-schemas`):**

```
UserRepository
  Path: src/repos/UserRepository.ts
  Table: users
  Entity: UserEntity
  Stats:
    Lines: 150
    Methods: 12
    [OK] Has validation
    [OK] Has pagination
    [OK] Has soft delete

  Methods:
    * findById()
    * findByEmail()
    * create()
    * update()
    ...
```

### Tóm tắt {#summary}

Lệnh cung cấp bản tóm tắt hiển thị:

- Tổng số repository được tìm thấy
- Tỷ lệ phần trăm có xác thực
- Tỷ lệ phần trăm có phân trang
- Tỷ lệ phần trăm có xóa mềm

## inspect {#inspect}

Kiểm tra chi tiết một repository cụ thể.

```bash
kysera repository inspect [options]
```

Repository được chọn bằng `-f/--file` hoặc `-c/--className` — không có tham số theo vị trí.

### Tùy chọn {#options-1}

| Tùy chọn                 | Mô tả                                    |
| ------------------------ | ---------------------------------------- |
| `-f, --file <path>`      | Tệp repository cần kiểm tra              |
| `-c, --className <name>` | Tên lớp repository                       |
| `--show-ast`             | Hiển thị cây cú pháp trừu tượng (AST)    |
| `--show-dependencies`    | Hiển thị đồ thị phụ thuộc                |
| `--show-complexity`      | Hiển thị các chỉ số độ phức tạp          |
| `--show-database`        | Hiển thị thông tin bảng cơ sở dữ liệu    |
| `--json`                 | Xuất kết quả dạng JSON                   |
| `--config <path>`        | Đường dẫn đến tệp cấu hình               |

### Ví dụ {#examples-1}

```bash
# Inspect by class name
kysera repository inspect -c UserRepository

# Inspect a specific file
kysera repository inspect -f src/repos/UserRepository.ts

# Include dependency graph and complexity metrics
kysera repository inspect -c UserRepository --show-dependencies --show-complexity

# Cross-check against the database table
kysera repository inspect -c UserRepository --show-database
```

### Đầu ra {#output-1}

Kết quả kiểm tra cung cấp:

- Đường dẫn và vị trí tệp
- Tên bảng
- Kiểu thực thể
- Tất cả các phương thức kèm chữ ký hàm (signature)
- Các phụ thuộc (dependencies)
- Các plugin được sử dụng
- Chi tiết schema xác thực

## validate {#validate}

Xác thực các schema của repository so với schema thực tế của cơ sở dữ liệu.

```bash
kysera repository validate [options]
```

### Tùy chọn {#options-2}

| Tùy chọn                 | Mô tả                                                  |
| ------------------------ | ------------------------------------------------------ |
| `-d, --directory <path>` | Thư mục cần quét (mặc định: src)                       |
| `-p, --pattern <glob>`   | Mẫu tệp cần khớp (mặc định: \**/*Repository.ts)        |
| `--fix`                  | Thử tự động sửa các sự cố                              |
| `--force`                | Xác nhận tự động sửa mà không cần hỏi lại              |
| `--strict`               | Xác thực nghiêm ngặt (báo lỗi cả với cảnh báo)         |
| `--show-details`         | Hiển thị chi tiết kết quả xác thực                     |
| `--json`                 | Xuất kết quả dạng JSON                                 |
| `--config <path>`        | Đường dẫn đến tệp cấu hình                             |

### Ví dụ {#examples-2}

```bash
# Validate all repositories
kysera repository validate

# Strict validation with details
kysera repository validate --strict --show-details

# Validate a different directory
kysera repository validate -d lib

# Attempt automatic fixes
kysera repository validate --fix
```

### Các kiểm tra xác thực {#validation-checks}

Trình xác thực kiểm tra:

| Kiểm tra           | Mô tả                                                             |
| ------------------ | ----------------------------------------------------------------- |
| Tồn tại cột        | Các thuộc tính của schema khớp với các cột trong cơ sở dữ liệu    |
| Tương thích kiểu   | Các kiểu TypeScript khớp với các kiểu SQL                         |
| Trường có thể null | Các thuộc tính tùy chọn khớp với ràng buộc NULL                   |
| Khóa chính         | Các trường ID khớp với định nghĩa khóa chính                      |
| Khóa ngoại         | Các tham chiếu khớp với ràng buộc khóa ngoại                      |

### Đầu ra {#output-2}

```
Validating repositories against database schema...

UserRepository → users
  [OK] All 8 columns match

OrderRepository → orders
  [WARN] Column 'shipping_address' is nullable in DB but required in schema
  [ERR] Column 'legacy_id' exists in DB but not in schema

ProductRepository → products
  [OK] All 12 columns match

Summary:
  Validated: 3 repositories
  Passed: 2
  Warnings: 1
  Errors: 1
```

## methods {#methods}

Hiển thị các phương thức khả dụng trên tất cả các repository.

```bash
kysera repository methods [options]
```

### Tùy chọn {#options-3}

| Tùy chọn                  | Mô tả                                                          |
| ------------------------- | -------------------------------------------------------------- |
| `-r, --repository <name>` | Tên lớp repository                                             |
| `-f, --file <path>`       | Đường dẫn tệp repository                                       |
| `-g, --group-by <type>`   | Nhóm theo: visibility, type, category (mặc định: visibility)   |
| `--filter <pattern>`      | Lọc phương thức theo mẫu tên                                   |
| `--show-signatures`       | Hiển thị đầy đủ chữ ký phương thức                             |
| `--show-examples`         | Hiển thị các ví dụ sử dụng                                     |
| `--show-complexity`       | Hiển thị các chỉ số độ phức tạp                                |
| `--markdown`              | Xuất dưới dạng tài liệu markdown                               |
| `--json`                  | Xuất kết quả dạng JSON                                         |
| `--config <path>`         | Đường dẫn đến tệp cấu hình                                     |

### Ví dụ {#examples-3}

```bash
# List all methods
kysera repository methods

# Show full signatures
kysera repository methods --show-signatures

# Filter by pattern
kysera repository methods --filter "find*"

# Group by method type
kysera repository methods --group-by type

# Methods of a single repository, as markdown docs
kysera repository methods -r UserRepository --markdown
```

### Đầu ra {#output-3}

**Chế độ xem mặc định:**

```
Repository Methods

UserRepository:
  • findById
  • findByEmail
  • findActive
  • create
  • update
  • delete
  • softDelete

OrderRepository:
  • findById
  • findByUser
  • findByStatus
  • create
  • updateStatus
  ...
```

**Kèm chữ ký phương thức:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Các trường hợp sử dụng {#use-cases}

### Đánh giá mã nguồn {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Đồng bộ cơ sở dữ liệu {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Tài liệu hóa {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### Hướng dẫn thành viên mới {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## Cấu hình {#configuration}

Các lệnh repository sẽ quét thư mục được chỉ định bởi `-d/--directory` (mặc định: `src`) với mẫu glob `-p/--pattern` (mặc định: `**/*Repository.ts`). Vị trí đầu ra cho mã được tạo lấy từ mục `generate` của `kysera.config.ts`:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Xem thêm {#see-also}

- [Các lệnh Generate](/vi/docs/cli/generate) - Tạo mã repository
- [@kysera/repository](/vi/docs/api/repository) - API Repository
- [Repository Pattern](/vi/docs/core-concepts/repository-pattern) - Các khái niệm về repository
