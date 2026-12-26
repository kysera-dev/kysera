---
symbols:
  - ALL_OPERATORS
  - ARRAY_OPERATORS
  - ApplyPluginsFunction
  - ArrayOperators
  - COMPARISON_OPERATORS
  - ColumnValidationOptions
  - ComparisonOperators
  - FieldOperators
  - LOGICAL_OPERATORS
  - NULL_OPERATORS
  - NullOperators
  - PluginOrm
  - RANGE_OPERATORS
  - RangeOperator
  - RepositoriesFromFactory
  - RepositoryFactoryMap
  - STRING_OPERATORS
  - SortSpec
  - StatusTransitionOptions
  - StringOperators
  - TableOperationsOptions
  - UpsertOptions
  - ValidationError
  - ValidationIssue
  - ValidationResult
  - applyCondition
  - applyWhereClause
  - createBaseRepository
  - createTableOperations
  - extractColumns
  - getAllowedColumnsFromPkConfig
  - hasOperators
  - isLogicalOperator
  - isOperatorObject
  - isValidOperator
  - normalizeSchema
  - validateColumnNames
  - validateConditions
  - validateOperators
title: "@kysera/repository"
description: "리포지토리 패턴 패키지 API 레퍼런스"
slug: "/ko/docs/api/repository"
locale: "ko"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

검증 라이브러리에 구애받지 않는 설계를 갖춘 타입 안전 리포지토리 패턴 구현입니다. Zod, Valibot, TypeBox 또는 네이티브 TypeScript 검증을 지원합니다.

## 설치 {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## 개요 {#overview}

**의존성:** @kysera/executor, @kysera/dal, @kysera/core
**피어 의존성:** kysely >=0.29.0, zod ^4.3.6 (선택 사항)

:::tip{title="통합 실행 계층"}
`@kysera/repository`는 내부적으로 플러그인 관리를 위해 `@kysera/executor`를 사용합니다. 플러그인은 쿼리 인터셉션(`interceptQuery`)과 리포지토리 확장(`extendRepository`)을 통해 동작합니다. 쿼리 인터셉터는 Repository와 DAL 패턴 모두에 적용되며, 리포지토리 확장은 Repository 패턴에서만 동작합니다.
:::

## 핵심 내보내기 {#core-exports}

```typescript
// Factory functions
export { createRepositoryFactory } from './repository'
export { createRepositoriesFactory } from './helpers'
export { createSimpleRepository } from './repository'
export type { Executor, RepositoryFactoryMap, RepositoriesFromFactory } from './helpers'

// Repository manager with plugins
export { createORM, withPlugins } from './plugin'
export type { PluginOrm, ApplyPluginsFunction } from './plugin'

// Validation
export { getValidationMode, shouldValidate, createValidator, safeParse } from './validation'

// Validation adapters
export {
  zodAdapter,
  valibotAdapter,
  typeboxAdapter,
  nativeAdapter,
  customAdapter,
  normalizeSchema,
  isValidationSchema
} from './validation-adapter'
export type {
  ValidationSchema,
  ValidationError,
  ValidationIssue,
  ValidationResult
} from './validation-adapter'

// Base repository
export { createBaseRepository } from './base-repository'
export type { BaseRepository, RepositoryConfig, TableOperations } from './base-repository'

// Table operations
export { createTableOperations } from './table-operations'
export type { TableOperationsOptions } from './table-operations'

// Query operators
export {
  isOperatorObject,
  isValidOperator,
  isLogicalOperator,
  hasOperators,
  validateOperators,
  extractColumns,
  applyCondition,
  applyWhereClause,
  InvalidOperatorError,
  InvalidOperatorValueError,
  ALL_OPERATORS,
  COMPARISON_OPERATORS,
  ARRAY_OPERATORS,
  STRING_OPERATORS,
  NULL_OPERATORS,
  RANGE_OPERATORS,
  LOGICAL_OPERATORS
} from './operators'
export type {
  FindOptions,
  FindResult,
  WhereClause,
  SortSpec,
  OperatorKey,
  ComparisonOperators,
  ArrayOperators,
  StringOperators,
  NullOperators,
  RangeOperator,
  FieldOperators,
  ConditionValue
} from './operators'

// Context-aware repository
export { ContextAwareRepository } from './context-aware'

// Upsert helpers
export { upsert, upsertMany, atomicStatusTransition } from './upsert'
export type { UpsertOptions, StatusTransitionOptions } from './upsert'

// Primary key & column-safety utilities
export { extractPrimaryKey } from './primary-key-utils'
export {
  assertValidIdentifier,
  validateColumnNames,
  validateConditions,
  getAllowedColumnsFromPkConfig
} from './column-validation'
export type { ColumnValidationOptions } from './column-validation'

// Re-export executor types
export type { Plugin, QueryBuilderContext } from '@kysera/executor'
export { PluginValidationError, validatePlugins, resolvePluginOrder } from '@kysera/executor'

// Types AND runtime primary-key helpers (normalizePrimaryKeyConfig,
// isCompositeKey, getPrimaryKeyColumns, normalizePrimaryKeyInput, isValidRow)
export * from './types'
```

