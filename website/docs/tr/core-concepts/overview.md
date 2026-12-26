---
title: "Genel Bakış"
description: "Kysera'nın temel kavramları ve mimarisi"
slug: "/tr/docs/core-concepts/overview"
locale: "tr"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Temel Kavramlara Genel Bakış {#core-concepts-overview}


Kysera, tam tür güvenliğini ve üretim ortamına hazır olma durumunu korurken yalnızca ihtiyacınız olanı kullanmanıza olanak tanıyan katmanlı bir mimari üzerine kurulu, **tür güvenli bir veri erişim araç setidir**.

:::info{title="Kysera Ne DEĞİLDİR"}
Kysera **geleneksel bir ORM değildir**. Şunlara sahip değildir:

- Entity eşleme veya Active Record deseni
- Unit of Work veya Identity Map
- Tembel yükleme (lazy loading) veya otomatik ilişki yükleme
- Gizli durum yönetimi veya değişiklik izleme

Bunun yerine Kysera, Kysely'nin sorgu oluşturucusunun üzerinde hafif desenler (Repository, DAL) ve eklentiler sağlar.
:::

## Katmanlı Mimari {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

Katmanlar paket bağımlılıkları değil, benimseme düzeyleridir — her biri isteğe bağlıdır ve altyapı paketleri yığının içinde değil yanında yer alır (başka hiçbir şey onlara bağımlı değildir). Gerçek bağımlılık grafiği için [Mimari](/tr/docs/core-concepts/architecture) sayfasına bakın.

### Katman 0: Kysely Temeli {#layer-0-kysely-foundation}

Kysely'yi herhangi bir Kysera sarmalayıcısı olmadan doğrudan kullanabilirsiniz:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Katman 1: Çekirdek Araçlar {#layer-1-core-utilities}

Minimal çekirdek paketi (~8KB) temel yardımcı araçları sağlar:

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### Katman 2: Temel Katman - Birleşik Yürütme {#layer-2-foundation-layer---unified-execution}

`@kysera/executor` paketi, Kysera'nın eklenti sisteminin **temelidir** ve Kysely etrafında eklenti farkındalığına sahip bir sarmalayıcı sunar:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**Temel Özellikler:**

- **Sorgu Yakalama (Query Interception)** - Eklentiler yürütmeden önce sorguları değiştirebilir
- **Sıfır Ek Yük** - Hiçbir yakalayıcı eklenti kayıtlı olmadığında performans kaybı yoktur
- **Tür Güvenli** - Kysely türleri korunarak tam TypeScript desteği
- **İşlem (Transaction) Yayılımı** - Eklentiler işlemlerde otomatik olarak çalışır
- **Eklenti Doğrulama** - Çakışmaları, eksik bağımlılıkları ve döngüsel bağımlılıkları tespit eder

**`@kysera/executor` Neden Temeldir:**

- **Birleşik Eklenti Sistemini Mümkün Kılar** - Eklentiler hem Repository hem de DAL desenleriyle çalışır
- **Sorgu Yakalama** - Kod değişikliği olmadan otomatik filtreleme (soft-delete, RLS)
- **Minimal Bağımlılıklar** - Hem `@kysera/dal` hem de `@kysera/repository` paketlerinin bağımlı olduğu odaklı paket
- **İşlem (Transaction) Yayılımı** - Eklentiler iç içe işlemlerde otomatik olarak çalışır

### Katman 1.5: Altyapı (İsteğe Bağlı) {#layer-15-infrastructure-opt-in}

Ayrı paketlerden üretim ortamı yardımcı araçları ekleyin:

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### Katman 3: Veri Erişimi {#layer-3-data-access}

Veri erişim stilinizi seçin:

**Repository Deseni** - Doğrulama ve **tam eklenti desteği** ile yapılandırılmış CRUD:

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Fonksiyonel DAL** - `KyseraExecutor` aracılığıyla **sorgu yakalayıcı desteği** sunan tür çıkarımlı sorgular:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Repository ve DAL Arasında Seçim Yapma"}
Her iki desen de artık `@kysera/executor` aracılığıyla sorgu yakalayıcı eklentileri destekler:

- **Repository**: Sorgu yakalayıcılar + genişletme metotları (örneğin `repo.softDelete()`)
- **KyseraExecutor ile DAL**: Yalnızca sorgu yakalayıcılar (otomatik filtreleme)
- **KyseraExecutor olmadan DAL**: Eklenti desteği yok (her şey manuel)

Genişletme metotlarına ve doğrulamaya ihtiyacınız olduğunda **Repository** kullanın.
Repository ek yükü olmadan eklenti filtrelemesine ihtiyacınız olduğunda **KyseraExecutor ile DAL** kullanın.
Ayrıntılı karşılaştırma için [Repository vs DAL Rehberi](/tr/docs/guides/dal-vs-repository) sayfasına bakın.
:::

### Katman 4: Eklentiler {#layer-4-plugins}

Repository işlevselliğini eklentilerle genişletin:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Temel Kavramlar {#key-concepts}

### Birleşik Yürütme Katmanı {#unified-execution-layer}

`@kysera/executor` paketi, Kysely etrafında eklenti farkındalığına sahip bir sarmalayıcı olan `KyseraExecutor` sağlar:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Bu şunları sağlar:

1. **Eklenti yakalama** - Yürütmeden önce sorguları değiştirme
2. **İşlem (Transaction) yayılımı** - Eklentiler işlemlerde otomatik olarak çalışır
3. **Birleşik eklenti sistemi** - Aynı eklentiler Repository ve DAL desenleriyle çalışır

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**Eklenti Türleri:**

- **Sorgu Yakalayıcılar** (`interceptQuery`) - Hem Repository hem de DAL ile çalışır
- **Repository Uzantıları** (`extendRepository`) - Yalnızca Repository ile çalışır

### Executor Deseni (Eski) {#executor-pattern-legacy}

`Executor` türü, fabrikaların hem Kysely hem de Transaction ile çalışmasına olanak tanır:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Bu desen artık eklenti desteğiyle genişleten `KyseraExecutor` tarafından güçlendirilmektedir:

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### Akıllı Doğrulama {#smart-validation}

Kysera, optimum performans için akıllı bir doğrulama stratejisi kullanır:

- **Girdi doğrulaması**: Her zaman etkindir (kullanıcı verilerini doğrular)
- **Çıktı doğrulaması**: Yapılandırılabilir (geliştirme vs üretim)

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
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### Tür Eşleme {#type-mapping}

Kysera, üç katmanlı bir tür sistemi aracılığıyla tam tür güvenliğini korur:

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## Sıradaki Adımlar {#whats-next}

- [Mimari](/tr/docs/core-concepts/architecture) - Mimariye derinlemesine bakış
- [Repository Deseni](/tr/docs/core-concepts/repository-pattern) - Repository'ler hakkında bilgi edinin
- [Repository vs DAL](/tr/docs/guides/dal-vs-repository) - Doğru veri erişim desenini seçin
- [İşlemler (Transactions)](/tr/docs/core-concepts/transactions) - İşlem yönetimi
- [Doğrulama](/tr/docs/core-concepts/validation) - Doğrulama stratejileri
- [Hata Yönetimi](/tr/docs/core-concepts/error-handling) - Hata türleri ve ayrıştırma
