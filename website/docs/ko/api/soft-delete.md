---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "소프트 삭제 플러그인 API 레퍼런스"
slug: "/ko/docs/api/soft-delete"
locale: "ko"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Kysera용 소프트 삭제(Soft delete) 플러그인 - 데이터베이스에서 레코드를 영구적으로 제거하지 않고 삭제됨으로 표시합니다.

## 설치 {#installation}

```bash
npm install @kysera/soft-delete
```

## 개요 {#overview}

| 항목 | 값 |
| --- | --- |
| **번들 크기** | ~4 KB (최소화 기준) |
| **의존성** | @kysera/core |
| **피어 의존성** | @kysera/executor, kysely >=0.29.0, zod (선택 사항) |

## 내보내기 {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="별도 내보내기"}
`SoftDeleteOptionsSchema` 및 `SoftDeleteOptionsSchemaType`은 패키지 루트에서 내보내지 **않습니다**. Zod를 선택적 의존성으로 유지하기 위해 `@kysera/soft-delete/schema`에서 가져오세요.
:::

## 아키텍처 {#architecture}

소프트 삭제 플러그인은 **통합 실행 계층(Unified Execution Layer)**(`@kysera/executor`)을 사용하여 **Repository** 및 **DAL** 패턴 모두에서 동작합니다:

- **플러그인 인터페이스**: `@kysera/executor`의 표준 `Plugin` 인터페이스를 구현합니다
- **쿼리 가로채기**: `interceptQuery()` 훅을 사용하여 SELECT 쿼리에서 소프트 삭제된 레코드를 필터링하고 UPDATE/DELETE 문의 행 범위를 좁힙니다
- **Repository 확장**: `extendRepository()` 훅을 사용하여 리포지토리에 소프트 삭제 메서드를 추가합니다
- **범위 지정 옵트아웃(Scoped Opt-Out)**: 쿼리에서 소프트 삭제된 행을 조회해야 할 때 다른 모든 플러그인을 활성 상태로 유지하면서 executor의 `withPluginMetadata()` 채널을 사용합니다

### 동작 방식 {#how-it-works}

1. executor가 `.selectFrom()`, `.updateTable()`, `.deleteFrom()` 호출을 가로채는 Proxy로 Kysely를 감쌉니다
2. 쿼리가 빌드될 때 플러그인의 `interceptQuery()`가 호출됩니다
3. 플러그인이 쿼리 빌더에 `WHERE deleted_at IS NULL`을 추가하여 SELECT 결과를 필터링하고 UPDATE/DELETE 행 범위를 제한합니다
4. 필터링된 쿼리가 실행됩니다
5. 이는 **Repository와 DAL 패턴 모두에서** 자동으로 동작합니다

## softDeletePlugin {#softdeleteplugin}

소프트 삭제 플러그인 인스턴스를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function softDeletePlugin(options?: SoftDeleteOptions): Plugin
```

### SoftDeleteOptions {#softdeleteoptions}

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp.
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include soft-deleted records by default in queries.
   * When false, soft-deleted records are automatically filtered out.
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete.
   * If not provided, all tables are assumed to support it.
   * Takes precedence over excludeTables when both are provided.
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete.
   * Ignored if the `tables` whitelist is provided.
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records.
   * Tables with different primary key names can be configured.
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations.
   * Uses KyseraLogger interface from @kysera/core.
   * @default silentLogger
   */
  logger?: KyseraLogger
}
```

### 설정 예제 {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

// Default configuration
const plugin = softDeletePlugin()

// Custom column name
const plugin = softDeletePlugin({
  deletedAtColumn: 'removed_at'
})

// UUID primary key
const plugin = softDeletePlugin({
  primaryKeyColumn: 'uuid'
})

// Only specific tables
const plugin = softDeletePlugin({
  tables: ['users', 'posts', 'comments']
})

// Include deleted by default (not recommended)
const plugin = softDeletePlugin({
  includeDeleted: true
})

