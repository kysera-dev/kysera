---
title: "소프트 삭제"
description: "Kysera용 소프트 삭제 플러그인"
slug: "/ko/docs/plugins/soft-delete"
locale: "ko"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# 소프트 삭제 플러그인 {#soft-delete-plugin}

데이터베이스에서 레코드를 영구적으로 제거하지 않고 삭제된 것으로 표시합니다. 통합 `@kysera/executor` 레이어를 통해 **Repository** 패턴과 **DAL** 패턴 모두에서 소프트 삭제 필터링이 자동으로 동작합니다.

## 설치 {#installation}

```bash
npm install @kysera/soft-delete
```

## 빠른 시작 {#quick-start}

### Repository 패턴 {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### DAL 패턴 {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## 설정 {#configuration}

모든 옵션은 선택 사항이며 합리적인 기본값이 제공됩니다:

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### 설정 예제 {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Repository 확장 {#repository-extensions}

이 플러그인은 `@kysera/repository`로 생성된 repository에 다음 메서드를 추가합니다:

### 단일 레코드 작업 {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| 메서드                | 설명                                                                                                   | 반환값                | 예외                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------ | --------------------- | -------------------------------------------------------------------------- |
| `softDelete(id)`      | deleted_at을 현재 시간으로 설정합니다(SQL `CURRENT_TIMESTAMP`가 아닌, 클라이언트에서 생성하고 방언에 맞게 포맷된 타임스탬프) | 소프트 삭제된 레코드  | 레코드가 없으면 `NotFoundError`                                            |
| `restore(id)`         | deleted_at을 NULL로 설정합니다                                                                         | 복원된 레코드         | 찾을 수 없으면 `NotFoundError`, 삭제되지 않았으면 `RecordNotDeletedError`  |
| `hardDelete(id)`      | 레코드를 영구적으로 삭제합니다(실제 DELETE)                                                            | void                  | 해당 없음                                                                  |
| `findWithDeleted(id)` | 소프트 삭제된 레코드를 포함하여 ID로 조회합니다                                                        | 레코드 또는 null      | 해당 없음                                                                  |

### 일괄 작업 {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| 메서드                | 설명                                 | 반환값                    | 예외                                                             |
| --------------------- | ------------------------------------ | ------------------------- | ---------------------------------------------------------------- |
| `softDeleteMany(ids)` | 여러 레코드를 소프트 삭제합니다      | 소프트 삭제된 레코드 배열 | 일부 레코드를 찾을 수 없으면 경고를 출력합니다(부분 결과 반환)   |
| `restoreMany(ids)`    | 여러 레코드를 복원합니다             | 복원된 레코드 배열        | 해당 없음                                                        |
| `hardDeleteMany(ids)` | 여러 레코드를 영구적으로 삭제합니다  | void                      | 해당 없음                                                        |

### 쿼리 메서드 {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| 메서드                 | 설명                                                   | 반환값                       |
| ---------------------- | ------------------------------------------------------ | ---------------------------- |
| `findAll()`            | 활성 레코드만 반환합니다(자동 필터링)                  | 삭제되지 않은 레코드 배열    |
| `findById(id)`         | 삭제되지 않은 경우에만 반환합니다(자동 필터링)         | 레코드 또는 null             |
| `findAllWithDeleted()` | 소프트 삭제된 레코드를 포함한 모든 레코드를 반환합니다 | 모든 레코드 배열             |
| `findDeleted()`        | 소프트 삭제된 레코드만 반환합니다                      | 삭제된 레코드 배열           |

## 자동 쿼리 필터링 {#automatic-query-filtering}

SELECT 쿼리는 Repository 패턴과 DAL 패턴 모두에서 소프트 삭제된 레코드를 자동으로 제외합니다:

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### 동작 방식 {#how-it-works}

이 플러그인은 `@kysera/executor`의 쿼리 인터셉션을 사용합니다:

1. `createORM` 또는 `createExecutor`가 플러그인을 인식하는 executor로 Kysely를 감쌉니다
2. executor가 Proxy를 사용하여 `.selectFrom()`, `.updateTable()`, `.deleteFrom()` 호출을 가로챕니다
3. 쿼리가 빌드될 때 각 플러그인에 대해 `interceptQuery()`가 호출됩니다
4. 소프트 삭제 플러그인이 쿼리 빌더에 `WHERE deleted_at IS NULL`을 추가하여 SELECT 결과를 필터링하고 UPDATE/DELETE의 행 범위를 좁힙니다
5. 필터링된 쿼리가 실행됩니다

**이 기능은 Repository 패턴과 DAL 패턴 모두에서 자동으로 동작합니다.**

별칭이 지정된 참조도 올바르게 처리됩니다. `selectFrom('users as u')`의 경우
플러그인은 기본 이름 `users`를 전달받으므로(`tables`/`excludeTables` 허용
목록이 계속 일치함) 별칭으로 필터를 한정합니다(`WHERE u.deleted_at IS NULL`).
배열 크로스 조인 형식(`selectFrom(['users as u', 'posts'])`)에서는 일치하는
테이블 항목마다 필터가 한 번씩 적용됩니다.

