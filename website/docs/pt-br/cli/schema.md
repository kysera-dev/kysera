---
title: "schema"
description: "Comandos de gerenciamento de schemas do PostgreSQL"
slug: "/pt-br/docs/cli/schema"
locale: "pt-br"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

Comandos de gerenciamento de schemas do PostgreSQL para arquiteturas de banco de dados multi-tenant e modulares.

:::info{title="Apenas PostgreSQL"}
Os comandos de gerenciamento de schemas estão disponíveis apenas para bancos de dados PostgreSQL. O SQLite não possui suporte a schemas, e o MySQL usa bancos de dados (databases) como conceito equivalente.
:::

## Comandos {#commands}

| Comando   | Descrição                                           |
| --------- | --------------------------------------------------- |
| `list`    | Listar todos os schemas do banco de dados           |
| `create`  | Criar um novo schema no banco de dados              |
| `drop`    | Remover um schema do banco de dados                 |
| `info`    | Exibir informações detalhadas sobre um schema       |
| `clone`   | Clonar a estrutura de um schema para um novo schema |
| `compare` | Comparar dois schemas e exibir diferenças           |

---

### list {#list}

Lista todos os schemas do banco de dados.

```bash
kysera schema list
```

**Opções:**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**Exemplos:**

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

**Saída:**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**Saída detalhada (verbose):**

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

Cria um novo schema no banco de dados.

```bash
kysera schema create <name>
```

**Argumentos:**

- `name` - Nome do schema a ser criado (obrigatório)

**Opções:**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Exemplos:**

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

**Criação de schema de tenant:**

O argumento posicional `<name>` é sempre obrigatório. Quando `--tenant <id>` também é informado, ele tem precedência e o schema é criado como `tenant_<id>`:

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

Remove um schema do banco de dados.

```bash
kysera schema drop <name>
```

**Argumentos:**

- `name` - Nome do schema a ser removido

**Opções:**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**Schemas protegidos:**

Os seguintes schemas não podem ser removidos:

- `public`
- `pg_catalog`
- `information_schema`

**Exemplos:**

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

**Saída de confirmação:**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

Exibe informações detalhadas sobre um schema.

```bash
kysera schema info <name>
```

**Argumentos:**

- `name` - Nome do schema

**Opções:**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**Exemplos:**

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

**Saída:**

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

**Saída detalhada (com --verbose):**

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

Clona a estrutura de um schema (e opcionalmente os dados) para um novo schema.

```bash
kysera schema clone <source> <target>
```

**Argumentos:**

- `source` - Nome do schema de origem (obrigatório)
- `target` - Nome do schema de destino (obrigatório)

**Opções:**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**Exemplos:**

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

**Saída de confirmação:**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**Saída de sucesso:**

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

Compara dois schemas e exibe as diferenças.

```bash
kysera schema compare <schema1> <schema2>
```

**Argumentos:**

- `schema1` - Nome do primeiro schema
- `schema2` - Nome do segundo schema

**Opções:**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**Exemplos:**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**Saída:**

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

**Saída para schemas idênticos:**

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

## Fluxo de trabalho multi-tenant {#multi-tenant-workflow}

### Configuração inicial {#initial-setup}

1. **Crie um schema de modelo (template):**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **Provisione novos tenants:**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **Gerencie schemas de tenants:**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### Estratégia de migração de schemas {#schema-migration-strategy}

Ao atualizar a estrutura do banco de dados:

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### Provisionamento automatizado de tenants {#automated-tenant-provisioning}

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

## Configuração {#configuration}

### Schema no arquivo de configuração {#schema-in-configuration-file}

Você pode definir um schema padrão em `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### Schema baseado em ambiente {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## Documentação relacionada {#related-documentation}

- [Gerenciamento de schemas no PostgreSQL](/pt-br/docs/api/dialects#schema-management-methods) - API programática
- [Exemplo de SaaS multi-tenant](/pt-br/docs/examples/multi-tenant-saas) - Aplicação de exemplo completa
- [Comandos de migração](/pt-br/docs/cli/migrate) - Executando migrações com `--schema`
- [Comandos de banco de dados](/pt-br/docs/cli/db) - Utilitários de banco de dados com suporte a schemas

A criação e a clonagem de schemas exigem `--force` em ambientes de CI, pipes ou modo JSON. A
confirmação de clonagem inclui se os dados são copiados e quais tabelas são excluídas.
Use `--force --json` para obter um resultado legível por máquina; o cancelamento nunca cria o
schema. A flag `--dry-run` não é implementada por esses comandos e é rejeitada antes
da conexão ao banco de dados.
