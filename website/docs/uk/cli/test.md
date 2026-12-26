---
title: "test"
description: "Команди тестового середовища"
slug: "/uk/docs/cli/test"
locale: "uk"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

Налаштування та керування тестовим середовищем.

## Команди {#commands}

### setup {#setup}

Налаштування тестового середовища.

```bash
kysera test setup
```

**Параметри:**

```
-e, --environment <env>   Environment (test/ci/local, default: test)
-d, --database <name>     Test database name
--clean                   Drop existing test database
-f, --force               Skip confirmation when dropping an existing database
--migrate                 Run migrations (default: true)
--seed                    Run seeders
--fixtures <files...>     Load specific fixtures
--parallel                Enable parallel test execution
--isolation <type>        Isolation strategy (default: transaction)
-v, --verbose             Verbose output
--json                    Output as JSON
--config <path>           Path to configuration file
```

**Стратегії ізоляції:**

- `transaction` — використання транзакцій (найшвидше)
- `schema` — окрема схема для кожного тесту
- `database` — окрема база даних для кожного тесту

**Приклади:**

```bash
# Basic setup
kysera test setup

# Clean setup with seeding
kysera test setup --clean --migrate --seed

# CI environment
kysera test setup -e ci --clean

# Load fixtures
kysera test setup --fixtures users posts
```

### seed {#seed}

Наповнення тестової бази даних початковими даними.

```bash
kysera test seed
```

**Параметри:**

```
-t, --tables <names...>   Specific tables to seed
-c, --count <n>           Records per table (default: 100)
--clean                   Clean tables before seeding
-s, --strategy <type>     Seeding strategy (default: realistic)
--relationships           Create related records (default: true)
--locale <locale>         Faker locale (default: en)
--seed <number>           Random seed for reproducibility
--custom <file>           Custom seeder file
-v, --verbose             Verbose output
--json                    Output as JSON
--config <path>           Path to configuration file
```

**Приклади:**

```bash
# Seed with realistic data
kysera test seed --strategy realistic --count 100

# Seed specific tables
kysera test seed --tables users posts --count 50

# Reproducible data from a fixed random seed
kysera test seed --seed 42

# Use a custom seeder file
kysera test seed --custom ./tests/seeders/custom.ts
```

### fixtures {#fixtures}

Керування тестовими фікстурами.

```bash
kysera test fixtures
```

**Параметри:**

```
-l, --load <files...>     Load specific fixture files
-d, --directory <path>    Fixtures directory (default: tests/fixtures)
-f, --format <type>       Format: json, yaml, sql, js, auto (default: auto)
-s, --save <name>         Save current data as fixture
--list                    List available fixtures
--validate                Validate fixtures without loading
--dependencies            Load fixture dependencies (default: true)
--checksum                Verify fixture checksums
--tags <tags...>          Filter by tags
-v, --verbose             Verbose output
--json                    Output as JSON
--config <path>           Path to configuration file
```

**Приклади:**

```bash
# List available fixtures
kysera test fixtures --list

# Load specific fixtures
kysera test fixtures --load users posts

# Snapshot current data as a fixture
kysera test fixtures --save baseline

# Validate without loading
kysera test fixtures --validate
```

### teardown {#teardown}

Очищення тестового середовища.

```bash
kysera test teardown
```

**Параметри:**

```
-e, --environment <env>   Environment to clean (default: test)
-d, --database <name>     Specific database to clean
-f, --force               Skip confirmation
--keep-data               Keep test data (truncate instead of drop)
--preserve-logs           Preserve test execution logs
--clean-artifacts         Clean test artifacts (default: true)
--pattern <pattern>       Database name pattern to match
-v, --verbose             Verbose output
--json                    Output as JSON
--config <path>           Path to configuration file
```

## Формат фікстур {#fixture-format}

### JSON-фікстури {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### Фікстури JavaScript/TypeScript {#javascripttypescript-fixtures}

Модуль фікстури експортує за замовчуванням (default export) об'єкт із цільовою таблицею `table` та рядками даних `data`. Публічний API `@kysera/cli` не містить типу `Fixture`.

```typescript example
// fixtures/users.ts
export default {
  table: 'users',
  data: [
    { email: 'admin@test.com', name: 'Admin', role: 'admin' },
    { email: 'user@test.com', name: 'User', role: 'user' }
  ]
}
```

## Приклади робочих процесів {#workflow-examples}

### Базове налаштування тестів {#basic-test-setup}

```bash
# Before tests
kysera test setup --clean --migrate --seed

# Run tests
npm test

# After tests
kysera test teardown
```

### Пайплайн CI/CD {#cicd-pipeline}

```yaml
# .github/workflows/test.yml
jobs:
  test:
    steps:
      - uses: actions/checkout@v4
      - name: Setup test database
        run: kysera test setup --clean --migrate
      - name: Run tests
        run: npm test
      - name: Teardown
        run: kysera test teardown --force
        if: always()
```

### Паралельне тестування {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## Найкращі практики {#best-practices}

### 1. Використовуйте ізоляцію через транзакції {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

Найшвидший варіант — кожен тест виконується в транзакції, яка потім відкочується.

### 2. Тримайте фікстури мінімальними {#2-keep-fixtures-minimal}

Лише необхідні для тестів дані. Використовуйте фабрики для даних, специфічних для окремих тестів.

### 3. Очищуйте перед запуском тестів {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

Забезпечує узгоджений початковий стан.

### 4. Окрема тестова база даних {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

Ніколи не запускайте тести на продакшн- або розробницьких базах даних.
