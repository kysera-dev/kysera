---
title: "db"
description: "Команды утилит для работы с базой данных"
slug: "/ru/docs/cli/db"
locale: "ru"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

Утилиты для управления базой данных.

## Команды {#commands}

| Команда      | Описание                                            |
| ------------ | --------------------------------------------------- |
| `seed`       | Запуск сидеров базы данных                          |
| `reset`      | Удаление всех таблиц и повторный запуск миграций    |
| `tables`     | Список таблиц базы данных                           |
| `dump`       | Экспорт схемы и данных базы данных                  |
| `restore`    | Восстановление базы данных из дампа                 |
| `introspect` | Анализ схемы базы данных                            |
| `console`    | Интерактивная консоль базы данных                   |

### seed {#seed}

Запускает сидеры базы данных.

```bash
kysera db seed
```

**Параметры:**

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

**Примеры:**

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

При указании `--fresh` CLI очищает таблицы **до** начала транзакции сидирования. `--transaction` охватывает только сами функции сидеров. Используйте `--fresh` только на одноразовой (тестовой) базе данных. Даже указание одного `--file` не ограничивает очистку целевыми таблицами этого файла.

### reset {#reset}

Сбрасывает базу данных: **удаляет все таблицы** (CASCADE), затем повторно запускает все миграции.

```bash
kysera db reset
```

:::danger{title="Деструктивная операция"}
Это не очистка (truncate) — все таблицы и их данные удаляются, а схема перестраивается из миграций. Исключить отдельные таблицы невозможно. Сначала сделайте резервную копию (`kysera db dump -o backup.sql`).
:::

**Параметры:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

Выводит список таблиц базы данных.

```bash
kysera db tables
```

**Параметры:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Вывод:**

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

Экспортирует схему и данные базы данных.

```bash
kysera db dump
```

**Параметры:**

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

**Примеры:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

Восстанавливает базу данных из дампа.

```bash
kysera db restore <file>
```

**Параметры:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**Примеры:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

Анализирует схему базы данных и генерирует типы TypeScript.

```bash
kysera db introspect [table]
```

**Параметры:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**Примеры:**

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

Интерактивная консоль базы данных (REPL).

```bash
kysera db console
```

**Параметры:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

Деструктивные инструкции (DROP, DELETE, TRUNCATE и т. д.) перед выполнением запрашивают подтверждение — флаг `--force` отключает этот запрос, что необходимо при передаче инструкции через `-e` в скриптах.

**Команды консоли:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**Примеры:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Структура файла сидера {#seed-file-structure}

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

Исполнитель передаёт `SeedContext` со свойствами `dryRun`, `verbose`, `factory` и `logger`. Пробный запуск (dry run) в CLI выводит список выбранных файлов без выполнения их функций сидирования. Этот пример также защищает от выполнения при прямых вызовах с передачей `dryRun: true`.

## Лучшие практики {#best-practices}

### 1. Используйте транзакции для сидеров {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. Упорядочивайте файлы сидеров {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. Создавайте резервную копию перед сбросом {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
