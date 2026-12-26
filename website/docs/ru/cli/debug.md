---
title: "debug"
description: "Инструменты отладки и анализа производительности"
slug: "/ru/docs/cli/debug"
locale: "ru"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Инструменты для отладки и анализа производительности SQL-запросов и операций с базой данных.

:::warning{title="Передавайте запросы через --query, а не -q"}
Короткий флаг `-q` перехватывается глобальным флагом тихого режима, поэтому команда `kysera debug profile -q "SELECT 1"` завершается ошибкой «too many arguments». Всегда используйте полную форму `--query` (как показано в примерах ниже).
:::

## Команды {#commands}

| Команда           | Описание                                                   |
| ----------------- | ---------------------------------------------------------- |
| `sql`             | Мониторинг и отладка SQL-запросов в реальном времени       |
| `profile`         | Профилирование запросов и анализ производительности        |
| `errors`          | Анализ ошибок и диагностика                                |
| `circuit-breaker` | Состояние и управление circuit breaker                     |
| `analyzer`        | Анализатор паттернов запросов                              |

## sql {#sql}

Мониторинг и отладка SQL-запросов в реальном времени.

```bash
kysera debug sql [options]
```

### Параметры {#options}

| Параметр                    | Описание                                                                 |
| --------------------------- | ------------------------------------------------------------------------ |
| `-w, --watch`               | Режим наблюдения — мониторинг запросов в реальном времени                |
| `-f, --filter <pattern>`    | Фильтрация запросов по шаблону (регулярное выражение)                    |
| `-h, --highlight <keyword>` | Подсветка заданных ключевых слов                                         |
| `--show-params`             | Показывать параметры запросов                                            |
| `--show-duration`           | Показывать время выполнения запросов                                     |
| `-l, --limit <n>`           | Ограничить количество отображаемых запросов (по умолчанию: 50)           |
| `-c, --config <path>`       | Путь к файлу конфигурации                                                |

### Примеры {#examples}

```bash
# Watch queries in real-time
kysera debug sql --watch

# Watch with duration display
kysera debug sql --watch --show-duration

# Filter queries by pattern
kysera debug sql --watch --filter "SELECT.*users"

# Highlight specific keywords
kysera debug sql --watch --highlight "JOIN"

# Show query parameters
kysera debug sql --watch --show-params

# Analyze recent queries from logs
kysera debug sql --limit 100
```

### Вывод {#output}

В режиме наблюдения для каждого запроса отображаются:

- Временная метка
- Идентификатор запроса и статус (✓ успех / ✗ ошибка)
- Длительность выполнения (при использовании `--show-duration`)
- Количество строк
- SQL-код с подсветкой синтаксиса
- Параметры запроса (при использовании `--show-params`)

Команда также выводит сводную статистику:

- Наиболее частые паттерны запросов
- Медленные запросы (>1с)
- Запросы, завершившиеся с ошибкой
- Доля успешных запросов, средняя длительность, процентиль P95

## profile {#profile}

Профилирование запросов и анализ производительности со статистическими метриками.

```bash
kysera debug profile [options]
```

### Параметры {#options-1}

| Параметр                 | Описание                                               |
| ------------------------ | ------------------------------------------------------ |
| `-q, --query <sql>`      | SQL-запрос для профилирования                          |
| `-t, --table <name>`     | Профилировать запросы к указанной таблице              |
| `-o, --operation <type>` | Тип операции: select, insert, update, delete           |
| `-i, --iterations <n>`   | Количество итераций (по умолчанию: 100)                |
| `-w, --warmup <n>`       | Количество прогревочных прогонов (по умолчанию: 10)    |
| `--show-plan`            | Показать план выполнения запроса                       |
| `--compare <query>`      | Сравнить с другим запросом                             |
| `--json`                 | Вывести результат в формате JSON                       |
| `-c, --config <path>`    | Путь к файлу конфигурации                              |

### Примеры {#examples-1}

