---
title: "Фабрика"
description: "Справочник API фабрики репозиториев"
slug: "/ru/docs/api/repository/factory"
locale: "ru"
canonicalId: "api/repository/factory"
canonicalSha256: "c6ab52b84f7ec0fc"
---

# Фабрика репозиториев {#repository-factory}

Фабричные функции для создания репозиториев.

## createRepositoryFactory {#createrepositoryfactory}

Создаёт типизированную фабрику репозиториев для экземпляра базы данных.

<!-- doc-snippet: skip -->
```typescript
function createRepositoryFactory<DB>(executor: Executor<DB>): {
  executor: Executor<DB>
  create<TableName extends keyof DB & string, Entity, PK = number>(
    config: RepositoryConfig<DB[TableName], Entity> & { tableName: TableName }
  ): Repository<Entity, DB, PK>
}
```

Возвращаемый тип является анонимным — экспортируемого интерфейса `RepositoryFactory` нет. Если вам нужно явно указать его имя, используйте `ReturnType<typeof createRepositoryFactory<DB>>`.

### Использование {#usage}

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

Создаёт фабрику, формирующую набор из нескольких репозиториев.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Использование {#usage-1}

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

Создаёт базовый репозиторий без паттерна фабрики. По умолчанию использует `nativeAdapter` (без валидации).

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

### Использование {#usage-2}

```typescript
const userRepo = createSimpleRepository(db, 'users', row => row, { primaryKey: 'id' })
```

## Конфигурация репозитория {#repository-configuration}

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

:::note{title="DialectConfig устарел"}
`DialectConfig` (`{ dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql' }`) — это устаревшая обёртка, сохранённая для обратной совместимости. В новом коде импортируйте объединение `Dialect` из `@kysera/core`, когда вам нужен сам тип диалекта.
:::

:::info{title="ValidationSchema"}
Свойство `schemas` использует интерфейс `ValidationSchema`, а не «сырые» типы Zod. Оборачивайте схемы Zod с помощью `zodAdapter()`, схемы Valibot с помощью `valibotAdapter()`, схемы TypeBox с помощью `typeboxAdapter()` или используйте `nativeAdapter()` для отключения валидации. Подробнее см. в [API валидации](/ru/docs/api/repository/validation).
:::

### Маппинг строк {#row-mapping}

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

### Настройка первичного ключа {#primary-key-configuration}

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

### Настройка валидации {#validation-configuration}

Валидация настраивается на уровне каждого репозитория, а не через переменные окружения:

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

- `validationStrategy: 'none'` пропускает валидацию входных данных в `create`/`update` (и в массовых вариантах этих методов).
- `validateDbResults: true` повторно валидирует смапленные строки по схеме `schemas.entity`.

Переменная окружения `KYSERA_VALIDATION_MODE` **не** влияет на репозитории, созданные через фабрику. Она управляет только отдельными хелперами `shouldValidate()` / `createValidator().validateConditional()`, которые приводят её к единому булевому значению (без разделения на входные и выходные данные). Подробнее см. в [API валидации](/ru/docs/api/repository/validation).

## Лучшие практики {#best-practices}

### 1. Определите функции репозиториев {#1-define-repository-functions}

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

### 2. Создайте фабрику набора репозиториев {#2-create-bundle-factory}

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

### 3. Используйте в сервисах {#3-use-in-services}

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
