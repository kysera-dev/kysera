---
title: "Geçiş Rehberi v0.6 → v0.7"
description: "Kysera v0.6 sürümünden v0.7 sürümüne yükseltme"
slug: "/tr/docs/guides/migration-v07"
locale: "tr"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Geçiş Rehberi: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Bu rehber, eklentilerin hem Repository hem de DAL kalıplarıyla sorunsuz çalışmasını sağlayan önemli bir mimari iyileştirme olan **Birleşik Yürütme Katmanını** tanıtan Kysera v0.6 sürümünden v0.7 sürümüne geçiş sürecini kapsar.

## Genel Bakış {#overview}

**Sürüm 0.7**, aşağıdaki yenilikleri sunan büyük bir sürümdür:

- **@kysera/executor** - Eklenti farkındalığına sahip sorgu yürütme için yeni temel paket
- **Birleşik Eklenti Sistemi** - Eklentiler artık hem Repository hem de DAL kalıplarıyla çalışır
- **MSSQL (SQL Server) Desteği** - Microsoft SQL Server için tam destek
- **Diyalekt Farkındalıklı Sayfalama** - Her veritabanı diyalekti için optimize edilmiş sayfalama
- **Geliştirilmiş Eklenti Mimarisi** - Daha yüksek performans ve esneklik

:::tip{title="Çoğu Kullanıcı İçin Kırıcı Değişiklik Yok"}
Repository veya DAL'ı eklentisiz kullanıyorsanız **kod değişikliği gerekmez**. v0.7 API'si geriye dönük uyumludur. Bu rehber, yeni eklenti özelliklerinden yararlanmak isteyen kullanıcılara odaklanır.
:::

## v0.7'deki Yenilikler {#whats-new-in-v07}

### 1. Birleşik Yürütme Katmanı (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

v0.7'deki en büyük değişiklik, Kysely ile veri erişim katmanınız arasında yer alan yeni bir temel paket olan `@kysera/executor` paketinin tanıtılmasıdır:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

v0.6'da her kalıp doğrudan Kysely ile konuşuyordu; bu nedenle eklenti davranışı Repository içinde yaşıyor (ve orada kalıyordu). v0.7'de her iki kalıp da tek bir yürütücüyü (executor) paylaşır; bu yürütücü, sorguyu hangi kalıbın başlattığından bağımsız olarak her sorguya aynı eklenti araya girme (interception) mekanizmasını uygular.

**Temel Avantajlar:**

- **Tek Eklenti Sistemi** - Eklentileri bir kez yazın, hem Repository hem de DAL ile kullanın
- **Sıfır Ek Yük** - Eklentiler etkin olmadığında performans kaybı yaşanmaz
- **Tip Güvenliği** - Kysely tipleri korunarak tam TypeScript desteği sunulur
- **İşlem (Transaction) Yayılımı** - Eklentiler işlemlerde otomatik olarak çalışır

### 2. Eklenti Sistemi İyileştirmeleri {#2-plugin-system-improvements}

**v0.6 Eklenti Mimarisi:**
- Sorgu araya giricileri (interceptor) yalnızca Repository kalıbıyla çalışıyordu
- DAL için eklenti desteği yoktu
- Her kalıbın kendi eklenti yükleme mekanizması vardı

**v0.7 Eklenti Mimarisi:**
- `createExecutor` birleşik eklenti araya girme mekanizması sağlar
- Hem Repository hem de DAL sorgu araya girici eklentileri kullanabilir
- Repository ek olarak uzantı eklentilerini (restore(), softDelete() vb.) destekler
- Tüm kalıplarda tutarlı eklenti davranışı

### 3. MSSQL (SQL Server) Desteği {#3-mssql-sql-server-support}

Microsoft SQL Server için tam destek eklendi:

- `OFFSET/FETCH NEXT` kullanan MSSQL'e özgü sayfalama
- `TOP` yan tümcesi optimizasyonuyla imleç (cursor) tabanlı sayfalama
- Doğru diyalekt algılama ve SQL üretimi
- Tüm sayfalama fonksiyonları isteğe bağlı `dialect: 'mssql'` parametresini kabul eder

### 4. Diyalekt Farkındalıklı Sayfalama {#4-dialect-aware-pagination}

Sayfalama fonksiyonları artık her veritabanı için optimize edilmiştir:

| Veritabanı | Ofset Sayfalama       | İmleç (Cursor) Sayfalama     |
| ---------- | --------------------- | ---------------------------- |
| PostgreSQL | `LIMIT/OFFSET`        | Standart WHERE yan tümceleri |
| MySQL      | `LIMIT/OFFSET`        | Standart WHERE yan tümceleri |
| SQLite     | `LIMIT/OFFSET`        | Standart WHERE yan tümceleri |
| MSSQL      | `OFFSET/FETCH NEXT`   | `TOP` yan tümcesi            |

## Kırıcı Değişiklikler {#breaking-changes}

:::warning{title="Kırıcı Değişiklikler"}
v0.7 büyük ölçüde geriye dönük uyumlu olsa da dikkat edilmesi gereken birkaç kırıcı değişiklik vardır.
:::

### 1. Paket Bağımlılıkları {#1-package-dependencies}

`@kysera/executor` artık eklenti sisteminin temelidir:

- `@kysera/repository` ve `@kysera/dal` bunu **normal bağımlılık** olarak içerir — onlarla birlikte otomatik olarak yüklenir
- Eklenti paketleri (`@kysera/soft-delete`, `@kysera/rls` vb.) bunu **eş bağımlılık** (peer dependency) olarak tanımlar

**Gerekli İşlem:** Yalnızca doğrudan buradan içe aktarım yapıyorsanız (ör. `createExecutor`) veya paket yöneticiniz eş bağımlılıkları otomatik olarak yüklemiyorsa `@kysera/executor` paketini açıkça ekleyin:

```bash
pnpm add @kysera/executor
```

### 2. Eklenti Mimarisi Değişiklikleri {#2-plugin-architecture-changes}

**v0.6:** Eklentiler doğrudan `createORM()` işlevine veya repository fabrikalarına geçiliyordu.

**v0.7:** Eklentiler önce `createExecutor()` aracılığıyla yüklenir, ardından yürütücü `createORM()` işlevine geçilir.

