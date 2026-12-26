---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "감사 로깅 플러그인 API 레퍼런스"
slug: "/ko/docs/api/audit"
locale: "ko"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Kysera용 감사 로깅 플러그인 — 포괄적인 감사 로깅으로 모든 데이터베이스 변경 사항을 자동으로 추적합니다.

## 설치 {#installation}

```bash
npm install @kysera/audit
```

## 개요 {#overview}

| 항목 | 값 |
| --- | --- |
| **번들 크기** | ~8 KB (minified) |
| **의존성** | @kysera/core |
| **피어 의존성** | @kysera/executor, kysely >=0.29.0, @kysera/repository (선택), zod (선택) |

## 내보내기 {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { auditPlugin } from './index'

// Deprecated aliases — each simply calls auditPlugin(), which auto-detects the dialect
/** @deprecated Use auditPlugin() instead */
export { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite }

// Types
export type {
  AuditOptions,
  AuditLogEntry,
  AuditFilters,
  AuditRepositoryExtensions,
  ParsedAuditLogEntry,
  AuditPaginationOptions,
  AuditTimestamp
}

// Schema (optional, requires Zod)
export { AuditOptionsSchema, type AuditOptionsSchemaType } from './schema'
```

| 내보내기 | 용도 |
| --- | --- |
| `AuditTimestamp` | 감사 타임스탬프는 `Date` 또는 문자열이 될 수 있음 |

## auditPlugin {#auditplugin}

감사 로깅 플러그인 인스턴스를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function auditPlugin(options?: AuditOptions): Plugin
```

### AuditOptions {#auditoptions}

```typescript
interface AuditOptions {
  /**
   * Name of the audit log table
   * @default 'audit_logs'
   */
  auditTable?: string

  /**
   * Name of the primary key column in tracked tables
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Capture old values on UPDATE/DELETE
   * The pre-mutation fetch reads the row via the raw db (v0.10+) and goes
   * through @kysera/core's per-operation row cache, so it is shared with
   * other plugins guarding the same call (e.g. RLS's policy fetch) — one
   * SELECT per operation instead of one per plugin
   * @default true
   */
  captureOldValues?: boolean

  /**
   * Capture new values on INSERT/UPDATE
   * @default true
   */
  captureNewValues?: boolean

  /**
   * Skip audit for system operations (migrations, seeds)
   * @default false
   */
  skipSystemOperations?: boolean

  /**
   * List of tables to audit (whitelist)
   * If not specified, all tables except excludeTables will be audited
   */
  tables?: string[]

  /**
   * List of tables to exclude from auditing (blacklist)
   */
  excludeTables?: string[]

  /**
   * Function to get the current user ID
   */
  getUserId?: () => string | null

  /**
   * Function to get the timestamp for audit entries.
   * By default the plugin stores formatTimestampForDb(new Date(), dialect) —
   * ISO 8601 for PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL.
   * A returned Date is formatted the same way; a returned string is stored as-is.
   */
  getTimestamp?: () => Date | string

  /**
   * Function to get additional metadata for audit entries
   */
  metadata?: () => Record<string, unknown>

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### 설정 예제 {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { auditPlugin } from '@kysera/audit'

// Basic setup
const plugin = auditPlugin({
  getUserId: () => currentUser?.id
})

// Full setup with metadata
const plugin = auditPlugin({
  getUserId: () => currentUser?.id,
  captureOldValues: true,
  captureNewValues: true,
  metadata: () => ({
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
    sessionId: session?.id
  }),
  excludeTables: ['sessions', 'audit_logs']
})

// UUID primary keys
const plugin = auditPlugin({
  primaryKeyColumn: 'uuid',
  getUserId: () => currentUser?.uuid
})

// Only specific tables
const plugin = auditPlugin({
  tables: ['users', 'orders', 'payments'],
  getUserId: () => currentUser?.id
})

// Custom audit table name
const plugin = auditPlugin({
  auditTable: 'change_history',
  getUserId: () => currentUser?.id
})
```

