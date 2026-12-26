---
title: "schema"
description: "Commandes de gestion des schémas PostgreSQL"
slug: "/fr/docs/cli/schema"
locale: "fr"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

Commandes de gestion des schémas PostgreSQL pour les architectures de base de données multi-tenant et modulaires.

:::info{title="PostgreSQL uniquement"}
Les commandes de gestion des schémas ne sont disponibles que pour les bases de données PostgreSQL. SQLite ne prend pas en charge les schémas, et MySQL utilise les bases de données comme concept équivalent.
:::

## Commandes {#commands}

| Commande  | Description                                               |
| --------- | --------------------------------------------------------- |
| `list`    | Lister tous les schémas de la base de données             |
| `create`  | Créer un nouveau schéma de base de données                |
| `drop`    | Supprimer un schéma de base de données                    |
| `info`    | Afficher des informations détaillées sur un schéma        |
| `clone`   | Cloner la structure d'un schéma vers un nouveau schéma    |
| `compare` | Comparer deux schémas et afficher les différences         |

---

### list {#list}

Lister tous les schémas de la base de données.

```bash
kysera schema list
```

**Options :**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**Exemples :**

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

**Sortie :**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**Sortie détaillée :**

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

Créer un nouveau schéma de base de données.

```bash
kysera schema create <name>
```

**Arguments :**

- `name` - Nom du schéma à créer (requis)

**Options :**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Exemples :**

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

**Création d'un schéma de tenant :**

L'argument positionnel `<name>` est toujours requis. Lorsque `--tenant <id>` est également fourni, il est prioritaire et le schéma est créé sous le nom `tenant_<id>` :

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

Supprimer un schéma de base de données.

```bash
kysera schema drop <name>
```

**Arguments :**

- `name` - Nom du schéma à supprimer

**Options :**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Schémas protégés :**

Les schémas suivants ne peuvent pas être supprimés :

- `public`
- `pg_catalog`
- `information_schema`

**Exemples :**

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

**Sortie de confirmation :**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

Afficher des informations détaillées sur un schéma.

```bash
kysera schema info <name>
```

**Arguments :**

- `name` - Nom du schéma

**Options :**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**Exemples :**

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

**Sortie :**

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

**Sortie détaillée (avec --verbose) :**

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

Cloner la structure d'un schéma (et éventuellement ses données) vers un nouveau schéma.

```bash
kysera schema clone <source> <target>
```

**Arguments :**

- `source` - Nom du schéma source (requis)
- `target` - Nom du schéma cible (requis)

**Options :**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**Exemples :**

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

**Sortie de confirmation :**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**Sortie en cas de succès :**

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

Comparer deux schémas et afficher les différences.

```bash
kysera schema compare <schema1> <schema2>
```

**Arguments :**

- `schema1` - Nom du premier schéma
- `schema2` - Nom du second schéma

**Options :**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**Exemples :**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**Sortie :**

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

**Sortie pour des schémas identiques :**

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

## Workflow multi-tenant {#multi-tenant-workflow}

### Configuration initiale {#initial-setup}

1. **Créer un schéma modèle :**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **Approvisionner de nouveaux tenants :**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **Gérer les schémas de tenant :**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### Stratégie de migration des schémas {#schema-migration-strategy}

Lors de la mise à jour de la structure de la base de données :

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### Approvisionnement automatisé de tenants {#automated-tenant-provisioning}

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

## Configuration {#configuration}

### Schéma dans le fichier de configuration {#schema-in-configuration-file}

Vous pouvez définir un schéma par défaut dans `kysera.config.ts` :

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### Schéma basé sur l'environnement {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## Documentation connexe {#related-documentation}

- [Gestion des schémas PostgreSQL](/fr/docs/api/dialects#schema-management-methods) - API programmatique
- [Exemple SaaS multi-tenant](/fr/docs/examples/multi-tenant-saas) - Application d'exemple complète
- [Commandes de migration](/fr/docs/cli/migrate) - Exécution des migrations avec `--schema`
- [Commandes de base de données](/fr/docs/cli/db) - Utilitaires de base de données avec prise en charge des schémas

La création et le clonage de schémas nécessitent `--force` en environnement CI, dans les pipes ou en mode JSON. La
confirmation de clonage indique si les données sont copiées et quelles tables sont exclues.
Utilisez `--force --json` pour obtenir un résultat exploitable par programme ; l'annulation ne crée jamais le
schéma. `--dry-run` n'est pas implémenté par ces commandes et est rejeté avant
la connexion à la base de données.