:::note{title="연산자 오류"}
알 수 없는 연산자 이름(예: `$regex`)에는 `InvalidOperatorError`가 발생하며,
유효한 연산자에 잘못된 형식의 값이 전달된 경우(배열이 아닌 `$in`, 두 요소 튜플이 아닌
`$between`, 문자열이 아닌 문자열 연산자, 불리언이 아닌 `$isNull`)에는
`InvalidOperatorValueError`가 발생합니다.
두 경우 모두 필터를 조용히 무시하여 전체 테이블을 반환하는 대신 명시적으로 실패합니다.
자세한 내용은 [쿼리 연산자](/ko/docs/api/repository/operators#error-handling)를 참조하세요.
:::

| 내보내기 | 용도 |
| --- | --- |
| `normalizeSchema` | 스키마와 유사한 모든 객체를 ValidationSchema로 정규화 |
| `ValidationIssue` | 검증 오류 상세 정보 |
| `isOperatorObject` | 값이 연산자 객체인지 확인($ 접두사가 붙은 키 포함) |
| `isValidOperator` | 키가 유효한 연산자인지 확인 |
| `isLogicalOperator` | 키가 논리 연산자(`$or`, `$and`)인지 확인 |
| `hasOperators` | where 절이 단순 동등 비교 대신 연산자를 사용하는지 확인 |
| `validateOperators` | where 절의 모든 연산자 검증 |
| `extractColumns` | where 절에서 컬럼 이름 추출(검증용) |
| `applyCondition` | 조건 값을 파싱하여 쿼리 빌더에 적용 |
| `applyWhereClause` | where 절(`$or`/`$and` 지원 포함)을 표현식 빌더에 적용 |
| `ALL_OPERATORS` | 모든 유효한 연산자(검증용) |
| `COMPARISON_OPERATORS` | 지원되는 모든 비교 연산자 |
| `ARRAY_OPERATORS` | 지원되는 모든 배열 연산자 |
| `STRING_OPERATORS` | 지원되는 모든 문자열 연산자 |
| `NULL_OPERATORS` | 지원되는 모든 null 연산자 |
| `RANGE_OPERATORS` | 범위 연산자 |
| `LOGICAL_OPERATORS` | 논리 연산자 |
| `SortSpec` | 단일 정렬 명세 |
| `ComparisonOperators` | 숫자 및 비교 가능한 값을 위한 비교 연산자 |
| `ArrayOperators` | IN/NOT IN 쿼리용 배열 연산자 |
| `StringOperators` | 문자열 패턴 연산자 |
| `NullOperators` | Null 검사 연산자 |
| `RangeOperator` | BETWEEN 쿼리용 범위 연산자 |
| `FieldOperators` | 필드 값에 대해 결합된 모든 연산자 |

## createRepositoryFactory {#createrepositoryfactory}

개별 리포지토리를 생성하는 메서드를 제공하는 타입 지정 리포지토리 팩토리를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function createRepositoryFactory<DB>(executor: Executor<DB>): {
  executor: Executor<DB>
  create<TableName extends keyof DB & string, Entity, PK = number>(
    config: RepositoryConfig<DB[TableName], Entity> & { tableName: TableName }
  ): Repository<Entity, DB, PK>
}

// Executor accepts a Kysely instance, a Transaction, or a plugin-aware
// KyseraExecutor from @kysera/executor (alias of AnyExecutor from @kysera/core)
type Executor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

### RepositoryConfig {#repositoryconfig}

```typescript
interface RepositoryConfig<Table, Entity> {
  tableName: string // factory.create() narrows this to keyof DB & string
  /**
   * PostgreSQL schema for this repository.
   * When set, all queries are scoped to this schema.
   * @example 'auth', 'admin', 'tenant_123'
   */
  schema?: string
  primaryKey?: PrimaryKeyColumn // Default: 'id'
  primaryKeyType?: PrimaryKeyTypeHint // Default: 'number'
  /**
   * Database dialect configuration.
   * Recommended for production to avoid relying on Kysely internals.
   * @deprecated Wrapper kept for backwards compatibility — see note below
   */
  dialect?: DialectConfig
  mapRow: (row: Selectable<Table>) => Entity
  schemas: {
    entity?: ValidationSchema<Entity> // Optional result validation
    create: ValidationSchema // Required input validation
    update?: ValidationSchema // Optional update validation (uses create.partial() if omitted)
  }
  validateDbResults?: boolean // Default: NODE_ENV === 'development'
  validationStrategy?: 'none' | 'strict' // Default: 'strict'
  logger?: KyseraLogger // Warnings and diagnostics. Default: silentLogger
}

// Primary key types
type PrimaryKeyColumn = string | string[] // Single: 'id', Composite: ['tenant_id', 'user_id']
type PrimaryKeyTypeHint = 'number' | 'string' | 'uuid'

// Dialect configuration
interface DialectConfig {
  dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // = Dialect from @kysera/core
}
```

:::note{title="DialectConfig는 더 이상 사용되지 않습니다"}
`DialectConfig`는 `Dialect` 유니온을 감싸는 레거시 래퍼이며 하위 호환성을 위해 유지됩니다.
새 코드에서 방언(dialect) 타입 자체가 필요한 경우 `@kysera/core`에서 `Dialect`를 가져와 사용하세요.
:::

**Schema 옵션:**

`schema` 옵션은 멀티 테넌트 애플리케이션이나 도메인 분리를 위한 PostgreSQL 스키마 지원을 활성화합니다:

```typescript standalone
import { getTenantSchemaName } from '@kysera/dialects'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

// Resolve tenantId from the authenticated request.
function createUserRepositories(db: Kysely<Database>, tenantId: string) {
  const factory = createRepositoryFactory(db)
  const inSchema = (schema: string) => factory.create({
    tableName: 'users',
    schema,
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return { tenant: inSchema(getTenantSchemaName(tenantId)), auth: inSchema('auth') }
}
```

### Zod 사용 예제 {#example-with-zod}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1)
})

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(CreateUserSchema)
    // update automatically uses CreateUserSchema.partial()
  }
})
```

### 네이티브 어댑터 사용 예제 (검증 없음) {#example-with-native-adapter-no-validation}

```typescript
import { createRepositoryFactory, nativeAdapter } from '@kysera/repository'

interface CreateUserInput {
  email: string
  name: string
}

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: nativeAdapter<CreateUserInput>(),
    update: nativeAdapter<Partial<CreateUserInput>>()
  },
  validateDbResults: false
})
```

## 리포지토리 메서드 {#repository-methods}

모든 리포지토리 메서드는 타입 안전하며 설정된 검증 라이브러리(Zod, Valibot, TypeBox 또는 네이티브 TypeScript)와 통합됩니다.

### 단일 레코드 작업 {#single-record-operations}

<!-- doc-snippet: skip -->
```typescript
// Find by ID
async findById(id: PK): Promise<Entity | null>

// Create - validates input with create schema
async create(input: unknown): Promise<Entity>

// Update - validates input with update schema (or create.partial())
async update(id: PK, input: unknown): Promise<Entity>

// Delete - always a hard DELETE. The soft-delete plugin never converts this
// method; it adds separate softDelete()/restore()/hardDelete() methods instead.
async delete(id: PK): Promise<boolean>
```

**검증 통합:**

`create`와 `update` 메서드는 설정된 스키마를 사용하여 입력값을 자동으로 검증합니다:

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  age: z.number().min(18)
})

const factory = createRepositoryFactory(db)
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: zodAdapter(CreateUserSchema)
    // update automatically uses CreateUserSchema.partial()
  }
})

// ✅ Valid input - passes validation
const user = await userRepo.create({
  email: 'alice@example.com',
  name: 'Alice',
  age: 25
})

// ❌ Invalid input - throws validation error
await userRepo.create({
  email: 'not-an-email',
  name: '',
  age: 15
})
// ValidationError: email must be valid email, name must not be empty, age must be >= 18

// Update validation (all fields optional by default)
await userRepo.update(user.id, {
  name: 'Alice Updated' // Only updating name - valid!
})
```

### 일괄 작업 {#batch-operations}

<!-- doc-snippet: skip -->
```typescript
// Find multiple
async findByIds(ids: PK[]): Promise<Entity[]>

// Bulk create
async bulkCreate(inputs: unknown[]): Promise<Entity[]>

// Bulk update
async bulkUpdate(updates: Array<{ id: PK; data: unknown }>): Promise<Entity[]>

// Bulk delete
async bulkDelete(ids: PK[]): Promise<number>
```

**`bulkCreate` 동작 방식:**

