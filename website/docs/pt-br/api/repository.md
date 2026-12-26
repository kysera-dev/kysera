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
description: "Referência da API do pacote do padrão Repository"
slug: "/pt-br/docs/api/repository"
locale: "pt-br"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Implementação type-safe do padrão Repository com design agnóstico à biblioteca de validação. Suporta Zod, Valibot, TypeBox ou validação nativa em TypeScript.

## Instalação {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Visão Geral {#overview}

**Dependências:** @kysera/executor, @kysera/dal, @kysera/core
**Peer Dependencies:** kysely >=0.29.0, zod ^4.3.6 (opcional)

:::tip{title="Camada de Execução Unificada"}
`@kysera/repository` usa `@kysera/executor` internamente para o gerenciamento de plugins. Os plugins funcionam por meio de interceptação de consultas (`interceptQuery`) e extensões de repositório (`extendRepository`). Os interceptadores de consulta aplicam-se tanto ao padrão Repository quanto ao padrão DAL. As extensões de repositório funcionam apenas com o padrão Repository.
:::

## Exportações Principais {#core-exports}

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

:::note{title="Erros de operador"}
`InvalidOperatorError` é lançado para nomes de operadores desconhecidos (ex.: `$regex`),
enquanto `InvalidOperatorValueError` é lançado quando um operador válido recebe um
valor malformado (`$in` sem um array, `$between` sem uma tupla de dois elementos,
um operador de string com algo que não é string, `$isNull` sem um booleano).
Ambos falham explicitamente em vez de descartar silenciosamente o filtro, o que retornaria
a tabela inteira. Consulte [Operadores de Consulta](/pt-br/docs/api/repository/operators#error-handling).
:::

| Exportação | Finalidade |
| --- | --- |
| `normalizeSchema` | Normaliza qualquer objeto semelhante a schema para ValidationSchema. |
| `ValidationIssue` | Detalhes de problema de validação |
| `isOperatorObject` | Verifica se um valor é um objeto de operador (possui chaves prefixadas com $) |
| `isValidOperator` | Verifica se uma chave é um operador válido |
| `isLogicalOperator` | Verifica se uma chave é um operador lógico (`$or`, `$and`) |
| `hasOperators` | Verifica se a cláusula where usa algum operador (vs igualdade simples) |
| `validateOperators` | Valida todos os operadores em uma cláusula where |
| `extractColumns` | Extrai nomes de colunas de uma cláusula where (para validação) |
| `applyCondition` | Analisa um valor de condição e o aplica a um query builder |
| `applyWhereClause` | Aplica uma cláusula where (com suporte a `$or`/`$and`) a um expression builder |
| `ALL_OPERATORS` | Todos os operadores válidos (para validação) |
| `COMPARISON_OPERATORS` | Todos os operadores de comparação suportados |
| `ARRAY_OPERATORS` | Todos os operadores de array suportados |
| `STRING_OPERATORS` | Todos os operadores de string suportados |
| `NULL_OPERATORS` | Todos os operadores de nulo suportados |
| `RANGE_OPERATORS` | Operador de intervalo |
| `LOGICAL_OPERATORS` | Operadores lógicos |
| `SortSpec` | Especificação única de ordenação |
| `ComparisonOperators` | Operadores de comparação para valores numéricos e comparáveis |
| `ArrayOperators` | Operadores de array para consultas IN/NOT IN |
| `StringOperators` | Operadores de padrão de string |
| `NullOperators` | Operadores de verificação de nulo |
| `RangeOperator` | Operador de intervalo para consultas BETWEEN |
| `FieldOperators` | Todos os operadores combinados para um valor de campo |

## createRepositoryFactory {#createrepositoryfactory}

Cria uma factory de repositórios tipada que fornece métodos para criar repositórios individuais.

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

:::note{title="DialectConfig está obsoleto"}
`DialectConfig` é um wrapper legado em torno da union `Dialect` e é mantido por
compatibilidade retroativa. Para novos códigos, importe `Dialect` de `@kysera/core`
quando precisar do tipo de dialeto em si.
:::

**Opção Schema:**

A opção `schema` habilita o suporte a schemas do PostgreSQL para aplicações multi-tenant ou separação de domínios:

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

### Exemplo com Zod {#example-with-zod}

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

### Exemplo com Adaptador Nativo (Sem Validação) {#example-with-native-adapter-no-validation}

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

## Métodos do Repositório {#repository-methods}

Todos os métodos do repositório são type-safe e integram-se com a biblioteca de validação configurada (Zod, Valibot, TypeBox ou TypeScript nativo).

### Operações de Registro Único {#single-record-operations}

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

**Integração com Validação:**

Os métodos `create` e `update` validam automaticamente a entrada usando seus schemas configurados:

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

### Operações em Lote {#batch-operations}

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

**Comportamento de `bulkCreate`:**

- **PostgreSQL/SQLite:** Usa uma única consulta `INSERT ... RETURNING` para maior eficiência.
- **MySQL:** Insere registros um por um dentro de uma transação automática (o MySQL não possui suporte a `RETURNING`). Se qualquer inserção falhar, todo o lote sofre rollback.

**Comportamento de `bulkUpdate`:**

- As atualizações são processadas **sequencialmente** (uma de cada vez, não em paralelo).
- Se algum registro não for encontrado, um `NotFoundError` é lançado imediatamente e as atualizações restantes são ignoradas.
- Para atomicidade, envolva em uma transação: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — o callback deve usar um repositório vinculado à transação (chamadas ao repositório externo escapam da transação e, desde o kysely 0.29, causam deadlock no SQLite de conexão única)

### Operações de Consulta {#query-operations}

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

### find() Aprimorado com Operadores {#enhanced-find-with-operators}

O método `find()` suporta operadores de consulta no estilo MongoDB para filtragem avançada, ordenação e seleção de colunas:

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

**Operadores Suportados:**

| Operador | Descrição | Exemplo |
|----------|-------------|---------|
| `$eq` | Igual a | `{ status: { $eq: 'active' } }` |
| `$ne` | Diferente de | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Maior que | `{ age: { $gt: 18 } }` |
| `$gte` | Maior ou igual a | `{ age: { $gte: 18 } }` |
| `$lt` | Menor que | `{ price: { $lt: 100 } }` |
| `$lte` | Menor ou igual a | `{ price: { $lte: 100 } }` |
| `$in` | Valor no array | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Valor fora do array | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | Padrão SQL LIKE | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | LIKE insensível a maiúsculas/minúsculas (todos os dialetos) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Contém substring | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | Começa com | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | Termina com | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Valor dentro do intervalo | `{ price: { $between: [10, 100] } }` |
| `$isNull` | É NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | Não é NULL | `{ email: { $isNotNull: true } }` |
| `$or` | OU lógico | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | E lógico | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="Semântica de NULL do MongoDB"}
`$ne` e `$nin` seguem a semântica do MongoDB: linhas onde a coluna é `NULL`
**correspondem**. O Kysera compila esses operadores para `(col <> ? OR col IS NULL)` e
`(col NOT IN (...) OR col IS NULL)` — `<>` / `NOT IN` em SQL puro descartaria
linhas NULL silenciosamente. Para também excluir NULLs, adicione `null` à lista
(`$nin: [x, null]`) ou combine com `$isNotNull: true`. Simetricamente,
`$in: [x, null]` corresponde a linhas NULL, e `$ne: null` compila para `IS NOT NULL`.
:::

