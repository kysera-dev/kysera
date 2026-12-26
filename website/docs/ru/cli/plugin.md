---
title: "plugin"
description: "Управление и настройка плагинов"
slug: "/ru/docs/cli/plugin"
locale: "ru"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Инструменты управления и настройки плагинов для поиска, включения и конфигурирования плагинов Kysera.

## Команды {#commands}

| Команда   | Описание                                      |
| --------- | --------------------------------------------- |
| `list`    | Показать доступные и установленные плагины    |
| `enable`  | Включить плагин                               |
| `disable` | Отключить плагин                              |
| `config`  | Настроить параметры плагина                   |

## list {#list}

Список по умолчанию проверяет установленные пакеты в `node_modules/@kysera` и локальные каталоги в `plugins/`. Флаг `--available` показывает встроенный каталог, примеры версий в котором не отражают реальные версии из реестра. Если указаны оба флага, приоритет имеет `--installed`.

```bash
kysera plugin list [options]
```

### Параметры {#options}

| Параметр                | Описание                                      |
| ----------------------- | --------------------------------------------- |
| `--installed`           | Показать только установленные плагины         |
| `--available`           | Показать встроенный каталог                   |
| `--enabled`             | Показать только включённые плагины            |
| `--disabled`            | Показать только отключённые плагины           |
| `-c, --category <type>` | Фильтровать по категории                      |
| `-s, --search <query>`  | Искать плагины по названию или описанию       |
| `--show-details`        | Показать подробную информацию о плагине       |
| `--json`                | Вывести в формате JSON                        |
| `--config <path>`       | Путь к файлу конфигурации                     |

### Категории плагинов {#plugin-categories}

| Категория    | Описание                        |
| ------------ | ------------------------------- |
| `database`   | Плагины уровня базы данных      |
| `schema`     | Плагины изменения схемы         |
| `query`      | Плагины расширения запросов     |
| `audit`      | Плагины аудита и логирования    |
| `cache`      | Плагины кэширования             |
| `validation` | Плагины валидации               |

### Примеры {#examples}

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

### Вывод {#output}

Локальный список берёт названия и версии из манифестов пакетов. Используйте `--show-details`, чтобы просмотреть дополнительные метаданные, если они доступны. Отображаемое состояние включения отражает загруженную конфигурацию. Чтобы проверить поведение во время выполнения, проверьте настройку исполнителя в приложении.

### Статус плагина {#plugin-status}

| Статус     | Индикатор | Описание                                |
| ---------- | --------- | --------------------------------------- |
| Включён    | ●         | Включён в конфигурации                  |
| Отключён   | ●         | Плагин установлен, но не активен        |
| Установлен | ●         | Плагин установлен, статус неизвестен    |
| Доступен   | ◯         | Перечислен во встроенном каталоге       |

## enable {#enable}

Включает установленный плагин.

```bash
kysera plugin enable [name] [options]
```

### Аргументы {#arguments}

| Аргумент | Описание                                                       |
| -------- | -------------------------------------------------------------- |
| `name`   | Имя плагина (например, @kysera/audit); необязательно с `--all` |

### Параметры {#options-1}

| Параметр          | Описание                                    |
| ----------------- | ------------------------------------------- |
| `--all`           | Включить все установленные плагины          |
| `-f, --force`     | Принудительно включить без проверок         |
| `--configure`     | Настроить плагин после включения            |
| `--restart`       | Показать напоминание о перезапуске          |
| `--json`          | Вывести в формате JSON                      |
| `--config <path>` | Путь к файлу конфигурации                   |

### Примеры {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Результат {#effect}

CLI проверяет плагин и сохраняет его включённое состояние в выбранной конфигурации. Флаг `--restart` выводит напоминание. Примените новую конфигурацию в приложении и при необходимости перезапустите его отдельно.

## disable {#disable}

Отключает включённый плагин без его удаления.

```bash
kysera plugin disable [name] [options]
```

### Аргументы {#arguments-1}

| Аргумент | Описание                                                       |
| -------- | -------------------------------------------------------------- |
| `name`   | Имя плагина (например, @kysera/audit); необязательно с `--all` |

