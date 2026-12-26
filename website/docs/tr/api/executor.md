---
title: "@kysera/executor"
description: "Birleşik Yürütme Katmanı API referansı"
slug: "/tr/docs/api/executor"
locale: "tr"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Kysera için Birleşik Yürütme Katmanı - Eklentilerin hem Repository hem de DAL kalıplarıyla sorunsuz çalışmasını sağlayan eklenti farkındalıklı Kysely sarmalayıcısı.

## Kurulum {#installation}

```bash
npm install @kysera/executor kysely
```

## Genel Bakış {#overview}

**Bağımlılıklar:** Yok (peer: kysely >=0.29.0)

`@kysera/executor`, hem Repository hem de DAL kalıplarıyla sorunsuz çalışan birleşik bir eklenti sistemi sunar. Eklentiler etkin olmadığında tam tür güvenliğini ve sıfır ek yükü koruyarak Kysely örneklerini eklenti yakalama (interception) yetenekleriyle sarmalar.

## Temel Özellikler {#key-features}

- **Birleşik Eklenti Sistemi** - Hem Repository hem de DAL için tek bir eklenti mimarisi
- **Sıfır Ek Yük** - Hiçbir yakalayıcı (interceptor) eklenti kayıtlı değilken performans kaybı yok
- **Tür Güvenli** - Kysely türleri korunarak tam TypeScript desteği
- **Transaction Desteği** - Eklentiler transaction'lar boyunca otomatik olarak yayılır
- **Eklenti Doğrulaması** - Çakışmaları, eksik bağımlılıkları ve döngüsel bağımlılıkları tespit eder
- **Çapraz Çalışma Zamanı** - Node.js, Bun ve Deno ile çalışır

## Hızlı Başlangıç {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Yakalanan Metotlar:**

Executor, eklentileri uygulamak için şu Kysely metotlarını yakalar:

- `selectFrom(table)` - SELECT sorguları
- `insertInto(table)` - INSERT sorguları
- `updateTable(table)` - UPDATE sorguları
- `deleteFrom(table)` - DELETE sorguları
- `replaceInto(table)` - MySQL REPLACE sorguları
- `mergeInto(table)` - SQL MERGE sorguları (Kysely 0.28+)

**Tablo referans biçimleri:**

Kysely'nin kabul ettiği her string biçimi anlaşılır — eklentiler, izin listelerinin eşleşmeye devam etmesi için her zaman *temel* tablo adını ve doğru sütun nitelemesi için takma adı (alias) alır:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → `context.schema = 'auth'` bilgisini ekler
- `['users as u', 'posts']` (cross join) → eklentiler her girdi için bir kez çalışır
- Alt sorgu / dinamik oluşturucu argümanları yakalanmadan doğrudan geçirilir

Sütun koşulları ekleyen eklentiler, `context.alias ?? context.table` ile niteleme yapmalıdır (bir tabloya takma ad verildiğinde SQL, korelasyon adı olarak yalnızca takma adı görünür kılar). Ham ifade `context.tableExpression` olarak kullanılabilir ve özel araçlar için `parseTableReference(expression)` dışa aktarılır.

**Türetilmiş örnekler (kysely 0.29 kapsamı):**

Türetilmiş örnekler döndüren Kysely API'leri yeniden sarmalanır; böylece eklenti yakalaması hiçbir zaman sessizce kaybolmaz:

- `withSchema()` — şema bağlamıyla yeniden proxy'lenir (LRU önbellekli)
- `with()` / `withRecursive()` — CTE geri çağrıları (callback) eklenti farkındalıklı bir oluşturucu alır; kysely 0.29'un doğrudan ifade biçimi (`with(name, query)`) doğrudan geçirilir
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — yeniden proxy'lenir
- `withPlugin()` / `withoutPlugins()` Kysera yakalayıcılarını korur. `withoutPlugins()`, `withSchema()` ile ayarlanan şema dahil olmak üzere Kysely eklentilerini kaldırır. Şemaya özgü bir sorgu yapmadan önce bu kapsamı yeniden uygulayın.
- `transaction()` — `setIsolationLevel()` ve `setAccessMode()` dahil tam oluşturucu yüzeyi; geri çağrı eklenti farkındalıklı bir transaction alır
- `startTransaction()` — `savepoint()` / `rollbackToSavepoint()` / `releaseSavepoint()` komutları tarafından döndürülen transaction'lar dahil olmak üzere kontrollü transaction'lar eklenti farkındalıklıdır
- `connection()` — geri çağrı eklenti farkındalıklı bir tekli bağlantı örneği alır

