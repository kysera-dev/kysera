---
title: "@kysera/migrations"
description: "마이그레이션 시스템 API 레퍼런스"
slug: "/ko/docs/api/migrations"
locale: "ko"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

가볍고 타입 안전한 데이터베이스 마이그레이션 시스템입니다.

## 설치 {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## 개요 {#overview}

**종속성:** @kysera/core
**피어 종속성:** kysely >=0.29.0 및 zod ^4.3.6 — 모두 필수

Zod 옵션 스키마(`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`)는
Input/Output 타입 및 `parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition` 헬퍼와 함께
패키지 루트에서 내보내집니다. 동일한 스키마는 마이그레이션 설정을 검증하는
도구를 위해 `@kysera/migrations/schemas` 서브패스 내보내기에서도 사용할 수 있습니다.

## 이력 및 무결성 {#history-and-integrity}

`createMigrationHistory(options)`는 SQL 저널을 구성합니다. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` 및 `MigrationInspection`은
어댑터와 읽기 전용 무결성 리포트를 설명합니다. 러너는 실행 및 상태 조회 외에도
`inspect()`, `baseline(names)` 및 `adoptChecksums()`를 제공합니다.
`MigrationChecksumError`는 이미 적용된 마이그레이션의 내용 변경을 식별하고,
`MigrationHookError`는 커밋 이후 실패한 콜백을 식별합니다. 트랜잭션 보장,
레거시 저널 및 안전한 복구 방법에 대해서는 [실행 및 복구 계약](/ko/docs/guides/migrations#execution-and-recovery-contract)을 참조하세요.

## 마이그레이션 생성 {#creating-migrations}

### createMigration {#createmigration}

간단한 마이그레이션을 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function createMigration(
  name: string,
  up: (db: Kysely<any>) => Promise<void>,
  down?: (db: Kysely<any>) => Promise<void>
): Migration

interface Migration {
  name: string
  up: (db: Kysely<any>) => Promise<void>
  down?: (db: Kysely<any>) => Promise<void>
}
```

### 예제 {#example}

```typescript standalone
import { createMigration } from '@kysera/migrations'
import { sql } from 'kysely'

const migrations = [
  createMigration(
    '001_create_users',
    async db => {
      await db.schema
        .createTable('users')
        .addColumn('id', 'serial', col => col.primaryKey())
        .addColumn('email', 'varchar(255)', col => col.notNull().unique())
        .addColumn('name', 'varchar(100)', col => col.notNull())
        .addColumn('created_at', 'timestamp', col =>
          col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`)
        )
        .execute()
    },
    async db => {
      await db.schema.dropTable('users').execute()
    }
  )
]
```

### createMigrationWithMeta {#createmigrationwithmeta}

메타데이터가 포함된 마이그레이션을 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function createMigrationWithMeta(
  name: string,
  options: {
    up: (db: Kysely<any>) => Promise<void>
    down?: (db: Kysely<any>) => Promise<void>
    description?: string
    breaking?: boolean
    estimatedDuration?: number
    tags?: string[]
  }
): MigrationWithMeta
```

### defineMigrations {#definemigrations}

여러 마이그레이션을 간결하게 정의합니다.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### 예제 {#example-1}

<!-- doc-snippet: skip -->
```typescript
const migrations = defineMigrations({
  '001_create_users': {
    description: 'Create users table',
    up: async (db) => {
      await db.schema.createTable('users')./* ... */.execute()
    },
    down: async (db) => {
      await db.schema.dropTable('users').execute()
    }
  },
  '002_add_posts': {
    description: 'Create posts table',
    breaking: false,
    up: async (db) => { /* ... */ },
    down: async (db) => { /* ... */ }
  }
})
```

## 설정 {#setup}

### setupMigrations {#setupmigrations}

`migrations` 기록 테이블(`name` 기본 키 + `executed_at`)을 생성합니다.
멱등성을 가지므로 여러 번 실행해도 안전합니다. 마이그레이션 러너가 첫 번째
데이터베이스 접근 전에 자동으로 호출하므로, 커스텀 도구를 구현하는 경우가
아니라면 직접 호출할 필요가 없습니다.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## 마이그레이션 러너 {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

