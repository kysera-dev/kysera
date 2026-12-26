---
title: db
description: Database utility commands
---

# kysera db {#kysera-db}

Database management utilities.

## Commands {#commands}

| Command      | Description                          |
| ------------ | ------------------------------------ |
| `seed`       | Run database seeders                 |
| `reset`      | Drop all tables and re-run migrations |
| `tables`     | List database tables                 |
| `dump`       | Export database schema and data |
| `restore`    | Restore database from dump      |
| `introspect` | Analyze database schema         |
| `console`    | Interactive database console    |

### seed {#seed}

Run database seeders.

```bash
kysera db seed
```

**Options:**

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

**Examples:**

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

With `--fresh` the CLI clears tables **before** entering the seed transaction. `--transaction` covers the seed functions only. Use `--fresh` only on a disposable database. Even a single `--file` does not restrict cleanup to that file’s target tables.

### reset {#reset}

Reset the database: **drops every table** (CASCADE), then re-runs all migrations.

```bash
kysera db reset
```

:::danger{title="Destructive"}
This is not a truncate — all tables and their data are dropped, and the schema is rebuilt from migrations. There is no way to exclude tables. Take a backup first (`kysera db dump -o backup.sql`).
:::

**Options:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

List database tables.

```bash
kysera db tables
```

**Options:**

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

Export database schema and data.

```bash
kysera db dump
```

**Options:**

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

**Examples:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Restore database from dump.

```bash
kysera db restore <file>
```

**Options:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Examples:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Introspect database schema and generate TypeScript types.

```bash
kysera db introspect [table]
```

**Options:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Examples:**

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

Interactive database console (REPL).

```bash
kysera db console
```

**Options:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Destructive statements (DROP, DELETE, TRUNCATE, ...) prompt for confirmation before running — `--force` skips the prompt, which is what you need when piping a statement through `-e` in a script.

**Console Commands:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Examples:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Seed File Structure {#seed-file-structure}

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

The runner supplies `SeedContext` with `dryRun`, `verbose`, `factory` and `logger`. A CLI dry run lists the selected files without executing their seed functions. This example also guards direct calls that pass `dryRun: true`.

## Best Practices {#best-practices}

### 1. Use Transactions for Seeds {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Order Seed Files {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Backup Before Reset {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
