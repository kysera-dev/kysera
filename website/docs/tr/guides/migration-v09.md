---
title: "Geçiş Rehberi v0.8 → v0.9"
description: "Kysera v0.8'den v0.9'a (kysely 0.29) yükseltme"
slug: "/tr/docs/guides/migration-v09"
locale: "tr"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Geçiş Rehberi: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

v0.9, araç setini **kysely 0.29** sürümüne taşır, sorgu operatörü katmanını
güçlendirir ve tüm kod tabanı denetimi sırasında tespit edilen birkaç sessiz
hata açığını kapatır. Çoğu uygulama kod değişikliği olmadan yükseltme yapabilir —
aşağıdaki geriye dönük uyumluluğu bozan değişiklikler, zaten hatalı veya
tehlikeli olan davranışların düzeltmeleridir.

## Gereksinimler {#requirements}

| Gereksinim | v0.8 | v0.9 |
| ----------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Kysera kullanıcılarını ilgilendiren Kysely 0.29 öne çıkan özellikleri:
`$pickTables`/`$omitTables` derleme zamanı yardımcıları, her yerde kontrollü
transaction'lar, `AbortSignal` üzerinden sorgu iptali ve `'kysely/migration'`
altına taşınan migrasyon dışa aktarımları (Kysera kendi çalıştırıcısıyla gelir
— `@kysera/migrations` için içe aktarma değişikliği gerekmez).

## Geriye Dönük Uyumluluğu Bozan Davranış Düzeltmeleri {#breaking-behavior-corrections}

### 1. Hatalı operatör değerleri artık hata fırlatıyor (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Önceden, hatalı biçimlendirilmiş bir değere sahip geçerli bir operatör sessizce
**filtreyi düşürüyor** ve tüm tabloyu döndürüyordu:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Eski davranışa güveniyorduysanız operatör değerini düzeltin — hiçbir zaman
düşündüğünüz şeyi filtrelemiyordu.

### 2. `$ne` / `$nin` artık MongoDB NULL semantiğini izliyor {#2-ne--nin-now-follow-mongodb-null-semantics}

```typescript
// Rows where age IS NULL now MATCH $ne / $nin (as in MongoDB):
await repo.find({ where: { age: { $ne: 30 } } })
// v0.8: WHERE age <> 30            (NULL rows silently dropped)
// v0.9: WHERE (age <> 30 OR age IS NULL)

// Exclude NULLs explicitly when you need SQL semantics:
await repo.find({ where: { age: { $ne: 30, $isNotNull: true } } })
// or include null in the exclusion list:
await repo.find({ where: { age: { $nin: [30, null] } } })
```

`$in: [x, null]` artık NULL satırlarla da eşleşir.

### 3. `$ilike` taşınabilirdir {#3-ilike-is-portable}

`$ilike`, `LOWER(col) LIKE LOWER(pattern)` olarak derlenir ve her lehçede
(dialect) çalışır (önceden PostgreSQL'in `ILIKE` anahtar sözcüğünü üretiyordu,
bu da MySQL/SQLite/MSSQL üzerinde çöküyordu). Yerel `ILIKE` (trigram
indeksleri) gereksinimi olan PostgreSQL kullanıcıları DAL veya ham kysely
kullanmalıdır.

### 4. `orderBy` ve dinamik sütun adları doğrulanıyor {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` eskiden doğrudan geçiriliyor ve bazı
lehçelerde sessizce yanlış sıralama yapıyordu; artık hata fırlatır. Sütunu ve
sıralama yönünü ayrı geçirin:
`paginate({ orderBy: 'name', orderDirection: 'desc' })`.

Sütun adı doğrulaması artık `NODE_ENV` değerine bağlı değildir: tanımlayıcı
biçim kontrolleri her zaman çalışır (düşük maliyetlidir) ve `allowedColumns`
sağladığınızda katı beyaz liste kontrolleri çalışır. Geliştirme ve üretim
ortamları artık birebir aynı davranır.

### 5. DAL `withTransaction` düzeltmeleri: isolationLevel, şema kapsamlı iç içe geçme {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

`@kysera/dal` içindeki iki sessiz hata düzeltildi:

- `withTransaction(db, fn, { isolationLevel })` artık yalıtım düzeyini
  gerçekten uygular. Kysely oluşturucuları değişmezdir (immutable) — önceki kod
  `setIsolationLevel()` tarafından döndürülen oluşturucuyu göz ardı ediyordu,
  bu yüzden her transaction yapılandırılmış görünürken lehçe varsayılanında
  çalışıyordu.
- Bir transaction içinde oluşturulan şema kapsamlı bir bağlam
  (`createContext(ctx.db.withSchema(...), ...)`) artık transaction algılamasını
  kaybetmez: bunun üzerindeki iç içe `withTransaction` artık ikinci bir üst
  düzey transaction başlatmaya çalışmak yerine doğru şekilde bir **savepoint**
  açar (kysely 0.29 bunu reddeder; tek bağlantılı SQLite kilitlenmeye
  [deadlock] girerdi).

### 6. `testWithIsolation`, kysely'nin `setIsolationLevel` metodunu kullanıyor {#6-testwithisolation-uses-kyselys-setisolationlevel}

`@kysera/testing` paketindeki `testWithIsolation` artık ham
`SET TRANSACTION ISOLATION LEVEL` sorgusu göndermiyor (bu, etkin MySQL
transaction'ları içinde başarısız oluyor ve SQLite'ta sözdizimi hatası
veriyordu). Artık kysely'nin lehçe duyarlı transaction oluşturucusuna devreder.

## Yeni Yetenekler {#new-capabilities}

