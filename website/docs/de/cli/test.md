---
title: "test"
description: "Befehle für die Testumgebung"
slug: "/de/docs/cli/test"
locale: "de"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

Einrichtung und Verwaltung der Testumgebung.

## Befehle {#commands}

### setup {#setup}

Testumgebung einrichten.

```bash
kysera test setup
```

**Optionen:**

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

**Isolationsstrategien:**

- `transaction` - Transaktionen verwenden (am schnellsten)
- `schema` - Eigenes Schema pro Test
- `database` - Eigene Datenbank pro Test

**Beispiele:**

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

Testdatenbank mit Startdaten befüllen (Seeding).

```bash
kysera test seed
```

**Optionen:**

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

**Beispiele:**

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

Test-Fixtures verwalten.

```bash
kysera test fixtures
```

**Optionen:**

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

**Beispiele:**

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

Testumgebung bereinigen.

```bash
kysera test teardown
```

**Optionen:**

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

## Fixture-Format {#fixture-format}

### JSON-Fixtures {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### JavaScript-/TypeScript-Fixtures {#javascripttypescript-fixtures}

Ein Fixture-Modul exportiert als Default-Export ein Objekt mit der Zieltabelle `table` und deren Datenzeilen `data`. Die öffentliche API von `@kysera/cli` enthält keinen `Fixture`-Typ.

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

## Workflow-Beispiele {#workflow-examples}

### Einfaches Test-Setup {#basic-test-setup}

```bash
# Before tests
kysera test setup --clean --migrate --seed

# Run tests
npm test

# After tests
kysera test teardown
```

### CI/CD-Pipeline {#cicd-pipeline}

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

### Paralleles Testen {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## Bewährte Praktiken {#best-practices}

### 1. Transaktionsisolation verwenden {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

Schnellste Option – jeder Test läuft in einer Transaktion, die anschließend zurückgerollt wird.

### 2. Fixtures minimal halten {#2-keep-fixtures-minimal}

Nur die für Tests unbedingt erforderlichen Daten hinterlegen. Verwenden Sie Factories für testspezifische Daten.

### 3. Vor Testläufen bereinigen {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

Gewährleistet einen konsistenten Ausgangszustand.

### 4. Separate Testdatenbank verwenden {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

Testen Sie niemals gegen Produktions- oder Entwicklungsdatenbanken.
