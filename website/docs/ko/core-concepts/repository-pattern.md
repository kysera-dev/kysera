---
title: "리포지토리 패턴"
description: "Kysera의 리포지토리 패턴 이해하기"
slug: "/ko/docs/core-concepts/repository-pattern"
locale: "ko"
canonicalId: "core-concepts/repository-pattern"
canonicalSha256: "43e0bd80eb874d4f"
---

# 리포지토리 패턴 {#repository-pattern}


Kysera의 리포지토리 패턴은 타입 안전성과 유효성 검사가 내장된 깔끔한 데이터베이스 작업 추상화를 제공합니다. 리포지토리는 **@kysera/executor** 기반 레이어 위에 구축되어 통합된 플러그인 지원을 가능하게 합니다.

## 리포지토리 생성 {#creating-repositories}

### 플러그인과 함께 createORM 사용하기 (권장) {#using-createorm-with-plugins-recommended}

권장되는 방식입니다. `createORM`은 플러그인 지원을 위해 내부적으로 `createExecutor()`를 사용합니다:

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

async function archiveAndRestore(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const hidden = await users.findById(id) // null
  const restored = await users.restore(id)
  return { hidden, restored }
}
```

### 대안: 리포지토리 팩토리 사용하기 (플러그인 없음) {#alternative-using-repository-factory-no-plugins}

플러그인이 필요 없는 단순한 사용 사례를 위한 방식입니다:

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

// Create factory
const factory = createRepositoryFactory(db)

// Create repository (no plugin support)
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(CreateUserSchema),
    update: zodAdapter(UpdateUserSchema)
  }
})
```

### 리포지토리 설정 {#repository-configuration}

```typescript
interface RepositoryConfig<Table, Entity> {
  tableName: string
  schema?: string                        // PostgreSQL schema (e.g., 'auth', 'tenant_123')
  primaryKey?: PrimaryKeyColumn          // Default: 'id'
  primaryKeyType?: PrimaryKeyTypeHint    // Default: 'number'
  dialect?: DialectConfig                // Database dialect config
  mapRow: (row: Selectable<Table>) => Entity
  schemas: {
    entity?: ValidationSchema<Entity>    // Optional result validation
    create: ValidationSchema             // Required input validation
    update?: ValidationSchema            // Optional (uses create.partial() if omitted)
  }
  validateDbResults?: boolean            // Default: NODE_ENV === 'development'
  validationStrategy?: 'none' | 'strict' // Default: 'strict'
}
```

:::info
`schemas` 속성은 `ValidationSchema` 인터페이스를 사용합니다. 스키마를 `zodAdapter()`, `valibotAdapter()`, `typeboxAdapter()`로 감싸거나, 유효성 검사를 사용하지 않으려면 `nativeAdapter()`를 사용하세요.
:::

## 리포지토리 메서드 {#repository-methods}

모든 리포지토리는 다음과 같은 표준 메서드를 제공합니다:

### 단일 레코드 작업 {#single-record-operations}

```typescript
// Find by ID
const user = await userRepo.findById(1)

// Create new record
const newUser = await userRepo.create({
  email: 'john@example.com',
  name: 'John Doe'
})

// Update record
const updated = await userRepo.update(1, { name: 'John Smith' })

// Delete record
const deleted = await userRepo.delete(1)
```

### 배치 작업 {#batch-operations}

```typescript
// Find multiple by IDs
const users = await userRepo.findByIds([1, 2, 3])

// Bulk create (single query on PostgreSQL/SQLite; sequential inserts on MySQL)
const newUsers = await userRepo.bulkCreate([
  { email: 'user1@example.com', name: 'User 1' },
  { email: 'user2@example.com', name: 'User 2' }
])

// Bulk update (processed sequentially; throws NotFoundError if any record is missing)
const updated = await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } }
])

// Bulk delete
const count = await userRepo.bulkDelete([1, 2, 3])
```

### 쿼리 작업 {#query-operations}

