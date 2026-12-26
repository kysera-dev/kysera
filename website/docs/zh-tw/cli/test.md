---
title: "test"
description: "測試環境管理指令"
slug: "/zh-tw/docs/cli/test"
locale: "zh-tw"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

測試環境的設定與管理。

## 指令 {#commands}

### setup {#setup}

設定測試環境。

```bash
kysera test setup
```

**選項：**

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

**隔離策略：**

- `transaction` - 使用交易（最快）
- `schema` - 每個測試使用獨立 schema
- `database` - 每個測試使用獨立資料庫

**範例：**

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

為測試資料庫植入種子資料（seed）。

```bash
kysera test seed
```

**選項：**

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

**範例：**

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

管理測試固定資料（fixture）。

```bash
kysera test fixtures
```

**選項：**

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

**範例：**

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

清理測試環境。

```bash
kysera test teardown
```

**選項：**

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

## Fixture 格式 {#fixture-format}

### JSON Fixture {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### JavaScript/TypeScript Fixture {#javascripttypescript-fixtures}

Fixture 模組會預設匯出（default-export）一個包含目標 `table` 與其 `data` 資料列的物件。`@kysera/cli` 的公開 API 並未包含 `Fixture` 型別。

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

## 工作流程範例 {#workflow-examples}

### 基本測試設定 {#basic-test-setup}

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

### 平行測試 {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## 最佳實踐 {#best-practices}

### 1. 使用交易隔離 {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

最快的選項——每個測試都在會自動復原的交易中執行。

### 2. 維持精簡的 Fixture {#2-keep-fixtures-minimal}

僅保留測試所需的必要資料。針對特定測試用的資料，請使用工廠函式產生。

### 3. 在執行測試前清理環境 {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

確保一致的初始狀態。

### 4. 分離測試資料庫 {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

切勿直接針對正式環境或開發環境的資料庫進行測試。
