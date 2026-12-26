---
title: "工厂"
description: "Repository 工厂 API 参考"
slug: "/zh/docs/api/repository/factory"
locale: "zh"
canonicalId: "api/repository/factory"
canonicalSha256: "c6ab52b84f7ec0fc"
---

# Repository 工厂 {#repository-factory}

用于创建 Repository 的工厂函数。

## createRepositoryFactory {#createrepositoryfactory}

为数据库实例创建一个类型化的 Repository 工厂。

<!-- doc-snippet: skip -->
```typescript
function createRepositoryFactory<DB>(executor: Executor<DB>): {
  executor: Executor<DB>
  create<TableName extends keyof DB & string, Entity, PK = number>(
    config: RepositoryConfig<DB[TableName], Entity> & { tableName: TableName }
  ): Repository<Entity, DB, PK>
}
```

其返回类型是匿名的——没有导出的 `RepositoryFactory` 接口。如果需要为其命名，可以使用 `ReturnType<typeof createRepositoryFactory<DB>>`。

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

创建一个可生成多个 Repository 的工厂。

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

不使用工厂模式创建基础 Repository。默认使用 `nativeAdapter`（不进行验证）。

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

## Repository 配置 {#repository-configuration}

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

:::note{title="DialectConfig 已弃用"}
`DialectConfig`（`{ dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql' }`）是为了向后兼容而保留的旧版包装类型。对于新代码，当你需要方言类型本身时，请从 `@kysera/core` 导入 `Dialect` 联合类型。
:::

:::info{title="ValidationSchema"}
`schemas` 属性使用的是 `ValidationSchema` 接口，而非原始 Zod 类型。请使用 `zodAdapter()` 包装 Zod schema、使用 `valibotAdapter()` 包装 Valibot schema、使用 `typeboxAdapter()` 包装 TypeBox schema，或使用 `nativeAdapter()` 跳过验证。详情请参阅[验证 API](/zh/docs/api/repository/validation)。
:::

### 行映射 {#row-mapping}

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

### 主键配置 {#primary-key-configuration}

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

### 验证配置 {#validation-configuration}

验证按 Repository 单独配置，而不是通过环境变量：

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

- `validationStrategy: 'none'` 会在 `create`/`update`（以及批量变体方法）中跳过输入验证。
- `validateDbResults: true` 会根据 `schemas.entity` 重新验证映射后的行数据。

`KYSERA_VALIDATION_MODE` 环境变量**不会**影响工厂创建的 Repository。它仅用于驱动独立的 `shouldValidate()` / `createValidator().validateConditional()` 辅助函数，并将其解析为单个布尔值（没有输入/输出的区分）。详情请参阅[验证 API](/zh/docs/api/repository/validation)。

## 最佳实践 {#best-practices}

### 1. 定义 Repository 函数 {#1-define-repository-functions}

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

### 2. 创建组合工厂 {#2-create-bundle-factory}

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

### 3. 在服务中使用 {#3-use-in-services}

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
