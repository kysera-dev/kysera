---
title: "工廠"
description: "Repository 工廠 API 參考文件"
slug: "/zh-tw/docs/api/repository/factory"
locale: "zh-tw"
canonicalId: "api/repository/factory"
canonicalSha256: "c6ab52b84f7ec0fc"
---

# Repository 工廠 {#repository-factory}

用於建立 Repository 的工廠函式。

## createRepositoryFactory {#createrepositoryfactory}

為資料庫執行個體建立具型別的 Repository 工廠。

<!-- doc-snippet: skip -->
```typescript
function createRepositoryFactory<DB>(executor: Executor<DB>): {
  executor: Executor<DB>
  create<TableName extends keyof DB & string, Entity, PK = number>(
    config: RepositoryConfig<DB[TableName], Entity> & { tableName: TableName }
  ): Repository<Entity, DB, PK>
}
```

回傳型別為匿名型別——沒有匯出的 `RepositoryFactory` 介面。如果需要為其命名，請使用 `ReturnType<typeof createRepositoryFactory<DB>>`。

### 用法 {#usage}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: zodAdapter(CreateUserSchema),
    update: zodAdapter(UpdateUserSchema)
  }
})
```

## createRepositoriesFactory {#createrepositoriesfactory}

建立可一次產生多個 Repository 的工廠。

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### 用法 {#usage-1}

<!-- doc-snippet: skip -->
```typescript
// Define factory
const createRepos = createRepositoriesFactory({
  users: createUserRepository,
  posts: createPostRepository,
  comments: createCommentRepository
})

// Use with database
const repos = createRepos(db)
const user = await repos.users.findById(1)

// Use in transaction
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)
  await repos.users.create({ ... })
  await repos.posts.create({ ... })
})
```

## createSimpleRepository {#createsimplerepository}

不使用工廠模式，直接建立基本的 Repository。預設使用 `nativeAdapter`（不執行驗證）。

<!-- doc-snippet: skip -->
```typescript
function createSimpleRepository<DB, TableName extends keyof DB & string, Entity, PK = number>(
  executor: Executor<DB>,
  tableName: TableName,
  mapRow: (row: Selectable<DB[TableName]>) => Entity,
  options?: {
    primaryKey?: PrimaryKeyColumn
    primaryKeyType?: PrimaryKeyTypeHint
    dialect?: DialectConfig
  }
): Repository<Entity, DB, PK>
```

### 用法 {#usage-2}

```typescript
const userRepo = createSimpleRepository(db, 'users', row => row, { primaryKey: 'id' })
```

## Repository 設定 {#repository-configuration}

### RepositoryConfig {#repositoryconfig}

```typescript
interface RepositoryConfig<Table, Entity> {
  // Required
  tableName: string
  mapRow: (row: Selectable<Table>) => Entity
  schemas: {
    create: ValidationSchema            // Required input validation
    update?: ValidationSchema           // Optional (uses create.partial() if omitted)
    entity?: ValidationSchema<Entity>   // Optional result validation
  }

  // Optional
  schema?: string                              // PostgreSQL schema (e.g., 'auth', 'tenant_123')
  primaryKey?: PrimaryKeyColumn                // Default: 'id'
  primaryKeyType?: PrimaryKeyTypeHint          // Default: 'number'
  dialect?: DialectConfig                      // Deprecated wrapper — see note below
  validationStrategy?: 'none' | 'strict'       // Default: 'strict'
  validateDbResults?: boolean                   // Default: NODE_ENV === 'development'
  logger?: KyseraLogger                         // Warnings/diagnostics. Default: silentLogger
}
```

:::note{title="DialectConfig 已棄用"}
`DialectConfig`（`{ dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql' }`）是為了向下相容而保留的舊版包裝型別。在新程式碼中，當您需要方言型別本身時，請直接從 `@kysera/core` 匯入 `Dialect` 聯集型別。
:::

:::info{title="ValidationSchema"}
`schemas` 屬性使用的是 `ValidationSchema` 介面，而非原始的 Zod 型別。請使用 `zodAdapter()` 包裝 Zod 結構定義、使用 `valibotAdapter()` 包裝 Valibot 結構定義、使用 `typeboxAdapter()` 包裝 TypeBox 結構定義，或使用 `nativeAdapter()` 略過驗證。詳情請參閱[驗證 API](/zh-tw/docs/api/repository/validation)。
:::

### 資料列映射 {#row-mapping}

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

const input = z.object({ email: z.email(), first_name: z.string(), last_name: z.string() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: (row): User => ({
      id: row.id,
      email: row.email,
      fullName: `${row.first_name} ${row.last_name}`,
      createdAt: row.created_at
    }),
    schemas: { create: zodAdapter(input) }
  })
}
```

### 主鍵設定 {#primary-key-configuration}

<!-- doc-snippet: skip -->
```typescript
// Numeric ID (default)
{ primaryKey: 'id' }

// UUID
{
  primaryKey: 'uuid',
  primaryKeyType: 'uuid'
}

// Custom column name
{
  primaryKey: 'account_number',
  primaryKeyType: 'string'
}

// Composite key
{
  primaryKey: ['tenant_id', 'user_id']
}
```

### 驗證設定 {#validation-configuration}

驗證是針對每個 Repository 個別設定，而非透過環境變數控制：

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

- `validationStrategy: 'none'` 會略過 `create`/`update`（以及批次變體方法）中的輸入驗證。
- `validateDbResults: true` 會根據 `schemas.entity` 重新驗證映射後的資料列。

`KYSERA_VALIDATION_MODE` 環境變數**不會**影響工廠 Repository。它僅用於驅動獨立的 `shouldValidate()` / `createValidator().validateConditional()` 輔助函式，這些函式會將其解析為單一布林值（不會區分輸入與輸出）。詳情請參閱[驗證 API](/zh-tw/docs/api/repository/validation)。

## 最佳實踐 {#best-practices}

### 1. 定義 Repository 函式 {#1-define-repository-functions}

```typescript example
// user.repository.ts
export function createUserRepository(executor: Executor<Database>) {
  const factory = createRepositoryFactory(executor)

  return factory.create({
    tableName: 'users' as const,
    mapRow: mapUserRow,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(UpdateUserSchema)
    }
  })
}
```

### 2. 建立組合工廠 {#2-create-bundle-factory}

```typescript example
// repositories.ts
export const createRepositories = createRepositoriesFactory({
  users: createUserRepository,
  posts: createPostRepository,
  comments: createCommentRepository,
  profiles: createProfileRepository
})

export type Repositories = ReturnType<typeof createRepositories>
```

### 3. 在服務層中使用 {#3-use-in-services}

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: number }
  profiles: { id: number; user_id: number }
}

function createRepositories(db: Executor<Database>) {
  return {
    users: createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
    profiles: createSimpleRepository<Database, 'profiles', Database['profiles']>(db, 'profiles', row => row)
  }
}

class UserService {
  constructor(private repos: ReturnType<typeof createRepositories>) {}

  createUserWithProfile(data: CreateUserInput) {
    return this.repos.users.transaction(async trx => {
      const repos = createRepositories(trx)
      const user = await repos.users.create(data)
      await repos.profiles.create({ user_id: user.id })
      return user
    })
  }
}
```