**Exemplos:**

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

**Tratamento de Nulos:**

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

**Combinando Operadores:**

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

### Paginação {#pagination}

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

### Suporte a Transações {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Cria múltiplos repositórios de uma só vez para suporte a transações. Este auxiliar fornece um padrão limpo para gerenciar múltiplos repositórios com um executor compartilhado.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Exemplo {#example}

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

Cria um contêiner de plugins (gerenciador de repositórios) com suporte a plugins. Apesar do nome, `createORM` não é um ORM tradicional — é um contêiner leve de plugins que gerencia repositórios e fornece execução unificada de plugins via `@kysera/executor`.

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

:::note{title="Tipo declarado vs. tipo em tempo de execução"}
`PluginOrm.executor` (e o executor passado para as factories de repositório) é
declarado como um `Kysely<DB>` simples para que código existente tipado com Kysely o aceite sem
casts. Em tempo de execução, ele é o executor com suporte a plugins criado por
`createExecutor()` — use `isKyseraExecutor()` / `getPlugins()` de
`@kysera/executor` para inspecioná-lo.
:::

**Parâmetros:**

- `db` - Instância de banco de dados Kysely ou KyseraExecutor (se um executor for passado, seus plugins são usados)
- `plugins` - Array opcional de plugins a aplicar (mesclado com os plugins do executor se um executor for passado)

