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
description: "Справочник API пакета реализации паттерна Repository"
slug: "/ru/docs/api/repository"
locale: "ru"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Типобезопасная реализация паттерна Repository с архитектурой, не привязанной к конкретной библиотеке валидации. Поддерживает Zod, Valibot, TypeBox или нативную валидацию TypeScript.

## Установка {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Обзор {#overview}

**Зависимости:** @kysera/executor, @kysera/dal, @kysera/core
**Peer-зависимости:** kysely >=0.29.0, zod ^4.3.6 (опционально)

:::tip{title="Единый уровень выполнения"}
`@kysera/repository` использует `@kysera/executor` под капотом для управления плагинами. Плагины работают через перехват запросов (`interceptQuery`) и расширения репозитория (`extendRepository`). Перехватчики запросов применяются как к паттерну Repository, так и к DAL. Расширения репозитория работают только с паттерном Repository.
:::

## Основные экспорты {#core-exports}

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

:::note{title="Ошибки операторов"}
`InvalidOperatorError` выбрасывается для неизвестных имён операторов (например, `$regex`),
тогда как `InvalidOperatorValueError` выбрасывается, когда допустимый оператор получает
некорректное значение (`$in` без массива, `$between` без кортежа из двух элементов,
строковый оператор с не-строкой, `$isNull` с не-булевым значением).
Обе ошибки прерывают выполнение с явным исключением вместо того, чтобы молча отбросить фильтр, что вернуло бы
всю таблицу. См. [Операторы запросов](/ru/docs/api/repository/operators#error-handling).
:::

| Экспорт | Назначение |
| --- | --- |
| `normalizeSchema` | Привести любой схемоподобный объект к ValidationSchema. |
| `ValidationIssue` | Детали ошибки валидации |
| `isOperatorObject` | Проверить, является ли значение объектом операторов (имеет ключи с префиксом $) |
| `isValidOperator` | Проверить, является ли ключ допустимым оператором |
| `isLogicalOperator` | Проверить, является ли ключ логическим оператором (`$or`, `$and`) |
| `hasOperators` | Проверить, использует ли условие where какие-либо операторы (в отличие от простого равенства) |
| `validateOperators` | Провалидировать все операторы в условии where |
| `extractColumns` | Извлечь имена столбцов из условия where (для валидации) |
| `applyCondition` | Разобрать значение условия и применить его к построителю запросов |
| `applyWhereClause` | Применить условие where (с поддержкой `$or`/`$and`) к построителю выражений |
| `ALL_OPERATORS` | Все допустимые операторы (для валидации) |
| `COMPARISON_OPERATORS` | Все поддерживаемые операторы сравнения |
| `ARRAY_OPERATORS` | Все поддерживаемые операторы для массивов |
| `STRING_OPERATORS` | Все поддерживаемые строковые операторы |
| `NULL_OPERATORS` | Все поддерживаемые операторы проверки на null |
| `RANGE_OPERATORS` | Оператор диапазона |
| `LOGICAL_OPERATORS` | Логические операторы |
| `SortSpec` | Спецификация одиночной сортировки |
| `ComparisonOperators` | Операторы сравнения для числовых и сравнимых значений |
| `ArrayOperators` | Операторы для массивов в запросах IN/NOT IN |
| `StringOperators` | Строковые операторы поиска по шаблону |
| `NullOperators` | Операторы проверки на null |
| `RangeOperator` | Оператор диапазона для запросов BETWEEN |
| `FieldOperators` | Все операторы, объединённые для значения поля |

## createRepositoryFactory {#createrepositoryfactory}

Создаёт типизированную фабрику репозиториев, предоставляющую методы для создания отдельных репозиториев.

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

:::note{title="DialectConfig устарел"}
`DialectConfig` — это устаревшая обёртка вокруг объединения `Dialect`, сохранённая для
обратной совместимости. В новом коде импортируйте `Dialect` из `@kysera/core`,
когда вам нужен сам тип диалекта.
:::

**Опция schema:**

Опция `schema` включает поддержку схем PostgreSQL для мультитенантных приложений или разделения доменов:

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

### Пример с Zod {#example-with-zod}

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

### Пример с нативным адаптером (без валидации) {#example-with-native-adapter-no-validation}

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

## Методы репозитория {#repository-methods}

Все методы репозитория типобезопасны и интегрируются с настроенной библиотекой валидации (Zod, Valibot, TypeBox или нативным TypeScript).

### Операции с одной записью {#single-record-operations}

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

**Интеграция с валидацией:**

Методы `create` и `update` автоматически валидируют входные данные с помощью настроенных схем:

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

### Пакетные операции {#batch-operations}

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

**Поведение `bulkCreate`:**

- **PostgreSQL/SQLite:** Для эффективности использует один запрос `INSERT ... RETURNING`.
- **MySQL:** Вставляет записи по одной внутри автоматической транзакции (MySQL не поддерживает `RETURNING`). При сбое любой вставки вся пачка откатывается.

**Поведение `bulkUpdate`:**

- Обновления выполняются **последовательно** (по одному, а не параллельно).
- Если какая-либо запись не найдена, немедленно выбрасывается `NotFoundError`, а оставшиеся обновления пропускаются.
- Для атомарности оберните вызов в транзакцию: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — колбэк должен использовать репозиторий, привязанный к транзакции (вызовы внешнего репозитория выходят за пределы транзакции и, начиная с kysely 0.29, вызывают взаимную блокировку в однопоточном SQLite).

### Операции запросов {#query-operations}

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

### Расширенный find() с операторами {#enhanced-find-with-operators}

Метод `find()` поддерживает операторы запросов в стиле MongoDB для расширенной фильтрации, сортировки и выбора столбцов:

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

**Поддерживаемые операторы:**

| Оператор | Описание | Пример |
|----------|----------|---------|
| `$eq` | Равно | `{ status: { $eq: 'active' } }` |
| `$ne` | Не равно | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Больше | `{ age: { $gt: 18 } }` |
| `$gte` | Больше или равно | `{ age: { $gte: 18 } }` |
| `$lt` | Меньше | `{ price: { $lt: 100 } }` |
| `$lte` | Меньше или равно | `{ price: { $lte: 100 } }` |
| `$in` | Значение в массиве | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Значение не в массиве | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | Шаблон SQL LIKE | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | Регистронезависимый LIKE (все диалекты) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Содержит подстроку | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | Начинается с | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | Заканчивается на | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Значение в диапазоне | `{ price: { $between: [10, 100] } }` |
| `$isNull` | Равно NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | Не равно NULL | `{ email: { $isNotNull: true } }` |
| `$or` | Логическое ИЛИ | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | Логическое И | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="Семантика NULL в MongoDB"}
`$ne` и `$nin` следуют семантике MongoDB: строки, где столбец равен `NULL`,
**подходят под условие**. Kysera компилирует их в `(col <> ? OR col IS NULL)` и
`(col NOT IN (...) OR col IS NULL)` — обычный SQL `<>` / `NOT IN` молча
отбросил бы строки со значением NULL. Чтобы исключить и NULL, добавьте `null` в список
(`$nin: [x, null]`) или скомбинируйте с `$isNotNull: true`. Симметрично,
`$in: [x, null]` выбирает строки с NULL, а `$ne: null` компилируется в `IS NOT NULL`.
:::