## 리포지토리 메서드 {#repository-methods}

감사 플러그인으로 리포지토리를 확장하면 다음 메서드가 추가됩니다:

### AuditRepositoryExtensions 인터페이스 {#auditrepositoryextensions-interface}

```typescript
interface AuditRepositoryExtensions<T> {
  /**
   * Get change history for an entity
   * Returns parsed entries with old_values/new_values as objects
   */
  getAuditHistory(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Alias for getAuditHistory
   */
  getAuditLogs(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Get a specific audit log entry by ID (raw, unparsed)
   */
  getAuditLog(auditId: number): Promise<AuditLogEntry | null>

  /**
   * Get all audit logs for this table with optional filters
   * Returns parsed entries with old_values/new_values as objects
   */
  getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>

  /**
   * Get all changes made by a specific user
   * Returns parsed entries with old_values/new_values as objects
   */
  getUserChanges(
    userId: string,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Restore entity to a previous state from an audit log
   */
  restoreFromAudit(auditId: number): Promise<T>
}
```

### getAuditHistory {#getaudithistory}

특정 엔티티의 변경 이력을 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**매개변수:**

- `entityId` - 엔티티의 기본 키
- `options.limit` - 최대 조회 항목 수
- `options.offset` - 건너뛸 항목 수

**반환값:** 가장 최근 항목부터 정렬된 파싱된 감사 로그 항목 배열. `old_values`, `new_values`, `metadata` 필드는 JSON 텍스트 또는 드라이버가 디코딩한 객체를 허용합니다.

**예제:**

<!-- doc-snippet: skip -->
```typescript
// Get full history
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Access changes - values are already parsed (no JSON.parse needed)
history.forEach(entry => {
  console.log(`${entry.operation} by ${entry.changed_by} at ${entry.changed_at}`)
  if (entry.old_values) {
    console.log('Before:', entry.old_values) // Already an object
  }
  if (entry.new_values) {
    console.log('After:', entry.new_values) // Already an object
  }
})
```

### getAuditLogs {#getauditlogs}

`getAuditHistory`의 별칭입니다.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

특정 감사 로그 항목을 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**매개변수:**

- `auditId` - 감사 로그 항목의 ID

**반환값:** 감사 로그 항목 또는 `null`

**예제:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

선택적 필터와 함께 테이블의 모든 감사 로그를 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**매개변수:**

- `filters` - 쿼리에 적용할 선택적 필터

**반환값:** 필터와 일치하는 파싱된 감사 로그 항목 배열

**예제:**

```typescript
// Get all audit logs for the users table
const allLogs = await userRepo.getTableAuditLogs()

// Filter by operation type
const insertLogs = await userRepo.getTableAuditLogs({
  operation: 'INSERT'
})

// Filter by date range
const recentLogs = await userRepo.getTableAuditLogs({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-01-31')
})

// Filter by user
const userLogs = await userRepo.getTableAuditLogs({
  userId: 'user-123'
})

// Combine multiple filters with pagination
const filteredLogs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  userId: 'admin',
  limit: 50,
  offset: 0
})
```

### getUserChanges {#getuserchanges}

이 테이블에서 특정 사용자가 수행한 모든 변경 사항을 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**매개변수:**

- `userId` - 변경 사항을 조회할 사용자의 ID (문자열)
- `options.limit` - 최대 조회 항목 수
- `options.offset` - 건너뛸 항목 수

**반환값:** 해당 사용자의 파싱된 감사 로그 항목 배열

**예제:**

```typescript
// Get all changes made by a specific user
const userChanges = await userRepo.getUserChanges('admin-user-id')

// With pagination
const recentChanges = await userRepo.getUserChanges('admin-user-id', {
  limit: 20,
  offset: 0
})

// Review what a user changed
userChanges.forEach(entry => {
  console.log(`${entry.operation} on entity ${entry.entity_id}`)
  console.log(`At: ${entry.changed_at}`)
})
```