**Retorna:** `Promise<PluginOrm<DB>>` - Contêiner de plugins com executor e factory de repositórios

**O que é createORM?**

`createORM` é um **contêiner de plugins** e **gerenciador de repositórios**, não um ORM tradicional. Ele fornece:

- Inicialização e gerenciamento do ciclo de vida de plugins
- Interceptação unificada de consultas entre repositórios
- Factory de repositórios com extensões de plugins
- Suporte a transações tanto para o padrão Repository quanto para o padrão DAL

**Como funciona:**

1. Cria um executor com suporte a plugins usando `createExecutor(db, plugins)` de `@kysera/executor`
2. Os plugins são validados, suas dependências são resolvidas e eles são inicializados
3. Os interceptadores de consulta (`interceptQuery`) são aplicados automaticamente via função `applyPlugins`
4. As extensões de repositório (`extendRepository`) adicionam métodos customizados durante `createRepository`
5. Fornece `createContext()` para integração com DAL e `transaction()` para padrões CQRS-lite

### Exemplo Básico {#basic-example}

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

### Padrão CQRS-lite: Repository + DAL {#cqrs-lite-pattern-repository--dal}

Combine Repository (para escritas com validação) e DAL (para leituras complexas) na mesma transação:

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

### Avançado: Padrão de Executor Compartilhado {#advanced-shared-executor-pattern}

Para controle máximo e reutilização, crie um executor primeiro e compartilhe-o entre os padrões Repository e DAL:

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

**Benefícios do executor compartilhado:**

- Fonte única da verdade para configuração de plugins
- Interceptadores de consulta funcionam de forma consistente tanto no Repository quanto no DAL
- Melhor desempenho (plugins inicializados uma única vez)
- Testes mais fáceis (mocke o executor uma única vez)

## Adaptadores de Validação {#validation-adapters}

O Kysera Repository suporta múltiplas bibliotecas de validação por meio de adaptadores. Isso elimina o aprisionamento tecnológico (vendor lock-in) e permite escolher sua biblioteca de validação preferida.

### Interface ValidationSchema {#validationschema-interface}

Todos os adaptadores implementam esta interface unificada:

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

Sem validação em tempo de execução — apenas type casting. Use quando você confia nas suas fontes de dados.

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

Crie seu próprio adaptador de validação a partir de uma função `validate` simples:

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