- **PostgreSQL/SQLite:** 효율성을 위해 단일 `INSERT ... RETURNING` 쿼리를 사용합니다.
- **MySQL:** 자동 트랜잭션 내에서 레코드를 하나씩 삽입합니다(MySQL은 `RETURNING`을 지원하지 않음). 삽입 중 하나라도 실패하면 전체 배치가 롤백됩니다.

**`bulkUpdate` 동작 방식:**

- 업데이트는 병렬이 아니라 **순차적으로**(한 번에 하나씩) 처리됩니다.
- 레코드를 하나라도 찾지 못하면 즉시 `NotFoundError`가 발생하고 나머지 업데이트는 건너뜁니다.
- 원자성을 보장하려면 트랜잭션으로 감싸세요: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — 콜백에서는 반드시 트랜잭션에 바인딩된 리포지토리를 사용해야 합니다(외부 리포지토리를 호출하면 트랜잭션을 벗어나며, kysely 0.29부터는 단일 연결 SQLite에서 교착 상태가 발생합니다).

### 쿼리 작업 {#query-operations}

<!-- doc-snippet: skip -->
```typescript
// Find all
async findAll(): Promise<Entity[]>

// Find with conditions (simple equality)
async find(options?: { where?: Record<string, unknown> }): Promise<Entity[]>

// Find with advanced operators, sorting, and column selection
async find<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<Pick<Entity, Cols>[]>

// Find one
async findOne<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<Pick<Entity, Cols> | null>

// Count
async count(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<number>

// Exists
async exists(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<boolean>

// Find with count (for pagination UI)
async findAndCount<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<{
  items: Pick<Entity, Cols>[]
  total: number
}>
```

### 연산자를 활용한 향상된 find() {#enhanced-find-with-operators}

`find()` 메서드는 고급 필터링, 정렬 및 컬럼 선택을 위해 MongoDB 스타일의 쿼리 연산자를 지원합니다:

```typescript standalone
import type { FindOptions, WhereClause } from '@kysera/repository'

interface User { id: number; email: string; status: string }
const where: WhereClause<User> = { status: { $eq: 'active' } }

// Use sort for multiple columns. For a single column, use orderBy and orderDirection.
const page: FindOptions<User, 'id' | 'email'> = {
  where,
  select: ['id', 'email'],
  sort: [{ column: 'email', direction: 'asc' }, { column: 'id', direction: 'asc' }],
  limit: 20,
  offset: 0
}
```

**지원되는 연산자:**

| 연산자 | 설명 | 예제 |
|----------|-------------|---------|
| `$eq` | 같음 | `{ status: { $eq: 'active' } }` |
| `$ne` | 같지 않음 | `{ status: { $ne: 'deleted' } }` |
| `$gt` | 초과 | `{ age: { $gt: 18 } }` |
| `$gte` | 이상 | `{ age: { $gte: 18 } }` |
| `$lt` | 미만 | `{ price: { $lt: 100 } }` |
| `$lte` | 이하 | `{ price: { $lte: 100 } }` |
| `$in` | 배열에 포함됨 | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | 배열에 포함되지 않음 | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | SQL LIKE 패턴 | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | 대소문자 구분 없는 LIKE(모든 방언 지원) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | 부분 문자열 포함 | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | 지정한 문자열로 시작 | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | 지정한 문자열로 끝남 | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | 지정한 범위 사이 | `{ price: { $between: [10, 100] } }` |
| `$isNull` | NULL 여부 | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | NOT NULL 여부 | `{ email: { $isNotNull: true } }` |
| `$or` | 논리 OR | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | 논리 AND | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="MongoDB NULL 시맨틱"}
`$ne`와 `$nin`은 MongoDB 시맨틱을 따르므로 컬럼이 `NULL`인 행도
**일치**하는 것으로 처리됩니다. Kysera는 이를 `(col <> ? OR col IS NULL)`과
`(col NOT IN (...) OR col IS NULL)`로 컴파일합니다. 일반 SQL의 `<>` / `NOT IN`은
NULL 행을 조용히 제외하기 때문입니다. NULL도 함께 제외하려면 목록에 `null`을 추가하거나
(`$nin: [x, null]`) `$isNotNull: true`와 조합하세요. 대칭적으로,
`$in: [x, null]`은 NULL 행과 일치하며 `$ne: null`은 `IS NOT NULL`로 컴파일됩니다.
:::

**예제:**

```typescript
// Simple equality (backwards compatible)
const activeUsers = await userRepo.find({ where: { status: 'active' } })

// With comparison operators
const adults = await userRepo.find({
  where: {
    age: { $gte: 18, $lte: 65 },
    status: { $in: ['active', 'verified'] }
  }
})

// With string operators
const exampleEmails = await userRepo.find({
  where: {
    email: { $like: '%@example.com' }
  }
})

// With logical operators
const relevantUsers = await userRepo.find({
  where: {
    $or: [
      { role: 'admin' },
      { role: 'moderator' },
      { $and: [{ role: 'user' }, { verified: true }] }
    ]
  }
})

// With sorting
const recentUsers = await userRepo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10
})

// With multiple sort columns
const sortedUsers = await userRepo.find({
  sort: [
    { column: 'lastName', direction: 'asc' },
    { column: 'firstName', direction: 'asc' }
  ]
})

// With column selection
const userEmails = await userRepo.find({
  where: { status: 'active' },
  select: ['id', 'email', 'name']
})
// Returns Pick<User, 'id' | 'email' | 'name'>[]

// findAndCount for pagination UI
const { items, total } = await userRepo.findAndCount({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10,
  offset: 0
})
console.log(`Showing ${items.length} of ${total} results`)
```

**Null 처리:**

```typescript
// Find users with no deleted_at (not soft-deleted)
const activeUsers = await userRepo.find({
  where: { deletedAt: { $isNull: true } }
})

// Find users with verified email
const verifiedUsers = await userRepo.find({
  where: { emailVerifiedAt: { $isNotNull: true } }
})

// Direct null comparison
const nullNameUsers = await userRepo.find({
  where: { middleName: null }  // Uses IS NULL
})
```

**연산자 조합:**

```typescript
// Multiple operators on same field
const priceRange = await productRepo.find({
  where: {
    price: { $gte: 10, $lte: 100 },
    category: { $in: ['electronics', 'books'] },
    description: { $contains: 'sale' }
  }
})

// Nested logical conditions
const complexQuery = await userRepo.find({
  where: {
    status: 'active',
    $or: [
      { role: 'admin' },
      {
        $and: [
          { role: 'user' },
          { createdAt: { $gte: oneMonthAgo } }
        ]
      }
    ]
  }
})
```

### 페이지네이션 {#pagination}

<!-- doc-snippet: skip -->
```typescript
// Offset pagination
async paginate(options: {
  limit: number
  offset?: number
  orderBy?: string
  orderDirection?: 'asc' | 'desc'
}): Promise<{
  items: Entity[]
  total: number
  limit: number
  offset: number
}>

// Cursor pagination
async paginateCursor<K extends keyof Entity>(options: {
  limit: number
  cursor?: { value: Entity[K]; id: PK } | null
  orderBy?: K
  orderDirection?: 'asc' | 'desc'
}): Promise<{
  items: Entity[]
  nextCursor: { value: Entity[K]; id: PK } | null
  hasMore: boolean
}>
```