### restoreFromAudit {#restorefromaudit}

감사 로그 항목을 기반으로 엔티티를 이전 상태로 복원합니다.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**매개변수:**

- `auditId` - 복원 기준이 되는 감사 로그 항목의 ID

**반환값:** 복원된 엔티티

**작업 유형별 동작:**

- `UPDATE` 항목 — 엔티티를 해당 항목의 `old_values`로 다시 업데이트하여 변경 사항을 되돌립니다. 감사 대상 업데이트 이후 행이 소프트 삭제된 경우에도 동작합니다. 복원은 감사가 적용된 `update()`를 통해 실행되므로 이에 대한 새 감사 항목이 기록됩니다.
- `DELETE` 항목 — 감사가 적용된 `create()`를 통해 `old_values`로부터 엔티티를 다시 생성하며, 새로운 INSERT 항목이 기록됩니다.
- `INSERT` 항목 — 복원할 수 없으며(엔티티가 이미 존재함), `AuditRestoreError`를 발생시킵니다.

**예외:**

- `NotFoundError` — 지정한 ID의 감사 로그 항목이 존재하지 않는 경우
- `AuditMissingValuesError` — 항목에 `old_values`가 없거나 파싱할 수 없는 경우
- `AuditRestoreError` — INSERT 항목이거나, `old_values`에 기본 키가 누락되었거나, 리포지토리에 필요한 `create`/`update` 메서드가 없는 경우

세 오류 클래스는 모두 `@kysera/core`에서 내보내집니다.

**예제:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

감사 로그 항목의 구조입니다.

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: string | null // JSON string
  new_values: string | null // JSON string
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON string
}
```

`operation`은 일반 `string` 타입으로 지정되며(별도로 내보내는 `AuditOperation` 타입은 없음), 플러그인은 관례적인 값인 `'INSERT'`, `'UPDATE'`, `'DELETE'`를 기록합니다.

## AuditFilters {#auditfilters}

감사 로그 조회를 위한 필터입니다.

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type ('INSERT', 'UPDATE', 'DELETE') */
  operation?: string
  /** Filter by user who made the change */
  userId?: string
  /** Filter changes from this date - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter changes until this date - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of entries to return */
  limit?: number
  /** Number of entries to skip */
  offset?: number
}
```

### ParsedAuditLogEntry {#parsedauditlogentry}

조회 메서드(`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`)는 드라이버가 JSON 텍스트를 반환하든 디코딩된 객체를 반환하든 관계없이 `old_values`, `new_values`, `metadata`가 객체 또는 `null`인 `ParsedAuditLogEntry[]`를 반환합니다.

```typescript
interface ParsedAuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: Record<string, unknown> | null  // Parsed from JSON
  new_values: Record<string, unknown> | null  // Parsed from JSON
  changed_by: string | null
  changed_at: Date | string
  metadata: Record<string, unknown> | null    // Parsed from JSON
}
```

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'

