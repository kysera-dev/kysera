---
title: "audit"
description: "Журналювання аудиту та відстеження історії змін"
slug: "/uk/docs/cli/audit"
locale: "uk"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Команди журналювання аудиту та відстеження історії для перегляду, керування та аналізу журналів аудиту.

## Команди {#commands}

| Команда   | Опис                                                  |
| --------- | ----------------------------------------------------- |
| `init`    | Згенерувати міграцію, що створює таблицю аудиту       |
| `logs`    | Запитати журнали аудиту з фільтрами                   |
| `history` | Показати хронологію історії сутності                  |
| `restore` | Відновити сутність із журналу аудиту                  |
| `stats`   | Статистика журналу аудиту                             |
| `cleanup` | Очистити старі журнали аудиту                         |
| `compare` | Порівняти версії сутності                             |
| `diff`    | Показати відмінності між версіями                     |

## init {#init}

Генерує міграцію, що створює таблицю журналу аудиту — альтернативу з керуванням схемою замість автоматичного створення таблиці плагіном [@kysera/audit](/uk/docs/plugins/audit) при першому використанні.

```bash
kysera audit init
```

### Параметри {#options}

| Параметр              | Опис                                                                          |
| --------------------- | ----------------------------------------------------------------------------- |
| `--table <name>`      | Назва таблиці аудиту (за замовчуванням: з конфігурації або `audit_logs`)      |
| `--dialect-ddl`       | Згенерувати DDL під діалект замість переносимої схеми плагіна                 |
| `-d, --dir <path>`    | Каталог міграцій (за замовчуванням: з конфігурації)                           |
| `-c, --config <path>` | Шлях до файлу конфігурації                                                    |

### Переносимий DDL проти DDL під конкретний діалект {#portable-vs-dialect-tuned-ddl}

За замовчуванням міграція відповідає **переносимій** схемі, яку плагін створює автоматично: стовпці `TEXT` всюди, JSON-дані зберігаються як серіалізований текст, `changed_at` — як рядок ISO-8601. Це працює однаково в PostgreSQL, MySQL та SQLite.

`--dialect-ddl` жертвує переносимістю заради кращої підтримки запитів у налаштованому діалекті:

| Діалект    | Адаптовані типи                                             | Додатково                                                |
| ---------- | ----------------------------------------------------------- | -------------------------------------------------------- |
| PostgreSQL | Дані `JSONB`, `TIMESTAMPTZ`, первинний ключ `IDENTITY`      | Індекси на `(table_name, entity_id)` та `changed_at`     |
| MySQL      | Дані `JSON`, `DATETIME(3)`, `AUTO_INCREMENT`                | Ті самі індекси                                          |
| SQLite     | Переносимі типи (`TEXT` є нативним типом)                   | Ті самі індекси                                          |

Плагін записує однакові значення в обох випадках (база даних самостійно приводить JSON-рядки та часові мітки ISO), проте міграція, оптимізована під діалект, прив'язана до цього діалекту. Прапор `--dialect-ddl` вимагає наявності `database.dialect` у вашій конфігурації.

### Приклад {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

Команда враховує глобальні прапори `--dry-run` (виводить звіт без запису файлів) і `--json` (виводить `{ file, table, mode, dialect }`, де `mode` — `"portable"` або `"dialect"`). Вона відмовляється перезаписувати існуючий файл міграції з такою самою назвою.

## logs {#logs}

Запит журналів аудиту з гнучкими параметрами фільтрації.

```bash
kysera audit logs [options]
```

### Параметри {#options-1}

