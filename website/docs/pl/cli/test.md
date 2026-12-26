---
title: "test"
description: "Polecenia środowiska testowego"
slug: "/pl/docs/cli/test"
locale: "pl"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

Konfiguracja i zarządzanie środowiskiem testowym.

## Polecenia {#commands}

### setup {#setup}

Skonfiguruj środowisko testowe.

```bash
kysera test setup
```

**Opcje:**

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

**Strategie izolacji:**

- `transaction` - Użycie transakcji (najszybsze)
- `schema` - Osobny schemat na test
- `database` - Osobna baza danych na test

**Przykłady:**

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

Wypełnij testową bazę danych danymi początkowymi.

```bash
kysera test seed
```

**Opcje:**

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

**Przykłady:**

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

Zarządzaj zestawami danych testowych (fixtures).

```bash
kysera test fixtures
```

**Opcje:**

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

**Przykłady:**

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

Wyczyść środowisko testowe.

```bash
kysera test teardown
```

**Opcje:**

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

## Format danych testowych (fixtures) {#fixture-format}

### Dane testowe JSON {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### Dane testowe JavaScript/TypeScript {#javascripttypescript-fixtures}

Moduł danych testowych eksportuje domyślnie obiekt zawierający docelową tabelę `table` oraz jej wiersze `data`. Publiczne API pakietu `@kysera/cli` nie zawiera typu `Fixture`.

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

## Przykłady przepływów pracy {#workflow-examples}

### Podstawowa konfiguracja testów {#basic-test-setup}

```bash
# Before tests
kysera test setup --clean --migrate --seed

# Run tests
npm test

# After tests
kysera test teardown
```

### Potok CI/CD {#cicd-pipeline}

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

### Testy równoległe {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## Dobre praktyki {#best-practices}

### 1. Używaj izolacji transakcyjnej {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

Najszybsza opcja — każdy test działa w transakcji, która jest wycofywana.

### 2. Utrzymuj dane testowe minimalne {#2-keep-fixtures-minimal}

Tylko niezbędne dane dla testów. Do danych specyficznych dla poszczególnych testów używaj fabryk.

### 3. Czyść przed uruchomieniem testów {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

Zapewnia spójny stan początkowy.

### 4. Oddzielna testowa baza danych {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

Nigdy nie uruchamiaj testów na bazach produkcyjnych ani deweloperskich.
