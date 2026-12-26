---
title: "db"
description: "Hilfsbefehle für die Datenbank"
slug: "/de/docs/cli/db"
locale: "de"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Hilfsprogramme für die Datenbankverwaltung.

## Befehle {#commands}

| Befehl       | Beschreibung                                        |
| ------------ | --------------------------------------------------- |
| `seed`       | Datenbank-Seeder ausführen                          |
| `reset`      | Alle Tabellen löschen und Migrationen neu ausführen |
| `tables`     | Datenbanktabellen auflisten                         |
| `dump`       | Datenbankschema und -daten exportieren              |
| `restore`    | Datenbank aus einem Dump wiederherstellen           |
| `introspect` | Datenbankschema analysieren                         |
| `console`    | Interaktive Datenbankkonsole                        |

### seed {#seed}

Datenbank-Seeder ausführen.

```bash
kysera db seed
```

**Optionen:**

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

**Beispiele:**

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

Mit `--fresh` leert die CLI die Tabellen **vor** dem Start der Seed-Transaktion. `--transaction` umfasst nur die Seed-Funktionen. Verwende `--fresh` nur auf einer Wegwerf-Datenbank. Selbst ein einzelnes `--file` beschränkt die Bereinigung nicht auf die Zieltabellen dieser Datei.

### reset {#reset}

Datenbank zurücksetzen: **löscht jede Tabelle** (CASCADE) und führt anschließend alle Migrationen neu aus.

```bash
kysera db reset
```

:::danger{title="Destruktiv"}
Dies ist kein Truncate – alle Tabellen und ihre Daten werden gelöscht und das Schema wird aus Migrationen neu aufgebaut. Es gibt keine Möglichkeit, Tabellen auszuschließen. Erstelle zuerst ein Backup (`kysera db dump -o backup.sql`).
:::

**Optionen:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Datenbanktabellen auflisten.

```bash
kysera db tables
```

**Optionen:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Ausgabe:**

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

Datenbankschema und -daten exportieren.

```bash
kysera db dump
```

**Optionen:**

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

**Beispiele:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Datenbank aus einem Dump wiederherstellen.

```bash
kysera db restore <file>
```

**Optionen:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Beispiele:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Datenbankschema inspizieren und TypeScript-Typen generieren.

```bash
kysera db introspect [table]
```

**Optionen:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Beispiele:**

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

Interaktive Datenbankkonsole (REPL).

```bash
kysera db console
```

**Optionen:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Destruktive Anweisungen (DROP, DELETE, TRUNCATE, ...) fordern vor der Ausführung eine Bestätigung an – `--force` überspringt die Abfrage, was erforderlich ist, wenn eine Anweisung über `-e` in einem Skript übergeben wird.

**Konsolenbefehle:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Beispiele:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Struktur von Seed-Dateien {#seed-file-structure}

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

Der Runner stellt `SeedContext` mit `dryRun`, `verbose`, `factory` und `logger` bereit. Ein CLI-Dry-Run listet die ausgewählten Dateien auf, ohne deren Seed-Funktionen auszuführen. Dieses Beispiel schützt auch direkte Aufrufe, die `dryRun: true` übergeben.

## Best Practices {#best-practices}

### 1. Transaktionen für Seeds verwenden {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Seed-Dateien ordnen {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Backup vor dem Zurücksetzen erstellen {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