마이그레이션 러너를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function createMigrationRunner(
  db: Kysely<any>,
  migrations: Migration[],
  options?: MigrationRunnerOptions
): MigrationRunner

interface MigrationRunnerOptions {
  dryRun?: boolean
  logger?: KyseraLogger
  useTransactions?: boolean
  stopOnError?: boolean
  verbose?: boolean
  /** Serialize concurrent runners via a database advisory lock (default: true) */
  advisoryLock?: boolean
  /** How long to wait for the advisory lock before failing (default: 60000) */
  lockTimeoutMs?: number
}
```

`advisoryLock`이 활성화된 경우(기본값), 여러 애플리케이션 인스턴스에서 동시에
실행되는 `up()` 호출은 데이터베이스 권고 잠금(advisory lock)을 통해 직렬화되며,
`lockTimeoutMs` 내에 잠금을 획득하지 못한 러너는 `MigrationLockError`를
발생시킵니다. 드라이 런(dry run)에서는 잠금을 건너뜁니다.

권고 잠금은 **PostgreSQL** (`pg_try_advisory_lock`), **MySQL** (`GET_LOCK`),
**MSSQL** (`@LockOwner = 'Session'` 옵션이 적용된 `sp_getapplock` — 러너의 개별
문장 간에도 잠금이 유지되며 `sp_releaseapplock`으로 해제됨)에 대해 구현되어
있습니다. 권고 잠금은 세션 범위이므로 모든 방언(dialect)에서 잠금 획득과 해제는
단일 풀링된 연결에 고정됩니다. SQLite에서는 이 옵션이 아무 동작도 하지 않습니다
(설계상 단일 라이터 구조).

MSSQL은 `sp_getapplock` 결과 코드를 다음과 같이 매핑합니다: `0`/`1`(획득됨, 대기 후
획득됨)은 성공, `-1`(`lockTimeoutMs` 이후 시간 초과)은 `MigrationLockError` 발생,
`-2`(취소됨), `-3`(데드락 희생자), `-999`(잘못된 호출)는 코드가 명시된
`DatabaseError`를 발생시킵니다.

### 러너 메서드 {#runner-methods}

<!-- doc-snippet: skip -->
```typescript
class MigrationRunner {
  // Run all pending migrations
  async up(): Promise<MigrationResult>

  // Rollback migrations (default: 1 step)
  async down(steps = 1): Promise<MigrationResult>

  // Get status
  async status(): Promise<MigrationStatus>

  // Reset all migrations
  async reset(): Promise<MigrationResult>

  // Run up to specific migration
  async upTo(targetName: string): Promise<MigrationResult>

  // Get executed migrations
  async getExecutedMigrations(): Promise<string[]>

  // Manual marking
  async markAsExecuted(name: string): Promise<void>
  async markAsRolledBack(name: string): Promise<void>
}
```

### MigrationResult {#migrationresult}

```typescript
interface MigrationResult {
  executed: string[]
  skipped: string[]
  failed: string[]
  duration: number
  dryRun: boolean
}
```

### MigrationStatus {#migrationstatus}

```typescript
interface MigrationStatus {
  executed: string[]
  pending: string[]
  total: number
}
```

### 예제 {#example-2}

```typescript
import { createMigrationRunner } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  verbose: true
})

// Run all pending
const result = await runner.up()
console.log(`Executed: ${result.executed.join(', ')}`)

// Check status
const status = await runner.status()
console.log(`Pending: ${status.pending.length}`)

// Rollback last migration
await runner.down(1)

