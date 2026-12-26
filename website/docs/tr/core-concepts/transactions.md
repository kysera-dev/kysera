---
title: "Transaction'lar"
description: "Kysera'da kapsamlı transaction yönetimi"
slug: "/tr/docs/core-concepts/transactions"
locale: "tr"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Transaction'lar {#transactions}

Kysera, **@kysera/executor** temel katmanı üzerine inşa edilmiş farklı kullanım senaryoları için **üç transaction deseni** sunar. Bu sayede eklentiler, tutarlı eklenti yayılımı aracılığıyla transaction'lar içinde otomatik olarak çalışır.

## Transaction Desenlerine Genel Bakış {#transaction-patterns-overview}

| Desen | Paket | En Uygun Kullanım | Savepoint'ler | Eklentiler |
|---------|---------|----------|-----------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Fonksiyonel sorgular, iç içe transaction'lar | ✅ Evet | ✅ Evet |
| **Repository ORM `transaction()`** | `@kysera/repository` | Birden fazla repository, karmaşık akışlar | ✅ Evet (DAL üzerinden) | ✅ Evet |
| **Base Repository `transaction()`** | `@kysera/repository` | Tekil repository işlemleri | ✅ Evet (DAL üzerinden) | ✅ Evet (DAL üzerinden) |

:::tip{title="Öneri"}
Çoğu kullanım senaryosu için **Desen 1** (DAL `withTransaction`) veya **Desen 2** (ORM `transaction()`) kullanın. Bunlar savepoint desteği, eklenti yayılımı ve daha iyi birleştirilebilirlik (composability) sağlar.
:::

## Desen 1: DAL `withTransaction` (Önerilen) {#pattern-1-dal-withtransaction-recommended}

**Savepoint desteği ve eklenti yayılımına sahip birincil transaction API'si.**

### Ne Zaman Kullanılır {#use-when}

- Fonksiyonel DAL sorgularıyla çalışırken
- İç içe transaction'lara (otomatik savepoint'ler) ihtiyaç duyulduğunda
- Transaction'larda eklenti filtrelerine ihtiyaç duyulduğunda
- Maksimum esneklik ve kontrol gerektiğinde

### Özellikler {#features}

✅ İç içe çağrılar için otomatik savepoint yönetimi
✅ Eklenti müdahalesi korunur
✅ `KyseraExecutor` ile çalışır
✅ İzolasyon seviyesi kontrolü
✅ İsteğe bağlı yayılımla hata rollback'i

### Temel Örnek {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### Savepoint'lerle İç İçe Transaction'lar {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### İzolasyon Seviyesi ile {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Kullanılabilir izolasyon seviyeleri:**
- `read uncommitted`
- `read committed` (çoğu veritabanı için varsayılan)
- `repeatable read`
- `serializable`

## Desen 2: Repository ORM `transaction()` (Repository Deseni İçin Önerilen) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**Birden fazla repository ile çalışmak için üst düzey transaction API'si.**

### Ne Zaman Kullanılır {#use-when-1}

- Repository deseni (`createORM`) kullanırken
- Birden fazla repository'yi koordine etmeniz gerektiğinde
- Temiz bir repository API'si istediğinizde (executor aktarmadan)
- Repository'lerle birlikte eklentilere ihtiyaç duyduğunuzda

### Özellikler {#features-1}

