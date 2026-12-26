---
title: "마이그레이션"
description: "데이터베이스 마이그레이션 전략"
slug: "/ko/docs/guides/migrations"
locale: "ko"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# 마이그레이션 {#migrations}

Kysera를 사용한 데이터베이스 마이그레이션 모범 사례입니다.

## 실행 및 복구 계약 {#execution-and-recovery-contract}

라이브러리와 CLI는 하나의 실행 엔진을 공유합니다. `useTransactions: true`를 설정하면
마이그레이션 본문, 이력 행, 체크섬이 동일한 트랜잭션에서 커밋됩니다.
PostgreSQL 어드바이저리 잠금과 마이그레이션 자체는 풀 크기가 1인 경우를 포함해
**동일한 연결**을 사용합니다. 잠금 획득은 설정 및 대기 중인 계획(pending-plan)
조회보다 먼저 수행됩니다. 동일한 러너 인스턴스에서 겹치는 호출은 거부되며,
별도의 러너들은 데이터베이스 잠금을 통해 조율됩니다.

라이브러리를 사용할 때는 트랜잭션을 명시적으로 활성화하세요(호환성을 위한 기본값은
`false`입니다). PostgreSQL과 SQLite는 트랜잭션 스키마 변경을 지원합니다. MySQL
DDL은 암묵적 커밋(implicit commit)을 발생시킬 수 있으므로, 트랜잭션 옵션을 사용해도
해당 구문을 롤백 안전하게 만들 수 없습니다. 확장/축소(expand/contract) 롤아웃과
검증된 복구 절차를 사용하세요.
[PostgreSQL 어드바이저리 잠금 계약](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
및 [MySQL 암묵적 커밋](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html)을
참고하세요. SQLite는 프로세스 간 어드바이저리 잠금이 없으므로, 동시 쓰기 작업은
busy 오류로 실패할 수 있습니다. 러너와 프레임워크 어댑터 모두 실패한 마이그레이션
본문을 맹목적으로 재시도하지 않습니다. 메일 전송과 같은 외부 부수 효과는 SQL과 함께
롤백되지 않습니다.

```ts
import { createMigrationRunner, createMigrationHistory } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  history: createMigrationHistory({
    checksumColumn: 'checksum',
    orderColumn: 'execution_order', // explicit opt-in for a new journal
  }),
  strictRollback: true,
  missingMigrationPolicy: 'error',
})

const report = await runner.inspect() // read-only; also works before setup
// report: executed, pending, drift, missingFiles, unknownChecksums
await runner.up()
```

`status()`, `inspect()` 및 드라이 런(dry run)은 테이블을 생성하거나 체크섬을 채택하지 않습니다.
`down(0)`은 아무것도 되돌리지 않으며, 음수, 소수 및 유한하지 않은 개수는 거부됩니다.
`strictRollback`은 `down` 함수를 실행하기 전에 전체 롤백 계획을 먼저 확인합니다.
`upTo`와 `reset`은 `up` 및 `down`과 동일한 플러그인 라이프사이클을 사용합니다.

각 마이그레이션의 내용을 검증하려면 안정적인 `checksum`을 제공하세요. CLI는
마이그레이션 파일을 해시합니다. 라이브러리는 의도적으로 `Function.toString()`을
해시하지 않습니다. 해당 문자열이 바뀌지 않아도 클로저가 변경될 수 있고, 동작이
바뀌지 않아도 빌드 도구가 문자열을 변경할 수 있기 때문입니다. `inspect().unknownChecksums`는
소스가 검증되었다는 뜻이 **아니라** 무결성을 확인할 수 없었음을 의미합니다.
`adoptChecksums()`는 명시적인 신뢰 결정이며, 누락된 체크섬을 채울 뿐 이미 기록된
값은 절대 교체하지 않습니다. `baseline(names)`는 DDL을 실행하지 않고 검토된
기존 스키마를 기록합니다. 두 작업 모두 마이그레이션 잠금을 획득하고 이력을 원자적으로
업데이트합니다.

기존 이력은 두 번째 원장으로 복사하는 대신 재사용할 수 있습니다:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn`은 다이제스트를 인라인으로 저장하며, `checksumTable`은 레거시
`name/checksum/recorded_at` 사이드카 테이블을 지원합니다. 둘 중 하나를 사용하세요.
구성된 인라인 체크섬 컬럼이 없으면 쓰기 설정 중에 추가됩니다. `orderColumn`은
더 엄격합니다. 기존 저널에 해당 컬럼이 이미 포함되어 있어야 하며, 러너는 정렬 컬럼을
조용히 추가하지 않습니다. 이 컬럼이 없으면 타임스탬프가 같을 때 마이그레이션 키로
폴백합니다. 정수형 저널은 숫자 버전 순서를 사용할 수 있습니다. `advisoryLockKey`로
배포된 잠금 식별자를 유지하세요. PostgreSQL 텍스트 식별자는 `hashtext`를 사용하여
기존 애플리케이션 잠금과 호환됩니다.

`MigrationChecksumError`는 변경된 마이그레이션이 어느 방향으로도 실행되지 못하게
중단합니다. `applied: true`가 설정된 `MigrationHookError`는 SQL은 커밋되었지만
사후 훅(after hook)이 실패했음을 의미합니다. 잠금 해제 실패는 성공적인 실행이 아니라
오류입니다. 연결이 끊어졌거나 커밋 확인이 불확실한 경우, 복구 조치를 취하기 전에
다시 연결하여 이력을 확인하세요. 운영 로그에는 원래 데이터베이스 원인을 남기고,
네트워크 오류만을 근거로 자동으로 재적용하지 마세요.

PostgreSQL 풀의 소유자는 비동기 풀/클라이언트 `error` 이벤트도 관찰해야 합니다.
쿼리 거부 처리만으로는 모든 연결 실패를 포괄하지 못합니다. 진단 전달은 마이그레이션
성공 여부와 분리하세요. 알림 전송 실패가 이미 커밋된 스키마 변경을 미적용
마이그레이션으로 되돌릴 수는 없습니다.

## 마이그레이션 생성 {#creating-migrations}

### CLI 사용 {#using-cli}

```bash
kysera migrate create add_users_table
```

### 수동 생성 {#manual-creation}

```typescript example
// migrations/001_create_users.ts
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## 마이그레이션 패턴 {#migration-patterns}

### 테이블 생성 {#creating-tables}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('posts')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('user_id', 'integer', col =>
      col.notNull().references('users.id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(255)', col => col.notNull())
    .addColumn('content', 'text')
    .addColumn('status', 'varchar(20)', col => col.notNull().defaultTo('draft'))
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .addColumn('updated_at', 'timestamp')
    .execute()

  // Create indexes
  await db.schema.createIndex('idx_posts_user_id').on('posts').column('user_id').execute()

  await db.schema.createIndex('idx_posts_status').on('posts').column('status').execute()
}
```

### 컬럼 추가 {#adding-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('avatar_url', 'varchar(500)')
    .addColumn('bio', 'text')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').dropColumn('avatar_url').dropColumn('bio').execute()
}
```

