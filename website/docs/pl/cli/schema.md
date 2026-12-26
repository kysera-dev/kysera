---
title: "schema"
description: "Polecenia do zarządzania schematami PostgreSQL"
slug: "/pl/docs/cli/schema"
locale: "pl"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

Polecenia zarządzania schematami PostgreSQL dla architektur bazodanowych multi-tenant i modularnych.

:::info{title="Tylko PostgreSQL"}
Polecenia zarządzania schematami są dostępne wyłącznie dla baz danych PostgreSQL. SQLite nie obsługuje schematów, a MySQL używa baz danych jako równoważnej koncepcji.
:::

## Polecenia {#commands}

| Polecenie | Opis                                                     |
| --------- | -------------------------------------------------------- |
| `list`    | Wyświetl listę wszystkich schematów bazy danych          |
| `create`  | Utwórz nowy schemat bazy danych                          |
| `drop`    | Usuń schemat bazy danych                                 |
| `info`    | Pokaż szczegółowe informacje o schemacie                 |
| `clone`   | Sklonuj strukturę schematu do nowego schematu            |
| `compare` | Porównaj dwa schematy i pokaż różnice                    |

---

### list {#list}

Wyświetl listę wszystkich schematów bazy danych.

```bash
kysera schema list
```

**Opcje:**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**Przykłady:**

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

**Wyjście:**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**Szczegółowe wyjście:**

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

Utwórz nowy schemat bazy danych.

```bash
kysera schema create <name>
```

**Argumenty:**

- `name` - Nazwa schematu do utworzenia (wymagane)

**Opcje:**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Przykłady:**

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

**Tworzenie schematu najemcy:**

Argument pozycyjny `<name>` jest zawsze wymagany. Gdy podana jest również opcja `--tenant <id>`, ma ona pierwszeństwo i schemat jest tworzony jako `tenant_<id>`:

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

Usuń schemat bazy danych.

```bash
kysera schema drop <name>
```

**Argumenty:**

- `name` - Nazwa schematu do usunięcia

**Opcje:**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Chronione schematy:**

Następujących schematów nie można usunąć:

- `public`
- `pg_catalog`
- `information_schema`

**Przykłady:**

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

**Wyjście potwierdzenia:**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

Pokaż szczegółowe informacje o schemacie.

```bash
kysera schema info <name>
```

**Argumenty:**

- `name` - Nazwa schematu

**Opcje:**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**Przykłady:**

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

**Wyjście:**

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

**Szczegółowe wyjście (z --verbose):**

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

Sklonuj strukturę schematu (oraz opcjonalnie dane) do nowego schematu.

```bash
kysera schema clone <source> <target>
```

**Argumenty:**

- `source` - Nazwa schematu źródłowego (wymagane)
- `target` - Nazwa schematu docelowego (wymagane)

**Opcje:**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**Przykłady:**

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

**Wyjście potwierdzenia:**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**Wyjście po powodzeniu:**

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

Porównaj dwa schematy i pokaż różnice.

```bash
kysera schema compare <schema1> <schema2>
```

**Argumenty:**

- `schema1` - Nazwa pierwszego schematu
- `schema2` - Nazwa drugiego schematu

**Opcje:**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**Przykłady:**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**Wyjście:**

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

**Wyjście dla identycznych schematów:**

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

## Przepływ pracy multi-tenant {#multi-tenant-workflow}

### Konfiguracja początkowa {#initial-setup}

1. **Utwórz schemat szablonowy:**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **Utwórz środowiska dla nowych najemców:**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **Zarządzaj schematami najemców:**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### Strategia migracji schematów {#schema-migration-strategy}

Podczas aktualizowania struktury bazy danych:

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### Automatyczne tworzenie schematów najemców {#automated-tenant-provisioning}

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

## Konfiguracja {#configuration}

### Schemat w pliku konfiguracyjnym {#schema-in-configuration-file}

Domyślny schemat możesz ustawić w pliku `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### Schemat zależny od środowiska {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## Powiązana dokumentacja {#related-documentation}

- [Zarządzanie schematami PostgreSQL](/pl/docs/api/dialects#schema-management-methods) - Programistyczne API
- [Przykład Multi-Tenant SaaS](/pl/docs/examples/multi-tenant-saas) - Kompletna przykładowa aplikacja
- [Polecenia migracji](/pl/docs/cli/migrate) - Uruchamianie migracji z opcją `--schema`
- [Polecenia bazy danych](/pl/docs/cli/db) - Narzędzia bazodanowe z obsługą schematów

Tworzenie i klonowanie schematów wymaga podania flagi `--force` w środowiskach CI, potokach (pipes) lub w trybie JSON.
Potwierdzenie klonowania zawiera informację, czy dane są kopiowane oraz które tabele są wykluczone.
Użyj `--force --json`, aby uzyskać wynik w formacie czytelnym dla maszyn; anulowanie nigdy nie tworzy schematu.
Flaga `--dry-run` nie jest zaimplementowana przez te polecenia i jest odrzucana przed połączeniem z bazą danych.