### 트랜잭션 지원 {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

트랜잭션 지원을 위해 여러 리포지토리를 한 번에 생성합니다. 이 헬퍼는 공유 실행기(executor)로 여러 리포지토리를 관리하는 깔끔한 패턴을 제공합니다.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### 예제 {#example}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.posts.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Alice', email: 'alice@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

## createORM {#createorm}

플러그인을 지원하는 플러그인 컨테이너(리포지토리 관리자)를 생성합니다. 이름과 달리 `createORM`은 전통적인 ORM이 아니며, 리포지토리를 관리하고 `@kysera/executor`를 통해 통합된 플러그인 실행을 제공하는 경량 플러그인 컨테이너입니다.

<!-- doc-snippet: skip -->
```typescript
async function createORM<DB>(
  db: Kysely<DB>, // a KyseraExecutor is accepted too — it is a Kysely subtype
  plugins?: Plugin[]
): Promise<PluginOrm<DB>>

interface PluginOrm<DB> {
  /** Plugin-aware executor from @kysera/executor (declared as Kysely<DB>) */
  executor: Kysely<DB>
  /** Create a repository with plugin support */
  createRepository: <T extends object>(
    factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T
  ) => T
  /** Apply plugin interceptors to query builders */
  applyPlugins: ApplyPluginsFunction
  /** Registered plugins in resolved order */
  plugins: readonly Plugin[]
  /** Create a DAL context with plugins */
  createContext(): DbContext<DB>
  /** Execute a transaction with both Repository and DAL patterns */
  transaction<T>(fn: (ctx: DbContext<DB>) => Promise<T>): Promise<T>
}

type ApplyPluginsFunction = <QB extends AnyQueryBuilder>(
  qb: QB,
  operation: string,
  table: string,
  metadata?: Record<string, unknown>
) => QB
```

:::note{title="선언 타입 vs 런타임 타입"}
`PluginOrm.executor`(및 리포지토리 팩토리에 전달되는 실행기)는 기존 Kysely 타입 코드가
타입 캐스팅 없이 받아들일 수 있도록 일반 `Kysely<DB>`로 선언되어 있습니다.
런타임에는 `createExecutor()`로 생성된 플러그인 인식 실행기이므로, 이를 검사하려면
`@kysera/executor`의 `isKyseraExecutor()` / `getPlugins()`를 사용하세요.
:::

**매개변수:**

- `db` - Kysely 데이터베이스 인스턴스 또는 KyseraExecutor(실행기를 전달하면 해당 실행기의 플러그인이 사용됨)
- `plugins` - 적용할 선택적 플러그인 배열(실행기를 전달한 경우 실행기의 플러그인과 병합됨)

**반환값:** `Promise<PluginOrm<DB>>` - 실행기와 리포지토리 팩토리를 포함하는 플러그인 컨테이너

**createORM이란?**

`createORM`은 전통적인 ORM이 아니라 **플러그인 컨테이너**이자 **리포지토리 관리자**입니다. 다음 기능을 제공합니다:

- 플러그인 초기화 및 수명 주기 관리
- 리포지토리 전반에 걸친 통합 쿼리 인터셉션
- 플러그인 확장을 갖춘 리포지토리 팩토리
- Repository 및 DAL 패턴 모두에 대한 트랜잭션 지원

**동작 방식:**

1. `@kysera/executor`의 `createExecutor(db, plugins)`를 사용하여 플러그인 인식 실행기를 생성합니다.
2. 플러그인을 검증하고 의존성을 해결한 뒤 초기화합니다.
3. 쿼리 인터셉터(`interceptQuery`)는 `applyPlugins` 함수를 통해 자동으로 적용됩니다.
4. 리포지토리 확장(`extendRepository`)은 `createRepository` 실행 시 커스텀 메서드를 추가합니다.
5. DAL 통합을 위한 `createContext()`와 CQRS-lite 패턴을 위한 `transaction()`을 제공합니다.

### 기본 예제 {#basic-example}

```typescript standalone
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const orm = await createORM<Database>(db, [rlsPlugin({ schema }), softDeletePlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      const active = await users.findAll()
      await users.softDelete(targetId)
      await users.restore(targetId)
      return active
    })
}
```

### CQRS-lite 패턴: Repository + DAL {#cqrs-lite-pattern-repository--dal}

동일한 트랜잭션 내에서 Repository(검증을 동반한 쓰기용)와 DAL(복잡한 읽기용)을 함께 사용합니다:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  user_stats: { user_id: number; visit_count: number }
  aggregates: { user_id: number; total: number }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats')
    .innerJoin('aggregates', 'aggregates.user_id', 'user_stats.user_id')
    .select(['user_stats.visit_count', 'aggregates.total'])
    .where('user_stats.user_id', '=', id)
    .executeTakeFirst()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

### 고급: 공유 실행기 패턴 {#advanced-shared-executor-pattern}

최대한의 제어와 재사용성을 위해 먼저 실행기를 생성하고 Repository와 DAL 패턴 전반에서 공유할 수 있습니다:

```typescript standalone
import { createContext, createQuery, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}



async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const dal = createContext<Database>(executor)
  const getUsers = createQuery((ctx: DbContext<Database>) =>
    ctx.db.selectFrom('users').selectAll().execute()
  )
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await getUsers(dal)
    }))
}
```

**공유 실행기의 장점:**

- 플러그인 설정의 단일 진실 공급원(Single Source of Truth)
- 쿼리 인터셉터가 Repository와 DAL 모두에서 일관되게 동작
- 더 나은 성능(플러그인을 한 번만 초기화)
- 더 쉬운 테스트(실행기를 한 번만 모킹)

## 검증 어댑터 {#validation-adapters}

Kysera Repository는 어댑터를 통해 여러 검증 라이브러리를 지원합니다. 이를 통해 특정 라이브러리에 종속되지 않고 선호하는 검증 라이브러리를 자유롭게 선택할 수 있습니다.

### ValidationSchema 인터페이스 {#validationschema-interface}

모든 어댑터는 다음과 같은 통합 인터페이스를 구현합니다:

```typescript
interface ValidationSchema<T = unknown> {
  parse(data: unknown): T // Parse and validate (throws on error)
  safeParse(data: unknown): ValidationResult<T> // Safe parse (returns result)
  partial?(): ValidationSchema<Partial<T>> // Make all fields optional (for update)
}

type ValidationResult<T> = { success: true; data: T } | { success: false; error: ValidationError }
```

### zodAdapter {#zodadapter}

```typescript standalone
import { z } from 'zod'
import { zodAdapter } from '@kysera/repository'

const UserSchema = z.object({
  name: z.string(),
  email: z.string().email(),
  age: z.number().min(18)
})

const schemas = {
  create: zodAdapter(UserSchema),
  update: zodAdapter(UserSchema.partial())
}
```

