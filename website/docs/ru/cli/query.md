---
title: "query"
description: "Утилиты и инструменты для запросов к базе данных"
slug: "/ru/docs/cli/query"
locale: "ru"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Утилиты запросов к базе данных для выборок по временным меткам, работы с мягко удалёнными записями и анализа запросов.

## Команды {#commands}

| Команда        | Описание                                         |
| -------------- | ------------------------------------------------ |
| `by-timestamp` | Запрос записей по диапазонам временных меток     |
| `soft-deleted` | Управление мягко удалёнными записями             |
| `analyze`      | Анализ производительности запросов                 |
| `explain`      | Отображение плана выполнения запроса             |

## by-timestamp {#by-timestamp}

Запрос записей по временным меткам с гибкими диапазонами дат.

```bash
kysera query by-timestamp [options]
```

### Параметры {#options}

| Параметр              | Описание                                                 |
| --------------------- | -------------------------------------------------------- |
| `-t, --table <name>`  | Имя таблицы для запроса (обязательно)                    |
| `-c, --column <name>` | Имя столбца временной метки (по умолчанию: created_at)   |
| `--from <date>`       | Начальная дата (формат ISO)                              |
| `--to <date>`         | Конечная дата (формат ISO)                               |
| `--last <duration>`   | За последние N часов/дней/недель/месяцев (например, 24h, 7d, 2w, 1m) |
| `--order <dir>`       | Порядок сортировки: asc или desc (по умолчанию: desc)    |
| `-l, --limit <n>`     | Ограничить количество результатов (по умолчанию: 100)    |
| `--json`              | Вывести в формате JSON                                   |
| `--config <path>`     | Путь к файлу конфигурации                                |

### Формат длительности {#duration-format}

Параметр `--last` принимает следующие форматы:

- `Nh` — последние N часов (например, `24h`)
- `Nd` — последние N дней (например, `7d`)
- `Nw` — последние N недель (например, `2w`)
- `Nm` — последние N месяцев (например, `1m`)

### Примеры {#examples}

```bash
# Query users created in the last 24 hours
kysera query by-timestamp --table users --last 24h

# Query orders from last 7 days
kysera query by-timestamp --table orders --last 7d

# Query with specific date range
kysera query by-timestamp --table posts \
  --from "2025-01-01" \
  --to "2025-01-31"

# Query by updated_at column
kysera query by-timestamp --table products \
  --column updated_at \
  --last 1w

# Query oldest first
kysera query by-timestamp --table logs --last 24h --order asc

# Output as JSON
kysera query by-timestamp --table events --last 1h --json
```

### Вывод {#output}

Результаты отображаются в отформатированной таблице со всеми столбцами запрашиваемой таблицы. Значения NULL показаны серым цветом, даты отформатированы как строки ISO.

## soft-deleted {#soft-deleted}

Управление мягко удалёнными записями в таблицах с помощью плагина @kysera/soft-delete.

```bash
kysera query soft-deleted [options]
```

### Параметры {#options-1}

| Параметр              | Описание                                                |
| --------------------- | ------------------------------------------------------- |
| `-t, --table <name>`  | Имя таблицы для запроса (обязательно)                   |
| `-c, --column <name>` | Имя столбца мягкого удаления (по умолчанию: deleted_at) |
| `-r, --restore <id>`  | Восстановить мягко удалённую запись по ID               |
| `--purge`             | Безвозвратно удалить все мягко удалённые записи         |
| `--force`             | Пропустить подтверждение при безвозвратном удалении     |
| `-l, --limit <n>`     | Ограничить количество результатов (по умолчанию: 100)   |
| `--json`              | Вывести в формате JSON                                  |
| `--config <path>`     | Путь к файлу конфигурации                               |
| `-s, --schema <name>` | Имя схемы PostgreSQL (по умолчанию: public)             |

### Примеры {#examples-1}

```bash
# List soft-deleted users
kysera query soft-deleted -t users

# List soft-deleted records with custom column
kysera query soft-deleted -t users -c deleted_at

# Restore a specific record
kysera query soft-deleted -t users --restore 123

# Purge all soft-deleted records (with confirmation)
kysera query soft-deleted -t users --purge

# Purge without confirmation
kysera query soft-deleted -t users --purge --force
```