### Executor tüm türetilmiş örnek API'lerini kapsar (kysely 0.29 dahil) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Eklentiler artık şu durumlarda sessizce kaybolmaz:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (önceden yalnızca `execute` sunuluyordu)
- Savepoint türevliler dahil `startTransaction()` kontrollü transaction'lar
- `connection()` geri çağrıları (callbacks)
- `with(name, query)` doğrudan ifadeli CTE formu (kysely 0.29'da yeni)

Yerel `#private` getter'lar (`db.schema`, iç gözlem) artık proxy üzerinden
çalışır — `executor.schema.createTable(...)` önceden
`Cannot read private member` hatası fırlatıyordu.

### Takma adlı tablo referansları güvenlidir {#aliased-table-references-are-safe}

`selectFrom('users as u')` önceden soft-delete'i çökertiyordu (geçersiz SQL)
veya daha kötüsü bir `tables:` izin listesi ayarlandığında eklenti filtrelerini
sessizce atlıyordu. Eklentiler artık temel tablo adına ek olarak
`context.alias` / `context.tableExpression` bilgilerini alır ve yerleşik
eklentiler koşullarını takma adla niteler. Cross-join dizi formu her girdi için
eklentileri uygular.

Özel eklenti yazarları: sütun koşullarını `context.alias ?? context.table` ile
niteleyin.

### Migrasyon çalıştırıcısı danışma kilidi {#migration-runner-advisory-lock}

Eşzamanlı dağıtımlar artık migrasyonları iki kez çalıştırmaz: çalıştırıcı her
çalıştırma etrafında bir PostgreSQL `pg_try_advisory_lock` / MySQL `GET_LOCK`
kilidi alır (varsayılan olarak `advisoryLock: true`, `lockTimeoutMs: 60000`).
[Migrasyon rehberine](/tr/docs/guides/migrations#concurrent-deployments-advisory-lock)
bakın.

### `detectDialect` gerçek SQLite/MSSQL örneklerini tanımlar {#detectdialect-identifies-real-sqlitemssql-instances}

Algılama artık kysely derleyicileri arasında belirsiz olmayan parametre yer
tutucu stiline (`$1` / `?` / `@1`) göre yapılır. Gerçek SQLite örnekleri
önceden `postgres` olarak raporlanıyordu (ikisi de çift tırnaklı tanımlayıcı
kullanır), bu da SQLite'ta eklentilere yanlış zaman damgası biçimleri
iletilmesine yol açıyordu.

### MySQL bağdaştırıcısı düzeltmeleri (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns`, MySQL 8'in büyük harfli
  `information_schema` sonuç anahtarlarını işler (önceden `undefined`
  girdiler döndürüyordu)
- `getDatabaseSize`, sürücülerin döndürdüğü DECIMAL/BIGINT dizelerini sayıya
  dönüştürür (PostgreSQL bağdaştırıcısı da dahil)

## Güvenlik Sıkılaştırması (Eklenti Katmanı) {#security-hardening-plugin-layer}

### RLS artık DAL yolu mutasyonlarında filtre politikalarını zorunlu kılar {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Önceden `executor.updateTable(...)` / `executor.deleteFrom(...)` (DAL yolu)
**hiçbir RLS denetimi almıyordu** — tenant-1 bağlamı tenant-2 satırlarını
yeniden yazabilir veya silebilirdi. UPDATE ve DELETE ifadeleri artık SQL
düzeyinde SELECT ile aynı filtre yüklemlerini (predicates) ekli olarak alır;
eksik bir bağlamda (ve `allowUnfilteredQueries: false` olduğunda) sıfır satırla
eşleşirler.

**INSERT sınırlaması:** INSERT ifadesinde daraltılacak bir WHERE yan tümcesi
yoktur. Değer düzeyindeki politika denetimleri (`allow`/`validate`) repository
sarmalayıcılarında çalışır — eklemeleri repository'ler üzerinden yönlendirin veya
ikinci bir güvence olarak veritabanı yerel RLS kullanın.

### soft-delete: "with deleted" metotları artık diğer eklentileri atlamıyor {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` /
`hardDelete()` ham Kysely örneğini kullanıyor ve **tüm** eklentileri sessizce
atlıyordu — RLS ile birleştiğinde bu durum diğer kiracıların satırlarını
sızdırıyordu. Artık kapsamlı bir devre dışı bırakma mekanizması kullanıyorlar
(`@kysera/executor` içinden
`withPluginMetadata(executor, { includeDeleted: true })`): yalnızca soft-delete
yüklemi atlanır, RLS ve diğerleri uygulanmaya devam eder.

### soft-delete UPDATE/DELETE işlemlerini daraltır {#soft-delete-narrows-updatedelete}

Executor üzerinden yapılan genel güncelleme/silme işlemleri artık
`deleted_at IS NULL` koşulunu taşır — geçici olarak silinmiş (soft-deleted)
satırlar artık genel yol üzerinden sessizce değiştirilemez veya kalıcı olarak
silinemez. `softDelete`/`restore`/`hardDelete` dahili olarak bu koşulu devre
dışı bırakır (softDelete idempotent kalır).

### CTE adları eklenti müdahalesinden hariç tutulur {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` önceden `t` ifadesini gerçek bir tablo gibi
ele alıyordu — soft-delete `t.deleted_at` üretiyordu (geçersiz SQL). CTE
gövdeleri yine müdahale kapsamındadır; kayıtlı CTE adları atlanır. Geri
çağrılı ad oluşturucu formu (`with(cte => cte('name')...)`) statik olarak
bilinen bir ada sahip değildir ve izlenmez.

### ORM repository'leri transaction içinde eklentileri korur {#orm-repositories-keep-plugins-inside-transactions}

`createORM` ile oluşturulan bir repository üzerinde `repo.withTransaction(trx)`
çağrısı eskiden **eklentisiz** bir repository döndürüyordu — soft-delete
metotları, zaman damgaları, denetim satırları veya RLS denetimleri sessizce
devre dışı kalıyordu. Artık eklentiyle sarmalanmış bir transaction üzerinde tam
eklenti uzantı zincirini yeniden çalıştırır.

## Önerilen Desen Hatırlatması {#recommended-pattern-reminder}

`repo.transaction(fn)` geri çağrıya ham bir kysely `Transaction` verir. Geri
çağrı içindeki **dış** repository üzerindeki çağrılar temel executor'a bağlı
kalır — transaction dışına çıkarlar ve kysely 0.29'un katı tek bağlantılı
mutex yapısı nedeniyle SQLite üzerinde kilitlenmeye (deadlock) yol açarlar. Her
zaman yeniden bağlayın:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Paketleme Değişiklikleri {#packaging-changes}

- `@kysera/executor` artık soft-delete / timestamps / audit / rls için
  **zorunlu** bir eş bağımlılıktır (peer dependency) — dördü de bundan çalışma
  zamanı değerleri içe aktarır; bu paket olmadan yapılan kurulumlar içe
  aktarma sırasında başarısız oluyordu.
- `RLSPluginOptionsSchema`, `@kysera/rls` ana giriş noktasından
  `@kysera/rls/schema` altına taşındı — ana giriş noktası artık diğer
  eklentilerle uyumlu olarak `zod` paketini (isteğe bağlı eş bağımlılık)
  doğrudan içe aktarmaz.
