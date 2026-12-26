---
title: "Konfigurasi"
description: "Referensi konfigurasi CLI"
slug: "/id/docs/cli/configuration"
locale: "id"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Konfigurasi {#configuration}

Referensi berkas konfigurasi Kysera CLI.

## Urutan Prioritas {#precedence}

Pengaturan diselesaikan dalam urutan berikut — sumber yang lebih awal menang:

1. **Flag baris perintah** (`--config`, `-s/--schema`, ...)
2. **Variabel lingkungan** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **Berkas `.env`** di direktori kerja — dimuat otomatis ke lingkungan, tetapi **tidak pernah menimpa** variabel yang sudah disetel
4. **Berkas konfigurasi** (`kysera.config.ts` dan sejenisnya)
5. **Default bawaan**

Dua variabel lingkungan mendapat perlakuan khusus:

- **`DATABASE_URL`** menimpa koneksi dari berkas konfigurasi. Dialek diambil dari `database.dialect` bila dikonfigurasi, atau dideteksi dari URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` atau akhiran `.db`/`.sqlite`); jika keduanya tidak menghasilkan dialek, perintah gagal dengan kesalahan konfigurasi.
- **`KYSERA_CONFIG`** menentukan berkas konfigurasi yang dimuat saat `--config` tidak diberikan.

## Berkas Konfigurasi {#configuration-file}

CLI mencari di direktori saat ini lalu setiap direktori induk untuk berkas pertama yang cocok:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Berikan `--config <path>` (atau setel `KYSERA_CONFIG`) untuk menggunakan berkas tertentu sebagai gantinya. Jalur relatif di dalam berkas (`migrations.directory`, `generate.*`, `testing.*`) diselesaikan secara relatif terhadap direktori berkas konfigurasi, bukan direktori kerja.

Buat `kysera.config.ts` di root proyek. Ekspor default biasa sudah berfungsi. Untuk pemeriksaan tipe saat mengedit, gunakan helper `defineConfig` dari paket.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` mengembalikan objek yang diberikan tanpa perubahan. CLI memvalidasi berkas dan menerapkan nilai default saat memuatnya. `KyseraConfigInput` mendeskripsikan input, dan `KyseraConfig` mendeskripsikan hasil yang telah diurai. Paket yang sama mengekspor [`SeedContext`](/id/docs/cli/db#seed-file-structure) untuk fungsi seed. Mengimpor helper ini tidak menjalankan parser perintah.

## Konfigurasi Lengkap {#full-configuration}

```typescript example
export default {
  // Database connection
  database: {
    dialect: 'postgres', // postgres | mysql | sqlite

    // Primary form: connection string or object.
    // ${VAR} and $VAR are interpolated from the environment.
    connection: '${DATABASE_URL}',

    schema: 'public', // PostgreSQL schema (default: 'public')
    pool: {
      min: 2,
      max: 10
    },
    debug: false
  },

  // Migrations
  migrations: {
    directory: './migrations',
    pattern: '{timestamp}_{name}.ts',
    tableName: 'migrations', // default: 'migrations' (same as the library runner)
    lockTable: true,
    lockTimeout: 10000
  },

  // Code generation
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas',
    migrations: './migrations',
    style: {
      quotes: 'single', // single | double
      semi: false,
      indent: 2,
      trailingComma: 'es5' // none | es5 | all
    }
  },

  // Testing
  testing: {
    seeds: './tests/seeds',
    fixtures: './tests/fixtures',
    isolation: {
      useTransactions: true,
      resetSequences: true
    }
  },

  // Plugins
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at'
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: false
    },
    rls: {
      enabled: false
    }
  },

  // Logging
  logging: {
    level: 'info', // debug | info | warn | error
    format: 'pretty', // pretty | json
    destinations: [{ type: 'console' }]
  },

  // Health checks
  health: {
    enabled: true,
    interval: 60000,
    slowQueryThreshold: 100
  }
}
```

## Konfigurasi Basis Data {#database-configuration}

`connection` menerima URL atau objek. Jika tidak ada, PostgreSQL dan MySQL membaca `host`, `port`, `database`, `user`, `password`, dan `ssl` langsung dari `database`. Koneksi yang diberikan diprioritaskan untuk endpoint dan kredensial. MySQL mempertahankan pengaturan kepercayaan yang dikonfigurasi saat `DATABASE_URL` menggantikan endpoint.

### Autentikasi MySQL {#mysql-authentication}

Dengan mysql2 3.27, plugin SHA-2 MySQL dapat memerlukan autentikasi penuh pada koneksi pertama atau setelah server dimulai ulang. Untuk server jarak jauh, gunakan TLS. Kysera mengaktifkan verifikasi sertifikat dan hostname dengan `ssl: true` atau objek opsi TLS. Setel `ca` ke isi sertifikat CA tepercaya dalam format PEM untuk otoritas sertifikat privat.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Jika URL MySQL yang dikonfigurasi menyertakan `?ssl=true`, mengganti endpoint dengan `DATABASE_URL` tetap mempertahankan verifikasi sertifikat dan hostname.

Sebagai contoh, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` menggunakan kata sandi `p@ss#word`. Lakukan percent-encode untuk nama pengguna, kata sandi, dan nama basis data secara terpisah. Kysera mendekode masing-masing satu kali. Simpan kunci dan data CA di luar URL. Parameter TLS yang tidak didukung, pemeriksaan sertifikat yang dinonaktifkan, dan pengambilan kunci publik otomatis akan menghasilkan kesalahan konfigurasi.

Untuk server terisolasi tanpa TLS, dapatkan kunci publik RSA-nya dari administrator atau sistem deployment tepercaya. Berikan teks PEM sebagai `database.serverPublicKey` atau `database.connection.serverPublicKey` dalam sebuah objek. Pinning hanya melindungi pertukaran kata sandi. Pernyataan SQL dan hasilnya tetap tidak terenkripsi.

Proyek MySQL baru yang dibuat oleh `kysera init` menggunakan TLS terverifikasi secara default. Konfigurasi CLI dan pool aplikasi yang dihasilkan membaca `MYSQL_SSL_CA` dan `MYSQL_SERVER_PUBLIC_KEY` sebagai konten PEM. Untuk menggunakan autentikasi pinned tanpa TLS, setel `MYSQL_TRANSPORT=pinned`, berikan `MYSQL_SERVER_PUBLIC_KEY`, dan biarkan `MYSQL_SSL_CA` tidak disetel. Memberikan kunci saja tetap menjaga TLS aktif. Proyek yang sudah ada harus mereferensikan variabel lingkungan ini secara eksplisit dalam konfigurasinya sendiri.

### String Koneksi {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Variabel lingkungan diinterpolasi dengan sintaks `${VAR}` atau `$VAR`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Objek Koneksi {#connection-object}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: {
      host: 'localhost',
      port: 5432,
      database: 'myapp',
      user: 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      ssl: true
    }
  }
}
```

### Field Terstruktur (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: 'localhost',
    port: 5432,
    database: 'myapp',
    user: 'postgres',
    password: process.env.DB_PASSWORD,
    ssl: true,
    schema: 'public', // Default schema for operations
    pool: { min: 2, max: 10 }
  }
}
```