공통 테이블 식(CTE)도 마찬가지로 처리됩니다. executor가 `with()` /
`withRecursive()`에 전달된 문자열 이름을 등록하므로 CTE 이름을 소프트 삭제
테이블로 오인하지 않습니다. 즉, CTE에 대한 `selectFrom('active_users')`에는
필터가 적용되지 않습니다. 반면 CTE *본문*은 여전히 executor를 통해 빌드되므로
정상적으로 필터링됩니다.

### 필터링 동작 {#filtering-behavior}

| 쿼리 유형 | 필터링 여부 | 비고                                                                                       |
| --------- | ----------- | ------------------------------------------------------------------------------------------ |
| SELECT    | ✅ 예       | 자동으로 `WHERE deleted_at IS NULL` 추가                                                   |
| INSERT    | ❌ 아니오   | 삽입에는 영향을 주지 않음                                                                  |
| UPDATE    | ✅ 예       | `deleted_at IS NULL`로 범위가 제한되어 소프트 삭제된 행은 수정할 수 없음                   |
| DELETE    | ✅ 예       | `deleted_at IS NULL`로 범위가 제한됨. 소프트 삭제로 변환되지 않으므로 `softDelete()`를 사용하세요 |

**중요**: DELETE 문은 활성 행으로 범위가 좁혀지지만 자동으로 소프트 삭제로 변환되지는 않습니다. 이는 단순성과 명시성을 위한 의도적인 설계입니다. 소프트 삭제를 수행하려면 `softDelete()` 메서드를 사용하세요.

## 사용 예제 {#usage-examples}

### Repository 패턴 예제 {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### DAL 패턴 예제 {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### 결합 패턴 (CQRS-lite) {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## 데이터베이스 스키마 {#database-schema}

테이블에 deleted_at 컬럼이 있는지 확인하세요:

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## 트랜잭션 지원 {#transaction-support}

변경 작업을 수행하기 전에 `withTransaction(trx)`로 repository를 트랜잭션에 바인딩하세요. `orm.createRepository`만 호출하면 repository는 여전히 외부 executor에 바인딩됩니다.

### Repository 패턴 {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### DAL 패턴 {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### 계단식 소프트 삭제 {#cascade-soft-delete}

관련 엔티티의 경우 계단식 소프트 삭제를 수동으로 구현하세요:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**플러그인은 트랜잭션으로 자동 전파되므로** 두 패턴 모두에서 소프트 삭제 필터링이 올바르게 동작합니다.

## 쿼리별 재정의 {#per-query-override}

메타데이터 범위가 지정된 executor를 파생하면 다른 플러그인을 비활성화하지 않고도
특정 쿼리에서 소프트 삭제 필터를 제외할 수 있습니다.

### withPluginMetadata 사용(권장) {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

메타데이터 채널은 범위가 제한되어 있어 키를 명시적으로 읽는 플러그인만 이에
반응합니다. 소프트 삭제 플러그인은 `metadata.includeDeleted === true`일 때
필터를 건너뛰며, RLS와 같은 보안 플러그인은 의도적으로 이 채널을 무시하므로
이 예외 처리로 인해 테넌트 가시성이 넓어지지 않습니다.

### getRawDb를 사용하지 않는 이유 {#why-not-getrawdb}

`getRawDb()`는 원시 Kysely 인스턴스를 반환하므로 소프트 삭제뿐만 아니라
**모든** 플러그인 인터셉터를 우회합니다. RLS 플러그인이 설치된 환경에서는
무해한 "삭제된 행 포함" 쿼리가 테넌트 간 데이터 유출로 이어질 수 있습니다.
`getRawDb()`는 정말로 플러그인이 필요 없는 내부 처리용으로만 사용하고, 범위가
제한된 필터 제외에는 `withPluginMetadata`를 사용하세요.

## 모범 사례 {#best-practices}

### 1. 스키마 설계 {#1-schema-design}

