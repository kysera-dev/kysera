---
title: "db"
description: "데이터베이스 유틸리티 명령어"
slug: "/ko/docs/cli/db"
locale: "ko"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

데이터베이스 관리 유틸리티입니다.

## 명령어 {#commands}

| 명령어 | 설명 |
| --- | --- |
| `seed` | 데이터베이스 시더 실행 |
| `reset` | 모든 테이블 삭제 후 마이그레이션 재실행 |
| `tables` | 데이터베이스 테이블 목록 조회 |
| `dump` | 데이터베이스 스키마 및 데이터 내보내기 |
| `restore` | 덤프에서 데이터베이스 복원 |
| `introspect` | 데이터베이스 스키마 분석 |
| `console` | 대화형 데이터베이스 콘솔 |

### seed {#seed}

데이터베이스 시더를 실행합니다.

```bash
kysera db seed
```

**옵션:**

```
-f, --file <path>         Specific seed file to run
-d, --directory <path>    Seed directory (default: ./seeds)
--fresh                   Clear tables before seeding (destructive)
--dry-run                 Show what would execute
--transaction             Run in single transaction
-v, --verbose             Detailed output
--json                    Output results as JSON
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**예제:**

```bash
# Run all seeds
kysera db seed

# Run specific seed file
kysera db seed --file seeds/users.ts

# Preview the destructive reset on a disposable database
kysera db seed --fresh --dry-run

# Preview
kysera db seed --dry-run
```

`--fresh` 옵션을 사용하면 CLI가 시드 트랜잭션에 진입하기 **전에** 테이블을 비웁니다. `--transaction`은 시드 함수만 감쌉니다. `--fresh`는 폐기 가능한 데이터베이스에서만 사용하세요. 단일 `--file`을 지정하더라도 정리 대상이 해당 파일의 대상 테이블로 제한되지 않습니다.

### reset {#reset}

데이터베이스를 초기화합니다: **모든 테이블을 삭제**(CASCADE)한 뒤 모든 마이그레이션을 다시 실행합니다.

```bash
kysera db reset
```

:::danger{title="파괴적 작업"}
이는 truncate가 아닙니다. 모든 테이블과 데이터가 삭제(DROP)되고 마이그레이션을 통해 스키마가 다시 구축됩니다. 특정 테이블을 제외할 수 있는 방법은 없습니다. 먼저 백업을 생성하세요(`kysera db dump -o backup.sql`).
:::

**옵션:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

데이터베이스 테이블 목록을 조회합니다.

```bash
kysera db tables
```

**옵션:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**출력:**

```
Database Tables
===============

users (4 columns)
  id          serial       PRIMARY KEY
  email       varchar(255) NOT NULL UNIQUE
  name        varchar(100) NOT NULL
  created_at  timestamp    NOT NULL

posts (5 columns)
  id          serial       PRIMARY KEY
  user_id     integer      REFERENCES users(id)
  title       varchar(255) NOT NULL
  content     text
  created_at  timestamp    NOT NULL

Total: 2 tables
```

### dump {#dump}

데이터베이스 스키마와 데이터를 내보냅니다.

```bash
kysera db dump
```

**옵션:**

```
-o, --output <file>       Output file path
-t, --tables <list>       Comma-separated table names
--data-only               Export data only (no schema)
--schema-only             Export schema only (no data)
-f, --format <type>       Format: sql, json (default: sql)
--json                    Output dump summary as JSON
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**예제:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

덤프에서 데이터베이스를 복원합니다.

```bash
kysera db restore <file>
```

**옵션:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**예제:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

데이터베이스 스키마를 인트로스펙션하고 TypeScript 타입을 생성합니다.

```bash
kysera db introspect [table]
```

**옵션:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**예제:**

```bash
# List all tables with summary
kysera db introspect

# Introspect specific table
kysera db introspect users

# Show detailed information with TypeScript types
kysera db introspect users --detailed

# Output as JSON
kysera db introspect --json

# Introspect in specific schema
kysera db introspect --schema tenant_acme
```

### console {#console}

대화형 데이터베이스 콘솔(REPL)입니다.

```bash
kysera db console
```

**옵션:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

파괴적인 구문(DROP, DELETE, TRUNCATE 등)은 실행 전 확인 프롬프트를 표시합니다. `--force`는 이 프롬프트를 건너뛰며, 스크립트에서 `-e`를 통해 구문을 파이핑할 때 필요합니다.

**콘솔 명령어:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**예제:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## 시드 파일 구조 {#seed-file-structure}

```typescript example standalone
// seeds/users.ts
import type { Kysely } from 'kysely'
import type { SeedContext } from '@kysera/cli'

interface SeedDatabase {
  users: { email: string; name: string }
}

export async function seed(db: Kysely<SeedDatabase>, context?: SeedContext): Promise<void> {
  if (context?.dryRun) return
  await db
    .insertInto('users')
    .values([
      { email: 'admin@example.com', name: 'Admin' },
      { email: 'user@example.com', name: 'User' }
    ])
    .execute()
}
```

러너는 `dryRun`, `verbose`, `factory`, `logger`를 포함한 `SeedContext`를 제공합니다. CLI 드라이 런(dry run)은 시드 함수를 실행하지 않고 선택된 파일 목록만 표시합니다. 이 예제는 `dryRun: true`를 전달하는 직접 호출도 함께 가드합니다.

## 모범 사례 {#best-practices}

### 1. 시드에 트랜잭션 사용하기 {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. 시드 파일 순서 지정하기 {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. 초기화 전 백업하기 {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