// Custom logger
import { consoleLogger, createPrefixedLogger } from '@kysera/core'
const plugin = softDeletePlugin({
  logger: createPrefixedLogger('soft-delete', consoleLogger)
})
```

## Repository 패턴 {#repository-pattern}

`@kysera/repository`와 함께 사용하면 플러그인이 리포지토리에 추가 메서드를 확장합니다.

### Repository와 함께 설정하기 {#setup-with-repository}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [
  softDeletePlugin({
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']
  })
])

const userRepo = orm.createRepository(createUserRepository)

// Automatic filtering - findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// Soft delete operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
```

### SoftDeleteMethods 인터페이스 {#softdeletemethods-interface}

리포지토리는 다음 메서드로 확장됩니다:

```typescript
interface SoftDeleteMethods<T> {
  // Single record operations
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>

  // Query methods
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>

  // Bulk operations
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

### softDelete {#softdelete}

`deleted_at` 타임스탬프를 설정하여 레코드를 소프트 삭제합니다.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**매개변수:**

- `id` - 레코드의 기본 키

**반환값:** `deleted_at`이 설정된 소프트 삭제된 레코드

**예외:** 레코드가 존재하지 않으면 `NotFoundError`

**예제:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

`deleted_at` 타임스탬프를 지워 소프트 삭제된 레코드를 복원합니다.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**매개변수:**

- `id` - 레코드의 기본 키

**반환값:** `deleted_at`이 null로 설정된 복원된 레코드

**예외:**

- 레코드가 존재하지 않으면 `NotFoundError`
- 레코드가 존재하지만 소프트 삭제되지 않았으면 `RecordNotDeletedError`
- 복원 도중 레코드가 사라지면(경쟁 상태) `SoftDeleteError`

세 가지 예외 클래스 모두 `@kysera/core`에서 내보내집니다.

**예제:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

데이터베이스에서 레코드를 영구적으로 삭제합니다(소프트 삭제 우회).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**매개변수:**

- `id` - 레코드의 기본 키

**예제:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

소프트 삭제된 레코드를 포함하여 ID로 레코드를 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**매개변수:**

- `id` - 레코드의 기본 키

**반환값:** 레코드 또는 찾지 못한 경우 `null`

**예제:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

소프트 삭제된 레코드를 포함하여 모든 레코드를 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**반환값:** 소프트 삭제된 항목을 포함한 모든 레코드 배열

**예제:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

소프트 삭제된 레코드만 조회합니다.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**반환값:** 소프트 삭제된 레코드만의 배열

**예제:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

단일 쿼리로 여러 레코드를 소프트 삭제합니다(대량 작업).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**매개변수:**

- `ids` - 기본 키 배열

**반환값:** 소프트 삭제된 레코드 배열

**참고:** 일부 ID를 찾지 못한 경우 경고가 로깅되고 부분 결과가 반환됩니다. 누락된 레코드에 대해 예외를 던지지 않으므로, 호출자는 반환된 배열의 길이를 확인하여 누락된 레코드를 감지할 수 있습니다.

**예제:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

단일 쿼리로 소프트 삭제된 여러 레코드를 복원합니다(대량 작업).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**매개변수:**

- `ids` - 기본 키 배열

**반환값:** 복원된 레코드 배열

**예제:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

단일 쿼리로 여러 레코드를 영구 삭제합니다(대량 작업).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**매개변수:**

- `ids` - 기본 키 배열

**예제:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## DAL 패턴 {#dal-pattern}

이 플러그인은 통합 executor 계층을 통해 `@kysera/dal`과 원활하게 동작합니다.

### DAL과 함께 설정하기 {#setup-with-dal}

```typescript standalone
import { createQuery, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

async function createReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const ctx = createContext<Database>(executor)
  return (id: number) => getUser(ctx, id)
}
```

### 트랜잭션 지원 (DAL) {#transaction-support-dal}

플러그인은 트랜잭션으로 자동 전파됩니다:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### 필터 우회하기 (DAL) {#bypassing-filters-dal}

DAL 쿼리에 소프트 삭제된 행을 포함하려면 `withPluginMetadata()`로 메타데이터 범위가 지정된 executor를 파생하세요. 소프트 삭제 필터만 비활성화되고 다른 모든 플러그인(RLS, timestamps 등)은 활성 상태로 유지됩니다:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="이 용도로 getRawDb() 사용 피하기"}
`getRawDb()`는 소프트 삭제뿐만 아니라 **모든** 플러그인 인터셉터를 우회합니다. RLS 플러그인이 설치된 경우 테넌트 필터링까지 제거되어 테넌트 간 데이터 유출이 발생할 수 있습니다. 범위가 지정된 옵트아웃에는 `withPluginMetadata()`를 사용하세요.
:::

## CQRS-lite 패턴 {#cqrs-lite-pattern}

공유 플러그인을 사용하여 Repository(쓰기)와 DAL(읽기)을 결합합니다:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## 자동 쿼리 필터링 {#automatic-query-filtering}

플러그인은 SELECT 쿼리에서 소프트 삭제된 레코드를 자동으로 필터링합니다:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## 쿼리 가로채기 구현 {#query-interception-implementation}

플러그인은 `@kysera/executor` Plugin 인터페이스의 `interceptQuery()`를 사용합니다:

<!-- doc-snippet: skip -->
```typescript
// Simplified plugin implementation
{
  name: '@kysera/soft-delete',
  version: '0.10.7', // injected from package.json at build time

  interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
    // Filter SELECT/UPDATE/DELETE when not explicitly including deleted
    if (
      ['select', 'update', 'delete'].includes(context.operation) &&
      !context.metadata['includeDeleted'] &&
      !includeDeleted
    ) {
      return qb.where(`${context.table}.${deletedAtColumn}`, 'is', null)
    }
    return qb
  },

  extendRepository<T>(repo: T): T {
    // Add softDelete, restore, hardDelete methods...
  }
}
```

**동작 방식:**

1. `createExecutor`가 Proxy로 Kysely를 감쌉니다
2. `.selectFrom()`, `.updateTable()` 또는 `.deleteFrom()`이 호출되면 플러그인의 `interceptQuery()` 훅이 실행됩니다
3. 쿼리 빌더에 `WHERE deleted_at IS NULL` 필터가 적용되어 SELECT 결과를 필터링하고 UPDATE/DELETE 행 범위를 제한합니다
4. 수정된 쿼리가 실행됩니다
5. **Repository와 DAL 패턴 모두에서** 자동으로 동작합니다

## 메서드 오버라이드 패턴 {#method-override-pattern}

**중요**: 소프트 삭제 자체는 **메서드 오버라이드(Method Override)** 패턴을 사용하며, `DELETE`가 암묵적으로 변환되는 일은 절대 없습니다:

- ✅ **SELECT 쿼리**는 소프트 삭제된 레코드를 제외하도록 자동으로 필터링됩니다
- ✅ **UPDATE/DELETE 문**은 `deleted_at IS NULL`로 범위가 제한됩니다(소프트 삭제된 행은 변경 불가)
- ❌ **DELETE 작업**은 자동으로 소프트 삭제로 변환되지 않습니다
- ✅ `delete()` 대신 `softDelete()` 메서드를 명시적으로 사용하세요
- ✅ 소프트 삭제를 우회하고 실제 DELETE를 수행하려면 `hardDelete()` 메서드를 사용하세요

이 설계는 단순성과 명시성을 위해 의도적으로 채택되었습니다.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## 트랜잭션 지원 {#transaction-support}

소프트 삭제 작업은 ACID 속성을 준수하며 트랜잭션에서 올바르게 동작합니다.

### Repository 패턴 트랜잭션 {#repository-pattern-transactions}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

function archiveUsers(db: Kysely<Database>) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<User>
    await users.softDelete(1)
    await users.softDeleteMany([2, 3, 4])
  })
}
```

