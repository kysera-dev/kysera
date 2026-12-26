---
title: "migrate"
description: "Perintah migrasi database"
slug: "/id/docs/cli/migrate"
locale: "id"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

Manajemen migrasi database. Ini adalah grup perintah yang akan Anda gunakan sehari-hari: membuat file migrasi, menerapkannya, memeriksa status database saat ini, dan — saat terjadi masalah — melakukan rollback, mengadopsi skema, atau memverifikasi. Grup perintah ini dibangun langsung di atas runner [@kysera/migrations](/id/docs/api/migrations), sehingga aplikasi yang menggunakan library dan CLI memiliki perilaku serta tabel pelacakan yang sama.

## Referensi Cepat {#quick-reference}

| Perintah   | Deskripsi                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------- |
| `create`   | Membuat file migrasi baru                                                                   |
| `up`       | Menjalankan migrasi yang tertunda                                                           |
| `down`     | Melakukan rollback migrasi (default: yang paling baru)                                      |
| `status`   | Menampilkan migrasi yang sudah dijalankan vs yang tertunda                                  |
| `list`     | Menampilkan daftar semua migrasi                                                            |
| `baseline` | Menandai migrasi sebagai sudah dijalankan tanpa mengeksekusinya                             |
| `verify`   | Memverifikasi kesesuaian migrasi yang dijalankan dengan file di disk (penyimpangan checksum) |
| `reset`    | Melakukan rollback semua migrasi (berbahaya!)                                               |
| `fresh`    | Menghapus semua tabel dan menjalankan ulang migrasi (berbahaya!)                            |

## Cara Eksekusi Dilacak dan Dikunci {#how-runs-are-tracked-and-locked}

- **Tabel pelacakan** — migrasi yang telah dijalankan dicatat dalam tabel `migrations` (dapat dikonfigurasi melalui `migrations.tableName`): `name` sebagai primary key, `executed_at`, ditambah kolom `checksum` nullable yang dikelola CLI untuk `verify`. Strukturnya kompatibel dengan tabel yang dibuat langsung oleh `@kysera/migrations` (kolom checksum ditambahkan langsung di tempat) serta dengan tabel dari versi CLI yang lebih lama (kolom tambahannya tetap diisi).
- **Advisory lock** — pada PostgreSQL dan MySQL, eksekusi bersamaan diserialkan melalui advisory lock database (SQLite secara alami bersifat single-writer). Perintah `kysera migrate up` kedua akan menunggu hingga `migrations.lockTimeout` (default 10 detik) lalu gagal dengan kode error `MIGRATION_LOCKED` — tidak pernah berjalan saling bertumpuk. Nonaktifkan dengan `migrations.lockTable: false` (tidak aman).
- **Pencatatan atomik** — setiap migrasi dijalankan di dalam transaksi *bersamaan dengan* penulisan ke tabel pelacakan, sehingga kegagalan di tengah proses tidak akan meninggalkan migrasi yang sudah diterapkan tetapi tidak tercatat.
- **Pembacaan read-only** — `status`, `list`, `verify`, dan setiap `--dry-run` tidak melakukan penulisan sama sekali; bahkan tidak membuat tabel pelacakan.

## File Migrasi {#migration-files}

File berada di `migrations.directory` (default `./migrations`) dan diberi nama `YYYYMMDDHHMMSS_name.ts` — file dieksekusi berdasarkan urutan nama file, dan `.ts`, `.js`, serta `.mjs` semuanya dapat ditemukan. Setiap migrasi harus mengekspor `up` dan `down`:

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

Migrasi TypeScript diimpor secara langsung — tanpa langkah build. Ini bergantung pada type stripping milik Node (CLI memerlukan Node >= 22.18, di mana fitur tersebut tersedia; Bun juga berfungsi), jadi gunakan sintaks TypeScript yang dapat dihapus (erasable) pada migrasi: anotasi tipe diperbolehkan, sedangkan enum dan namespace tidak. Dua file dengan basename yang sama (misalnya salinan `.ts` dan `.js`) akan menghasilkan error.

## create {#create}

Membuat file migrasi baru. Awalan timestamp dibuat secara otomatis untuk Anda.

```bash
kysera migrate create add_users_table
```

**Opsi:**

