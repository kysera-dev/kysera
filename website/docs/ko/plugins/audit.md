---
title: "감사"
description: "Kysera용 감사 로깅 플러그인"
slug: "/ko/docs/plugins/audit"
locale: "ko"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# 감사 플러그인 {#audit-plugin}

포괄적인 감사 로깅으로 데이터베이스 변경 사항을 자동으로 추적합니다. 이 플러그인은 **리포지토리 수준 플러그인**으로, `extendRepository()`를 통해 리포지토리 변경(mutation) 메서드를 래핑하여 동작하며 쿼리 인터셉터가 없으므로 리포지토리를 통해 수행된 변경만 감사됩니다.

## 설치 {#installation}

```bash
npm install @kysera/audit
```

## 기본 사용법 {#basic-usage}

### 리포지토리 패턴과 함께 사용하기 {#with-repository-pattern}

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

### Executor 직접 쓰기는 감사되지 않음 {#direct-executor-writes-are-not-audited}

이 플러그인에는 `interceptQuery` 훅이 없으며, 감사는 리포지토리 메서드 래퍼에서만 수행됩니다. executor에서 직접(또는 DAL 변경에서) 실행된 쓰기 작업은 정상적으로 실행되지만 **감사 로그 항목을 생성하지 않습니다**. 이는 오류 없이 조용히 넘어가므로, 아무것도 실패하지 않지만 해당 행은 감사 추적(audit trail)에 전혀 기록되지 않습니다.

```typescript
import { createExecutor } from '@kysera/executor'
import { auditPlugin } from '@kysera/audit'

const executor = await createExecutor(db, [
  auditPlugin({
    getUserId: () => currentUser?.id || null
  })
])

// Executes fine — but NO audit entry is written (silent audit-trail loss)
const user = await executor
  .insertInto('users')
  .values({ email: 'john@example.com', name: 'John' })
  .returningAll()
  .executeTakeFirst()
```

:::warning
완전한 감사 추적이 중요하다면 **모든 변경 작업**은 리포지토리를 통해 라우팅하고, 직접 executor/DAL 사용은 읽기 작업에만 유지하세요.
:::

## 설정 {#configuration}

```typescript
interface AuditOptions {
  auditTable?: string // Default: 'audit_logs'
  primaryKeyColumn?: string // Default: 'id'
  captureOldValues?: boolean // Default: true
  captureNewValues?: boolean // Default: true
  skipSystemOperations?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getUserId?: () => string | null
  getTimestamp?: () => Date | string
  metadata?: () => Record<string, unknown> // Custom metadata
  logger?: KyseraLogger
}
```

### 설정 예시 {#configuration-examples}

```typescript standalone
import { auditPlugin } from '@kysera/audit'

interface RequestInfo { userId: string; requestId: string; ip: string; userAgent: string }

function auditOptions(current: () => RequestInfo | undefined) {
  const getUserId = () => current()?.userId ?? null
  return {
    basic: auditPlugin({ getUserId }),
    detailed: auditPlugin({
      getUserId,
      captureOldValues: true,
      captureNewValues: true,
      metadata: () => ({
        ip: current()?.ip,
        userAgent: current()?.userAgent,
        requestId: current()?.requestId
      }),
      excludeTables: ['sessions', 'audit_logs']
    }),
    uuid: auditPlugin({ primaryKeyColumn: 'uuid', getUserId })
  }
}
```