### DAL 패턴 트랜잭션 {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### 연쇄 소프트 삭제 패턴 {#cascade-soft-delete-pattern}

연관된 엔티티의 경우 연쇄 소프트 삭제(cascade soft delete)를 직접 구현하세요:

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

## withPluginMetadata() - 범위 지정 옵트아웃 {#withpluginmetadata---scoped-opt-out}

소프트 삭제된 행에 접근해야 하는 확장 메서드(`restore()`, `findAllWithDeleted()`, `findDeleted()` 등)는 `@kysera/executor`의 `withPluginMetadata()`로 메타데이터 범위가 지정된 executor를 파생합니다. 오직 소프트 삭제 필터만 이 메타데이터에 반응하며 다른 모든 플러그인은 활성 상태로 유지됩니다:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const list = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

function createReaders(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    active: () => list(executor),
    // Both reads still pass through every other interceptor, including RLS.
    includingDeleted: () => list(withDeleted),
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
  }
}
```

:::warning{title="왜 getRawDb()를 사용하지 않나요?"}
이전의 `getRawDb()` 우회 방식은 **모든** 플러그인을 건너뛰었기 때문에, RLS와 함께 사용할 경우 `findAllWithDeleted()`가 다른 테넌트의 행을 유출했습니다. `getRawDb()`는 진정으로 플러그인 없는 내부 작업을 위해 계속 제공되지만, 범위 지정 옵트아웃에는 `withPluginMetadata()`를 사용해야 합니다.
:::

## 데이터베이스 스키마 {#database-schema}

테이블에 `deleted_at` 컬럼이 있는지 확인하세요:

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

## TypeScript 타입 {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

두 번째 매개변수는 기본 리포지토리 타입이며, 결과는 해당 리포지토리의 메서드와 `SoftDeleteMethods<Entity>`를 결합합니다:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### 데이터베이스 스키마 타입 {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### 플러그인 타입 {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## 성능 고려 사항 {#performance-considerations}

### 배치 작업 {#batch-operations}

배치 작업은 효율적인 단일 쿼리를 사용합니다:

| 레코드 수 | 루프 소요 시간 | 배치 소요 시간 | 속도 향상 |
| --- | --- | --- | --- |
| 10 | 200ms | 15ms | 13x |
| 100 | 2000ms | 20ms | 100x |
| 1000 | 20000ms | 50ms | 400x |

### 부분 인덱스 (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### 쿼리 성능 {#query-performance}

소프트 삭제 필터는 최소한의 오버헤드만 추가합니다:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## 모범 사례 {#best-practices}

### 1. Nullable deleted_at 사용하기 {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. 연쇄 삭제 처리하기 {#2-handle-cascade-delete}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

### 3. 오래된 레코드 정리하기 {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. 다른 플러그인과 결합하기 {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. 명시적 메서드 사용하기 {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## 에러 처리 {#error-handling}

```typescript
import { NotFoundError } from '@kysera/core'