// Reset all
await runner.reset()
```

## 한 줄 실행 함수 {#one-liner-functions}

### runMigrations {#runmigrations}

<!-- doc-snippet: skip -->
```typescript
async function runMigrations(
  db: Kysely<any>,
  migrations: Migration[],
  options?: MigrationRunnerOptions
): Promise<MigrationResult>
```

### rollbackMigrations {#rollbackmigrations}

<!-- doc-snippet: skip -->
```typescript
async function rollbackMigrations(
  db: Kysely<any>,
  migrations: Migration[],
  steps?: number,
  options?: MigrationRunnerOptions
): Promise<MigrationResult>
```

### getMigrationStatus {#getmigrationstatus}

<!-- doc-snippet: skip -->
```typescript
async function getMigrationStatus(
  db: Kysely<any>,
  migrations: Migration[],
  options?: Pick<MigrationRunnerOptions, 'logger' | 'verbose'>
): Promise<MigrationStatus>
```

### 예제 {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## 드라이 런 {#dry-run}

실행하지 않고 마이그레이션을 미리 봅니다:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## 플러그인 시스템 {#plugin-system}

### MigrationPlugin {#migrationplugin}

```typescript
interface MigrationPlugin {
  name: string
  version: string
  onInit?(runner: MigrationRunner): Promise<void> | void
  beforeMigration?(migration: Migration, operation: 'up' | 'down'): Promise<void> | void
  afterMigration?(
    migration: Migration,
    operation: 'up' | 'down',
    duration: number
  ): Promise<void> | void
  onMigrationError?(
    migration: Migration,
    operation: 'up' | 'down',
    error: unknown
  ): Promise<void> | void
}
```

### 내장 플러그인 {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

각 플러그인의 `onInit` 훅을 `await`하고 `MigrationRunnerWithPlugins` 인스턴스를
반환하는 비동기 팩토리입니다.

<!-- doc-snippet: skip -->
```typescript
async function createMigrationRunnerWithPlugins<DB = unknown>(
  db: Kysely<DB>,
  migrations: Migration<DB>[],
  options?: MigrationRunnerWithPluginsOptions<DB>
): Promise<MigrationRunnerWithPlugins<DB>>

interface MigrationRunnerWithPluginsOptions<DB = unknown> extends MigrationRunnerOptions {
  /** Plugins to apply */
  plugins?: MigrationPlugin<DB>[]
}
```

### MigrationRunnerWithPlugins {#migrationrunnerwithplugins}

`MigrationRunner`의 하위 클래스로, `up()` 및 `down()`을 재정의하여 각 마이그레이션
전후에 플러그인 라이프사이클 훅(`beforeMigration`, `afterMigration`,
`onMigrationError`)을 호출합니다. 다른 모든 러너 메서드는 변경 없이 상속됩니다.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### 사용법 {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## 오류 처리 {#error-handling}

```typescript
import { MigrationError, MigrationLockError } from '@kysera/migrations'

try {
  await runner.up()
} catch (error) {
  if (error instanceof MigrationLockError) {
    // Another instance holds the migration advisory lock and did not release
    // it within lockTimeoutMs. Increase lockTimeoutMs, or set
    // advisoryLock: false to bypass (unsafe with concurrent runners).
    console.error(error.message)
  } else if (error instanceof MigrationError) {
    console.error(`Migration ${error.migrationName} failed:`, error.cause)
    console.error(`Operation: ${error.operation}`)
  }
}
```

### 오류 코드 {#error-codes}

`MigrationError.code`는 `@kysera/core`의 통합 코드를 사용합니다:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### 코어 오류 {#core-errors}

패키지 루트는 `@kysera/core`에서 `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` 및 `KyseraLogger` 타입을 다시 내보냅니다.
`MigrationError`와 `MigrationLockError` 외에도 러너는 다음 오류를 발생시킵니다:

- `BadRequestError` — 잘못된 러너 옵션 또는 중복된 마이그레이션 이름
- `NotFoundError` — `upTo(targetName)`에 존재하지 않는 마이그레이션 이름이 지정됨

## 모범 사례 {#best-practices}

### 1. 마이그레이션 이름을 순차적으로 지정하세요 {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. 항상 다운 마이그레이션을 포함하세요 {#2-always-include-down-migration}

```typescript
createMigration(
  '001_create_users',
  async db => {
    /* up */
  },
  async db => {
    /* down - always include! */
  }
)
```

### 3. 먼저 드라이 런을 사용하세요 {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. 마이그레이션을 테스트하세요 {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  await runner.up()
  const upStatus = await runner.status()
  expect(upStatus.pending).toHaveLength(0)

  await runner.down()
  const downStatus = await runner.status()
  expect(downStatus.pending).toHaveLength(migrations.length)
})
```
