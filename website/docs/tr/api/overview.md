---
title: "API Genel Bakışı"
description: "Tüm Kysera paketleri için API referansı genel bakışı"
slug: "/tr/docs/api/overview"
locale: "tr"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# API Referansı {#api-reference}

Tüm Kysera paketleri için eksiksiz API dokümantasyonu.

:::info{title="Kysera Nedir?"}
Kysera, geleneksel bir ORM değil, Kysely üzerine inşa edilmiş **tip güvenli bir veri erişim araç setidir**. Kysely'nin hafif felsefesini ve tam SQL kontrolünü korurken, yaygın veritabanı özellikleri için birleştirilebilir desenler (Repository, DAL) ve eklentiler sunar.
:::

:::tip{title="Birleşik Yürütme Katmanı"}
Kysera artık `@kysera/executor` tarafından desteklenen bir **Birleşik Yürütme Katmanı** (Unified Execution Layer) içerir. Bu temel paket, sorgu yakalama (query interception) aracılığıyla eklentilerin hem Repository hem de DAL desenleriyle sorunsuz çalışmasını sağlar. [Mimari hakkında daha fazla bilgi edinin](#architecture-overview).
:::

## Mimariye Genel Bakış {#architecture-overview}

Kysera, temelinde `@kysera/executor` bulunan katmanlı bir mimari izler:

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**Temel Kavramlar:**

- **@kysera/executor**, Kysely örneklerini eklenti yakalama yetenekleriyle sarmalar
- **Sorgu yakalayıcılar** (ör. soft-delete filtreleri, RLS politikaları), hem Repository hem de DAL kodunda executor üzerinden desteklenen builder çağrılarına uygulanır. Bkz. [yakalama sınırları](/tr/docs/api/executor#limitations).
- **Repository uzantıları**, `repo.softDelete()` ve `repo.restore()` gibi yöntemler sağlar ve zaman damgaları ile denetim günlüklemesi için repository yazma işlemlerini sarmalar.

## Paket Dizini {#package-index}

### Çekirdek Paketler {#core-packages}

| Paket                                         | Açıklama                                                      | Paket Boyutu |
| --------------------------------------------- | ------------------------------------------------------------- | ------------ |
| [@kysera/core](/tr/docs/api/core)             | Çekirdek yardımcılar - hatalar, sayfalama, günlükleyici, tipler | ~8 KB        |
| [@kysera/executor](/tr/docs/api/executor)     | **Temel**: Birleşik eklenti yürütme katmanı                   | ~8 KB        |
| [@kysera/repository](/tr/docs/api/repository) | Doğrulama destekli Repository deseni                          | ~22 KB       |
| [@kysera/dal](/tr/docs/api/dal)               | Fonksiyonel Veri Erişim Katmanı (DAL)                         | ~4 KB        |

### Altyapı Paketleri {#infrastructure-packages}

| Paket                                         | Açıklama                                                            | Paket Boyutu |
| --------------------------------------------- | ------------------------------------------------------------------- | ------------ |
| [@kysera/infra](/tr/docs/api/infra)           | Sağlık kontrolleri, yeniden deneme, devre kesici, düzgün kapatma    | ~12 KB       |
| [@kysera/dialects](/tr/docs/api/dialects)     | Lehçeye özgü yardımcılar - PostgreSQL, MySQL, SQLite, MSSQL         | ~22 KB       |
| [@kysera/debug](/tr/docs/api/debug)           | Sorgu günlükleme, profilleme, SQL biçimlendirme                     | ~5 KB        |
| [@kysera/testing](/tr/docs/api/testing)       | Test yardımcıları ve fabrikalar (factories)                         | ~6 KB        |
| [@kysera/migrations](/tr/docs/api/migrations) | Veritabanı migration sistemi                                        | ~12 KB       |

### Eklenti Paketleri {#plugin-packages}

| Paket                                           | Açıklama                                    | Paket Boyutu |
| ----------------------------------------------- | ------------------------------------------- | ------------ |
| [@kysera/soft-delete](/tr/docs/api/soft-delete) | Geçici silme (soft delete) işlevselliği     | ~4 KB        |
| [@kysera/timestamps](/tr/docs/api/timestamps)   | Otomatik zaman damgası yönetimi             | ~4 KB        |
| [@kysera/audit](/tr/docs/api/audit)             | Kapsamlı denetim günlüklemesi               | ~12 KB       |
| [@kysera/rls](/tr/docs/api/rls)                 | Çok kiracılı yapılar için Satır Düzeyinde Güvenlik (RLS) | ~53 KB |

## @kysera/core {#kyseracore}

Hata yönetimi, sayfalama ve günlükleme (logging) dahil çekirdek yardımcılar.

| Modül                                       | Açıklama                                    |
| ------------------------------------------- | ------------------------------------------- |
| [Hatalar](/tr/docs/api/core/errors)         | Çoklu veritabanı hata ayrıştırma            |
| [Sayfalama](/tr/docs/api/core/pagination)   | Offset ve cursor tabanlı sayfalama          |
| [Günlükleyici](/tr/docs/api/core/logger)    | Yapılandırılabilir günlükleme arayüzü       |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Paket Bağımlılıkları {#package-dependencies}

Bağımlılık hiyerarşisini anlamak doğru paketleri seçmenize yardımcı olur. Düz oklar çalışma zamanı (runtime) bağımlılıklarını; kesikli oklar eş (peer) bağımlılıkları veya yalnızca tip (type-only) içe aktarmalarını gösterir:

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

Dört eklenti paketinin tümü çalışma zamanında `@kysera/core` paketine bağımlıdır ve `Plugin` arayüzü için `@kysera/executor` paketini zorunlu peer bağımlılık olarak bildirir; `@kysera/audit`, `@kysera/rls` ve `@kysera/timestamps` ayrıca repository uzantıları için `@kysera/repository` paketini peer olarak bildirir. Altyapı katmanında her paket `@kysera/core` paketine bağımlıdır ve `@kysera/testing` ek olarak `@kysera/executor` ve `better-sqlite3` paketlerini peer olarak bildirir.

:::note
`@kysera/core`, npm `dependencies` alanında `@kysera/executor` paketini listeler ancak yalnızca ondan tipleri içe aktarır — çekirdek paket derlemelerine (bundles) hiçbir executor çalışma zamanı kodu dahil edilmez.
:::

**Eklenti Yetenekleri:**

| Eklenti Özelliği                              | Repository ile Çalışır | DAL ile Çalışır            |
| --------------------------------------------- | ---------------------- | -------------------------- |
| Sorgu Yakalayıcılar (`interceptQuery`)        | ✅ Evet                | ✅ Evet (executor ile)     |
| Repository Uzantıları (`extendRepository`)    | ✅ Evet                | ❌ Hayır                   |

**Örnekler:**

- `@kysera/soft-delete`: Otomatik filtreleme her ikisinde de çalışır; `repo.softDelete()` yöntemi yalnızca Repository'de çalışır
- `@kysera/rls`: RLS politikaları her ikisinde de çalışır; doğrulama yöntemleri yalnızca Repository'de çalışır
- `@kysera/timestamps`: Yalnızca Repository (sorgu yakalama gerekmez)
- `@kysera/audit`: Yalnızca Repository (sorgu yakalama gerekmez)

## @kysera/executor {#kyseraexecutor}

**Temel paket** - Eklentilerin hem Repository hem de DAL desenleriyle çalışmasını sağlayan birleşik eklenti yürütme katmanı. [Tam Dokümantasyon →](/tr/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Temel Kavram:** Kysely örneklerini eklenti yakalama ile sarmalayarak, tam tip güvenliğini korurken yürütme öncesinde otomatik sorgu değişikliğine (filtreleme, politikalar) olanak tanır.

**Temel Özellikler:**

- Hiçbir yakalayıcı eklenti kayıtlı değilken sıfır ek yük
- Otomatik eklenti doğrulaması (çakışmalar, bağımlılıklar, döngüsel bağımlılıklar)
- Transaction yayılımı - eklentiler transaction'larda otomatik olarak çalışır
- Eklenti önceliği ve bağımlılık çözümlemesi
- Gerektiğinde yakalayıcıları atlamak için `getRawDb()`

**Hızlı Örnek:**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

Tam eklenti desteğine sahip tip güvenli repository deseni uygulaması. [Tam Dokümantasyon →](/tr/docs/api/repository)

| Modül                                             | Açıklama                         |
| ------------------------------------------------- | -------------------------------- |
| [Fabrika](/tr/docs/api/repository/factory)        | Repository fabrika fonksiyonları |
| [Doğrulama](/tr/docs/api/repository/validation)   | Doğrulama yardımcıları           |
| [Tipler](/tr/docs/api/repository/types)           | Tip tanımlamaları                |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Eklenti Entegrasyonu:** Dahili olarak `@kysera/executor` kullanır; hem sorgu yakalayıcıları (`interceptQuery`) hem de repository uzantılarını (`extendRepository`) destekler.

## @kysera/dal {#kyseradal}

`KyseraExecutor` aracılığıyla sorgu yakalayıcı desteğine sahip, birleştirilebilir sorgular için Fonksiyonel Veri Erişim Katmanı. [Tam Dokümantasyon →](/tr/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Eklenti Entegrasyonu:** Sorgu yakalayıcı eklentilerini (soft-delete, RLS vb.) desteklemek için `@kysera/executor` ile birlikte çalışır. Repository uzantı eklentileri DAL'da kullanılamaz.

## @kysera/dialects {#kyseradialects}

PostgreSQL, MySQL, SQLite ve MSSQL için lehçeye özgü yardımcılar. [Tam Dokümantasyon →](/tr/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**Temel Kavram:** Lehçeye özgü işlemler için birleşik bir adaptör arayüzü sağlayarak PostgreSQL, MySQL, SQLite ve MSSQL genelinde çalışan taşınabilir kod yazılmasını mümkün kılar.

**Temel Özellikler:**

- Desteklenen tüm lehçeler için birleşik adaptör arayüzü
- Bağlantı URL'si ayrıştırma ve oluşturma
- Veritabanı iç gözlemi (`tableExists`, `getTableColumns`, `getTables`)
- Hata algılama (unique, foreign key, not-null kısıtlamaları)
- Lehçeye özgü SQL yardımcıları (`escapeIdentifier`, `getCurrentTimestamp`, `formatDate`)
- Test yardımcıları (`truncateAllTables`, `getDatabaseSize`)

**Hızlı Örnek:**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

Üretim (production) uygulamaları için altyapı yardımcıları.

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

Hata ayıklama ve profilleme yardımcıları.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Kysera uygulamaları için test yardımcıları.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Veritabanı migration sistemi.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Eklenti Paketleri {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Kayıtları kalıcı olarak kaldırmadan silinmiş olarak işaretleyin.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Otomatik zaman damgası yönetimi.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Kapsamlı denetim günlüklemesi (audit logging).

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

Çok kiracılı (multi-tenant) uygulamalar için Satır Düzeyinde Güvenlik (Row-Level Security).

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
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## Hızlı Başvuru {#quick-reference}

### Repository Oluşturma {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

Ham Zod şemaları, `schemas` tarafından beklenen `ValidationSchema` arayüzünü karşılamaz — bunları `zodAdapter()` (veya diğer doğrulayıcılar için `valibotAdapter()` / `typeboxAdapter()`) ile sarmalayın.

### Eklentileri Kullanma (Birleşik Yaklaşım) {#using-plugins-unified-approach}

Birleşik Yürütme Katmanı ile hem Repository hem de DAL genelinde çalışan eklentilere sahip bir executor oluşturun:

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**Önemli Noktalar:**

- **Sorgu yakalayıcı eklentiler** (soft-delete, RLS) → Executor'a ekleyin
- **Repository uzantı eklentileri** (timestamps, audit) → `createORM` içine (eklenti kapsayıcısı) ekleyin
- Tutarlı davranış için her iki desen de aynı sorgu yakalayıcıları paylaşır
- `createORM`, geleneksel bir ORM değil, bir eklenti kapsayıcısı / repository yöneticisidir

### Hata Yönetimi {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### Sağlık Kontrolleri {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### Sayfalama {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### Eklentilerle Transaction'lar {#transactions-with-plugins}

Her yazma işlemi için transaction tutamacını (handle) ve her DAL okuma işlemi için geri çağırma bağlamını (callback context) kullanın.

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## Sürüm Uyumluluğu {#version-compatibility}

| Paket              | Kysely                          | Node.js      | Bun      |
| ------------------ | ------------------------------- | ------------ | -------- |
| 13 kütüphanenin tümü | `>=0.29.0` peer               | `>=22`       | `>=1.0`  |
| `@kysera/cli` 0.10.7 | `^0.29.10` çalışma zamanı bağımlılığı | `>=22.18.0` | `>=1.0`  |

Çalışma alanı Kysely 0.29.10 kullanır. Zod `^4.3.6`, `@kysera/migrations` tarafından gereklidir ve `@kysera/repository` için isteğe bağlıdır. Sürücü ve çalışma zamanı test matrisi için bkz. [Node.js, Bun ve Deno](/tr/docs/guides/runtimes).
## Veritabanı Desteği {#database-support}

Tablo, veritabanı özelliklerini özetler. Tekil yardımcıların desteği değişiklik gösterir. Özellikle [repository upsert yardımcıları](/tr/docs/api/repository#upsert-helpers) açık bir `ON CONFLICT` hedefi gerektirir ve repository, `RETURNING` ifadesini SQL Server `OUTPUT` ifadesine dönüştürmez.

| Özellik                  | PostgreSQL          | MySQL           | SQLite          | MSSQL           |
| ------------------------ | ------------------- | --------------- | --------------- | --------------- |
| RETURNING ifadesi        | Yerleşik            | Öykünülmüş      | Yerleşik        | OUTPUT          |
| JSONB sütunları          | Yerleşik            | JSON türü       | TEXT            | NVARCHAR        |
| Kısmi indeksler          | Destekleniyor       | Sınırlı         | Destekleniyor   | Filtrelenmiş    |
| Satır düzeyinde güvenlik | Yerleşik + Uygulama | Uygulama düzeyi | Uygulama düzeyi | Uygulama düzeyi |
| Boolean türü             | true/false          | 1/0             | 1/0             | BIT (1/0)       |
| Sayfalama                | LIMIT/OFFSET        | LIMIT/OFFSET    | LIMIT/OFFSET    | OFFSET/FETCH    |
