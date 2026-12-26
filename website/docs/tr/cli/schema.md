---
title: "schema"
description: "PostgreSQL şema yönetimi komutları"
slug: "/tr/docs/cli/schema"
locale: "tr"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

Çok kiracılı (multi-tenant) ve modüler veritabanı mimarileri için PostgreSQL şema yönetimi komutları.

:::info{title="Yalnızca PostgreSQL"}
Şema yönetimi komutları yalnızca PostgreSQL veritabanları için kullanılabilir. SQLite şema desteğine sahip değildir ve MySQL eşdeğer kavram olarak veritabanlarını kullanır.
:::

## Komutlar {#commands}

| Komut     | Açıklama                                        |
| --------- | ----------------------------------------------- |
| `list`    | Tüm veritabanı şemalarını listeler              |
| `create`  | Yeni bir veritabanı şeması oluşturur            |
| `drop`    | Bir veritabanı şemasını siler                   |
| `info`    | Bir şema hakkında ayrıntılı bilgi gösterir      |
| `clone`   | Bir şema yapısını yeni bir şemaya klonlar       |
| `compare` | İki şemayı karşılaştırır ve farkları gösterir   |

---

### list {#list}

Tüm veritabanı şemalarını listeler.

```bash
kysera schema list
```

**Seçenekler:**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**Örnekler:**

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

**Çıktı:**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**Ayrıntılı Çıktı:**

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

Yeni bir veritabanı şeması oluşturur.

```bash
kysera schema create <name>
```

**Argümanlar:**

- `name` - Oluşturulacak şema adı (zorunlu)

**Seçenekler:**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Örnekler:**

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

**Kiracı Şeması Oluşturma:**

Konumsal `<name>` argümanı her zaman zorunludur. `--tenant <id>` da verildiğinde öncelik alır ve şema `tenant_<id>` olarak oluşturulur:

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

Bir veritabanı şemasını siler.

```bash
kysera schema drop <name>
```

**Argümanlar:**

- `name` - Silinecek şema adı

**Seçenekler:**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Korunan Şemalar:**

Aşağıdaki şemalar silinemez:

- `public`
- `pg_catalog`
- `information_schema`

**Örnekler:**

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

**Onay Çıktısı:**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

Bir şema hakkında ayrıntılı bilgi gösterir.

```bash
kysera schema info <name>
```

**Argümanlar:**

- `name` - Şema adı

**Seçenekler:**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**Örnekler:**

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

**Çıktı:**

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

**Ayrıntılı Çıktı (--verbose ile):**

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

Bir şemanın yapısını (ve isteğe bağlı olarak verilerini) yeni bir şemaya klonlar.

```bash
kysera schema clone <source> <target>
```

**Argümanlar:**

- `source` - Kaynak şema adı (zorunlu)
- `target` - Hedef şema adı (zorunlu)

**Seçenekler:**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**Örnekler:**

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

**Onay Çıktısı:**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**Başarı Çıktısı:**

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

İki şemayı karşılaştırır ve farkları gösterir.

```bash
kysera schema compare <schema1> <schema2>
```

**Argümanlar:**

- `schema1` - İlk şema adı
- `schema2` - İkinci şema adı

**Seçenekler:**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**Örnekler:**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**Çıktı:**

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

**Özdeş Şemalar Çıktısı:**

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

## Çok Kiracılı İş Akışı {#multi-tenant-workflow}

### İlk Kurulum {#initial-setup}

1. **Bir şablon şeması oluşturun:**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **Yeni kiracıları hazırlayın:**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **Kiracı şemalarını yönetin:**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### Şema Taşıma (Migration) Stratejisi {#schema-migration-strategy}

Veritabanı yapısını güncellerken:

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### Otomatik Kiracı Hazırlama {#automated-tenant-provisioning}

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

## Yapılandırma {#configuration}

### Yapılandırma Dosyasında Şema {#schema-in-configuration-file}

`kysera.config.ts` içinde varsayılan bir şema ayarlayabilirsiniz:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### Ortam Tabanlı Şema {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## İlgili Belgeler {#related-documentation}

- [PostgreSQL Şema Yönetimi](/tr/docs/api/dialects#schema-management-methods) - Programatik API
- [Çok Kiracılı SaaS Örneği](/tr/docs/examples/multi-tenant-saas) - Tam örnek uygulama
- [Migration Komutları](/tr/docs/cli/migrate) - `--schema` ile migration çalıştırma
- [Veritabanı Komutları](/tr/docs/cli/db) - Şema destekli veritabanı yardımcı araçları

Şema oluşturma ve klonlama işlemleri CI, pipe veya JSON modunda `--force` gerektirir.
Klonlama onayı, verilerin kopyalanıp kopyalanmayacağını ve hangi tabloların hariç tutulacağını içerir.
Makine tarafından okunabilir bir sonuç için `--force --json` kullanın; iptal işlemi hiçbir zaman şemayı oluşturmaz.
`--dry-run` bu komutlar tarafından uygulanmamıştır ve veritabanına bağlanmadan önce reddedilir.
