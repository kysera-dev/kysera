---
title: "Sorun Giderme ve SSS"
description: "Kysera için yaygın sorunlar, çözümler ve sıkça sorulan sorular"
slug: "/tr/docs/guides/troubleshooting"
locale: "tr"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Sorun Giderme ve SSS {#troubleshooting-faq}

Bu rehber, Kysera kullanırken karşılaşabileceğiniz yaygın sorunları ele alır ve çözümler ile geçici çözüm yolları sunar.

## Sorun Giderme {#troubleshooting}

### Yaygın Hatalar {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Neden:** Microsoft SQL Server, offset sayfalama kullanırken bir `ORDER BY` yan tümcesi gerektirir.

**Çözüm:** Sayfalama yöntemlerini çağırmadan önce her zaman `.orderBy()` ekleyin:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

Sayfalama yardımcılarını kullanırken:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### "Invalid pagination cursor" hataları {#invalid-pagination-cursor-errors}

**Neden:** İmleç (cursor) farklı bir sorgudan geliyordur veya bozulmuş/değiştirilmiştir.

**Çözüm:** İmlecin `orderBy` içinde belirtilen sütunlarla eşleştiğinden emin olun:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Önemli:** İmleçler sorguya özgüdür ve farklı sorgular veya sütun sıralamaları arasında yeniden kullanılamaz.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Neden:** Eksik bağımlılık. Eklenti işlevselliği için executor paketi gereklidir.

**Çözüm:** Executor paketini yükleyin:

```bash
pnpm add @kysera/executor
```

Tüm paketlerin güncel olduğundan emin olun:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Eklenti sorguları yakalamıyor {#plugin-not-intercepting-queries}

**Neden:** Executor yerine ham Kysely örneği kullanılıyordur.

**Çözüm:** Eklentilerinizle birlikte bir executor oluşturun ve onu kullanın:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Repository deseni için:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

DAL deseni için:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Diyalekte özgü kodda tür hataları {#type-errors-with-dialect-specific-code}

**Neden:** Boolean ve veri türü işleme biçimi veritabanları arasında farklılık gösterir.

**Çözüm:** Diyalekte özgü değerler veya yardımcı araçlar kullanın:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### MSSQL ile bağlantı zaman aşımı {#connection-timeout-with-mssql}

**Neden:** Veritabanı mevcut değildir, bağlantı dizesi hatalıdır veya ağ sorunları vardır.

**Çözüm:** Tedious yapılandırmanızı ve veritabanının var olduğunu doğrulayın:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Mevcut değilse veritabanını oluşturun:

```sql
CREATE DATABASE kysera_test;
```

---

### Performans Sorunları {#performance-issues}

#### Büyük veri kümelerinde yavaş offset sayfalama {#slow-offset-pagination-on-large-datasets}

**Sorun:** Veritabanı satırları tarayıp atlamak zorunda kaldığı için offset arttıkça offset sayfalama yavaşlar.

**Çözüm:** Büyük veri kümeleri için imleç tabanlı sayfalama kullanın:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Kıyaslama (Benchmark):** İmleç sayfalama konumdan bağımsız olarak ~1-2ms sorgu süresini korurken, offset sayfalama büyük offset değerlerinde 100ms+ sürelere düşebilir.

---

#### Büyük sonuç kümelerinde bellek sorunları {#memory-issues-with-large-result-sets}

**Sorun:** Binlerce satırı belleğe yüklemek yetersiz bellek (out-of-memory) hatalarına neden olur.

**Çözüm:** Kysely'nin yerleşik akışını (streaming) kullanın veya sayfa boyutlarını sınırlayın:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Not:** Kysera ayrı bir `executeStream` yardımcı aracı sağlamaz. Büyük veri kümelerini akışla işlemek için doğrudan Kysely'nin yerleşik `.stream()` yöntemini kullanın.

---

#### Eklentilerle yavaş sorgular {#slow-queries-with-plugins}

**Sorun:** Birbirine zincirlenen birden fazla eklenti sorguları yavaşlatır.

**Çözüm:** Eklenti yürütme sırası `priority` değerine göre sabittir (yüksek olan önce çalışır: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — geçirdiğiniz dizinin sırası önemli değildir. Şunlarla optimize edin:

1. Eklenti tarafından filtrelenen sütunlarda veritabanı indeksleri kullanma
2. `@kysera/debug` içinden `withDebug` ile profil çıkarma

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## SSS {#faq}

### Genel Sorular {#general-questions}

#### S: Kysera'yı executor olmadan kullanabilir miyim? {#q-can-i-use-kysera-without-the-executor}

**C:** Evet, ancak eklentiler sorguları yakalamaz. Çekirdek yardımcı araçlar (sayfalama, hata ayrıştırma, günlükleme) ham Kysely ile çalışır:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Tam eklenti işlevselliği (soft-delete, RLS, audit vb.) için `createExecutor()` kullanın.

---

#### S: Hangi veritabanları destekleniyor? {#q-which-databases-are-supported}

**C:** Kysera, Kysely'nin desteklediği tüm veritabanlarını destekler:

| Veritabanı         | Test Edildi | Notlar                                     |
| ------------------ | ----------- | ------------------------------------------ |
| PostgreSQL         | ✅          | Birincil geliştirme hedefi                 |
| MySQL              | ✅          | Tam destek                                 |
| SQLite             | ✅          | Boolean değerler 1/0 kullanır              |
| MSSQL (SQL Server) | ✅          | OFFSET için ORDER BY gerektirir            |
| PlanetScale        | ⚠️          | MySQL uyumlu                               |
| CockroachDB        | ⚠️          | PostgreSQL uyumlu                          |
| Oracle             | ❓          | Test edilmedi, Kysely üzerinden çalışmalı  |

---

#### S: Farklı veritabanları arasında farklı boolean türlerini nasıl yönetirim? {#q-how-do-i-handle-different-boolean-types-across-databases}

**C:** Diyalekte özgü değerler kullanın veya soyutlama yardımcı araçları oluşturun:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### S: Birden fazla eklentiyi birlikte kullanabilir miyim? {#q-can-i-use-multiple-plugins-together}

**C:** Evet, `createExecutor()` işlevine bir dizi geçirin:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

`timestampsPlugin` ve `auditPlugin` eklentilerinin yalnızca `extendRepository` üzerinden çalıştığını unutmayın — doğrudan executor veya DAL sorgularında hiçbir şey yapmazlar. Otomatik zaman damgaları ve denetim günlüğü (audit logging) elde etmek için `createORM()` ve `orm.createRepository()` ile oluşturulan repository'leri kullanın.

Dizi sırası önemli değildir: yürütme sırası her eklentinin `priority` değerinden çözümlenir (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### S: Testleri birden fazla veritabanına karşı nasıl çalıştırırım? {#q-how-do-i-run-tests-against-multiple-databases}

Bu komutları yerel bir Docker motoru ve Compose ile Kysera deposunun kök dizininde çalıştırın. Önizleme, Docker ile iletişim kurmadan adımları listeler.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

`test:docker` betiği `xec test-docker` komutunu çağırır. Tek kullanımlık bir PostgreSQL ve MySQL projesi başlatır, hazır olmasını bekler, serileştirilmiş test paketini çalıştırır ve temizler. `--mssql` seçeneği deneysel SQL Server ekler. Ayrıntılar için [Docker kurulumu](/tr/docs/guides/multi-database#docker-setup) bölümüne bakın.

Mevcut özel test servisleri için önce bunların ana bilgisayarlarını ve bağlantı noktalarını ayarlayın. PostgreSQL'i seçmek ve diğer ağ servislerinin keşfini devre dışı bırakmak için `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db` kullanın. Ayarlanmamış bir bayrak yerel bir bağlantı noktası yoklamasını tetikleyebilir.

Ayrı bir uygulama test paketinde, her servis için açık katılım (opt-in) bayrakları kullanın.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### S: Maksimum sayfa boyutu nedir? {#q-whats-the-maximum-page-size}

**C:** Maksimum değer **sayfa başına 10.000 öğedir**. Daha yüksek sınırlar dahili olarak kısıtlanır — üst sınır modüle özeldir (module-private), bu nedenle içe aktarılamaz veya yapılandırılamaz:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Neden bu sınır var?**

- Kazara oluşan bellek sorunlarını önler
- Veritabanını maliyetli sorgulardan korur
- Büyük veri kümeleri için imleç sayfalamayı teşvik eder

**Geçersiz kılmak için (önerilmez):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Repository ve DAL Soruları {#repository--dal-questions}

#### S: Repository mi yoksa DAL mı kullanmalıyım? {#q-should-i-use-repository-or-dal}

**C:** İkisini birlikte kullanın (CQRS-lite deseni):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Repository ne zaman kullanılmalı:**
- CRUD işlemleri
- Zod doğrulaması gerektiğinde
- Tür güvenli mutasyonlar
- Tekil varlıklarla çalışırken

**DAL ne zaman kullanılmalı:**
- Karmaşık birleştirmeler (joins)
- Toplamalar (aggregations)
- Özel sorgular
- Salt okunur işlemler

---

#### S: Repository ve DAL arasında eklentileri nasıl paylaşırım? {#q-how-do-i-share-plugins-between-repository-and-dal}

**C:** Executor eklenti paylaşımını sağlar:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### S: Belirli sorgular için eklentileri devre dışı bırakabilir miyim? {#q-can-i-disable-plugins-for-specific-queries}

**C:** Evet — ham Kysely örneği ile tüm eklentileri atlayın veya sorgu başına meta verilerle tek bir eklentinin davranışından çıkın:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Alternatif olarak, sorgu başına eklenti meta verilerini kullanın — `includeDeleted` ayarlandığında soft-delete kendi filtresini atlar:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Eklenti Soruları {#plugin-questions}

#### S: Özel eklentileri nasıl oluştururum? {#q-how-do-i-create-custom-plugins}

**C:** `@kysera/executor` içinden `Plugin` arayüzünü uygulayın:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Kysera eklentileri sorgu AST'lerini değil, **sorgu oluşturucuları** (`interceptQuery`) yakalar. `transformQuery` kancası Kysely'nin kendi `KyselyPlugin` API'sine aittir — AST düzeyinde dönüşümlere ihtiyacınız varsa bir Kysely eklentisi yazın ve `db.withPlugin()` ile bağlayın.

Örnekler için mevcut eklentilere bakın:
- `@kysera/soft-delete` - Basit WHERE yan tümcesi enjeksiyonu
- `@kysera/rls` - Kiracı (tenant) tabanlı filtreleme
- `@kysera/audit` - Repository genişletme yöntemleri (denetim günlüğü + geri yükleme)

---

#### S: Eklentiler transaction'lar ile çalışır mı? {#q-do-plugins-work-with-transactions}

**C:** Evet, eklentiler transaction'lar içinde korunur:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Repository için:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Ek Kaynaklar {#additional-resources}

- [Temel Kavramlar](/tr/docs/core-concepts/overview)
- [Sayfalama Rehberi](/tr/docs/guides/pagination)
- [Hata Yönetimi Rehberi](/tr/docs/core-concepts/error-handling)
- [Eklenti Geliştirme](/tr/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Hâlâ sorun mu yaşıyorsunuz?** Şunlarla birlikte [GitHub'da bir sorun bildirin](https://github.com/kysera-dev/kysera/issues/new):
- Kysera sürümü (`@kysera/core`, `@kysera/executor` vb.)
- Veritabanı türü ve sürümü
- En az yeniden üretilebilir kod (minimal reproduction)
- Hata mesajları ve yığın izleri (stack traces)