### PostgreSQL dengan Skema (Multi-Tenant) {#postgresql-with-schema-multi-tenant}

Untuk aplikasi multi-tenant yang menggunakan pola schema-per-tenant:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Penimpaan Skema"}
Opsi CLI `--schema` selalu diprioritaskan di atas pengaturan berkas konfigurasi. Ini memungkinkan Anda menjalankan operasi pada skema yang berbeda tanpa mengubah konfigurasi:

```bash
# Run migrations on tenant schema
kysera migrate up --schema tenant_acme

# List tables in specific schema
kysera db tables --schema auth
```
:::

### MySQL {#mysql}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'mysql',
  host: 'localhost',
  port: 3306,
  database: 'myapp',
  user: 'root',
  password: 'secret'
}
```

### SQLite {#sqlite}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'sqlite',
  database: './data/app.db'
}
```

## Konfigurasi Migrasi {#migrations-configuration}

<!-- doc-snippet: skip -->
```typescript
migrations: {
  directory: './migrations',        // Migration file location
  pattern: '{timestamp}_{name}.ts', // Filename pattern
  tableName: 'migrations',          // Tracking table (default: 'migrations')
  schema: 'public',                 // PostgreSQL schema for the tracking table
  lockTable: true,                  // Serialize concurrent runs via a database
                                    // advisory lock (postgres/mysql; sqlite is
                                    // single-writer anyway). false = unsafe
  lockTimeout: 10000,               // Max wait for the advisory lock, in ms
  templates: {
    create: './templates/migration.ts', // Optional custom templates
    table: './templates/table.ts'
  }
}
```

:::note
`kysera migrate create` menulis ke `./migrations` secara default. Setel `--dir` atau aliasnya `--directory` untuk memilih lokasi lain. `--dir` eksplisit diprioritaskan dan perintah ini mengabaikan `migrations.directory`. Semua perintah migrasi lainnya mengikuti konfigurasi.
:::

## Pembuatan Kode {#code-generation}

