---
title: "debug"
description: "Інструменти налагодження та аналізу продуктивності"
slug: "/uk/docs/cli/debug"
locale: "uk"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Інструменти налагодження та аналізу продуктивності для SQL-запитів і операцій із базою даних.

:::warning{title="Передавайте запити через --query, а не -q"}
Короткий прапорець `-q` перехоплюється глобальним прапорцем тихого режиму, тому команда `kysera debug profile -q "SELECT 1"` завершується з помилкою "too many arguments". Завжди використовуйте повну форму `--query` (як у прикладах нижче).
:::

## Команди {#commands}

| Команда           | Опис                                                  |
| ----------------- | ----------------------------------------------------- |
| `sql`             | Моніторинг і налагодження SQL-запитів у реальному часі |
| `profile`         | Профілювання запитів і аналіз продуктивності          |
| `errors`          | Аналіз помилок і діагностика                          |
| `circuit-breaker` | Стан і керування автоматичним вимикачем               |
| `analyzer`        | Аналізатор патернів запитів                           |

## sql {#sql}

Моніторинг і налагодження SQL-запитів у реальному часі.

```bash
kysera debug sql [options]
```

### Параметри {#options}

| Параметр                    | Опис                                                         |
| --------------------------- | ------------------------------------------------------------ |
| `-w, --watch`               | Режим спостереження — моніторинг запитів у реальному часі    |
| `-f, --filter <pattern>`    | Фільтрування запитів за шаблоном (regex)                     |
| `-h, --highlight <keyword>` | Підсвічування певних ключових слів                           |
| `--show-params`             | Показувати параметри запиту                                  |
| `--show-duration`           | Показувати час виконання запиту                              |
| `-l, --limit <n>`           | Обмежити кількість показаних запитів (за замовчуванням: 50)  |
| `-c, --config <path>`       | Шлях до файлу конфігурації                                   |

### Приклади {#examples}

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

### Вивід {#output}

У режимі спостереження кожен запит відображається з такими даними:

- Позначка часу
- ID запиту та статус (✓ success / ✗ error)
- Тривалість (якщо вказано `--show-duration`)
- Кількість рядків
- SQL із підсвічуванням синтаксису
- Параметри (якщо вказано `--show-params`)

Команда також надає зведену статистику:

- Найпопулярніші патерни запитів за частотою
- Повільні запити (>1с)
- Невдалі запити з помилками
- Частка успішних виконань, середня тривалість, тривалість P95

## profile {#profile}

Профілювання запитів і аналіз продуктивності зі статистичними метриками.

```bash
kysera debug profile [options]
```

### Параметри {#options-1}

| Параметр                 | Опис                                                       |
| ------------------------ | ---------------------------------------------------------- |
| `-q, --query <sql>`      | SQL-запит для профілювання                                 |
| `-t, --table <name>`     | Профілювання запитів для конкретної таблиці                |
| `-o, --operation <type>` | Тип операції: select, insert, update, delete               |
| `-i, --iterations <n>`   | Кількість ітерацій (за замовчуванням: 100)                 |
| `-w, --warmup <n>`       | Кількість прогрівальних запусків (за замовчуванням: 10)    |
| `--show-plan`            | Показувати план виконання запиту                           |
| `--compare <query>`      | Порівняти з іншим запитом                                  |
| `--json`                 | Вивід у форматі JSON                                       |
| `-c, --config <path>`    | Шлях до файлу конфігурації                                 |

### Приклади {#examples-1}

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

### Вивід {#output-1}

Результати профілювання містять:

**Метрики продуктивності:**

- Середня тривалість
- Мінімальна/максимальна тривалість
- Перцентилі P50 (медіана), P95, P99
- Стандартне відхилення

**Розподіл часу відповіді:**

- Гістограма розподілу часу виконання

**План виконання** (з `--show-plan`):

- PostgreSQL: вивід EXPLAIN ANALYZE
- MySQL: вивід EXPLAIN
- SQLite: вивід EXPLAIN QUERY PLAN

**Аналіз:**

- Оцінка продуктивності (Excellent/Good/Moderate/Poor)
- Оцінка стабільності на основі стандартного відхилення

## errors {#errors}

Аналіз помилок і діагностика.

```bash
kysera debug errors [options]
```

### Параметри {#options-2}

| Параметр                 | Опис                                                                    |
| ------------------------ | ----------------------------------------------------------------------- |
| `-s, --since <datetime>` | Показувати помилки починаючи з дати й часу (ISO 8601)                   |
| `--until <datetime>`     | Показувати помилки до дати й часу (ISO 8601)                            |
| `-l, --limit <n>`        | Обмежити кількість результатів (за замовчуванням: 100)                  |
| `-p, --pattern <regex>`  | Фільтрувати помилки за шаблоном                                         |
| `-g, --group-by <field>` | Групування за: error, table, operation, user (за замовчуванням: error)  |
| `--show-queries`         | Показувати запити, що завершилися помилкою                              |
| `--json`                 | Вивід у форматі JSON                                                    |
| `-c, --config <path>`    | Шлях до файлу конфігурації                                              |

