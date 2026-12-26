---
title: "schema"
description: "Comandi di gestione degli schemi PostgreSQL"
slug: "/it/docs/cli/schema"
locale: "it"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

Comandi di gestione degli schemi PostgreSQL per architetture di database multi-tenant e modulari.

:::info{title="Solo PostgreSQL"}
I comandi di gestione degli schemi sono disponibili solo per database PostgreSQL. SQLite non supporta gli schemi, mentre MySQL utilizza i database come concetto equivalente.
:::

## Comandi {#commands}

| Comando   | Descrizione                                            |
| --------- | ------------------------------------------------------ |
| `list`    | Elenca tutti gli schemi del database                   |
| `create`  | Crea un nuovo schema del database                      |
| `drop`    | Elimina uno schema del database                        |
| `info`    | Mostra informazioni dettagliate su uno schema          |
| `clone`   | Clona la struttura di uno schema in un nuovo schema    |
| `compare` | Confronta due schemi e mostra le differenze            |

---

### list {#list}

Elenca tutti gli schemi del database.

```bash
kysera schema list
```

**Opzioni:**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**Esempi:**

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

**Output dettagliato:**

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

Crea un nuovo schema del database.

```bash
kysera schema create <name>
```

**Argomenti:**

- `name` - Nome dello schema da creare (obbligatorio)

**Opzioni:**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Esempi:**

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

**Creazione di uno schema tenant:**

L'argomento posizionale `<name>` è sempre obbligatorio. Quando viene passato anche `--tenant <id>`, questo ha la precedenza e lo schema viene creato come `tenant_<id>`:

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

Elimina uno schema del database.

```bash
kysera schema drop <name>
```

**Argomenti:**

- `name` - Nome dello schema da eliminare

**Opzioni:**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Schemi protetti:**

I seguenti schemi non possono essere eliminati:

- `public`
- `pg_catalog`
- `information_schema`

**Esempi:**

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

**Output di conferma:**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

Mostra informazioni dettagliate su uno schema.

```bash
kysera schema info <name>
```

**Argomenti:**

- `name` - Nome dello schema

**Opzioni:**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**Esempi:**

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

**Output dettagliato (con --verbose):**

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

Clona la struttura di uno schema (e facoltativamente i dati) in un nuovo schema.

```bash
kysera schema clone <source> <target>
```

**Argomenti:**

- `source` - Nome dello schema sorgente (obbligatorio)
- `target` - Nome dello schema di destinazione (obbligatorio)

**Opzioni:**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**Esempi:**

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

**Output di conferma:**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**Output di successo:**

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

Confronta due schemi e mostra le differenze.

```bash
kysera schema compare <schema1> <schema2>
```

**Argomenti:**

- `schema1` - Nome del primo schema
- `schema2` - Nome del secondo schema

**Opzioni:**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**Esempi:**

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

**Output per schemi identici:**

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

## Flusso di lavoro multi-tenant {#multi-tenant-workflow}

### Configurazione iniziale {#initial-setup}

1. **Crea uno schema modello:**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **Esegui il provisioning di nuovi tenant:**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **Gestisci gli schemi dei tenant:**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### Strategia di migrazione degli schemi {#schema-migration-strategy}

Quando aggiorni la struttura del database:

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### Provisioning automatizzato dei tenant {#automated-tenant-provisioning}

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

## Configurazione {#configuration}

### Schema nel file di configurazione {#schema-in-configuration-file}

Puoi impostare uno schema predefinito in `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### Schema basato sull'ambiente {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## Documentazione correlata {#related-documentation}

- [Gestione degli schemi PostgreSQL](/it/docs/api/dialects#schema-management-methods) - API programmatica
- [Esempio SaaS multi-tenant](/it/docs/examples/multi-tenant-saas) - Applicazione di esempio completa
- [Comandi di migrazione](/it/docs/cli/migrate) - Esecuzione delle migrazioni con `--schema`
- [Comandi del database](/it/docs/cli/db) - Utilità per il database con supporto agli schemi

La creazione e la clonazione degli schemi richiedono `--force` in CI, nelle pipe o in modalità JSON. La
conferma della clonazione indica se i dati vengono copiati e quali tabelle sono escluse.
Usa `--force --json` per ottenere un risultato leggibile dalle macchine; l'annullamento non crea mai lo
schema. `--dry-run` non è implementato da questi comandi e viene rifiutato prima di
connettersi al database.
