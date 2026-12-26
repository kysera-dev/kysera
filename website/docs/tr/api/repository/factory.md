---
title: "Fabrika"
description: "Repository fabrikası API referansı"
slug: "/tr/docs/api/repository/factory"
locale: "tr"
canonicalId: "api/repository/factory"
canonicalSha256: "c6ab52b84f7ec0fc"
---

# Repository Fabrikası {#repository-factory}

Repository'ler oluşturmak için fabrika fonksiyonları.

## createRepositoryFactory {#createrepositoryfactory}

Bir veritabanı örneği için tür güvenli bir repository fabrikası oluşturur.

<!-- doc-snippet: skip -->
```typescript
function createRepositoryFactory<DB>(executor: Executor<DB>): {
  executor: Executor<DB>
  create<TableName extends keyof DB & string, Entity, PK = number>(
    config: RepositoryConfig<DB[TableName], Entity> & { tableName: TableName }
  ): Repository<Entity, DB, PK>
}
```

Dönüş türü anonimdir — dışa aktarılan bir `RepositoryFactory` arayüzü yoktur. Adlandırmanız gerekirse `ReturnType<typeof createRepositoryFactory<DB>>` kullanın.

### Kullanım {#usage}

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

Birden fazla repository üreten bir fabrika oluşturur.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Kullanım {#usage-1}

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

Fabrika deseni olmadan temel bir repository oluşturur. Varsayılan olarak `nativeAdapter` (doğrulama yok) kullanır.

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

### Kullanım {#usage-2}

```typescript
const userRepo = createSimpleRepository(db, 'users', row => row, { primaryKey: 'id' })
```

## Repository Yapılandırması {#repository-configuration}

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

:::note{title="DialectConfig kullanım dışıdır"}
`DialectConfig` (`{ dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql' }`), geriye dönük uyumluluk için tutulan eski bir sarmalayıcıdır. Yeni kodlarda, lehçe türünün kendisine ihtiyaç duyduğunuzda `Dialect` birleşim türünü `@kysera/core` paketinden içe aktarın.
:::

:::info{title="ValidationSchema"}
`schemas` özelliği ham Zod türlerini değil `ValidationSchema` arayüzünü kullanır. Zod şemalarını `zodAdapter()`, Valibot şemalarını `valibotAdapter()`, TypeBox şemalarını `typeboxAdapter()` ile sarmalayın veya doğrulama olmaması için `nativeAdapter()` kullanın. Ayrıntılar için [Doğrulama API'si](/tr/docs/api/repository/validation) sayfasına bakın.
:::

### Satır Eşleme {#row-mapping}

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

### Birincil Anahtar Yapılandırması {#primary-key-configuration}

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

### Doğrulama Yapılandırması {#validation-configuration}

Doğrulama, ortam değişkenleri aracılığıyla değil, repository başına yapılandırılır:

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

- `validationStrategy: 'none'`, `create`/`update` (ve toplu değişkenleri) içinde girdi doğrulamasını atlar.
- `validateDbResults: true`, eşlenen satırları `schemas.entity` şemasına göre yeniden doğrular.

`KYSERA_VALIDATION_MODE` ortam değişkeni fabrika repository'lerini **etkilemez**. Yalnızca tek bir boole değerine çözümlenen bağımsız `shouldValidate()` / `createValidator().validateConditional()` yardımcılarını yönlendirir (girdi/çıktı ayrımı yoktur). Ayrıntılar için [Doğrulama API'si](/tr/docs/api/repository/validation) sayfasına bakın.

## En İyi Uygulamalar {#best-practices}

### 1. Repository Fonksiyonlarını Tanımlama {#1-define-repository-functions}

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

### 2. Paket Fabrikası Oluşturma {#2-create-bundle-factory}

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

### 3. Servislerde Kullanma {#3-use-in-services}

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