try {
  await userRepo.softDelete(userId)
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error(error.message) // 'Record not found'
    console.error(error.detail) // '{"id":123}' — JSON string of the lookup filters
  }
}
```

## 전체 예제 {#complete-examples}

### Repository 패턴 예제 {#repository-pattern-example}

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function compare(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const active = await users.findAll()
  const includingDeleted = await users.findAllWithDeleted()
  await users.restore(id)
  return { active, includingDeleted }
}
```

### DAL 패턴 예제 {#dal-pattern-example}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Define queries
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Execute queries
const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Scoped opt-out: soft-delete filter off, all other plugins stay active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const allUsers = await getAllUsers(withDeleted) // Includes soft-deleted
```

### CQRS-lite 예제 {#cqrs-lite-example}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function rename(db: Kysely<Database>, id: number, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).update(id, { name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## 관련 문서 {#see-also}

- [소프트 삭제 플러그인 가이드](/ko/docs/plugins/soft-delete)
- [@kysera/executor](/ko/docs/api/executor) - 통합 실행 계층
- [@kysera/repository](/ko/docs/api/repository) - Repository 패턴
- [@kysera/dal](/ko/docs/api/dal) - 데이터 접근 계층(DAL)
- [@kysera/audit](/ko/docs/api/audit) - 감사 로깅
