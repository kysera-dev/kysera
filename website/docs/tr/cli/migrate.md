---
title: "migrate"
description: "Veritabanı migrasyon komutları"
slug: "/tr/docs/cli/migrate"
locale: "tr"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

Veritabanı migrasyon yönetimi. Günlük işlerinizde en çok kullanacağınız komut grubu budur: bir migrasyon dosyası oluşturun, uygulayın, veritabanının hangi durumda olduğunu kontrol edin ve bir şeyler ters gittiğinde geri alın, mevcut durumu benimseyin veya doğrulayın. Doğrudan [@kysera/migrations](/tr/docs/api/migrations) çalıştırıcısı üzerine inşa edilmiştir; bu nedenle kütüphaneyi kullanan bir uygulama ile CLI aynı davranışı ve aynı izleme tablosunu paylaşır.

## Hızlı Başvuru {#quick-reference}

| Komut      | Açıklama                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------- |
| `create`   | Yeni bir migrasyon dosyası oluşturur                                                          |
| `up`       | Bekleyen migrasyonları çalıştırır                                                             |
| `down`     | Migrasyonları geri alır (varsayılan: en sonuncusu)                                            |
| `status`   | Çalıştırılmış ve bekleyen migrasyonları gösterir                                              |
| `list`     | Tüm migrasyonları listeler                                                                    |
| `baseline` | Migrasyonları çalıştırmadan çalıştırılmış olarak işaretler                                    |
| `verify`   | Çalıştırılan migrasyonların diskteki dosyalarla eşleştiğini doğrular (sağlama toplamı sapması) |
| `reset`    | Tüm migrasyonları geri alır (tehlikeli!)                                                      |
| `fresh`    | Tüm tabloları siler ve migrasyonları yeniden çalıştırır (tehlikeli!)                          |

## Çalıştırmaların İzlenmesi ve Kilitlenmesi {#how-runs-are-tracked-and-locked}

- **İzleme tablosu** — çalıştırılan migrasyonlar `migrations` tablosuna (`migrations.tableName` ile yapılandırılabilir) kaydedilir: birincil anahtar olarak `name`, `executed_at` ve CLI'ın `verify` için bakımını yaptığı null değer alabilen bir `checksum` sütunu. Yapı, doğrudan `@kysera/migrations` tarafından oluşturulan tablolarla (sağlama toplamı sütunu yerinde eklenir) ve eski CLI sürümlerinden gelen tablolarla (ekstra sütunları doldurulmaya devam edilir) uyumludur.
- **Öneri kilitleri** — PostgreSQL ve MySQL üzerinde eşzamanlı çalıştırmalar bir veritabanı öneri kilidi aracılığıyla sıraya konur (SQLite doğası gereği tek yazıcılıdır). İkinci bir `kysera migrate up` komutu `migrations.lockTimeout` süresi (varsayılan 10 sn) kadar bekler ve ardından `MIGRATION_LOCKED` hata koduyla başarısız olur — hiçbir zaman iç içe geçerek çalışmaz. `migrations.lockTable: false` ile devre dışı bırakabilirsiniz (güvenli değildir).
- **Atomik kayıt tutma** — her migrasyon, izleme tablosu yazma işlemiyle *birlikte* bir transaction içinde çalışır; böylece çalıştırma ortasında yaşanacak bir çökme, uygulanmış ancak kaydedilmemiş bir migrasyon bırakmaz.
- **Salt okunur okumalar** — `status`, `list`, `verify` ve her `--dry-run` komutu sıfır yazma işlemi gerçekleştirir; izleme tablosunu bile oluşturmazlar.

## Migrasyon Dosyaları {#migration-files}

Dosyalar `migrations.directory` (varsayılan `./migrations`) dizininde bulunur ve `YYYYMMDDHHMMSS_name.ts` şeklinde adlandırılır — dosyalar dosya adı sırasına göre çalıştırılır ve `.ts`, `.js` ile `.mjs` uzantılarının tümü keşfedilir. Her migrasyon hem `up` hem de `down` işlevlerini dışa aktarmalıdır:

```typescript title="migrations/20260802140146_create_users.ts" example
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

TypeScript migrasyonları doğrudan içe aktarılır — derleme adımı gerekmez. Bu özellik Node'un tür soyma (type stripping) desteğine dayanır (CLI bunun kullanılabilir olduğu Node >= 22.18 sürümünü gerektirir; Bun da çalışır); bu nedenle migrasyonlarda yalnızca silinebilir (erasable) TypeScript sözdizimi kullanın: tür ek açıklamaları uygundur, enum'lar ve namespace'ler uygun değildir. Aynı taban ada sahip iki dosya (örneğin `.ts` ve `.js` kopyaları) hata olarak kabul edilir.

## create {#create}

Yeni bir migrasyon dosyası oluşturun. Zaman damgası öneki sizin için otomatik oluşturulur.

```bash
kysera migrate create add_users_table
```

**Seçenekler:**

| Seçenek                 | Açıklama                                                                |
| ----------------------- | ----------------------------------------------------------------------- |
| `-d, --dir <path>`      | Migrasyon dizini (varsayılan: `./migrations`)                           |
| `--directory <path>`    | `--dir` için takma ad                                                   |
| `-t, --template <type>` | Migrasyon şablonu (varsayılan: `default`)                               |
| `--ts` / `--no-ts`      | TypeScript (varsayılan) veya JavaScript üret                            |
| `--table <name>`        | Tablo tabanlı şablonlar için tablo adı                                  |
| `--columns <list>`      | Virgülle ayrılmış sütun tanımları (`name:type:nullable:default`)        |
| `--json`                | `{ name, filename, path, template, timestamp }` çıktısını JSON olarak ver |

:::note
`migrate create`, `--dir` veya `--directory` seçeneklerini kabul eder. İkisi de belirtildiğinde açıkça verilen `--dir` geçerli olur. Bu komut `migrations.directory` ayarını yok sayar. Diğer tüm migrate komutları yapılandırmaya uyar.
:::

**Şablonlar:** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. `alter-table`, `add-columns`, `drop-columns` ve `add-foreign-key` şablonları `--table` gerektirir; `--table` verilmediğinde `create-table`, tablo adını migrasyon adından türetir (`add_posts` → `posts`).

`seed-data` için `--table` belirtin ve `up` içinde satırları doldurun. Üretilen `down` işlevi, siz korumasını tam olarak o satırlarla sınırlı bir geri alma işlemiyle değiştirene kadar hata fırlatır. Migrasyonu uygulamadan önce kararlı tanımlayıcılar kaydedin ve her iki yönü de izole edilmiş bir veritabanında test edin.

**Örnekler:**

```bash
# Empty up/down skeleton
kysera migrate create add_users_table

# Create-table skeleton with columns
kysera migrate create create_posts --template create-table --table posts \
  --columns "title:varchar(255),body:text:nullable,views:integer::0"

# JavaScript migration
kysera migrate create add_flags --no-ts
```

## up {#up}

Bekleyen migrasyonları en eskiden başlayarak çalıştırın.

```bash
kysera migrate up
```

**Seçenekler:**

| Seçenek                | Açıklama                                          |
| ---------------------- | ------------------------------------------------- |
| `-t, --to <migration>` | Belirli bir migrasyona kadar (dahil) uygula       |
| `--steps <number>`     | Çalıştırılacak migrasyon sayısı                   |
| `--count <number>`     | `--steps` için takma ad                           |
| `--dry-run`            | Veritabanına dokunmadan çalıştırma planını göster |
| `-v, --verbose`        | Ayrıntılı çıktı göster                            |
| `-c, --config <path>`  | Yapılandırma dosyasının yolu                      |
| `--json`               | Sonuçları JSON olarak ver                         |
| `-s, --schema <name>`  | PostgreSQL şema adı (varsayılan: `public`)        |

**Örnekler:**

```bash
# Run everything pending
kysera migrate up

# Only the next two
kysera migrate up --steps 2

# Everything up to and including a target
kysera migrate up --to 20260802140146_add_posts