## 감사 로그 구조 {#audit-log-structure}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  old_values: string | null // JSON
  new_values: string | null // JSON
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON
}
```

## 추가되는 메서드 {#added-methods}

| 메서드 | 설명 | 반환값 |
| --- | --- | --- |
| `getAuditHistory(entityId, options?)` | 엔티티의 변경 이력 조회 | `ParsedAuditLogEntry[]` |
| `getAuditLogs(entityId, options?)` | `getAuditHistory`의 별칭 | `ParsedAuditLogEntry[]` |
| `getAuditLog(auditId)` | 특정 감사 로그 항목 조회 (원시 데이터) | `AuditLogEntry \| null` |
| `getTableAuditLogs(filters?)` | 필터를 사용하여 테이블 전체 감사 로그 조회 | `ParsedAuditLogEntry[]` |
| `getUserChanges(userId, options?)` | 사용자가 이 리포지토리의 테이블에 수행한 변경 사항 조회 | `ParsedAuditLogEntry[]` |
| `restoreFromAudit(auditId)` | 엔티티를 이전 상태로 복원 | `T` |

:::info{title="파싱된 값 vs 원시 값"}
이력 메서드는 `ParsedAuditLogEntry[]`를 반환합니다. 데이터베이스 드라이버가 디코딩한 객체와 JSON 텍스트를 모두 허용합니다. `restoreFromAudit()`는 두 형식 모두에서 태그된 날짜(date)와 빅 인티저(big integer)를 복원합니다. `getAuditLog()`는 기본 텍스트 컬럼의 경우 문자열을, 네이티브 JSON 컬럼의 경우 드라이버별 값을 포함한 원시 행을 반환합니다.
:::

## 감사 로그 조회 {#querying-audit-logs}

<!-- doc-snippet: skip -->
```typescript
// Get history for specific entity
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Get specific audit entry
const entry = await userRepo.getAuditLog(auditLogId)

// Values are already parsed from JSON -- no JSON.parse needed
console.log(history[0].old_values) // Record<string, unknown> | null
console.log(history[0].new_values) // Record<string, unknown> | null
```

### 테이블 전체 조회 {#table-wide-queries}

```typescript
// Query audit logs across the entire table with filters
const logs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  startDate: new Date('2025-01-01'),
  endDate: new Date('2025-01-31'),
  limit: 100
})

// Filter by specific operations
const deletions = await userRepo.getTableAuditLogs({
  operation: 'DELETE',
  limit: 50
})
```

### 사용자 활동 추적 {#user-activity-tracking}

```typescript
// Get changes made by a specific user to THIS repository's table
// (scoped with WHERE table_name = 'users' — query each repo for cross-table activity)
const userActivity = await userRepo.getUserChanges('admin-123', {
  limit: 100,
  offset: 0
})

// Track what a user modified
for (const change of userActivity) {
  console.log(`${change.operation} on ${change.entity_id} at ${change.changed_at}`)
}
```

### 필터 타입 {#filter-types}

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type */
  operation?: 'INSERT' | 'UPDATE' | 'DELETE'
  /** Filter by user ID (changed_by field) */
  userId?: string
  /** Filter by start date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter by end date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of records to return */
  limit?: number
  /** Number of records to skip */
  offset?: number
}
```

## 감사 로그에서 복원하기 {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

동작 방식은 감사 항목에 기록된 작업에 따라 달라집니다:

| 항목 작업 | 복원 동작 |
| --- | --- |
| `UPDATE` | 감사되는 업데이트를 통해 엔티티를 `old_values`로 되돌립니다. 감사된 변경 이후 해당 행이 소프트 삭제되었더라도 동작하며, 업데이트는 `includeDeleted` 범위의 executor를 통해 다시 전달됩니다. |
| `DELETE` | 감사되는 생성을 통해 `old_values`로부터 엔티티를 다시 생성합니다. |
| `INSERT` | `AuditRestoreError`를 발생시킵니다 — 엔티티가 이미 존재하므로 되돌릴 이전 상태가 없습니다. |

복원은 감사되는 생성/업데이트 경로를 통해 실행되므로 새로운 감사 항목을 생성하며, 다른 변경 작업과 마찬가지로 원자적으로 수행됩니다.

## 데이터베이스 스키마 {#database-schema}

`onInit` 중에 플러그인은 `auditTable`(기본값 `audit_logs`)을 확인합니다. 기존 테이블은 변경하지 않고 그대로 둡니다. 테이블이 없으면 생성된 정수 기본 키(PostgreSQL에서는 `GENERATED BY DEFAULT AS IDENTITY`, MySQL에서는 `AUTO_INCREMENT`)와 감사 필드를 위한 `TEXT` 컬럼을 생성합니다. 보조 인덱스는 생성하지 않습니다.