**Примеры:**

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

**Обработка NULL:**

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

**Комбинирование операторов:**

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

### Пагинация {#pagination}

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

### Поддержка транзакций {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Создаёт сразу несколько репозиториев для поддержки транзакций. Этот хелпер предоставляет удобный паттерн для управления несколькими репозиториями с общим исполнителем.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Пример {#example}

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

Создаёт контейнер плагинов (менеджер репозиториев) с поддержкой плагинов. Несмотря на название, `createORM` не является традиционной ORM — это лёгкий контейнер плагинов, который управляет репозиториями и обеспечивает единое выполнение плагинов через `@kysera/executor`.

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

:::note{title="Объявленный тип и тип времени выполнения"}
`PluginOrm.executor` (и исполнитель, передаваемый в фабрики репозиториев)
объявлен как обычный `Kysely<DB>`, чтобы существующий код с типами Kysely принимал его без
приведения типов. Во время выполнения это исполнитель с поддержкой плагинов, созданный через
`createExecutor()` — используйте `isKyseraExecutor()` / `getPlugins()` из
`@kysera/executor` для его интроспекции.
:::

**Параметры:**

- `db` — экземпляр базы данных Kysely или KyseraExecutor (если передан исполнитель, используются его плагины)
- `plugins` — необязательный массив плагинов для применения (объединяется с плагинами исполнителя, если передан исполнитель)