# See the plan first
kysera migrate up --dry-run
```

İlerleme bilgisi stderr'e yazılır, her migrasyon için bir satır:

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**JSON biçimleri** — gerçek bir çalıştırma `{ executed, count, duration, dryRun: false }` çıktısı verir; bir dry run ise planı verir:

```bash
$ kysera migrate up --dry-run --json
{
  "dryRun": true,
  "count": 2,
  "plan": [
    { "name": "20260802140146_add_posts", "path": "/work/my-app/migrations/20260802140146_add_posts.ts" },
    { "name": "20260802140146_add_users", "path": "/work/my-app/migrations/20260802140146_add_users.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

Bir migrasyon başarısız olursa çalıştırma orada durur (önceden uygulanmış migrasyonlar uygulanmış olarak kalır — her biri kendi transaction'ı içinde çalışır) ve hata, başarısızlıktan önce tam olarak hangi migrasyonların uygulandığını, hangilerinin kaldığını ve başarısız olan dosya yolunu listeler.

:::note{title="up --force kaldırıldı"}
Eski CLI sürümlerinde `up --force` bayrağı vardı; yeniden inşa edilen çalıştırıcıda `up` için zorlama modu yoktur — başarısız olan migrasyonu düzeltin ve yeniden çalıştırın.
:::

## down {#down}

Migrasyonları en yeniden başlayarak geri alın. **Varsayılan olarak yalnızca en son tek migrasyon geri alınır.**

```bash
kysera migrate down
```

**Seçenekler:**

| Seçenek                | Açıklama                                             |
| ---------------------- | ---------------------------------------------------- |
| `--steps <number>`     | Geri alınacak migrasyon sayısı                       |
| `--count <number>`     | `--steps` için takma ad                              |
| `-t, --to <migration>` | Belirtilen migrasyondan *sonraki* her şeyi geri al  |
| `--all`                | Tüm migrasyonları geri al                            |
| `--dry-run`            | Veritabanına dokunmadan geri alma planını göster     |
| `-v, --verbose`        | Ayrıntılı çıktı göster                               |
| `-c, --config <path>`  | Yapılandırma dosyasının yolu                         |
| `--force`              | Onay istemini atla (`--all` tarafından kullanılır)    |
| `--json`               | Sonuçları JSON olarak ver                            |
| `-s, --schema <name>`  | PostgreSQL şema adı (varsayılan: `public`)           |

**Örnekler:**

```bash
# Rollback the most recent migration (no prompt)
kysera migrate down

# Rollback the last three
kysera migrate down --steps 3

# Rollback everything applied after a target (the target itself stays)
kysera migrate down --to 20260802140146_add_posts

# Rollback everything — prompts in a terminal, requires --force headless
kysera migrate down --all --force

# Preview
kysera migrate down --dry-run
```

**JSON biçimleri** — gerçek bir çalıştırma için `{ rolledBack, count, duration, dryRun: false }`; bir dry run ise `up --dry-run --json` ile aynı `{ dryRun: true, count, plan, table, dialect }` biçimine sahiptir.

:::warning{title="Geri alma semantiği"}
- Seçeneksiz `down` tam olarak **bir** migrasyonu geri alır — ve bunu onay istemi sormadan yapar. En üstte ne olduğundan emin değilseniz önce `--dry-run` kullanın.
- `--to <name>`, `<name>` migrasyonundan *sonra* çalıştırılan her şeyi geri alır ve `<name>` migrasyonunu uygulanmış olarak bırakır.
- `--all` korumalıdır: bir TTY üzerinde onay ister ve `--force` verilmediği sürece CI/pipe/JSON modunda **başarısız olur** — yıkıcı işlemler hiçbir zaman otomatik olarak ilerlemez.
- Kaydedilmiş bir migrasyonun dosyası silinmişse `down`, dosyayı sessizce atlayıp şema ile kayıtları uyumsuz bırakmak yerine işlemi reddeder (`FILE_NOT_FOUND`). Dosyayı geri yükleyin veya `baseline` ile mevcut durumu benimseyin.
:::

## status {#status}

Çalıştırılmış ve bekleyen migrasyonları gösterir. Salt okunurdur.

```bash
kysera migrate status
```

**Seçenekler:**

| Seçenek               | Açıklama                                    |
| --------------------- | ------------------------------------------- |
| `--json`              | JSON olarak çıktı ver                       |
| `-v, --verbose`       | Lehçe/şema/dizin/tablo ayrıntılarını göster |
| `-c, --config <path>` | Yapılandırma dosyasının yolu                |
| `-s, --schema <name>` | PostgreSQL şema adı (varsayılan: `public`)  |

Metin çıktısı çalıştırılmış migrasyonları (zaman damgalarıyla birlikte, dosyası kaybolanları işaretleyerek) ve bekleyenleri listeler. JSON biçimi CI tüketicileri için kararlıdır:

```bash
$ kysera migrate status --json
{
  "total": 2,
  "executed": [
    {
      "name": "20260802140146_add_posts",
      "executedAt": "2026-08-02T08:01:47.000Z",
      "checksum": "818423de0f33a778218558a64d0524c3e95193aa..."
    }
  ],
  "pending": [
    { "name": "20260802150000_add_comments", "path": "/work/my-app/migrations/20260802150000_add_comments.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

`--verbose --json` ile bir `database` nesnesi eklenir (dialect, schema, connection) — bağlantı dizesi her zaman kimlik bilgilerinden arındırılmış şekildedir.

## list {#list}

Migrasyonları, isteğe bağlı olarak filtrelenmiş şekilde listeler. Salt okunurdur; migrasyonlar dizini henüz mevcut olmadığında erişilebilir bir veritabanı olmadan da çalışır (`[]` çıktısı verir).

```bash
kysera migrate list
```

**Seçenekler:**

| Seçenek               | Açıklama                                    |
| --------------------- | ------------------------------------------- |
| `--pending`           | Yalnızca bekleyen migrasyonları göster      |
| `--executed`          | Yalnızca çalıştırılmış migrasyonları göster |
| `--json`              | JSON olarak çıktı ver                       |
| `-c, --config <path>` | Yapılandırma dosyasının yolu                |
| `-s, --schema <name>` | PostgreSQL şema adı (varsayılan: `public`)  |

`list --json` düz bir **dizi** döndürür — her migrasyon için bir girdi:

```bash
$ kysera migrate list --json
[
  {
    "name": "20260802140146_add_posts",
    "timestamp": "20260802140146",
    "status": "executed",
    "executedAt": "2026-08-02T08:01:47.000Z",
    "path": "/work/my-app/migrations/20260802140146_add_posts.ts"
  }
]
```

## baseline {#baseline}

Migrasyonları **çalıştırmadan** çalıştırılmış olarak işaretler — zaten var olan (elle, başka bir araçla veya veritabanı geri yüklemesiyle oluşturulmuş) bir şemayı benimsemek için kullanılır.

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**Seçenekler:**

| Seçenek               | Açıklama                                   |
| --------------------- | ------------------------------------------ |
| `--all`               | Bekleyen her migrasyonu baseline yap       |
| `-v, --verbose`       | Ayrıntılı çıktı göster                     |
| `-c, --config <path>` | Yapılandırma dosyasının yolu               |
| `--json`              | Sonuçları JSON olarak ver                  |
| `-s, --schema <name>` | PostgreSQL şema adı (varsayılan: `public`) |

Zaten çalıştırılmış adlar atlanır (hata olarak değil, bilgi olarak raporlanır); bilinmeyen adlar mevcut migrasyonların listesiyle başarısız olur. JSON biçimi: `{ marked, skipped, count, table, dialect }`.

**Tipik akış — mevcut bir veritabanını benimseme:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

Çalıştırılmış migration'ları, çalıştırma sırasında kaydedilen SHA-256 sağlama toplamlarını kullanarak diskteki dosyalarla karşılaştırın. Bu, geçmişin yeniden yazılmasına karşı korumanızdır: bir migration çalıştırıldıktan *sonra* düzenlenirse, dosya artık veritabanının geçirdiği değişiklikleri yansıtmaz.

```bash
kysera migrate verify
```

**Seçenekler:**

| Seçenek               | Açıklama                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------- |
| `--update`            | Sağlama toplamı olmayan çalıştırılmış kayıtlar için mevcut dosya sağlama toplamlarını saklar |
| `-v, --verbose`       | Ayrıntılı çıktı gösterir                                                                    |
| `-c, --config <path>` | Yapılandırma dosyasının yolu                                                                |
| `--json`              | Sonuçları JSON biçiminde yazdırır                                                           |
| `-s, --schema <name>` | PostgreSQL şema adı (varsayılan: `public`)                                                  |

Üç tür bulgu vardır:

| Tür                | Anlamı                                                                                    | Kontrolü başarısız kılar mı |
| ------------------ | ----------------------------------------------------------------------------------------- | --------------------------- |
| `modified`         | Dosya içeriği, çalıştırma sırasında kaydedilen sağlama toplamından farklı                 | Evet                        |
| `missing_file`     | Çalıştırılmış bir migration'ın dosyası kayıp                                              | Evet                        |
| `unknown_checksum` | Kayıt, sağlama toplamlarından öncesine ait (eski CLI veya kütüphane tarafından yazılmış) | Hayır (yalnızca uyarı)      |

Sapma durumunda komut `MIGRATION_DRIFT` hata koduyla `1` çıkış kodunu döner. Sağlama toplamı olmayan kayıtlar `--update` ile mevcut dosya hash'lerini alabilir (mevcut uyuşmayan sağlama toplamlarının üzerine asla yazılmaz).

```bash
$ kysera migrate verify --json
{
  "ok": true,
  "checked": 2,
  "pending": 0,
  "adopted": [],
  "issues": [],
  "table": "migrations",
  "dialect": "postgres"
}
```

## reset {#reset}

**Tüm** migration'ları geri alır. İsteğe bağlı olarak sonrasında yeniden çalıştırır ve yeniden seed eder.

```bash
kysera migrate reset --force
```

**Seçenekler:**

| Seçenek               | Açıklama                                             |
| --------------------- | ---------------------------------------------------- |
| `--force`             | Onay istemini atlar                                  |
| `--run`               | Sıfırlamadan sonra migration'ları yeniden çalıştırır |
| `--seed`              | Sıfırlamadan sonra seed'leri çalıştırır              |
| `-c, --config <path>` | Yapılandırma dosyasının yolu                         |
| `-v, --verbose`       | Ayrıntılı çıktı gösterir                             |
| `--json`              | Sonuçları JSON biçiminde yazdırır                    |
| `-s, --schema <name>` | PostgreSQL şema adı (varsayılan: `public`)           |

## fresh {#fresh}

Şemadaki **tüm tabloları** (yalnızca migration ile oluşturulanları değil) siler, ardından her migration'ı sıfırdan çalıştırır.

```bash
kysera migrate fresh --force
```

**Seçenekler:**

| Seçenek               | Açıklama                                    |
| --------------------- | ------------------------------------------- |
| `--seed`              | Migration sonrasında seed'leri çalıştırır   |
| `--force`             | Onay istemini atlar                         |
| `-c, --config <path>` | Yapılandırma dosyasının yolu                |
| `-v, --verbose`       | Ayrıntılı çıktı gösterir                    |
| `--json`              | Sonuçları JSON biçiminde yazdırır           |
| `-s, --schema <name>` | PostgreSQL şema adı (varsayılan: `public`)  |

:::danger{title="reset ve fresh veri yok eder"}
`reset`, her `down()` işlevini ters sırada çalıştırır; `fresh`, hedef şemadaki her tabloyu (PostgreSQL'de CASCADE ile) — herhangi bir migration tarafından oluşturulmamış olanlar dahil — siler. Her ikisi de bir TTY üzerinde onay ister ve etkileşimsiz (headless) ortamda **`--force` olmadan başarısız olur**. Önce yedek alın (`kysera db dump -o backup.sql`).
:::

## CI Reçeteleri {#ci-recipes}

```bash
# Fail the pipeline when migrations are pending
test "$(kysera migrate status --json | jq '.pending | length')" -eq 0

# Detect migration-history tampering
kysera migrate verify        # exits 1 on drift

# Review what a deploy would do
kysera migrate up --dry-run --json | jq -r '.plan[].name'

# Apply, with machine-readable result
kysera migrate up --json
```

Eşzamanlı dağıtım (deploy) işleri PostgreSQL/MySQL üzerinde güvenlidir: danışma kilidi (advisory lock) ikinci çalıştırıcının beklemesini sağlar ve ilki `migrations.lockTimeout` süresinin ardından hâlâ devam ediyorsa `MIGRATION_LOCKED` hatasıyla başarısız olur (ayrıca `--json` modunda stderr üzerinde `error.code` olarak yer alır).

## Çok Kiracılı Şemalar {#multi-tenant-schemas}

Her alt komut, `public` dışındaki bir PostgreSQL şeması üzerinde işlem yapmak için `-s, --schema <name>` seçeneğini kabul eder — her şema kendi izleme tablosuna sahip olur. Öncelik sırası: `--schema` bayrağı > `migrations.schema` > `database.schema` > `public`. Kiracı şemalarını hazırlamak için [schema](/tr/docs/cli/schema) sayfasına bakın.

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## Ayrıca Bakınız {#see-also}

- [@kysera/migrations](/tr/docs/api/migrations) — CLI'ın üzerine inşa edildiği kütüphane çalıştırıcısı
- [db](/tr/docs/cli/db) — yıkıcı işlemler öncesinde/sonrasında döküm alma (dump) ve geri yükleme (restore)
- [doctor](/tr/docs/cli/doctor) — migration durumu kontrolünü içerir
- [Yapılandırma](/tr/docs/cli/configuration) — `migrations.*` ayarları
