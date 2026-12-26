---
title: "rls"
description: "Hasilkan kebijakan Row-Level Security bawaan PostgreSQL"
slug: "/id/docs/cli/rls"
locale: "id"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Utilitas Row-Level Security untuk kebijakan bawaan PostgreSQL. Saat Anda mendefinisikan kebijakan dengan `defineRLSSchema` dari [@kysera/rls](/id/docs/plugins/rls), plugin dapat menerapkannya di lapisan ORM — tetapi PostgreSQL juga dapat menerapkannya langsung di dalam basis data dengan `CREATE POLICY`. Perintah-perintah ini menerjemahkan modul skema RLS Anda ke dalam SQL bawaan tersebut: `rls generate` mencetak (atau menulis) pernyataan mentahnya, sedangkan `rls migration` membungkusnya ke dalam migrasi Kysely yang siap dijalankan.

Kedua perintah tersebut tidak terhubung ke basis data — keduanya hanya memuat konfigurasi Anda (untuk memastikan dialeknya adalah PostgreSQL) dan modul skema Anda.

## Referensi Cepat {#quick-reference}

| Perintah                       | Deskripsi                                                             |
| ------------------------------ | --------------------------------------------------------------------- |
| `rls generate <schema-module>` | Menghasilkan pernyataan RLS bawaan PostgreSQL dari modul skema RLS    |
| `rls migration <schema-module>`| Menghasilkan file migrasi Kysely untuk menerapkan kebijakan           |

:::warning{title="Khusus PostgreSQL"}
RLS bawaan menargetkan fitur keamanan baris PostgreSQL. Jika dialek lain yang dikonfigurasi, kedua perintah akan langsung gagal (`RLS_DIALECT_ERROR`). Untuk MySQL dan SQLite, gunakan `rlsPlugin()` di tingkat ORM dari `@kysera/rls`.
:::

## Modul Skema {#the-schema-module}

Kedua perintah menerima jalur ke modul yang mengekspor hasil `defineRLSSchema(...)` sebagai default export (named export `rlsSchema` atau `schema` diterima sebagai fallback). Hanya kebijakan yang memuat SQL bawaan di `using` dan/atau `withCheck` yang akan menjadi pernyataan `CREATE POLICY` — kebijakan khusus ORM (`filter`/`validate`, atau kondisi fungsi tanpa SQL) akan dilewati dengan sebuah catatan.

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="condition wajib diisi"}
`defineRLSSchema` memvalidasi setiap kebijakan dan mewajibkan `condition` (aturan yang dievaluasi oleh plugin ORM — berupa fungsi atau string). Untuk kebijakan yang hanya ada sebagai SQL bawaan, berikan `condition: ''` dan letakkan SQL di `using`/`withCheck`.
:::

Aturan pemuatan modul:

- Modul `.js`/`.mjs`/`.cjs` yang telah dikompilasi selalu dapat dimuat.
- Modul `.ts`/`.mts` dapat dimuat saat runtime mendukung impor TypeScript — Node.js >= 22.18 (penghapusan tipe sintaks yang dapat dihapus) atau Bun. Karena CLI sendiri memerlukan Node >= 22.18, modul dengan anotasi tipe biasa langsung berfungsi tanpa konfigurasi tambahan; modul yang menggunakan sintaks yang tidak dapat dihapus (enum, namespace) harus dikompilasi terlebih dahulu.
- Impor milik modul itu sendiri harus dapat diselesaikan — `@kysera/rls` harus sudah terpasang di proyek Anda.

## rls generate {#rls-generate}

Cetak SQL bawaan ke stdout, atau tulis ke sebuah file.

```bash
kysera rls generate ./rls/schema.ts
```

### Opsi {#options}

| Opsi                       | Deskripsi                                                                |
| -------------------------- | ------------------------------------------------------------------------ |
| `-o, --output <file>`      | Menulis SQL ke file alih-alih ke stdout                                  |
| `--drop`                   | Menghasilkan pernyataan DROP/DISABLE alih-alih CREATE/ENABLE             |
| `--functions`              | Menambahkan fungsi pembantu konteks RLS di awal (`rls_current_user_id`, ...) |
| `-s, --schema <name>`      | Nama skema PostgreSQL (default: `public`)                                |
| `--policy-prefix <prefix>` | Awalan untuk nama kebijakan yang dihasilkan (default: `rls`)             |
| `--no-force`               | Melewati `FORCE ROW LEVEL SECURITY` (pemilik tabel melewati RLS)         |
| `--json`                   | Mengeluarkan `{ statements: [...] }` sebagai JSON                        |
| `-c, --config <path>`      | Jalur ke file konfigurasi                                                |