| Параметр                 | Опис                                                 |
| ------------------------ | ---------------------------------------------------- |
| `-t, --table <name>`     | Фільтрувати за назвою таблиці                        |
| `-u, --user <id>`        | Фільтрувати за ID користувача                        |
| `-a, --action <type>`    | Фільтрувати за дією: INSERT, UPDATE, DELETE          |
| `-l, --limit <n>`        | Обмежити кількість результатів (за замовчуванням: 50)|
| `--since <datetime>`     | Показати журнали починаючи з дати/часу (ISO 8601)    |
| `--until <datetime>`     | Показати журнали до дати/часу (ISO 8601)             |
| `-e, --entity-id <id>`   | Фільтрувати за ID сутності                           |
| `--json`                 | Вивести у форматі JSON                               |
| `-v, --verbose`          | Показати детальну інформацію, включно зі змінами     |
| `-c, --config <path>`    | Шлях до файлу конфігурації                           |
| `-s, --schema <name>`    | Назва схеми PostgreSQL (за замовчуванням: public)    |

### Приклади {#examples}

```bash
# View recent audit logs
kysera audit logs

# Filter by table
kysera audit logs --table users

# Filter by action type
kysera audit logs --action UPDATE

# Filter by user
kysera audit logs --user "admin-123"

# Filter by time range
kysera audit logs --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by entity
kysera audit logs --table orders --entity-id "order-456"

# Verbose output with change details
kysera audit logs --table users --verbose

# Output as JSON
kysera audit logs --json
```

### Вивід {#output}

**Табличний вигляд (за замовчуванням):**

| ID  | Час                | Таблиця | Дія | Сутність | Користувач | Зміни |
| --- | ------------------ | ------- | --- | -------- | ---------- | ----- |
| 123 | `2025-01-15 10:00` | users   | ~   | user-1   | admin      | 3     |
| 122 | `2025-01-15 09:45` | orders  | +   | order-5  | system     | -     |

Символи дій:

- `+` INSERT (зелений)
- `~` UPDATE (жовтий)
- `-` DELETE (червоний)

**Детальний вигляд (з `--verbose`):**

```
Audit Log #123
--------------------------------------------------
  Timestamp: 2025-01-15 10:00:00
  Table: users
  Action: UPDATE
  Entity ID: user-1
  User: admin

  Changes:
      email: "old@example.com" -> "new@example.com"
      name: "Old Name" -> "New Name"
      updated_at: 2025-01-14... -> 2025-01-15...
```

## history {#history}

Показати повну хронологію історії для конкретної сутності.

```bash
kysera audit history <table> <id> [options]
```

### Аргументи {#arguments}

| Аргумент | Опис          |
| -------- | ------------- |
| `table`  | Назва таблиці |
| `id`     | ID сутності   |

### Параметри {#options-2}

| Параметр              | Опис                                                           |
| --------------------- | -------------------------------------------------------------- |
| `-l, --limit <n>`     | Обмежити кількість результатів (за замовчуванням: 20)          |
| `--show-values`       | Показати змінені значення                                      |
| `--json`              | Вивести у форматі JSON                                         |
| `--reverse`           | Показати спочатку найстаріші (за замовчуванням: найновіші)     |
| `-c, --config <path>` | Шлях до файлу конфігурації                                     |
| `-s, --schema <name>` | Назва схеми PostgreSQL (за замовчуванням: public)              |

### Приклади {#examples-1}

```bash
# View entity history
kysera audit history users user-123

# Show with change details
kysera audit history users user-123 --show-values

# Show more history
kysera audit history orders order-456 --limit 50

# Chronological order
kysera audit history users user-123 --reverse
```

### Вивід {#output-1}

```
Entity History: users #user-123

Current State
  {"id": "user-123", "email": "current@example.com", ...}

|- 2025-01-15 10:00:00 | UPDATE | admin
|   Audit #123
|   Changed fields:
|     email: "old@example.com" -> "current@example.com"
|
|- 2025-01-10 14:30:00 | UPDATE | system
|   Audit #120
|   Changed fields:
|     last_login: NULL -> 2025-01-10...
|
+- 2025-01-01 09:00:00 | INSERT | admin
    Audit #100
    Created with:
      id: "user-123"
      email: "original@example.com"
      ...

--------------------------------------------------
Summary:
  Total Changes: 3
  Time Span: 14 days, 1 hours
  Actions: INSERT (1), UPDATE (2)
  Top Users: admin (2), system (1)
```

