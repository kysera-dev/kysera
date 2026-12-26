---
title: "schema"
description: "Các lệnh quản lý schema PostgreSQL"
slug: "/vi/docs/cli/schema"
locale: "vi"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

Các lệnh quản lý schema PostgreSQL cho kiến trúc cơ sở dữ liệu đa người thuê (multi-tenant) và mô-đun hóa.

:::info{title="Chỉ hỗ trợ PostgreSQL"}
Các lệnh quản lý schema chỉ khả dụng cho cơ sở dữ liệu PostgreSQL. SQLite không hỗ trợ schema, còn MySQL sử dụng database làm khái niệm tương đương.
:::

## Các lệnh {#commands}

| Lệnh      | Mô tả                                           |
| --------- | ----------------------------------------------- |
| `list`    | Liệt kê tất cả schema trong cơ sở dữ liệu       |
| `create`  | Tạo một schema cơ sở dữ liệu mới                |
| `drop`    | Xóa một schema cơ sở dữ liệu                    |
| `info`    | Hiển thị thông tin chi tiết về một schema       |
| `clone`   | Nhân bản cấu trúc của một schema sang schema mới |
| `compare` | So sánh hai schema và hiển thị sự khác biệt     |

---

### list {#list}

Liệt kê tất cả schema trong cơ sở dữ liệu.

```bash
kysera schema list
```

**Tùy chọn:**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**Ví dụ:**

```bash
# List all schemas
kysera schema list

# Show detailed information
kysera schema list --verbose

# Only tenant schemas
kysera schema list --tenant

# JSON output
kysera schema list --json
```

**Kết quả đầu ra:**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**Kết quả đầu ra chi tiết:**

```
Database Schemas

name           tables  owner      size      tenant
─────────────────────────────────────────────────────
public         12      postgres   4.25 MB   -
auth           5       postgres   1.12 MB   -
tenant_acme    15      app_user   2.34 MB   acme
tenant_globex  15      app_user   1.87 MB   globex
```

---

### create {#create}

Tạo một schema cơ sở dữ liệu mới.

```bash
kysera schema create <name>
```

**Tham số:**

- `name` - Tên schema cần tạo (bắt buộc)

**Tùy chọn:**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Ví dụ:**

```bash
# Create a schema
kysera schema create auth

# Create without confirmation
kysera schema create auth --force

# Create tenant schema (--tenant overrides <name>, resolving to tenant_<id>)
kysera schema create acme --tenant acme
# Creates schema: tenant_acme

# Create if not exists
kysera schema create auth --if-not-exists
```

**Tạo schema cho tenant:**

Tham số vị trí `<name>` luôn là bắt buộc. Khi có thêm `--tenant <id>`, tùy chọn này sẽ được ưu tiên và schema sẽ được tạo với tên `tenant_<id>`:

```bash
kysera schema create 123 --tenant 123
# Output:
# Schema 'tenant_123' created successfully
#
# Tenant schema created with naming convention:
#   Schema: tenant_123
#   Tenant ID: 123
#
# Next steps:
#   1. Run migrations in the new schema:
#      kysera migrate up --schema tenant_123
#   2. Or clone from a template schema:
#      kysera schema clone template tenant_123
```

---

### drop {#drop}

Xóa một schema cơ sở dữ liệu.

```bash
kysera schema drop <name>
```

**Tham số:**

- `name` - Tên schema cần xóa

**Tùy chọn:**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Các schema được bảo vệ:**

Không thể xóa các schema sau đây:

- `public`
- `pg_catalog`
- `information_schema`

**Ví dụ:**

```bash
# Drop a schema (requires confirmation)
kysera schema drop old_tenant

# Drop with CASCADE (drops all contained objects)
kysera schema drop old_tenant --cascade

# Drop without confirmation
kysera schema drop old_tenant --cascade --force

# Drop if exists (no error if not found)
kysera schema drop old_tenant --if-exists
```

**Thông báo xác nhận:**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

Hiển thị thông tin chi tiết về một schema.

```bash
kysera schema info <name>
```

**Tham số:**

- `name` - Tên schema

**Tùy chọn:**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**Ví dụ:**

```bash
# Basic info
kysera schema info public

# With indexes
kysera schema info public --indexes

# With foreign keys
kysera schema info public --foreign-keys

# Full details
kysera schema info public --verbose

# JSON output
kysera schema info public --json
```

**Kết quả đầu ra:**

```
Schema: public
──────────────────────────────────────────────────

General Information:
  Owner: postgres
  Tables: 12
  Size: 4.25 MB

Tables:
  - users
  - posts
  - comments
  - categories
  - tags
  - post_tags

Commands:
  Clone: kysera schema clone public <target>
  Drop: kysera schema drop public --cascade
  Compare: kysera schema compare public <other>
```

**Kết quả đầu ra chi tiết (với --verbose):**

```
Schema: tenant_acme
──────────────────────────────────────────────────

General Information:
  Owner: app_user
  Tables: 15
  Size: 2.34 MB

Tenant Information:
  Tenant ID: acme
  Schema Pattern: tenant_<id>

Tables:
  - users
  - posts
  - comments
  ...

Indexes:
table       index              type    unique  primary  columns
────────────────────────────────────────────────────────────────
users       users_pkey         btree   Yes     Yes      id
users       users_email_idx    btree   Yes     No       email
posts       posts_pkey         btree   Yes     Yes      id
posts       posts_user_id_idx  btree   No      No       user_id

Foreign Keys:
constraint          table    column    references                 onDelete  onUpdate
──────────────────────────────────────────────────────────────────────────────────────
posts_user_id_fkey  posts    user_id   public.users.id            CASCADE   CASCADE
comments_post_fkey  comments post_id   public.posts.id            CASCADE   CASCADE
```