**Önce (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Sonra (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="Basitleştirilmiş API"}
Aslında v0.7'de `createORM()`, kolaylık sağlamak için hâlâ eklentileri doğrudan kabul eder! Her iki yaklaşım da çalışır:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Paylaşılan eklentilerle hem Repository hem de DAL kalıplarını kullanıyorsanız **Yaklaşım 2**'yi kullanın.
:::

### 3. DAL Eklenti Desteği {#3-dal-plugin-support}

**v0.6:** DAL sorgularında **eklenti desteği yoktu**. Tüm filtrelemeler manuel yapılıyordu.

**v0.7:** DAL sorguları `createExecutor()` aracılığıyla eklentileri destekler.

**Önce (v0.6) - Manuel Filtreleme:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**Sonra (v0.7) - Otomatik Filtreleme:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. MSSQL Sayfalama ORDER BY Gerektirir {#4-mssql-pagination-requires-order-by}

MSSQL'in `OFFSET/FETCH NEXT` sözdizimi bir `ORDER BY` yan tümcesi **gerektirir**:

**Önce (v0.6) - ORDER BY Olmadan Çalışabilir:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Sonra (v0.7) - MSSQL ORDER BY Gerektirir:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Diyalekt Belirtme"}
`dialect` parametresi otomatik olarak algılanmaz — siz geçmediğiniz sürece `paginate` ve `paginateCursor` standart `LIMIT/OFFSET` SQL çıktısı üretir. PostgreSQL, MySQL ve SQLite bu parametre olmadan çalışır; MSSQL'de ise `dialect: 'mssql'` geçirmeniz gerekir. Bunu çalışma zamanında belirlemek için `@kysera/core` içindeki `detectDialect(db)` fonksiyonunu kullanın.
:::

## Geçiş Adımları {#migration-steps}

### Adım 1: Bağımlılıkları Güncelleyin {#step-1-update-dependencies}

Tüm Kysera paketlerini v0.7.x sürümüne güncelleyin:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**v0.7'deki Yenilik:**
- Eklentileri kullanıyorsanız artık `@kysera/executor` gereklidir

### Adım 2: İçe Aktarımları Güncelleyin {#step-2-update-imports}

Temel kullanım için içe aktarım değişikliği gerekmez. Eklenti kullanıyorsanız `createExecutor` fonksiyonunu içe aktarmak isteyebilirsiniz:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Adım 3: Repository Kalıbını Güncelleyin (Eklenti Kullanıyorsanız) {#step-3-update-repository-pattern-if-using-plugins}

Repository kalıbını eklentilerle kullanıyorsanız:

**Önce (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Sonra (v0.7) - Seçenek 1 (Geriye Dönük Uyumlu):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Sonra (v0.7) - Seçenek 2 (DAL + Repository için Önerilen):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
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
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**Neden Seçenek 2?** Hem Repository hem de DAL kalıplarını kullanıyorsanız Seçenek 2, **aynı yürütücüyü ve eklentileri** her iki kalıp arasında paylaşmanıza olanak tanır.

### Adım 4: DAL Kalıbını Güncelleyin (YENİ Eklenti Desteği) {#step-4-update-dal-pattern-new-plugin-support}

DAL kalıbı artık `createExecutor` aracılığıyla eklentileri destekler:

**Önce (v0.6) - Eklenti Yok:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**Sonra (v0.7) - Eklentilerle:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**İşlemler (Transactions) de Çalışır:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Adım 5: MSSQL İçin Sayfalamayı Güncelleyin (Geçerliyse) {#step-5-update-pagination-for-mssql-if-applicable}

MSSQL kullanıyorsanız tüm ofset sayfalama sorgularının bir `ORDER BY` yan tümcesi içerdiğinden emin olun:

**Önce (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Sonra (v0.7) - MSSQL ORDER BY Gerektirir:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**İmleç Tabanlı Sayfalama (MSSQL Optimize Edilmiş):**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### Adım 6: Testleri Güncelleyin {#step-6-update-tests}

Eklentilerle test yazıyorsanız test kurulumunuzu güncelleyin:

**Önce (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**Sonra (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="Kaynak Temizliği"}
Eklenti kaynaklarını (bağlantılar, zamanlayıcılar vb.) temizlemek için testlerde veya uygulama kapatılırken her zaman `destroyExecutor(executor)` çağrısı yapın. `executor.destroy()` yalnızca temel Kysely örneğini sonlandırır — eklenti `onDestroy` kancalarını **çalıştırmaz**.
:::

## v0.7'deki Yeni Özellikler {#new-features-in-v07}

### 1. CQRS-lite Kalıbı (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Artık aynı uygulamada **paylaşılan eklentilerle** hem Repository hem de DAL kalıplarını kullanabilirsiniz:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**Avantajlar:**
- Yazma işlemleri için Repository (`softDelete()`, `restore()` gibi uzantı metotlarıyla)
- Karmaşık okuma işlemleri için DAL (daha iyi tip çıkarımı, daha düşük ek yük)
- Her iki kalıpta paylaşılan eklentiler
- Her iki kalıbı da kapsayan tek bir işlem (transaction)

### 2. Executor Yapılandırması {#2-executor-configuration}

Eklenti davranışını çalışma zamanında yapılandırın:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. Eklenti Yaşam Döngüsü Kancaları {#3-plugin-lifecycle-hooks}

Eklentiler artık `onInit` ve `onDestroy` yaşam döngüsü kancalarını destekler:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. Eklenti Doğrulama {#4-plugin-validation}

Otomatik eklenti doğrulama, çakışmaları ve eksik bağımlılıkları tespit eder:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**Doğrulama Kontrolleri:**
- Yinelenen eklenti adları
- Eksik bağımlılıklar
- Çakışan eklentiler
- Döngüsel bağımlılıklar

### 5. Ham Veritabanı Erişimi {#5-raw-database-access}

Gerektiğinde eklenti araya giricilerini atlayın:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Kullanım Senaryoları:**
- Tam veritabanı erişimi gerektiren yönetici işlemleri
- Eklenti içi sorgular (çift filtrelemeyi önlemek için)
- Performans açısından kritik sorgular

### 6. Çoklu Veritabanı Testi {#6-multi-database-testing}

Mevcut Kysera kod tabanına karşı bir geçişi kontrol ederken, çoklu veritabanı test paketini tek kullanımlık servisler üzerinde çalıştırın. Kök komut `xec test-docker` komutuna devreder. Docker Compose, PostgreSQL ve MySQL sağlar.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

CI zaten özel test servisleri sağlıyorsa, sunucuları ve portları yapılandırın, hazır olmalarını bekleyin ve test paketini doğrudan çalıştırın.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Kullanımdan Kaldırma Bildirimleri {#deprecation-notices}

### 1. Eklentilerle Doğrudan Kysely Örneği Kullanımı (Yumuşak Kullanımdan Kaldırma) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Kullanımdan Kaldırılan Nedir:**
Eklenti kullanırken Repository veya DAL'a ham Kysely örnekleri geçmek.

**Mevcut Davranış (v0.7):**
Hâlâ çalışır, ancak eklentiler DAL içindeki sorgulara araya girmez.

**Önerilen Yaklaşım:**
Eklenti desteği için `createExecutor()` kullanın:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Zaman Çizelgesi:**
- v0.7: Yumuşak kullanımdan kaldırma (dokümanlarda uyarı)
- v0.8: Konsolda kullanımdan kaldırma uyarısı
- v1.0: Eklentiler için executor zorunlu hale gelebilir

### 2. @kysera/dialects İçindeki Yardımcı Fonksiyonlar (Yumuşak Kullanımdan Kaldırma) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Kullanımdan Kaldırılan Nedir:**
`tableExists(db, table, dialect)` gibi yardımcı fonksiyonlar.

**Önerilen Yaklaşım:**
Bağdaştırıcı (adapter) kalıbını kullanın:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**Zaman Çizelgesi:**
- v0.7: Yumuşak kullanımdan kaldırma (dokümanlarda öneri)
- Gelecek sürümler: Bağdaştırıcı kalıbı lehine kaldırılabilir

## Sorun Giderme {#troubleshooting}

### Sorun: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Neden:** Eksik eş bağımlılık (peer dependency).

**Çözüm:** `@kysera/executor` paketini yükleyin:

```bash
pnpm add @kysera/executor
```

### Sorun: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Neden:** MSSQL'in `OFFSET/FETCH NEXT` sözdizimi bir ORDER BY yan tümcesi gerektirir.

**Çözüm:** Sorgunuza `.orderBy()` ekleyin:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### Sorun: DAL Sorgularında Eklentiler Uygulanmıyor {#issue-plugins-not-applying-in-dal-queries}

**Neden:** Executor yerine ham Kysely örneği geçilmesi.

**Çözüm:** Bir executor oluşturun ve bunu DAL sorgularına geçin:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Sorun: Testlerde Bellek Sızıntısı {#issue-memory-leak-in-tests}

**Neden:** Testlerden sonra executor'ın sonlandırılmaması.

**Çözüm:** Temizlik aşamasında `destroyExecutor(executor)` çağırın:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### Sorun: Yükseltme Sonrası Tip Hataları {#issue-type-errors-after-upgrade}

**Neden:** Güncel olmayan tip tanımları.

**Çözüm:** Önbellekleri temizleyin ve yeniden derleyin:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## Performans Değerlendirmeleri {#performance-considerations}

### Eklenti Olmadığında Sıfır Ek Yük {#zero-overhead-when-no-plugins}

Kayıtlı eklenti olmadığında veya eklentiler kesici (interceptor) kullanmadığında yürütücü (executor) **sıfır ek yüke** sahiptir:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Eklenti Kesme Ek Yükü {#plugin-interception-overhead}

Karşılaştırma (benchmark) sonuçları (yalın Kysely ile kıyaslandığında):

| Senaryo                       | Ek Yük |
| ----------------------------- | ------ |
| Yalın Kysely                  | 1.0x   |
| Eklentisiz yürütücü           | ~1.0x  |
| 1 eklentili yürütücü          | ~1.1x  |
| 3 eklentili yürütücü          | ~1.2x  |
| 5 eklentili yürütücü          | ~1.3x  |

**Optimizasyon:** Belirli eklentileri global olarak değil, yalnızca ihtiyaç duyulan yerlerde kullanın.

### İşlem (Transaction) Performansı {#transaction-performance}

İşlemler (transaction), eklentileri minimum ek yük ile devralır:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Test Güncellemeleri {#testing-updates}

### Çoklu Veritabanı Testi {#multi-database-testing}

Mevcut Kysera kod tabanında PostgreSQL ve MySQL ile birlikte deneysel SQL Server desteğini de dahil etmek için aynı [Docker kurulumunu](/tr/docs/guides/multi-database#docker-setup)
`--mssql` bayrağı ile kullanın. Xec başlatma, test çalıştırma ve temizleme işlemlerini üstlenir.

```bash
pnpm test:docker --mssql
```

### Test Yardımcı Araçları {#test-utilities}

v0.7'deki yeni test yardımcı araçları:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## Sonraki Adımlar {#next-steps}

v0.7 sürümüne geçiş yaptıktan sonra:

1. **Yürütücü (Executor) Dokümantasyonunu Okuyun:** [API Referansı](/tr/docs/api/executor)
2. **Eklenti Yeteneklerini Keşfedin:** [Eklentilere Genel Bakış](/tr/docs/plugins/overview)
3. **En İyi Uygulamaları İnceleyin:** [En İyi Uygulamalar Kılavuzu](/tr/docs/guides/best-practices)
4. **CQRS-lite Desenini Deneyin:** [Repository vs DAL Kılavuzu](/tr/docs/guides/dal-vs-repository)
5. **MSSQL Desteğini Kontrol Edin:** [Dialects API](/tr/docs/api/dialects)

## Yardım Alma {#getting-help}

Geçiş sırasında sorunlarla karşılaşırsanız:

- **Dokümantasyon:** [API Referansına](/tr/docs/api/overview) göz atın
- **GitHub Issues:** [Hata bildirin veya soru sorun](https://github.com/kysera-dev/kysera/issues)

## Ayrıca Bakınız {#see-also}

- [Executor API](/tr/docs/api/executor) - Eksiksiz yürütücü (executor) referansı
- [Repository API](/tr/docs/api/repository) - Repository deseni referansı
- [DAL API](/tr/docs/api/dal) - İşlevsel DAL referansı
- [En İyi Uygulamalar](/tr/docs/guides/best-practices) - Üretim ortamı desenleri
- [Repository vs DAL](/tr/docs/guides/dal-vs-repository) - Desen karşılaştırması
- [Sayfalama Kılavuzu](/tr/docs/guides/pagination) - MSSQL sayfalama desteği
- [Dialects API](/tr/docs/api/dialects) - Çoklu veritabanı desteği
