---
title: "query"
description: "Утиліти та інструменти для роботи з запитами до бази даних"
slug: "/uk/docs/cli/query"
locale: "uk"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Утиліти для виконання запитів до бази даних за часовими мітками, керування м'яко видаленими записами та аналізу запитів.

## Команди {#commands}

| Команда        | Опис                                              |
| -------------- | ------------------------------------------------- |
| `by-timestamp` | Вибірка записів за діапазонами часових міток      |
| `soft-deleted` | Керування м'яко видаленими записами               |
| `analyze`      | Аналіз продуктивності запитів                     |
| `explain`      | Відображення плану виконання запиту               |

## by-timestamp {#by-timestamp}

Вибірка записів за часовими мітками з гнучкими діапазонами дат.

```bash
kysera query by-timestamp [options]
```

### Параметри {#options}

| Параметр              | Опис                                                               |
| --------------------- | ------------------------------------------------------------------ |
| `-t, --table <name>`  | Назва таблиці для запиту (обов'язковий)                            |
| `-c, --column <name>` | Назва стовпця часової мітки (за замовчуванням: created_at)         |
| `--from <date>`       | Початкова дата (формат ISO)                                        |
| `--to <date>`         | Кінцева дата (формат ISO)                                          |
| `--last <duration>`   | Останні N годин/днів/тижнів/місяців (наприклад, 24h, 7d, 2w, 1m)   |
| `--order <dir>`       | Порядок сортування: asc або desc (за замовчуванням: desc)          |
| `-l, --limit <n>`     | Обмеження кількості результатів (за замовчуванням: 100)            |
| `--json`              | Вивести у форматі JSON                                             |
| `--config <path>`     | Шлях до файлу конфігурації                                         |

### Формат тривалості {#duration-format}

Параметр `--last` приймає такі формати:

- `Nh` - Останні N годин (наприклад, `24h`)
- `Nd` - Останні N днів (наприклад, `7d`)
- `Nw` - Останні N тижнів (наприклад, `2w`)
- `Nm` - Останні N місяців (наприклад, `1m`)

### Приклади {#examples}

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

### Вивід {#output}

Результати відображаються у відформатованій таблиці з усіма стовпцями запитаної таблиці. Значення NULL показуються сірим кольором, а дати форматуються як рядки ISO.

## soft-deleted {#soft-deleted}

Керування м'яко видаленими записами в таблицях за допомогою плагіна @kysera/soft-delete.

```bash
kysera query soft-deleted [options]
```

### Параметри {#options-1}

| Параметр              | Опис                                                              |
| --------------------- | ----------------------------------------------------------------- |
| `-t, --table <name>`  | Назва таблиці для запиту (обов'язковий)                           |
| `-c, --column <name>` | Назва стовпця м'якого видалення (за замовчуванням: deleted_at)    |
| `-r, --restore <id>`  | Відновити м'яко видалений запис за ID                             |
| `--purge`             | Остаточно видалити всі м'яко видалені записи                      |
| `--force`             | Пропустити підтвердження для остаточного видалення                |
| `-l, --limit <n>`     | Обмеження кількості результатів (за замовчуванням: 100)           |
| `--json`              | Вивести у форматі JSON                                            |
| `--config <path>`     | Шлях до файлу конфігурації                                        |
| `-s, --schema <name>` | Назва схеми PostgreSQL (за замовчуванням: public)                 |

### Приклади {#examples-1}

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

Аналіз продуктивності запитів і виявлення можливостей для оптимізації.

```bash
kysera query analyze [options]
```

Запит передається через `-q/--query` або зчитується з файлу через `-f/--file` — позиційного аргументу немає.

### Параметри {#options-2}

| Параметр                | Опис                                                            |
| ----------------------- | --------------------------------------------------------------- |
| `-q, --query <sql>`     | SQL-запит для аналізу                                           |
| `-f, --file <path>`     | Прочитати запит із файлу                                        |
| `--format <type>`       | Формат виводу: simple, detailed, json (за замовчуванням: simple)|
| `-i, --show-indexes`    | Показати інформацію про використання індексів                   |
| `-s, --show-statistics` | Показати статистику таблиць                                     |
| `--suggestions`         | Показати рекомендації з оптимізації (за замовчуванням: true)    |
| `-b, --benchmark <n>`   | Виконати бенчмарк запиту N разів (за замовчуванням: 1)          |
| `--json`                | Вивести результати у форматі JSON (те саме, що `--format json`) |
| `-c, --config <path>`   | Шлях до файлу конфігурації                                      |

### Приклади {#examples-2}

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

### Вивід {#output-1}

Аналіз включає:

- Визначення типу запиту
- Посилання на таблиці
- Рекомендації щодо використання індексів
- Потенційні проблеми продуктивності
- Поради з оптимізації

## explain {#explain}

Відображення плану виконання запиту з бази даних.

```bash
kysera query explain [options]
```

Як і в `analyze`, запит передається через `-q/--query` або `-f/--file` — позиційного аргументу немає.

### Параметри {#options-3}

| Параметр              | Опис                                                              |
| --------------------- | ----------------------------------------------------------------- |
| `-q, --query <sql>`   | SQL-запит для побудови плану виконання                            |
| `-f, --file <path>`   | Прочитати запит із файлу                                          |
| `-a, --analyze`       | Виконати запит і показати фактичний час (EXPLAIN ANALYZE)         |
| `-v, --verbose`       | Показати детальний вивід                                          |
| `--format <type>`     | Формат виводу: text, json, tree, yaml (за замовчуванням: text)    |
| `--buffers`           | Показати використання буферів (PostgreSQL)                        |
| `--costs`             | Показати оцінки вартості (за замовчуванням: true)                 |
| `--timing`            | Показати інформацію про таймінги (за замовчуванням: true)         |
| `--summary`           | Показати підсумок наприкінці (за замовчуванням: true)             |
| `--json`              | Вивести результати у форматі JSON (те саме, що `--format json`)   |
| `-c, --config <path>` | Шлях до файлу конфігурації                                        |
| `-s, --schema <name>` | Назва схеми PostgreSQL (за замовчуванням: public)                 |

### Приклади {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Плани виконання для конкретних СУБД {#database-specific-plans}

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

## Сценарії використання {#use-cases}

### Аудит нещодавньої активності {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Керування м'яким видаленням {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Діагностика проблем продуктивності {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Конфігурація {#configuration}

Команди запитів використовують конфігурацію бази даних із файлу `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Див. також {#see-also}

- [Команди налагодження](/uk/docs/cli/debug) - Налагодження та профілювання запитів
- [@kysera/soft-delete](/uk/docs/plugins/soft-delete) - Плагін м'якого видалення
- [Посібник із пагінації](/uk/docs/guides/pagination) - Курсорна пагінація та пагінація зі зміщенням
