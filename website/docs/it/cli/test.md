---
title: "test"
description: "Comandi per l'ambiente di test"
slug: "/it/docs/cli/test"
locale: "it"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

Configurazione e gestione dell'ambiente di test.

## Comandi {#commands}

### setup {#setup}

Configura l'ambiente di test.

```bash
kysera test setup
```

**Opzioni:**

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

**Strategie di isolamento:**

- `transaction` - Usa le transazioni (più veloce)
- `schema` - Schema separato per ogni test
- `database` - Database separato per ogni test

**Esempi:**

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

Popola il database di test.

```bash
kysera test seed
```

**Opzioni:**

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

**Esempi:**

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

Gestisci le fixture di test.

```bash
kysera test fixtures
```

**Opzioni:**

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

**Esempi:**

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

Pulisci l'ambiente di test.

```bash
kysera test teardown
```

**Opzioni:**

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

## Formato delle fixture {#fixture-format}

### Fixture JSON {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### Fixture JavaScript/TypeScript {#javascripttypescript-fixtures}

Un modulo fixture esporta come default un oggetto con la tabella di destinazione `table` e le relative righe `data`. L'API pubblica di `@kysera/cli` non include un tipo `Fixture`.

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

## Esempi di workflow {#workflow-examples}

### Setup di test di base {#basic-test-setup}

```bash
# Before tests
kysera test setup --clean --migrate --seed

# Run tests
npm test

# After tests
kysera test teardown
```

### Pipeline CI/CD {#cicd-pipeline}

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

### Test in parallelo {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## Best practice {#best-practices}

### 1. Usa l'isolamento tramite transazione {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

L'opzione più veloce: ogni test viene eseguito in una transazione che esegue il rollback.

### 2. Mantieni le fixture minimali {#2-keep-fixtures-minimal}

Solo i dati essenziali per i test. Usa le factory per i dati specifici dei singoli test.

### 3. Esegui la pulizia prima dei test {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

Garantisce uno stato iniziale coerente.

### 4. Separa il database di test {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

Non eseguire mai i test contro database di produzione o di sviluppo.