✅ Dahili olarak `withTransaction` kullanır (savepoint'ler + eklentiler)
✅ Temiz API - executor aktarmaya gerek yoktur
✅ Eklentilerle genişletilmiş repository'lerle çalışır
✅ Tip güvenli bağlam yayılımı

### Örnek {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="Repository'ler transaction'lara otomatik olarak katılmaz"}
`orm.createRepository()` ile oluşturulan repository'ler temel executor'a bağlı kalır. `orm.transaction()` içinde doğrudan `userRepo.create()` çağırmak transaction **dışında** çalışır — yazma işlemi transaction ile birlikte geri alınmaz (rollback yapılmaz). Geri çağırma (callback) içinde her zaman `repo.withTransaction(trx)` ile yeniden bağlayın; yeniden bağlanan repository tüm eklentileri korur.
:::

### CQRS-lite Deseni {#cqrs-lite-pattern}

Aynı transaction içinde Repository (yazma) ile DAL'ı (karmaşık okuma) birleştirin:

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## Desen 3: Base Repository `transaction()` (Basit Tekil Repository Durumları) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**Tekil repository işlemleri için kullanışlı transaction API'si. Dahili olarak DAL'ın `withTransaction` fonksiyonuna devreder.**

### Ne Zaman Kullanılır {#use-when-2}

- Tekil repository işlemleri
- Basit, temiz bir API ihtiyacı
- Otomatik savepoint ve eklenti desteği istendiğinde

### Özellikler {#features-2}

✅ Savepoint desteği (DAL devri üzerinden)
✅ Eklenti yayılımı (DAL devri üzerinden)
✅ Basit callback arayüzü

:::info{title="Uygulama Detayı"}
v0.7.3 itibarıyla `BaseRepository.transaction()`, tam savepoint ve eklenti desteği sağlayarak dahili olarak `@kysera/dal` içindeki `withTransaction()` fonksiyonuna devreder. Callback, geriye dönük uyumluluk için ham bir `Transaction<DB>` alır.
:::

### Örnek {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### Bunun Yerine Ne Zaman Desen 1 veya 2 Kullanılır {#when-to-use-pattern-12-instead}

Aşağıdakilere ihtiyaç duyduğunuzda Desen 1 (DAL) veya Desen 2 (ORM) kullanın:

- Tek bir transaction içinde birden fazla repository'yi koordine etmek
- Meta verilerle birlikte tam `DbContext` erişimi
- İzolasyon seviyeleri üzerinde açık kontrol

## Executor Deseni {#the-executor-pattern}

Kysera'nın transaction desteğinin anahtarı `Executor` tipidir:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Bu sayede repository fabrikaları (factory) hem normal veritabanı örnekleriyle hem de transaction'larla çalışabilir:

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## Repository Transaction Yöntemleri {#repository-transaction-methods}

### Yöntem 1: Repository Paketleri {#method-1-repository-bundles}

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
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### Yöntem 2: ContextAwareRepository Deseni {#method-2-contextawarerepository-pattern}

`ContextAwareRepository` soyut sınıfını kullanan en temiz yaklaşım:

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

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

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**Avantajları:**
- Her yöntemde `executor` parametresi gerekmez
- Tip güvenli: `withExecutor()` aynı tipi döndürür
- Özel özellikler korunur

## İç İçe Transaction'lar ve Savepoint'ler {#nested-transactions-and-savepoints}

### Otomatik Savepoint'ler (Desen 1 ve 2) {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### Desen 3 de Savepoint'leri Destekler {#pattern-3-also-supports-savepoints}

`transaction`, DAL'ın `withTransaction` fonksiyonuna devreder. İç içe geçirmeden önce repository'yi dış transaction'a bağlayın. Orijinal repository üzerinde tekrar `transaction` çağırmak bağımsız bir transaction açar. İç içe çağrı başarısız olursa istisna yukarı yayılır. Kurtarılabilir bir hatayı dış callback içinde yalnızca savepoint rollback'i başarılı olduktan sonra yakalayın.

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### Savepoint Doğrulaması {#savepoint-validation}

- Savepoint adları `kysera_sp_<N>` olarak üretilir; burada `N`, `@kysera/dal` içindeki süreç genelinde tek yönlü artan (monotonic) bir sayaçtan gelir — yapısı gereği iç içe seviyeler arasında benzersizdir
- `@kysera/dal`, savepoint adını oluşturmadan önce sayacın pozitif bir tam sayı olduğunu doğrular ve aksi halde açıklayıcı bir hata fırlatır
- Rollback hataları hata ayıklama için tam bağlamla günlüğe kaydedilir

### Lehçeye Özgü Savepoint Söz Dizimi {#dialect-specific-savepoint-syntax}

Yalnızca MSSQL farklı bir söz dizimi kullanır — PostgreSQL, MySQL ve SQLite birebir aynı ifadeleri alır:

**PostgreSQL / MySQL / SQLite:**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server):**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera bu farklılıkları lehçeye (dialect) göre otomatik olarak yönetir.

## Transaction'larda Eklenti Davranışı {#plugin-behavior-in-transactions}

### `withTransaction` veya ORM `transaction()` ile {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### Base Repository `transaction()` ile {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## Transaction Kaçış Kapısı {#transaction-escape-hatch}

Bazen bir transaction içinde eklenti müdahalesini atlamanız gerekir:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**`getRawDb()` ne zaman kullanılır:**
- Tüm verileri (soft-delete edilmişler dahil) görmesi gereken yönetici işlemleri
- Hata ayıklama ve veri taşıma (migration) betikleri
- Tam veri görünürlüğü gerektiren denetim (audit) sorguları

## Transaction En İyi Uygulamaları {#transaction-best-practices}

### 1. Transaction'ları Kısa Tutun {#1-keep-transactions-short}

