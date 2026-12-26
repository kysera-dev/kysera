---
title: "audit"
description: "Журналирование аудита и отслеживание истории изменений"
slug: "/ru/docs/cli/audit"
locale: "ru"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Команды для ведения журнала аудита и отслеживания истории изменений: просмотр, управление и анализ записей аудита.

## Команды {#commands}

| Команда   | Описание                                                 |
| --------- | -------------------------------------------------------- |
| `init`    | Сгенерировать миграцию, создающую таблицу аудита         |
| `logs`    | Запросить записи журнала аудита с фильтрами              |
| `history` | Показать хронологию истории изменений сущности           |
| `restore` | Восстановить сущность из журнала аудита                  |
| `stats`   | Статистика журнала аудита                                |
| `cleanup` | Очистить старые записи журнала аудита                    |
| `compare` | Сравнить версии сущности                                 |
| `diff`    | Показать различия между версиями                         |

## init {#init}

Генерирует миграцию, создающую таблицу журнала аудита — управляемую через схему альтернативу автоматическому созданию таблицы плагином [@kysera/audit](/ru/docs/plugins/audit) при первом использовании.

```bash
kysera audit init
```

### Опции {#options}

| Опция                 | Описание                                                                     |
| --------------------- | ---------------------------------------------------------------------------- |
| `--table <name>`      | Имя таблицы аудита (по умолчанию: из конфигурации или `audit_logs`)          |
| `--dialect-ddl`       | Сгенерировать DDL с учётом диалекта вместо переносимой схемы плагина         |
| `-d, --dir <path>`    | Каталог миграций (по умолчанию: из конфигурации)                             |
| `-c, --config <path>` | Путь к файлу конфигурации                                                    |

### Переносимый DDL и DDL с оптимизацией под диалект {#portable-vs-dialect-tuned-ddl}

По умолчанию миграция соответствует **переносимой** схеме, которую плагин создаёт автоматически: столбцы `TEXT` повсюду, JSON-данные сохраняются в виде сериализованного текста, а `changed_at` — в виде строки ISO-8601. Такой вариант работает одинаково в PostgreSQL, MySQL и SQLite.

Флаг `--dialect-ddl` обменивает переносимость на удобство выполнения запросов в настроенном диалекте:

| Диалект    | Оптимизированные типы                                    | Дополнительно                                                  |
| ---------- | -------------------------------------------------------- | -------------------------------------------------------------- |
| PostgreSQL | Данные `JSONB`, `TIMESTAMPTZ`, первичный ключ `IDENTITY` | Индексы по `(table_name, entity_id)` и `changed_at`            |
| MySQL      | Данные `JSON`, `DATETIME(3)`, `AUTO_INCREMENT`           | Те же индексы                                                  |
| SQLite     | Переносимые типы (`TEXT` в любом случае является нативным) | Те же индексы                                                  |

Плагин записывает одни и те же значения в обоих случаях (строки JSON и временные метки ISO приводятся самой базой данных), однако оптимизированная под диалект миграция привязана к этому диалекту. Для `--dialect-ddl` в конфигурации должен быть указан `database.dialect`.

### Пример {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

Команда учитывает глобальный флаг `--dry-run` (выводит отчёт без записи файлов) и глобальный флаг `--json` (выводит `{ file, table, mode, dialect }`, где `mode` принимает значение `"portable"` или `"dialect"`). Она откажется перезаписывать существующий файл миграции с тем же именем.

## logs {#logs}

Запрос записей журнала аудита с гибкими параметрами фильтрации.

```bash
kysera audit logs [options]
```

### Опции {#options-1}

| Опция                  | Описание                                               |
| ---------------------- | ------------------------------------------------------ |
| `-t, --table <name>`   | Фильтровать по имени таблицы                           |
| `-u, --user <id>`      | Фильтровать по ID пользователя                         |
| `-a, --action <type>`  | Фильтровать по действию: INSERT, UPDATE, DELETE        |
| `-l, --limit <n>`      | Ограничить количество результатов (по умолчанию: 50)   |
| `--since <datetime>`   | Показать записи начиная с даты и времени (ISO 8601)    |
| `--until <datetime>`   | Показать записи до даты и времени (ISO 8601)           |
| `-e, --entity-id <id>` | Фильтровать по ID сущности                             |
| `--json`               | Вывести в формате JSON                                 |
| `-v, --verbose`        | Показать подробную информацию, включая изменения       |
| `-c, --config <path>`  | Путь к файлу конфигурации                              |
| `-s, --schema <name>`  | Имя схемы PostgreSQL (по умолчанию: public)            |

### Примеры {#examples}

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

### Вывод {#output}

**Табличный вид (по умолчанию):**

| ID  | Время              | Таблица | Действие | Сущность | Пользователь | Изменения |
| --- | ------------------ | ------- | -------- | -------- | ------------ | --------- |
| 123 | `2025-01-15 10:00` | users   | ~        | user-1   | admin        | 3         |
| 122 | `2025-01-15 09:45` | orders  | +        | order-5  | system       | -         |

Символы действий:

- `+` INSERT (зелёный)
- `~` UPDATE (жёлтый)
- `-` DELETE (красный)

**Подробный вид (с `--verbose`):**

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

Показывает полную хронологию истории изменений для конкретной сущности.

```bash
kysera audit history <table> <id> [options]
```

### Аргументы {#arguments}

| Аргумент | Описание    |
| -------- | ----------- |
| `table`  | Имя таблицы |
| `id`     | ID сущности |

### Опции {#options-2}