async function compareValues(repo: AuditRepositoryExtensions, userId: number) {
  const history = await repo.getAuditHistory(userId)
  // Values are already parsed. Never log private row contents.
  return history.map(entry => ({ before: entry.old_values, after: entry.new_values }))
}
```

**참고** — `getAuditLog(auditId)`는 원시 행을 반환합니다. `AuditLogEntry` 타입은 기본 텍스트 컬럼을 기준으로 정의되어 있으며, 드라이버에 따라 네이티브 JSON 컬럼에 대해 객체를 반환할 수 있습니다. 일관되게 파싱된 값을 사용하려면 이력 조회 메서드를 사용하세요.

### BigInt 및 Date 직렬화 {#bigint-and-date-serialization}

`old_values`와 `new_values`는 JSON으로 저장됩니다. JSON이 기본적으로 표현할 수 없는 값은 태그가 지정된 형식으로 기록되며 `restoreFromAudit()`에서 투명하게 복원됩니다:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

복원 시 태그가 지정된 날짜는 `Date` 객체로, 태그가 지정된 bigint는 `bigint` 값으로 되돌아옵니다. 따라서 문자열로 저하되거나(`Date`) 직렬화 중 오류를 발생시키지(`BigInt`) 않습니다.

## 자동 감사 로깅 {#automatic-audit-logging}

플러그인은 INSERT, UPDATE, DELETE 작업의 변경 사항을 자동으로 로깅합니다:

### INSERT 시 {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### UPDATE 시 {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### DELETE 시 {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## 동작 방식 {#how-it-works}

이 플러그인에는 **쿼리 인터셉터가 없으며**, 전적으로 `extendRepository()` 훅을 통해 동작합니다. 리포지토리가 생성될 때 플러그인은 변경 메서드(`create`, `update`, `delete`, 해당 대량 작업 변형 메서드, 그리고 존재하는 경우 소프트 삭제 메서드)를 래핑하여 각 호출마다 이전/새 값을 캡처하고 감사 항목을 기록합니다:

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async update(id, input) {
      const oldValues = await repo.findById(id) // capture old values
      const result = await originalUpdate(id, input)
      await insertAuditEntry({
        operation: 'UPDATE',
        old_values: oldValues,
        new_values: result
      })
      return result
    }
    // create/delete/bulk methods are wrapped the same way
  }
}
```

플러그인이 쿼리를 가로채는 대신 리포지토리 메서드를 래핑하므로, 실행기나 DAL을 통해 직접 수행한 변경 작업(`executor.updateTable(...)`, 원시 Kysely 쿼리)은 감사되지 **않으며**, 리포지토리 메서드만 감사 대상이 됩니다.

## 플러그인 컨테이너와 함께 사용하기 {#usage-with-plugin-container}

```typescript standalone
import { createORM } from '@kysera/repository'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function auditChanges(db: Kysely<Database>, actor: () => string | null) {
  const orm = await createORM<Database>(db, [
    auditPlugin({ getUserId: actor, captureOldValues: true, captureNewValues: true })
  ])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  const users = base as typeof base & AuditRepositoryExtensions<Database['users']>
  const created = await users.create({ email: 'john@example.com', name: 'John' })
  await users.update(created.id, { name: 'John Smith' })
  await users.delete(created.id)
  return users.getAuditHistory(created.id)
}
```

## 데이터베이스별 플러그인 (지원 중단됨) {#database-specific-plugins-deprecated}

:::warning{title="지원 중단됨"}
v0.8.7부터 `auditPlugin()`은 방언을 자동으로 감지하고 타임스탬프를 올바르게 포맷합니다. 모든 데이터베이스에서 `auditPlugin()`을 사용하세요. `auditPluginPostgreSQL`, `auditPluginMySQL`, `auditPluginSQLite`는 단순히 `auditPlugin()`을 호출하는 얇은 별칭일 뿐이며, 자체적인 방언별 동작을 포함하지 않습니다.
:::

```typescript
// Recommended: works with all databases
import { auditPlugin } from '@kysera/audit'

// @deprecated — aliases of auditPlugin(), kept for backwards compatibility
import { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite } from '@kysera/audit'

const orm = await createORM(db, [
  auditPluginPostgreSQL({
    getUserId: () => currentUser?.id
  })
])
```

## 데이터베이스 스키마 {#database-schema}

:::info{title="자동 테이블 생성"}
`onInit` 중에 플러그인은 `auditTable`(기본값 `audit_logs`)을 확인합니다. 기존 테이블이 있으면 변경하지 않고 그대로 둡니다. 테이블이 없으면 생성된 정수 기본 키(PostgreSQL에서는 `GENERATED BY DEFAULT AS IDENTITY`, MySQL에서는 `AUTO_INCREMENT`)와 감사 필드용 `TEXT` 컬럼을 생성합니다. 보조 인덱스는 생성하지 않습니다.

