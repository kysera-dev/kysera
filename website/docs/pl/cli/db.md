---
title: "db"
description: "Polecenia narzędziowe bazy danych"
slug: "/pl/docs/cli/db"
locale: "pl"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Narzędzia do zarządzania bazą danych.

## Polecenia {#commands}

| Polecenie    | Opis                                            |
| ------------ | ----------------------------------------------- |
| `seed`       | Uruchamia seedery bazy danych                   |
| `reset`      | Usuwa wszystkie tabele i ponownie uruchamia migracje |
| `tables`     | Wyświetla listę tabel bazy danych               |
| `dump`       | Eksportuje schemat i dane bazy danych           |
| `restore`    | Przywraca bazę danych ze zrzutu                 |
| `introspect` | Analizuje schemat bazy danych                   |
| `console`    | Interaktywna konsola bazy danych                |

### seed {#seed}

Uruchamia seedery bazy danych.

```bash
kysera db seed
```

**Opcje:**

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

**Przykłady:**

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

Z flagą `--fresh` CLI czyści tabele **przed** rozpoczęciem transakcji seeda. `--transaction` obejmuje wyłącznie funkcje seedów. Używaj `--fresh` tylko na jednorazowej bazie danych. Nawet podanie pojedynczego `--file` nie ogranicza czyszczenia do tabel docelowych tego pliku.

### reset {#reset}

Resetuje bazę danych: **usuwa każdą tabelę** (CASCADE), a następnie ponownie uruchamia wszystkie migracje.

```bash
kysera db reset
```

:::danger{title="Operacja destrukcyjna"}
To nie jest truncate — wszystkie tabele i ich dane są usuwane, a schemat jest odbudowywany z migracji. Nie ma możliwości wykluczenia tabel. Najpierw wykonaj kopię zapasową (`kysera db dump -o backup.sql`).
:::

**Opcje:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Wyświetla listę tabel bazy danych.

```bash
kysera db tables
```

**Opcje:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Wyjście:**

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

Eksportuje schemat i dane bazy danych.

```bash
kysera db dump
```

**Opcje:**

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

**Przykłady:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Przywraca bazę danych ze zrzutu.

```bash
kysera db restore <file>
```

**Opcje:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Przykłady:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Analizuje schemat bazy danych i generuje typy TypeScript.

```bash
kysera db introspect [table]
```

**Opcje:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Przykłady:**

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

Interaktywna konsola bazy danych (REPL).

```bash
kysera db console
```

**Opcje:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Destrukcyjne instrukcje (DROP, DELETE, TRUNCATE, ...) proszą o potwierdzenie przed wykonaniem — `--force` pomija ten monit, co jest potrzebne podczas przekazywania instrukcji przez `-e` w skrypcie.

**Polecenia konsoli:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Przykłady:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Struktura pliku seeda {#seed-file-structure}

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

Runner dostarcza `SeedContext` z polami `dryRun`, `verbose`, `factory` oraz `logger`. Próba na sucho (dry run) w CLI wyświetla wybrane pliki bez wykonywania ich funkcji seedujących. Ten przykład zabezpiecza również bezpośrednie wywołania przekazujące `dryRun: true`.

## Dobre praktyki {#best-practices}

### 1. Używaj transakcji dla seedów {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Zachowuj kolejność plików seedów {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Wykonaj kopię zapasową przed resetem {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
