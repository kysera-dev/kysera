---
title: "test"
description: "测试环境管理命令"
slug: "/zh/docs/cli/test"
locale: "zh"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

测试环境初始化与管理。

## 命令 {#commands}

### setup {#setup}

初始化测试环境。

```bash
kysera test setup
```

**选项：**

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

**隔离策略：**

- `transaction` - 使用事务（速度最快）
- `schema` - 每个测试使用独立的 schema
- `database` - 每个测试使用独立的数据库

**示例：**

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

向测试数据库填充测试数据。

```bash
kysera test seed
```

**选项：**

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

**示例：**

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

管理测试夹具（fixtures）。

```bash
kysera test fixtures
```

**选项：**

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

**示例：**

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

清理测试环境。

```bash
kysera test teardown
```

**选项：**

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

## 夹具格式 {#fixture-format}

### JSON 夹具 {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### JavaScript/TypeScript 夹具 {#javascripttypescript-fixtures}

夹具模块默认导出一个包含目标 `table` 和对应 `data` 数据行的对象。`@kysera/cli` 的公共 API 中不包含 `Fixture` 类型。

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

## 工作流示例 {#workflow-examples}

### 基础测试配置 {#basic-test-setup}

```bash
# Before tests
kysera test setup --clean --migrate --seed

# Run tests
npm test

# After tests
kysera test teardown
```

### CI/CD 流水线 {#cicd-pipeline}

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

### 并行测试 {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## 最佳实践 {#best-practices}

### 1. 使用事务隔离 {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

速度最快的选择——每个测试都在事务中运行并在结束后回滚。

### 2. 保持夹具精简 {#2-keep-fixtures-minimal}

仅包含测试所需的核心数据。特定测试的数据请使用工厂函数生成。

### 3. 运行测试前进行清理 {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

确保测试起始状态一致。

### 4. 使用独立的测试数据库 {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

切勿在生产数据库或开发数据库上运行测试。