### Contoh {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

Nama kebijakan mengikuti pola `<prefix>_<table>_<type>_<index>` kecuali kebijakan menetapkan `name` sendiri.

Untuk beberapa perintah, kebijakan pertama mempertahankan nama dasarnya. Perintah berikutnya menambahkan akhiran seperti `_update`. Keempat perintah yang berbeda menghasilkan satu kebijakan `FOR ALL`.

Gunakan skema dan opsi yang sama untuk rollback. Perintah `--drop` hanya menargetkan nama kebijakan yang dihasilkan dari skema tersebut, termasuk nama eksplisit. Keamanan baris tetap aktif jika masih ada kebijakan lain di tabel.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` menambahkan fungsi pembantu SQL `STABLE` di awal yang dapat digunakan sebagai dasar oleh kebijakan (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), yang masing-masing membaca variabel sesi `app.*`. Opsi ini tidak dapat digabungkan dengan `--drop`.

Dengan `-o/--output`, direktori target dibuat sesuai kebutuhan dan ringkasannya dikirim ke stdout; opsi global `--dry-run` melaporkan apa yang akan ditulis tanpa menyentuh file.

:::warning{title="FORCE aktif secara default"}
SQL yang dihasilkan menyertakan `FORCE ROW LEVEL SECURITY`, sehingga pemilik tabel sekalipun tunduk pada kebijakan. Berikan `--no-force` jika aplikasi Anda terhubung sebagai peran pemilik dan harus melewati RLS — serta pahami dampaknya terhadap penegakan kebijakan.
:::

## rls migration {#rls-migration}

Menghasilkan file migrasi Kysely alih-alih SQL mentah — pernyataan yang sama dibungkus dalam `up()`/`down()`, lalu ditulis ke direktori migrasi Anda bersama migrasi lainnya.

```bash
kysera rls migration ./rls/schema.ts
```

### Opsi {#options-1}

| Opsi                       | Deskripsi                                                        |
| -------------------------- | ---------------------------------------------------------------- |
| `-d, --dir <path>`         | Direktori migrasi (default: dari konfigurasi)                    |
| `-n, --name <name>`        | Nama migrasi (default: `rls_policies`)                           |
| `-s, --schema <name>`      | Nama skema PostgreSQL (default: `public`)                        |
| `--policy-prefix <prefix>` | Awalan untuk nama kebijakan yang dihasilkan (default: `rls`)     |
| `--no-force`               | Melewati `FORCE ROW LEVEL SECURITY` (pemilik tabel melewati RLS) |
| `--no-functions`           | Menghilangkan fungsi pembantu konteks RLS dari migrasi           |
| `-c, --config <path>`      | Jalur ke file konfigurasi                                        |

### Contoh {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

File diberi nama `<timestamp>_<name>.ts`, sesuai dengan format penamaan `kysera migrate create`, sehingga [`kysera migrate up`](/id/docs/cli/migrate) mengambilnya secara berurutan. Fungsi `up()` membuat fungsi konteks (kecuali `--no-functions` diberikan), mengaktifkan keamanan baris, dan membuat kebijakan; fungsi `down()` menghapusnya kembali. Jika file dengan nama yang sama sudah ada, perintah akan gagal alih-alih menimpanya; opsi global `--dry-run` menampilkan pratinjau tanpa menulis file.

Perhatikan bahwa default keduanya sengaja berbeda: `rls generate` tidak menyertakan fungsi pembantu kecuali Anda memberikan `--functions`, sedangkan `rls migration` menyertakannya kecuali Anda memberikan `--no-functions` — sebuah migrasi harus bersifat mandiri.

## Alur Kerja Umum {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## Lihat Juga {#see-also}

- [plugin @kysera/rls](/id/docs/plugins/rls) — penerapan skema yang sama di tingkat ORM, dan cara mengatur konteks sesi
- [migrate](/id/docs/cli/migrate) — menerapkan migrasi yang dihasilkan
- [schema](/id/docs/cli/schema) — pengelolaan multi-tenant skema-per-tenant, strategi isolasi alternatif