**Возвращает:** `Promise<PluginOrm<DB>>` — контейнер плагинов с исполнителем и фабрикой репозиториев

**Что такое createORM?**

`createORM` — это **контейнер плагинов** и **менеджер репозиториев**, а не традиционная ORM. Он предоставляет:

- Инициализацию плагинов и управление их жизненным циклом
- Единый перехват запросов во всех репозиториях
- Фабрику репозиториев с расширениями плагинов
- Поддержку транзакций как для паттерна Repository, так и для DAL

**Как это работает:**

1. Создаёт исполнителя с поддержкой плагинов с помощью `createExecutor(db, plugins)` из `@kysera/executor`
2. Плагины валидируются, их зависимости разрешаются, и плагины инициализируются
3. Перехватчики запросов (`interceptQuery`) применяются автоматически через функцию `applyPlugins`
4. Расширения репозитория (`extendRepository`) добавляют пользовательские методы во время вызова `createRepository`
5. Предоставляет `createContext()` для интеграции с DAL и `transaction()` для паттернов CQRS-lite

### Базовый пример {#basic-example}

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

### Паттерн CQRS-lite: Repository + DAL {#cqrs-lite-pattern-repository--dal}

Комбинируйте Repository (для записи с валидацией) и DAL (для сложного чтения) в одной транзакции:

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

### Продвинутый уровень: паттерн общего исполнителя {#advanced-shared-executor-pattern}

Для максимального контроля и переиспользования сначала создайте исполнителя и передавайте его между паттернами Repository и DAL:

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

**Преимущества общего исполнителя:**

- Единый источник истины для конфигурации плагинов
- Перехватчики запросов работают согласованно как в Repository, так и в DAL
- Более высокая производительность (плагины инициализируются один раз)
- Упрощённое тестирование (достаточно замокать исполнителя один раз)

## Адаптеры валидации {#validation-adapters}

Kysera Repository поддерживает несколько библиотек валидации через адаптеры. Это устраняет привязку к одному поставщику и позволяет выбрать предпочитаемую библиотеку валидации.

### Интерфейс ValidationSchema {#validationschema-interface}

Все адаптеры реализуют этот единый интерфейс:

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

Без валидации во время выполнения — только приведение типов. Используйте, когда доверяете источникам данных.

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

Создайте собственный адаптер валидации из простой функции проверки:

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

