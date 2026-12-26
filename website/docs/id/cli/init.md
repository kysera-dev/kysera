---
title: "init"
description: "Menginisialisasi proyek Kysera baru"
slug: "/id/docs/cli/init"
locale: "id"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Buat proyek awal dengan [Kysera CLI](/id/docs/cli/overview#installation) menggunakan prompt interaktif atau opsi baris perintah. CLI menulis [URL registri Omnitron](/id/docs/getting-started#prerequisites) ke berkas `.npmrc` proyek baru. CLI juga menulis `pnpm-workspace.yaml` untuk pnpm atau `.yarnrc.yml` untuk Yarn. Pengaturan yang dihasilkan tidak berisi kredensial apa pun dan membiarkan konfigurasi pengguna Anda tetap utuh.

Proyek awal memerlukan Node.js 22.18.0 atau versi yang lebih baru. Proyek ini menyematkan paket Kysera ke versi CLI dan menggunakan rentang dependensi CLI untuk Kysely dan driver yang dipilih. Templat TypeScript PostgreSQL dan SQLite menyertakan tipe driver masing-masing.

`checkConnection()` yang dihasilkan menjalankan `SELECT 1`, yang sudah berfungsi sebelum migrasi pertama. Kueri yang gagal membuat proyek awal basic keluar dengan status bukan nol, rute kesehatan REST mengembalikan HTTP 503, dan resolver kesehatan GraphQL melaporkan `unhealthy`.

## Penggunaan {#usage}

```bash
kysera init [project-name]
```

Kosongkan nama proyek untuk penyiapan interaktif di terminal. Di dalam skrip, teruskan nama proyek dan opsi secara eksplisit. `--json` tidak didukung dan gagal sebelum berkas ditulis.

:::caution{title="Direktori saat ini"}
Direktori bernama harus baru atau kosong. `kysera init .` dapat berdampingan dengan berkas lain yang tidak terkait. Perintah ini memeriksa jalur yang direncanakan sebelum menulis dan menolak menimpa berkas yang sudah ada. Konfigurasi manajer paket, lockfile, atau `node_modules` dapat menyebabkan `REGISTRY_CONFLICT`. Pilih direktori baru jika hal itu terjadi.

Jika Git diaktifkan, `.git` yang sudah ada atau target Git eksplisit di lingkungan akan menyebabkan `GIT_TARGET_CONFLICT`. Inisialisasi mencoba melakukan commit hanya pada berkas yang dihasilkan. Gunakan `--no-git --no-install` untuk meninjaunya sebelum menjalankan salah satu langkah tersebut. Jika penginstal gagal, perbaiki masalah yang dilaporkan dan jalankan perintah instalasi manajer paket yang dipilih di dalam proyek yang dihasilkan.
:::

## Opsi {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## Templat {#templates}

Struktur direktori di bawah ini menampilkan templat TypeScript. Semuanya menyertakan modul basis data dan contoh berkas lingkungan. Proyek PostgreSQL dan MySQL juga menyertakan `SECURITY.md`.

### basic {#basic}

Penyiapan minimal dengan paket inti:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Penyiapan REST API Express.js:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Server Apollo GraphQL:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Struktur direktori monorepo:

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

Untuk templat monorepo, `--package-manager pnpm` menambahkan `apps/*` dan `packages/*` ke `pnpm-workspace.yaml`. Templat pnpm lainnya menggunakan `.`. Tambahkan konfigurasi Turbo Anda sendiri jika menginginkan orkestrasi tugas.

## Plugin yang Tersedia {#available-plugins}

Paket yang dipilih ditambahkan sebagai dependensi dan ditandai aktif dalam konfigurasi CLI. Modul `database` pada proyek awal membuat instans Kysely. Daftarkan plugin dengan [`createExecutor`](/id/docs/api/executor) atau [`createORM`](/id/docs/api/repository) untuk mengaktifkan perilaku runtime-nya.

- `timestamps` - created_at/updated_at otomatis
- `soft-delete` - Fungsionalitas soft delete
- `audit` - Pencatatan log audit
- `rls` - Keamanan tingkat baris (row-level security)

## Contoh {#examples}

### Mode Interaktif {#interactive-mode}

```bash
kysera init
```

### Non-Interaktif {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### Proyek JavaScript {#javascript-projects}

Di Kysera 0.10.7, `--no-typescript` membuat berkas sumber JavaScript ESM, `kysera.config.js`, dan `eslint.config.js`. Opsi ini menghilangkan `tsconfig.json`, skrip build dan pemeriksaan tipe TypeScript, serta dependensi pengembangan khusus TypeScript. Migrasi yang dihasilkan menggunakan pola `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

Skrip `migrate:create` yang dihasilkan meneruskan `--no-ts`. Untuk pemanggilan CLI langsung, gunakan `kysera migrate create create_users --no-ts`. Aplikasi berjalan dari `src/index.js`, dan `npm run dev` menggunakan mode pantau Node.

## Berkas yang Dihasilkan {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

Status migrasi dilacak di tabel bawaan `migrations`; tetapkan `migrations.tableName` hanya jika Anda memerlukan tabel lain.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

Salin berkas ini menjadi `.env` dan atur kredensial untuk basis data yang sudah ada. CLI membaca `.env` di direktori kerja dan mempertahankan variabel yang sudah ditetapkan di lingkungan. Proyek awal mandiri membaca `process.env`. Untuk proyek awal TypeScript yang dikompilasi, muat berkas tersebut secara eksplisit saat menjalankan Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