### 컬럼 수정 {#modifying-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // PostgreSQL
  await sql`ALTER TABLE users ALTER COLUMN name TYPE varchar(200)`.execute(db)

  // Or using schema builder
  await db.schema
    .alterTable('users')
    .alterColumn('name', col => col.setDataType('varchar(200)'))
    .execute()
}
```

### 인덱스 추가 {#adding-indexes}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // Simple index
  await db.schema.createIndex('idx_users_email').on('users').column('email').execute()

  // Composite index
  await db.schema
    .createIndex('idx_posts_created_user')
    .on('posts')
    .columns(['created_at', 'user_id'])
    .execute()

  // Unique index
  await db.schema
    .createIndex('idx_users_username')
    .on('users')
    .column('username')
    .unique()
    .execute()

  // Partial index (PostgreSQL)
  await sql`
    CREATE INDEX idx_active_users ON users (id)
    WHERE status = 'active'
  `.execute(db)
}
```

### 외래 키 추가 {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## 마이그레이션 실행 {#running-migrations}

### API 사용 {#using-api}

<!-- doc-snippet: skip -->
```typescript
import { createMigrationRunner, runMigrations } from '@kysera/migrations'
import type { Kysely } from 'kysely'

// Full control
const runner = createMigrationRunner(db, migrations)
const result = await runner.up()
const status = await runner.status()
await runner.down(1)

// One-liner
await runMigrations(db, migrations)

// With options
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true, // Wrap each migration in transaction
  logger: console // Enable logging
})
```

### 동시 배포(Advisory Lock) {#concurrent-deployments-advisory-lock}