Упрощённая вспомогательная функция для создания одного репозитория с плагинами. Это удобная обёртка над `createORM`.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Базовый пример {#basic-example-1}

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

**Когда использовать:**

- Простая настройка одного репозитория с плагинами
- Вам не нужна интеграция с DAL
- Вы хотите минимум шаблонного кода

**Используйте `createORM()` вместо этого, когда:**

- Создаёте несколько репозиториев с общими плагинами
- Вам нужна интеграция с DAL (`createContext`, `transaction`)
- Вам нужна поддержка паттерна CQRS-lite
## ContextAwareRepository {#contextawarerepository}

Абстрактный базовый класс для репозиториев, которым требуется аккуратная работа с транзакциями через переключение исполнителя.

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

### Пример использования {#example-usage}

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

**Преимущества:**

- Чистый API: нет необходимости передавать параметр `executor` в каждый метод
- Типобезопасность: `withExecutor()` возвращает тот же тип репозитория со всеми методами
- Сохранение экземпляра: пользовательские свойства и методы сохраняются

## Вспомогательные функции upsert {#upsert-helpers}

`upsert` и `upsertMany` выполняют `INSERT ... ON CONFLICT (...) DO UPDATE` в PostgreSQL и SQLite. В качестве цели конфликта используйте первичный ключ или уникальное ограничение. Необязательный параметр `returning: true` требует версию базы данных с поддержкой `RETURNING`.

В MySQL конструкция `ON DUPLICATE KEY UPDATE` может сработать на любом уникальном индексе. Она не позволяет явно задать цель конфликта, как того требуют эти вспомогательные функции. Не используйте ни одну из них с MySQL или SQL Server. Если ваше приложение на MySQL намеренно допускает совпадение по любому уникальному ключу, используйте метод `onDuplicateKeyUpdate()` из Kysely напрямую.

### upsert {#upsert}

Передайте экземпляр Kysely или транзакцию, имя таблицы, строку и набор опций. Входные столбцы используют тип `Insertable` из Kysely. Результат использует `Selectable`, поэтому сгенерированные столбцы имеют типы чтения из базы данных.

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

| Опция | Поведение |
| --- | --- |
| `conflictColumns` | Обязательный массив имён столбцов, при необходимости для составного ключа. |
| `updateColumns` | Передайте непустой список, чтобы ограничить обновляемые столбцы. По умолчанию обновляются все переданные столбцы, кроме столбцов конфликта. |
| `returning` | По умолчанию `false`, что возвращает `undefined`. Передайте `true`, чтобы получить вставленную или обновлённую строку. |

### upsertMany {#upsertmany}

Передайте массив строк с одинаковой структурой. По умолчанию первая строка определяет, какие столбцы будут обновляться (за исключением цели конфликта). Каждое обновление берёт значения из соответствующей строки `excluded`. Используйте `updateColumns`, чтобы задать общий список явно.

| Опции | Тип возвращаемого значения | Пустой ввод |
| --- | --- | --- |
| `returning` не указан или `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Примеры upsert {#upsert-examples}

В этом примере предполагается наличие уникального ограничения на `users.email`.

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

Укажите уникальный ключ в `where` и передайте требуемый текущий и целевой статусы. Условный `UPDATE` применяется только к строкам в ожидаемом состоянии. Слишком широкое условие `where` может изменить несколько строк, даже если функция возвращает только одну.

По умолчанию функция использует `UPDATE ... RETURNING`. Результат `null` означает, что ни одна строка не была возвращена: ключ может отсутствовать или его статус уже изменился. В Kysera 0.10.7 при `returning: false` сначала проверяется количество затронутых строк. Если обновление не изменило ни одной строки, функция возвращает `null` без повторного чтения. В противном случае она считывает строку по тому же ключу и целевому статусу. Целевой статус имеет приоритет над конфликтующим полем в `additionalUpdates`. Между этими запросами может произойти другое изменение. Используйте транзакцию, если возвращаемое состояние и последующие операции должны быть согласованы.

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

Таблица ниже использует первичный ключ по `id`. Повторная попытка захвата строки, которая уже находится в статусе `processing`, не сможет пройти условное обновление.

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

Это защищает переход состояния в базе данных. Для внешней операции, такой как отправка платежа, дополнительно используйте ключ идемпотентности или транзакционный outbox.

## TableOperations {#tableoperations}

Низкоуровневый интерфейс для операций с базой данных. Используется внутри `createBaseRepository`, но может применяться напрямую в пользовательских реализациях репозиториев.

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

**Поддержка схем:**

Когда указан параметр `options.schema`, все запросы автоматически ограничиваются этой схемой PostgreSQL с помощью метода `.withSchema()` из Kysely:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Пример: пользовательский репозиторий {#example-custom-repository}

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

### Пример: мультитенантность со схемой {#example-multi-tenant-with-schema}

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

## Интерфейс BaseRepository {#baserepository-interface}

Базовый интерфейс репозитория, который реализуют все репозитории:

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

## Интеграция плагинов {#plugin-integration}

### Типы плагинов {#plugin-types}

Плагины могут предоставлять два вида функциональности:

1. **Перехватчики запросов (Query Interceptors)** (`interceptQuery`) — изменяют запросы перед выполнением
   - Примеры: фильтрация мягкого удаления (soft-delete), политики RLS
   - Работают как с паттерном Repository, так и с DAL
   - Применяются автоматически исполнителем с поддержкой плагинов

2. **Расширения репозитория (Repository Extensions)** (`extendRepository`) — добавляют методы в репозитории
   - Примеры: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Работают только с паттерном Repository
   - Применяются функцией `createORM` при создании репозитория

### Порядок выполнения плагинов {#plugin-execution-flow}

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

### Работа с исполнителем {#working-with-executor}

Вы можете получить доступ к нижележащему исполнителю из менеджера репозиториев:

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

### Передача плагинов в транзакциях {#transaction-plugin-propagation}

Плагины автоматически передаются в транзакции:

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

## Типы первичных ключей {#primary-key-types}

Kysera Repository поддерживает различные конфигурации первичных ключей:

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

### Работа с составными ключами {#working-with-composite-keys}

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

Извлекает значение первичного ключа из строки или сущности — скалярное значение для
одноколоночных ключей или объект для составных ключей:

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

## Безопасность динамических столбцов {#dynamic-column-safety}

Методы репозитория, принимающие динамические имена столбцов (условия `find`,
строки `orderBy`, `selectWhere`, …), проверяют их до попадания в SQL. Интерфейс
проверки экспортируется для использования в пользовательском коде запросов:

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

`ColumnValidationOptions` имеет вид `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }`
— валидация включена по умолчанию и достаточно быстра, чтобы оставлять её включённой
в продакшене. Динамические значения `orderBy`, не являющиеся простыми идентификаторами
(например, `'name desc'`), выбрасывают исключение вместо отправки в базу данных, что
также предотвращает характерную для SQLite ошибку, при которой такое значение
воспринималось бы как строковый литерал.

## Паттерн CQRS-lite {#cqrs-lite-pattern}

Используйте `orm.createContext()` и `orm.transaction()`, чтобы сочетать паттерны Repository (запись с валидацией) и DAL (сложное чтение):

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

**Преимущества:**

- Repository для CRUD-операций с валидацией и типобезопасностью
- DAL для сложных запросов со всей гибкостью Kysely
- Общие плагины для обоих паттернов (soft-delete, RLS и т. д.)
- Единая транзакция для согласованности данных

## Управление валидацией {#validation-control}

Валидация в репозитории настраивается **для каждого репозитория** через параметры
конфигурации — переменные окружения никогда не меняют поведение репозиториев, созданных фабрикой:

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

- **Валидация входных данных** (`create`, `update` и пакетные варианты) выполняется через
  `schemas.create` / `schemas.update`, если не задано `validationStrategy: 'none'`.
- **Валидация выходных данных** повторно разбирает сопоставленные строки с помощью
  `schemas.entity`, только если `validateDbResults` равно `true`. Значение по умолчанию
  определяется по `NODE_ENV` при создании репозитория (`'development'` → включено, всё остальное → выключено).

Переменная окружения `KYSERA_VALIDATION_MODE` влияет **только** на автономные
вспомогательные функции `shouldValidate()` и `createValidator().validateConditional()`
— она никогда не используется репозиториями, созданными фабрикой:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Поддержка баз данных {#database-support}

| Возможность     | PostgreSQL   | MySQL                                 | SQLite       |
| --------------- | ------------ | ------------------------------------- | ------------ |
| RETURNING       | Нативно      | Эмуляция (вставка + повторное чтение) | Нативно      |
| Пакетная вставка | Один запрос | Построчно в транзакции                | Один запрос  |
| Составные ключи | ✓            | ✓                                     | ✓            |
| UUID            | ✓            | ✓                                     | ✓            |
| Пагинация       | LIMIT/OFFSET | LIMIT/OFFSET                          | LIMIT/OFFSET |

**Примечания:**

- При обычных вставках и обновлениях через репозиторий в MySQL Kysera повторно запрашивает записи по первичному ключу (используя `insertId` для автоинкрементных ключей). Это поведение не распространяется на [вспомогательные функции upsert](#upsert-helpers) и `atomicStatusTransition`.
- Пакетные вставки в MySQL выполняются построчно внутри автоматической транзакции и целиком откатываются при ошибке — см. [поведение `bulkCreate`](#batch-operations).
- `'mssql'` принимается как значение `DialectConfig`, однако операции репозитория не содержат специфичных для MSSQL веток кода (в частности, отсутствует обработка конструкции OUTPUT).
- `paginate()` и `paginateCursor()` всегда добавляют `ORDER BY`, используя по умолчанию первый столбец первичного ключа, если `orderBy` не передан. `find({ limit, offset })` не добавляет сортировку по умолчанию — передавайте `orderBy` или `sort` для детерминированных страниц.
- Булевы значения возвращаются в том виде, в котором их отдаёт драйвер (например, `1`/`0` в MySQL и SQLite) — Kysera не выполняет нормализацию; преобразуйте их в `mapRow`, если ваша сущность использует `boolean`.
- Составные первичные ключи поддерживаются во всех базах данных.

Подробнее см. в разделах [Фабрика](/ru/docs/api/repository/factory), [Валидация](/ru/docs/api/repository/validation) и [Типы](/ru/docs/api/repository/types).
