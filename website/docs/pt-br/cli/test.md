---
title: "test"
description: "Comandos de ambiente de teste"
slug: "/pt-br/docs/cli/test"
locale: "pt-br"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

Configuração e gerenciamento de ambientes de teste.

## Comandos {#commands}

### setup {#setup}

Configura o ambiente de teste.

```bash
kysera test setup
```

**Opções:**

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

**Estratégias de isolamento:**

- `transaction` - Usa transações (mais rápida)
- `schema` - Schema separado por teste
- `database` - Banco de dados separado por teste

**Exemplos:**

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

Popula o banco de dados de teste.

```bash
kysera test seed
```

**Opções:**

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

**Exemplos:**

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

Gerencia fixtures de teste.

```bash
kysera test fixtures
```

**Opções:**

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

**Exemplos:**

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

Limpa o ambiente de teste.

```bash
kysera test teardown
```

**Opções:**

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

## Formato de fixtures {#fixture-format}

### Fixtures JSON {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### Fixtures JavaScript/TypeScript {#javascripttypescript-fixtures}

Um módulo de fixture exporta por padrão um objeto com a `table` de destino e suas linhas de `data`. A API pública de `@kysera/cli` não inclui um tipo `Fixture`.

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

## Exemplos de fluxo de trabalho {#workflow-examples}

### Configuração básica de testes {#basic-test-setup}

```bash
# Before tests
kysera test setup --clean --migrate --seed

# Run tests
npm test

# After tests
kysera test teardown
```

### Pipeline de CI/CD {#cicd-pipeline}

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

### Testes em paralelo {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## Boas práticas {#best-practices}

### 1. Use isolamento por transação {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

Opção mais rápida — cada teste é executado em uma transação que é revertida.

### 2. Mantenha as fixtures mínimas {#2-keep-fixtures-minimal}

Apenas os dados essenciais para os testes. Use factories para dados específicos de cada teste.

### 3. Limpe antes das execuções de teste {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

Garante um estado inicial consistente.

### 4. Separe o banco de dados de teste {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

Nunca teste contra bancos de dados de produção ou desenvolvimento.