## analyze {#analyze}

Анализ производительности запросов и выявление возможностей для оптимизации.

```bash
kysera query analyze [options]
```

Запрос передаётся через `-q/--query` или считывается из файла с помощью `-f/--file` — позиционного аргумента нет.

### Параметры {#options-2}

| Параметр                 | Описание                                               |
| ------------------------ | ------------------------------------------------------ |
| `-q, --query <sql>`      | SQL-запрос для анализа                                 |
| `-f, --file <path>`      | Прочитать запрос из файла                              |
| `--format <type>`        | Формат вывода: simple, detailed, json (по умолчанию: simple) |
| `-i, --show-indexes`     | Показать информацию об использовании индексов          |
| `-s, --show-statistics`  | Показать статистику таблицы                            |
| `--suggestions`          | Показать рекомендации по оптимизации (по умолчанию: true) |
| `-b, --benchmark <n>`    | Выполнить бенчмарк запроса N раз (по умолчанию: 1)     |
| `--json`                 | Вывести результаты в формате JSON (то же, что `--format json`) |
| `-c, --config <path>`    | Путь к файлу конфигурации                              |

### Примеры {#examples-2}

```bash
# Analyze a SELECT query
kysera query analyze -q "SELECT * FROM users WHERE status = 'active'"

# Analyze a query stored in a file
kysera query analyze -f ./queries/dashboard.sql

# Detailed report with index usage and statistics
kysera query analyze -q "SELECT * FROM orders" --format detailed -i -s

# Benchmark the query 10 times
kysera query analyze -q "SELECT * FROM users" -b 10

# Machine-readable output
kysera query analyze -q "SELECT * FROM users" --format json
```

### Вывод {#output-1}

Анализ включает:

- Определение типа запроса
- Ссылки на таблицы
- Рекомендации по использованию индексов
- Потенциальные проблемы производительности
- Предложения по оптимизации

## explain {#explain}

Показать план выполнения запроса из базы данных.

```bash
kysera query explain [options]
```

Как и в `analyze`, запрос передаётся через `-q/--query` или `-f/--file` — позиционного аргумента нет.

### Параметры {#options-3}

| Параметр              | Описание                                                  |
| --------------------- | --------------------------------------------------------- |
| `-q, --query <sql>`   | SQL-запрос для объяснения плана                           |
| `-f, --file <path>`   | Прочитать запрос из файла                                 |
| `-a, --analyze`       | Выполнить запрос и показать фактическое время (EXPLAIN ANALYZE) |
| `-v, --verbose`       | Показать подробный вывод                                  |
| `--format <type>`     | Формат вывода: text, json, tree, yaml (по умолчанию: text) |
| `--buffers`           | Показать использование буферов (PostgreSQL)               |
| `--costs`             | Показать оценки стоимости (по умолчанию: true)            |
| `--timing`            | Показать информацию о времени выполнения (по умолчанию: true) |
| `--summary`           | Показать итоговую сводку в конце (по умолчанию: true)     |
| `--json`              | Вывести результаты в формате JSON (то же, что `--format json`) |
| `-c, --config <path>` | Путь к файлу конфигурации                                 |
| `-s, --schema <name>` | Имя схемы PostgreSQL (по умолчанию: public)               |

### Примеры {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Планы выполнения для конкретных СУБД {#database-specific-plans}

**PostgreSQL:**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL:**

```
EXPLAIN <query>
```

**SQLite:**

```
EXPLAIN QUERY PLAN <query>
```

## Сценарии использования {#use-cases}

### Аудит недавней активности {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Управление мягким удалением {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Диагностика производительности {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Конфигурация {#configuration}

Команды запросов используют конфигурацию базы данных из файла `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Смотрите также {#see-also}

- [Команды отладки](/ru/docs/cli/debug) — отладка и профилирование запросов
- [@kysera/soft-delete](/ru/docs/plugins/soft-delete) — плагин мягкого удаления
- [Руководство по пагинации](/ru/docs/guides/pagination) — курсорная и offset-пагинация
