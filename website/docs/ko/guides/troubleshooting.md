---
title: "문제 해결 및 FAQ"
description: "Kysera에서 자주 발생하는 문제, 해결 방법 및 자주 묻는 질문"
slug: "/ko/docs/guides/troubleshooting"
locale: "ko"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# 문제 해결 및 FAQ {#troubleshooting-faq}

이 가이드는 Kysera를 사용할 때 마주칠 수 있는 일반적인 문제와 그에 대한 해결 방법 및 우회 방안을 다룹니다.

## 문제 해결 {#troubleshooting}

### 일반적인 오류 {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**원인:** Microsoft SQL Server에서는 오프셋 기반 페이지네이션을 사용할 때 `ORDER BY` 절이 필요합니다.

**해결 방법:** 페이지네이션 메서드를 호출하기 전에 항상 `.orderBy()`를 포함하세요:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

페이지네이션 헬퍼를 사용할 때:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### "Invalid pagination cursor" 오류 {#invalid-pagination-cursor-errors}

**원인:** 커서가 다른 쿼리에서 생성되었거나 손상/변조되었습니다.

**해결 방법:** 커서가 `orderBy`에 지정된 컬럼과 일치하는지 확인하세요:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**중요:** 커서는 쿼리별로 고유하므로 서로 다른 쿼리나 컬럼 정렬 순서에서 재사용할 수 없습니다.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**원인:** 의존성이 누락되었습니다. 플러그인 기능을 사용하려면 executor 패키지가 필요합니다.

**해결 방법:** executor 패키지를 설치하세요:

```bash
pnpm add @kysera/executor
```

모든 패키지가 최신 버전으로 업데이트되었는지 확인하세요:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### 플러그인이 쿼리를 가로채지 않음 {#plugin-not-intercepting-queries}

**원인:** executor 대신 원시 Kysely 인스턴스를 사용하고 있습니다.

**해결 방법:** 플러그인과 함께 executor를 생성하여 사용하세요:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Repository 패턴의 경우:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

DAL 패턴의 경우:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### 방언(dialect)별 코드에서 발생하는 타입 오류 {#type-errors-with-dialect-specific-code}

**원인:** 데이터베이스마다 불리언(boolean) 및 데이터 타입 처리 방식이 다릅니다.

**해결 방법:** 방언별 값이나 유틸리티를 사용하세요:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### MSSQL 연결 시간 초과 {#connection-timeout-with-mssql}

**원인:** 데이터베이스가 존재하지 않거나, 연결 문자열이 잘못되었거나, 네트워크 문제가 있습니다.

**해결 방법:** Tedious 설정과 데이터베이스 존재 여부를 확인하세요:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

데이터베이스가 존재하지 않으면 생성하세요:

```sql
CREATE DATABASE kysera_test;
```

---

### 성능 문제 {#performance-issues}

#### 대용량 데이터셋에서의 느린 오프셋 페이지네이션 {#slow-offset-pagination-on-large-datasets}

**문제:** 데이터베이스가 행을 스캔하고 건너뛰어야 하므로 오프셋이 커질수록 오프셋 페이지네이션 속도가 느려집니다.

**해결 방법:** 대용량 데이터셋에는 커서 기반 페이지네이션을 사용하세요:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**벤치마크:** 커서 페이지네이션은 위치와 관계없이 약 1~2ms의 쿼리 시간을 유지하는 반면, 오프셋 페이지네이션은 큰 오프셋에서 100ms 이상으로 저하될 수 있습니다.

---

#### 대량 결과 셋으로 인한 메모리 문제 {#memory-issues-with-large-result-sets}

**문제:** 수천 개의 행을 메모리에 로드하면 메모리 부족(out-of-memory) 오류가 발생합니다.

**해결 방법:** Kysely의 네이티브 스트리밍을 사용하거나 페이지 크기를 제한하세요:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**참고:** Kysera는 별도의 `executeStream` 유틸리티를 제공하지 않습니다. 대용량 데이터셋을 스트리밍하려면 Kysely의 내장 `.stream()` 메서드를 직접 사용하세요.