```bash
# Profile a specific query
kysera debug profile --query "SELECT * FROM users WHERE status = 'active'"

# Profile table operations
kysera debug profile --table users --operation select

# Profile with execution plan
kysera debug profile --query "SELECT * FROM orders" --show-plan

# Compare two queries
kysera debug profile \
  --query "SELECT * FROM users WHERE id = 1" \
  --compare "SELECT * FROM users WHERE email = 'test@example.com'"

# Custom iterations
kysera debug profile --query "SELECT 1" --iterations 1000 --warmup 50
```

### Вывод {#output-1}

Результаты профилирования включают:

**Метрики производительности:**

- Средняя длительность
- Минимальная и максимальная длительность
- Процентили P50 (медиана), P95, P99
- Стандартное отклонение

**Распределение времени отклика:**

- Гистограмма распределения времени выполнения

**План выполнения** (при использовании `--show-plan`):

- PostgreSQL: вывод `EXPLAIN ANALYZE`
- MySQL: вывод `EXPLAIN`
- SQLite: вывод `EXPLAIN QUERY PLAN`

**Анализ:**

- Оценка производительности (Excellent/Good/Moderate/Poor)
- Оценка стабильности на основе стандартного отклонения

## errors {#errors}

Анализ ошибок и диагностика.

```bash
kysera debug errors [options]
```

### Параметры {#options-2}

| Параметр                 | Описание                                                               |
| ------------------------ | ---------------------------------------------------------------------- |
| `-s, --since <datetime>` | Показывать ошибки начиная с указанной даты и времени (ISO 8601)        |
| `--until <datetime>`     | Показывать ошибки до указанной даты и времени (ISO 8601)               |
| `-l, --limit <n>`        | Ограничить количество результатов (по умолчанию: 100)                  |
| `-p, --pattern <regex>`  | Фильтровать ошибки по шаблону                                          |
| `-g, --group-by <field>` | Группировать по: error, table, operation, user (по умолчанию: error)   |
| `--show-queries`         | Показывать запросы, завершившиеся ошибкой                              |
| `--json`                 | Вывести результат в формате JSON                                       |
| `-c, --config <path>`    | Путь к файлу конфигурации                                              |

### Примеры {#examples-2}

```bash
# Show recent errors
kysera debug errors

# Show errors in a time window
kysera debug errors --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by pattern and show the failing queries
kysera debug errors --pattern "unique" --show-queries

# Group errors by table
kysera debug errors --group-by table
```

## circuit-breaker {#circuit-breaker}

Состояние и управление circuit breaker.

```bash
kysera debug circuit-breaker [options]
```

### Параметры {#options-3}

| Параметр               | Описание                                                        |
| ---------------------- | --------------------------------------------------------------- |
| `-a, --action <type>`  | Действие: status, reset, open, close (по умолчанию: status)     |
| `-s, --service <name>` | Имя сервиса: database, cache, api                               |
| `-w, --watch`          | Режим наблюдения — мониторинг в реальном времени                |
| `--force`              | Подтвердить сброс без интерактивного запроса                    |
| `--json`               | Вывести результат в формате JSON                                |
| `-c, --config <path>`  | Путь к файлу конфигурации                                       |

### Примеры {#examples-3}

```bash
# Check circuit breaker status
kysera debug circuit-breaker --action status

# Check specific service
kysera debug circuit-breaker --service database

# Reset circuit breaker
kysera debug circuit-breaker --action reset

# Manually open circuit breaker
kysera debug circuit-breaker --action open --service database

# Close circuit breaker
kysera debug circuit-breaker --action close --service database

# Watch mode - real-time monitoring
kysera debug circuit-breaker --watch

# Configure threshold and timeout
kysera debug circuit-breaker --threshold 10 --timeout 60000
```

### Состояния circuit breaker {#circuit-breaker-states}

| Состояние   | Описание                                                 |
| ----------- | -------------------------------------------------------- |
| `CLOSED`    | Нормальная работа, запросы проходят как обычно           |
| `OPEN`      | Цепь разомкнута, запросы немедленно отклоняются          |
| `HALF_OPEN` | Проверка восстановления работоспособности сервиса        |

