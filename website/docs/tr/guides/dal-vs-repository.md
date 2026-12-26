---
title: "Repository ve DAL Karşılaştırması"
description: "Repository deseni ve Fonksiyonel DAL arasında seçim yapma"
slug: "/tr/docs/guides/dal-vs-repository"
locale: "tr"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository ve Fonksiyonel DAL {#repository-vs-functional-dal}

Kysera, veri erişimi için iki yaklaşım sunar: **Repository deseni** (`@kysera/repository`) ve **Fonksiyonel DAL** (`@kysera/dal`). Bu kılavuz, projeniz için doğru yaklaşımı seçmenize yardımcı olur.

## Hızlı Karar Kılavuzu {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## Mimari Karşılaştırması {#architecture-comparison}

### Repository Deseni {#repository-pattern}

Repository deseni, veritabanı tabloları üzerinde **nesne yönelimli** bir veri erişim soyutlaması sağlar:

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### Fonksiyonel DAL {#functional-dal}

Fonksiyonel DAL, otomatik tür çıkarımı ile **birleştirilebilir sorgu fonksiyonları** sağlar:

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## Özellik Karşılaştırması {#feature-comparison}

| Özellik                              | Repository                      | Fonksiyonel DAL                           |
| ------------------------------------ | ------------------------------- | ----------------------------------------- |
| **Paradigma**                        | Nesne Yönelimli                 | Fonksiyonel                               |
| **Soyutlama Düzeyi**                 | Yüksek (Repository metotları)   | Düşük (Sorgu fonksiyonları)               |
| **Tür Çıkarımı**                     | Açık jenerikler                 | Sorgulardan otomatik                      |
| **Sorgu Yakalayıcı Eklentiler**      | ✅ Yerleşik                     | ✅ Yerleşik (createExecutor aracılığıyla) |
| **Repository Genişletme Eklentileri** | ✅ Yerleşik                     | ❌ Desteklenmiyor                         |
| **Doğrulama**                        | Yerleşik (Zod, Valibot vb.)     | Manuel                                    |
| **Transaction API'si**               | `repo.transaction()`            | `withTransaction()`                       |
| **Paket Boyutu**                     | ~12 KB                          | ~7 KB                                     |
| **Öğrenme Eğrisi**                   | Orta                            | Dik                                       |
| **Tekrarlı Kod (Boilerplate)**       | Daha fazla                      | Daha az                                   |
| **Tree-Shaking**                     | Orta                            | Mükemmel                                  |
| **Test Etme**                        | Sahte (mock) repository'ler     | Sahte (mock) fonksiyonlar/bağlam          |
| **Eklenti Desteği**                  | Tam                             | createExecutor aracılığıyla               |

## Derinlemesine Mimari İncelemesi {#architecture-deep-dive}

Eklentilerin her iki desenle nasıl çalıştığını anlamak için iç mimariyi incelemek gerekir.

### Eklenti Sistemi Mimarisi {#the-plugin-system-architecture}

Kysera'nın eklenti sistemi iki ayrı mekanizmaya sahiptir:

1. **Sorgu Yakalayıcıları (Query Interceptors)** (`interceptQuery`) - Çalıştırılmadan önce sorgu oluşturucularını değiştirir
2. **Repository Genişletmeleri (Repository Extensions)** (`extendRepository`) - Repository'lere yeni metotlar ekler

Her iki desen de `@kysera/executor` aracılığıyla **sorgu yakalayıcılarını** destekler. Yalnızca Repository **repository genişletmelerini** destekler.

### Eklenti Yakalama Modeli {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### KyseraExecutor'ın DAL Eklentilerini Nasıl Etkinleştirdiği {#how-kyseraexecutor-enables-dal-plugins}

`createQuery` fonksiyonu ham Kysely veya `KyseraExecutor` kabul eder:

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext`, mevcut bir `DbContext` nesnesini `DB_CONTEXT_SYMBOL` işaretçisinden tanır ve değiştirmeden olduğu gibi geçirir; bunun dışındaki her şey (ham Kysely veya `KyseraExecutor`) `createContext` ile sarmalanır.

Bir DAL sorgusuna `KyseraExecutor` geçirdiğinizde:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

`KyseraExecutor`, `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL) ve `mergeInto` çağrılarını yakalayan bir **Proxy**'dir; sorgu oluşturucuyu döndürmeden önce tüm eklenti `interceptQuery` kancalarını uygular.

