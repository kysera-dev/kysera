---
title: "test"
description: "Commandes de gestion de l'environnement de test"
slug: "/fr/docs/cli/test"
locale: "fr"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

Configuration et gestion de l'environnement de test.

## Commandes {#commands}

### setup {#setup}

Configure l'environnement de test.

```bash
kysera test setup
```

**Options :**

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

**Stratégies d'isolation :**

- `transaction` - Utiliser des transactions (la plus rapide)
- `schema` - Schéma distinct par test
- `database` - Base de données distincte par test

**Exemples :**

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

Alimente la base de données de test.

```bash
kysera test seed
```

**Options :**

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

**Exemples :**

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

Gère les fixtures de test.

```bash
kysera test fixtures
```

**Options :**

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

**Exemples :**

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

Nettoie l'environnement de test.

```bash
kysera test teardown
```

**Options :**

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

## Format des fixtures {#fixture-format}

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

Un module de fixture exporte par défaut un objet contenant la cible `table` et ses lignes `data`. L'API publique de `@kysera/cli` n'inclut pas de type `Fixture`.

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

## Exemples de workflows {#workflow-examples}

### Configuration de test de base {#basic-test-setup}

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

### Tests en parallèle {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## Bonnes pratiques {#best-practices}

### 1. Utiliser l'isolation par transaction {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

L'option la plus rapide — chaque test s'exécute dans une transaction qui est ensuite annulée.

### 2. Garder des fixtures minimales {#2-keep-fixtures-minimal}

N'incluez que les données essentielles pour les tests. Utilisez des fabriques pour les données spécifiques à chaque test.

### 3. Nettoyer avant d'exécuter les tests {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

Garantit un état initial cohérent.

### 4. Séparer la base de données de test {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

Ne lancez jamais de tests sur des bases de données de production ou de développement.
