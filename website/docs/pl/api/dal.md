---
title: "@kysera/dal"
description: "Dokumentacja API funkcjonalnej warstwy dostępu do danych"
slug: "/pl/docs/api/dal"
locale: "pl"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Funkcjonalna warstwa dostępu do danych (Functional Data Access Layer) dla Kysera — funkcje zapytań, przekazywanie kontekstu, obsługa wtyczek oraz narzędzia do kompozycji.

## Instalacja {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Przegląd {#overview}

**Zależności:** `@kysera/core`, `@kysera/executor` (peer: kysely >=0.29.0)

`@kysera/dal` zapewnia funkcjonalne podejście do dostępu do bazy danych jako alternatywę dla tradycyjnego wzorca repozytorium. Zamiast klas i metod piszesz **funkcje zapytań**, które łatwo komponować, są bezpieczne typowo i proste do testowania.

:::info
Przekaż egzekutor Kysera, aby współdzielić interceptory zapytań, takie jak filtry soft-delete oraz polityki RLS. Wstrzykiwanie znaczników czasu i logowanie audytowe są rozszerzeniami repozytorium. Bezpośrednie zapisy w warstwie DAL wymagają własnej obsługi tych mechanizmów.
:::

## Kluczowe funkcje {#key-features}

- **Funkcje zapytań** — czyste funkcje zamiast metod repozytorium
- **Wnioskowanie typów** — typy zwracane są automatycznie wnioskowane na podstawie zapytań
- **Przekazywanie kontekstu** — jawny kontekst bazy danych (bez kontenerów wstrzykiwania zależności)
- **Obsługa wtyczek** — automatyczne przechwytywanie przez wtyczki dzięki integracji z `@kysera/executor`
- **Obsługa transakcji** — pełnoprawna obsługa transakcji z automatyczną propagacją wtyczek
- **Narzędzia do kompozycji** — łączenie zapytań za pomocą `compose`, `chain`, `parallel`, `conditional`, `mapResult`
- **Minimalne zależności** — zależności uruchomieniowe wyłącznie od `@kysera/core` i `@kysera/executor` (peer: Kysely)
- **Pełne typowanie** — kompletne wsparcie dla TypeScript z włączonym trybem strict

## Szybki start {#quick-start}

### Podstawowe użycie (bez wtyczek) {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### Z wtyczkami (przez KyseraExecutor) {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## Podstawowe pojęcia {#core-concepts}

### Funkcje zapytań {#query-functions}

