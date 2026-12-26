---
title: "Panduan Migrasi v0.8 → v0.9"
description: "Meningkatkan versi Kysera dari v0.8 ke v0.9 (kysely 0.29)"
slug: "/id/docs/guides/migration-v09"
locale: "id"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Panduan Migrasi: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

v0.9 memindahkan toolkit ke **kysely 0.29**, memperkuat lapisan operator kueri,
dan menutup sejumlah celah kegagalan senyap yang ditemukan selama audit basis kode menyeluruh.
Sebagian besar aplikasi dapat melakukan peningkatan tanpa mengubah kode — perubahan yang memutus kompatibilitas di bawah ini
merupakan koreksi atas perilaku yang sebelumnya sudah keliru atau berbahaya.

## Persyaratan {#requirements}

| Persyaratan | v0.8 | v0.9 |
| ----------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Sorotan Kysely 0.29 yang relevan bagi pengguna Kysera: helper waktu kompilasi `$pickTables`/`$omitTables`,
transaksi terkontrol di mana saja, pembatalan kueri melalui `AbortSignal`,
dan ekspor migrasi dipindahkan ke `'kysely/migration'`
(Kysera menyertakan runner-nya sendiri — tidak perlu perubahan impor untuk `@kysera/migrations`).

## Koreksi Perilaku yang Memutus Kompatibilitas {#breaking-behavior-corrections}

### 1. Nilai operator yang tidak valid kini melempar galat (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Sebelumnya, operator yang valid dengan nilai yang tidak valid secara diam-diam **membuang
filter** dan mengembalikan seluruh isi tabel:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Jika Anda bergantung pada perilaku lama, perbaiki nilai operatornya — filter tersebut tidak pernah
menyaring data seperti yang Anda kira.

### 2. `$ne` / `$nin` kini mengikuti semantik NULL MongoDB {#2-ne--nin-now-follow-mongodb-null-semantics}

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

`$in: [x, null]` kini juga mencocokkan baris NULL.

### 3. `$ilike` kini portabel {#3-ilike-is-portable}

`$ilike` dikompilasi menjadi `LOWER(col) LIKE LOWER(pattern)` dan berfungsi di setiap
dialek (sebelumnya memancarkan kata kunci `ILIKE` milik PostgreSQL, yang mengalami crash pada
MySQL/SQLite/MSSQL). Pengguna PostgreSQL yang membutuhkan `ILIKE` bawaan (indeks trigram)
sebaiknya menggunakan DAL atau kysely mentah.

### 4. `orderBy` dan nama kolom dinamis kini divalidasi {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` dulunya langsung diteruskan dan secara diam-diam
salah mengurutkan pada beberapa dialek; kini pemanggilan tersebut melempar galat. Teruskan kolom dan arah pengurutan
secara terpisah: `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

Validasi nama kolom tidak lagi bergantung pada `NODE_ENV`: pemeriksaan bentuk pengenal
selalu dijalankan (ringan), dan pemeriksaan daftar putih yang ketat dijalankan saat Anda menyertakan
`allowedColumns`. Lingkungan pengembangan dan produksi kini berperilaku identik.

### 5. Perbaikan `withTransaction` DAL: isolationLevel, nesting cakupan skema {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

Dua kegagalan senyap pada `@kysera/dal` telah diperbaiki:

- `withTransaction(db, fn, { isolationLevel })` kini benar-benar menerapkan tingkat isolasi
  tersebut. Builder Kysely bersifat imutabel — kode sebelumnya membuang
  builder yang dikembalikan oleh `setIsolationLevel()`, sehingga setiap transaksi berjalan pada
  bawaan dialek meskipun tampak telah dikonfigurasi.
- Konteks cakupan skema yang dibuat di dalam transaksi
  (`createContext(ctx.db.withSchema(...), ...)`) tidak lagi kehilangan deteksi
  transaksi: `withTransaction` bersarang di atasnya kini dengan tepat membuka
  **savepoint** alih-alih mencoba membuat transaksi tingkat atas kedua
  (kysely 0.29 menolak hal tersebut; SQLite koneksi tunggal mengalami deadlock).

### 6. `testWithIsolation` menggunakan `setIsolationLevel` milik kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

`testWithIsolation` pada `@kysera/testing` tidak lagi menjalankan perintah mentah
`SET TRANSACTION ISOLATION LEVEL` (yang gagal di dalam transaksi MySQL yang sedang
berjalan dan merupakan galat sintaks di SQLite). Kini ia mendelegasikannya ke builder
transaksi kysely yang sadar dialek.

## Kemampuan Baru {#new-capabilities}

### Executor mencakup setiap API instans turunan (termasuk kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Plugin tidak lagi hilang secara diam-diam pada:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (sebelumnya hanya `execute` yang diekspos)
- transaksi terkontrol `startTransaction()`, termasuk yang diturunkan dari savepoint
- callback `connection()`
- bentuk CTE ekspresi langsung `with(name, query)` (baru di kysely 0.29)

Getter `#private` bawaan (`db.schema`, introspeksi) kini berfungsi melalui
proksi — `executor.schema.createTable(...)` sebelumnya melempar
`Cannot read private member`.

### Referensi tabel beralias kini aman {#aliased-table-references-are-safe}

`selectFrom('users as u')` sebelumnya membuat soft-delete mengalami crash (SQL tidak valid) atau —
lebih buruk lagi — secara diam-diam melewati filter plugin ketika daftar izin `tables:` ditetapkan.
Plugin kini menerima nama tabel dasar beserta `context.alias` /
`context.tableExpression`, dan plugin bawaan mengkualifikasikan kondisinya
dengan alias tersebut. Bentuk larik cross-join menerapkan plugin per entri.