### Приклади {#examples-2}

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

Стан і керування автоматичним вимикачем (circuit breaker).

```bash
kysera debug circuit-breaker [options]
```

### Параметри {#options-3}

| Параметр               | Опис                                                           |
| ---------------------- | -------------------------------------------------------------- |
| `-a, --action <type>`  | Дія: status, reset, open, close (за замовчуванням: status)     |
| `-s, --service <name>` | Назва сервісу: database, cache, api                            |
| `-w, --watch`          | Режим спостереження — моніторинг у реальному часі              |
| `--force`              | Підтвердити скидання без запиту підтвердження                  |
| `--json`               | Вивід у форматі JSON                                           |
| `-c, --config <path>`  | Шлях до файлу конфігурації                                     |

### Приклади {#examples-3}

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

### Стани автоматичного вимикача {#circuit-breaker-states}

| Стан        | Опис                                                   |
| ----------- | ------------------------------------------------------ |
| `CLOSED`    | Нормальна робота, запити проходять без перешкод        |
| `OPEN`      | Контур розімкнено, запити миттєво завершуються з помилкою |
| `HALF_OPEN` | Перевірка відновлення роботи сервісу                   |

Скидання вимагає явного прапорця `--force` у неінтерактивному режимі або в режимі JSON. Читання та запис використовують ту саму базу даних із `--config`; змінюються лише вибрані сервіси. Успішне виконання повідомляється після завершення збереження. Відсутній стан фіксується як порожнє спостереження, а помилки підключення чи запису завершують команду з помилкою замість формування фіктивних значень за замовчуванням.

`--watch` — це інтерактивний перегляд стану. Він повторно зчитує вибрану базу даних через одну секунду після кожного завершеного оновлення, тому запити ніколи не накладаються один на одного, а повільне або невдале читання не може відобразитися як свіжий справний знімок. Ctrl+C або SIGTERM зупиняє перегляд після коректного завершення будь-якого активного читання. Автоматизація з JSON використовує окремі знімки `--json`; поєднання JSON або операції зміни з `--watch` відхиляється ще до встановлення з'єднання. Пороги помилок та інтервали повторних спроб зчитуються зі збереженого стану виконання; ця команда їх не налаштовує.

## analyzer {#analyzer}

Аналізатор запитів для виявлення можливостей оптимізації, використання індексів і показників продуктивності.

```bash
kysera debug analyzer [options]
```

### Параметри {#options-4}

| Параметр              | Опис                                                              |
| --------------------- | ----------------------------------------------------------------- |
| `-q, --query <sql>`   | SQL-запит для аналізу                                             |
| `-t, --table <name>`  | Аналізувати запити для конкретної таблиці                         |
| `-e, --explain`       | Показувати план виконання                                         |
| `-s, --suggestions`   | Показувати рекомендації з оптимізації (за замовчуванням: true)    |
| `-i, --indexes`       | Аналізувати використання індексів                                 |
| `--statistics`        | Показувати статистику таблиці                                     |
| `--json`              | Вивід у форматі JSON                                              |
| `-c, --config <path>` | Шлях до файлу конфігурації                                        |

### Приклади {#examples-4}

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

### Вивід {#output-2}

**Аналіз запиту:**

- Оціночна вартість і кількість рядків
- Рекомендації щодо індексів
- Виявлення відсутніх індексів
- Оцінка складності запиту

**Аналіз індексів (з `--indexes`):**

- Статистика використання індексів
- Невикористовувані індекси
- Дубльовані індекси
- Рекомендовані індекси

**Статистика таблиці (з `--statistics`):**

- Кількість рядків
- Розмір таблиці
- Розмір індексів
- Середній розмір рядка

## Конфігурація {#configuration}

Команди налагодження використовують конфігурацію бази даних із `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Вимоги {#requirements}

Деякі функції налагодження потребують додаткового налаштування:

### Таблиця журналювання запитів {#query-logging-table}

Для `debug sql` без режиму спостереження:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Плагін Kysera Debug {#kysera-debug-plugin}

Для автоматичного журналювання запитів обгорніть вашу базу даних функцією `withDebug` із `@kysera/debug`:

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

Також можна передати власний `logger`, щоб спрямовувати вивід у вашу систему журналювання.

## Дивіться також {#see-also}

- [Команди health](/uk/docs/cli/health) - Моніторинг стану бази даних
- [@kysera/debug](/uk/docs/api/debug) - API плагіна налагодження
- [@kysera/infra](/uk/docs/api/infra) - Автоматичний вимикач і відмовостійкість
