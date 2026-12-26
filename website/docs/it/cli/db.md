---
title: "db"
description: "Comandi di utilità per il database"
slug: "/it/docs/cli/db"
locale: "it"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Utilità per la gestione del database.

## Comandi {#commands}

| Comando      | Descrizione                                        |
| ------------ | -------------------------------------------------- |
| `seed`       | Esegue i seeder del database                       |
| `reset`      | Elimina tutte le tabelle e riesegue le migrazioni  |
| `tables`     | Elenca le tabelle del database                     |
| `dump`       | Esporta schema e dati del database                 |
| `restore`    | Ripristina il database da un dump                  |
| `introspect` | Analizza lo schema del database                    |
| `console`    | Console interattiva del database                   |

### seed {#seed}

Esegue i seeder del database.

```bash
kysera db seed
```

**Opzioni:**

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

**Esempi:**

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

Con `--fresh` la CLI svuota le tabelle **prima** di entrare nella transazione di seed. `--transaction` copre solo le funzioni di seed. Usa `--fresh` esclusivamente su un database usa e getta. Nemmeno un singolo `--file` limita la pulizia alle tabelle di destinazione di quel file.

### reset {#reset}

Reimposta il database: **elimina ogni tabella** (CASCADE), poi riesegue tutte le migrazioni.

```bash
kysera db reset
```

:::danger{title="Operazione distruttiva"}
Non si tratta di un truncate — tutte le tabelle e i relativi dati vengono eliminati e lo schema viene ricostruito dalle migrazioni. Non c'è modo di escludere singole tabelle. Fai prima un backup (`kysera db dump -o backup.sql`).
:::

**Opzioni:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Elenca le tabelle del database.

```bash
kysera db tables
```

**Opzioni:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Output:**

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

Esporta schema e dati del database.

```bash
kysera db dump
```

**Opzioni:**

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

**Esempi:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Ripristina il database da un dump.

```bash
kysera db restore <file>
```

**Opzioni:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Esempi:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Analizza lo schema del database e genera i tipi TypeScript.

```bash
kysera db introspect [table]
```

**Opzioni:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Esempi:**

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

Console interattiva del database (REPL).

```bash
kysera db console
```

**Opzioni:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Le istruzioni distruttive (DROP, DELETE, TRUNCATE, ...) chiedono conferma prima di essere eseguite — `--force` salta la richiesta di conferma, che è ciò di cui hai bisogno quando invii un'istruzione tramite `-e` in uno script.

**Comandi della console:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Esempi:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Struttura del file di seed {#seed-file-structure}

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

Il runner fornisce `SeedContext` con `dryRun`, `verbose`, `factory` e `logger`. Una dry run da CLI elenca i file selezionati senza eseguire le rispettive funzioni di seed. Questo esempio gestisce anche le chiamate dirette che passano `dryRun: true`.

## Best practice {#best-practices}

### 1. Usa le transazioni per i seed {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Ordina i file di seed {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Fai un backup prima del reset {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