### Teknik Fark {#the-technical-difference}

| Yön                         | Repository                                | createExecutor ile DAL            | createExecutor olmadan DAL        |
| --------------------------- | ----------------------------------------- | --------------------------------- | --------------------------------- |
| **Sorgu Oluşturma**         | Repository metotları aracılığıyla         | Doğrudan `ctx.db.xxx()` çağrıları | Doğrudan `ctx.db.xxx()` çağrıları |
| **Yakalama Noktası**        | KyseraExecutor Proxy                      | KyseraExecutor Proxy              | Yok                               |
| **Sorgu Yakalayıcıları**    | ✅ Desteklenir                            | ✅ Desteklenir                    | ❌ Kullanılamaz                   |
| **Repository Genişletmeleri** | ✅ Desteklenir                          | ❌ Kullanılamaz                   | ❌ Kullanılamaz                   |
| **Metot Genişletme**        | `extendRepository` CRUD metotlarını sarmalar | Uygulanamaz - sarmalanacak metot yok | Uygulanamaz - sarmalanacak metot yok |

## Eklenti Sistemi {#plugin-system}

### Eklenti Mimarisi {#plugin-architecture}

Kysera eklentilerinin iki entegrasyon mekanizması vardır:

1. **Sorgu Yakalayıcıları (Query Interceptors)** (`interceptQuery`) - Hem Repository hem de DAL ile çalışır (`KyseraExecutor` aracılığıyla)
2. **Repository Genişletmeleri (Repository Extensions)** (`extendRepository`) - Yalnızca Repository deseni ile çalışır

### Eklentiler Nasıl Çalışır {#how-plugins-work}

Eklentiler aşağıdaki arayüz ile tanımlanır:

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### Desene Göre Eklenti Davranışı {#plugin-behavior-by-pattern}

| Eklenti                 | Repository                                                         | KyseraExecutor ile DAL                    | KyseraExecutor olmadan DAL                      |
| ----------------------- | ------------------------------------------------------------------ | ----------------------------------------- | ----------------------------------------------- |
| **@kysera/soft-delete** | `deleted_at IS NULL` otomatik filtreleme + genişletme metotları    | `deleted_at IS NULL` otomatik filtreleme  | Manuel olarak filtrelenmelidir                  |
| **@kysera/timestamps**  | `created_at`/`updated_at` alanlarını otomatik ayarlar              | Uygulanamaz (`extendRepository` kullanır) | Manuel olarak ayarlanmalıdır                    |
| **@kysera/audit**       | Tüm değişiklikleri otomatik günlüğe kaydeder + genişletme metotları | Uygulanamaz (`extendRepository` kullanır) | Manuel olarak günlüğe kaydedilmelidir           |
| **@kysera/rls**         | Kiracıya göre otomatik filtreler, erişimi doğrular                 | Kiracıya göre otomatik filtreler          | Bağlam kullanılabilir, manuel filtreler         |

**Temel Çıkarım:** Yalnızca `interceptQuery` kullanan eklentiler (soft-delete filtreleme ve RLS filtreleme gibi) `KyseraExecutor` kullanıldığında DAL ile çalışır. `extendRepository`'ye dayanan eklentiler (audit'in `restoreFromAudit()` metodu veya timestamps'in otomatik ayarlanması gibi) yalnızca Repository ile çalışır.

### Örnek: Soft Delete {#example-soft-delete}

