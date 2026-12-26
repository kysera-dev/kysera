---
title: "repository"
description: "Інтроспекція та керування репозиторіями"
slug: "/uk/docs/cli/repository"
locale: "uk"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Інструменти інтроспекції та керування репозиторіями для аналізу й валідації ваших класів репозиторіїв.

## Команди {#commands}

| Команда    | Опис                                                  |
| ---------- | ----------------------------------------------------- |
| `list`     | Вивести список усіх класів репозиторіїв у проєкті     |
| `inspect`  | Детально проінспектувати репозиторій                  |
| `validate` | Перевірити схеми на відповідність базі даних          |
| `methods`  | Показати доступні методи репозиторію                  |

## list {#list}

Вивести список усіх класів репозиторіїв, знайдених у проєкті.

```bash
kysera repository list [options]
```

### Параметри {#options}

| Параметр                 | Опис                                                               |
| ------------------------ | ------------------------------------------------------------------ |
| `-d, --directory <path>` | Каталог для сканування (за замовчуванням: src)                     |
| `-p, --pattern <glob>`   | Шаблон файлів для пошуку (за замовчуванням: \**/*Repository.ts)    |
| `--show-methods`         | Показати методи репозиторію                                        |
| `--show-schemas`         | Показати схеми сутностей                                           |
| `--json`                 | Вивести у форматі JSON                                             |
| `--config <path>`        | Шлях до файлу конфігурації                                         |

### Приклади {#examples}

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

### Вивід {#output}

**Табличне подання (за замовчуванням):**

| Репозиторій    | Таблиця | Шлях                        | Методи | Можливості |
| -------------- | ------- | --------------------------- | ------ | ---------- |
| UserRepository | users   | src/repos/UserRepository.ts | 12     | V P S      |

Індикатори можливостей:

- `V` - Має валідацію (Zod/Valibot)
- `P` - Має пагінацію
- `S` - Має м'яке видалення (soft delete)

**Детальне подання (з `--show-methods` або `--show-schemas`):**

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

### Підсумок {#summary}

Команда виводить підсумок, що містить:

- Загальну кількість знайдених репозиторіїв
- Відсоток із валідацією
- Відсоток із пагінацією
- Відсоток із м'яким видаленням

## inspect {#inspect}

Детально проінспектувати конкретний репозиторій.

```bash
kysera repository inspect [options]
```

Репозиторій обирається за допомогою `-f/--file` або `-c/--className` — позиційного аргументу немає.

### Параметри {#options-1}

| Параметр                 | Опис                                  |
| ------------------------ | ------------------------------------- |
| `-f, --file <path>`      | Файл репозиторію для інспекції        |
| `-c, --className <name>` | Назва класу репозиторію               |
| `--show-ast`             | Показати абстрактне синтаксичне дерево |
| `--show-dependencies`    | Показати граф залежностей             |
| `--show-complexity`      | Показати метрики складності           |
| `--show-database`        | Показати інформацію про таблицю БД    |
| `--json`                 | Вивести у форматі JSON                |
| `--config <path>`        | Шлях до файлу конфігурації            |

### Приклади {#examples-1}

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

### Вивід {#output-1}

Інспекція надає:

- Шлях до файлу та його розташування
- Назву таблиці
- Тип сутності
- Усі методи із сигнатурами
- Залежності
- Використані плагіни
- Деталі схеми валідації

## validate {#validate}

Перевірити схеми репозиторіїв на відповідність фактичній схемі бази даних.

```bash
kysera repository validate [options]
```

### Параметри {#options-2}

| Параметр                 | Опис                                                               |
| ------------------------ | ------------------------------------------------------------------ |
| `-d, --directory <path>` | Каталог для сканування (за замовчуванням: src)                     |
| `-p, --pattern <glob>`   | Шаблон файлів для пошуку (за замовчуванням: \**/*Repository.ts)    |
| `--fix`                  | Спробувати виправити проблеми                                      |
| `--force`                | Підтвердити автоматичні виправлення без запиту                     |
| `--strict`               | Сувора валідація (помилка при попередженнях)                       |
| `--show-details`         | Показати детальні результати валідації                             |
| `--json`                 | Вивести у форматі JSON                                             |
| `--config <path>`        | Шлях до файлу конфігурації                                         |

### Приклади {#examples-2}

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

### Перевірки валідації {#validation-checks}

Валідатор перевіряє:

| Перевірка            | Опис                                                     |
| -------------------- | -------------------------------------------------------- |
| Наявність стовпців   | Властивості схеми відповідають стовпцям бази даних       |
| Сумісність типів     | Типи TypeScript відповідають типам SQL                   |
| Поля з NULL          | Необов'язкові властивості відповідають обмеженням NULL   |
| Первинні ключі       | Поля ID відповідають визначенню первинного ключа         |
| Зовнішні ключі       | Посилання відповідають обмеженням зовнішнього ключа      |

### Вивід {#output-2}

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

Показати доступні методи в усіх репозиторіях.

```bash
kysera repository methods [options]
```

### Параметри {#options-3}

| Параметр                  | Опис                                                                      |
| ------------------------- | ------------------------------------------------------------------------- |
| `-r, --repository <name>` | Назва класу репозиторію                                                   |
| `-f, --file <path>`       | Шлях до файлу репозиторію                                                 |
| `-g, --group-by <type>`   | Групування за: visibility, type, category (за замовчуванням: visibility)  |
| `--filter <pattern>`      | Фільтрувати методи за шаблоном назви                                      |
| `--show-signatures`       | Показати повні сигнатури методів                                          |
| `--show-examples`         | Показати приклади використання                                            |
| `--show-complexity`       | Показати метрики складності                                               |
| `--markdown`              | Вивести у форматі Markdown-документації                                   |
| `--json`                  | Вивести у форматі JSON                                                    |
| `--config <path>`         | Шлях до файлу конфігурації                                                |

### Приклади {#examples-3}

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

### Вивід {#output-3}

**Подання за замовчуванням:**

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

**Із сигнатурами:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Сценарії використання {#use-cases}

### Рев'ю коду {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Синхронізація з базою даних {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Документація {#documentation}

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

## Конфігурація {#configuration}

Команди роботи з репозиторіями сканують каталог, вказаний через `-d/--directory` (за замовчуванням: `src`), за glob-шаблоном `-p/--pattern` (за замовчуванням: `**/*Repository.ts`). Шляхи для збереження згенерованого коду беруться із секції `generate` файлу `kysera.config.ts`:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Див. також {#see-also}

- [Команди генерації](/uk/docs/cli/generate) - Генерація коду репозиторію
- [@kysera/repository](/uk/docs/api/repository) - API репозиторіїв
- [Патерн Repository](/uk/docs/core-concepts/repository-pattern) - Концепції репозиторіїв
