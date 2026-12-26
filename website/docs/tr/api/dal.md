---
title: "@kysera/dal"
description: "Fonksiyonel Veri Erişim Katmanı API referansı"
slug: "/tr/docs/api/dal"
locale: "tr"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Kysera için Fonksiyonel Veri Erişim Katmanı - Sorgu fonksiyonları, bağlam (context) aktarımı, eklenti desteği ve bileşim (composition) yardımcı araçları.

## Kurulum {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Genel Bakış {#overview}

**Bağımlılıklar:** `@kysera/core`, `@kysera/executor` (peer: kysely >=0.29.0)

`@kysera/dal`, geleneksel repository kalıplarına alternatif olarak veritabanı erişimine fonksiyonel bir yaklaşım sunar. Sınıflar ve metotlar yerine; birleştirilebilir, tip güvenli ve test edilmesi kolay **sorgu fonksiyonları** yazarsınız.

:::info
Soft-delete filtreleri ve RLS politikaları gibi sorgu yakalayıcılarını (interceptor) paylaşmak için bir Kysera executor geçirin. Zaman damgası enjeksiyonu ve denetim günlüğü (audit logging) repository uzantılarıdır. Doğrudan DAL yazma işlemleri, bu özellikler için kendi özel ele alımlarını gerektirir.
:::

## Temel Özellikler {#key-features}

- **Sorgu Fonksiyonları** - Repository metotları yerine saf fonksiyonlar
- **Tip Çıkarımı** - Dönüş tipleri sorgulardan otomatik olarak çıkarılır
- **Bağlam Aktarımı** - Açık (explicit) veritabanı bağlamı (dependency injection konteynerleri yok)
- **Eklenti Desteği** - `@kysera/executor` entegrasyonu aracılığıyla otomatik eklenti yakalama
- **Transaction Desteği** - Otomatik eklenti yayılımı (propagation) ile birinci sınıf transaction yönetimi
- **Bileşim Yardımcı Araçları** - Sorguları `compose`, `chain`, `parallel`, `conditional`, `mapResult` ile birleştirin
- **Hafif Bağımlılıklar** - Yalnızca `@kysera/core` ve `@kysera/executor` üzerinde çalışma zamanı bağımlılıkları (peer: Kysely)
- **Tam Tip Desteği** - Strict mod etkinken eksiksiz TypeScript desteği

## Hızlı Başlangıç {#quick-start}

### Temel Kullanım (eklentiler olmadan) {#basic-usage-without-plugins}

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

### Eklentilerle Kullanım (KyseraExecutor aracılığıyla) {#with-plugins-via-kyseraexecutor}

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

## Temel Kavramlar {#core-concepts}

### Sorgu Fonksiyonları {#query-functions}

Sorgu fonksiyonları, Fonksiyonel DAL'ın yapı taşlarıdır. Bir veritabanı bağlamı ve argümanlar alır, sonucu içeren bir Promise döndürürler:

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

