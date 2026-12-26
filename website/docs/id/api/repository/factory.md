---
title: "Factory"
description: "Referensi API factory repositori"
slug: "/id/docs/api/repository/factory"
locale: "id"
canonicalId: "api/repository/factory"
canonicalSha256: "c6ab52b84f7ec0fc"
---

# Factory Repositori {#repository-factory}

Fungsi factory untuk membuat repositori.

## createRepositoryFactory {#createrepositoryfactory}

Membuat factory repositori bertipe untuk sebuah instance database.

<!-- doc-snippet: skip -->
```typescript
function createRepositoryFactory<DB>(executor: Executor<DB>): {
  executor: Executor<DB>
  create<TableName extends keyof DB & string, Entity, PK = number>(
    config: RepositoryConfig<DB[TableName], Entity> & { tableName: TableName }
  ): Repository<Entity, DB, PK>
}
```

Tipe kembaliannya bersifat anonim — tidak ada antarmuka `RepositoryFactory` yang diekspor. Gunakan `ReturnType<typeof createRepositoryFactory<DB>>` jika Anda perlu memberinya nama.

### Penggunaan {#usage}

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

Membuat factory yang menghasilkan beberapa repositori.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Penggunaan {#usage-1}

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

Membuat repositori dasar tanpa pola factory. Menggunakan `nativeAdapter` (tanpa validasi) secara default.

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

### Penggunaan {#usage-2}

```typescript
const userRepo = createSimpleRepository(db, 'users', row => row, { primaryKey: 'id' })
```

## Konfigurasi Repositori {#repository-configuration}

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

:::note{title="DialectConfig sudah usang (deprecated)"}
`DialectConfig` (`{ dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql' }`) adalah pembungkus lama yang dipertahankan demi kompatibilitas ke belakang. Untuk kode baru, impor union `Dialect` dari `@kysera/core` saat Anda membutuhkan tipe dialek itu sendiri.
:::

:::info{title="ValidationSchema"}
Properti `schemas` menggunakan antarmuka `ValidationSchema`, bukan tipe Zod mentah. Bungkus skema Zod dengan `zodAdapter()`, skema Valibot dengan `valibotAdapter()`, skema TypeBox dengan `typeboxAdapter()`, atau gunakan `nativeAdapter()` jika tanpa validasi. Lihat [API Validasi](/id/docs/api/repository/validation) untuk detailnya.
:::

### Pemetaan Baris {#row-mapping}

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

### Konfigurasi Primary Key {#primary-key-configuration}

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

### Konfigurasi Validasi {#validation-configuration}

Validasi dikonfigurasi per repositori, bukan melalui variabel lingkungan:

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

- `validationStrategy: 'none'` melewati validasi input di `create`/`update` (dan varian bulk).
- `validateDbResults: true` memvalidasi ulang baris yang dipetakan terhadap `schemas.entity`.

Variabel lingkungan `KYSERA_VALIDATION_MODE` **tidak** memengaruhi repositori factory. Variabel ini hanya mengendalikan helper mandiri `shouldValidate()` / `createValidator().validateConditional()`, yang menyelesaikannya menjadi satu boolean tunggal (tidak ada pemisahan input/output). Lihat [API Validasi](/id/docs/api/repository/validation) untuk detailnya.

## Praktik Terbaik {#best-practices}

### 1. Definisikan Fungsi Repositori {#1-define-repository-functions}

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

### 2. Buat Factory Bundel {#2-create-bundle-factory}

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

### 3. Gunakan di Service {#3-use-in-services}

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
