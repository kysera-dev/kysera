---
title: "타입"
description: "@kysera/repository의 타입 정의"
slug: "/ko/docs/api/repository/types"
locale: "ko"
canonicalId: "api/repository/types"
canonicalSha256: "0927928b0c250422"
---

# 타입 {#types}

리포지토리 패키지를 위한 타입 정의입니다.

## 핵심 타입 {#core-types}

### Executor {#executor}

`@kysera/core`의 `AnyExecutor` 별칭으로, 원시 Kysely 인스턴스, 트랜잭션, 또는 `@kysera/executor`의 executor 마커를 포함한 플러그인 지원 `KyseraExecutor`(`Kysely` 프록시)를 나타냅니다.

```typescript
type Executor<DB> = AnyExecutor<DB>
// = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

### Repository {#repository}

모든 메서드를 포함하는 전체 리포지토리 인터페이스입니다.

```typescript
interface Repository<Entity, DB, PK = number> extends BaseRepository<DB, Entity, PK> {
  readonly executor: Executor<DB>
  readonly tableName: string
  withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
}

interface BaseRepository<DB, Entity, PK = number> {
  // Single operations
  findById(id: PK): Promise<Entity | null>
  create(input: unknown): Promise<Entity>
  update(id: PK, input: unknown): Promise<Entity>
  delete(id: PK): Promise<boolean>

  // Batch operations
  findByIds(ids: PK[]): Promise<Entity[]>
  bulkCreate(inputs: unknown[]): Promise<Entity[]>
  bulkUpdate(updates: Array<{ id: PK; data: unknown }>): Promise<Entity[]>
  bulkDelete(ids: PK[]): Promise<number>

