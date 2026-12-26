---
title: "repository"
description: "Интроспекция и управление репозиториями"
slug: "/ru/docs/cli/repository"
locale: "ru"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Инструменты интроспекции и управления репозиториями для анализа и валидации ваших классов репозиториев.

## Команды {#commands}

| Команда    | Описание                                         |
| ---------- | ------------------------------------------------ |
| `list`     | Вывести список всех классов репозиториев в проекте |
| `inspect`  | Детально инспектировать репозиторий              |
| `validate` | Валидировать схемы относительно базы данных      |
| `methods`  | Показать доступные методы репозитория            |

## list {#list}

Вывести список всех классов репозиториев, найденных в проекте.

```bash
kysera repository list [options]
```

### Параметры {#options}

| Параметр                 | Описание                                               |
| ------------------------ | ------------------------------------------------------ |
| `-d, --directory <path>` | Директория для сканирования (по умолчанию: src)        |
| `-p, --pattern <glob>`   | Шаблон файлов для поиска (по умолчанию: \**/*Repository.ts) |
| `--show-methods`         | Показать методы репозитория                            |
| `--show-schemas`         | Показать схемы сущностей                               |
| `--json`                 | Вывести в формате JSON                                 |
| `--config <path>`        | Путь к файлу конфигурации                              |

### Примеры {#examples}

```bash
# List all repositories
kysera repository list

# List with method details
kysera repository list --show-methods

# List with schema information
kysera repository list --show-schemas

# Scan a different directory
kysera repository list --directory lib

# Custom file pattern
kysera repository list --pattern "**/*Repo.ts"

# Output as JSON for scripting
kysera repository list --json
```

### Вывод {#output}

**Табличное представление (по умолчанию):**

| Репозиторий    | Таблица | Путь                        | Методы | Возможности |
| -------------- | ------- | --------------------------- | ------ | ----------- |
| UserRepository | users   | src/repos/UserRepository.ts | 12     | V P S       |

Индикаторы возможностей:

- `V` — есть валидация (Zod/Valibot)
- `P` — есть пагинация
- `S` — есть мягкое удаление (soft delete)

**Подробное представление (с `--show-methods` или `--show-schemas`):**

```
UserRepository
  Path: src/repos/UserRepository.ts
  Table: users
  Entity: UserEntity
  Stats:
    Lines: 150
    Methods: 12
    [OK] Has validation
    [OK] Has pagination
    [OK] Has soft delete

  Methods:
    * findById()
    * findByEmail()
    * create()
    * update()
    ...
```

### Сводка {#summary}

Команда выводит сводку со следующими данными:

- Общее количество найденных репозиториев
- Процент репозиториев с валидацией
- Процент репозиториев с пагинацией
- Процент репозиториев с мягким удалением

## inspect {#inspect}

Детально инспектировать конкретный репозиторий.

```bash
kysera repository inspect [options]
```

Репозиторий выбирается с помощью `-f/--file` или `-c/--className` — позиционного аргумента нет.

### Параметры {#options-1}

| Параметр                 | Описание                             |
| ------------------------ | ------------------------------------ |
| `-f, --file <path>`      | Файл репозитория для инспекции       |
| `-c, --className <name>` | Имя класса репозитория               |
| `--show-ast`             | Показать абстрактное синтаксическое дерево (AST) |
| `--show-dependencies`    | Показать граф зависимостей           |
| `--show-complexity`      | Показать метрики сложности           |
| `--show-database`        | Показать информацию о таблице в БД   |
| `--json`                 | Вывести в формате JSON               |
| `--config <path>`        | Путь к файлу конфигурации            |

### Примеры {#examples-1}

```bash
# Inspect by class name
kysera repository inspect -c UserRepository

# Inspect a specific file
kysera repository inspect -f src/repos/UserRepository.ts

# Include dependency graph and complexity metrics
kysera repository inspect -c UserRepository --show-dependencies --show-complexity

# Cross-check against the database table
kysera repository inspect -c UserRepository --show-database
```

### Вывод {#output-1}

Инспекция предоставляет:

- Путь к файлу и его расположение
- Имя таблицы
- Тип сущности
- Все методы с сигнатурами
- Зависимости
- Используемые плагины
- Детали схемы валидации

## validate {#validate}

Валидировать схемы репозиториев относительно фактической схемы базы данных.

```bash
kysera repository validate [options]
```

### Параметры {#options-2}

| Параметр                 | Описание                                               |
| ------------------------ | ------------------------------------------------------ |
| `-d, --directory <path>` | Директория для сканирования (по умолчанию: src)        |
| `-p, --pattern <glob>`   | Шаблон файлов для поиска (по умолчанию: \**/*Repository.ts) |
| `--fix`                  | Попытаться исправить проблемы                          |
| `--force`                | Подтверждать автоматические исправления без запроса    |
| `--strict`               | Строгая валидация (завершать с ошибкой при предупреждениях) |
| `--show-details`         | Показать подробные результаты валидации                |
| `--json`                 | Вывести в формате JSON                                 |
| `--config <path>`        | Путь к файлу конфигурации                              |

### Примеры {#examples-2}

```bash
# Validate all repositories
kysera repository validate

# Strict validation with details
kysera repository validate --strict --show-details

# Validate a different directory
kysera repository validate -d lib

# Attempt automatic fixes
kysera repository validate --fix
```

### Проверки валидации {#validation-checks}

Валидатор проверяет:

| Проверка                 | Описание                                             |
| ------------------------ | ---------------------------------------------------- |
| Наличие столбцов         | Свойства схемы соответствуют столбцам базы данных    |
| Совместимость типов      | Типы TypeScript соответствуют типам SQL              |
| Допустимость NULL        | Необязательные свойства соответствуют ограничениям NULL |
| Первичные ключи          | Поля ID соответствуют определению первичного ключа   |
| Внешние ключи            | Ссылки соответствуют ограничениям внешнего ключа     |

### Вывод {#output-2}

```
Validating repositories against database schema...

UserRepository → users
  [OK] All 8 columns match

OrderRepository → orders
  [WARN] Column 'shipping_address' is nullable in DB but required in schema
  [ERR] Column 'legacy_id' exists in DB but not in schema

ProductRepository → products
  [OK] All 12 columns match

Summary:
  Validated: 3 repositories
  Passed: 2
  Warnings: 1
  Errors: 1
```

## methods {#methods}

Показать доступные методы во всех репозиториях.

```bash
kysera repository methods [options]
```

### Параметры {#options-3}

| Параметр                  | Описание                                                        |
| ------------------------- | --------------------------------------------------------------- |
| `-r, --repository <name>` | Имя класса репозитория                                          |
| `-f, --file <path>`       | Путь к файлу репозитория                                        |
| `-g, --group-by <type>`   | Группировка: visibility, type, category (по умолчанию: visibility) |
| `--filter <pattern>`      | Фильтровать методы по шаблону имени                             |
| `--show-signatures`       | Показать полные сигнатуры методов                               |
| `--show-examples`         | Показать примеры использования                                  |
| `--show-complexity`       | Показать метрики сложности                                      |
| `--markdown`              | Вывести в виде документации Markdown                            |
| `--json`                  | Вывести в формате JSON                                          |
| `--config <path>`         | Путь к файлу конфигурации                                       |

### Примеры {#examples-3}

```bash
# List all methods
kysera repository methods

# Show full signatures
kysera repository methods --show-signatures

# Filter by pattern
kysera repository methods --filter "find*"

# Group by method type
kysera repository methods --group-by type

# Methods of a single repository, as markdown docs
kysera repository methods -r UserRepository --markdown
```

### Вывод {#output-3}

**Представление по умолчанию:**

```
Repository Methods

UserRepository:
  • findById
  • findByEmail
  • findActive
  • create
  • update
  • delete
  • softDelete

OrderRepository:
  • findById
  • findByUser
  • findByStatus
  • create
  • updateStatus
  ...
```

**С сигнатурами:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Сценарии использования {#use-cases}

### Код-ревью {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Синхронизация с базой данных {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Документация {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### Онбординг {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## Конфигурация {#configuration}

Команды для работы с репозиториями сканируют директорию, указанную в `-d/--directory` (по умолчанию: `src`), используя glob-шаблон `-p/--pattern` (по умолчанию: `**/*Repository.ts`). Пути для сгенерированного кода берутся из секции `generate` в файле `kysera.config.ts`:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Смотрите также {#see-also}

- [Команды генерации](/ru/docs/cli/generate) — генерация кода репозиториев
- [@kysera/repository](/ru/docs/api/repository) — API репозиториев
- [Паттерн Repository](/ru/docs/core-concepts/repository-pattern) — концепции репозиториев
