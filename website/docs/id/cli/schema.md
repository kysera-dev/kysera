---
title: "schema"
description: "Perintah manajemen skema PostgreSQL"
slug: "/id/docs/cli/schema"
locale: "id"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

Perintah manajemen skema PostgreSQL untuk arsitektur database multi-tenant dan modular.

:::info{title="Khusus PostgreSQL"}
Perintah manajemen skema hanya tersedia untuk database PostgreSQL. SQLite tidak memiliki dukungan skema, dan MySQL menggunakan database sebagai konsep yang setara.
:::

## Perintah {#commands}

| Perintah  | Deskripsi                                        |
| --------- | ------------------------------------------------ |
| `list`    | Menampilkan daftar semua skema database          |
| `create`  | Membuat skema database baru                      |
| `drop`    | Menghapus skema database                         |
| `info`    | Menampilkan informasi terperinci tentang skema   |
| `clone`   | Mengkloning struktur skema ke skema baru         |
| `compare` | Membandingkan dua skema dan menampilkan perbedaan |

---

### list {#list}

Menampilkan daftar semua skema database.

```bash
kysera schema list
```

**Opsi:**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**Contoh:**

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

**Output:**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**Output Verbose:**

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

Membuat skema database baru.

```bash
kysera schema create <name>
```

**Argumen:**

- `name` - Nama skema yang akan dibuat (wajib)

**Opsi:**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Contoh:**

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

**Pembuatan Skema Tenant:**

Argumen posisional `<name>` selalu wajib diisi. Jika `--tenant <id>` juga diberikan, opsi tersebut diprioritaskan dan skema dibuat sebagai `tenant_<id>`:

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

Menghapus skema database.

```bash
kysera schema drop <name>
```

**Argumen:**

- `name` - Nama skema yang akan dihapus

**Opsi:**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Skema yang Dilindungi:**

Skema berikut tidak dapat dihapus:

- `public`
- `pg_catalog`
- `information_schema`

**Contoh:**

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

**Output Konfirmasi:**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

Menampilkan informasi terperinci tentang sebuah skema.

```bash
kysera schema info <name>
```

**Argumen:**

- `name` - Nama skema

**Opsi:**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**Contoh:**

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

**Output:**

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

**Output Verbose (dengan --verbose):**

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

Mengkloning struktur skema (dan data secara opsional) ke skema baru.

```bash
kysera schema clone <source> <target>
```

**Argumen:**

- `source` - Nama skema sumber (wajib)
- `target` - Nama skema target (wajib)

**Opsi:**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**Contoh:**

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

**Output Konfirmasi:**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**Output Berhasil:**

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

Membandingkan dua skema dan menampilkan perbedaannya.

```bash
kysera schema compare <schema1> <schema2>
```

**Argumen:**

- `schema1` - Nama skema pertama
- `schema2` - Nama skema kedua

**Opsi:**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**Contoh:**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**Output:**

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

**Output Skema Identik:**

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

## Alur Kerja Multi-Tenant {#multi-tenant-workflow}

### Pengaturan Awal {#initial-setup}

1. **Buat skema templat:**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **Sediakan tenant baru:**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **Kelola skema tenant:**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### Strategi Migrasi Skema {#schema-migration-strategy}

Saat memperbarui struktur database:

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### Penyediaan Tenant Otomatis {#automated-tenant-provisioning}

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

## Konfigurasi {#configuration}

### Skema pada File Konfigurasi {#schema-in-configuration-file}

Anda dapat menetapkan skema default di `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### Skema Berbasis Lingkungan {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## Dokumentasi Terkait {#related-documentation}

- [Manajemen Skema PostgreSQL](/id/docs/api/dialects#schema-management-methods) - API terprogram
- [Contoh Multi-Tenant SaaS](/id/docs/examples/multi-tenant-saas) - Contoh aplikasi lengkap
- [Perintah Migrasi](/id/docs/cli/migrate) - Menjalankan migrasi dengan `--schema`
- [Perintah Database](/id/docs/cli/db) - Utilitas database dengan dukungan skema

Pembuatan dan pengkloningan skema memerlukan `--force` di CI, pipe, atau mode JSON. Konfirmasi kloning mencakup apakah data ikut disalin dan tabel mana yang dikecualikan. Gunakan `--force --json` untuk hasil yang dapat dibaca mesin; pembatalan tidak pernah membuat skema. `--dry-run` tidak diimplementasikan oleh perintah-perintah ini dan ditolak sebelum terhubung ke database.