MySQL에서는 **트랜잭션을 열기 전에** 데이터베이스에서 플러그인을 초기화하거나, 마이그레이션에서 테이블을 생성하세요. MySQL DDL은 대기 중인 쓰기 작업을 암시적으로 커밋합니다. 트랜잭션 내부에서 초기화할 경우 누락된 테이블 생성은 거부되며 기존 테이블만 허용됩니다.
:::

네이티브 JSON 컬럼이나 인덱스가 필요한 경우 아래의 선택적 마이그레이션 스키마 중 하나를 사용하세요. 애플리케이션에 이미 다른 `audit_logs` 스키마가 있다면 별도의 `auditTable` 이름을 지정하세요.

```sql
-- PostgreSQL
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSONB,
  new_values JSONB,
  changed_by VARCHAR(255),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSONB
);

-- Indexes for common queries
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at);

-- MySQL
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSON,
  new_values JSON,
  changed_by VARCHAR(255),
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSON
);

-- SQLite
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  old_values TEXT,
  new_values TEXT,
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata TEXT
);
```

## 트랜잭션 지원 {#transaction-support}

감사 로그는 트랜잭션을 인식합니다:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### 원자적 감사 항목 (v0.9) {#atomic-audit-entries-v09}

v0.9부터 **루트 실행기**에서(트랜잭션 외부에서) 수행되는 변경 작업은 암시적 트랜잭션을 통해 다시 디스패치되므로, 변경 작업과 감사 항목이 함께 커밋되거나 롤백됩니다. 리포지토리를 트랜잭션에 다시 바인딩할 수 없는 경우(예: `withTransaction`이 없는 커스텀 리포지토리 형태), 플러그인은 최선 노력(best-effort) 방식의 순차 쓰기로 폴백하여 변경 작업이 먼저 커밋된 뒤 감사 항목이 기록됩니다. 명시적 트랜잭션 내부에서는 두 쓰기 작업이 해당 트랜잭션에 그대로 합류하며 호출자가 원자성을 제어합니다.

## 대량 작업 최적화 {#bulk-operation-optimization}

감사 플러그인은 대량 작업을 최적화합니다:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])

// Execution:
// 1 query to fetch old values (SELECT ... WHERE id IN (1, 2, 3))
// 1 query to update
// 1 query to insert audit logs (bulk insert)
```

## TypeScript 타입 {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

이 패키지는 `AuditRepository` 타입을 내보내지 않으므로, 대신 `AuditRepositoryExtensions<T>` 인터페이스를 리포지토리 타입과 조합하세요:

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'
import type { Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

type User = Database['users']
type AuditedUserRepo = Repository<User, Database> & AuditRepositoryExtensions<User>

function getHistory(users: AuditedUserRepo, id: number) {
  return users.getAuditHistory(id)
}
```

### AuditLogEntry {#auditlogentry-1}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string // 'INSERT' | 'UPDATE' | 'DELETE' by convention
  old_values: string | null
  new_values: string | null
  changed_by: string | null
  changed_at: string
  metadata: string | null
}
```

## 모범 사례 {#best-practices}

### 1. 감사 대상에서 감사 테이블 제외 {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. 요청 컨텍스트 포함 {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent'],
    requestId: request.id
  })
})
```

### 3. 대규모 감사 테이블 파티셔닝 {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');