Penulis plugin kustom: kualifikasikan kondisi kolom dengan
`context.alias ?? context.table`.

### Advisory lock pada runner migrasi {#migration-runner-advisory-lock}

Deployment yang berjalan bersamaan tidak lagi menjalankan migrasi dua kali: runner mengambil
`pg_try_advisory_lock` PostgreSQL / `GET_LOCK` MySQL di setiap eksekusi
(`advisoryLock: true` secara bawaan, `lockTimeoutMs: 60000`). Lihat
[panduan Migrasi](/id/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` mengidentifikasi instans SQLite/MSSQL yang sebenarnya {#detectdialect-identifies-real-sqlitemssql-instances}

Deteksi kini didasarkan pada gaya placeholder parameter (`$1` / `?` / `@1`), yang
tidak ambigu di seluruh kompilator kysely. Instans SQLite yang sebenarnya
sebelumnya dilaporkan sebagai `postgres` (keduanya menggunakan tanda kutip ganda untuk pengenal), yang memberikan
format stempel waktu yang salah ke plugin pada SQLite.

### Perbaikan adaptor MySQL (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` menangani kunci hasil `information_schema` huruf besar
  pada MySQL 8 (sebelumnya mengembalikan entri `undefined`)
- `getDatabaseSize` mengonversi string DECIMAL/BIGINT yang dikembalikan driver menjadi
  angka (berlaku juga untuk adaptor PostgreSQL)

## Peningkatan Keamanan (Lapisan Plugin) {#security-hardening-plugin-layer}

### RLS kini menerapkan kebijakan filter pada mutasi jalur DAL {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Sebelumnya `executor.updateTable(...)` / `executor.deleteFrom(...)` (jalur
DAL) tidak menerima **pemeriksaan RLS sama sekali** — konteks tenant-1 dapat menulis ulang atau
menghapus baris milik tenant-2. Pernyataan UPDATE dan DELETE kini mendapatkan predikat filter
yang sama seperti SELECT yang ditambahkan pada level SQL; jika konteks tidak ada (dan
`allowUnfilteredQueries: false`), keduanya tidak mencocokkan baris mana pun.

**Keterbatasan INSERT:** sebuah INSERT tidak memiliki klausa WHERE untuk dipersempit. Pemeriksaan
kebijakan tingkat nilai (`allow`/`validate`) berjalan di pembungkus repositori — arahkan
operasi insert melalui repositori, atau gunakan RLS bawaan basis data sebagai pengaman cadangan.

### soft-delete: metode "with deleted" tidak lagi melewati plugin lain {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` /
`hardDelete()` sebelumnya menggunakan instans Kysely mentah, sehingga secara diam-diam melewati **semua**
plugin — bila digabungkan dengan RLS, ini membocorkan baris milik tenant lain. Kini metode-metode tersebut menggunakan
opt-out terlingkup (`withPluginMetadata(executor, { includeDeleted: true })` dari
`@kysera/executor`): hanya predikat soft-delete yang dilewati, RLS dan
plugin lainnya tetap diberlakukan.

### soft-delete mempersempit UPDATE/DELETE {#soft-delete-narrows-updatedelete}

Pembaruan/penghapusan umum melalui executor kini menyertakan
`deleted_at IS NULL` — baris yang di-soft-delete tidak lagi dapat diubah secara diam-diam
atau dihapus permanen melalui jalur umum. `softDelete`/`restore`/`hardDelete`
melakukan opt-out secara internal (softDelete tetap idempoten).

### Nama CTE dikecualikan dari intersepsi plugin {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` sebelumnya memperlakukan `t` sebagai tabel nyata —
soft-delete memancarkan `t.deleted_at` (SQL tidak valid). Isi CTE tetap
diintersepsi; nama CTE yang terdaftar dilewati. Bentuk callback pembuat nama
(`with(cte => cte('name')...)`) tidak memiliki nama yang diketahui secara statis dan tidak
dilacak.

### Repositori ORM mempertahankan plugin di dalam transaksi {#orm-repositories-keep-plugins-inside-transactions}

`repo.withTransaction(trx)` pada repositori yang dibuat melalui `createORM` dulunya
mengembalikan repositori **tanpa plugin** — tanpa metode soft-delete, tanpa stempel waktu,
tanpa baris audit, tanpa pemeriksaan RLS, secara diam-diam. Kini metode ini menjalankan kembali seluruh rantai
ekstensi plugin terhadap transaksi yang dibungkus plugin.

## Pengingat Pola yang Direkomendasikan {#recommended-pattern-reminder}

`repo.transaction(fn)` memberikan `Transaction` kysely mentah kepada callback. Pemanggilan pada
repositori **luar** di dalam callback tetap terikat pada executor dasar —
pemanggilan tersebut keluar dari transaksi, dan karena mutex koneksi tunggal yang ketat pada kysely 0.29,
hal ini menyebabkan deadlock di SQLite. Selalu ikat ulang:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Perubahan Pengemasan {#packaging-changes}

- `@kysera/executor` kini menjadi peer **wajib** bagi soft-delete / timestamps /
  audit / rls (keempatnya mengimpor nilai runtime darinya; instalasi tanpa paket tersebut
  gagal saat waktu impor).
- `RLSPluginOptionsSchema` dipindahkan dari titik masuk utama `@kysera/rls` ke
  `@kysera/rls/schema` — titik masuk utama tidak lagi mengimpor `zod` secara langsung
  (yang merupakan peer opsional), menyelaraskannya dengan plugin lainnya.