### valibotAdapter {#valibotadapter}

<!-- doc-snippet: skip -->
```typescript
import * as v from 'valibot'
import { valibotAdapter } from '@kysera/repository'

const UserSchema = v.object({
  name: v.string(),
  email: v.string([v.email()]),
  age: v.number([v.minValue(18)])
})

const validator = valibotAdapter(UserSchema, v)

schemas: {
  create: valibotAdapter(UserSchema, v),
}
```

### typeboxAdapter {#typeboxadapter}

<!-- doc-snippet: skip -->
```typescript
import { Type } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
import { typeboxAdapter } from '@kysera/repository'

const UserSchema = Type.Object({
  name: Type.String(),
  email: Type.String({ format: 'email' }),
  age: Type.Number({ minimum: 18 })
})

const validator = typeboxAdapter(UserSchema, Value)

schemas: {
  create: typeboxAdapter(UserSchema, Value),
}
```

### nativeAdapter {#nativeadapter}

런타임 검증 없이 타입 캐스팅만 수행합니다. 데이터 소스를 신뢰할 수 있는 경우에 사용하세요.

```typescript standalone
import { nativeAdapter } from '@kysera/repository'

interface CreateUserInput {
  name: string
  email: string
  age: number
}

const schemas = {
  create: nativeAdapter<CreateUserInput>(),
  update: nativeAdapter<Partial<CreateUserInput>>(),
}
```

### customAdapter {#customadapter}

간단한 검증 함수로부터 직접 커스텀 검증 어댑터를 생성할 수 있습니다:

```typescript standalone
import { customAdapter } from '@kysera/repository'

interface CreateUserInput { email: string }

const schemas = {
  create: customAdapter<CreateUserInput>(data => {
    if (typeof data !== 'object' || !data || !('email' in data) ||
        typeof data.email !== 'string' || !data.email.includes('@')) {
      throw new Error('Invalid email')
    }
    return { email: data.email }
  })
}
```

## withPlugins {#withplugins}

플러그인이 적용된 단일 리포지토리를 생성하기 위한 간소화된 헬퍼 함수입니다. `createORM`을 감싼 편의 래퍼입니다.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### 기본 예제 {#basic-example-1}

```typescript standalone
import { withPlugins } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

const createUsers = (db: Kysely<Database>) =>
  createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => ({ id: row.id, email: row.email, name: row.name }),
    schemas: { create: zodAdapter(CreateUserSchema) }
  })

async function createUserTools(db: Kysely<Database>) {
  const users = await withPlugins(createUsers, db, [softDeletePlugin()])
  type User = Pick<Database['users'], 'id' | 'name' | 'email'>
  const extended = users as typeof users & SoftDeleteMethods<User>
  return {
    archive: (id: number) => extended.softDelete(id),
    restore: (id: number) => extended.restore(id)
  }
}
```

**사용 시기:**

- 플러그인을 사용하는 간단한 단일 리포지토리 구성
- DAL 통합이 필요하지 않은 경우
- 최소한의 보일러플레이트를 원하는 경우

**대신 `createORM()`을 사용해야 하는 경우:**

- 공유 플러그인을 사용하는 여러 리포지토리를 생성하는 경우
- DAL 통합(`createContext`, `transaction`)이 필요한 경우
- CQRS-lite 패턴 지원이 필요한 경우
## ContextAwareRepository {#contextawarerepository}

executor 전환을 통해 깔끔한 트랜잭션 처리를 제공해야 하는 리포지토리용 추상 기본 클래스입니다.

<!-- doc-snippet: skip -->
```typescript
abstract class ContextAwareRepository<DB, Table extends string> {
  constructor(executor: Executor<DB>, tableName: Table)

  /** Create a new repository instance with a different executor (e.g., transaction) */
  withExecutor(executor: Executor<DB>): this

  /** Protected accessor for the current executor */
  protected get db(): Executor<DB>

  /** The table name this repository operates on */
  readonly tableName: Table
}
```

### 사용 예제 {#example-usage}

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await trx.insertInto('posts').values({ title: 'First post', user_id: author.id }).returningAll().executeTakeFirstOrThrow()
    return { author, post }
  })
}
```

**장점:**

- 깔끔한 API: 모든 메서드에 `executor` 매개변수를 넘길 필요가 없습니다
- 타입 안전성: `withExecutor()`는 모든 메서드를 포함한 동일한 리포지토리 타입을 반환합니다
- 인스턴스 유지: 커스텀 프로퍼티와 메서드가 그대로 보존됩니다

## Upsert 헬퍼 {#upsert-helpers}

`upsert`와 `upsertMany`는 PostgreSQL 및 SQLite에서 `INSERT ... ON CONFLICT (...) DO UPDATE`를 실행합니다. 충돌 대상(conflict target)으로는 기본 키(primary key) 또는 고유 제약 조건(unique constraint)을 사용하세요. 선택 사항인 `returning: true`를 사용하려면 `RETURNING`을 지원하는 데이터베이스 버전이 필요합니다.

MySQL의 `ON DUPLICATE KEY UPDATE`는 어떤 고유 인덱스와도 일치할 수 있어, 이 헬퍼들이 요구하는 명시적 충돌 대상을 표현할 수 없습니다. 따라서 MySQL이나 SQL Server에서는 두 헬퍼를 사용하지 마세요. MySQL 애플리케이션에서 일치하는 고유 키를 의도적으로 모두 허용해야 한다면 Kysely의 `onDuplicateKeyUpdate()`를 직접 사용하세요.

### upsert {#upsert}

Kysely 인스턴스 또는 트랜잭션, 테이블 이름, 행(row), 그리고 옵션 객체를 전달합니다. 입력 컬럼은 Kysely의 `Insertable` 타입을 사용하며, 결과는 `Selectable` 타입을 사용하므로 생성된 컬럼도 데이터베이스 읽기 타입으로 반환됩니다.

```typescript
import type { Insertable, Selectable } from 'kysely'
import type { Executor, UpsertOptions } from '@kysera/repository'