**Dönüş tipi çıkarımı:** TypeScript, dönüş tipini sorgunuzdan otomatik olarak çıkarır:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Veritabanı Bağlamı {#database-context}

`DbContext`, bir Kysely örneğini, bir Transaction'ı veya bir KyseraExecutor'ı sarmalayarak yürütme bağlamı hakkında üstveri (metadata) sağlar:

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

### Transaction'lar {#transactions}

`withTransaction()`, etkin executor zincirini, eklenti üstverisini ve şemayı (schema) korur. Devre dışı bırakılmış bir yakalayıcı (interceptor) devre dışı kalmaya devam eder. Transaction'a ait her sorguya geri çağırım (callback) bağlamını aktarın. Bir repository ile birlikte kullanırken [transaction yeniden bağlama](/tr/docs/core-concepts/transactions) yöntemini kullanın.

Bir transaction içinde birden fazla sorguyu atomik olarak yürütün:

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

**Transaction'larda eklenti yayılımı:** `KyseraExecutor` kullanıldığında eklentiler, transaction bağlamlarına otomatik olarak yayılır:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Bileşim Yardımcı Araçları {#composition-utilities}

### compose {#compose}

İki sorguyu sıralı olarak birleştirin:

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

Birden fazla dönüşümü zincirleyin:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Birden fazla sorguyu eşzamanlı olarak yürütün:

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

Koşullu olarak yürütün:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Dizi sonuçlarını dönüştürün:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## API Referansı {#api-reference}

### Bağlam Yönetimi {#context-management}

#### createContext {#createcontext}

Herhangi bir veritabanı örneğinden bir veritabanı bağlamı oluşturun.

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

**Parametreler:**

- `db` - Veritabanı örneği (Kysely, Transaction, KyseraExecutor veya KyseraTransaction)
- `options` - İsteğe bağlı yapılandırma nesnesi veya boolean (`isTransaction` ile geriye dönük uyumluluk için boolean)

**Dönüş Değeri:** Aşağıdaki özelliklere sahip `DbContext<DB>`:

- `db` - Veritabanı örneği (belirtilmişse şema ile sarmalanmış)
- `isTransaction` - Bağlamın bir transaction içinde olup olmadığını belirten boolean
- `schema` - PostgreSQL şeması (belirtilmişse)

**Notlar:**

- Ham Kysely örneklerini ve eklenti duyarlı KyseraExecutor'ı destekler
- KyseraExecutor kullanıldığında, eklentiler bağlamda otomatik olarak korunur
- Transaction durumu, veritabanı örneği üzerindeki `isTransaction` özelliği üzerinden algılanır
- Bağlam değişmezdir (immutable) - yapılan her değişiklik yeni bir bağlam döndürür
- `schema` belirtildiğinde, db örneği `.withSchema(schema)` ile sarmalanır

**@kysera/executor ile Entegrasyon:**

`createContext()` işlevine bir `KyseraExecutor` aktardığınızda, executor'ın eklenti yakalayıcıları bağlamı kullanan tüm sorgular için otomatik olarak kullanılabilir hale gelir. Bu, DAL sorgularının ek bir yapılandırma olmaksızın otomatik filtrelemeden (soft-delete, RLS) yararlanmasını sağlar.

**Örnek:**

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

Şema kapsamlı (schema-scoped) bir bağlam oluşturmak için kolaylık sağlayan fonksiyon.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Parametreler:**

- `db` - Veritabanı veya executor örneği (transaction'lar değil - bunlar için `createContext` kullanın)
- `schema` - Tüm sorguların kapsanacağı PostgreSQL şema adı

**Dönüş Değeri:** Şema uygulanmış `DbContext<DB>`

**Notlar:**

- Yalnızca şema gerektiğinde `createContext`'ten daha basit bir API sunar
- `Transaction<DB>` veya `KyseraTransaction<DB>` kabul etmez (yalnızca üst düzey)
- Dahili olarak `createContext(db, { schema })` çağrısı yapar

**Kullanım Senaryoları:**

1. **Çok kiracılı (multi-tenant) uygulamalar (kiracı başına şema deseni):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Etki alanı (domain) ayrımı:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Bir fonksiyonu veritabanı bağlamıyla yürütün.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Transaction olmadan bir bağlam oluşturur. Hem Kysely hem de KyseraExecutor örneklerini destekler.

**Örnek:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Bağlamın bir transaction içinde olup olmadığını kontrol edin.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Örnek:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Kabul edilen herhangi bir girdiyi `DbContext` olarak normalleştirin.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Girdi zaten bir `DbContext` ise (`isDbContext()` ile algılanır) olduğu gibi döndürür; aksi halde `createContext()` ile sarmalar. Bu, yerleşik bileşim yardımcı araçlarının (`compose`, `chain`, `parallel`, ...) dahili olarak kullandığı normalleştiricinin aynısıdır — kendi birleştiricilerinizi (combinator) yazarken bir bağlamı veya ham bir veritabanı örneğini birbirinin yerine kabul edebilmeleri için bundan yararlanın:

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

### Sorgu Oluşturma {#query-creation}

#### createQuery {#createquery}

Tiplendirilmiş bir sorgu fonksiyonu oluşturun.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Sorgu fonksiyonları Fonksiyonel DAL'ın temel yapı taşlarıdır. Bir veritabanı bağlamı ve argümanlar alır, bir Promise döndürürler. Sonuç tipi sorgudan otomatik olarak çıkarılır. Ham Kysely örneklerini ve eklenti duyarlı KyseraExecutor'ı destekler.

**Örnek:**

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

Bir transaction gerektiren sorgu fonksiyonu oluşturun.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Bir transaction bağlamı dışında çağrılırsa hata fırlatır.

**Örnek:**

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

Bir fonksiyonu bir transaction içinde yürütün.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Parametreler:**

- `db` - Veritabanı örneği (Kysely veya KyseraExecutor) veya mevcut bir `DbContext` (şemasını korumak ve savepoint iç içe geçmesini etkinleştirmek için bağlamı aktarın)
- `fn` - Transaction bağlamı içinde yürütülecek fonksiyon
- `options` - İsteğe bağlı transaction seçenekleri (yalıtım düzeyi, logger, geri alma hata yönetimi - aşağıya bakın)

**Dönüş Değeri:** `Promise<T>` - Fonksiyonun sonucu

**Notlar:**

- Veritabanı bir `KyseraExecutor` ise eklentiler, `wrapTransaction()` kullanılarak transaction bağlamına otomatik olarak yayılır
- Düz Kysely örnekleri için eklentisiz standart bir Kysely transaction'ı oluşturur
- Fonksiyon, `isTransaction: true` değerine sahip bir `DbContext<DB>` alır
- Kysely'nin transaction semantiğini izler (başarıda otomatik commit, hatada otomatik rollback)
- Mevcut bir `DbContext` (örneğin `createSchemaContext` üzerinden alınan) aktarıldığında, şeması transaction bağlamında korunur

**İç İçe Transaction'lar (Savepoint'ler):**

`withTransaction()` iç içe geçmeyi destekler. Mevcut bir transaction içinde çağrıldığında yeni bir üst düzey transaction açmaz — bunun yerine otomatik olarak bir savepoint oluşturur (`SAVEPOINT kysera_sp_N`; MSSQL üzerinde `SAVE TRANSACTION`). Başarı durumunda savepoint serbest bırakılır; iç içe fonksiyon hata fırlatırsa yalnızca savepoint geri alınır (rollback) ve dış transaction bozulmadan kalır:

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

Bir savepoint elde etmek için transaction içinde `ctx.db.transaction().execute()` **çağırmayın** — bu, Kysely 0.29'un reddettiği iç içe bir üst düzey transaction başlatmaya çalışır. Bunun yerine iç içe `withTransaction()` çağrılarını kullanın.

**Transaction Seçenekleri:**

`options` parametresi yalıtım düzeyini (isolation level) belirtmeye olanak tanır:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Not:** `isolationLevel` seçeneği Kysely'ye aktarılır ancak tüm veritabanı sürücüleri tarafından desteklenmeyebilir. Yalıtım düzeyi desteği için veritabanınızın ve sürücünüzün dokümantasyonunu kontrol edin.

**Örnek:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**KyseraExecutor ile (eklentiler yayılır):**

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

### Bileşim Yardımcı Araçları {#composition-utilities-1}

#### compose {#compose-1}

İki sorgu fonksiyonunu sıralı olarak birleştirin. İlk sorgunun sonucu ikinciye aktarılır.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Örnek:**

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

Bir sorgu sonucu üzerinde birden fazla işlemi zincirleyin.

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

7'den fazla dönüşüme mi ihtiyacınız var? Zincirlenmiş sorguyu tekrar zincirleyin: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Örnek:**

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

Birden fazla sorguyu paralel olarak yürütün. Tüm sorgular aynı argümanları alır ve eşzamanlı olarak yürütülür.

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

**Örnek:**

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

Bir sorguyu koşullu olarak yürütün.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Örnek:**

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

Sorgu sonuçları üzerinde dönüştürme (map) uygulayın.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Örnek:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## TypeScript Türleri {#typescript-types}

### DbContext {#dbcontext}

Sorgu fonksiyonları için veritabanı bağlamı. Hem ham Kysely örneklerini hem de eklenti destekli KyseraExecutor'ı destekler.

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

:::caution{title="Bağlamları her zaman API üzerinden oluşturun"}
`DbContext`, `[DB_CONTEXT_SYMBOL]: true` işaretçi özelliğini içerir. `{ db, isTransaction: false }` gibi elle oluşturulan nesne değişmezleri bu işaretçiden yoksundur ve `isDbContext()` kontrolünden geçemez — DAL fonksiyonları bunları ham veritabanı örnekleri olarak ele alır (diğer şeylerin yanı sıra şema koruması da kaybedilir). Bağlamları her zaman `createContext()`, `createSchemaContext()` veya `toContext()` ile oluşturun.
:::

**Schema Özelliği:**

`schema` ayarlandığında, `ctx.db` üzerinden yürütülen tüm sorgular varsayılan şema (genellikle 'public') yerine belirtilen PostgreSQL şemasını kullanır. Şema, Kysely'nin `.withSchema()` metodu aracılığıyla uygulanır.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Sorgu fonksiyonu imzası. Bir sorgu fonksiyonu, veritabanı bağlamını veya herhangi bir veritabanı örneğini ve argümanları kabul eder ve sonucu içeren bir Promise döndürür.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Transaction yürütme seçenekleri.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Not:** `isolationLevel` seçeneği yalnızca en üst düzey transaction'lar için geçerlidir — transaction başlamadan önce Kysely'nin `transactionBuilder.setIsolationLevel()` metodu aracılığıyla ayarlanır. İç içe (savepoint) çağrılarda yoksayılır ve sürücü desteği değişiklik gösterir; izolasyon düzeyi desteği için veritabanı ve sürücü belgelerinizi kontrol edin.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Günlükleyici (logger) desteği ve geri alma (rollback) hata yönetimi içeren genişletilmiş transaction seçenekleri.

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

**Örnekler:**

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

Transaction gerektiren bir sorgu bir transaction bağlamı dışında yürütüldüğünde fırlatılan hata.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Tutarlı bir hata hiyerarşisi için `@kysera/core` içindeki `DatabaseError` sınıfını genişletir — `code: 'DB_TRANSACTION_FAILED'` taşır ve `.toJSON()` metodunu destekler.

**Varsayılan mesaj:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Ne zaman fırlatılır:** `createTransactionalQuery()` ile oluşturulan sorgular bir transaction dışında çağrıldığında.

**Örnek:**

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

### Tür Çıkarımı Yardımcı Araçları {#type-inference-utilities}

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

Paralel sorgu yürütme için sonuç türü.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Not:** Türün 3 tür parametresi vardır: `DB` (veritabanı şeması), `TArgs` (sorgu argümanları) ve `T` (sorgular nesnesi).

### Gelişmiş Semboller ve Yardımcı Araçlar {#advanced-symbols-and-utilities}

Gelişmiş kullanım senaryoları (test etme, özel bağlam algılama, hata ayıklama) için DAL dahili sembolleri dışa aktarır:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Dışa Aktarılan Semboller:**

- **`DB_CONTEXT_SYMBOL`** - `DbContext` nesnelerini tanımlamak için kullanılan sembol. Bir nesnenin bağlam olup olmadığını kontrol edin: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - `withTransaction()` sırasında veritabanı örnekleri üzerine ayarlanan sembol işaretçisi. İç içe transaction algılaması için kullanılır.
- **`SAVEPOINT_COUNTER_SYMBOL`** - Bir veritabanı örneği için verilen son savepoint kimliğini yansıtan sembol. Sayacın kendisi işlem (process) genelinde ve monotoniktir — savepoint adları (`kysera_sp_N`) transaction başına `1..n` şeklinde numaralandırılmaz, tüm işlem genelinde benzersizdir. Bu, türetilmiş örnekler (`withSchema()`, yürütücü yeniden sarmalamaları) söz konusu olduğunda bile çakışmasız adlar garanti eder.

**Tür Koruması (Type Guard):**

- **`isDbContext<DB>(obj)`** - `obj` geçerli bir `DbContext` nesnesiyse `true` döndüren tür koruması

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

:::caution{title="Dahili Semboller"}
Bu semboller gelişmiş kullanım senaryoları için dışa aktarılır ancak dahili API olarak kabul edilir. Bunları yalnızca gerektiğinde kullanın (ör. test etme, hata ayıklama, özel bağlam yönetimi). Sembol değerleri sürümler arasında değişebilir.
:::

### Yeniden Dışa Aktarılan Executor Türleri {#re-exported-executor-types}

Kolaylık sağlamak amacıyla `@kysera/dal`, `@kysera/executor` paketindeki türleri yeniden dışa aktarır:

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

**Yeniden Dışa Aktarılan Türler:**

- **`Plugin`** - Özel eklentiler oluşturmak için eklenti arayüzü
- **`KyseraExecutor<DB>`** - Eklenti destekli Kysely sarmalayıcı türü
- **`KyseraTransaction<DB>`** - Eklenti destekli Transaction sarmalayıcı türü
- **`AnyKyseraExecutor<DB>`** - KyseraExecutor veya KyseraTransaction birleşimi
- **`QueryBuilderContext`** - `interceptQuery` kancalarına (hooks) geçirilen bağlam
- **`ExecutorConfig`** - Executor oluşturma yapılandırması
- **`KyseraExecutorMarker<DB>`** - Executor'ları tanımlamak için işaretçi arayüzü
- **`PluginValidationDetails`** - Eklenti doğrulama hataları için ayrıntılar
- **`PluginValidationErrorType`** - Eklenti doğrulama hatası türü

**Yeniden Dışa Aktarılan Sınıflar:**

- **`PluginValidationError`** - Eklenti doğrulaması başarısız olduğunda fırlatılan hata

:::note{title="Executor Fonksiyonları Yeniden Dışa Aktarılmaz"}
`createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()` ve `wrapTransaction()` gibi fonksiyonlar `@kysera/dal` üzerinden yeniden dışa **aktarılmaz**. Bunları doğrudan `@kysera/executor` paketinden içe aktarın:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Şemayla İlgili Fonksiyonlar (DAL'a özgü):**

- **`createSchemaContext()`** - Şema kapsamlı bir bağlam oluşturun (yukarıya bakın)
- **`CreateContextOptions`** - `schema` özelliğine sahip seçenekler arayüzü

Executor türleri ve fonksiyonları hakkında tüm ayrıntılar için [@kysera/executor belgelerine](/tr/docs/api/executor) bakın.

### Transaction'larda Şema Koruması {#schema-preservation-in-transactions}

Şema etkinleştirilmiş bir bağlamla `withTransaction()` kullanırken (`ctx.db`'yi değil) **bağlamın kendisini** geçirin; şema otomatik olarak korunur:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Nasıl çalışır:**

1. `withTransaction()`, ilk argümanını `isDbContext()` ile kontrol eder — yalnızca gerçek bir `DbContext` (`DB_CONTEXT_SYMBOL` işaretçisini taşıyan) üst bağlamın `schema` değerini sunar
2. Transaction, üst bağlamın şeması kullanılarak `.withSchema()` ile sarmalanır
3. Ortaya çıkan bağlamda hem `isTransaction: true` hem de `schema` ayarlıdır
4. İç içe savepoint'ler de şemayı korur

:::caution{title="ctx.db'yi değil, bağlamı geçirin"}
Bağlam yerine `ctx.db` (veya ham bir executor) geçirirseniz, `isDbContext()` `false` döndürür ve `txCtx.schema` `undefined` olur — `txCtx.schema === 'tenant_123'` garantisi yalnızca `DbContext`'in kendisi `withTransaction()`'a geçirildiğinde geçerlidir.
:::

## Eklenti Entegrasyonu {#plugin-integration}

:::tip{title="KyseraExecutor Entegrasyonu"}
**DAL, eklenti desteği için `@kysera/executor` ile sorunsuz bir şekilde entegre olur!** DAL sorgularına bir `KyseraExecutor` geçirdiğinizde, `@kysera/soft-delete` ve `@kysera/rls` gibi sorgu kesici (query interceptor) eklentiler otomatik olarak uygulanır.
:::

### Eklenti Desteği Nasıl Çalışır {#how-plugin-support-works}

DAL, eklenti desteğini etkinleştirmek için `@kysera/executor` ile entegre olur. Entegrasyon, eklenti sisteminin iki mekanizması üzerinden çalışır:

1. **`interceptQuery`** - Sorgu oluşturucuları değiştirir (WHERE yan tümceleri, filtreler, politikalar ekler) - **✅ KyseraExecutor aracılığıyla DAL'da tam olarak desteklenir**
2. **`extendRepository`** - Depolara (repositories) metotlar ekler (softDelete, restore vb.) - **⚠️ Yalnızca Repository (DAL için geçerli değildir)**

### Eklentileri DAL ile Kullanma {#using-plugins-with-dal}

Eklentileri DAL ile kullanmak için, eklentilerinizle bir `KyseraExecutor` oluşturun ve bunu sorgu fonksiyonlarınıza geçirin:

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

**DAL + KyseraExecutor ile elde ettikleriniz:**

- ✅ **Sorgu Kesiciler (Query Interceptors)** (`interceptQuery`) - Otomatik filtreleme ve RLS politikaları (denetim günlüğü `extendRepository` tabanlıdır ve DAL yolunda uygulanmaz — aşağıdaki matrise bakın)
- ✅ **Transaction Eklenti Yayılımı** - Eklentiler `withTransaction()` içinde otomatik olarak çalışır
- ✅ **Tür Güvenliği** - Veritabanı şeması korunarak tam TypeScript desteği
- ⚠️ **Repository Uzantıları Yok** (`extendRepository`) - `repo.softDelete()` gibi kolaylık sağlayan metotlar mevcut değildir

DAL otomatik filtreleme ve politikalar elde eder, ancak kolaylık sağlayan metotları almaz. Bu, repository basmakalıp kodları olmadan eklenti davranışı istediğiniz okuma ağırlıklı işlemler ve karmaşık sorgular için idealdir.

### Eklenti Uyumluluk Matrisi {#plugin-compatibility-matrix}

| Eklenti               | Repository                       | KyseraExecutor ile DAL           | KyseraExecutor Olmadan DAL          |
| --------------------- | -------------------------------- | -------------------------------- | ----------------------------------- |
| `@kysera/soft-delete` | Otomatik filtreleme + metotlar   | Otomatik filtreleme ✅           | Manuel filtreleme gerekir           |
| `@kysera/timestamps`  | Otomatik zaman damgaları         | Yok (extendRepository kullanır)  | Manuel zaman damgaları gerekir      |
| `@kysera/audit`       | Otomatik günlükleme + metotlar   | Yok (extendRepository kullanır)  | Manuel günlükleme gerekir           |
| `@kysera/rls`         | Otomatik filtreleme + doğrulama  | Otomatik filtreleme ✅           | Bağlam mevcut, manuel filtreleme    |

### Eklenti Örnekleri {#plugin-examples}

#### Temel Eklenti Kullanımı {#basic-plugin-usage}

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

#### Eklenti Yayılımlı Transaction'lar {#transactions-with-plugin-propagation}

Bir `KyseraExecutor` ile `withTransaction()` kullanıldığında, eklentiler transaction bağlamına otomatik olarak yayılır:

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

**Transaction bağlamı nasıl korunur**

En üst düzey transaction oluşturucu, sağlanan veritabanı veya bağlamdan oluşturulur. Bir Kysera executor, etkin kesicilerini (interceptors) ve meta verilerini transaction'a geçirir. DAL onu transactional olarak işaretler, üst şemayı korur ve geri çağırma fonksiyonuna (callback) geçirir. Zinciri yapılandırılmış tam eklenti listesinden yeniden oluşturmak, devre dışı bırakılmış kesicileri yeniden etkinleştirirdi. Ham bir Kysely örneğinin devralınacak bir Kysera zinciri yoktur.

### Manuel Entegrasyon Kalıpları (KyseraExecutor Olmadan) {#manual-integration-patterns-without-kyseraexecutor}

`KyseraExecutor` kullanmıyorsanız, eklenti benzeri davranışı yine de manuel olarak uygulayabilirsiniz:

#### DAL'da Geçici Silme (Soft Delete) {#soft-delete-in-dal}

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

#### DAL'da Zaman Damgaları {#timestamps-in-dal}

Lehçeye (dialect) uygun zaman damgası dizeleri için `@kysera/core` içindeki `formatTimestampForDb`'yi kullanın (MySQL/MSSQL, ISO 8601'in `T` ayırıcısını ve `Z` sonekini reddeder):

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

#### DAL'da RLS Bağlamı {#rls-context-in-dal}

DAL'da RLS bağlamına (`rlsContext`) erişilebilir, ancak filtreleri manuel olarak uygulamanız gerekir:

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

### Yeniden Kullanılabilir Ara Katman (Middleware) Oluşturma {#creating-reusable-middleware}

DAL sorguları genelinde tutarlı eklenti benzeri davranış için:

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
## DAL ve Repository Ne Zaman Kullanılmalı {#when-to-use-dal-vs-repository}

| Senaryo                                              | Repository   | KyseraExecutor ile DAL | KyseraExecutor Olmadan DAL |
| ---------------------------------------------------- | ------------ | ---------------------- | -------------------------- |
| Doğrulamalı CRUD işlemleri                           | ✅ Daha iyi  | ⚠️ Manuel doğrulama    | ⚠️ Manuel doğrulama        |
| Karmaşık özel sorgular                               | ⚠️ Sınırlı   | ✅ Mükemmel            | ✅ Mükemmel                |
| Çok tablolu transaction'lar                          | ⚠️ Uzun      | ✅ Daha iyi            | ✅ Daha iyi                |
| Vertical Slice Architecture                          | ⚠️ İdeal değil | ✅ İdeal              | ✅ İdeal                   |
| Maksimum tip çıkarımı                                | ⚠️ Orta      | ✅ Mükemmel            | ✅ Mükemmel                |
| Tree-shaking                                         | ⚠️ Orta      | ✅ Mükemmel            | ✅ Mükemmel                |
| Sorgu yakalayıcı eklentiler (soft-delete, RLS)       | ✅ Yerleşik  | ✅ Yerleşik            | ❌ Manuel                  |
| Repository genişletme eklentileri (audit, timestamps) | ✅ Yerleşik  | ❌ Desteklenmez        | ❌ Desteklenmez            |
| RLS ile çok kiracılı (multi-tenant) yapı             | ✅ Yerleşik  | ✅ Yerleşik            | ⚠️ Manuel filtreleme       |
| Paket boyutu                                         | ~12 KB       | ~7 KB                  | ~7 KB                      |

## DAL ve Repository'yi Birleştirme (CQRS-lite Deseni) {#combining-dal-and-repository-cqrs-lite-pattern}

Aynı uygulamada farklı amaçlar için her iki deseni de kullanabilirsiniz. Buna **CQRS-lite deseni** denir: Yazma işlemleri (Commands) için Repository, okuma işlemleri (Queries) için DAL kullanılır.

### Yaklaşım 1: Paylaşılan KyseraExecutor (Önerilen) {#approach-1-shared-kyseraexecutor-recommended}

Hem DAL sorguları hem de Repository desenleri için tek bir `KyseraExecutor` kullanın. Bu, tutarlı eklenti davranışı sağlar:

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

### Yaklaşım 2: createORM Transaction Bağlamı (Daha Basit) {#approach-2-createorm-transaction-context-simpler}

Hem Repository hem de DAL sorguları için doğrudan repository yöneticisinin transaction bağlamını kullanın. Transaction bağlamı bir `DbContext` olup DAL sorguları tarafından kabul edilebilir:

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

:::tip{title="Paylaşılan Eklenti Bağlamı"}
Her iki yaklaşım da Repository ve DAL genelinde tutarlı eklenti davranışı sağlar:

- **Sorgu yakalayıcıları** (`interceptQuery`) paylaşılır - her iki desen de otomatik filtreleme ve politikalar alır
- **Repository eklentileri** (`extendRepository`) yalnızca Repository'ye özeldir - `softDelete()` ve `restore()` gibi metotlar
- **Transaction bağlamı** - Eklentiler her iki desendeki transaction sorgularına otomatik olarak yayılır
  :::

**CQRS-lite deseninin avantajları:**

- ✅ **Yazma işlemleri için Repository** - Doğrulama, genişletme metotları (softDelete, restore, audit)
- ✅ **Karmaşık okuma işlemleri için DAL** - Çok tablolu join'ler, toplulaştırmalar, özel sorgular
- ✅ **Paylaşılan soft-delete filtrelemesi** - Her iki desende de tutarlı davranış
- ✅ **Paylaşılan RLS politikaları** - Okuma ve yazma işlemleri için aynı güvenlik kuralları
- ✅ **Tutarlı transaction'lar** - Her iki desen de aynı transaction içinde sorunsuz çalışır
- ✅ **Tip güvenli birleşim** - Desenler genelinde tam TypeScript desteği

## Tam Örnek {#complete-example}

Başlangıçta mevcut bir Kysely örneğini bir kez `createDashboard`'a geçirin. Her istek için kimlik doğrulama katmanınızdan sayısal kullanıcı ve kiracı kimliklerini sağlayın. Her iki sorgu da aynı transaction'ı kullanır ve silinmiş satırları hariç tutar. Kullanıcı mevcut değilse veya kiracının dışındaysa ikinci sorgu hiçbir zaman çalışmaz. Veritabanı havuzunu yok etmeden önce `close` çağrısı yapın.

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

## Ayrıca Bakınız {#see-also}

- [Executor API](/tr/docs/api/executor) - Eklenti sistemi ve KyseraExecutor referansı
- [Repository vs DAL Rehberi](/tr/docs/guides/dal-vs-repository) - Ayrıntılı karşılaştırma ve karar rehberi
- [Repository API](/tr/docs/api/repository) - Repository deseni referansı
- [Soft Delete Eklentisi](/tr/docs/plugins/soft-delete) - Soft delete eklentisi dokümantasyonu
- [RLS Eklentisi](/tr/docs/plugins/rls) - Satır Düzeyinde Güvenlik (Row-Level Security) eklentisi dokümantasyonu
