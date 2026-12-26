---
title: "schema"
description: "PostgreSQL 結構描述管理指令"
slug: "/zh-tw/docs/cli/schema"
locale: "zh-tw"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

適用於多租戶與模組化資料庫架構的 PostgreSQL 結構描述（schema）管理指令。

:::info{title="僅限 PostgreSQL"}
結構描述管理指令僅適用於 PostgreSQL 資料庫。SQLite 不支援結構描述，而 MySQL 則使用資料庫作為對應概念。
:::

## 指令 {#commands}

| 指令      | 說明                                     |
| --------- | ---------------------------------------- |
| `list`    | 列出所有資料庫結構描述                   |
| `create`  | 建立新的資料庫結構描述                   |
| `drop`    | 刪除資料庫結構描述                       |
| `info`    | 顯示結構描述的詳細資訊                   |
| `clone`   | 將結構描述結構複製到新的結構描述         |
| `compare` | 比較兩個結構描述並顯示差異               |

---

### list {#list}

列出所有資料庫結構描述。

```bash
kysera schema list
```

**選項：**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**範例：**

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

**輸出：**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**詳細輸出：**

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

建立新的資料庫結構描述。

```bash
kysera schema create <name>
```

**引數：**

- `name` - 要建立的結構描述名稱（必填）

**選項：**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**範例：**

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

**建立租戶結構描述：**

位置引數 `<name>` 一律為必填。當同時指定 `--tenant <id>` 時，會以其為優先並將結構描述建立為 `tenant_<id>`：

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

刪除資料庫結構描述。

```bash
kysera schema drop <name>
```

**引數：**

- `name` - 要刪除的結構描述名稱

**選項：**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**受保護的結構描述：**

無法刪除以下結構描述：

- `public`
- `pg_catalog`
- `information_schema`

**範例：**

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

**確認輸出：**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

顯示結構描述的詳細資訊。

```bash
kysera schema info <name>
```

**引數：**

- `name` - 結構描述名稱

**選項：**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**範例：**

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

**輸出：**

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

**詳細輸出（搭配 --verbose）：**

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

將結構描述的結構（以及可選的資料）複製到新的結構描述。

```bash
kysera schema clone <source> <target>
```

**引數：**

- `source` - 來源結構描述名稱（必填）
- `target` - 目標結構描述名稱（必填）

**選項：**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**範例：**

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

**確認輸出：**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**成功輸出：**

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

比較兩個結構描述並顯示差異。

```bash
kysera schema compare <schema1> <schema2>
```

**引數：**

- `schema1` - 第一個結構描述名稱
- `schema2` - 第二個結構描述名稱

**選項：**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**範例：**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**輸出：**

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

**結構描述相同時的輸出：**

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

## 多租戶工作流程 {#multi-tenant-workflow}

### 初始設定 {#initial-setup}

1. **建立範本結構描述：**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **佈建新租戶：**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **管理租戶結構描述：**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### 結構描述遷移策略 {#schema-migration-strategy}

更新資料庫結構時：

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### 自動化租戶佈建 {#automated-tenant-provisioning}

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

## 組態設定 {#configuration}

### 組態檔中的結構描述設定 {#schema-in-configuration-file}

您可以在 `kysera.config.ts` 中設定預設結構描述：

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### 依環境區分的結構描述 {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## 相關文件 {#related-documentation}

- [PostgreSQL 結構描述管理](/zh-tw/docs/api/dialects#schema-management-methods) - 程式化 API
- [多租戶 SaaS 範例](/zh-tw/docs/examples/multi-tenant-saas) - 完整範例應用程式
- [遷移指令](/zh-tw/docs/cli/migrate) - 使用 `--schema` 執行遷移
- [資料庫指令](/zh-tw/docs/cli/db) - 支援結構描述的資料庫公用程式

在 CI、管線（pipe）或 JSON 模式下，建立與複製結構描述需要加上 `--force`。複製確認訊息會包含是否複製資料以及要排除哪些資料表。使用 `--force --json` 可取得機器可讀的結果；取消操作絕不會建立結構描述。這些指令未實作 `--dry-run`，且會在連線至資料庫前予以拒絕。