  // Query operations (with operator support)
  findAll(): Promise<Entity[]>
  find<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<Pick<Entity, Cols>[] | Entity[]>
  findOne<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<Pick<Entity, Cols> | Entity | null>
  count(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<number>
  exists(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<boolean>
  findAndCount<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<{ items: Pick<Entity, Cols>[] | Entity[]; total: number }>

  // Pagination (option/result shapes are inline — they are not exported types)
  paginate(options: {
    limit: number
    offset?: number
    orderBy?: string // Default: first primary-key column
    orderDirection?: 'asc' | 'desc'
  }): Promise<{ items: Entity[]; total: number; limit: number; offset: number }>
  paginateCursor<K extends keyof Entity>(options: {
    limit: number
    cursor?: { value: Entity[K]; id: PK } | null
    orderBy?: K // Default: first primary-key column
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

## 기본 키(Primary Key) 타입 {#primary-key-types}

```typescript
// Single value
type PrimaryKeyValue = string | number

// Column configuration
type PrimaryKeyColumn = string | string[]

// Type hint
type PrimaryKeyTypeHint = 'number' | 'string' | 'uuid'

// Input type
type PrimaryKeyInput = PrimaryKeyValue | CompositeKeyValue

// Composite key
type CompositeKeyValue = Record<string, PrimaryKeyValue>

// Full configuration
interface PrimaryKeyConfig {
  columns: PrimaryKeyColumn
  type: PrimaryKeyTypeHint
}
```

## 쿼리 옵션 {#query-options}

필터링, 정렬 및 컬럼 선택에는 내보내진 `FindOptions` 타입(및 함께 제공되는 `SortSpec`, `WhereClause`, `FindResult`)을 사용합니다. 전체 연산자 레퍼런스는 [쿼리 연산자](/ko/docs/api/repository/operators#findoptions-interface)를 참조하세요:

```typescript
interface FindOptions<Entity, Columns extends keyof Entity = keyof Entity> {
  where?: WhereClause<Entity> | Record<string, unknown>
  orderBy?: keyof Entity | string
  orderDirection?: 'asc' | 'desc'
  sort?: SortSpec<Entity>[]
  select?: Columns[]
  limit?: number
  offset?: number
}

interface SortSpec<Entity> {
  column: keyof Entity
  direction: 'asc' | 'desc'
}

// Result of find(): Pick<Entity, Columns>[] when select is used, Entity[] otherwise
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

:::note{title="페이지네이션 타입은 내보내지지 않습니다"}
`QueryOptions` 타입은 존재하지 않으며, `PaginateOptions`나 `PaginatedItems` 같은 이름도 `@kysera/repository`에서 임포트할 수 없습니다. `paginate()` / `paginateCursor()`의 옵션 및 결과 형태는 위에 표시된 `BaseRepository` 메서드 시그니처에 인라인으로 선언되어 있습니다.
:::

## 타입 유틸리티 {#type-utilities}

### Generated 래퍼 제거 {#unwrap-generated}

타입에서 `Generated<>` 래퍼를 제거합니다.

```typescript
type Unwrap<T> = T extends Generated<infer U> ? U : T
```

### 도메인 타입 {#domain-type}

테이블 타입을 도메인 타입으로 변환합니다.

```typescript
type DomainType<Table> = {
  [K in keyof Table]: Unwrap<Table[K]>
}
```

### 엔티티 타입 {#entity-type}

Kysely의 `Selectable`에 대한 별칭입니다.

```typescript
type EntityType<Table> = Selectable<Table>
```

### 입력 타입 {#input-types}

```typescript
// Create input (omit generated fields)
type CreateInput<Table> = {
  [K in keyof Table as Table[K] extends Generated<unknown> ? never : K]: Table[K]
}

// Update input (partial create)
type UpdateInput<Table> = Partial<CreateInput<Table>>
```

### 테이블 유틸리티 {#table-utilities}

```typescript
// Type-safe table name
type TableName<DB> = keyof DB & string

// Extract table from database
type ExtractTable<DB, TN extends keyof DB> = DB[TN]

// Selectable row type
type SelectableRow<DB, TN extends keyof DB> = Selectable<ExtractTable<DB, TN>>

// Insertable row type
type InsertableRow<DB, TN extends keyof DB> = Insertable<ExtractTable<DB, TN>>

// Updateable row type
type UpdateableRow<DB, TN extends keyof DB> = Updateable<ExtractTable<DB, TN>>

// WHERE conditions
type WhereConditions<DB, TN extends keyof DB> = Partial<SelectableRow<DB, TN>>
```

### 트랜잭션 핸들러 {#transaction-handler}

```typescript
type TransactionHandler<DB, R> = (trx: Transaction<DB>) => Promise<R>
```

### 리포지토리 번들 헬퍼 {#repository-bundle-helper}

`createRepositoriesFactory` 결과에서 리포지토리 번들 타입을 추출합니다:

```typescript
type RepositoriesFromFactory<T extends (...args: never[]) => unknown> = ReturnType<T>

// type Repositories = RepositoriesFromFactory<typeof createRepositories>
```

## 헬퍼 함수 {#helper-functions}

### normalizePrimaryKeyConfig {#normalizeprimarykeyconfig}

<!-- doc-snippet: skip -->
```typescript
function normalizePrimaryKeyConfig(
  primaryKey?: PrimaryKeyColumn,
  primaryKeyType?: PrimaryKeyTypeHint
): PrimaryKeyConfig
```

### isCompositeKey {#iscompositekey}

<!-- doc-snippet: skip -->
```typescript
function isCompositeKey(columns: PrimaryKeyColumn): columns is string[]
```

### getPrimaryKeyColumns {#getprimarykeycolumns}

<!-- doc-snippet: skip -->
```typescript
function getPrimaryKeyColumns(columns: PrimaryKeyColumn): string[]
```

### normalizePrimaryKeyInput {#normalizeprimarykeyinput}

<!-- doc-snippet: skip -->
```typescript
function normalizePrimaryKeyInput(
  columns: PrimaryKeyColumn,
  input: PrimaryKeyInput
): CompositeKeyValue
```

### isValidRow {#isvalidrow}

<!-- doc-snippet: skip -->
```typescript
function isValidRow<T>(value: unknown): value is T
```

## 플러그인 타입 {#plugin-types}

```typescript
interface Plugin {
  readonly name: string
  readonly version: string
  readonly dependencies?: readonly string[]
  readonly priority?: number
  readonly conflictsWith?: readonly string[]

  onInit?<DB>(db: Kysely<DB>): Promise<void> | void
  onDestroy?(): Promise<void> | void
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T extends object>(repo: T): T
}

interface QueryBuilderContext {
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name without schema qualifier or alias ('public.users as u' -> 'users') */
  readonly table: string
  /** Table alias when aliased ('users as u' -> 'u'). Plugins adding column conditions must qualify with alias ?? table */
  readonly alias?: string
  /** Original table expression as passed to the query method (e.g. 'public.users as u'); equals table for plain references */
  readonly tableExpression?: string
  /** Schema from withSchema(...) or an explicit qualifier in the table expression */
  readonly schema?: string
  readonly metadata: Record<string, unknown>
}
```

## 사용 예제 {#usage-examples}

### 타입 안전 리포지토리 {#type-safe-repository}

```typescript standalone
import { z } from 'zod'
import type { Generated, Kysely, Selectable } from 'kysely'
import { createRepositoryFactory, zodAdapter, type Repository, type CreateInput, type UpdateInput } from '@kysera/repository'

interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  created_at: Generated<Date>
}

interface Database {
  users: UsersTable
}

type User = Selectable<UsersTable>
type CreateUser = CreateInput<UsersTable>
type UpdateUser = UpdateInput<UsersTable>

const input = z.object({ email: z.email(), name: z.string() })

function userRepository(db: Kysely<Database>): Repository<User, Database, number> {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter<CreateUser>(input),
      update: zodAdapter<UpdateUser>(input.partial())
    }
  })
}
```
