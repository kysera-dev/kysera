---
title: "db"
description: "Команди утиліт для роботи з базою даних"
slug: "/uk/docs/cli/db"
locale: "uk"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Утиліти для керування базою даних.

## Команди {#commands}

| Команда      | Опис                                              |
| ------------ | ------------------------------------------------- |
| `seed`       | Запустити сідери бази даних                       |
| `reset`      | Видалити всі таблиці та повторно виконати міграції |
| `tables`     | Вивести список таблиць бази даних                 |
| `dump`       | Експортувати схему та дані бази даних             |
| `restore`    | Відновити базу даних із дампу                     |
| `introspect` | Проаналізувати схему бази даних                   |
| `console`    | Інтерактивна консоль бази даних                   |

### seed {#seed}

Запустити сідери бази даних.

```bash
kysera db seed
```

**Опції:**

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

**Приклади:**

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

З прапорцем `--fresh` CLI очищає таблиці **перед** входом у транзакцію сіду. `--transaction` охоплює лише функції сідів. Використовуйте `--fresh` тільки на тимчасовій базі даних. Навіть передача одного `--file` не обмежує очищення лише цільовими таблицями цього файлу.

### reset {#reset}

Скинути базу даних: **видаляє кожну таблицю** (`CASCADE`), а потім повторно виконує всі міграції.

```bash
kysera db reset
```

:::danger{title="Деструктивна операція"}
Це не очищення через truncate — усі таблиці та їхні дані видаляються, а схема перебудовується з міграцій. Виключити окремі таблиці неможливо. Спершу зробіть резервну копію (`kysera db dump -o backup.sql`).
:::

**Опції:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Вивести список таблиць бази даних.

```bash
kysera db tables
```

**Опції:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Вивід:**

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

Експортувати схему та дані бази даних.

```bash
kysera db dump
```

**Опції:**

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

**Приклади:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Відновити базу даних із дампу.

```bash
kysera db restore <file>
```

**Опції:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Приклади:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Виконати інтроспекцію схеми бази даних і згенерувати типи TypeScript.

```bash
kysera db introspect [table]
```

**Опції:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Приклади:**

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

Інтерактивна консоль бази даних (REPL).

```bash
kysera db console
```

**Опції:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Деструктивні інструкції (DROP, DELETE, TRUNCATE, ...) перед виконанням запитують підтвердження — прапорець `--force` пропускає цей запит, що необхідно під час передачі інструкції через `-e` у скрипті.

**Команди консолі:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Приклади:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Структура файлу сідів {#seed-file-structure}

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

Виконавець передає `SeedContext` із полями `dryRun`, `verbose`, `factory` та `logger`. Пробний запуск (dry run) у CLI виводить вибрані файли без виконання їхніх функцій сідів. Цей приклад також захищає прямі виклики, у які передається `dryRun: true`.

## Найкращі практики {#best-practices}

### 1. Використовуйте транзакції для сідів {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Упорядковуйте файли сідів {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Створюйте резервну копію перед скиданням {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