Funkcje zapytań stanowią podstawowe elementy budulcowe funkcjonalnej warstwy DAL. Przyjmują kontekst bazy danych oraz argumenty i zwracają obiekt Promise z wynikiem:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**Wnioskowanie typu zwracanego:** TypeScript automatycznie wnioskuje typ zwracany na podstawie zapytania:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Kontekst bazy danych {#database-context}

Obiekt `DbContext` opakowuje instancję Kysely, Transaction lub KyseraExecutor, dostarczając metadane o kontekście wykonania:

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### Transakcje {#transactions}

`withTransaction()` zachowuje aktywny łańcuch egzekutora, metadane wtyczek oraz schemat. Wyłączony interceptor pozostaje wyłączony. Przekazuj kontekst z wywołania zwrotnego do każdego zapytania należącego do transakcji. W przypadku łączenia z repozytorium użyj [ponownego powiązania z transakcją](/pl/docs/core-concepts/transactions).

Wykonuj wiele zapytań atomowo w ramach jednej transakcji:

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**Propagacja wtyczek w transakcjach:** Podczas korzystania z `KyseraExecutor` wtyczki są automatycznie propagowane do kontekstów transakcji:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Narzędzia do kompozycji {#composition-utilities}

### compose {#compose}

Sekwencyjnie komponuje dwa zapytania:

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

Łączy wiele transformacji w łańcuch:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Wykonuje wiele zapytań współbieżnie:

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

Wykonuje zapytanie warunkowo:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Przekształca wyniki tablicowe:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## Dokumentacja API {#api-reference}

### Zarządzanie kontekstem {#context-management}

#### createContext {#createcontext}

Tworzy kontekst bazy danych z dowolnej instancji bazy danych.

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**Parametry:**

- `db` - Instancja bazy danych (Kysely, Transaction, KyseraExecutor lub KyseraTransaction)
- `options` - Opcjonalny obiekt konfiguracyjny lub wartość logiczna (wartość logiczna dla zachowania wstecznej kompatybilności z `isTransaction`)

**Zwraca:** `DbContext<DB>` z następującymi właściwościami:

- `db` - Instancja bazy danych (opakowana schematem, jeśli został określony)
- `isTransaction` - Wartość logiczna wskazująca, czy kontekst znajduje się w transakcji
- `schema` - Schemat PostgreSQL (jeśli został określony)

**Uwagi:**

- Obsługuje surowe instancje Kysely oraz świadome wtyczek obiekty KyseraExecutor
- Podczas używania KyseraExecutor wtyczki są automatycznie zachowywane w kontekście
- Stan transakcji jest wykrywany za pomocą właściwości `isTransaction` na instancji bazy danych
- Kontekst jest niemutowalny — wszelkie modyfikacje zwracają nowy kontekst
- Gdy `schema` jest określony, instancja db jest opakowywana wywołaniem `.withSchema(schema)`

**Integracja z @kysera/executor:**

Gdy przekażesz `KyseraExecutor` do `createContext()`, interceptory wtyczek egzekutora są automatycznie dostępne dla wszystkich zapytań korzystających z tego kontekstu. Pozwala to zapytaniom DAL korzystać z automatycznego filtrowania (soft-delete, RLS) bez dodatkowej konfiguracji.

**Przykład:**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

Wygodna funkcja do tworzenia kontekstu ograniczonego do określonego schematu.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Parametry:**

- `db` - Instancja bazy danych lub egzekutora (nie transakcje — w ich przypadku użyj `createContext`)
- `schema` - Nazwa schematu PostgreSQL, do którego mają być ograniczone wszystkie zapytania

**Zwraca:** `DbContext<DB>` z zastosowanym schematem

**Uwagi:**

- Prostsze API niż `createContext`, gdy potrzebny jest wyłącznie schemat
- Nie akceptuje `Transaction<DB>` ani `KyseraTransaction<DB>` (tylko na najwyższym poziomie)
- Wewnętrznie wywołuje `createContext(db, { schema })`

**Przypadki użycia:**

1. **Aplikacje multi-tenant (wzorzec schema-per-tenant):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Separacja domen:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Wykonuje funkcję z kontekstem bazy danych.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Tworzy kontekst bez transakcji. Obsługuje zarówno instancje Kysely, jak i KyseraExecutor.

**Przykład:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Sprawdza, czy kontekst znajduje się wewnątrz transakcji.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Przykład:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Normalizuje dowolne akceptowane dane wejściowe do obiektu `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Zwraca przekazany argument bez zmian, jeśli jest już obiektem `DbContext` (wykrywanym przez `isDbContext()`); w przeciwnym razie opakowuje go za pomocą `createContext()`. Jest to ten sam normalizator, którego wbudowane narzędzia do kompozycji (`compose`, `chain`, `parallel`, ...) używają wewnętrznie — sięgnij po niego podczas pisania własnych kombinatorów, aby akceptowały kontekst lub surową instancję bazy danych zamiennie:

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### Tworzenie zapytań {#query-creation}

#### createQuery {#createquery}

Tworzy typowaną funkcję zapytania.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Funkcje zapytań są podstawowymi elementami budulcowymi funkcjonalnej warstwy DAL. Otrzymują kontekst bazy danych oraz argumenty i zwracają obiekt Promise. Typ wyniku jest automatycznie wnioskowany z zapytania. Obsługuje surowe instancje Kysely oraz świadome wtyczek obiekty KyseraExecutor.

**Przykład:**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

Tworzy funkcję zapytania, która wymaga transakcji.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Rzuca błąd w przypadku wywołania poza kontekstem transakcji.

**Przykład:**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

Wykonuje funkcję w ramach transakcji.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Parametry:**

- `db` - Instancja bazy danych (Kysely lub KyseraExecutor) lub istniejący `DbContext` (przekaż kontekst, aby zachować jego schemat i umożliwić zagnieżdżanie punktów zapisu)
- `fn` - Funkcja do wykonania w kontekście transakcji
- `options` - Opcjonalne opcje transakcji (poziom izolacji, logger, obsługa błędów wycofywania — zobacz poniżej)

**Zwraca:** `Promise<T>` - Wynik funkcji

**Uwagi:**

- Jeśli baza danych jest instancją `KyseraExecutor`, wtyczki są automatycznie propagowane do kontekstu transakcji za pomocą `wrapTransaction()`
- W przypadku zwykłych instancji Kysely tworzy standardową transakcję Kysely bez wtyczek
- Funkcja otrzymuje `DbContext<DB>` z `isTransaction: true`
- Przestrzega semantyki transakcji Kysely (automatyczne zatwierdzenie przy powodzeniu, automatyczne wycofanie przy błędzie)
- Przekazanie istniejącego `DbContext` (np. z `createSchemaContext`) zachowuje jego schemat w kontekście transakcji

**Zagnieżdżone transakcje (punkty zapisu):**

`withTransaction()` obsługuje zagnieżdżanie. Wywołana wewnątrz istniejącej transakcji nie otwiera nowej transakcji najwyższego poziomu — zamiast tego automatycznie tworzy punkt zapisu (`SAVEPOINT kysera_sp_N`; `SAVE TRANSACTION` w MSSQL). W przypadku powodzenia punkt zapisu jest zwalniany; jeśli zagnieżdżona funkcja rzuci wyjątek, wycofywany jest wyłącznie punkt zapisu, a zewnętrzna transakcja pozostaje nienaruszona:

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

**Nie** wywołuj `ctx.db.transaction().execute()` wewnątrz transakcji, aby uzyskać punkt zapisu — powoduje to próbę utworzenia zagnieżdżonej transakcji najwyższego poziomu, co Kysely 0.29 odrzuca. Zamiast tego użyj zagnieżdżonych wywołań `withTransaction()`.

**Opcje transakcji:**

Parametr `options` pozwala określić poziom izolacji:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Uwaga:** Opcja `isolationLevel` jest przekazywana do Kysely, ale może nie być obsługiwana przez wszystkie sterowniki baz danych. Sprawdź dokumentację swojej bazy danych oraz sterownika pod kątem obsługi poziomów izolacji.

**Przykład:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**Z KyseraExecutor (propagacja wtyczek):**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### Narzędzia do kompozycji {#composition-utilities-1}

#### compose {#compose-1}

Sekwencyjnie komponuje dwie funkcje zapytań. Wynik pierwszego zapytania jest przekazywany do drugiego.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Przykład:**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

Łączy w łańcuch wiele operacji na wyniku zapytania.

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

Potrzebujesz więcej niż 7 transformacji? Połącz łańcuchowo zapytanie już połączone w łańcuch: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Przykład:**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

Wykonuje wiele zapytań równolegle. Wszystkie zapytania otrzymują te same argumenty i są wykonywane współbieżnie.

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**Przykład:**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

Wykonuje zapytanie warunkowo.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Przykład:**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

Mapuje wyniki zapytania.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Przykład:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## Typy TypeScript {#typescript-types}

### DbContext {#dbcontext}

Kontekst bazy danych dla funkcji zapytań. Obsługuje zarówno surowe instancje Kysely, jak i obsługujący wtyczki KyseraExecutor.

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="Zawsze twórz konteksty za pomocą API"}
`DbContext` zawiera właściwość znacznika `[DB_CONTEXT_SYMBOL]: true`. Ręcznie utworzone literały obiektów, takie jak `{ db, isTransaction: false }`, nie mają tego znacznika i nie przechodzą sprawdzenia `isDbContext()` — funkcje DAL potraktują je jak surowe instancje bazy danych (tracąc między innymi zachowanie schematu). Zawsze twórz konteksty za pomocą `createContext()`, `createSchemaContext()` lub `toContext()`.
:::

**Właściwość Schema:**

Gdy właściwość `schema` jest ustawiona, wszystkie zapytania wykonywane przez `ctx.db` używają określonego schematu PostgreSQL zamiast domyślnego (zazwyczaj 'public'). Schemat jest nakładany za pomocą metody `.withSchema()` z Kysely.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Sygnatura funkcji zapytania. Funkcja zapytania przyjmuje kontekst bazy danych lub dowolną instancję bazy danych oraz argumenty, zwracając obiekt Promise z wynikiem.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Opcje wykonywania transakcji.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Uwaga:** Opcja `isolationLevel` dotyczy wyłącznie transakcji najwyższego poziomu — jest ustawiana przez metodę `transactionBuilder.setIsolationLevel()` z Kysely przed rozpoczęciem transakcji. W zagnieżdżonych wywołaniach (savepoint) jest ignorowana, a wsparcie sterowników bywa różne; sprawdź w dokumentacji swojej bazy danych i sterownika obsługę poziomów izolacji.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Rozszerzone opcje transakcji z obsługą loggera i obsługą błędów wycofywania (rollback).

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**Przykłady:**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

Błąd zgłaszany, gdy zapytanie transakcyjne jest wykonywane poza kontekstem transakcji.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Dziedziczy po `DatabaseError` z `@kysera/core`, zapewniając spójną hierarchię błędów — zawiera `code: 'DB_TRANSACTION_FAILED'` i obsługuje `.toJSON()`.

**Domyślny komunikat:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Kiedy jest zgłaszany:** Przez zapytania utworzone za pomocą `createTransactionalQuery()`, gdy zostaną wywołane poza transakcją.

**Przykład:**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### Narzędzia do wnioskowania typów {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

Typ wyniku dla równoległego wykonywania zapytań.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Uwaga:** Typ ma 3 parametry typu: `DB` (schemat bazy danych), `TArgs` (argumenty zapytania) oraz `T` (obiekt zapytań).

### Zaawansowane symbole i narzędzia {#advanced-symbols-and-utilities}

Dla zaawansowanych przypadków użycia (testowanie, niestandardowe wykrywanie kontekstu, debugowanie) DAL eksportuje wewnętrzne symbole:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Eksportowane symbole:**

- **`DB_CONTEXT_SYMBOL`** - Symbol służący do identyfikacji obiektów `DbContext`. Sprawdzenie, czy obiekt jest kontekstem: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - Symbol znacznika ustawiany na instancjach bazy danych podczas `withTransaction()`. Służy do wykrywania zagnieżdżonych transakcji.
- **`SAVEPOINT_COUNTER_SYMBOL`** - Symbol odzwierciedlający ostatni identyfikator savepointu nadany dla instancji bazy danych. Sam licznik jest globalny dla procesu i monotoniczny — nazwy savepointów (`kysera_sp_N`) są unikalne w obrębie całego procesu, a nie numerowane `1..n` dla każdej transakcji. Gwarantuje to brak kolizji nazw nawet wtedy, gdy używane są instancje pochodne (`withSchema()`, ponowne opakowania executora).

**Strażnik typu (Type Guard):**

- **`isDbContext<DB>(obj)`** - Strażnik typu zwracający `true`, jeśli `obj` jest prawidłowym obiektem `DbContext`

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="Symbole wewnętrzne"}
Symbole te są eksportowane na potrzeby zaawansowanych przypadków użycia, ale są uznawane za wewnętrzne API. Używaj ich tylko wtedy, gdy to konieczne (np. podczas testowania, debugowania lub niestandardowego zarządzania kontekstem). Wartości symboli mogą ulegać zmianie między wersjami.
:::

### Reeksportowane typy executora {#re-exported-executor-types}

Dla wygody pakiet `@kysera/dal` reeksportuje typy z `@kysera/executor`:

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**Reeksportowane typy:**

- **`Plugin`** - Interfejs wtyczki do tworzenia własnych wtyczek
- **`KyseraExecutor<DB>`** - Typ wrappera Kysely obsługującego wtyczki
- **`KyseraTransaction<DB>`** - Typ wrappera Transaction obsługującego wtyczki
- **`AnyKyseraExecutor<DB>`** - Unia typów KyseraExecutor lub KyseraTransaction
- **`QueryBuilderContext`** - Kontekst przekazywany do hooków `interceptQuery`
- **`ExecutorConfig`** - Konfiguracja tworzenia executora
- **`KyseraExecutorMarker<DB>`** - Interfejs znacznika do identyfikacji executorów
- **`PluginValidationDetails`** - Szczegóły błędów walidacji wtyczek
- **`PluginValidationErrorType`** - Typ błędu walidacji wtyczki

**Reeksportowane klasy:**

- **`PluginValidationError`** - Błąd zgłaszany, gdy walidacja wtyczki zakończy się niepowodzeniem

:::note{title="Funkcje executora nie są reeksportowane"}
Funkcje takie jak `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()` oraz `wrapTransaction()` **nie** są reeksportowane z `@kysera/dal`. Importuj je bezpośrednio z `@kysera/executor`:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Funkcje związane ze schematem (natywne dla DAL):**

- **`createSchemaContext()`** - Tworzy kontekst przypisany do schematu (zobacz wyżej)
- **`CreateContextOptions`** - Interfejs opcji z właściwością `schema`

Zobacz [dokumentację @kysera/executor](/pl/docs/api/executor), aby uzyskać pełne informacje o typach i funkcjach executora.

### Zachowywanie schematu w transakcjach {#schema-preservation-in-transactions}

Podczas używania `withTransaction()` z kontekstem z ustawionym schematem przekaż **sam kontekst** (a nie `ctx.db`), dzięki czemu schemat zostanie automatycznie zachowany:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Jak to działa:**

1. `withTransaction()` sprawdza swój pierwszy argument za pomocą `isDbContext()` — tylko prawdziwy obiekt `DbContext` (posiadający znacznik `DB_CONTEXT_SYMBOL`) udostępnia `schema` rodzica
2. Transakcja jest opakowywana za pomocą `.withSchema()` z użyciem schematu rodzica
3. Wynikowy kontekst ma ustawione zarówno `isTransaction: true`, jak i `schema`
4. Zagnieżdżone savepointy również zachowują schemat

:::caution{title="Przekaż kontekst, a nie ctx.db"}
Jeśli zamiast kontekstu przekażesz `ctx.db` (lub surowy executor), `isDbContext()` zwróci `false`, a `txCtx.schema` będzie miało wartość `undefined` — gwarancja `txCtx.schema === 'tenant_123'` działa wyłącznie wtedy, gdy do `withTransaction()` przekazany zostanie sam obiekt `DbContext`.
:::

## Integracja z wtyczkami {#plugin-integration}

:::tip{title="Integracja z KyseraExecutor"}
**DAL płynnie integruje się z `@kysera/executor`, zapewniając obsługę wtyczek!** Gdy przekażesz `KyseraExecutor` do zapytań DAL, wtyczki przechwytujące zapytania, takie jak `@kysera/soft-delete` i `@kysera/rls`, są stosowane automatycznie.
:::

### Jak działa obsługa wtyczek {#how-plugin-support-works}

DAL integruje się z `@kysera/executor`, aby umożliwić obsługę wtyczek. Integracja wykorzystuje dwa mechanizmy systemu wtyczek:

1. **`interceptQuery`** - Modyfikuje konstruktory zapytań (dodaje klauzule WHERE, filtry, polityki) - **✅ W pełni obsługiwane w DAL przez KyseraExecutor**
2. **`extendRepository`** - Dodaje metody do repozytoriów (softDelete, restore itp.) - **⚠️ Tylko repozytoria (nie dotyczy DAL)**

### Używanie wtyczek z DAL {#using-plugins-with-dal}

Aby używać wtyczek z DAL, utwórz `KyseraExecutor` ze swoimi wtyczkami i przekaż go do funkcji zapytań:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**Co zyskujesz dzięki połączeniu DAL + KyseraExecutor:**

- ✅ **Przechwytywanie zapytań** (`interceptQuery`) - Automatyczne filtrowanie i polityki RLS (logowanie audytowe opiera się na `extendRepository` i nie jest stosowane na ścieżce DAL — zobacz tabelę poniżej)
- ✅ **Propagacja wtyczek w transakcjach** - Wtyczki działają automatycznie wewnątrz `withTransaction()`
- ✅ **Bezpieczeństwo typów** - Pełna obsługa TypeScript z zachowaniem schematu bazy danych
- ⚠️ **Brak rozszerzeń repozytoriów** (`extendRepository`) - Wygodne metody takie jak `repo.softDelete()` nie są dostępne

DAL otrzymuje automatyczne filtrowanie i polityki, ale bez metod pomocniczych. Jest to idealne rozwiązanie dla operacji z przewagą odczytów i złożonych zapytań, w których zależy Ci na działaniu wtyczek bez zbędnego kodu szablonowego repozytoriów.

### Macierz kompatybilności wtyczek {#plugin-compatibility-matrix}

| Wtyczka               | Repozytorium                           | DAL z KyseraExecutor               | DAL bez KyseraExecutor                       |
| --------------------- | -------------------------------------- | ---------------------------------- | -------------------------------------------- |
| `@kysera/soft-delete` | Automatyczne filtrowanie + metody      | Automatyczne filtrowanie ✅        | Wymagane ręczne filtrowanie                  |
| `@kysera/timestamps`  | Automatyczne znaczniki czasu           | Nie dotyczy (używa extendRepository) | Wymagane ręczne znaczniki czasu              |
| `@kysera/audit`       | Automatyczne logowanie + metody        | Nie dotyczy (używa extendRepository) | Wymagane ręczne logowanie                    |
| `@kysera/rls`         | Automatyczne filtrowanie + walidacja   | Automatyczne filtrowanie ✅        | Kontekst dostępny, ręczne filtrowanie        |

### Przykłady użycia wtyczek {#plugin-examples}

#### Podstawowe użycie wtyczek {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### Transakcje z propagacją wtyczek {#transactions-with-plugin-propagation}

Gdy używasz `withTransaction()` z `KyseraExecutor`, wtyczki są automatycznie propagowane do kontekstu transakcji:

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**Jak zachowywany jest kontekst transakcji**

Konstruktor transakcji najwyższego poziomu jest tworzony na podstawie przekazanej bazy danych lub kontekstu. Executor Kysera przekazuje do transakcji swoje aktywne interceptory oraz metadane. DAL oznacza go jako transakcyjny, zachowuje schemat rodzica i przekazuje go do funkcji zwrotnej (callback). Odtwarzanie łańcucha z pełnej listy skonfigurowanych wtyczek ponownie włączyłoby wyłączone interceptory. Surowa instancja Kysely nie posiada łańcucha Kysera do odziedziczenia.

### Wzorce ręcznej integracji (bez KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Jeśli nie używasz `KyseraExecutor`, nadal możesz zaimplementować zachowanie podobne do wtyczek ręcznie:

#### Miękkie usuwanie (Soft Delete) w DAL {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### Znaczniki czasu (Timestamps) w DAL {#timestamps-in-dal}

Użyj funkcji `formatTimestampForDb` z `@kysera/core`, aby uzyskać ciągi znaczników czasu zgodne z dialektem (MySQL i MSSQL odrzucają separator `T` oraz sufiks `Z` ze standardu ISO 8601):

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### Kontekst RLS w DAL {#rls-context-in-dal}

Kontekst RLS (`rlsContext`) jest dostępny w DAL, ale filtry musisz nakładać ręcznie:

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### Tworzenie middleware wielokrotnego użytku {#creating-reusable-middleware}

Aby uzyskać spójne zachowanie zbliżone do wtyczek we wszystkich zapytaniach DAL:

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## Kiedy używać DAL zamiast Repository {#when-to-use-dal-vs-repository}

| Scenariusz                                                | Repository      | DAL z KyseraExecutor | DAL bez KyseraExecutor |
| --------------------------------------------------------- | --------------- | -------------------- | ---------------------- |
| Operacje CRUD z walidacją                                 | ✅ Lepsze       | ⚠️ Ręczna walidacja  | ⚠️ Ręczna walidacja    |
| Złożone niestandardowe zapytania                          | ⚠️ Ograniczone  | ✅ Doskonałe         | ✅ Doskonałe           |
| Transakcje obejmujące wiele tabel                         | ⚠️ Rozwlekłe    | ✅ Lepsze            | ✅ Lepsze              |
| Architektura Vertical Slice                               | ⚠️ Nieoptymalne | ✅ Idealne           | ✅ Idealne             |
| Maksymalne wnioskowanie typów                             | ⚠️ Średnie      | ✅ Doskonałe         | ✅ Doskonałe           |
| Tree-shaking                                              | ⚠️ Średni       | ✅ Doskonały         | ✅ Doskonały           |
| Wtyczki przechwytujące zapytania (soft-delete, RLS)       | ✅ Natywne      | ✅ Natywne           | ❌ Ręczne              |
| Wtyczki rozszerzające repozytorium (audyt, znaczniki czasu) | ✅ Natywne    | ❌ Nieobsługiwane    | ❌ Nieobsługiwane      |
| Architektura wielodostępowa (multi-tenant) z RLS          | ✅ Natywne      | ✅ Natywne           | ⚠️ Ręczne filtrowanie  |
| Rozmiar paczki (bundle size)                              | ~12 KB          | ~7 KB                | ~7 KB                  |

## Łączenie DAL i Repository (wzorzec CQRS-lite) {#combining-dal-and-repository-cqrs-lite-pattern}

W tej samej aplikacji możesz używać obu wzorców do różnych celów. Nazywa się to **wzorcem CQRS-lite**: Repository do zapisów (Commands), a DAL do odczytów (Queries).

### Podejście 1: Współdzielony KyseraExecutor (zalecane) {#approach-1-shared-kyseraexecutor-recommended}

Użyj jednej instancji `KyseraExecutor` zarówno dla zapytań DAL, jak i wzorca Repository. Zapewnia to spójne działanie wtyczek:

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### Podejście 2: Kontekst transakcji createORM (prostsze) {#approach-2-createorm-transaction-context-simpler}

Użyj bezpośrednio kontekstu transakcji menedżera repozytoriów zarówno dla zapytań Repository, jak i DAL. Kontekst transakcji to `DbContext`, który zapytania DAL mogą przyjmować:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Współdzielony kontekst wtyczek"}
Oba podejścia zapewniają spójne działanie wtyczek w Repository i DAL:

- **Przechwytywanie zapytań** (`interceptQuery`) jest współdzielone — oba wzorce otrzymują automatyczne filtrowanie i polityki
- **Rozszerzenia repozytorium** (`extendRepository`) działają tylko w Repository — metody takie jak `softDelete()` i `restore()`
- **Kontekst transakcji** — wtyczki automatycznie propagują się do zapytań transakcyjnych w obu wzorcach
  :::

**Korzyści ze wzorca CQRS-lite:**

- ✅ **Repository do zapisów** — walidacja, metody rozszerzające (softDelete, restore, audyt)
- ✅ **DAL do złożonych odczytów** — złączenia wielu tabel, agregacje, niestandardowe zapytania
- ✅ **Współdzielone filtrowanie soft-delete** — spójne zachowanie w obu wzorcach
- ✅ **Współdzielone polityki RLS** — te same reguły bezpieczeństwa dla odczytów i zapisów
- ✅ **Spójne transakcje** — oba wzorce płynnie współpracują w tej samej transakcji
- ✅ **Kompozycja bezpieczna pod względem typów** — pełne wsparcie TypeScript we wszystkich wzorcach

## Kompletny przykład {#complete-example}

Przekaż istniejącą instancję Kysely do `createDashboard` raz podczas uruchamiania aplikacji. Dla każdego żądania dostarcz liczbowe identyfikatory użytkownika i najemcy (tenant) z warstwy uwierzytelniania. Oba zapytania korzystają z tej samej transakcji i wykluczają usunięte wiersze. Jeśli użytkownika brakuje lub nie należy on do danego najemcy, drugie zapytanie nigdy się nie wykona. Wywołaj `close` przed zniszczeniem puli połączeń z bazą danych.

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## Zobacz także {#see-also}

- [Executor API](/pl/docs/api/executor) - Dokumentacja systemu wtyczek i KyseraExecutor
- [Przewodnik Repository vs DAL](/pl/docs/guides/dal-vs-repository) - Szczegółowe porównanie i wskazówki dotyczące wyboru
- [Repository API](/pl/docs/api/repository) - Dokumentacja wzorca Repository
- [Wtyczka Soft Delete](/pl/docs/plugins/soft-delete) - Dokumentacja wtyczki miękkiego usuwania (soft delete)
- [Wtyczka RLS](/pl/docs/plugins/rls) - Dokumentacja wtyczki Row-Level Security