Função auxiliar simplificada para criar um único repositório com plugins. Este é um wrapper de conveniência em torno de `createORM`.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Exemplo Básico {#basic-example-1}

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

**Quando usar:**

- Configuração simples de um único repositório com plugins
- Você não precisa de integração com DAL
- Você quer o mínimo de boilerplate

**Use `createORM()` em vez disso quando:**

- Estiver criando múltiplos repositórios com plugins compartilhados
- Precisar de integração com DAL (`createContext`, `transaction`)
- Quiser suporte ao padrão CQRS-lite
## ContextAwareRepository {#contextawarerepository}

Classe base abstrata para repositórios que precisam de tratamento limpo de transações por meio da troca de executor.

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

### Exemplo de uso {#example-usage}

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

**Benefícios:**

- API limpa: sem parâmetro `executor` em cada método
- Tipagem segura: `withExecutor()` retorna o mesmo tipo de repositório com todos os métodos
- Preserva a instância: propriedades e métodos personalizados são preservados

## Helpers de Upsert {#upsert-helpers}

`upsert` e `upsertMany` emitem `INSERT ... ON CONFLICT (...) DO UPDATE` no PostgreSQL e no SQLite. Use uma chave primária ou uma restrição única como alvo de conflito. A opção `returning: true` exige uma versão de banco de dados que dê suporte a `RETURNING`.

O `ON DUPLICATE KEY UPDATE` do MySQL pode corresponder a qualquer índice único. Ele não consegue expressar o alvo de conflito explícito que esses helpers exigem. Não use nenhum dos dois helpers com MySQL ou SQL Server. Se sua aplicação MySQL aceitar deliberadamente qualquer chave única correspondente, use `onDuplicateKeyUpdate()` do Kysely diretamente.

### upsert {#upsert}

Passe uma instância ou transação do Kysely, o nome da tabela, uma linha e um conjunto de opções. As colunas de entrada usam o tipo `Insertable` do Kysely. O resultado usa `Selectable`, de modo que colunas geradas têm seus tipos de leitura do banco de dados.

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

| Opção | Comportamento |
| --- | --- |
| `conflictColumns` | Array obrigatório de nomes de colunas, formando uma chave composta se necessário. |
| `updateColumns` | Forneça uma lista não vazia para limitar as atualizações. Por padrão, todas as colunas fornecidas, exceto as colunas de conflito, são atualizadas. |
| `returning` | O padrão é `false`, que resolve para `undefined`. Passe `true` para solicitar a linha inserida ou atualizada. |

### upsertMany {#upsertmany}

Passe um array de linhas com o mesmo formato. Por padrão, a primeira linha determina quais colunas são atualizadas, excluindo o alvo de conflito. Cada atualização lê seus valores da linha `excluded` correspondente. Use `updateColumns` para especificar explicitamente uma lista compartilhada.

| Opções | Tipo de retorno | Entrada vazia |
| --- | --- | --- |
| `returning` omitido ou `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Exemplos de Upsert {#upsert-examples}

Este exemplo pressupõe uma restrição única em `users.email`.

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

Use uma chave única em `where` e forneça os status atual e de destino exigidos. O `UPDATE` condicional se aplica apenas às linhas no estado esperado. Um `where` amplo pode alterar várias linhas mesmo que o helper retorne apenas uma.

Por padrão, o helper usa `UPDATE ... RETURNING`. Um resultado `null` significa que nenhuma linha foi retornada. A chave pode estar ausente ou seu status já pode ter mudado. No Kysera 0.10.7, `returning: false` verifica primeiro a contagem de linhas afetadas. Se a atualização não alterou nenhuma linha, o helper retorna `null` sem fazer uma leitura. Caso contrário, ele lê a linha pela mesma chave e status de destino. O status de destino tem precedência sobre um campo conflitante em `additionalUpdates`. Outra alteração pode ocorrer entre essas instruções. Use uma transação quando o estado retornado e as operações subsequentes precisarem ser consistentes.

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

A tabela abaixo usa uma chave primária em `id`. Tentar novamente a mesma reivindicação contra uma linha que já está em `processing` não consegue vencer a atualização condicional.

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

Isso protege uma transição de estado no banco de dados. Para uma operação externa, como o envio de um pagamento, use também uma chave de idempotência ou uma outbox transacional.

## TableOperations {#tableoperations}

Interface de baixo nível para operações de banco de dados. Usada internamente por `createBaseRepository`, mas pode ser usada diretamente para implementações personalizadas de repositório.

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

**Suporte a schemas:**

Quando `options.schema` é fornecido, todas as consultas têm automaticamente o escopo definido para esse schema do PostgreSQL usando `.withSchema()` do Kysely:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Exemplo: Repositório personalizado {#example-custom-repository}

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

### Exemplo: Multi-tenant com Schema {#example-multi-tenant-with-schema}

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

## Interface BaseRepository {#baserepository-interface}

A interface principal de repositório que todos os repositórios implementam:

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

## Integração de plugins {#plugin-integration}

### Tipos de plugin {#plugin-types}

Plugins podem fornecer dois tipos de funcionalidade:

1. **Interceptadores de consulta** (`interceptQuery`) - Modificam consultas antes da execução
   - Exemplos: filtragem de soft-delete, políticas de RLS
   - Funcionam com os padrões Repository e DAL
   - Aplicados automaticamente pelo executor com suporte a plugins

2. **Extensões de repositório** (`extendRepository`) - Adicionam métodos aos repositórios
   - Exemplos: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Funcionam apenas com o padrão Repository
   - Aplicadas por `createORM` durante a criação do repositório

### Fluxo de execução de plugins {#plugin-execution-flow}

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

### Trabalhando com o Executor {#working-with-executor}

Você pode acessar o executor subjacente a partir do gerenciador de repositórios:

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

### Propagação de plugins em transações {#transaction-plugin-propagation}

Os plugins são propagados automaticamente através das transações:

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

## Tipos de chave primária {#primary-key-types}

O Kysera Repository dá suporte a várias configurações de chave primária:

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

### Trabalhando com chaves compostas {#working-with-composite-keys}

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

Extrai o valor da chave primária de uma linha ou entidade — um escalar para chaves de coluna única, um objeto para chaves compostas:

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

## Segurança de colunas dinâmicas {#dynamic-column-safety}

Métodos de repositório que aceitam nomes de colunas dinâmicos (condições de `find`, strings de `orderBy`, `selectWhere`, …) os validam antes que cheguem ao SQL. A superfície de proteção é exportada para uso em código de consulta personalizado:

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

`ColumnValidationOptions` é `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }` — a validação vem ativada por padrão e tem custo baixo o suficiente para permanecer ativa em produção. Valores dinâmicos de `orderBy` que não são identificadores simples (por exemplo, `'name desc'`) lançam um erro em vez de serem enviados ao banco de dados, o que também captura o modo de falha do SQLite em que esse valor seria tratado como uma string literal.

## Padrão CQRS-lite {#cqrs-lite-pattern}

Use `orm.createContext()` e `orm.transaction()` para combinar os padrões Repository (escritas com validação) e DAL (leituras complexas):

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

**Benefícios:**

- Repository para CRUD com validação e segurança de tipos
- DAL para consultas complexas com total flexibilidade do Kysely
- Plugins compartilhados entre ambos os padrões (soft-delete, RLS etc.)
- Transação única para consistência

## Controle de validação {#validation-control}

A validação de repositórios é controlada **por repositório** por meio de opções de configuração — variáveis de ambiente nunca alteram o comportamento de repositórios criados por factory:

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

- A **validação de entrada** (`create`, `update` e variantes em lote) passa por `schemas.create` / `schemas.update`, a menos que `validationStrategy: 'none'` seja definido.
- A **validação de saída** reanalisa as linhas mapeadas com `schemas.entity` apenas quando `validateDbResults` é `true`. Seu padrão é derivado de `NODE_ENV` no momento da criação do repositório (`'development'` → ativada, qualquer outro valor → desativada).

A variável de ambiente `KYSERA_VALIDATION_MODE` afeta **apenas** os helpers independentes `shouldValidate()` e `createValidator().validateConditional()` — ela nunca é consultada por repositórios criados por factory:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Suporte a bancos de dados {#database-support}

| Recurso        | PostgreSQL     | MySQL                         | SQLite         |
| -------------- | -------------- | ----------------------------- | -------------- |
| RETURNING      | Nativo         | Emulado (insert + refetch)    | Nativo         |
| Bulk Insert    | Consulta única | Linha a linha em transação    | Consulta única |
| Chaves Compostas | ✓            | ✓                             | ✓              |
| UUID           | ✓              | ✓                             | ✓              |
| Paginação      | LIMIT/OFFSET   | LIMIT/OFFSET                  | LIMIT/OFFSET   |

**Notas:**

- Para inserções e atualizações comuns de repositório no MySQL, o Kysera busca novamente os registros pela chave primária (usando `insertId` para chaves de autoincremento). Esse comportamento não se aplica aos [helpers de upsert](#upsert-helpers) nem a `atomicStatusTransition`.
- Inserções em lote no MySQL são executadas linha a linha dentro de uma transação automática e são revertidas como um todo em caso de falha — veja o [comportamento de `bulkCreate`](#batch-operations).
- `'mssql'` é aceito como um valor de `DialectConfig`, mas as operações de repositório não contêm caminhos de código específicos para MSSQL (em particular, nenhum tratamento da cláusula OUTPUT).
- `paginate()` e `paginateCursor()` sempre emitem `ORDER BY`, usando como padrão para `orderBy` a primeira coluna da chave primária quando não informado. `find({ limit, offset })` não adiciona ordenação padrão — passe `orderBy` ou `sort` para obter páginas determinísticas.
- Valores booleanos são retornados como o driver os fornece (por exemplo, `1`/`0` no MySQL e no SQLite) — o Kysera não realiza normalização; converta em `mapRow` se sua entidade usar `boolean`.
- Todos os bancos de dados dão suporte a chaves primárias compostas.

Veja [Factory](/pt-br/docs/api/repository/factory), [Validação](/pt-br/docs/api/repository/validation) e [Tipos](/pt-br/docs/api/repository/types) para mais detalhes.
