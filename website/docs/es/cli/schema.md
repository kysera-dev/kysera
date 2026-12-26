---
title: "schema"
description: "Comandos de gestión de esquemas de PostgreSQL"
slug: "/es/docs/cli/schema"
locale: "es"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

Comandos de gestión de esquemas de PostgreSQL para arquitecturas de bases de datos multiinquilino y modulares.

:::info{title="Solo PostgreSQL"}
Los comandos de gestión de esquemas solo están disponibles para bases de datos PostgreSQL. SQLite no tiene soporte para esquemas, y MySQL utiliza bases de datos como concepto equivalente.
:::

## Comandos {#commands}

| Comando   | Descripción                                      |
| --------- | ------------------------------------------------ |
| `list`    | Listar todos los esquemas de la base de datos    |
| `create`  | Crear un nuevo esquema de base de datos          |
| `drop`    | Eliminar un esquema de base de datos             |
| `info`    | Mostrar información detallada sobre un esquema   |
| `clone`   | Clonar la estructura de un esquema a uno nuevo   |
| `compare` | Comparar dos esquemas y mostrar las diferencias  |

---

### list {#list}

Lista todos los esquemas de la base de datos.

```bash
kysera schema list
```

**Opciones:**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**Ejemplos:**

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

**Salida:**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**Salida detallada:**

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

Crea un nuevo esquema de base de datos.

```bash
kysera schema create <name>
```

**Argumentos:**

- `name` - Nombre del esquema a crear (obligatorio)

**Opciones:**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Ejemplos:**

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

**Creación de esquema para inquilino:**

El argumento posicional `<name>` siempre es obligatorio. Cuando también se pasa `--tenant <id>`, este tiene prioridad y el esquema se crea como `tenant_<id>`:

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

Elimina un esquema de base de datos.

```bash
kysera schema drop <name>
```

**Argumentos:**

- `name` - Nombre del esquema a eliminar

**Opciones:**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Esquemas protegidos:**

Los siguientes esquemas no se pueden eliminar:

- `public`
- `pg_catalog`
- `information_schema`

**Ejemplos:**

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

**Salida de confirmación:**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

Muestra información detallada sobre un esquema.

```bash
kysera schema info <name>
```

**Argumentos:**

- `name` - Nombre del esquema

**Opciones:**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**Ejemplos:**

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

**Salida:**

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

**Salida detallada (con --verbose):**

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

Clona la estructura de un esquema (y opcionalmente los datos) a un nuevo esquema.

```bash
kysera schema clone <source> <target>
```

**Argumentos:**

- `source` - Nombre del esquema de origen (obligatorio)
- `target` - Nombre del esquema de destino (obligatorio)

**Opciones:**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**Ejemplos:**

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

**Salida de confirmación:**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**Salida de éxito:**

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

Compara dos esquemas y muestra las diferencias.

```bash
kysera schema compare <schema1> <schema2>
```

**Argumentos:**

- `schema1` - Nombre del primer esquema
- `schema2` - Nombre del segundo esquema

**Opciones:**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**Ejemplos:**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**Salida:**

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

**Salida para esquemas idénticos:**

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

## Flujo de trabajo multiinquilino {#multi-tenant-workflow}

### Configuración inicial {#initial-setup}

1. **Crear un esquema de plantilla:**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **Aprovisionar nuevos inquilinos:**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **Gestionar esquemas de inquilinos:**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### Estrategia de migración de esquemas {#schema-migration-strategy}

Al actualizar la estructura de la base de datos:

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### Aprovisionamiento automatizado de inquilinos {#automated-tenant-provisioning}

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

## Configuración {#configuration}

### Esquema en el archivo de configuración {#schema-in-configuration-file}

Puedes establecer un esquema predeterminado en `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### Esquema basado en el entorno {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## Documentación relacionada {#related-documentation}

- [Gestión de esquemas en PostgreSQL](/es/docs/api/dialects#schema-management-methods) - API programática
- [Ejemplo de SaaS multiinquilino](/es/docs/examples/multi-tenant-saas) - Aplicación de ejemplo completa
- [Comandos de migración](/es/docs/cli/migrate) - Ejecución de migraciones con `--schema`
- [Comandos de base de datos](/es/docs/cli/db) - Utilidades de base de datos con soporte para esquemas

La creación y clonación de esquemas requieren `--force` en entornos de CI, tuberías (pipes) o modo JSON. La confirmación de clonación incluye si se copian los datos y qué tablas se excluyen. Usa `--force --json` para obtener un resultado legible por máquina; la cancelación nunca crea el esquema. `--dry-run` no está implementado en estos comandos y se rechaza antes de conectar con la base de datos.
