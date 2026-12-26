---
title: "Tipos"
description: "Definições de tipos para @kysera/repository"
slug: "/pt-br/docs/api/repository/types"
locale: "pt-br"
canonicalId: "api/repository/types"
canonicalSha256: "0927928b0c250422"
---

# Tipos {#types}

Definições de tipos para o pacote de repositórios.

## Tipos principais {#core-types}

### Executor {#executor}

Alias de `AnyExecutor` de `@kysera/core`: uma instância bruta do Kysely, uma
transação ou um `KyseraExecutor` com suporte a plugins (um proxy `Kysely` que carrega o
marcador de executor de `@kysera/executor`).

```typescript
type Executor<DB> = AnyExecutor<DB>
// = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

### Repository {#repository}

Interface completa de repositório com todos os métodos.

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

## Tipos de chave primária {#primary-key-types}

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

## Opções de consulta {#query-options}

A filtragem, a ordenação e a seleção de colunas usam o tipo exportado `FindOptions`
(e seus companheiros `SortSpec`, `WhereClause` e `FindResult`) — consulte
[Operadores de consulta](/pt-br/docs/api/repository/operators#findoptions-interface) para obter a
referência completa de operadores:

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

:::note{title="Os formatos de paginação não são exportados"}
Não existe um tipo `QueryOptions`, e nomes como `PaginateOptions` ou
`PaginatedItems` não podem ser importados de `@kysera/repository`. Os formatos de opções e
resultados de `paginate()` / `paginateCursor()` são declarados inline
nas assinaturas dos métodos de `BaseRepository` mostradas acima.
:::

## Utilitários de tipo {#type-utilities}

### Unwrap Generated {#unwrap-generated}

Remove o wrapper `Generated<>` dos tipos.

```typescript
type Unwrap<T> = T extends Generated<infer U> ? U : T
```

### Tipo de domínio {#domain-type}

Converte um tipo de tabela em um tipo de domínio.

```typescript
type DomainType<Table> = {
  [K in keyof Table]: Unwrap<Table[K]>
}
```

### Tipo de entidade {#entity-type}

Alias para o `Selectable` do Kysely.

```typescript
type EntityType<Table> = Selectable<Table>
```

### Tipos de entrada {#input-types}

```typescript
// Create input (omit generated fields)
type CreateInput<Table> = {
  [K in keyof Table as Table[K] extends Generated<unknown> ? never : K]: Table[K]
}

// Update input (partial create)
type UpdateInput<Table> = Partial<CreateInput<Table>>
```

### Utilitários de tabela {#table-utilities}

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

### Manipulador de transação {#transaction-handler}

```typescript
type TransactionHandler<DB, R> = (trx: Transaction<DB>) => Promise<R>
```

### Auxiliar de pacote de repositórios {#repository-bundle-helper}

Extrai o tipo do pacote de repositórios a partir de um resultado de `createRepositoriesFactory`:

```typescript
type RepositoriesFromFactory<T extends (...args: never[]) => unknown> = ReturnType<T>

// type Repositories = RepositoriesFromFactory<typeof createRepositories>
```

## Funções auxiliares {#helper-functions}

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

## Tipos de plugin {#plugin-types}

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

## Exemplos de uso {#usage-examples}

### Repositório com segurança de tipos {#type-safe-repository}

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