| Opsi                    | Deskripsi                                                                        |
| ----------------------- | -------------------------------------------------------------------------------- |
| `-d, --dir <path>`      | Direktori migrasi (default: `./migrations`)                                      |
| `--directory <path>`    | Alias untuk `--dir`                                                              |
| `-t, --template <type>` | Template migrasi (default: `default`)                                            |
| `--ts` / `--no-ts`      | Menghasilkan TypeScript (default) atau JavaScript                                |
| `--table <name>`        | Nama tabel untuk template berbasis tabel                                         |
| `--columns <list>`      | Definisi kolom dipisahkan koma (`name:type:nullable:default`)                    |
| `--json`                | Menghasilkan output `{ name, filename, path, template, timestamp }` sebagai JSON |

:::note
`migrate create` menerima `--dir` atau `--directory`. Opsi `--dir` yang ditentukan secara eksplisit akan diprioritaskan jika keduanya diisi. Perintah ini mengabaikan pengaturan `migrations.directory`. Semua perintah migrate lainnya mematuhi konfigurasi tersebut.
:::

**Template:** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. Template `alter-table`, `add-columns`, `drop-columns`, dan `add-foreign-key` memerlukan `--table`; `create-table` menurunkan nama tabel dari nama migrasi (`add_posts` → `posts`) saat `--table` tidak disertakan.

Untuk `seed-data`, tentukan `--table` dan isi baris data di dalam `up`. Fungsi `down` yang dihasilkan akan melempar error sampai Anda mengganti guard-nya dengan rollback yang menargetkan baris-baris tersebut secara tepat. Catat pengidentifikasi yang stabil dan uji kedua arah pada database terisolasi sebelum menerapkan migrasi.

**Contoh:**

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

Menjalankan migrasi yang tertunda, dimulai dari yang paling lama.

```bash
kysera migrate up
```

**Opsi:**

| Opsi                   | Deskripsi                                              |
| ---------------------- | ------------------------------------------------------ |
| `-t, --to <migration>` | Menjalankan migrasi hingga migrasi tertentu (inklusif) |
| `--steps <number>`     | Jumlah migrasi yang akan dijalankan                    |
| `--count <number>`     | Alias untuk `--steps`                                  |
| `--dry-run`            | Menampilkan rencana eksekusi tanpa menyentuh database  |
| `-v, --verbose`        | Menampilkan output mendetail                           |
| `-c, --config <path>`  | Path ke file konfigurasi                               |
| `--json`               | Menghasilkan output hasil sebagai JSON                 |
| `-s, --schema <name>`  | Nama skema PostgreSQL (default: `public`)              |

**Contoh:**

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

Progres dikirim ke stderr, satu baris per migrasi:

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**Struktur JSON** — eksekusi nyata menghasilkan `{ executed, count, duration, dryRun: false }`; dry run menghasilkan rencananya:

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

Jika sebuah migrasi gagal, eksekusi berhenti di titik tersebut (migrasi yang sudah diterapkan tetap diterapkan — masing-masing berjalan dalam transaksinya sendiri) dan error akan mencantumkan secara persis migrasi mana yang sudah diterapkan sebelum kegagalan dan mana yang tersisa, beserta path file yang gagal.

:::note{title="up --force sudah dihapus"}
Versi CLI yang lebih lama memiliki flag `up --force`; runner yang dibangun ulang tidak memiliki mode paksa untuk `up` — perbaiki migrasi yang gagal lalu jalankan ulang.
:::

## down {#down}

Melakukan rollback migrasi, dimulai dari yang paling baru. **Secara default hanya satu migrasi paling baru yang di-rollback.**

```bash
kysera migrate down
```

**Opsi:**

| Opsi                   | Deskripsi                                                      |
| ---------------------- | -------------------------------------------------------------- |
| `--steps <number>`     | Jumlah migrasi yang akan di-rollback                           |
| `--count <number>`     | Alias untuk `--steps`                                          |
| `-t, --to <migration>` | Melakukan rollback semua hal *setelah* migrasi yang ditentukan |
| `--all`                | Melakukan rollback semua migrasi                               |
| `--dry-run`            | Menampilkan rencana rollback tanpa menyentuh database          |
| `-v, --verbose`        | Menampilkan output mendetail                                   |
| `-c, --config <path>`  | Path ke file konfigurasi                                     |
| `--force`              | Melewati prompt konfirmasi (digunakan oleh `--all`)            |
| `--json`               | Menghasilkan output hasil sebagai JSON                         |
| `-s, --schema <name>`  | Nama skema PostgreSQL (default: `public`)                      |

**Contoh:**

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