---

#### 플러그인 사용 시 느린 쿼리 {#slow-queries-with-plugins}

**문제:** 여러 플러그인이 체이닝되어 쿼리 속도가 느려집니다.

**해결 방법:** 플러그인 실행 순서는 `priority`에 의해 고정되며(높은 값이 먼저 실행됨: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) 전달하는 배열의 순서는 중요하지 않습니다. 다음 방법으로 최적화하세요:

1. 플러그인이 필터링하는 컬럼에 데이터베이스 인덱스 사용
2. `@kysera/debug`의 `withDebug`로 프로파일링

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## FAQ {#faq}

### 일반 질문 {#general-questions}

#### Q: executor 없이 Kysera를 사용할 수 있나요? {#q-can-i-use-kysera-without-the-executor}

**A:** 예, 하지만 플러그인이 쿼리를 가로채지는 못합니다. 코어 유틸리티(페이지네이션, 오류 파싱, 로깅)는 원시 Kysely에서도 동작합니다:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

전체 플러그인 기능(soft-delete, RLS, audit 등)을 사용하려면 `createExecutor()`를 사용하세요.

---

#### Q: 어떤 데이터베이스가 지원되나요? {#q-which-databases-are-supported}

**A:** Kysera는 Kysely가 지원하는 모든 데이터베이스를 지원합니다:

| 데이터베이스 | 테스트 여부 | 비고 |
| --- | --- | --- |
| PostgreSQL | ✅ | 주요 개발 대상 |
| MySQL | ✅ | 전체 지원 |
| SQLite | ✅ | 불리언 값은 1/0 사용 |
| MSSQL (SQL Server) | ✅ | OFFSET 사용 시 ORDER BY 필요 |
| PlanetScale | ⚠️ | MySQL 호환 |
| CockroachDB | ⚠️ | PostgreSQL 호환 |
| Oracle | ❓ | 미테스트, Kysely를 통해 동작해야 함 |

---

#### Q: 데이터베이스마다 다른 불리언 타입을 어떻게 처리하나요? {#q-how-do-i-handle-different-boolean-types-across-databases}

**A:** 방언별 값을 사용하거나 추상화 유틸리티를 만드세요:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### Q: 여러 플러그인을 함께 사용할 수 있나요? {#q-can-i-use-multiple-plugins-together}

**A:** 예, `createExecutor()`에 배열을 전달하세요:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

`timestampsPlugin`과 `auditPlugin`은 `extendRepository`를 통해서만 동작하며 직접적인 executor 또는 DAL 쿼리에서는 아무 동작도 하지 않습니다. 자동 타임스탬프와 감사 로깅을 사용하려면 `createORM()`과 `orm.createRepository()`로 생성한 리포지토리를 사용하세요.

