---
title: "Node.js, Bun, dan Deno"
description: "Menjalankan Kysera di berbagai runtime JavaScript — apa yang dijamin, apa yang diuji, dan konfigurasi per runtime"
slug: "/id/docs/guides/runtimes"
locale: "id"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun, dan Deno {#node-js-bun-and-deno}

Kysera menargetkan ketiga runtime JavaScript sisi server. Panduan ini menjelaskan arti konkret dari "lintas-runtime" bagi paket-paket ini, bagian mana saja yang spesifik terhadap runtime (sebagian besar driver), serta cara melakukan bootstrap pada setiap runtime.

## Arti Lintas-Runtime di Sini {#what-cross-runtime-means-here}

- **Hanya ESM.** Setiap paket menyertakan `"type": "module"` dengan ekspor ESM secara eksklusif — tanpa build CommonJS.
- **Build yang netral platform.** Paket dibundel sebagai ESM modern polos tanpa shim khusus Node atau interop CJS yang tertanam; apa pun yang spesifik terhadap runtime (built-in Node, driver database) tetap berada di luar bundel.
- **Kysely adalah peer dependency dari ke-13 pustaka tersebut.** Instal bersama driver untuk database Anda. CLI mendeklarasikan Kysely dan driver yang didukungnya secara langsung.
- **Built-in Node digunakan secara hemat dan dengan prefiks `node:`**, yang semuanya dapat di-resolve oleh Node, Bun, dan Deno:
  - `node:crypto` mendukung paginasi cursor bertanda tangan di `@kysera/core/cursor-crypto` serta validasi kunci publik di CLI dan `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` di `@kysera/rls` untuk propagasi konteks. Didukung oleh ketiga runtime.
- **Deteksi runtime alih-alih asumsi runtime** di bagian yang lingkungannya benar-benar berbeda: `getEnv` (di bawah) untuk variabel lingkungan, dan helper shutdown milik `@kysera/infra`, yang memeriksa dukungan sinyal proses lalu beralih ke peringatan ditambah shutdown manual (`createShutdownController`) saat dukungan tersebut tidak ada.

Pustaka mendeklarasikan **Node.js >= 22** dan **Bun >= 1.0**. CLI dan proyek yang dihasilkannya membutuhkan **Node.js >= 22.18.0**. Deno tidak memiliki padanan `engines`; versi Deno terbaru dengan dukungan specifier `npm:` diasumsikan tersedia.

### Teruji vs. Diharapkan Berfungsi {#tested-vs-expected-to-work}

Agar tepat mengenai jaminannya:

- Rangkaian pengujian lengkap (unit + integrasi multi-database terhadap PostgreSQL, MySQL, dan SQLite) dijalankan di bawah **Node.js**; CI menggunakan Node 22.x dan 24.x.
- **Bun** dan **Deno** diverifikasi oleh smoke test yang sama (`test/runtime-compatibility.mjs`). Pengujian ini mengimpor seluruh 13 paket di setiap runtime dan menguji fitur yang sensitif terhadap runtime (penandatanganan cursor `node:crypto`, konteks RLS `node:async_hooks`):

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- **Driver** database diuji oleh rangkaian otomatis hanya di Node. Pada Bun dan Deno, driver yang tercantum di bawah ini diharapkan berfungsi sesuai dukungan runtime masing-masing, tetapi bukan merupakan bagian dari matriks otomatis repositori ini.

## Variabel Lingkungan: `getEnv` {#environment-variables-getenv}

`getEnv` dari `@kysera/core` membaca variabel lingkungan di runtime mana pun — `process.env` di Node.js dan Bun, `Deno.env.get()` di Deno — dan mengembalikan `undefined` (alih-alih melempar error) di browser atau saat Deno berjalan tanpa `--allow-env`:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Driver Adalah Bagian yang Spesifik Runtime {#drivers-are-the-runtime-specific-part}

Kysera sendiri bersifat agnostik terhadap dialek; batasan runtime berasal dari dialek Kysely beserta driver di baliknya. Kysely 0.29 menyertakan `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (handle yang kompatibel dengan `better-sqlite3`), dan `MssqlDialect` (`tedious` + `tarn`).

| Dialek / driver                   | Node.js ≥ 22         | Bun ≥ 1.0                       | Deno                                   |
| --------------------------------- | -------------------- | ------------------------------- | -------------------------------------- |
| `PostgresDialect` + `pg`          | Teruji di repo ini   | Diharapkan berfungsi            | Diharapkan berfungsi via `npm:pg`      |
| `SqliteDialect` + `better-sqlite3`| Teruji di repo ini   | Diharapkan berfungsi (Node-API) | Tidak direkomendasikan (addon native)  |
| `MysqlDialect` + `mysql2`         | Teruji di repo ini   | Diharapkan berfungsi            | Tidak dibahas di sini                  |
| `MssqlDialect` + `tedious`        | Didukung             | Tidak dibahas di sini           | Tidak dibahas di sini                  |

:::tip

Di Bun, utamakan `better-sqlite3` untuk SQLite — itulah driver yang digunakan oleh rangkaian pengujian repositori ini sendiri, dan Bun memuatnya sebagai modul Node-API biasa. `bun:sqlite` bawaan Bun memerlukan dialek Kysely pihak ketiga yang tidak digunakan maupun diuji oleh proyek ini; jika Anda menggunakannya, validasikan sendiri terhadap beban kerja Anda.

:::

Di Deno, hindari addon native: pilih database jaringan (PostgreSQL melalui `npm:pg` adalah jalur yang paling langsung) alih-alih SQLite.

## Bootstrap Per-Runtime {#per-runtime-bootstrap}

Kode Kysera yang sama berjalan di mana saja; hanya impor driver dan pengaturan koneksinya yang berbeda.

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (SQLite melalui better-sqlite3) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Jalankan dengan `bun run app.ts` — tidak perlu langkah build; Bun mengeksekusi TypeScript secara langsung.

### Deno (PostgreSQL melalui specifier npm:) {#deno-postgresql-via-npm-specifiers}

Arahkan `.npmrc` proyek Anda ke [registri Omnitron](/id/docs/getting-started#prerequisites) sebelum me-resolve impor `npm:`. Commit lockfile Deno yang dihasilkan.

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Untuk proyek yang lebih besar, pindahkan specifier `npm:` ke peta `imports` pada `deno.json` agar file sumber menggunakan impor telanjang `kysely` / `@kysera/*` dan tetap portabel di berbagai runtime.

Dua catatan Deno:

- `getEnv` membutuhkan `--allow-env`; tanpanya, fungsi ini mengembalikan `undefined` alih-alih melempar error.
- Deno mewajibkan prefiks `node:` pada impor built-in. Build Kysera yang dipublikasikan sudah menjamin hal ini — langkah pasca-build memulihkan prefiks yang dihapus oleh bundler — sehingga `@kysera/core/cursor-crypto` dan `@kysera/rls` dimuat dengan bersih di bawah Deno.

## Terkait {#related}

- [Memulai](/id/docs/getting-started)
- [Konfigurasi Multi-Database](/id/docs/guides/multi-database) — pengaturan koneksi per dialek secara mendalam
- [Operasi Produksi](/id/docs/guides/production) — pemeriksaan kesehatan, ketahanan, shutdown
- [Pemecahan Masalah](/id/docs/guides/troubleshooting)