declare function upsert<DB, Table extends keyof DB & string>(
  db: Executor<DB>,
  table: Table,
  data: Insertable<DB[Table]>,
  options: UpsertOptions<Insertable<DB[Table]>>
): Promise<Selectable<DB[Table]> | undefined>
```

| 옵션 | 동작 |
| --- | --- |
| `conflictColumns` | 필수 컬럼 이름 배열입니다. 필요한 경우 복합 키 컬럼들을 지정합니다. |
| `updateColumns` | 업데이트할 컬럼을 제한하려면 비어 있지 않은 목록을 전달합니다. 기본값으로 충돌 컬럼을 제외한 전달된 모든 컬럼이 업데이트됩니다. |
| `returning` | 기본값은 `false`이며 `undefined`로 평가됩니다. 삽입되거나 업데이트된 행을 반환받으려면 `true`를 전달하세요. |

### upsertMany {#upsertmany}

동일한 형태를 가진 행 배열을 전달합니다. 기본값으로 첫 번째 행의 컬럼에서 충돌 대상을 제외한 나머지 컬럼이 업데이트 대상으로 결정됩니다. 각 업데이트는 해당하는 `excluded` 행에서 값을 읽어옵니다. 공통 업데이트 컬럼 목록을 명시적으로 지정하려면 `updateColumns`를 사용하세요.

| 옵션 | 반환 타입 | 빈 입력 시 결과 |
| --- | --- | --- |
| `returning` 생략 또는 `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Upsert 예제 {#upsert-examples}

이 예제는 `users.email`에 고유 제약 조건이 있다고 가정합니다.

```typescript
import { upsert, upsertMany } from '@kysera/repository'

const alice = await upsert(
  db,
  'users',
  { email: 'alice@example.com', name: 'Alice' },
  { conflictColumns: ['email'], updateColumns: ['name'], returning: true }
)
console.log(alice?.id)

const rows = await db.transaction().execute(trx =>
  upsertMany(
    trx,
    'users',
    [
      { email: 'alice@example.com', name: 'Alice Smith' },
      { email: 'bob@example.com', name: 'Bob Jones' }
    ],
    { conflictColumns: ['email'], updateColumns: ['name'], returning: true }
  )
)
console.log(rows.map(row => row.id))
```

### atomicStatusTransition {#atomicstatustransition}

`where`에 고유 키를 지정하고 필요한 현재 상태와 목표 상태를 전달합니다. 조건부 `UPDATE`는 예상된 상태에 있는 행에만 적용됩니다. 헬퍼가 하나의 행만 반환하더라도 `where` 조건이 넓으면 여러 행이 변경될 수 있습니다.

기본적으로 이 헬퍼는 `UPDATE ... RETURNING`을 사용합니다. 결과가 `null`이면 반환된 행이 없음을 의미하며, 키가 존재하지 않거나 상태가 이미 변경되었을 수 있습니다. Kysera 0.10.7에서는 `returning: false`인 경우 먼저 영향받은 행 수를 확인합니다. 업데이트로 변경된 행이 없으면 읽기 쿼리 없이 `null`을 반환합니다. 그렇지 않으면 동일한 키와 목표 상태로 행을 조회합니다. 충돌하는 `additionalUpdates` 필드가 있더라도 목표 상태가 우선합니다. 이 두 문장 사이에 다른 변경이 발생할 수 있으므로, 반환된 상태와 후속 작업 간의 일관성이 보장되어야 할 때는 트랜잭션을 사용하세요.

```typescript
import type { Selectable } from 'kysely'
import type { Executor } from '@kysera/repository'

declare function atomicStatusTransition<DB, Table extends keyof DB & string, S>(
  db: Executor<DB>,
  table: Table,
  where: Partial<Selectable<DB[Table]>>,
  options: StatusTransitionOptions<Selectable<DB[Table]>, S>
): Promise<Selectable<DB[Table]> | null>

interface StatusTransitionOptions<T, S> {
  /** Column name containing the status (default: 'status') */
  statusColumn?: string
  /** Current status that must match for the transition to occur */
  fromStatus: S
  /** New status to set */
  toStatus: S
  /** Additional data to update along with the status */
  additionalUpdates?: Partial<T>
  /** Use UPDATE RETURNING. Set false for a separate read after a successful write. */
  returning?: boolean
}
```

아래 예제의 테이블은 `id`를 기본 키로 사용합니다. 이미 `processing` 상태인 행에 대해 동일한 선점(claim) 요청을 재시도하더라도 조건부 업데이트를 통과할 수 없습니다.

```typescript standalone
import type { Kysely } from 'kysely'
import { atomicStatusTransition } from '@kysera/repository'

interface PaymentDatabase {
  payments: {
    id: number
    status: 'pending' | 'processing' | 'completed'
    started_at: Date | null
  }
}

async function claimPayment(db: Kysely<PaymentDatabase>, paymentId: number) {
  return atomicStatusTransition(db, 'payments', { id: paymentId }, {
    fromStatus: 'pending',
    toStatus: 'processing',
    additionalUpdates: { started_at: new Date() }
  })
}
```

이는 데이터베이스 상태 전이를 보호합니다. 결제 전송과 같은 외부 작업의 경우에는 멱등성 키(idempotency key)나 트랜잭션 아웃박스(transactional outbox) 패턴도 함께 사용하세요.

## TableOperations {#tableoperations}

데이터베이스 작업을 위한 저수준 인터페이스입니다. 내부적으로 `createBaseRepository`에서 사용되지만 커스텀 리포지토리 구현에도 직접 사용할 수 있습니다.

<!-- doc-snippet: skip -->
```typescript
function createTableOperations<DB, TableName extends keyof DB & string>(
  db: Executor<DB>,
  tableName: TableName,
  pkConfig?: PrimaryKeyConfig,
  options?: TableOperationsOptions | DialectConfig
): TableOperations<DB[TableName]>

interface TableOperationsOptions {
  /** Database dialect type (optional, defaults to auto-detection) */
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql'
  /** PostgreSQL schema for queries. When set, all queries are scoped to this schema. */
  schema?: string
}

interface TableOperations<Table> {
  selectAll(): Promise<Selectable<Table>[]>
  selectById(id: PrimaryKeyInput): Promise<Selectable<Table> | undefined>
  selectByIds(ids: PrimaryKeyInput[]): Promise<Selectable<Table>[]>
  selectWhere(conditions: Record<string, unknown>): Promise<Selectable<Table>[]>
  selectOneWhere(conditions: Record<string, unknown>): Promise<Selectable<Table> | undefined>
  insert(data: unknown): Promise<Selectable<Table>>
  insertMany(data: unknown[]): Promise<Selectable<Table>[]>
  updateById(id: PrimaryKeyInput, data: unknown): Promise<Selectable<Table> | undefined>
  deleteById(id: PrimaryKeyInput): Promise<boolean>
  deleteByIds(ids: PrimaryKeyInput[]): Promise<number>
  count(conditions?: Record<string, unknown>): Promise<number>
  paginate(options: {
    limit: number
    offset: number
    orderBy: string
    orderDirection: 'asc' | 'desc'
  }): Promise<Selectable<Table>[]>
  paginateCursor(options: {
    limit: number
    cursor?: { value: unknown; id: PrimaryKeyInput } | null
    orderBy: string
    orderDirection: 'asc' | 'desc'
  }): Promise<Selectable<Table>[]>
}
```

**스키마 지원:**

`options.schema`가 제공되면 모든 쿼리가 Kysely의 `.withSchema()`를 사용하여 해당 PostgreSQL 스키마로 자동 범위 지정됩니다:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### 예제: 커스텀 리포지토리 {#example-custom-repository}

```typescript
import { createTableOperations } from '@kysera/repository'

const operations = createTableOperations(db, 'users', {
  columns: 'id',
  type: 'number'
})

// Use operations directly
const users = await operations.selectAll()
const user = await operations.selectById(1)
await operations.insert({ name: 'Alice', email: 'alice@example.com' })
```

### 예제: 스키마 기반 멀티 테넌트 {#example-multi-tenant-with-schema}

```typescript
import { createTableOperations } from '@kysera/repository'

function createTenantOperations(tenantId: string) {
  return createTableOperations(db, 'users', { columns: 'id', type: 'number' }, {
    schema: `tenant_${tenantId}`,
    dialect: 'postgres'
  })
}

// Each tenant's operations are scoped to their schema
const tenant1Ops = createTenantOperations('acme')
const tenant2Ops = createTenantOperations('globex')

const acmeUsers = await tenant1Ops.selectAll() // FROM "tenant_acme"."users"
const globexUsers = await tenant2Ops.selectAll() // FROM "tenant_globex"."users"
```

## BaseRepository 인터페이스 {#baserepository-interface}

모든 리포지토리가 구현하는 핵심 리포지토리 인터페이스입니다:

```typescript
interface BaseRepository<DB, Entity, PK = number> {
  // Single operations
  findById(id: PK): Promise<Entity | null>
  findAll(): Promise<Entity[]>
  create(input: unknown): Promise<Entity>
  update(id: PK, input: unknown): Promise<Entity>
  delete(id: PK): Promise<boolean>

  // Batch operations
  findByIds(ids: PK[]): Promise<Entity[]>
  bulkCreate(inputs: unknown[]): Promise<Entity[]>
  bulkUpdate(updates: { id: PK; data: unknown }[]): Promise<Entity[]>
  bulkDelete(ids: PK[]): Promise<number>

  // Query operations with operator support
  find<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<Cols extends keyof Entity ? Pick<Entity, Cols>[] : Entity[]>

  findOne<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<(Cols extends keyof Entity ? Pick<Entity, Cols> : Entity) | null>

  count(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<number>

  exists(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<boolean>

  findAndCount<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<{
    items: Cols extends keyof Entity ? Pick<Entity, Cols>[] : Entity[]
    total: number
  }>

  // Pagination (option/result shapes are inline — see the Pagination section)
  paginate(options: {
    limit: number
    offset?: number
    orderBy?: string
    orderDirection?: 'asc' | 'desc'
  }): Promise<{ items: Entity[]; total: number; limit: number; offset: number }>
  paginateCursor<K extends keyof Entity>(options: {
    limit: number
    cursor?: { value: Entity[K]; id: PK } | null
    orderBy?: K
    orderDirection?: 'asc' | 'desc'
  }): Promise<{
    items: Entity[]
    nextCursor: { value: Entity[K]; id: PK } | null
    hasMore: boolean
  }>

  // Transaction
  transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>
}
```

## 플러그인 통합 {#plugin-integration}

### 플러그인 유형 {#plugin-types}

플러그인은 두 가지 유형의 기능을 제공할 수 있습니다:

1. **쿼리 인터셉터** (`interceptQuery`) - 실행 전에 쿼리를 수정
   - 예: 소프트 삭제(soft-delete) 필터링, RLS 정책
   - Repository 패턴과 DAL 패턴 모두에서 동작
   - 플러그인 인식 executor에 의해 자동 적용

2. **리포지토리 확장** (`extendRepository`) - 리포지토리에 메서드 추가
   - 예: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Repository 패턴에서만 동작
   - 리포지토리 생성 시 `createORM`에 의해 적용

### 플러그인 실행 흐름 {#plugin-execution-flow}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  // The plugin adds a method and filters ordinary queries.
  await users.softDelete(userId)
  return users.findAll() // SELECT ... FROM users WHERE deleted_at IS NULL
}
```

### Executor 사용하기 {#working-with-executor}

리포지토리 매니저에서 기본 executor에 접근할 수 있습니다:

```typescript standalone
import { createORM } from '@kysera/repository'
import { isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function inspectExecutor(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const executor = orm.executor
  if (!isKyseraExecutor<Database>(executor)) throw new Error('Expected a Kysera executor')
  return {
    plugins: getPlugins<Database>(executor).map(p => p.name),
    wrapsOriginal: getRawDb<Database>(executor) === db
  }
}
```

### 트랜잭션 플러그인 전파 {#transaction-plugin-propagation}

플러그인은 트랜잭션 전반에 걸쳐 자동으로 전파됩니다:

```typescript
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema }),
  softDeletePlugin()
])