---

### clone {#clone}

Nhân bản cấu trúc của một schema (và tùy chọn cả dữ liệu) sang một schema mới.

```bash
kysera schema clone <source> <target>
```

**Tham số:**

- `source` - Tên schema nguồn (bắt buộc)
- `target` - Tên schema đích (bắt buộc)

**Tùy chọn:**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**Ví dụ:**

```bash
# Clone structure only
kysera schema clone template new_tenant

# Clone with data
kysera schema clone template new_tenant --include-data

# Clone as tenant schema (--tenant overrides <target>, resolving to tenant_<id>)
kysera schema clone template acme --tenant acme
# Creates: tenant_acme

# Exclude certain tables
kysera schema clone template new_tenant --exclude logs sessions

# Without confirmation
kysera schema clone template new_tenant --force
```

**Thông báo xác nhận:**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**Kết quả thành công:**

```
Schema 'template' cloned to 'tenant_acme' successfully

Clone Summary:
  Tables cloned: 15
  Size: 48 KB

Tenant schema created:
  Schema: tenant_acme
  Tenant ID: acme

Next steps:
  View schema: kysera schema info tenant_acme
  Run queries: kysera query --schema tenant_acme
```

---

### compare {#compare}

So sánh hai schema và hiển thị sự khác biệt.

```bash
kysera schema compare <schema1> <schema2>
```

**Tham số:**

- `schema1` - Tên schema thứ nhất
- `schema2` - Tên schema thứ hai

**Tùy chọn:**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**Ví dụ:**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**Kết quả đầu ra:**

```
Schema Comparison
============================================================

Schema Overview:

  template                       tenant_acme
  ------------------------------ ------------------------------
  Tables: 15                     Tables: 16
  Size: 1.24 MB                  Size: 2.34 MB

Tables only in 'template' (1):
  - archived_users

Tables only in 'tenant_acme' (2):
  + custom_settings
  + tenant_config

Common tables (14):
  users, posts, comments, categories, tags ... and 9 more

------------------------------------------------------------

Summary:
  Total tables in 'template': 15
  Total tables in 'tenant_acme': 16
  Common tables: 14
  Unique to 'template': 1
  Unique to 'tenant_acme': 2

Hints:
  To sync missing tables, run migrations on 'tenant_acme'
```

**Kết quả đầu ra khi hai schema giống hệt nhau:**

```
Schema Comparison
============================================================

Schema Overview:

  template                       tenant_new
  ------------------------------ ------------------------------
  Tables: 15                     Tables: 15
  Size: 1.24 MB                  Size: 48 KB

Schemas have identical table structures

------------------------------------------------------------

Summary:
  Total tables in 'template': 15
  Total tables in 'tenant_new': 15
  Common tables: 15
  Unique to 'template': 0
  Unique to 'tenant_new': 0
```

---

## Quy trình Multi-Tenant {#multi-tenant-workflow}

### Thiết lập ban đầu {#initial-setup}

1. **Tạo schema mẫu:**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **Cấp phát cho các tenant mới:**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **Quản lý các schema của tenant:**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### Chiến lược migration schema {#schema-migration-strategy}

Khi cập nhật cấu trúc cơ sở dữ liệu:

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### Cấp phát tenant tự động {#automated-tenant-provisioning}

```bash
#!/bin/bash
TENANT_ID=$1

# Create tenant schema from template (target resolves to tenant_$TENANT_ID)
kysera schema clone template "tenant_$TENANT_ID" --tenant "$TENANT_ID" --force

# Verify schema
kysera schema info "tenant_$TENANT_ID"

echo "Tenant $TENANT_ID provisioned successfully"
```

---

## Cấu hình {#configuration}

### Schema trong tệp cấu hình {#schema-in-configuration-file}

Bạn có thể đặt schema mặc định trong `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### Schema theo biến môi trường {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## Tài liệu liên quan {#related-documentation}

- [Quản lý Schema PostgreSQL](/vi/docs/api/dialects#schema-management-methods) - API lập trình
- [Ví dụ Multi-Tenant SaaS](/vi/docs/examples/multi-tenant-saas) - Ứng dụng ví dụ hoàn chỉnh
- [Các lệnh Migration](/vi/docs/cli/migrate) - Chạy migration với `--schema`
- [Các lệnh Cơ sở dữ liệu](/vi/docs/cli/db) - Các tiện ích cơ sở dữ liệu có hỗ trợ schema

Việc tạo và nhân bản schema yêu cầu `--force` trong môi trường CI, pipe hoặc chế độ JSON. Thông báo xác nhận nhân bản sẽ cho biết dữ liệu có được sao chép hay không và những bảng nào bị loại trừ. Hãy dùng `--force --json` để nhận kết quả ở định dạng máy đọc được; việc hủy thao tác sẽ không bao giờ tạo ra schema. Các lệnh này chưa triển khai `--dry-run` và cờ này sẽ bị từ chối trước khi kết nối tới cơ sở dữ liệu.