두 애플리케이션 인스턴스가 동시에 마이그레이션을 실행하면 둘 다 동일한 대기 목록을
보고 모든 마이그레이션을 두 번씩 실행하게 됩니다. v0.9부터 러너는 데이터베이스
어드바이저리 잠금(기본 활성화)을 사용하여 동시 실행을 직렬화합니다:

- **PostgreSQL** — `lockTimeoutMs`까지 `pg_try_advisory_lock` 폴링
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — 동작 없음(설계상 단일 쓰기 전용)
- **MSSQL** — 아직 지원되지 않음(동작 없음)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

제한 시간 내에 잠금을 획득할 수 없으면 `up()`/`down()`은 `MigrationLockError`를
발생시킵니다. 다른 러너가 아직 마이그레이션 중일 가능성이 높습니다.

### CLI 사용 {#using-cli-1}

```bash
# Run all pending
kysera migrate up

# Run specific number
kysera migrate up --steps 2

# Preview
kysera migrate up --dry-run

# Rollback
kysera migrate down --steps 1

# Status
kysera migrate status
```

## 고급 {#advanced}

### 헬퍼로 마이그레이션 정의 {#defining-migrations-with-helpers}

`createMigration`과 `createMigrationWithMeta`는 마이그레이션 객체를 생성하며, `defineMigrations`는 객체 리터럴을 메타데이터가 포함된 마이그레이션 배열로 변환합니다:

```typescript standalone
import { createMigration, createMigrationWithMeta, defineMigrations } from '@kysera/migrations'

// Simple: name + up + optional down
const createUsers = createMigration(
  '001_create_users',
  async db => {
    await db.schema
      .createTable('users')
      .addColumn('id', 'serial', col => col.primaryKey())
      .execute()
  },
  async db => {
    await db.schema.dropTable('users').execute()
  }
)

// With metadata
const addPhone = createMigrationWithMeta('002_add_users_phone', {
  up: async db => {
    await db.schema.alterTable('users').addColumn('phone', 'varchar(20)').execute()
  },
  down: async db => {
    await db.schema.alterTable('users').dropColumn('phone').execute()
  },
  description: 'Add phone number to users',
  breaking: false,
  estimatedDuration: 100, // ms
  tags: ['users']
})

// Object syntax - keys become migration names
const migrations = defineMigrations({
  '001_create_users': {
    up: async db => { /* ... */ },
    down: async db => { /* ... */ },
    description: 'Create users table'
  },
  '002_add_users_phone': {
    up: async db => { /* ... */ },
    tags: ['users']
  }
})
```

### 부분 실행 및 베이스라이닝 {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### 러너 플러그인 {#runner-plugins}

`MigrationRunnerWithPlugins`는 각 마이그레이션 전후로 라이프사이클 훅(`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`)을 호출합니다. 패키지에는 두 가지 플러그인이 기본 포함되어 있습니다:

```typescript standalone
import type { Kysely } from 'kysely'
import { consoleLogger } from '@kysera/core'
import {
  createMigrationRunnerWithPlugins, createLoggingPlugin, createMetricsPlugin, type Migration
} from '@kysera/migrations'

async function apply<DB>(db: Kysely<DB>, migrations: Migration<DB>[]) {
  const metrics = createMetricsPlugin<DB>()
  const runner = await createMigrationRunnerWithPlugins<DB>(db, migrations, {
    plugins: [createLoggingPlugin<DB>(consoleLogger), metrics]
  })
  await runner.up()
  return metrics.getMetrics()
}
```

커스텀 플러그인은 `MigrationPlugin` 인터페이스를 구현합니다:

```typescript
import type { MigrationPlugin } from '@kysera/migrations'

const slackNotifier: MigrationPlugin = {
  name: 'slack-notifier',
  version: '1.0.0',
  async afterMigration(migration, operation, duration) {
    await notifySlack(`${migration.name} ${operation} completed in ${duration}ms`)
  },
  async onMigrationError(migration, operation, error) {
    await notifySlack(`${migration.name} ${operation} FAILED: ${String(error)}`)
  }
}
```

## 안전한 마이그레이션 {#safe-migrations}

### 비파괴적 변경 {#non-destructive-changes}

다운타임 없이 프로덕션에서 안전하게 실행할 수 있는 변경:

<!-- doc-snippet: skip -->
```typescript
// Safe: Add nullable column
await db.schema
  .alterTable('users')
  .addColumn('phone', 'varchar(20)')  // Nullable by default
  .execute()

// Safe: Add index concurrently (PostgreSQL)
await sql`
  CREATE INDEX CONCURRENTLY idx_users_phone ON users (phone)
`.execute(db)

// Safe: Add new table
await db.schema.createTable('audit_logs')./* ... */.execute()
```

### 파괴적 변경 {#destructive-changes}

신중한 계획이 필요한 변경:

```typescript
// Dangerous: Drop column
await db.schema.alterTable('users').dropColumn('legacy_field').execute()

// Dangerous: Change column type
await sql`ALTER TABLE users ALTER COLUMN age TYPE bigint`.execute(db)

// Dangerous: Add NOT NULL constraint
await db.schema
  .alterTable('users')
  .alterColumn('email', col => col.setNotNull())
  .execute()
```

### 파괴적 변경을 위한 안전한 패턴 {#safe-patterns-for-destructive-changes}

<!-- doc-snippet: skip -->
```typescript example
// Step 1: Add new nullable column
export async function up(db: Kysely<any>) {
  await db.schema.alterTable('users').addColumn('email_new', 'varchar(255)').execute()
}

// Step 2: Migrate data (separate migration)
export async function up(db: Kysely<any>) {
  await db
    .updateTable('users')
    .set(eb => ({ email_new: eb.ref('email') }))
    .execute()
}

// Step 3: Make new column not null, drop old (separate migration)
export async function up(db: Kysely<any>) {
  await db.schema
    .alterTable('users')
    .alterColumn('email_new', col => col.setNotNull())
    .dropColumn('email')
    .execute()

  await sql`ALTER TABLE users RENAME COLUMN email_new TO email`.execute(db)
}
```

## 모범 사례 {#best-practices}

### 1. 마이그레이션당 하나의 변경 {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. 항상 Down 마이그레이션 포함 {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. 가능한 경우 트랜잭션 사용 {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. 마이그레이션 테스트 {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  const result = await runner.up()
  expect(result.executed.length).toBeGreaterThan(0)

  const status = await runner.status()
  expect(status.pending).toHaveLength(0)

  await runner.reset()
  const statusAfterReset = await runner.status()
  expect(statusAfterReset.pending).toHaveLength(migrations.length)
})
```

### 5. 먼저 Dry Run 사용 {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. 프로덕션 마이그레이션 전 백업 {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### 원자적 마이그레이션 배치 {#atomic-migration-batches}

`useTransactions: true, transactionMode: 'batch', stopOnError: true`를 사용하면
전체 `up`, `upTo`, `down` 또는 `reset` 작업을 하나로 묶어 커밋할 수 있습니다.
러너는 어드바이저리 잠금을 획득하고, 동일한 연결에서 하나의 트랜잭션을 시작한 다음,
잠금을 해제하기 전에 모든 스키마 및 이력 변경 사항을 커밋합니다. 마이그레이션이
하나 실패하면 전체 배치가 롤백되며, 사후 마이그레이션 플러그인 훅은 커밋 후에만
실행됩니다. 사후 훅 실패는 여전히 `applied: true`가 설정된 `MigrationHookError`를
보고합니다.

기본값인 `transactionMode: 'migration'`은 각 마이그레이션을 개별적으로 커밋합니다.
배치 모드는 MySQL(암묵적 DDL 커밋) 및 호출자가 소유한 트랜잭션을 허용하지 않으며,
루트 Kysely 핸들과 `stopOnError: true`를 필요로 합니다. 드라이 런은 여전히 읽기
전용으로 유지됩니다. 긴 배치는 잠금을 더 오래 유지하므로, 전체 배치 원자성이
애플리케이션 배포 계약의 일부일 때만 이 모드를 선택하세요.

### PostgreSQL 스키마 확인 {#postgresql-schema-resolution}

이력 어댑터는 한정되지 않은(unqualified) 저널 이름을 연결의 `search_path`를 통해
확인하며, 여기에는 후속 스키마로의 폴백도 포함됩니다. 저널이 고정된 스키마에
위치해야 하는 경우 `schema`를 명시적으로 설정하세요. 검사와 쓰기 작업이 동일한
릴레이션을 참조하므로 테넌트 저널이 public 저널과 혼동되지 않습니다.