| Опция                 | Описание                                                           |
| --------------------- | ------------------------------------------------------------------ |
| `-l, --limit <n>`     | Ограничить количество результатов (по умолчанию: 20)               |
| `--show-values`       | Показать изменённые значения                                       |
| `--json`              | Вывести в формате JSON                                             |
| `--reverse`           | Показывать сначала самые старые (по умолчанию: сначала новые)      |
| `-c, --config <path>` | Путь к файлу конфигурации                                          |
| `-s, --schema <name>` | Имя схемы PostgreSQL (по умолчанию: public)                        |

### Примеры {#examples-1}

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

### Вывод {#output-1}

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

Восстанавливает сущность в предыдущее состояние по записи из журнала аудита.

```bash
kysera audit restore <audit-id> [options]
```

### Аргументы {#arguments-1}

| Аргумент   | Описание                                  |
| ---------- | ----------------------------------------- |
| `audit-id` | ID записи аудита для восстановления       |

### Опции {#options-3}

| Опция                 | Описание                                      |
| --------------------- | --------------------------------------------- |
| `--dry-run`           | Предпросмотр восстановления без выполнения    |
| `--force`             | Пропустить запрос подтверждения                |
| `--json`              | Вывести в формате JSON                        |
| `-c, --config <path>` | Путь к файлу конфигурации                     |

### Примеры {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Вывод {#output-2}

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

Показывает статистику и аналитику по журналу аудита.

```bash
kysera audit stats [options]
```

### Опции {#options-4}

| Опция                     | Описание                                                |
| ------------------------- | ------------------------------------------------------- |
| `-t, --table <name>`      | Фильтровать статистику по имени таблицы                 |
| `-u, --user <id>`         | Фильтровать статистику по ID пользователя               |
| `-p, --period <duration>` | Период времени: 1h, 1d, 1w, 1m (по умолчанию: 1d)       |
| `-f, --format <type>`     | Формат вывода: table, json, chart (по умолчанию: table) |
| `-c, --config <path>`     | Путь к файлу конфигурации                               |

### Примеры {#examples-3}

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

### Вывод {#output-3}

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

Очищает старые записи журнала аудита для управления занимаемым местом.

```bash
kysera audit cleanup [options]
```

### Опции {#options-5}

| Опция                     | Описание                                                 |
| ------------------------- | -------------------------------------------------------- |
| `--older-than <duration>` | Удалить записи старше указанного срока (30d, 3m, 1y)     |
| `-t, --table <name>`      | Очистить только конкретную таблицу                       |
| `--dry-run`               | Предпросмотр очистки без удаления                        |
| `--force`                 | Пропустить запрос подтверждения                          |
| `--batch-size <n>`        | Удалять пакетами (по умолчанию: 1000)                    |
| `-c, --config <path>`     | Путь к файлу конфигурации                                |

### Примеры {#examples-4}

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

### Вывод {#output-4}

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

Сравнивает две версии сущности.

```bash
kysera audit compare <id1> <id2> [options]
```

### Аргументы {#arguments-2}

| Аргумент | Описание                  |
| -------- | ------------------------- |
| `id1`    | Первый ID записи аудита   |
| `id2`    | Второй ID записи аудита   |

### Опции {#options-6}

| Опция                 | Описание                   |
| --------------------- | -------------------------- |
| `--json`              | Вывести в формате JSON     |
| `--show-values`       | Показать полные значения полей |
| `-c, --config <path>` | Путь к файлу конфигурации  |

### Примеры {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Показывает различия между версиями сущности.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Аргументы {#arguments-3}

| Аргумент | Описание                                                                      |
| -------- | ----------------------------------------------------------------------------- |
| `table`  | Имя таблицы                                                                   |
| `id`     | ID сущности                                                                   |
| `from`   | Начальный ID записи аудита или временная метка (необязательно)                |
| `to`     | Конечный ID записи аудита или временная метка (необязательно, по умолчанию: текущая) |

### Опции {#options-7}

| Опция                 | Описание                         |
| --------------------- | -------------------------------- |
| `--json`              | Вывести в формате JSON           |
| `-u, --unified`       | Показать в формате unified diff  |
| `--no-color`          | Отключить цветной вывод          |
| `-c, --config <path>` | Путь к файлу конфигурации        |

### Примеры {#examples-6}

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

## Требования {#requirements}

Команды запросов (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) работают с таблицей, в которую пишет `@kysera/audit` — со столбцами `operation`, `changed_by` и `changed_at`, где JSON-данные хранятся в виде текста — в **PostgreSQL, MySQL и SQLite** (существование таблицы проверяется через интроспекцию базы данных, а не через `information_schema`). Имя таблицы берётся из параметра `plugins.audit.auditTable` вашей конфигурации (по умолчанию `audit_logs`). Если таблица отсутствует, вместо ошибки вы увидите краткую подсказку по настройке.

Чтобы создать таблицу, сгенерируйте и примените миграцию:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Таблицы аудита из версий Kysera до 0.9"}
Очень старые таблицы аудита использовали столбцы `action`, `user_id` и `created_at`. Теперь команды запросов работают с актуальной схемой плагина (`operation` / `changed_by` / `changed_at`); при работе с устаревшей таблицей версии до 0.9 они завершатся с ошибками неизвестного столбца. Перенесите такие таблицы, переименовав столбцы (например, `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, и аналогично `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Смотрите также {#see-also}

- [@kysera/audit](/ru/docs/plugins/audit) — конфигурация плагина аудита
- [Команды запросов и истории](/ru/docs/cli/query) — запросы по временной метке
- [Команды отладки](/ru/docs/cli/debug) — анализ ошибок