```typescript
// Find all
const allUsers = await userRepo.findAll()

// Find with conditions
const activeUsers = await userRepo.find({
  where: { status: 'active' }
})

// Find one with conditions
const admin = await userRepo.findOne({
  where: { role: 'admin' }
})

// Count records
const count = await userRepo.count({
  where: { status: 'active' }
})

// Check existence
const exists = await userRepo.exists({
  where: { email: 'test@example.com' }
})
```

### 페이지네이션 {#pagination}

```typescript
// Offset-based pagination
const page = await userRepo.paginate({
  limit: 20,
  offset: 0,
  orderBy: 'created_at',
  orderDirection: 'desc'
})
// Returns: { items: User[], total: number, limit: number, offset: number }

// Cursor-based pagination (more efficient for large datasets)
const result = await userRepo.paginateCursor({
  limit: 20,
  cursor: null, // null for first page
  orderBy: 'created_at',
  orderDirection: 'desc'
})
// Returns: { items: User[], nextCursor: { value: Entity[K]; id: PK } | null, hasMore: boolean }
```

## 리포지토리 번들 {#repository-bundles}

### createORM 및 플러그인과 함께 사용하기 {#with-createorm-and-plugins}

공유 플러그인을 사용하는 여러 리포지토리를 생성합니다:

<!-- doc-snippet: skip -->
```typescript
import type { Transaction } from 'kysely'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create ORM with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Create all repositories
const userRepo = orm.createRepository(createUserRepository)
const postRepo = orm.createRepository(createPostRepository)
const commentRepo = orm.createRepository(createCommentRepository)

// Use repositories (plugins automatically applied)
const user = await userRepo.findById(1)

// Transaction with orm.transaction() - plugins preserved
await orm.transaction(async (ctx) => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction)
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  const user = await txUserRepo.create({ ... })

  // DAL queries take ctx directly (same transaction, same plugins)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::warning{title="리포지토리는 트랜잭션에 자동으로 참여하지 않습니다"}
`orm.createRepository()`로 생성된 리포지토리는 기본 실행자(base executor)에 바인딩된 상태로 유지됩니다. `orm.transaction()` 내부에서 `userRepo.create()`를 직접 호출하면 트랜잭션 **외부에서** 실행되므로 트랜잭션이 실패해도 쓰기 작업이 롤백되지 않습니다. 콜백 내부에서는 항상 `repo.withTransaction(trx)`로 다시 바인딩하세요. 다시 바인딩된 리포지토리는 모든 플러그인을 유지합니다.
:::

### 플러그인 없이 사용하기 (팩토리 패턴) {#without-plugins-factory-pattern}

플러그인이 필요 없는 단순한 사용 사례를 위한 방식입니다:

<!-- doc-snippet: skip -->
```typescript
import { createRepositoriesFactory } from '@kysera/repository'

// Define repository creators
const createRepos = createRepositoriesFactory({
  users: (executor) => createUserRepository(executor),
  posts: (executor) => createPostRepository(executor),
  comments: (executor) => createCommentRepository(executor)
})

// Normal usage
const repos = createRepos(db)
const user = await repos.users.findById(1)

// Transaction usage - same API!
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)
  const user = await repos.users.create({ ... })
  await repos.posts.create({ user_id: user.id, ... })
})
```

## 사용자 정의 기본 키 {#custom-primary-keys}

다양한 기본 키 타입을 지원합니다:

```typescript
// UUID primary key
const postRepo = factory.create({
  tableName: 'posts',
  primaryKey: 'uuid',
  primaryKeyType: 'uuid'
  // ...
})

// Composite primary key
const orderItemRepo = factory.create({
  tableName: 'order_items',
  primaryKey: ['order_id', 'product_id']
  // ...
})

// Custom primary key name
const accountRepo = factory.create({
  tableName: 'accounts',
  primaryKey: 'account_number',
  primaryKeyType: 'string'
  // ...
})
```

## 행 매핑 {#row-mapping}

데이터베이스 행을 도메인 엔티티로 변환합니다:

```typescript standalone
import type { Generated, Kysely } from 'kysely'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'

interface UserRow {
  id: Generated<number>
  email: string
  first_name: string
  last_name: string
  created_at: Generated<Date>
}

interface User {
  id: number
  email: string
  fullName: string
  createdAt: Date
}