MySQL에서는 **트랜잭션을 열기 전에** 데이터베이스에서 플러그인을 초기화하거나 마이그레이션에서 테이블을 생성하세요. MySQL DDL은 보류 중인 쓰기 작업을 암묵적으로 커밋합니다. 트랜잭션 내부에서 초기화하면 누락된 테이블 생성을 거부하며 기존 테이블만 허용합니다.

테이블을 수동으로 생성하는 것은 선택 사항이며, 데이터베이스 네이티브 타입(예: PostgreSQL의 `JSONB`)을 원하거나 마이그레이션 시스템이 스키마를 관리해야 하는 경우에 사용하세요:

```sql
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

### 명시적 트랜잭션 외부에서의 원자성 {#atomicity-outside-explicit-transactions}

변경 작업이 **루트 executor**(열린 트랜잭션 없음)에서 실행될 때, 플러그인은 전체 플러그인 체인이 다시 적용된 암묵적 트랜잭션 내부로 해당 작업을 다시 전달하여 변경 작업과 감사 항목이 **함께** 커밋되거나 롤백되도록 합니다.

- **명시적 트랜잭션 내부**: 호출자가 이미 원자성을 제어하므로 변경 작업과 감사 항목이 동일한 트랜잭션에 기록됩니다.
- **암묵적 트랜잭션을 사용할 수 없는 경우**(예: 트랜잭션에서 리포지토리를 다시 빌드할 수 없는 경우): 플러그인은 최선 노력(best-effort) 순차 로깅으로 폴백하여 변경 작업을 먼저 수행하고 감사 항목을 나중에 기록합니다.

## 대량 작업 최적화 {#bulk-operation-optimization}

:::tip{title="성능 최적화 (v0.7.3)"}
감사 플러그인에는 배치 작업을 위한 대폭적인 성능 최적화가 포함되어 있어, 단순한 구현에 비해 대규모 배치에서 **~100배 더 빠른** 실행 속도를 달성합니다.
:::

감사 플러그인은 모든 감사 항목에 배치 INSERT를 사용하여 대량 작업을 최적화합니다:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])
// 1 query to fetch old values
// 1 query to update
// 1 query to insert audit logs (batch INSERT)
```

### 성능 비교 {#performance-comparison}

| 방식 | 레코드 100건 | 쿼리 수 |
| --- | --- | --- |
| **기존 (N+1)** | INSERT 쿼리 100회 | ~102회 쿼리 |
| **신규 (배치)** | 배치 INSERT 1회 | ~3회 쿼리 |
| **개선율** | **~100배 빠름** | **~97% 쿼리 감소** |

### 최적화된 메서드 {#optimized-methods}

감사 플러그인은 기본 리포지토리의 대량 메서드를 배치 감사 로깅으로 래핑합니다:

- `bulkCreate(inputs)` - 감사 항목을 위한 단일 배치 INSERT
- `bulkUpdate(updates)` - 이전 값 배치 조회, 배치 감사 INSERT
- `bulkDelete(ids)` - 삭제 전 배치 조회(이전 값도 함께 캡처), 배치 감사 INSERT

:::warning{title="createMany / updateMany는 감사되지 않음"}
`createMany()`와 `updateMany()`는 **타임스탬프(timestamps) 플러그인**에 의해 추가되며 executor를 통해 직접 쓰기를 수행합니다. 감사 래퍼를 거치지 않으므로 감사 항목을 생성하지 않습니다. 감사가 적용된 대량 쓰기를 원한다면 `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`를 사용하세요.
:::

### 다른 플러그인과의 공유 행 조회 (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

`update()`, `delete()`, `bulkUpdate()`의 이전 값 조회는 `@kysera/core`의 **작업별 행 캐시(per-operation row cache)** 를 통해 실행되며 raw db(플러그인 인터셉션 우회)로 행을 읽습니다. `@kysera/rls`와 함께 쌓아 사용할 경우, 보호된 단일 변경 작업은 플러그인마다 SELECT를 한 번씩 실행하는 대신 공유된 사전 조회 SELECT 한 번만 실행합니다(감사의 이전 값 캡처와 RLS의 값 정책 검사가 동일한 행을 재사용함). 이 캐시는 정확히 하나의 리포지토리 호출에만 범위가 지정되며 호출 간에 재사용되지 않습니다.

