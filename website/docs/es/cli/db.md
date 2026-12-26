---
title: "db"
description: "Comandos de utilidades de base de datos"
slug: "/es/docs/cli/db"
locale: "es"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Utilidades de gestión de base de datos.

## Comandos {#commands}

| Comando      | Descripción                                                     |
| ------------ | --------------------------------------------------------------- |
| `seed`       | Ejecutar seeders de base de datos                               |
| `reset`      | Eliminar todas las tablas y volver a ejecutar las migraciones   |
| `tables`     | Listar las tablas de la base de datos                           |
| `dump`       | Exportar el esquema y los datos de la base de datos             |
| `restore`    | Restaurar la base de datos desde un volcado                     |
| `introspect` | Analizar el esquema de la base de datos                         |
| `console`    | Consola interactiva de base de datos                            |

### seed {#seed}

Ejecuta los seeders de la base de datos.

```bash
kysera db seed
```

**Opciones:**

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

**Ejemplos:**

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

Con `--fresh`, la CLI limpia las tablas **antes** de entrar en la transacción del seed. `--transaction` cubre únicamente las funciones de seed. Usa `--fresh` solo en una base de datos desechable. Incluso un único `--file` no restringe la limpieza a las tablas de destino de ese archivo.

### reset {#reset}

Reinicia la base de datos: **elimina todas las tablas** (CASCADE) y luego vuelve a ejecutar todas las migraciones.

```bash
kysera db reset
```

:::danger{title="Operación destructiva"}
Esto no es un truncate: se eliminan todas las tablas y sus datos, y el esquema se reconstruye a partir de las migraciones. No hay forma de excluir tablas. Haz una copia de seguridad primero (`kysera db dump -o backup.sql`).
:::

**Opciones:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Lista las tablas de la base de datos.

```bash
kysera db tables
```

**Opciones:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Salida:**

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

Exporta el esquema y los datos de la base de datos.

```bash
kysera db dump
```

**Opciones:**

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

**Ejemplos:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Restaura la base de datos desde un volcado.

```bash
kysera db restore <file>
```

**Opciones:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Ejemplos:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Inspecciona el esquema de la base de datos y genera tipos de TypeScript.

```bash
kysera db introspect [table]
```

**Opciones:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Ejemplos:**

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

Consola interactiva de base de datos (REPL).

```bash
kysera db console
```

**Opciones:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Las sentencias destructivas (DROP, DELETE, TRUNCATE, ...) solicitan confirmación antes de ejecutarse; `--force` omite la solicitud, que es lo que necesitas cuando pasas una sentencia mediante `-e` en un script.

**Comandos de consola:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Ejemplos:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Estructura de un archivo de seed {#seed-file-structure}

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

El ejecutor proporciona `SeedContext` con `dryRun`, `verbose`, `factory` y `logger`. Una ejecución en modo dry run desde la CLI lista los archivos seleccionados sin ejecutar sus funciones de seed. Este ejemplo también protege las llamadas directas que pasan `dryRun: true`.

## Mejores prácticas {#best-practices}

### 1. Usa transacciones para los seeds {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Ordena los archivos de seed {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Haz una copia de seguridad antes de reiniciar {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