## restore {#restore}

Відновити сутність до попереднього стану із журналу аудиту.

```bash
kysera audit restore <audit-id> [options]
```

### Аргументи {#arguments-1}

| Аргумент   | Опис                                      |
| ---------- | ----------------------------------------- |
| `audit-id` | ID запису аудиту, з якого слід відновити  |

### Параметри {#options-3}

| Параметр              | Опис                                      |
| --------------------- | ----------------------------------------- |
| `--dry-run`           | Попередній перегляд відновлення без виконання |
| `--force`             | Пропустити запит підтвердження            |
| `--json`              | Вивести у форматі JSON                    |
| `-c, --config <path>` | Шлях до файлу конфігурації                |

### Приклади {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Вивід {#output-2}

```
Restoring from Audit Log #123

Table: users
Entity ID: user-123
Restore Point: 2025-01-15 10:00:00

Changes to apply:
  email: "current@example.com" -> "old@example.com"
  name: "Current Name" -> "Old Name"

? Proceed with restore? (y/N)
```

## stats {#stats}

Показати статистику та аналітику журналу аудиту.

```bash
kysera audit stats [options]
```

### Параметри {#options-4}

| Параметр                  | Опис                                                        |
| ------------------------- | ----------------------------------------------------------- |
| `-t, --table <name>`      | Фільтрувати статистику за назвою таблиці                    |
| `-u, --user <id>`         | Фільтрувати статистику за ID користувача                    |
| `-p, --period <duration>` | Період часу: 1h, 1d, 1w, 1m (за замовчуванням: 1d)          |
| `-f, --format <type>`     | Формат виводу: table, json, chart (за замовчуванням: table) |
| `-c, --config <path>`     | Шлях до файлу конфігурації                                  |

### Приклади {#examples-3}

```bash
# Overall statistics for last day
kysera audit stats

# Statistics for last week
kysera audit stats --period 1w

# Statistics for specific table
kysera audit stats --table users

# Statistics for specific user
kysera audit stats --user "admin-123"

# Output as JSON
kysera audit stats --format json

# Statistics for last month as chart
kysera audit stats --period 1m --format chart
```

### Вивід {#output-3}

```
Audit Log Statistics
──────────────────────────────────────────────────

Time Range: 2025-01-01 to 2025-01-15

Total Entries: 15,432

By Action:
  INSERT: 5,234 (33.9%)
  UPDATE: 8,456 (54.8%)
  DELETE: 1,742 (11.3%)

By Table:
  orders:    8,234 (53.4%)
  users:     4,567 (29.6%)
  products:  2,631 (17.0%)

By User:
  system:    9,000 (58.3%)
  admin:     4,432 (28.7%)
  api-user:  2,000 (13.0%)

Peak Activity:
  Day: Monday (3,456 entries)
  Hour: 14:00-15:00 (1,234 entries)

Storage:
  Total Size: 45.2 MB
  Avg Entry Size: 2.9 KB
```

## cleanup {#cleanup}

Очистити старі журнали аудиту для керування місцем у сховищі.

```bash
kysera audit cleanup [options]
```

### Параметри {#options-5}

| Параметр                  | Опис                                                         |
| ------------------------- | ------------------------------------------------------------ |
| `--older-than <duration>` | Видалити журнали, старші за вказаний період (30d, 3m, 1y)    |
| `-t, --table <name>`      | Очистити лише конкретну таблицю                              |
| `--dry-run`               | Попередній перегляд очищення без видалення                   |
| `--force`                 | Пропустити запит підтвердження                               |
| `--batch-size <n>`        | Видаляти пакетами (за замовчуванням: 1000)                   |
| `-c, --config <path>`     | Шлях до файлу конфігурації                                   |

### Приклади {#examples-4}