**Struktur JSON** — `{ rolledBack, count, duration, dryRun: false }` untuk eksekusi nyata; dry run memiliki struktur `{ dryRun: true, count, plan, table, dialect }` yang sama seperti `up --dry-run --json`.

:::warning{title="Semantik rollback"}
- `down` tanpa opsi melakukan rollback tepat **satu** migrasi — dan melakukannya tanpa prompt konfirmasi. Gunakan `--dry-run` terlebih dahulu jika Anda tidak yakin apa yang berada di urutan teratas.
- `--to <name>` melakukan rollback terhadap semua yang dijalankan *setelah* `<name>`, sehingga `<name>` sendiri tetap diterapkan.
- `--all` dilindungi: opsi ini meminta konfirmasi pada TTY dan **gagal** di mode CI/pipe/JSON kecuali `--force` diberikan — operasi destruktif tidak pernah berjalan otomatis.
- Jika file dari migrasi yang tercatat telah dihapus, `down` akan menolak (`FILE_NOT_FOUND`) daripada melewatinya secara diam-diam dan membuat skema serta pencatatan tidak sinkron. Pulihkan file tersebut, atau adopsi status saat ini dengan `baseline`.
:::

## status {#status}

Menampilkan migrasi yang sudah dijalankan vs yang tertunda. Bersifat read-only.

```bash
kysera migrate status
```

**Opsi:**

| Opsi                  | Deskripsi                                         |
| --------------------- | ------------------------------------------------- |
| `--json`              | Menghasilkan output sebagai JSON                  |
| `-v, --verbose`       | Menampilkan detail dialect/schema/directory/table |
| `-c, --config <path>` | Path ke file konfigurasi                          |
| `-s, --schema <name>` | Nama skema PostgreSQL (default: `public`)         |

Output teks mencantumkan migrasi yang telah dijalankan (beserta timestamp, menandai file mana pun yang hilang) dan migrasi yang tertunda. Struktur JSON bersifat stabil untuk konsumen CI:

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

Dengan `--verbose --json`, objek `database` ditambahkan (dialect, schema, connection) — string koneksi selalu disensor kredensialnya.

## list {#list}

Menampilkan daftar migrasi, dengan filter opsional. Bersifat read-only; berfungsi tanpa database yang dapat dijangkau ketika direktori migrasi belum ada (menghasilkan `[]`).

```bash
kysera migrate list
```

**Opsi:**

| Opsi                  | Deskripsi                                      |
| --------------------- | ---------------------------------------------- |
| `--pending`           | Hanya menampilkan migrasi yang tertunda        |
| `--executed`          | Hanya menampilkan migrasi yang sudah dijalankan |
| `--json`              | Menghasilkan output sebagai JSON               |
| `-c, --config <path>` | Path ke file konfigurasi                       |
| `-s, --schema <name>` | Nama skema PostgreSQL (default: `public`)      |

`list --json` berupa **array** datar — satu entri per migrasi:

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

Menandai migrasi sebagai sudah dijalankan **tanpa mengeksekusinya** — untuk mengadopsi skema yang sudah ada (dibuat secara manual, oleh alat lain, atau melalui pemulihan database).

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**Opsi:**

| Opsi                  | Deskripsi                                        |
| --------------------- | ------------------------------------------------ |
| `--all`               | Menjadikan baseline setiap migrasi yang tertunda |
| `-v, --verbose`       | Menampilkan output mendetail                     |
| `-c, --config <path>` | Path ke file konfigurasi                         |
| `--json`              | Menghasilkan output hasil sebagai JSON           |
| `-s, --schema <name>` | Nama skema PostgreSQL (default: `public`)        |

Nama yang sudah dijalankan akan dilewati (dilaporkan, bukan dianggap error); nama yang tidak dikenal akan gagal dengan daftar migrasi yang tersedia. Struktur JSON: `{ marked, skipped, count, table, dialect }`.

**Alur umum — mengadopsi database yang sudah ada:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

Bandingkan migrasi yang telah dijalankan dengan file di disk menggunakan checksum SHA-256 yang dicatat saat eksekusi. Ini adalah pengaman Anda terhadap penulisan ulang riwayat: migrasi yang diedit *setelah* dijalankan berarti file tersebut tidak lagi menggambarkan apa yang telah dilalui oleh database.

```bash
kysera migrate verify
```

**Opsi:**