Diğer tüm Kysely metotları değişmeden geçirilir (`db.schema`, `db.fn`, `db.dynamic` gibi yerel `#private` getter'lar proxy üzerinden düzgün çalışır).

## Çekirdek Fonksiyonlar {#core-functions}

### createExecutor {#createexecutor}

Asenkron eklenti başlatma ile eklenti farkındalıklı bir executor oluşturur.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Parametreler:**

- `db` - Kysely veritabanı örneği
- `plugins` - Uygulanacak eklentiler dizisi (varsayılan: `[]`)
- `config.enabled` - Çalışma zamanında eklenti yakalamayı etkinleştir/devre dışı bırak (varsayılan: `true`)

**Dönüş Değeri:** `KyseraExecutor<DB>` - Eklenti farkındalıklı Kysely sarmalayıcısı

**Örnek:**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**Eklenti Başlatma:**

Eklentiler:

1. Çakışmalar ve bağımlılıklar açısından doğrulanır
2. Önceliğe ve bağımlılıklara göre sıralanır (topolojik sıralama)
3. `onInit` yaşam döngüsü kancası aracılığıyla başlatılır (asenkron)
4. Verimli yakalama için önbelleğe alınır

**Performans:**

- **Eklenti yok / yakalayıcı yok:** `__kysera*` işaretçi özelliklerini ekleyen hafif bir Proxy döndürür ve sorgu yakalamayı tamamen atlar (sıfıra yakın ek yük). Türetilmiş örnek API'leri (`transaction()`, `connection()`, `withSchema()`, `with()`) işaretçilerin ve eklentilerin korunması için yine yeniden sarmalanmış örnekler döndürür
- **Yakalayıcılarla birlikte:** Metot önbellekli optimize edilmiş Proxy kullanır

### destroyExecutor {#destroyexecutor}

Bir executor'ı yok eder ve tüm eklentiler için temizleme kancalarını çağırır.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Parametreler:**

- `executor` - Yok edilecek KyseraExecutor örneği

**Dönüş Değeri:** `Promise<void>` - Tüm eklenti `onDestroy` kancaları tamamlandığında çözümlenir

**Örnek:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Kullanım Senaryoları:**

- Uygulama kapanışı - eklenti kaynaklarını temizleme (bağlantılar, zamanlayıcılar vb.)
- Test - testler arasında temiz bir durum sağlama
- Hot reload - yenisini oluşturmadan önce eski executor'ı yok etme
- Kaynak yönetimi - eklenti kaynaklarını açıkça serbest bırakma

**Davranış:**

- Her eklenti için `onDestroy()` kancasını ters sırada çağırır (bağımlılıklar en son)
- `onDestroy` kancası olmayan eklentileri yok sayar
- `onDestroy` kancalarındaki hatalar toplanır — her kanca yine de çalışır, ardından sonda tek bir toplu hata fırlatılır
- Birden fazla kez çağrılması `onDestroy` kancalarını yeniden tetikler -- yalnızca bir kez çağırdığınızdan emin olun

### createExecutorSync {#createexecutorsync}

Asenkron eklenti başlatmayı atlayan `createExecutor` senkron sürümü.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Parametreler:**

- `db` - Kysely veritabanı örneği
- `plugins` - Uygulanacak eklentiler dizisi (varsayılan: `[]`)
- `config.enabled` - Eklenti yakalamayı etkinleştir/devre dışı bırak (varsayılan: `true`)

**Dönüş Değeri:** `KyseraExecutor<DB>` - Eklenti farkındalıklı Kysely sarmalayıcısı

**Örnek:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Kullanım Senaryoları:**

- `onInit` kancası olmayan eklentiler
- Performans açısından kritik başlatma yolları
- Başlatmanın gerekmediği test senaryoları

**Sınırlamalar:**

- `plugin.onInit()` kancalarını çağırmaz
- Asenkron başlatma gerektiren eklentiler doğru çalışmayacaktır

### isKyseraExecutor {#iskyseraexecutor}

Bir değerin `KyseraExecutor` olup olmadığını kontrol eden tür koruyucusu (type guard).

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Parametreler:**

- `value` - Kontrol edilecek Kysely veya KyseraExecutor örneği

**Dönüş Değeri:** Değer bir KyseraExecutor ise `true`, aksi halde `false`

**Örnek:**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

Bir KyseraExecutor'dan eklenti listesini alır.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Parametreler:**

- `executor` - KyseraExecutor örneği

**Dönüş Değeri:** Yürütme sırasına göre eklentiler dizisi

**Örnek:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Eklenti yakalayıcılarını atlayarak bir executor'dan ham Kysely örneğini alır.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Parametreler:**

- `executor` - Kysely veya KyseraExecutor örneği

**Dönüş Değeri:** Eklenti yakalaması olmayan ham Kysely örneği

**Örnek:**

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

- Yakalayıcıları tetiklememesi gereken eklenti içi sorgular
- Çift filtrelemeden kaçınma (örneğin, kendi kayıtlarını kontrol eden soft-delete eklentisi)
- Tam veritabanı erişimi gerektiren yönetici işlemleri
- Eklenti ek yükünden kaçınılması gereken performans kritik sorgular

**Güvenlik:**

Dikkatli kullanın - eklentileri atlamak silinmiş kayıtları açığa çıkarabilir, RLS politikalarını ihlal edebilir vb.
**Yalnızca TEK bir eklentinin davranışından vazgeçmeniz gerektiğinde `withPluginMetadata`'yı tercih edin** — `getRawDb` tüm eklentileri aynı anda devre dışı bırakır.

### withPluginMetadata {#withpluginmetadata}

Eklenti bağlamları verilen meta verilerle başlayan bir executor türetir — `getRawDb`'ye güvenli, kapsamı belirlenmiş alternatif.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Parametreler:**

- `executor` - Kysely veya KyseraExecutor örneği (KyseraExecutor olmadığında değişmeden döndürülür)
- `metadata` - Her `QueryBuilderContext.metadata` içine birleştirilen temel meta veri

**Örnek:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Kullanım Senaryoları:**

- Yalnızca o eklentinin kendi koşulunu atlaması gereken eklenti içi sorgular (soft-delete'in `findAllWithDeleted`/`restore`/`hardDelete` metotları tam olarak bunu kullanır)
- Bir eklentinin `context.metadata`'dan okuduğu çağrı başına *davranışsal* bayrakları iletme

:::danger{title="Eklenti yazarları için güvenlik sözleşmesi"}
Bu kanala, **herhangi bir kimlik doğrulama bağlamı olmaksızın** executor'ı elinde bulunduran herhangi bir çağırıcı ulaşabilir. Eklentiler burada davranışsal kapsam dışı bırakmaları (soft-delete ile silinmiş satırların görünürlüğü, ayrıntı düzeyi) dikkate alabilir, ancak güvenlik atlamalarına **asla** izin vermemelidir. `@kysera/rls` bu kanalı kasıtlı olarak tamamen yok sayar — tek atlama mekanizmaları bağlama bağlı ve denetlenebilirdir (`ctx.auth.isSystem`, `bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Bir transaction'ı executor'daki eklentilerle sarmalar.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Parametreler:**

- `trx` - Kysely transaction örneği
- `plugins` - Uygulanacak eklentiler dizisi

**Dönüş Değeri:** `KyseraTransaction<DB>` - Eklenti farkındalıklı transaction

**Örnek:**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**Not:** Genellikle gerekmez - `executor.transaction()` transaction'ları otomatik olarak sarmalar.

### applyPlugins {#applyplugins}

Eklentileri bir sorgu oluşturucuya (query builder) manuel olarak uygular.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Parametreler:**

- `qb` - Sorgu oluşturucu örneği
- `plugins` - Uygulanacak eklentiler dizisi
- `context` - Sorgu bağlamı (operation, table, metadata)

**Dönüş Değeri:** Değiştirilmiş sorgu oluşturucu

**Örnek:**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**Kullanım Senaryoları:**

- Otomatik yakalamanın çalışmadığı dinamik sorgu oluşturma
- Özel sorgu oluşturucu kalıpları
- Eklenti davranışını izole bir şekilde test etme

### validatePlugins {#validateplugins}

Eklentileri çakışmalar, bağımlılıklar ve döngüsel bağımlılıklar açısından doğrular.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Parametreler:**

- `plugins` - Doğrulanacak eklentiler dizisi

**Fırlatır:** Doğrulama başarısız olursa `PluginValidationError`

**Örnek:**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**Doğrulama Kontrolleri:**

1. **Yinelenen Adlar** - Her eklentinin benzersiz bir adı olmalıdır
2. **Eksik Bağımlılıklar** - Tüm bağımlılıklar kayıtlı olmalıdır
3. **Çakışmalar** - Çakışan eklentiler birlikte yüklenemez
4. **Döngüsel Bağımlılıklar** - Bağımlılık grafiği döngüsüz olmalıdır

**Hata Türleri:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Öncelikli topolojik sıralama kullanarak eklenti yürütme sırasını çözümler.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Parametreler:**

- `plugins` - Sıralanacak eklentiler dizisi

**Dönüş Değeri:** Yürütme sırasına göre sıralanmış eklentiler dizisi

**Örnek:**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**Sıralama Algoritması:**

1. **Topolojik Sıralama** - Bağımlılıkları olan eklentiler bağımlılıklarından sonra çalışır
2. **Öncelik** - Aynı düzey içinde daha yüksek öncelikli olan önce çalışır (varsayılan: 0)
3. **Eşitlik Bozma** - Kararlılık için ada göre alfabetik

**Öncelik Yönergeleri:**

- **1100**: Şema/bağlam eklentileri - diğer her şey çalışmadan önce bağlamı kurar
- **1000**: Güvenlik eklentileri (RLS) - diğer eklentiler veriyi görmeden önce filtrelemelidir
- **500**: Filtre eklentileri (soft-delete) - satır görünürlüğü
- **100**: Dönüşüm eklentileri (timestamps) - değerleri değiştirir
- **50**: Denetim eklentileri - nihai durumu yakalar
- **0**: Standart eklentiler (varsayılan)

### parseTableReference {#parsetablereference}

Bir tablo ifade string'ini tam olarak Kysely'nin yaptığı şekilde ayrıştırır. İfadelerden temel tablo adlarını çözümlemesi gereken özel eklentiler ve araçlar için kullanışlıdır.

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**Örnekler:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Kysely'nin kendi dilbilgisini (`parseAliasedTable`) yansıtacak şekilde, takma ad ayırıcısı birebir **küçük harfli** `' as '` string'idir — `'users AS u'` bölünmez — ve şema ayırıcısı `.` işaretidir.
## Türler {#types}

### Plugin {#plugin}

Kysera işlevselliğini genişletmek için kullanılan eklenti arayüzü.

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**interceptQuery İçinde Hata Sarmalama:**

Bir eklentinin `interceptQuery` kancası hata fırlatırsa, executor bunu bağlam bilgileriyle birlikte genel bir `Error` içine sarar; özgün hata `error.cause` olarak korunur:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Bu durum hem otomatik yakalama (proxy üzerinden) hem de manuel `applyPlugins()` çağrıları için geçerlidir. Sarmalama nedeniyle, eklentinin kendi hata sınıfına karşı `instanceof` kontrolleri yakalanan hatanın kendisi üzerinde değil, `error.cause` üzerinde yapılmalıdır. (`onInit` içinden fırlatılan hatalar farklı şekilde — `INITIALIZATION_FAILED` türündeki bir `PluginValidationError` içine — sarılır.)

**Eklenti Kancaları:**

| Kanca              | Ne Zaman Çağrılır                               | Kullanım Senaryosu                               |
| ------------------ | ----------------------------------------------- | ------------------------------------------------ |
| `onInit`           | `createExecutor` sırasında bir kez              | Kurulum, doğrulama, şema kontrolleri             |
| `onDestroy`        | Temizleme sırasında (manuel veya kapanışta)     | Bağlantıları kapatma, kaynakları serbest bırakma |
| `interceptQuery`   | Sorgu yürütülmeden önce                         | WHERE yan tümceleri ekleme, sorguları değiştirme |
| `extendRepository` | Repository oluşturma (yalnızca Repository deseni) | Özel metotlar ekleme                             |

**Örnek:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

`interceptQuery` kancalarına geçirilen bağlam.

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Şema Bağlamı:**

`executor.withSchema()` kullanıldığında, `schema` özelliği geçerli şema adını içerir. Bu sayede eklentiler davranışlarını şema bağlamına göre ayarlayabilir:

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**Örnek:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Metadata Kullanımı:**

`metadata` nesnesi iki amaca hizmet eder: eklentiler zincirdeki diğer eklentilerin okuyabileceği değerler yazabilir ve uygulama kodu belirli bir eklentinin davranışından çıkmak (opt out) için `withPluginMetadata(executor, {...})` aracılığıyla bu nesneyi önceden doldurabilir (örneğin soft-delete için `{ includeDeleted: true }`).

:::note{title="Güvenlik sözleşmesi"}
Metadata kanalı, herhangi bir kimlik doğrulama bağlamı olmaksızın executor'ı elinde bulunduran her çağıran tarafından erişilebilir. Eklentiler bundan gelen *davranışsal* çıkış (opt-out) tercihlerini (satır görünürlüğü, ayrıntı düzeyi vb.) dikkate alabilir ancak güvenlik atlamalarına KESİNLİKLE izin vermemelidir — `@kysera/rls` bu kanalı kasıtlı olarak tamamen yok sayar.
:::

Eklentiler iletişim kurmak için `context.metadata` kullanabilir:

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

Eklenti farkındalığına sahip Kysely sarmalayıcı türü.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Özellikler:**

- `__kysera` - Tür işaretçisi (her zaman `true`)
- `__plugins` - Yürütme sırasına göre kayıtlı eklentiler
- `__rawDb` - Yakalayıcıları (interceptors) atlayan ham Kysely örneği
- `__schema` - Geçerli şema bağlamı (`withSchema()` kullanıldığında)

**Örnek:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

Eklenti farkındalığına sahip Transaction sarmalayıcı türü.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

`KyseraExecutor` üzerinden oluşturulan transaction'lar eklentileri otomatik olarak devralır:

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

Executor oluşturma yapılandırması.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Örnek:**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

Eklenti doğrulaması başarısız olduğunda fırlatılan hata.

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**Örnek:**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

Eklentiler tarafından genişletilebilen repository benzeri nesneler için temel arayüz.

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

Bu arayüz, repository benzeri bir nesnenin eklentiler tarafından genişletilebilmesi için karşılaması gereken asgari sözleşmeyi temsil eder. Hem `@kysera/repository` deseniyle hem de özel repository uygulamalarıyla çalışacak şekilde tasarlanmıştır.

### isRepositoryLike {#isrepositorylike}

Bir nesnenin repository benzeri olup olmadığını kontrol eden tür koruyucusu (type guard).

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Parametreler:**

- `obj` - Kontrol edilecek nesne

**Dönüş Değeri:** Nesne repository benzeriyse `true`, aksi halde `false`

**Örnek:**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## Yakalanan Metotlar {#intercepted-methods}

Executor, eklentileri uygulamak için şu Kysely metotlarını yakalar:

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

Metottan işleme (method-to-operation) eşlemesi dahili olarak yönetilir:

| Metot            | İşlem       |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**Metot Yakalama:**

| Kysely Metodu            | İşlem Türü | Eklentiler Uygulanır mı |
| ------------------------ | ---------- | ----------------------- |
| `selectFrom(table)`      | `'select'` | ✅ Evet                 |
| `insertInto(table)`      | `'insert'` | ✅ Evet                 |
| `updateTable(table)`     | `'update'` | ✅ Evet                 |
| `deleteFrom(table)`      | `'delete'` | ✅ Evet                 |
| `replaceInto(table)`     | `'replace'`| ✅ Evet                 |
| `mergeInto(table)`       | `'merge'`  | ✅ Evet                 |
| Yukarıda listelenmeyen metotlar | Uygulanmaz | ❌ Doğrudan geçirilir (hedefe bağlanır) |

**Bunun anlamı:**

- Yalnızca tablo başlatan metotlar eklenti yakalamasını tetikler
- Oluşturucu (builder) metotları (`.where()`, `.select()`, `.join()` vb.) değiştirilmeden doğrudan geçirilir
- Yürütme (execution) metotları (`.execute()`, `.executeTakeFirst()`) değiştirilmeden doğrudan geçirilir
- Şema metotları (`.schema`, `.introspection`) değiştirilmeden doğrudan geçirilir
- Türetilmiş örnek metotları (`withSchema()`, `transaction()`, `with()`, ...) yakalamanın sessizce kaybolmaması için yeniden sarmalanır — [Hızlı Başlangıç](#quick-start) bölümündeki türetilmiş örnekler listesine bakın

**Örnek:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## Sınırlamalar {#limitations}

Executor güçlü eklenti yetenekleri sağlasa da dikkat edilmesi gereken bazı sınırlamalar vardır:

### 1. SQL Şablon Dizeleri {#1-sql-template-strings-sql}

Ham SQL şablon dizeleri eklenti yakalamasını tamamen atlar:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**Geçici Çözüm:** Eklentilere ihtiyaç duyulduğunda ham SQL yerine Kysely'nin sorgu oluşturucu metotlarını kullanın.

### 2. CTE'ler (Ortak Tablo İfadeleri) {#2-ctes-common-table-expressions}

`.with()` ve `.withRecursive()` kullanan CTE'ler **yakalanır**. Executor, CTE tanımı içindeki sorguların eklenti proxy'sinden geçmesi için geri çağırma (callback) işlevini sarmalar ve `.with()` sonucu da sarmalanır:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. Dinamik Sorgu Oluşturma {#3-dynamic-query-building}

Executor bağlamı dışında oluşturulan sorgulara eklenti yakalaması uygulanmaz:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**Geçici Çözüm:** Sorguları her zaman ham veritabanı örneğinden değil, executor üzerinden başlatın.

### 4. Alt Sorgular {#4-subqueries}

İfadeler içinde `.selectFrom()` ile oluşturulan alt sorgular yakalamayı tetiklemez:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**Geçici Çözüm:** Alt sorgular yerine join kullanın veya eklenti filtrelerini manuel olarak uygulayın.

### 5. Şema İncelemesi {#5-schema-introspection}

Kysely'nin şema inceleme (introspection) metotları eklentileri atlar:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Not:** Bu beklenen bir davranıştır — şema incelemesi yalnızca metadata içindir ve filtrelenmemelidir.

## Kullanım Desenleri {#usage-patterns}

### Repository Deseni ile {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### DAL Deseni ile {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### Transaction Yayılımı {#transaction-propagation}

Eklentiler transaction'lar boyunca otomatik olarak yayılır:

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### Eklentileri Atlama {#bypassing-plugins}

Eklenti yakalayıcılarını atlamak için `getRawDb` kullanın:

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

### Özel Eklenti Örneği {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## Mimari {#architecture}

### Nasıl Çalışır {#how-it-works}

Executor, eklenti yapılandırmasına bağlı olarak farklı stratejiler kullanır:

**1. Yalnızca İşaretçi Yolu (Marker-Only Path)** (eklenti yoksa veya hiçbir eklentide `interceptQuery` yoksa):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

Örnek hiçbir zaman `Object.assign` ile değiştirilmez — Kysely `#private` alanlara dayanır ve çağıranın örneğini değiştirmek işaretçilerin oraya sızmasına yol açar. `__plugins` her zaman geçirdiğiniz eklentileri yansıtır (eklentiler yakalayıcıları olmadan da `extendRepository` veya yaşam döngüsü kancaları sağlayabilir).

Bu yolda bile her şey ham olarak iletilmez: türetilmiş örnek API'leri (`transaction()`, `connection()`, `withSchema()`, `with()`, ...) işaretçilerin ve eklentilerin türetme sonrasında da korunması için yeniden sarmalanmış örnekler döndürür. Düz sorgu metotları temel Kysely örneğine bağlanır ve doğrudan geçirilir.

**2. Proxy Yolu** (yakalayıcılar mevcutsa):

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### Yakalanan Metotlar {#intercepted-methods-1}

Bu metotlar eklenti yakalamasını tetikler:

| Metot                | İşlem       | Bağlam                         |
| -------------------- | ----------- | ------------------------------ |
| `selectFrom(table)`  | `'select'`  | SELECT için sorgu oluşturucu   |
| `insertInto(table)`  | `'insert'`  | INSERT için sorgu oluşturucu   |
| `updateTable(table)` | `'update'`  | UPDATE için sorgu oluşturucu   |
| `deleteFrom(table)`  | `'delete'`  | DELETE için sorgu oluşturucu   |
| `replaceInto(table)` | `'replace'` | REPLACE için sorgu oluşturucu  |
| `mergeInto(table)`   | `'merge'`   | MERGE için sorgu oluşturucu    |

Yukarıda listelenmeyen metotlar yakalanmadan doğrudan geçirilir (hedefe bağlanır); türetilmiş örnek metotları (`withSchema()`, `transaction()`, `with()`, ...) eklentilerin asla sessizce kaybolmaması için yeniden sarmalanmış örnekler döndürür.

:::note{title="Ortak tablo ifadeleri (CTE) içinde yakalama"}
`with()` ve `withRecursive()` içinde geri çağırma işlevi, eklenti farkındalığına sahip bir sorgu oluşturucu alır. Bu geri çağırma içindeki `qb.selectFrom('users')` gibi fiziksel bir tablo okuması sorgu yakalayıcılarını çalıştırır. Ardından gelen, CTE adının nitelenmemiş bir okuması bunları atlar; böylece executor CTE sonucuna asla fazladan bir filtre eklemez.

Şema ile nitelenmiş fiziksel bir tablo veya bir yazma hedefi, aynı ada sahip bir CTE olsa bile yakalama almaya devam eder. Doğrudan `with()`'e geçirilen önceden oluşturulmuş bir ifade, kendisini oluşturan sorgu oluşturucunun kurallarını korur. Kysera filtrelerini uygulamak için bunu executor üzerinden oluşturun.
:::

### Eklenti Yaşam Döngüsü {#plugin-lifecycle}

1. **Doğrulama** - `validatePlugins()` çakışmaları, bağımlılıkları ve döngüsel bağımlılıkları kontrol eder
2. **Sıralama** - `resolvePluginOrder()` öncelik tabanlı topolojik sıralama gerçekleştirir
3. **Başlatma** - Her eklentinin `onInit()` kancası sırayla çağrılır (asenkron)
4. **Filtreleme** - Yalnızca `interceptQuery` içeren eklentiler yakalayıcı olarak önbelleğe alınır
5. **Yürütme** - Yakalanan her metot çağrısında yakalayıcılar uygulanır

### Transaction Yönetimi {#transaction-handling}

Transaction'lar eklentileri otomatik olarak devralır:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

`wrapTransaction(trx, plugins)` aracılığıyla manuel sarmalama da desteklenir.

Sarmalanmış transaction ve connection oluşturucularının yapısal olarak Kysely'nin oluşturucularıyla uyumlu olduğunu ancak onların `instanceof` örneği **olmadığını** unutmayın; bir kütüphane yerel sınıflarda ısrar ettiğinde `__rawDb` kaçış kapısı olarak kullanılabilir. Bunların türleri kendi imzalarınızda kullanmanız için `WrappedTransactionBuilder<DB>` (`executor.transaction()` kaynağından; `setAccessMode` / `setIsolationLevel` / `execute` ile) ve `WrappedControlledTransactionBuilder<DB>` (`executor.startTransaction()` kaynağından) olarak dışa aktarılır.

## Performans {#performance}

### Sıfır Ek Yüklü Hızlı Yollar {#zero-overhead-fast-paths}

Executor birden fazla optimizasyon stratejisi kullanır:

1. **Eklenti / yakalayıcı yok:** Yalnızca işaretçili (marker-only) bir Proxy döndürür (neredeyse sıfır ek yük)
2. **Yakalayıcılar mevcut:** Aşağıdakilere sahip optimize edilmiş bir Proxy kullanır:
   - Metot önbellekleme (tekrarlanan `.bind()` çağrılarından kaçınır)
   - Set tabanlı aramalar (O(n) yerine O(1))
   - Önbelleğe alınmış yakalanan metotlar
   - Önbelleğe alınmış transaction sarmalayıcısı

### Performans Testleri {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Şema Eklentisi {#schema-plugin}

Executor paketi, tüm sorgular genelinde birleşik şema yönetimi için yerleşik bir Şema Eklentisi (Schema Plugin) içerir.

### schemaPlugin {#schemaplugin}

Doğrulama ve çözümleme yeteneklerine sahip bir şema yönetim eklentisi oluşturur.

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### Kullanım Örnekleri {#usage-examples}

**Varsayılan şemayla temel kullanım:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Yalnızca doğrulama ve üst veri — sorgu yeniden yazma değil"}
`schemaPlugin` sorguları başka bir şemaya **yeniden yazmaz**. `interceptQuery` işlevi yalnızca şemayı (`allowedSchemas` değerine göre) doğrular ve çözümlenen şemayı alt eklentiler için `context.metadata.__resolvedSchema` içine kaydeder. Sorguları fiilen bir şemaya yönlendirmek için aşağıdaki çok kiracılı (multi-tenant) örnekte olduğu gibi `executor.withSchema('...')` kullanın.
:::

**İzin verilen şemalar beyaz listesi (whitelist) ile:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**Şema beyaz listesiyle çok kiracılı (multi-tenant) kullanım:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**Dinamik şema çözümleme (sorgu başına üst veri):**

Doğrulama amacıyla ve alt eklentilerin tüketmesi için sorgu başına *çözümlenen şemayı* hesaplamak üzere `resolveSchema` kullanın. Bu işlem, SQL'in hangi şemaya karşı çalıştırılacağını değiştirmez:

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

Çözümlenen değer `allowedSchemas` listesine göre doğrulanır (`strictValidation` ayarına bağlı olarak hata fırlatılır veya geri düşülür) ve `context.metadata.__resolvedSchema` içinde saklanır; güvenlik veya filtreleme eklentileri bu değeri `getResolvedSchema()` aracılığıyla okuyabilir. Fiili şema yönlendirmesi için `executor.withSchema()` ile birlikte kullanın.

**Şema doğrulaması ile:**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

Sorgu bağlamı üst verilerinden çözümlenen şemayı almak için yardımcı işlev.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Diğer eklentiler tarafından çözümlenen şemaya erişmek için kullanılır:

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

Şema doğrulaması başarısız olduğunda fırlatılan hata.

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**Örnek:**

`interceptQuery` içinden fırlatıldığında executor, hatayı genel bir `Error` içine sarar ve özgün hata `error.cause` olarak erişilebilir olur (bkz. [interceptQuery İçinde Hata Sarmalama](#plugin)) — bu nedenle `error.cause` değerini kontrol edin:

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

`createExecutor()` sırasında (yani `onInit` içinden fırlatıldığında, örneğin geçersiz bir `defaultSchema` nedeniyle) hata, bunun yerine `INITIALIZATION_FAILED` türünde bir `PluginValidationError` olarak ortaya çıkar.

### Eklenti Ayrıntıları {#plugin-details}

- **Ad:** `@kysera/schema`
- **Sürüm:** `1.0.0`
- **Öncelik:** `1100` (CONTEXT katmanı — kasıtlı olarak 1000 önceliğindeki SECURITY/RLS katmanının üzerinde)

CONTEXT katmanı önceliği; RLS (öncelik 1000) gibi güvenlik eklentileri ve soft-delete (öncelik 500) gibi filtre eklentileri sorguyu işlemeden önce şema bağlamının çözümlenmesini sağlar, böylece bu eklentiler `metadata.__resolvedSchema` değerini okuyabilir.

## Ayrıca Bakınız {#see-also}

- [Repository API](/tr/docs/api/repository) - Repository deseni referansı
- [DAL API](/tr/docs/api/dal) - İşlevsel Veri Erişim Katmanı (DAL) referansı
- [Eklenti Genel Bakışı](/tr/docs/plugins/overview) - Eklenti sistemine genel bakış
- [Eklenti Geliştirme Rehberi](/tr/docs/plugins/authoring-guide) - Özel eklenti oluşturma
- [Soft Delete Eklentisi](/tr/docs/api/soft-delete) - Geçici silme işlevselliği
- [RLS Eklentisi](/tr/docs/api/rls) - Satır Düzeyinde Güvenlik (Row-Level Security)
