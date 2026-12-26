---
title: "test"
description: "테스트 환경 명령어"
slug: "/ko/docs/cli/test"
locale: "ko"
canonicalId: "cli/test"
canonicalSha256: "254241919b70cf65"
---

# kysera test {#kysera-test}

테스트 환경 설정 및 관리 명령어입니다.

## 명령어 {#commands}

### setup {#setup}

테스트 환경을 설정합니다.

```bash
kysera test setup
```

**옵션:**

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

**격리 전략:**

- `transaction` - 트랜잭션 사용 (가장 빠름)
- `schema` - 테스트별 스키마 분리
- `database` - 테스트별 데이터베이스 분리

**예제:**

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

테스트 데이터베이스에 시드 데이터를 넣습니다.

```bash
kysera test seed
```

**옵션:**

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

**예제:**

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

테스트 픽스처를 관리합니다.

```bash
kysera test fixtures
```

**옵션:**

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

**예제:**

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

테스트 환경을 정리합니다.

```bash
kysera test teardown
```

**옵션:**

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

## 픽스처 형식 {#fixture-format}

### JSON 픽스처 {#json-fixtures}

```json
// fixtures/users.json
{
  "users": [
    { "email": "admin@test.com", "name": "Admin", "role": "admin" },
    { "email": "user@test.com", "name": "User", "role": "user" }
  ]
}
```

### JavaScript/TypeScript 픽스처 {#javascripttypescript-fixtures}

픽스처 모듈은 대상 `table`과 해당 `data` 행을 담은 객체를 기본 내보내기(default export)합니다. `@kysera/cli`의 공개 API에는 `Fixture` 타입이 포함되어 있지 않습니다.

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

## 워크플로 예제 {#workflow-examples}

### 기본 테스트 설정 {#basic-test-setup}

```bash
# Before tests
kysera test setup --clean --migrate --seed

# Run tests
npm test

# After tests
kysera test teardown
```

### CI/CD 파이프라인 {#cicd-pipeline}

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

### 병렬 테스트 {#parallel-testing}

```bash
# Setup with parallel support
kysera test setup --parallel --isolation schema

# Tests can run in parallel using separate schemas
npm test -- --parallel
```

## 모범 사례 {#best-practices}

### 1. 트랜잭션 격리 사용하기 {#1-use-transaction-isolation}

```bash
kysera test setup --isolation transaction
```

가장 빠른 옵션입니다. 각 테스트는 실행 후 롤백되는 트랜잭션 내에서 동작합니다.

### 2. 픽스처를 최소한으로 유지하기 {#2-keep-fixtures-minimal}

테스트에 꼭 필요한 데이터만 유지하세요. 테스트별 고유 데이터에는 팩토리를 사용하세요.

### 3. 테스트 실행 전 정리하기 {#3-clean-before-test-runs}

```bash
kysera test setup --clean
```

일관된 시작 상태를 보장합니다.

### 4. 테스트 데이터베이스 분리하기 {#4-separate-test-database}

```bash
kysera test setup -d myapp_test
```

프로덕션 또는 개발 데이터베이스를 대상으로 테스트하지 마세요.
