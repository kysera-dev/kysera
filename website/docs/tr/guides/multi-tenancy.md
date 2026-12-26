---
title: "RLS ile Çoklu Kiracılık"
description: "RLS eklentisi ile kiracı izolasyonu, kiracı başına şema kapsamı belirleme ve yerel PostgreSQL RLS"
slug: "/tr/docs/guides/multi-tenancy"
locale: "tr"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# RLS ile Çoklu Kiracılık {#multi-tenancy-with-rls}

Bu rehber, Kysera ile çok kiracılı (multi-tenant) bir uygulama geliştirmeyi adım adım anlatır: izolasyon mimarisi seçimi, `@kysera/rls` ile satır tabanlı izolasyon uygulama, `@kysera/executor` ile şema bazlı kapsam belirleme ve isteğe bağlı olarak yerel PostgreSQL RLS politikaları oluşturma.

## Mimari Seçimi {#choosing-an-architecture}

**Satır tabanlı izolasyon** — tüm kiracılar aynı tabloları paylaşır; kiracıya ait her satırda bir `tenant_id` sütunu bulunur ve [RLS eklentisi](/tr/docs/plugins/rls) sorgulara otomatik olarak `WHERE tenant_id = ...` koşulunu ekler. Tek şema, tek migration yolu, tek bağlantı havuzu. Çok sayıda küçük kiracıya sahip SaaS uygulamaları için doğru varsayılan seçimdir.

**Kiracı başına şema (Schema-per-tenant)** — her kiracı, özdeş tablolara sahip kendi PostgreSQL şemasına sahip olur; sorgular `executor.withSchema('tenant_x')` ile kapsama alınır. Daha güçlü fiziksel ayrım ve kiracı başına kolay dışa aktarma/silme sağlar, ancak migration işlemlerinin her kiracı için bir kez çalıştırılmasını gerektirir. Daha az sayıda, daha büyük kiracılar için veya izolasyon gereksinimleri ayrı ad alanları (namespace) gerektirdiğinde bu mimariyi seçin.

Bu iki yaklaşım bir arada kullanılabilir: az sayıda paylaşılan şema içinde satır tabanlı izolasyon çalıştırabilirsiniz.

## Uçtan Uca Satır Tabanlı İzolasyon {#row-based-isolation-end-to-end}