interface Database { users: UserRow }

const CreateUserSchema = z.object({ email: z.email(), first_name: z.string(), last_name: z.string() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: (row): User => ({
      id: row.id,
      email: row.email,
      fullName: `${row.first_name} ${row.last_name}`,
      createdAt: row.created_at
    }),
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
}
```

## 트랜잭션 지원 {#transaction-support}

리포지토리는 트랜잭션과 매끄럽게 동작합니다:

### createORM과 함께 사용하기 (권장) {#with-createorm-recommended}

<!-- doc-snippet: skip -->
```typescript
import type { Transaction } from 'kysely'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
const postRepo = orm.createRepository(createPostRepository)

// Use orm.transaction() - plugins preserved automatically
await orm.transaction(async (ctx) => {
  // Rebind each repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction)
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)
  const txPostRepo = postRepo.withTransaction(trx)

  const user = await txUserRepo.create({ ... })
  await txPostRepo.create({ user_id: user.id, ... })

  // DAL queries take ctx directly (same transaction, same plugins)
  const stats = await getDashboardStats(ctx, user.id)

  return { user, stats }
})
```

:::warning{title="트랜잭션 내부에서 외부 리포지토리를 호출하지 마세요"}
`userRepo`와 `postRepo`는 기본 실행자(base executor)에 바인딩된 상태로 남아 있습니다. `orm.transaction()` 내부에서 `userRepo.create()`를 직접 호출하면 트랜잭션 **외부에서** 실행되므로 트랜잭션이 실패해도 해당 쓰기 작업이 롤백되지 않습니다. `repo.withTransaction(trx)`로 다시 바인딩하세요. 다시 바인딩된 리포지토리는 모든 플러그인 동작을 그대로 유지합니다.
:::

### createORM 없이 사용하기 (리포지토리 팩토리) {#without-createorm-repository-factory}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Using repository bundles (RECOMMENDED)
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)
  // All repos use the same transaction
  const user = await repos.users.create({ ... })
  await repos.posts.create({ user_id: user.id, ... })
})

// Method 2: Using withTransaction for single repository
await db.transaction().execute(async (trx) => {
  const txUserRepo = userRepo.withTransaction(trx)
  const user = await txUserRepo.create({ ... })
})

// Method 3: Using transaction method (starts transaction automatically)
await userRepo.transaction(async (trx) => {
  // Create transactional repository instances
  const txUserRepo = userRepo.withTransaction(trx)
  const txPostRepo = postRepo.withTransaction(trx)

  const user = await txUserRepo.create({ ... })
  await txPostRepo.create({ user_id: user.id, ... })

  // Return value becomes the result of transaction()
  return user
})
```

## 모범 사례 {#best-practices}

### 1. 리포지토리를 가볍게 유지하기 {#1-keep-repositories-thin}

리포지토리는 데이터 접근에만 집중해야 합니다:

<!-- doc-snippet: skip -->
```typescript
// Good - data access only
const user = await userRepo.findById(userId)

// Bad - business logic in repository
const user = await userRepo.findByIdWithValidationAndNotifications(userId)
```

### 2. 명확한 스키마 경계 정의하기 {#2-define-clear-schema-boundaries}

작업별로 스키마를 분리하세요:

```typescript
import { zodAdapter } from '@kysera/repository'

const schemas = {
  entity: zodAdapter(z.object({
    id: z.number(),
    email: z.string().email(),
    name: z.string(),
    created_at: z.date()
  })),
  create: zodAdapter(z.object({
    email: z.string().email(),
    name: z.string().min(1)
  })),
  update: zodAdapter(z.object({
    email: z.string().email().optional(),
    name: z.string().min(1).optional()
  }))
}
```

### 3. DI에 팩토리 패턴 사용하기 {#3-use-factory-pattern-for-di}

```typescript
// Service with injectable repository
class UserService {
  constructor(private repos = createRepos(db)) {}

  async createUser(data: CreateUserInput) {
    return this.repos.users.create(data)
  }
}

// Easy to test with mock
const testService = new UserService(createRepos(testDb))
```