항상 nullable한 `deleted_at` 컬럼을 사용하세요:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. 데이터베이스 인덱스 {#2-database-indexes}

활성 레코드용 부분 인덱스를 생성하세요(PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

MySQL 및 SQLite의 경우 일반 인덱스를 사용하세요:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. 주기적 정리 {#3-periodic-cleanup}

테이블 비대화를 방지하려면 오래된 소프트 삭제 레코드를 영구 삭제하세요:

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. 계단식 작업 {#4-cascade-operations}

관련 엔티티에 대한 계단식 소프트 삭제를 구현하세요:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. 고유 제약 조건 {#5-unique-constraints}

이메일당 하나의 활성 행만 허용하려면 검토된 마이그레이션의 일부로 `email`에 대한 무조건적인 고유 제약 조건을 제거하세요. `deleted_at`은 nullable이므로 `UNIQUE (email, deleted_at)`은 여러 활성 행을 허용합니다. 삭제된 레코드를 복원하기 전에 더 최신 활성 행과의 충돌 가능성을 처리하세요.

PostgreSQL과 SQLite는 부분 고유 인덱스를 지원합니다.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

MySQL의 경우 삭제된 행에 대해서만 `NULL`이 되는 생성 컬럼에 인덱스를 거세요. 원본 email 컬럼의 길이와 정렬(collation)을 일치시켜야 합니다. 이 예제는 활성 행의 email이 null이 아니라고 가정합니다.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## 스키마 검증(선택 사항) {#schema-validation-optional}

소프트 삭제 플러그인은 선택적으로 설정에 대한 Zod 스키마 검증을 지원합니다:

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
기본 `@kysera/soft-delete` 패키지는 Zod가 설치되어 있지 않아도 동작합니다. 런타임 검증이 필요한 경우에만 `/schema`에서 가져오세요.
:::

## 아키텍처 {#architecture}

소프트 삭제 플러그인은 통합 `@kysera/executor` 레이어를 사용합니다:

### 플러그인 인터페이스 {#plugin-interface}

이 플러그인은 `@kysera/executor`의 표준 `Plugin` 인터페이스를 구현합니다:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### 동작 방식 {#how-it-works-1}

1. **쿼리 인터셉션**: `interceptQuery()` 훅이 SELECT 쿼리에 `WHERE deleted_at IS NULL`을 추가하고 UPDATE/DELETE 문의 행 범위를 좁힙니다
2. **Repository 확장**: `extendRepository()` 훅이 소프트 삭제 메서드(softDelete, restore 등)를 추가합니다
3. **범위 제한 필터 제외**: 소프트 삭제된 행에 접근해야 하는 확장 메서드(`restore()`, `findDeleted()` 등)는 모든 플러그인을 우회하는 대신 내부적으로 `withPluginMetadata` 채널을 사용합니다
4. **패턴 간 지원**: Repository 패턴과 DAL 패턴 모두에서 동작합니다

`restore()`의 존재 여부 확인은 `@kysera/core`의 작업별 행 캐시(v0.10+)를 추가로 참조합니다. 감사(audit) 플러그인이 동일한 호출을 감싸고 있을 때 이전 값 조회가 동일한 가시성을 가지므로 두 번째 SELECT를 실행하는 대신 해당 SELECT를 재사용합니다. 플러그인이 단독으로 실행될 때의 동작은 동일합니다.

PostgreSQL과 SQLite에서는 `softDelete()`가 업데이트 후 재조회(read-back)를 단일 `UPDATE ... RETURNING` 문으로 통합합니다(v0.10+). MySQL과 MSSQL은 두 개의 문(UPDATE + SELECT) 경로를 유지합니다. 결과와 오류는 모든 방언에서 동일합니다.

### 메서드 오버라이드 패턴 {#method-override-pattern}

**중요**: 소프트 삭제 자체는 **메서드 오버라이드(Method Override)** 패턴을 사용하며, `DELETE`가 암묵적으로 변환되는 일은 절대 없습니다:

| 작업                  | 동작                                                                       |
| --------------------- | -------------------------------------------------------------------------- |
| ✅ SELECT 쿼리        | 자동으로 필터링됨 (`WHERE deleted_at IS NULL`)                             |
| ✅ UPDATE 문          | `deleted_at IS NULL`로 범위가 제한되어 소프트 삭제된 행은 수정할 수 없음   |
| ✅ DELETE 문          | `deleted_at IS NULL`로 범위가 제한되며, 소프트 삭제로 변환되지 않음        |
| ✅ Repository 메서드  | `softDelete()`, `restore()` 등으로 확장됨                                  |
| ✅ 영구 삭제          | 실제 DELETE에는 `hardDelete()` 메서드를 사용                               |

**이 설계는 단순성과 명시성을 위한 의도적인 결정입니다.** 사용자는 소프트 삭제를 수행하기 위해 `delete()` 대신 명시적으로 `softDelete()`를 호출해야 합니다.

### 성능 특성 {#performance-characteristics}

- **SELECT 오버헤드**: 최소 수준(WHERE 절 하나만 추가)
- **일괄 작업**: 여러 레코드에 대해 단일 쿼리 실행
- **인덱스 지원**: 부분 인덱스 권장(PostgreSQL)
- **트랜잭션 지원**: 완전한 ACID 준수
## 참고 자료 {#see-also}

- [플러그인 개요](/ko/docs/plugins/overview)
- [플러그인 작성 가이드](/ko/docs/plugins/authoring-guide)
- [@kysera/soft-delete API 레퍼런스](/ko/docs/api/soft-delete)
- [@kysera/executor API 레퍼런스](/ko/docs/api/executor)
- [@kysera/dal API 레퍼런스](/ko/docs/api/dal)