CREATE TABLE audit_logs_2024_q2 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
```

### 4. 오래된 감사 로그 아카이브 {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. 자주 사용하는 쿼리에 인덱스 적용 {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## 성능 고려 사항 {#performance-considerations}

### 메모리 관리 {#memory-management}

- 작업마다 이전/새 값이 캡처됩니다
- 필요하지 않다면 `captureOldValues: false`를 사용하세요
- 필요하지 않다면 `captureNewValues: false`를 사용하세요

### 쿼리 최적화 {#query-optimization}

- 대량 작업은 이전 값을 조회할 때 단일 쿼리를 사용합니다
- 감사 항목은 대량 삽입(bulk insert)으로 기록됩니다
- `(table_name, entity_id)` 인덱스는 필수입니다

### 스토리지 증가 {#storage-growth}

- 감사 로그는 모든 변경마다 증가합니다
- 아카이브 또는 파티셔닝 계획을 세우세요
- 오래된 항목에 대한 TTL 정책을 고려하세요

## 다른 플러그인과 함께 사용하기 {#combining-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Auto timestamps
  softDeletePlugin(), // Soft delete (audited)
  auditPlugin({
    // Comprehensive audit
    getUserId: () => currentUser?.id,
    excludeTables: ['audit_logs']
  })
])

// All plugins work together:
// - Soft delete creates audit entry
// - Timestamps are included in audit values
```

### 소프트 삭제 적용 범위 {#soft-delete-coverage}

소프트 삭제 플러그인을 감사 플러그인과 함께 설치하면 해당 메서드들도 감사 대상에 포함됩니다:

- `softDelete()`와 `restore()`(및 `softDeleteMany()` / `restoreMany()`)는 `deleted_at` 컬럼의 상태 전환이므로 `UPDATE` 항목으로 기록됩니다
- `hardDelete()`와 `hardDeleteMany()`는 `DELETE` 항목으로 기록됩니다
- 이전 값은 `includeDeleted` 범위의 실행기를 통해 조회하므로, 대상 행이 이미 소프트 삭제된 상태(예: 보이지 않는 행에 대한 `restore()` 또는 `hardDelete()`)에서도 감사 항목이 완전하게 기록됩니다

## 스키마 검증 (선택 사항) {#schema-validation-optional}

감사 플러그인은 설정 검증을 위한 선택적 Zod 스키마를 제공합니다. CLI 도구, 설정 파일 파싱, 런타임 검증에 유용합니다.

:::info{title="별도 내보내기"}
Zod를 선택적 의존성으로 유지하기 위해 스키마는 `@kysera/audit/schema`에서 내보냅니다. 기본 `@kysera/audit` 내보내기는 Zod가 설치되지 않아도 동작합니다.
:::

### AuditOptionsSchema {#auditoptionsschema}

`AuditOptions` 설정을 검증하기 위한 Zod 스키마입니다.

```typescript standalone
import { AuditOptionsSchema } from '@kysera/audit/schema'

// Validate configuration
const result = AuditOptionsSchema.safeParse({
  auditTable: 'audit_logs',
  captureOldValues: true,
  captureNewValues: true,
  excludeTables: ['migrations', 'sessions']
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### 스키마 필드 {#schema-fields}

```typescript
const AuditOptionsSchema = z.object({
  auditTable: z.string().optional(),
  primaryKeyColumn: z.string().optional(),
  captureOldValues: z.boolean().optional(),
  captureNewValues: z.boolean().optional(),
  skipSystemOperations: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getUserId: z.function().optional(),
  getTimestamp: z.function().optional(),
  metadata: z.function().optional()
})
```

### 타입 추론 {#type-inference}

```typescript standalone
import { AuditOptionsSchema, type AuditOptionsSchemaType } from '@kysera/audit/schema'

// Type inferred from schema
type Options = AuditOptionsSchemaType

// Same as AuditOptions interface
const config: Options = {
  auditTable: 'change_history',
  captureOldValues: true
}
```

## 관련 문서 {#see-also}

- [감사 플러그인 가이드](/ko/docs/plugins/audit)
- [@kysera/repository](/ko/docs/api/repository)
- [@kysera/soft-delete](/ko/docs/api/soft-delete)