Для сброса в неинтерактивном режиме или режиме JSON требуется явно указать `--force`. Чтение и запись используют ту же базу данных из `--config`; изменяются только выбранные сервисы. Успешное выполнение сообщается после завершения сохранения. Отсутствующее состояние отображается как пустое наблюдение, а ошибки подключения или записи завершают команду с ошибкой вместо подстановки фиктивных значений по умолчанию.

Флаг `--watch` запускает интерактивный просмотр состояния. Он повторно считывает выбранную базу данных через одну секунду после завершения каждого обновления, поэтому запросы никогда не накладываются друг на друга, а медленное или неудачное чтение не может отобразиться как свежий исправный снимок. Сигналы Ctrl+C или SIGTERM останавливают просмотр после корректного завершения текущего чтения. Для автоматизации с JSON используйте отдельные снимки `--json`; одновременное использование JSON или операции изменения с `--watch` отклоняется ещё до подключения. Пороги ошибок и интервалы повторных попыток считываются из сохранённого состояния среды выполнения; эта команда их не настраивает.

## analyzer {#analyzer}

Анализатор запросов для поиска возможностей оптимизации, анализа использования индексов и оценки производительности.

```bash
kysera debug analyzer [options]
```

### Параметры {#options-4}

| Параметр              | Описание                                                       |
| --------------------- | -------------------------------------------------------------- |
| `-q, --query <sql>`   | SQL-запрос для анализа                                         |
| `-t, --table <name>`  | Анализировать запросы для указанной таблицы                    |
| `-e, --explain`       | Показать план выполнения                                       |
| `-s, --suggestions`   | Показать рекомендации по оптимизации (по умолчанию: true)      |
| `-i, --indexes`       | Анализировать использование индексов                           |
| `--statistics`        | Показать статистику таблицы                                    |
| `--json`              | Вывести результат в формате JSON                               |
| `-c, --config <path>` | Путь к файлу конфигурации                                      |

### Примеры {#examples-4}

```bash
# Analyze a specific query
kysera debug analyzer --query "SELECT * FROM users WHERE email = 'test@example.com'"

# Analyze with execution plan
kysera debug analyzer --query "SELECT * FROM orders" --explain

# Analyze table indexes
kysera debug analyzer --table users --indexes

# Show table statistics
kysera debug analyzer --table orders --statistics

# Get optimization suggestions
kysera debug analyzer --query "SELECT * FROM users" --suggestions

# Full analysis with all features
kysera debug analyzer --table users --indexes --statistics --suggestions

# Output as JSON
kysera debug analyzer --table users --json
```

### Вывод {#output-2}

**Анализ запроса:**

- Оценочная стоимость и количество строк
- Рекомендации по индексам
- Обнаружение отсутствующих индексов
- Оценка сложности запроса

**Анализ индексов (при использовании `--indexes`):**

- Статистика использования индексов
- Неиспользуемые индексы
- Дублирующиеся индексы
- Рекомендуемые индексы

**Статистика таблицы (при использовании `--statistics`):**

- Количество строк
- Размер таблицы
- Размер индексов
- Средний размер строки

## Конфигурация {#configuration}

Команды отладки используют конфигурацию базы данных из файла `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Требования {#requirements}

Для некоторых функций отладки требуется дополнительная настройка:

### Таблица логирования запросов {#query-logging-table}

Для команды `debug sql` без режима наблюдения:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Плагин Kysera Debug {#kysera-debug-plugin}

Для автоматического логирования запросов оберните вашу базу данных с помощью `withDebug` из `@kysera/debug`:

```typescript
import { withDebug } from '@kysera/debug'

const db = withDebug(baseDb, {
  logQuery: true, // Log every query (default: true)
  logParams: false, // Include bound parameters
  slowQueryThreshold: 1000, // ms; slower queries are flagged
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms): ${sql}`)
  },
  maxMetrics: 1000 // Metrics buffer size
})
```

Также можно передать собственный `logger`, чтобы направлять вывод в вашу систему логирования.

## См. также {#see-also}

- [Команды health](/ru/docs/cli/health) — мониторинг состояния базы данных
- [@kysera/debug](/ru/docs/api/debug) — API плагина отладки
- [@kysera/infra](/ru/docs/api/infra) — circuit breaker и отказоустойчивость