```bash
# Preview cleanup of logs older than 90 days
kysera audit cleanup --older-than 90d --dry-run

# Clean logs older than 3 months
kysera audit cleanup --older-than 3m

# Clean specific table
kysera audit cleanup --table users --older-than 30d

# Force cleanup without confirmation
kysera audit cleanup --older-than 90d --force

# Cleanup in smaller batches
kysera audit cleanup --older-than 1y --batch-size 500
```

### Вивід {#output-4}

```
Audit Log Cleanup Preview
──────────────────────────────────────────────────

Criteria: Logs older than 90 days (before 2024-10-15)

Entries to delete:
  users:    2,345 entries
  orders:   5,678 entries
  products: 1,234 entries

  Total: 9,257 entries
  Storage freed: ~26.8 MB

? Proceed with cleanup? (y/N)
```

## compare {#compare}

Порівняти дві версії сутності.

```bash
kysera audit compare <id1> <id2> [options]
```

### Аргументи {#arguments-2}

| Аргумент | Опис                    |
| -------- | ----------------------- |
| `id1`    | Перший ID запису аудиту |
| `id2`    | Другий ID запису аудиту |

### Параметри {#options-6}

| Параметр              | Опис                        |
| --------------------- | --------------------------- |
| `--json`              | Вивести у форматі JSON      |
| `--show-values`       | Показати повні значення полів |
| `-c, --config <path>` | Шлях до файлу конфігурації  |

### Приклади {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Показати відмінності між версіями сутності.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Аргументи {#arguments-3}

| Аргумент | Опис                                                                    |
| -------- | ----------------------------------------------------------------------- |
| `table`  | Назва таблиці                                                           |
| `id`     | ID сутності                                                             |
| `from`   | Початковий ID запису аудиту або часова мітка (необов'язково)            |
| `to`     | Кінцевий ID запису аудиту або часова мітка (необов'язково, за замовчуванням: поточна) |

### Параметри {#options-7}

| Параметр              | Опис                                   |
| --------------------- | -------------------------------------- |
| `--json`              | Вивести у форматі JSON                 |
| `-u, --unified`       | Показати уніфікований формат diff      |
| `--no-color`          | Вимкнути кольоровий вивід              |
| `-c, --config <path>` | Шлях до файлу конфігурації             |

### Приклади {#examples-6}

```bash
# Diff from specific audit to current
kysera audit diff users user-123 100

# Diff between two versions
kysera audit diff users user-123 100 123

# Unified diff format
kysera audit diff users user-123 100 --unified

# Output as JSON
kysera audit diff users user-123 100 123 --json
```

## Вимоги {#requirements}

Команди запитів (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) працюють із таблицею, у яку записує `@kysera/audit` — зі стовпцями `operation`, `changed_by` та `changed_at`, де JSON-дані зберігаються як текст — у **PostgreSQL, MySQL та SQLite** (наявність перевіряється через інтроспекцію бази даних, а не через `information_schema`). Назва таблиці визначається параметром `plugins.audit.auditTable` у вашій конфігурації (за замовчуванням `audit_logs`). Якщо таблиця відсутня, замість помилки буде показано коротку підказку щодо налаштування.

Щоб створити таблицю, згенеруйте та виконайте міграцію:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Таблиці аудиту з версій Kysera до 0.9"}
Дуже старі таблиці аудиту використовували стовпці `action`, `user_id` та `created_at`. Тепер команди запитів працюють із поточною схемою плагіна (`operation` / `changed_by` / `changed_at`); для застарілих таблиць версії до 0.9 вони завершуватимуться помилками невідомих стовпців. Мігруйте такі таблиці, перейменувавши стовпці (наприклад, `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, і аналогічно `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Дивіться також {#see-also}

- [@kysera/audit](/uk/docs/plugins/audit) — налаштування плагіна аудиту
- [Команди історії](/uk/docs/cli/query) — запити за часовою міткою
- [Команди налагодження](/uk/docs/cli/debug) — аналіз помилок