Kilit çekişmesini (lock contention) önlemek için transaction süresini en aza indirin:

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. Executor'ları Karıştırmayın {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. Rollback'leri Açıkça Yönetin {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. İzolasyon Seviyelerini Uygun Şekilde Kullanın {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. İç İçe Hataları Açıkça Yönetin {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. Desenleri Karıştırmaktan Kaçının {#6-avoid-mixing-patterns}

Transaction kapsamı başına tek bir desen seçin:

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## Transaction Bağlam Yönetimi {#transaction-context-management}

DAL veya ORM desenlerini kullanırken, transaction bağlamı (`DbContext`) veritabanı executor'ını ve transaction durumunu taşır:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Bu sayede şunları yapabilirsiniz:
- Transaction durumunu fonksiyonel DAL sorguları üzerinden aktarmak
- İç içe çağrılarda eklenti müdahalesini korumak

Biçim sabittir ve salt okunurdur — `DbContext` özel meta veri taşımaz. Sorgu başına eklenti seçenekleri için `@kysera/executor` içinden `withPluginMetadata()` kullanın; kullanıcı/kiracı (tenant) bağlamı için RLS bağlamını (`@kysera/rls` içinden `rlsContext`) kullanın.

## Hata Yönetimi ve Rollback'ler {#error-handling-and-rollbacks}

### Otomatik Rollback {#automatic-rollback}

Tüm transaction desenleri hata durumunda otomatik olarak rollback yapar:

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### Savepoint'lerle Kısmi Rollback {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## Lehçeye Özgü Dikkat Edilecek Noktalar {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Tüm izolasyon seviyeleri için tam destek
- Mükemmel savepoint desteği
- `SERIALIZABLE` izolasyonu SSI (Serializable Snapshot Isolation) kullanır
- Yüksek eşzamanlılığı iyi yönetebilir

### MySQL {#mysql}

- Transaction'lar için InnoDB motoru gereklidir
- `READ UNCOMMITTED` ve `SERIALIZABLE` PostgreSQL'den farklı davranır
- InnoDB'de savepoint'ler desteklenir
- MyISAM motoru transaction'ları DESTEKLEMEZ

### SQLite {#sqlite}

- Sınırlı izolasyon seviyesi desteği (yalnızca `SERIALIZABLE` ve `READ UNCOMMITTED`)
- Savepoint'ler tam olarak desteklenir
- Tek yazıcılı model (eşzamanlı okumalar, münhasır yazmalar)
- Daha iyi eşzamanlılık için WAL modunu değerlendirin

### MSSQL (SQL Server) {#mssql-sql-server}

- Tüm izolasyon seviyeleriyle tam transaction desteği
- `SAVEPOINT` yerine `SAVE TRANSACTION` kullanır
- Snapshot izolasyonunu destekler (PostgreSQL'in MVCC'sine benzer)
- Karmaşık iç içe transaction'lar için mükemmel destek

## Transaction'larla Test Etme {#testing-with-transactions}

Hızlı ve yalıtılmış testler için transaction rollback kullanın:

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## Hangi Desen Ne Zaman Kullanılmalı {#when-to-use-each-pattern}

### Aşağıdaki durumlarda DAL `withTransaction` kullanın: {#use-dal-withtransaction-if}

✅ Ağırlıklı olarak fonksiyonel sorgularla çalışıyorsanız
✅ İç içe transaction kontrolüne ihtiyacınız varsa
✅ Maksimum esneklik gerekiyorsa
✅ Özel transaction iş akışları oluşturuyorsanız

### Aşağıdaki durumlarda ORM `transaction()` kullanın: {#use-orm-transaction-if}

✅ Repository desenini yoğun şekilde kullanıyorsanız
✅ Birden fazla repository'yi koordine ediyorsanız
✅ Temiz, üst düzey bir API istiyorsanız
✅ Repository'lerle birlikte eklentilere ihtiyacınız varsa

### Aşağıdaki durumlarda Base Repository `transaction()` kullanın: {#use-base-repository-transaction-if}

✅ Tekil repository, basit işlem
✅ Otomatik eklenti yayılımı istiyorsanız (dahili olarak DAL'a devreder)
✅ Savepoint desteği istiyorsanız (DAL devri üzerinden)
✅ Yalıtılmış, kendi kendine yeten işler için

## Geçiş Kılavuzu {#migration-guide}

### Base Repository Deseninden DAL Desenine Geçiş {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

Bu değişiklik şunları ekler:
- ✅ İç içe çağrılar için savepoint desteği
- ✅ Eklenti yayılımı
- ✅ DAL/ORM desenleriyle tutarlılık

### Geriye Dönük Uyumluluğu Bozan Değişiklikler {#breaking-change-considerations}

`Transaction<DB>` imzasından `DbContext<DB>` imzasına geçiş minimaldir:

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

Transaction referanslarına `ctx.db.` ön ekini ekleyin — hepsi bu kadar!

## Ek Kaynaklar {#additional-resources}

Ayrıntılı uygulama örnekleri için bkz.:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- İç içe (Nested): `packages/testing/test/transaction.test.ts`

Sorunlar veya tartışmalar için [Kysera GitHub deposunu](https://github.com/kysera-dev/kysera) ziyaret edin.