await orm.transaction(async (ctx) => {
  // Keep the transaction and its active interceptors.
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)

  // All queries inherit plugins from executor
  const users = await userRepo.findAll()  // RLS + soft-delete applied
  await userRepo.create({ email: 'new@example.com', name: 'New User' })
})
```

## 기본 키 타입 {#primary-key-types}

Kysera Repository는 다양한 기본 키 구성을 지원합니다:

<!-- doc-snippet: skip -->
```typescript
// Single column with auto-increment (default)
{
  primaryKey: 'id',
  primaryKeyType: 'number'
}

// UUID primary key
{
  primaryKey: 'uuid',
  primaryKeyType: 'uuid'
}

// Custom column name
{
  primaryKey: 'user_id',
  primaryKeyType: 'number'
}

// String-based ID
{
  primaryKey: 'slug',
  primaryKeyType: 'string'
}

// Composite primary key
{
  primaryKey: ['tenant_id', 'user_id'],
  primaryKeyType: 'number'
}
```

### 복합 키 사용하기 {#working-with-composite-keys}

```typescript standalone
import type { Kysely } from 'kysely'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'

const keySchema = z.object({ tenant_id: z.number().int(), user_id: z.number().int() })
type Key = z.infer<typeof keySchema>
interface Database { tenant_users: Key }

async function removeMember(db: Kysely<Database>, key: Key, peers: Key[]) {
  const members = createRepositoryFactory(db).create<'tenant_users', Key, Key>({
    tableName: 'tenant_users',
    primaryKey: ['tenant_id', 'user_id'],
    mapRow: row => row,
    schemas: { create: zodAdapter(keySchema) }
  })
  const previous = await members.findById(key)
  if (previous) await members.delete(key)
  return members.findByIds(peers)
}
```

### extractPrimaryKey {#extractprimarykey}

행 또는 엔티티에서 기본 키 값을 추출합니다 — 단일 컬럼 키인 경우 스칼라 값을, 복합 키인 경우 객체를 반환합니다:

```typescript
import { extractPrimaryKey } from '@kysera/repository'

extractPrimaryKey({ id: 1, name: 'Alice' }, { columns: 'id', type: 'number' })
// 1