**Repository (otomatik filtreleme + genişletme metotları):**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**createExecutor ile DAL (yalnızca otomatik filtreleme):**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**createExecutor olmadan DAL (manuel filtreleme):**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## RLS (Satır Düzeyi Güvenlik) Uyumluluğu {#rls-row-level-security-compatibility}

### RLS ile Repository {#repository-with-rls}

RLS, Repository ile sorunsuz çalışır (otomatik filtreleme + doğrulama):

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### RLS ile DAL (createExecutor aracılığıyla) {#dal-with-rls-via-createexecutor}

RLS filtreleme, `createExecutor` ile otomatik olarak çalışır:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### createExecutor olmadan DAL (manuel filtreleme) {#dal-without-createexecutor-manual-filtering}

`createExecutor` olmadan RLS bağlamı kullanılabilir durumdadır ancak filtreleme manuel yapılır:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### RLS Özellik Desteği {#rls-feature-support}

| RLS Özelliği                    | Repository | createExecutor ile DAL     | createExecutor olmadan DAL |
| ------------------------------- | ---------- | -------------------------- | -------------------------- |
| `rlsContext.runAsync()`         | ✅ Evet    | ✅ Evet                    | ✅ Evet                    |
| `rlsContext.getContextOrNull()` | ✅ Evet    | ✅ Evet                    | ✅ Evet                    |
| `rlsContext.asSystemAsync()`    | ✅ Evet    | ✅ Evet                    | ✅ Evet                    |
| Otomatik SELECT filtreleme      | ✅ Evet    | ✅ Evet                    | ❌ Hayır                   |
| Otomatik mutasyon doğrulama     | ✅ Evet    | ❌ Hayır (genişletme metodu) | ❌ Hayır                 |
| `repo.withoutRLS()`             | ✅ Evet    | ❌ Hayır (genişletme metodu) | ❌ Hayır                 |
| `repo.canAccess()`              | ✅ Evet    | ❌ Hayır (genişletme metodu) | ❌ Hayır                 |

## Transaction Yönetimi {#transaction-handling}

Her iki desen de transaction'ları destekler ancak farklı API'lere sahiptir:

### Repository Transaction'ları {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### DAL Transaction'ları {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## Her İki Deseni Birleştirme (CQRS-lite) {#combining-both-patterns-cqrs-lite}

`orm.transaction()` aracılığıyla **CQRS-lite** deseniyle aynı uygulamada her iki deseni birlikte kullanabilirsiniz:

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="CQRS-lite Deseni"}
`orm.transaction()` metodu, hem Repository hem de DAL desenleriyle çalışan bir `DbContext` oluşturur. Her ikisi de aynı eklenti yakalayıcılarını paylaşarak tutarlı davranış sağlar. Repository ek olarak eklentilerden genişletme metotları da alır.
:::

:::warning{title="Repository'ler transaction'lara otomatik olarak katılmaz"}
`orm.createRepository()` ile oluşturulan repository'ler temel executor'a bağlı kalır. `orm.transaction()` içinde doğrudan `userRepo.create()` çağırmak transaction **dışında** çalışır; yazma işlemi transaction ile geri alınmaz. Geri çağırma içinde her zaman `repo.withTransaction(trx)` ile yeniden bağlayın; yeniden bağlanan repository tüm eklentileri korur.
:::

## Her Desen Ne Zaman Kullanılmalı {#when-to-use-each-pattern}

### Repository Ne Zaman Kullanılmalı: {#use-repository-when}

- **Repository genişletme metotlarına** (`restoreFromAudit()`, otomatik repository zaman damgaları) ihtiyacınız varsa
- Tüm işlemlerde **otomatik doğrulamaya** (Zod, Valibot vb.) ihtiyacınız varsa
- Ekibiniz **OOP desenlerini** tercih ediyorsa
- Tüm tablolarda **tutarlı bir API** istiyorsanız
- **Geleneksel katmanlı bir mimari** oluşturuyorsanız
- Eklentilerden hem sorgu yakalayıcılarına HEM de genişletme metotlarına ihtiyacınız varsa

