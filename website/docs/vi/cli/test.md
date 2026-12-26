---
title: "test"
description: "Các lệnh quản lý môi trường kiểm thử"
slug: "/vi/docs/cli/test"
locale: "vi"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

Thiết lập và quản lý môi trường kiểm thử.

## Các lệnh {#commands}

### setup {#setup}

Thiết lập môi trường kiểm thử.

```bash
kysera test setup
```

**Tùy chọn:**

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

**Chiến lược cô lập:**

- `transaction` - Sử dụng transaction (nhanh nhất)
- `schema` - Tách riêng schema cho mỗi bài kiểm thử
- `database` - Tách riêng cơ sở dữ liệu cho mỗi bài kiểm thử

**Ví dụ:**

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

Nạp dữ liệu mẫu cho cơ sở dữ liệu kiểm thử.

```bash
kysera test seed
```

**Tùy chọn:**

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

**Ví dụ:**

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

Quản lý các fixture kiểm thử.

```bash
kysera test fixtures
```

**Tùy chọn:**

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

**Ví dụ:**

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

Dọn dẹp môi trường kiểm thử.

```bash
kysera test teardown
```

**Tùy chọn:**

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

## Định dạng Fixture {#fixture-format}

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

Một module fixture sẽ export default một đối tượng chứa `table` đích và các hàng dữ liệu `data` của nó. API công khai của `@kysera/cli` không bao gồm kiểu `Fixture`.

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

## Ví dụ quy trình làm việc {#workflow-examples}

### Thiết lập kiểm thử cơ bản {#basic-test-setup}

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

### Kiểm thử song song {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## Thực hành tốt nhất {#best-practices}

### 1. Sử dụng cô lập bằng Transaction {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

Tùy chọn nhanh nhất - mỗi bài kiểm thử chạy trong một transaction và được rollback sau đó.

### 2. Giữ Fixture tối giản {#2-keep-fixtures-minimal}

Chỉ giữ dữ liệu thiết yếu cho kiểm thử. Hãy dùng factory cho dữ liệu riêng của từng bài kiểm thử.

### 3. Dọn dẹp trước khi chạy kiểm thử {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

Đảm bảo trạng thái khởi đầu nhất quán.

### 4. Tách riêng cơ sở dữ liệu kiểm thử {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

Không bao giờ chạy kiểm thử trên cơ sở dữ liệu production hoặc development.