extractPrimaryKey(
  { tenant_id: 1, user_id: 42, role: 'admin' },
  { columns: ['tenant_id', 'user_id'], type: 'number' }
)
// { tenant_id: 1, user_id: 42 }
```

## 동적 컬럼 안전성 {#dynamic-column-safety}

동적 컬럼 이름(`find` 조건, `orderBy` 문자열, `selectWhere` 등)을 받는 리포지토리 메서드는 SQL에 전달되기 전에 해당 컬럼 이름을 검증합니다. 커스텀 쿼리 코드에서도 사용할 수 있도록 가드 API가 내보내집니다:

```typescript
import {
  assertValidIdentifier,
  validateColumnNames,
  validateConditions,
  getAllowedColumnsFromPkConfig
} from '@kysera/repository'
import type { ColumnValidationOptions } from '@kysera/repository'

// Reject anything that is not a plain SQL identifier
assertValidIdentifier('created_at', 'orderBy column') // OK
assertValidIdentifier('name desc', 'orderBy column') // throws

// Strict whitelist check for condition keys
validateColumnNames({ name: 'Alice' }, new Set(['id', 'name', 'email'])) // OK
validateColumnNames({ evil: '1' }, new Set(['id', 'name'])) // throws

// Combined helper used by table operations:
// - with options.allowedColumns: strict whitelist membership
// - without: identifier-shape check on every key
validateConditions(conditions, pkConfig, {
  allowedColumns: new Set(['id', 'name', 'email'])
})

// Derive a minimal whitelist from a PrimaryKeyConfig
const allowed = getAllowedColumnsFromPkConfig({
  columns: ['tenant_id', 'user_id'],
  type: 'number'
})
// Set { 'tenant_id', 'user_id' }
```

`ColumnValidationOptions`는 `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }` 형태입니다. 검증은 기본적으로 활성화되어 있으며 프로덕션 환경에서도 켜 둘 수 있을 만큼 오버헤드가 작습니다. 일반 식별자가 아닌 동적 `orderBy` 값(예: `'name desc'`)은 데이터베이스로 전송되는 대신 예외를 발생시키며, 이를 통해 SQLite에서 해당 값이 문자열 리터럴로 처리되는 장애 모드도 방지합니다.

## CQRS-lite 패턴 {#cqrs-lite-pattern}

`orm.createContext()`와 `orm.transaction()`을 사용하여 Repository(검증이 포함된 쓰기) 패턴과 DAL(복잡한 읽기) 패턴을 함께 사용할 수 있습니다:

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries for complex reads
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .innerJoin('posts', 'posts.user_id', 'users.id')
    .innerJoin('comments', 'comments.post_id', 'posts.id')
    .select([
      'users.id',
      'users.name',
      eb => eb.fn.count('posts.id').as('post_count'),
      eb => eb.fn.count('comments.id').as('comment_count')
    ])
    .where('users.id', '=', userId)
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirst()
)

// Mix patterns in transaction
const result = await orm.transaction(async ctx => {
  // Bind the write to the same transaction as the DAL read.
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({
    email: 'test@example.com',
    name: 'Test User'
  })

  // DAL for complex reads (same transaction, same plugins)
  const stats = await getDashboardStats(ctx, user.id)

  return { user, stats }
})
```

**장점:**

- 검증과 타입 안전성을 갖춘 CRUD를 위한 Repository
- Kysely의 유연성을 온전히 활용하는 복잡한 쿼리를 위한 DAL
- 두 패턴 전반에 걸친 플러그인 공유(소프트 삭제, RLS 등)
- 데이터 일관성을 위한 단일 트랜잭션

## 검증 제어 {#validation-control}

리포지토리 검증은 설정 옵션을 통해 **리포지토리별로** 제어되며, 환경 변수는 팩토리로 생성된 리포지토리의 동작을 변경하지 않습니다:

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  const factory = createRepositoryFactory(db)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      entity: zodAdapter(UserSchema),
      create: zodAdapter(CreateUserSchema)
    },
    validationStrategy: 'strict',
    validateDbResults: true
  })
}
```

- **입력 검증**(`create`, `update` 및 일괄 처리 메서드)은 `validationStrategy: 'none'`이 설정되지 않는 한 `schemas.create` / `schemas.update`를 통해 실행됩니다.
- **출력 검증**은 `validateDbResults`가 `true`일 때만 매핑된 행을 `schemas.entity`로 다시 파싱합니다. 기본값은 리포지토리 생성 시점의 `NODE_ENV`에 따라 결정됩니다(`'development'` → 활성화, 그 외 → 비활성화).

`KYSERA_VALIDATION_MODE` 환경 변수는 독립 실행형 헬퍼인 `shouldValidate()`와 `createValidator().validateConditional()`에만 영향을 미치며, 팩토리로 생성된 리포지토리는 이를 참조하지 않습니다:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## 데이터베이스 지원 {#database-support}

| 기능 | PostgreSQL | MySQL | SQLite |
| --- | --- | --- | --- |
| RETURNING | 네이티브 지원 | 에뮬레이션 (insert 후 재조회) | 네이티브 지원 |
| 대량 삽입 (Bulk Insert) | 단일 쿼리 | 트랜잭션 내 행별 순차 처리 | 단일 쿼리 |
| 복합 키 | ✓ | ✓ | ✓ |
| UUID | ✓ | ✓ | ✓ |
| 페이지네이션 | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET |

**참고:**

- 일반적인 MySQL 리포지토리 삽입 및 업데이트의 경우, Kysera는 기본 키를 사용하여 레코드를 다시 조회합니다(자동 증가 키의 경우 `insertId` 사용). 이 동작은 [Upsert 헬퍼](#upsert-helpers)나 `atomicStatusTransition`에는 적용되지 않습니다.
- MySQL 대량 삽입은 자동 트랜잭션 내에서 행별로 실행되며, 실패 시 전체가 롤백됩니다 — [`bulkCreate` 동작](#batch-operations)을 참고하세요.
- `'mssql'`은 `DialectConfig` 값으로 허용되지만, 리포지토리 작업에는 MSSQL 전용 코드 경로가 포함되어 있지 않습니다(특히 OUTPUT 절 처리 없음).
- `paginate()`와 `paginateCursor()`는 항상 `ORDER BY`를 생성하며, `orderBy`가 지정되지 않은 경우 기본 키의 첫 번째 컬럼을 기본값으로 사용합니다. `find({ limit, offset })`는 기본 정렬을 추가하지 않으므로, 일관된 페이지 결과를 얻으려면 `orderBy`나 `sort`를 전달하세요.
- 불리언(Boolean) 값은 드라이버가 제공하는 형태 그대로 반환되며(예: MySQL 및 SQLite에서는 `1`/`0`), Kysera는 별도의 정규화를 수행하지 않습니다. 엔티티에서 `boolean`을 사용하는 경우 `mapRow`에서 변환하세요.
- 모든 데이터베이스가 복합 기본 키를 지원합니다.

자세한 내용은 [Factory](/ko/docs/api/repository/factory), [Validation](/ko/docs/api/repository/validation), [Types](/ko/docs/api/repository/types)를 참고하세요.
