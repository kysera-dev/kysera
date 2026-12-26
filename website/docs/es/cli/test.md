---
title: "test"
description: "Comandos para el entorno de pruebas"
slug: "/es/docs/cli/test"
locale: "es"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

Configuración y gestión del entorno de pruebas.

## Comandos {#commands}

### setup {#setup}

Configura el entorno de pruebas.

```bash
kysera test setup
```

**Opciones:**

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

**Estrategias de aislamiento:**

- `transaction` - Usa transacciones (la más rápida)
- `schema` - Esquema separado por prueba
- `database` - Base de datos separada por prueba

**Ejemplos:**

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

Siembra datos iniciales en la base de datos de pruebas.

```bash
kysera test seed
```

**Opciones:**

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

**Ejemplos:**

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

Gestiona fixtures de prueba.

```bash
kysera test fixtures
```

**Opciones:**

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

**Ejemplos:**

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

Limpia el entorno de pruebas.

```bash
kysera test teardown
```

**Opciones:**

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

Un módulo de fixture exporta por defecto un objeto con la `table` destino y sus filas en `data`. La API pública de `@kysera/cli` no incluye un tipo `Fixture`.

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

## Ejemplos de flujo de trabajo {#workflow-examples}

### Configuración básica de pruebas {#basic-test-setup}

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

### Pruebas en paralelo {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## Buenas prácticas {#best-practices}

### 1. Usa aislamiento por transacciones {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

La opción más rápida: cada prueba se ejecuta en una transacción que se revierte.

### 2. Mantén los fixtures mínimos {#2-keep-fixtures-minimal}

Solo los datos esenciales para las pruebas. Usa factorías para datos específicos de cada prueba.

### 3. Limpia antes de ejecutar pruebas {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

Garantiza un estado inicial coherente.

### 4. Separa la base de datos de pruebas {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

Nunca ejecutes pruebas contra bases de datos de producción o desarrollo.
