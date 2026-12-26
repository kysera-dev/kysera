---
title: "plugin"
description: "Керування та налаштування плагінів"
slug: "/uk/docs/cli/plugin"
locale: "uk"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Інструменти керування та налаштування плагінів для пошуку, увімкнення та конфігурування плагінів Kysera.

## Команди {#commands}

| Команда   | Опис                                  |
| --------- | ------------------------------------- |
| `list`    | Переглянути доступні та встановлені плагіни |
| `enable`  | Увімкнути плагін                      |
| `disable` | Вимкнути плагін                       |
| `config`  | Налаштувати параметри плагіна         |

## list {#list}

Типовий перегляд перевіряє встановлені пакети в `node_modules/@kysera` та локальні записи в `plugins/`. Прапорець `--available` показує вбудований каталог, приклади версій у якому не відображають стан реєстру. Якщо задано обидва прапорці, пріоритет має `--installed`.

```bash
kysera plugin list [options]
```

### Параметри {#options}

| Параметр                | Опис                                        |
| ----------------------- | ------------------------------------------- |
| `--installed`           | Показати лише встановлені плагіни           |
| `--available`           | Показати вбудований каталог                 |
| `--enabled`             | Показати лише увімкнені плагіни             |
| `--disabled`            | Показати лише вимкнені плагіни              |
| `-c, --category <type>` | Фільтрувати за категорією                   |
| `-s, --search <query>`  | Шукати плагіни за назвою або описом         |
| `--show-details`        | Показати детальну інформацію про плагін     |
| `--json`                | Вивести результат у форматі JSON            |
| `--config <path>`       | Шлях до файлу конфігурації                  |

### Категорії плагінів {#plugin-categories}

| Категорія    | Опис                             |
| ------------ | -------------------------------- |
| `database`   | Плагіни рівня бази даних         |
| `schema`     | Плагіни модифікації схеми        |
| `query`      | Плагіни розширення запитів       |
| `audit`      | Плагіни аудиту та журналювання   |
| `cache`      | Плагіни кешування                |
| `validation` | Плагіни валідації                |

### Приклади {#examples}

```bash
# List local plugins
kysera plugin list

# List installed plugins only
kysera plugin list --installed

# Show the built-in catalog
kysera plugin list --available

# Filter by category
kysera plugin list --category audit

# Search plugins
kysera plugin list --search "soft delete"

# Show detailed information
kysera plugin list --show-details

# Show only enabled plugins
kysera plugin list --enabled
```

### Вивід {#output}

Локальний список отримує назви та версії з маніфестів пакетів. Використовуйте `--show-details`, щоб переглянути додаткові метадані за їх наявності. Відображений стан увімкнення відповідає завантаженій конфігурації. Перевірте налаштування виконавця у вашому застосунку, щоб переконатися в поведінці під час виконання.

### Статус плагіна {#plugin-status}

| Статус    | Індикатор | Опис                                      |
| --------- | --------- | ----------------------------------------- |
| Увімкнено | ●         | Увімкнено в конфігурації                  |
| Вимкнено  | ●         | Плагін встановлено, але не активно        |
| Встановлено | ●       | Плагін встановлено, статус невідомий      |
| Доступно  | ◯         | Перелічено у вбудованому каталозі         |

## enable {#enable}

Увімкнути встановлений плагін.

```bash
kysera plugin enable [name] [options]
```

### Аргументи {#arguments}

| Аргумент | Опис                                                              |
| -------- | ----------------------------------------------------------------- |
| `name`   | Назва плагіна (наприклад, @kysera/audit); необов'язково з `--all` |

### Параметри {#options-1}

| Параметр          | Опис                                   |
| ----------------- | -------------------------------------- |
| `--all`           | Увімкнути всі встановлені плагіни      |
| `-f, --force`     | Примусово увімкнути без перевірок      |
| `--configure`     | Налаштувати плагін після увімкнення    |
| `--restart`       | Показати нагадування про перезапуск    |
| `--json`          | Вивести результат у форматі JSON       |
| `--config <path>` | Шлях до файлу конфігурації             |

### Приклади {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Результат {#effect}

CLI перевіряє плагін і зберігає його увімкнений стан у вибраній конфігурації. Прапорець `--restart` виводить нагадування. Застосуйте нову конфігурацію у вашому застосунку та за потреби перезапустіть його окремо.

## disable {#disable}

Вимкнути увімкнений плагін без видалення пакета.

```bash
kysera plugin disable [name] [options]
```

### Аргументи {#arguments-1}

| Аргумент | Опис                                                              |
| -------- | ----------------------------------------------------------------- |
| `name`   | Назва плагіна (наприклад, @kysera/audit); необов'язково з `--all` |

