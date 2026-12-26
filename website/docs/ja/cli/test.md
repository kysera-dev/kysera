---
title: "test"
description: "テスト環境コマンド"
slug: "/ja/docs/cli/test"
locale: "ja"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

テスト環境のセットアップおよび管理を行います。

## コマンド {#commands}

### setup {#setup}

テスト環境をセットアップします。

```bash
kysera test setup
```

**オプション:**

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

**分離戦略:**

- `transaction` - トランザクションを使用（最速）
- `schema` - テストごとにスキーマを分離
- `database` - テストごとにデータベースを分離

**使用例:**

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

テスト用データベースにシードデータを投入します。

```bash
kysera test seed
```

**オプション:**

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

**使用例:**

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

テストフィクスチャを管理します。

```bash
kysera test fixtures
```

**オプション:**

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

**使用例:**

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

テスト環境をクリーンアップします。

```bash
kysera test teardown
```

**オプション:**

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

## フィクスチャ形式 {#fixture-format}

### JSON フィクスチャ {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### JavaScript/TypeScript フィクスチャ {#javascripttypescript-fixtures}

フィクスチャモジュールは、対象の `table` とその `data` 行を含むオブジェクトをデフォルトエクスポートします。なお、`@kysera/cli` のパブリック API には `Fixture` 型は含まれていません。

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

## ワークフロー例 {#workflow-examples}

### 基本的なテストセットアップ {#basic-test-setup}

```bash
# Before tests
kysera test setup --clean --migrate --seed

# Run tests
npm test

# After tests
kysera test teardown
```

### CI/CD パイプライン {#cicd-pipeline}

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

### 並列テスト {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## ベストプラクティス {#best-practices}

### 1. トランザクション分離を使用する {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

最も高速なオプションです。各テストはロールバックされるトランザクション内で実行されます。

### 2. フィクスチャを最小限に保つ {#2-keep-fixtures-minimal}

テストに不可欠なデータのみを含めます。テスト固有のデータにはファクトリーを使用してください。

### 3. テスト実行前にクリーンアップする {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

一貫した開始状態を保証します。

### 4. テスト用データベースを分離する {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

本番データベースや開発データベースに対してテストを実行しないでください。