배열 순서는 중요하지 않습니다: 실행 순서는 각 플러그인의 `priority`에 따라 결정됩니다(RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### Q: 여러 데이터베이스를 대상으로 테스트를 실행하려면 어떻게 해야 하나요? {#q-how-do-i-run-tests-against-multiple-databases}

로컬 Docker 엔진과 Compose가 있는 상태에서 Kysera 체크아웃 루트에서 다음 명령어를 실행하세요. 미리보기 명령어는 Docker에 연결하지 않고 단계만 나열합니다.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

`test:docker` 스크립트는 `xec test-docker`를 호출합니다. 일회용 PostgreSQL 및 MySQL 프로젝트를 시작하고, 준비될 때까지 기다린 후, 직렬화된 테스트 스위트를 실행하고 정리합니다. `--mssql` 옵션은 실험적인 SQL Server를 추가합니다. 자세한 내용은 [Docker 설정](/ko/docs/guides/multi-database#docker-setup)을 참조하세요.

기존의 전용 테스트 서비스를 사용하려면 먼저 호스트와 포트를 설정하세요. PostgreSQL을 선택하고 다른 네트워크 서비스 탐색을 비활성화하려면 `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`를 사용하세요. 설정되지 않은 플래그는 로컬 포트 프로브를 트리거할 수 있습니다.

별도의 애플리케이션 스위트에서는 각 서비스에 대해 명시적인 옵트인(opt-in) 플래그를 사용하세요.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### Q: 최대 페이지 크기는 얼마인가요? {#q-whats-the-maximum-page-size}

**A:** 최대 크기는 **페이지당 10,000개 항목**입니다. 더 큰 제한 값은 내부적으로 제한(clamped)되며, 이 상한선은 모듈 비공개(module-private)이므로 임포트하거나 설정할 수 없습니다:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**이 제한이 있는 이유는 무엇인가요?**

- 의도치 않은 메모리 문제 방지
- 비용이 큰 쿼리로부터 데이터베이스 보호
- 대용량 데이터셋에 대해 커서 페이지네이션 사용 장려

**재정의하려면(권장하지 않음):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Repository 및 DAL 관련 질문 {#repository--dal-questions}

#### Q: Repository와 DAL 중 무엇을 사용해야 하나요? {#q-should-i-use-repository-or-dal}

**A:** 둘을 함께 사용하세요(CQRS-lite 패턴):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Repository 사용 시기:**
- CRUD 작업
- Zod 검증이 필요한 경우
- 타입 안전한 변경(mutation)
- 단일 엔티티 작업

**DAL 사용 시기:**
- 복잡한 조인
- 집계(Aggregations)
- 커스텀 쿼리
- 읽기 전용 작업

---

#### Q: Repository와 DAL 간에 플러그인을 어떻게 공유하나요? {#q-how-do-i-share-plugins-between-repository-and-dal}

**A:** executor를 통해 플러그인을 공유할 수 있습니다:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### Q: 특정 쿼리에 대해 플러그인을 비활성화할 수 있나요? {#q-can-i-disable-plugins-for-specific-queries}

**A:** 예 — 원시 Kysely 인스턴스로 모든 플러그인을 우회하거나, 쿼리별 메타데이터를 사용하여 단일 플러그인의 동작을 옵트아웃(opt out)할 수 있습니다:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

또는 쿼리별 플러그인 메타데이터를 사용할 수 있습니다 — `includeDeleted`가 설정되면 soft-delete가 필터를 건너뜁니다:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### 플러그인 관련 질문 {#plugin-questions}

#### Q: 커스텀 플러그인은 어떻게 만드나요? {#q-how-do-i-create-custom-plugins}

**A:** `@kysera/executor`의 `Plugin` 인터페이스를 구현하세요:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Kysera 플러그인은 쿼리 AST가 아니라 **쿼리 빌더**(`interceptQuery`)를 가로챕니다. `transformQuery` 훅은 Kysely 자체의 `KyselyPlugin` API에 속하므로, AST 수준의 변환이 필요하다면 Kysely 플러그인을 작성하고 `db.withPlugin()`으로 연결하세요.

예제는 기존 플러그인을 참고하세요:
- `@kysera/soft-delete` - 간단한 WHERE 절 주입
- `@kysera/rls` - 테넌트 기반 필터링
- `@kysera/audit` - 리포지토리 확장 메서드(감사 로깅 + 복원)

---

#### Q: 플러그인이 트랜잭션에서도 동작하나요? {#q-do-plugins-work-with-transactions}

**A:** 예, 트랜잭션에서도 플러그인이 유지됩니다:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Repository의 경우:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## 추가 리소스 {#additional-resources}

- [핵심 개념](/ko/docs/core-concepts/overview)
- [페이지네이션 가이드](/ko/docs/guides/pagination)
- [오류 처리 가이드](/ko/docs/core-concepts/error-handling)
- [플러그인 개발](/ko/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**여전히 문제가 해결되지 않았나요?** 다음 정보와 함께 [GitHub에서 이슈를 등록하세요](https://github.com/kysera-dev/kysera/issues/new):
- Kysera 버전(`@kysera/core`, `@kysera/executor` 등)
- 데이터베이스 종류 및 버전
- 최소 재현 코드
- 오류 메시지 및 스택 트레이스