### Параметри {#options-2}

| Параметр          | Опис                                            |
| ----------------- | ----------------------------------------------- |
| `--all`           | Вимкнути всі увімкнені плагіни                  |
| `-f, --force`     | Примусово вимкнути без перевірки залежностей    |
| `--keep-config`   | Зберегти конфігурацію плагіна                   |
| `--restart`       | Показати нагадування про перезапуск             |
| `--json`          | Вивести результат у форматі JSON                |
| `--config <path>` | Шлях до файлу конфігурації                      |

### Приклади {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Результат {#effect-1}

CLI зберігає `enabled: false` і залишає пакет встановленим. Використовуйте `--keep-config`, щоб зберегти налаштування. Запущений застосунок продовжує використовувати наявні плагіни, доки не перезавантажить конфігурацію.

## config {#config}

Налаштувати параметри плагіна.

```bash
kysera plugin config [name] [options]
```

### Аргументи {#arguments-2}

| Аргумент | Опис                                           |
| -------- | ---------------------------------------------- |
| `name`   | Назва плагіна (наприклад, @kysera/soft-delete) |

### Параметри {#options-3}

| Параметр          | Опис                                      |
| ----------------- | ----------------------------------------- |
| `-g, --get <key>` | Отримати значення конфігурації            |
| `-s, --set <key>` | Встановити ключ конфігурації              |
| `--value <value>` | Значення для ключа, заданого через `--set`|
| `--reset`         | Скинути до типової конфігурації           |
| `--force`         | Підтвердити скидання без запиту           |
| `--show`          | Показати поточну конфігурацію             |
| `--edit`          | Редагувати конфігурацію інтерактивно      |
| `--validate`      | Перевірити конфігурацію                   |
| `--export <file>` | Експортувати конфігурацію у файл          |
| `--import <file>` | Імпортувати конфігурацію з файлу          |
| `--json`          | Вивести результат у форматі JSON          |
| `--config <path>` | Шлях до файлу конфігурації                |

Встановлення значення використовує пару `--set <key> --value <value>` — один ключ за один виклик; запускайте команду знову для кожного додаткового ключа.

### Приклади {#examples-3}

```bash
# Show current configuration
kysera plugin config @kysera/soft-delete --show

# Set a configuration value (one key per invocation)
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at

# Get a specific value
kysera plugin config @kysera/soft-delete --get deletedAtColumn

# Edit interactively
kysera plugin config @kysera/audit --edit

# Reset to defaults
kysera plugin config @kysera/soft-delete --reset
```

### Конфігурація у kysera.config.ts {#configuration-in-kyseraconfigts}

Конфігурація плагінів зберігається у файлі конфігурації під ключами `softDelete`, `timestamps`, `audit` та `rls`:

```typescript example
export default {
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at',
      includeDeleted: false
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: true,
      auditTable: 'audit_logs'
    }
  }
}
```

## Офіційні плагіни {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Підтримка м'якого видалення з автоматичною фільтрацією.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Автоматичні позначки часу `created_at` та `updated_at`.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Комплексне журналювання аудиту.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Захист на рівні рядків (Row-Level Security) для багатоорендних (multi-tenant) застосунків.

```bash
kysera plugin enable @kysera/rls
```

## Власні плагіни {#custom-plugins}

Ви можете створювати власні плагіни в каталозі `plugins/`:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Власні плагіни автоматично виявляються командою `kysera plugin list`.

## Дивіться також {#see-also}

- [Огляд плагінів](/uk/docs/plugins/overview) — архітектура плагінів
- [@kysera/soft-delete](/uk/docs/plugins/soft-delete) — плагін м'якого видалення
- [@kysera/audit](/uk/docs/plugins/audit) — плагін аудиту
- [@kysera/timestamps](/uk/docs/plugins/timestamps) — плагін позначок часу
- [Створення плагінів](/uk/docs/plugins/authoring-guide) — розробка власних плагінів

## Неінтерактивне використання та скасування {#non-interactive-use-and-cancellation}

Команди `plugin enable --all`, `plugin disable --all` та `plugin config --reset`
потребують явного підтвердження. У середовищах CI, конвеєрах або режимі `--json`
додавайте `--force` явно. Для команд enable/disable параметр `--force` також
обходить задокументовані перевірки плагінів; це не просто параметр відображення.
Вибір плагіна та редагування його полів потребують інтерактивного термінала.
В автоматизації використовуйте явну назву та пару `--set --value`. Скасування
будь-якого вибору або редагованого поля зупиняє виконання без збереження
часткової конфігурації.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
