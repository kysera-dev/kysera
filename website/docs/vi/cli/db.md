---
title: "db"
description: "Các lệnh tiện ích cơ sở dữ liệu"
slug: "/vi/docs/cli/db"
locale: "vi"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Các tiện ích quản lý cơ sở dữ liệu.

## Các lệnh {#commands}

| Lệnh         | Mô tả                                           |
| ------------ | ----------------------------------------------- |
| `seed`       | Chạy các trình tạo dữ liệu mẫu (seeder)         |
| `reset`      | Xóa toàn bộ bảng và chạy lại các migration      |
| `tables`     | Liệt kê các bảng trong cơ sở dữ liệu            |
| `dump`       | Xuất lược đồ và dữ liệu của cơ sở dữ liệu       |
| `restore`    | Khôi phục cơ sở dữ liệu từ bản sao lưu (dump)   |
| `introspect` | Phân tích lược đồ cơ sở dữ liệu                 |
| `console`    | Giao diện dòng lệnh tương tác cơ sở dữ liệu     |

### seed {#seed}

Chạy các trình tạo dữ liệu mẫu (seeder) cho cơ sở dữ liệu.

```bash
kysera db seed
```

**Tùy chọn:**

```
-f, --file <path>         Specific seed file to run
-d, --directory <path>    Seed directory (default: ./seeds)
--fresh                   Clear tables before seeding (destructive)
--dry-run                 Show what would execute
--transaction             Run in single transaction
-v, --verbose             Detailed output
--json                    Output results as JSON
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Ví dụ:**

```bash
# Run all seeds
kysera db seed

# Run specific seed file
kysera db seed --file seeds/users.ts

# Preview the destructive reset on a disposable database
kysera db seed --fresh --dry-run

# Preview
kysera db seed --dry-run
```

Với `--fresh`, CLI sẽ xóa sạch các bảng **trước khi** bước vào giao dịch seed. `--transaction` chỉ bao phủ các hàm seed. Chỉ sử dụng `--fresh` trên cơ sở dữ liệu dùng thử có thể xóa bỏ. Ngay cả khi chỉ định một `--file` duy nhất, việc dọn dẹp cũng không giới hạn ở các bảng mục tiêu của tệp đó.

### reset {#reset}

Đặt lại cơ sở dữ liệu: **xóa bỏ mọi bảng** (CASCADE), sau đó chạy lại toàn bộ các migration.

```bash
kysera db reset
```

:::danger{title="Thao tác phá hủy"}
Đây không phải là lệnh truncate — toàn bộ các bảng và dữ liệu bên trong đều bị xóa bỏ, và lược đồ được xây dựng lại từ các migration. Không có cách nào để loại trừ bảng. Hãy tạo bản sao lưu trước (`kysera db dump -o backup.sql`).
:::

**Tùy chọn:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Liệt kê các bảng trong cơ sở dữ liệu.

```bash
kysera db tables
```

**Tùy chọn:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Đầu ra:**

```
Database Tables
===============

users (4 columns)
  id          serial       PRIMARY KEY
  email       varchar(255) NOT NULL UNIQUE
  name        varchar(100) NOT NULL
  created_at  timestamp    NOT NULL

posts (5 columns)
  id          serial       PRIMARY KEY
  user_id     integer      REFERENCES users(id)
  title       varchar(255) NOT NULL
  content     text
  created_at  timestamp    NOT NULL

Total: 2 tables
```

### dump {#dump}

Xuất lược đồ và dữ liệu của cơ sở dữ liệu.

```bash
kysera db dump
```

**Tùy chọn:**

```
-o, --output <file>       Output file path
-t, --tables <list>       Comma-separated table names
--data-only               Export data only (no schema)
--schema-only             Export schema only (no data)
-f, --format <type>       Format: sql, json (default: sql)
--json                    Output dump summary as JSON
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Ví dụ:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Khôi phục cơ sở dữ liệu từ bản sao lưu (dump).

```bash
kysera db restore <file>
```

**Tùy chọn:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Ví dụ:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Phân tích lược đồ cơ sở dữ liệu và sinh ra các kiểu TypeScript.

```bash
kysera db introspect [table]
```

**Tùy chọn:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Ví dụ:**

```bash
# List all tables with summary
kysera db introspect

# Introspect specific table
kysera db introspect users

# Show detailed information with TypeScript types
kysera db introspect users --detailed

# Output as JSON
kysera db introspect --json

# Introspect in specific schema
kysera db introspect --schema tenant_acme
```

### console {#console}

Giao diện dòng lệnh tương tác cơ sở dữ liệu (REPL).

```bash
kysera db console
```

**Tùy chọn:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Các câu lệnh phá hủy (DROP, DELETE, TRUNCATE, ...) sẽ hỏi xác nhận trước khi chạy — `--force` bỏ qua lời nhắc này, đây là điều bạn cần khi truyền câu lệnh qua `-e` trong một script.

**Các lệnh Console:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Ví dụ:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Cấu trúc tệp seed {#seed-file-structure}

```typescript example standalone
// seeds/users.ts
import type { Kysely } from 'kysely'
import type { SeedContext } from '@kysera/cli'

interface SeedDatabase {
  users: { email: string; name: string }
}

export async function seed(db: Kysely<SeedDatabase>, context?: SeedContext): Promise<void> {
  if (context?.dryRun) return
  await db
    .insertInto('users')
    .values([
      { email: 'admin@example.com', name: 'Admin' },
      { email: 'user@example.com', name: 'User' }
    ])
    .execute()
}
```

Trình chạy cung cấp `SeedContext` với `dryRun`, `verbose`, `factory` và `logger`. Một lần chạy thử (dry run) trên CLI sẽ liệt kê các tệp đã chọn mà không thực thi các hàm seed của chúng. Ví dụ này cũng bảo vệ đối với các lời gọi trực tiếp có truyền `dryRun: true`.

## Thực hành tốt nhất {#best-practices}

### 1. Sử dụng giao dịch cho seed {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Sắp xếp thứ tự các tệp seed {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Sao lưu trước khi đặt lại {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