감사 항목은 변경 작업이 실제로 성공했을 때만 기록되므로(성공한 행은 변경 시점에 RLS 필터, 소프트 삭제 조건 등 모든 SQL 수준 제한을 통과한 것임), 조회를 raw db로 전환해도 어떤 항목이 기록되는지는 달라지지 않습니다. check-then-act 경쟁 상태(race window)에서 캡처된 `old_values`는 이제 필터링 시점의 `null`이 아니라 행의 실제 변경 전 이미지가 됩니다.

### 소프트 삭제 작업 지원 범위 {#soft-delete-operation-coverage}

소프트 삭제(soft-delete) 플러그인이 동일한 리포지토리를 확장하는 경우(우선순위가 더 높아 먼저 실행됨), 감사 플러그인은 해당 메서드들도 래핑합니다:

| 메서드 | 감사 기록 유형 |
| --- | --- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE` |
| `restore(id)` / `restoreMany(ids)` | `UPDATE` |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE` |

이 항목들의 이전 값은 `includeDeleted` 범위의 executor를 통해 캡처되므로 소프트 삭제 필터로 숨겨진 행(복원 또는 영구 삭제 대상)도 감사 항목을 위해 계속 읽을 수 있으며, 다른 모든 플러그인(RLS 등)은 활성 상태를 유지합니다. `softDelete(id)`와 `restore(id)`의 경우 이 조회 역시 작업별 행 캐시를 거치므로, 소프트 삭제 자체의 `restore()` 존재 여부 확인은 동일한 가시성을 가지며 이를 재사용합니다(SELECT 2회 대신 공유 SELECT 1회).

## 데이터베이스별 플러그인 {#database-specific-plugins}

최적의 호환성을 위해 데이터베이스별 감사 플러그인을 사용하세요:

:::info{title="자동 방언(Dialect) 감지"}
v0.8.7부터 `auditPlugin()`은 `@kysera/core`의 `detectDialect()`를 통해 데이터베이스 방언(dialect)을 자동으로 감지하고 각 데이터베이스에 맞게 타임스탬프를 포맷합니다. 방언별 변형은 더 이상 사용되지 않습니다(deprecated).
:::

| 데이터베이스 | 플러그인 | 비고 |
| --- | --- | --- |
| 전체 | `auditPlugin()` | 방언 자동 감지, 타임스탬프 올바르게 포맷 |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **지원 중단(Deprecated)** — `auditPlugin()` 사용 |
| MySQL | ~~`auditPluginMySQL()`~~ | **지원 중단(Deprecated)** — `auditPlugin()` 사용 |
| SQLite | ~~`auditPluginSQLite()`~~ | **지원 중단(Deprecated)** — `auditPlugin()` 사용 |

### 권장 사용법 (모든 데이터베이스) {#recommended-usage-all-databases}

```typescript
import { auditPlugin } from '@kysera/audit'

// Works with PostgreSQL, MySQL, SQLite — dialect auto-detected
const plugins = [
  auditPlugin({
    getUserId: () => getCurrentUserId()
  })
]

const executor = await createExecutor(db, plugins)
```

### 더 이상 사용되지 않는 데이터베이스별 변형 {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
현재 모든 데이터베이스별 플러그인은 데이터베이스에 적합한 타임스탬프 포맷이 적용된 동일한 코어 구현을 사용합니다. 범용 `auditPlugin()` 역시 모든 데이터베이스에서 동작합니다. 데이터베이스별 변형은 향후 최적화와 명시적인 타입 명확성을 위해 제공됩니다.
:::

## 모범 사례 {#best-practices}

### 1. 감사 테이블을 감사 대상에서 제외 {#1-exclude-audit-table-from-auditing}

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
    userAgent: request.headers['user-agent']
  })
})
```

### 3. 대용량 감사 테이블 파티셔닝 {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
```

### 4. 오래된 감사 로그 보관 {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## 참고 {#see-also}

- [@kysera/audit API 레퍼런스](/ko/docs/api/audit)
- [타임스탬프 플러그인 가이드](/ko/docs/plugins/timestamps)