Aşağıdaki örnekler bu şemayı kullanır:

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. Politikaları Tanımlama {#1-define-policies}

`defineRLSSchema`, tablo bazında bir politika haritasını doğrular ve döndürür. Politikalar oluşturucu (builder) fonksiyonlarla tanımlanır:

- `filter(operation, condition, options?)` — WHERE koşulları ekler; `operation` değeri `'read'` veya `'all'` olur. Koşul **senkron olmalıdır** ve sütun/değer çiftlerinden oluşan bir nesne döndürmelidir.
- `allow(operation | operations[], condition, options?)` — koşul doğru olduğunda erişim izni verir (update/delete için etkilenen satır üzerinde değerlendirilir).
- `deny(operation, condition?, options?)` — koşul doğru olduğunda erişimi engeller; allow politikalarından önce çalışır (varsayılan öncelik 100). Koşul verilmezse her zaman reddeder.
- `validate('create' | 'update' | 'all', condition, options?)` — yürütmeden önce değişiklik (mutation) verilerini kontrol eder.

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

Repository değişiklikleri varsayılan olarak `defaultDeny: true` kullanır. Bir doğrulayıcı yazma işlemini reddedebilir, ancak yine de eşleşen bir `allow` politikası gereklidir. Eksik bir `tenantId`, kiracı koşulunu asla kaldırmamalıdır. Yukarıdaki boş dizi hiçbir satırla eşleşmez.

### 2. Executor Oluşturma {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

Kullanışlı `rlsPlugin` seçenekleri (`schema` dışındakilerin tümü isteğe bağlıdır): eklentinin hangi tablolara dokunacağını belirlemek için `tables` / `excludeTables`, **tüm** tablolarda RLS'yi atlayan roller için `bypassRoles`, her politika kararını günlüğe kaydetmek için `auditDecisions: true`, `onViolation` geri çağrısı (callback) ve değişiklik korumalarının gerçekleştirdiği satır aramaları için `primaryKeyColumn` (varsayılan `'id'`).

### 3. İstek Kapsamlı Bağlam Oluşturma {#3-establish-request-scoped-context}

Eklenti, kiracı kimliğini `AsyncLocalStorage` destekli bir bağlamdan okur. İşleyici içindeki her sorgunun (Repository, DAL veya doğrudan executor üzerinden) kiracı kimliklerini elden ele geçirmeye gerek kalmadan filtrelenmesi için her isteği `rlsContext.run` / `rlsContext.runAsync` ile sarmalayın:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext`, `userId` değerinin mevcut olduğunu ve `roles` değerinin bir dizi olduğunu doğrular. Auth nesnesi ayrıca `organizationIds`, `permissions`, `attributes` ve `isSystem` alanlarını da kabul eder.

### 4. Neyin Nerede Uygulandığı (0.9) {#4-what-is-enforced-where-09}

v0.9 sürümünden bu yana, filtre politikaları **SELECT'in yanı sıra UPDATE ve DELETE için de SQL düzeyinde** uygulanmaktadır — hangi yoldan (Repository, DAL, ham executor) gönderilirse gönderilsin hiçbir değişiklik sorgusu çağıranın filtre kapsamı dışındaki satırlara dokunamaz, çünkü aynı koşullar ifadenin WHERE yan tümcesine eklenir.

INSERT işleminin daraltılacak bir WHERE yan tümcesi yoktur; bu nedenle değer düzeyindeki kontroller (`validate` ve `allow` politikaları), repository metot sarmalayıcılarında (`createORM` ile oluşturulan repository'lerdeki `create` / `update` / `delete`) çalışır. Doğrudan DAL veya executor üzerinden ekleme yapıyorsanız, değer düzeyinde denetimi korumak için oluşturma işlemlerini bir repository üzerinden yönlendirin — veya bunları [yerel PostgreSQL RLS](#native-postgresql-rls) ile destekleyin.

Eklenti tarafından genişletilen repository'ler ayrıca iki yardımcı metot kazanır:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Sistem İşleri {#5-system-jobs}

İki farklı durum söz konusudur:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true` tüm politikaları atlar; ham bağlantı kaçış yolundan farklı olarak bağlama bağlıdır ve denetim günlüklerinde (audit logs) görünür.

### 6. Politikaları Veritabanı Olmadan Test Etme {#6-test-policies-without-a-database}

Test araçları ana `@kysera/rls` giriş noktasından dışa aktarılır:

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester` ayrıca `testPolicy(table, policyName, context)`, `listPolicies(table)` ve `getTables()` metotlarını da sunar.

## Kiracı Başına Şema {#schema-per-tenant}

Şema tabanlı izolasyon için sorguları `withSchema` ile kapsama alın — döndürülen örnek tam eklenti yakalamasını (plugin interception) korur — ve şemaları merkezi olarak doğrulamak ve varsayılan değeri belirlemek için `@kysera/executor` içindeki yerleşik `schemaPlugin` eklentisini kullanın:

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

Notlar:

- `schemaPlugin`, CONTEXT katmanında çalışır (öncelik 1100, güvenlik eklentilerinden önce) ve ayrıca dinamik yönlendirme için bir `resolveSchema(context)` fonksiyonu ile başlatma sırasında kontrol edilen asenkron bir `validateSchema` kancası (hook) kabul eder. Diğer eklentiler sonucu `getResolvedSchema(context)` üzerinden okuyabilir.
- `withSchema` proxy'leri executor başına en fazla **100 şema** ile sınırlı bir LRU önbelleğinde saklanır; bu sınırın ötesinde, en az yakın zamanda kullanılan proxy talep üzerine yeniden oluşturulur. İstek başına `withSchema` çağırmak düşük maliyetlidir.
- Migration işlemleri her kiracı şeması için bir kez çalıştırılmalıdır — dağıtım hattınızda (deploy pipeline) bunu hesaba katın.

## Yerel PostgreSQL RLS {#native-postgresql-rls}

PostgreSQL üzerinde derinlemesine savunma (defense in depth) için politikaları doğrudan veritabanında zorunlu kılabilirsiniz; böylece uygulamayı atlayan bağlantılar (psql, BI araçları) bile kısıtlanır. `@kysera/rls/native` alt yolu, aynı şema nesnesinden DDL ifadelerini üretir.

Yerel üretim yalnızca `using` / `withCheck` içinde ham SQL taşıyan `allow` / `deny` politikalarını kapsar — bu alanlar düz politika nesne değişmezlerinde (object literals) bulunur (oluşturucu fonksiyonlar bunları ayarlamaz). `filter` ve `validate` politikaları yalnızca ORM düzeyindedir ve atlanır:

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

Çalışma zamanında uygulama bağlamını PostgreSQL oturum ayarlarına yansıtın. `syncContextToPostgres`, **transaction kapsamlı** olan `set_config(..., true)` kullanır — bunu korunan sorguları çalıştıran transaction içinde çağırın. PostgreSQL bu yerel ayarları commit veya rollback sırasında temizler.

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## Dikkat Edilmesi Gerekenler {#pitfalls}

:::warning

- **Kiracıya açık kodda asla `getRawDb` kullanmayın.** Sarmalanmamış Kysely örneğini döndürür ve RLS dahil *her* eklentiyi atlar. Eklenti iç işleyişi için mevcuttur. Tek bir eklentinin davranışından muaf olmanız gerekiyorsa (ör. geçici olarak silinmiş satırları dahil etmek), `withPluginMetadata(executor, {...})` kullanın — bu diğer tüm eklentileri etkin tutar.
- **`withPluginMetadata` RLS'yi devre dışı bırakamaz.** Metadata kanalına kimlik doğrulaması olmadan herhangi bir çağıran tarafından erişilebilir; bu nedenle `@kysera/rls` bunu bilinçli olarak yok sayar. İzin verilen atlamalar bağlama bağlı ve denetlenebilirdir: `ctx.auth.isSystem`, eklenti düzeyinde `bypassRoles`, tablo düzeyinde `skipFor` veya `repo.withoutRLS()`.
- **`requireContext` varsayılan olarak `true` değerindedir.** Bağlam olmadan yapılan bir sorgu `RLSContextError` fırlatır — güvenli varsayılan budur; arka plan işlerindeki hataları susturmak için bunu kapatmayın, bunun yerine işe bir sistem bağlamı verin. `allowUnfilteredQueries: false` değerini korurken `requireContext: false` ayarlarsanız, bağlamsız SELECT/UPDATE/DELETE ifadeleri imkansız bir koşul alır ve sıfır satırla eşleşir.
- **Filtre koşulları senkrondur.** Asenkron olan her şeyi (ör. bir kiracı sorgulaması) bağlamı oluşturmadan *önce* getirin ve filtrenin içinde bunu `ctx.auth` üzerinden okuyun.

:::

## İlgili Kaynaklar {#related}

- [RLS Eklentisi](/tr/docs/plugins/rls) — tam eklenti dokümantasyonu
- [@kysera/rls API Referansı](/tr/docs/api/rls)
- [Çok Kiracılı SaaS Örneği](/tr/docs/examples/multi-tenant-saas)
- [Çoklu Veritabanı Yapılandırması](/tr/docs/guides/multi-database)