| Opsi                  | Deskripsi                                                                        |
| --------------------- | -------------------------------------------------------------------------------- |
| `--update`            | Simpan checksum file saat ini untuk catatan yang sudah dijalankan tanpa checksum |
| `-v, --verbose`       | Tampilkan output terperinci                                                      |
| `-c, --config <path>` | Path ke file konfigurasi                                                         |
| `--json`              | Keluarkan hasil dalam format JSON                                                |
| `-s, --schema <name>` | Nama schema PostgreSQL (default: `public`)                                       |

Tiga jenis temuan:

| Jenis              | Arti                                                                      | Menggagalkan pemeriksaan |
| ------------------ | ------------------------------------------------------------------------- | ------------------------ |
| `modified`         | Isi file berbeda dari checksum yang dicatat saat eksekusi                 | Ya                       |
| `missing_file`     | File migrasi yang telah dijalankan sudah tidak ada                        | Ya                       |
| `unknown_checksum` | Catatan dibuat sebelum ada checksum (CLI lama, atau ditulis oleh library) | Tidak (hanya peringatan) |

Jika terjadi drift, perintah keluar dengan status `1` dan kode error `MIGRATION_DRIFT`. Catatan tanpa checksum dapat mengadopsi hash file saat ini melalui `--update` (checksum lama yang tidak cocok tidak akan pernah ditimpa).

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

Rollback **semua** migrasi. Secara opsional jalankan ulang dan seed ulang setelahnya.

```bash
kysera migrate reset --force
```

**Opsi:**

| Opsi                  | Deskripsi                                  |
| --------------------- | ------------------------------------------ |
| `--force`             | Lewati prompt konfirmasi                   |
| `--run`               | Jalankan ulang migrasi setelah reset       |
| `--seed`              | Jalankan seed setelah reset                |
| `-c, --config <path>` | Path ke file konfigurasi                   |
| `-v, --verbose`       | Tampilkan output terperinci                |
| `--json`              | Keluarkan hasil dalam format JSON          |
| `-s, --schema <name>` | Nama schema PostgreSQL (default: `public`) |

## fresh {#fresh}

Hapus **semua tabel** di dalam schema (bukan hanya yang dimigrasi), lalu jalankan setiap migrasi dari awal.

```bash
kysera migrate fresh --force
```

**Opsi:**

| Opsi                  | Deskripsi                                  |
| --------------------- | ------------------------------------------ |
| `--seed`              | Jalankan seed setelah migrasi              |
| `--force`             | Lewati prompt konfirmasi                   |
| `-c, --config <path>` | Path ke file konfigurasi                   |
| `-v, --verbose`       | Tampilkan output terperinci                |
| `--json`              | Keluarkan hasil dalam format JSON          |
| `-s, --schema <name>` | Nama schema PostgreSQL (default: `public`) |

:::danger{title="reset dan fresh menghapus data"}
`reset` menjalankan setiap `down()` dalam urutan terbalik; `fresh` menghapus setiap tabel dalam schema target (CASCADE pada PostgreSQL) termasuk tabel yang tidak dibuat oleh migrasi mana pun. Keduanya meminta konfirmasi di TTY dan **gagal tanpa `--force`** saat berjalan headless. Buat backup terlebih dahulu (`kysera db dump -o backup.sql`).
:::

## Resep CI {#ci-recipes}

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

Job deploy yang berjalan bersamaan aman di PostgreSQL/MySQL: advisory lock membuat runner kedua menunggu, lalu gagal dengan `MIGRATION_LOCKED` (juga tersedia sebagai `error.code` pada mode `--json` di stderr) jika yang pertama masih berjalan setelah `migrations.lockTimeout`.

## Schema Multi-Tenant {#multi-tenant-schemas}

Setiap subperintah menerima `-s, --schema <name>` untuk beroperasi pada schema PostgreSQL selain `public` — setiap schema mendapatkan tabel pelacakannya sendiri. Urutan prioritas: flag `--schema` > `migrations.schema` > `database.schema` > `public`. Lihat [schema](/id/docs/cli/schema) untuk menyediakan schema tenant.

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## Lihat Juga {#see-also}

- [@kysera/migrations](/id/docs/api/migrations) — library runner yang menjadi dasar CLI ini
- [db](/id/docs/cli/db) — dump/restore sebelum dan sesudah operasi destruktif
- [doctor](/id/docs/cli/doctor) — mencakup pemeriksaan status migrasi
- [Konfigurasi](/id/docs/cli/configuration) — pengaturan `migrations.*`