### Параметры {#options-2}

| Параметр          | Описание                                           |
| ----------------- | -------------------------------------------------- |
| `--all`           | Отключить все включённые плагины                   |
| `-f, --force`     | Принудительно отключить без проверки зависимостей  |
| `--keep-config`   | Сохранить конфигурацию плагина                     |
| `--restart`       | Показать напоминание о перезапуске                 |
| `--json`          | Вывести в формате JSON                             |
| `--config <path>` | Путь к файлу конфигурации                          |

### Примеры {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Результат {#effect-1}

CLI записывает `enabled: false` и оставляет пакет установленным. Используйте `--keep-config`, чтобы сохранить настройки. Работающее приложение продолжает использовать прежние плагины, пока не перезагрузит конфигурацию.

## config {#config}

Настраивает параметры плагина.

```bash
kysera plugin config [name] [options]
```

### Аргументы {#arguments-2}

| Аргумент | Описание                                      |
| -------- | --------------------------------------------- |
| `name`   | Имя плагина (например, @kysera/soft-delete)   |

### Параметры {#options-3}

| Параметр          | Описание                                         |
| ----------------- | ------------------------------------------------ |
| `-g, --get <key>` | Получить значение параметра конфигурации         |
| `-s, --set <key>` | Задать ключ конфигурации                         |
| `--value <value>` | Значение для ключа, указанного через `--set`     |
| `--reset`         | Сбросить к конфигурации по умолчанию             |
| `--force`         | Подтвердить сброс без запроса                    |
| `--show`          | Показать текущую конфигурацию                    |
| `--edit`          | Редактировать конфигурацию интерактивно          |
| `--validate`      | Проверить корректность конфигурации              |
| `--export <file>` | Экспортировать конфигурацию в файл               |
| `--import <file>` | Импортировать конфигурацию из файла              |
| `--json`          | Вывести в формате JSON                           |
| `--config <path>` | Путь к файлу конфигурации                        |

Для установки значения используется пара `--set <key> --value <value>` — по одному ключу за вызов; для каждого следующего ключа запустите команду ещё раз.

### Примеры {#examples-3}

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

### Конфигурация в kysera.config.ts {#configuration-in-kyseraconfigts}

Конфигурация плагинов хранится в файле конфигурации под ключами `softDelete`, `timestamps`, `audit` и `rls`:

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

## Официальные плагины {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Поддержка мягкого удаления с автоматической фильтрацией.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Автоматические временные метки created_at и updated_at.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Комплексное логирование аудита.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Защита на уровне строк (Row-Level Security) для мультитенантных приложений.

```bash
kysera plugin enable @kysera/rls
```

## Пользовательские плагины {#custom-plugins}

Вы можете создавать собственные плагины в каталоге `plugins/`:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Пользовательские плагины автоматически обнаруживаются командой `kysera plugin list`.

## Смотрите также {#see-also}

- [Обзор плагинов](/ru/docs/plugins/overview) — архитектура плагинов
- [@kysera/soft-delete](/ru/docs/plugins/soft-delete) — плагин мягкого удаления
- [@kysera/audit](/ru/docs/plugins/audit) — плагин аудита
- [@kysera/timestamps](/ru/docs/plugins/timestamps) — плагин временных меток
- [Создание плагинов](/ru/docs/plugins/authoring-guide) — разработка пользовательских плагинов

## Неинтерактивный режим и отмена {#non-interactive-use-and-cancellation}

Команды `plugin enable --all`, `plugin disable --all` и `plugin config --reset`
требуют явного подтверждения. В CI, конвейерах (pipes) или режиме `--json`
добавляйте `--force` явно. Для `enable`/`disable` флаг `--force` также отключает
документированные проверки плагина — это не просто опция вывода. Выбор плагина
и редактирование его полей требуют интерактивного терминала. В автоматизации
указывайте имя явно и используйте `--set --value`. Отмена любого выбора или
редактирования поля завершает работу без сохранения частичной конфигурации.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