<!-- doc-snippet: skip -->
```typescript
generate: {
  repositories: './src/repositories', // Repository output directory
  models: './src/models',             // Model output directory
  schemas: './src/schemas',           // Zod schema output directory
  migrations: './migrations',         // Generated migration directory
  style: {
    quotes: 'single',
    semi: false,
    indent: 2,
    trailingComma: 'es5'
  },
  templates: {
    repository: './templates/repository.ts', // Optional custom templates
    model: './templates/model.ts',
    schema: './templates/schema.ts'
  }
}
```

## Konfigurasi Pengujian {#testing-configuration}

<!-- doc-snippet: skip -->
```typescript
testing: {
  database: '${TEST_DATABASE_URL}', // Optional dedicated test database
  seeds: './tests/seeds',
  fixtures: './tests/fixtures',
  isolation: {
    useTransactions: true,            // Wrap tests in rolled-back transactions
    truncateTables: ['users', 'posts'], // Tables to truncate between tests
    resetSequences: true              // Reset auto-increment sequences
  }
}
```

## Konfigurasi Plugin {#plugin-configuration}

Kunci plugin adalah `softDelete`, `timestamps`, `audit`, dan `rls`.

### Soft Delete {#soft-delete}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  softDelete: {
    enabled: true,
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']      // Only these tables
  }
}
```

### Timestamp {#timestamps}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  timestamps: {
    enabled: true,
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at',
    dateFormat: 'iso'               // iso | unix | date
  }
}
```

### Audit {#audit}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  audit: {
    enabled: true,
    auditTable: 'audit_logs',
    excludeTables: ['audit_logs', 'sessions']
  }
}
```

### Row-Level Security {#row-level-security}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  rls: {
    enabled: true,
    bypassRoles: ['admin'],
    requireContext: true,
    defaultDeny: true
  }
}
```

## Konfigurasi Logging {#logging-configuration}

<!-- doc-snippet: skip -->
```typescript
logging: {
  level: 'info',    // debug | info | warn | error
  format: 'pretty', // pretty | json
  destinations: [
    { type: 'console' },
    { type: 'file', path: './logs/kysera.log' }
  ],
  queries: {
    enabled: false,
    slowQueryThreshold: 100, // ms
    includeParams: false
  }
}
```

## Konfigurasi Health {#health-configuration}

<!-- doc-snippet: skip -->
```typescript
health: {
  enabled: true,
  interval: 60000,          // Check interval in ms
  slowQueryThreshold: 100,  // ms
  collectMetrics: true,
  metricsRetention: 3600000 // ms
}
```

## Variabel Lingkungan {#environment-variables}

Gunakan variabel lingkungan untuk data sensitif — baik melalui `process.env` di konfigurasi TypeScript maupun interpolasi `${VAR}` di string koneksi:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env dimuat secara otomatis"}
Saat dimulai, CLI memuat berkas `.env` dari direktori kerja saat ini (jika ada), sehingga interpolasi `${VAR}` dan `process.env` dalam konfigurasi TypeScript keduanya melihat nilainya. Variabel yang sudah disetel di lingkungan sebenarnya **tidak pernah ditimpa** oleh `.env` — nilai yang diberikan CI selalu menang.
:::

Pengaturan tanpa konfigurasi tercepat sering kali adalah tidak menyertakan `connection` sama sekali di dalam berkas:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` menimpa koneksi apa pun yang ditentukan berkas konfigurasi (lihat [Urutan Prioritas](#precedence)).

## Banyak Lingkungan {#multiple-environments}

Pertahankan nama basis data lokal tetap eksplisit. Tolak `NODE_ENV` yang tidak dikenal sebelum mengindeks konfigurasi, dan wajibkan host serta nama basis data produksi hanya di lingkungan produksi.

```typescript example standalone
import { defineConfig } from '@kysera/cli'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error('Missing ' + name)
  return value
}

const env = process.env['NODE_ENV'] ?? 'development'
if (env !== 'development' && env !== 'test' && env !== 'production') {
  throw new Error('Unsupported NODE_ENV: ' + env)
}

const local = {
  development: { host: 'localhost', database: 'myapp_dev' },
  test: { host: 'localhost', database: 'myapp_test' }
}

export default defineConfig({
  database: {
    dialect: 'postgres',
    ...(env === 'production'
      ? { host: required('DB_HOST'), database: required('DB_NAME') }
      : local[env]),
    user: required('DB_USER'),
    password: required('DB_PASSWORD')
  }
})
```

## Konfigurasi TypeScript {#typescript-configuration}

Berkas konfigurasi menggunakan TypeScript. Pastikan `tsconfig.json` Anda mendukungnya:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## Override CLI {#cli-overrides}

Opsi baris perintah menimpa berkas konfigurasi:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