### createExecutor ile DAL Ne Zaman Kullanılmalı: {#use-dal-with-createexecutor-when}

- **Sorgu yakalayıcı eklentilere** (soft-delete filtreleme, RLS filtreleme) ihtiyacınız varsa
- CRUD ötesinde **karmaşık, özel sorgulara** ihtiyacınız varsa
- **Fonksiyonel programlama** desenlerini tercih ediyorsanız
- Sorgulardan **maksimum tür çıkarımı** istiyorsanız
- **Paket boyutu** kritikse (repository için 12 KB'a karşılık 7 KB)
- **Vertical Slice Architecture** kullanıyorsanız
- Sorguların özellik koduyla **aynı konumda (colocated)** olmasını istiyorsanız
- Repository genişletme metotlarına ihtiyacınız yoksa

### createExecutor olmadan DAL Ne Zaman Kullanılmalı: {#use-dal-without-createexecutor-when}

- Hiçbir eklentiye ihtiyacınız yoksa
- **Minimum ek yük** ve doğrudan Kysely erişimi istiyorsanız
- Basit CRUD işlemleri oluşturuyorsanız
- Gerektiğinde eklenti işlevselliği manuel olarak uygulanabiliyorsa

### Her İkisi Birlikte Ne Zaman Kullanılmalı: {#use-both-when}

- Tam eklenti desteğiyle (create, update, delete) **yazma işlemleri** için Repository
- **Karmaşık okuma işlemleri** (raporlar, analitik, toplulaştırmalar) için DAL
- Eklentileri `createExecutor` aracılığıyla her iki desen arasında paylaşmak istiyorsanız
- Farklı ekiplerin farklı tercihleri varsa
- Bir desenden diğerine aşamalı olarak geçiş yapıyorsanız

## Geçiş Kılavuzu {#migration-guide}

### Repository'den DAL'a Geçiş {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### DAL'dan Repository'ye Geçiş {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## En İyi Uygulamalar {#best-practices}

### Repository İçin {#for-repository}

1. **Repository katmanını ince tutun** - yalnızca veri erişimi sağlayın, iş mantığı eklemeyin
2. Bağımlılık enjeksiyonu için **factory desenini kullanın**
3. Oluşturma/güncelleme işlemleri için **net şemalar tanımlayın**
4. **Eklentileri manuel olarak sıralamayın** - çalıştırma sırası dizi sırasından değil, eklentinin `priority` değerinden (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) gelir

### DAL İçin {#for-dal}

1. Yaygın işlemler için **yeniden kullanılabilir sorgu fonksiyonları oluşturun**
2. **Bileşim yardımcılarını kullanın** (`compose`, `parallel`, `chain`)
3. Kesişen ilgiler (cross-cutting concerns) için **ara yazılım (middleware) yardımcıları oluşturun**
4. Transaction gerektiren işlemler için **`createTransactionalQuery` kullanın**

### Her İkisi İçin {#for-both}

1. Karışıklığı önlemek için **bir deseni birincil olarak seçin**
2. **Seçiminizi proje README dosyasında belgeleyin**
3. Her modül/özellik içinde **tutarlı olun**
4. **Kapsamlı şekilde test edin** - her iki desenin de farklı test yaklaşımları vardır

## Ayrıca Bakınız {#see-also}

- [Repository API](/tr/docs/api/repository) - Repository deseni referansı
- [DAL API](/tr/docs/api/dal) - Fonksiyonel DAL referansı
- [Eklentilere Genel Bakış](/tr/docs/plugins/overview) - Eklenti sistemi mimarisi
- [RLS Eklentisi](/tr/docs/plugins/rls) - Satır Düzeyinde Güvenlik (Row-Level Security)
- [En İyi Uygulamalar](/tr/docs/guides/best-practices) - Üretim ortamı desenleri
