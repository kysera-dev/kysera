---
title: "test"
description: "Test ortamı komutları"
slug: "/tr/docs/cli/test"
locale: "tr"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

Test ortamı kurulumu ve yönetimi.

## Komutlar {#commands}

### setup {#setup}

Test ortamını kurun.

```bash
kysera test setup
```

**Seçenekler:**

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

**İzolasyon Stratejileri:**

- `transaction` - Transaction kullanır (en hızlı)
- `schema` - Test başına ayrı şema
- `database` - Test başına ayrı veritabanı

**Örnekler:**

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

Test veritabanına başlangıç verisi (seed) ekleyin.

```bash
kysera test seed
```

**Seçenekler:**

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

**Örnekler:**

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

Test fixture'larını yönetin.

```bash
kysera test fixtures
```

**Seçenekler:**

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

**Örnekler:**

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

Test ortamını temizleyin.

```bash
kysera test teardown
```

**Seçenekler:**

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

## Fixture Biçimi {#fixture-format}

### JSON Fixture'ları {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### JavaScript/TypeScript Fixture'ları {#javascripttypescript-fixtures}

Bir fixture modülü, hedef `table` ve onun `data` satırlarını içeren bir nesneyi varsayılan olarak dışa aktarır (default export). `@kysera/cli` genel API'si bir `Fixture` tipi içermez.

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

## İş Akışı Örnekleri {#workflow-examples}

### Temel Test Kurulumu {#basic-test-setup}

```bash
# Before tests
kysera test setup --clean --migrate --seed

# Run tests
npm test

# After tests
kysera test teardown
```

### CI/CD Pipeline {#cicd-pipeline}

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

### Paralel Test {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## En İyi Uygulamalar {#best-practices}

### 1. Transaction İzolasyonu Kullanın {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

En hızlı seçenek — her test, geri alınan (rollback) bir transaction içinde çalışır.

### 2. Fixture'ları Minimal Tutun {#2-keep-fixtures-minimal}

Yalnızca testler için gerekli temel verileri tutun. Teste özgü veriler için factory'ler kullanın.

### 3. Test Çalıştırmalarından Önce Temizleyin {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

Tutarlı bir başlangıç durumu sağlar.

### 4. Test Veritabanını Ayırın {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

Asla üretim (production) veya geliştirme (development) veritabanları üzerinde test çalıştırmayın.
