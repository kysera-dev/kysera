---
title: "Konfigurasi Multi-Database"
description: "Konfigurasi dan operasikan Kysera di berbagai dialek PostgreSQL, MySQL, SQLite, dan SQL Server."
slug: "/id/docs/guides/multi-database"
locale: "id"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Konfigurasi Multi-Database {#multi-database-configuration}

Kysera mendukung berbagai sistem database melalui sistem dialek Kysely. Panduan ini membahas cara mengonfigurasi dan bekerja dengan PostgreSQL, MySQL, SQLite, dan MSSQL.

## Ringkasan {#overview}

Pilih dialek, driver, dan tipe tabel secara bersamaan. Query builder berbagi API yang sama di seluruh dialek. Setiap database tetap menentukan klausa SQL apa yang diterimanya dan bagaimana drivernya merepresentasikan nilai.

- **PostgreSQL** mendukung `RETURNING`, kolom identitas, dan `ON CONFLICT` yang ditargetkan.
- Penulisan repository **MySQL** dapat mengambil ulang catatan berdasarkan primary key. [Helper upsert](/id/docs/api/repository#upsert-helpers) memerlukan target konflik yang tidak dapat diekspresikan oleh MySQL.
- **SQLite** umumnya menyimpan flag sebagai integer dan timestamp sebagai teks. Periksa versi SQLite Anda untuk dukungan `RETURNING`.
- **SQL Server** mendukung `OUTPUT` dan memerlukan pengurutan untuk `OFFSET/FETCH`. Gunakan query builder Kysely untuk operasi tulis yang memerlukan `OUTPUT`. Repository tidak menghasilkan klausa ini.

## Pengaturan Koneksi Database {#database-connection-setup}

### PostgreSQL {#postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

interface Database {
  users: {
    id: number
    name: string
    email: string
    is_active: boolean
    created_at: Date
  }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10
    })
  })
})
```

**Instalasi:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Opsi koneksi:**

```typescript
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'mydb',
  user: 'postgres',
  password: process.env.DB_PASSWORD,
  max: 10, // Connection pool size
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})
```

### MySQL {#mysql}

```typescript
import { Kysely, MysqlDialect } from 'kysely'
import { createPool } from 'mysql2'

const db = new Kysely<Database>({
  dialect: new MysqlDialect({
    pool: createPool({
      uri: process.env.DATABASE_URL,
      connectionLimit: 10
    })
  })
})
```

**Instalasi:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Opsi koneksi:**

```typescript
const pool = createPool({
  host: 'localhost',
  port: 3306,
  database: 'mydb',
  user: 'root',
  password: process.env.DB_PASSWORD,
  connectionLimit: 10,
  waitForConnections: true,
  queueLimit: 0
})
```

### SQLite {#sqlite}

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite('mydb.sqlite')
  })
})
```

**Instalasi:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**Database dalam memori:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Opsi koneksi:**

```typescript standalone
import SQLite from 'better-sqlite3'

const database = new SQLite('mydb.sqlite', {
  readonly: false,
  fileMustExist: false,
  timeout: 5000,
  verbose: console.log // Enable query logging
})
```

### MSSQL {#mssql}

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10
      }
    },
    tedious: {
      ...Tedious,
      connectionFactory: () =>
        new Tedious.Connection({
          server: 'localhost',
          authentication: {
            type: 'default',
            options: {
              userName: process.env.DB_USER,
              password: process.env.DB_PASSWORD
            }
          },
          options: {
            database: 'mydb',
            port: 1433
          }
        })
    }
  })
})
```

**Instalasi:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Pertimbangan Khusus Dialek {#dialect-specific-considerations}

### Penanganan Boolean {#boolean-handling}

Definisi tabel Kysely menjelaskan apa yang dikembalikan oleh driver. Anotasi TypeScript saja tidak dapat mengonversi integer menjadi boolean. Misalnya, PostgreSQL umumnya mengembalikan boolean, sedangkan kolom `TINYINT(1)` pada SQLite dan MySQL umumnya mengembalikan angka. Tolak nilai yang tidak diharapkan pada batas pemetaan.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Kolom Auto-Increment {#auto-increment-columns}

Setiap database memiliki sintaks yang berbeda untuk primary key auto-increment:

**PostgreSQL:**

```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL
);

-- Or with BIGSERIAL for larger IDs
CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL
);
```

**MySQL:**

```sql
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL
);
```

**SQLite:**

```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
);
```

**MSSQL:**

```sql
CREATE TABLE users (
  id INT IDENTITY(1,1) PRIMARY KEY,
  name NVARCHAR(255) NOT NULL
);
```

### Paginasi {#pagination}

MSSQL memerlukan `ORDER BY` untuk paginasi `OFFSET`/`FETCH`:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

Dengan dialek SQL Server, gunakan `offset()` dan `fetch()` secara langsung jika Anda tidak memerlukan total. `ORDER BY` pada kunci unik menjaga halaman tetap deterministik.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Batasan Foreign Key {#foreign-key-constraints}

**Batasan MSSQL:** Tidak dapat memiliki beberapa jalur cascade ke tabel yang sama.

```sql
-- ❌ ERROR on MSSQL: Multiple cascade paths
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

-- ✅ SOLUTION: Use NO ACTION for one of the constraints
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE NO ACTION
);
```

### Dukungan JSON {#json-support}

Pilih ekspresi untuk database Anda. Contoh-contoh ini mengasumsikan kolom `metadata` dengan objek JSON. Di expression builder Kysely, teruskan path JSON sebagai nilai, karena string biasa dalam daftar argumen fungsi merujuk pada referensi kolom.

```sql
-- PostgreSQL
SELECT metadata ->> 'age' AS age FROM users;

-- MySQL
SELECT JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.age')) AS age FROM users;

-- SQLite with JSON support
SELECT json_extract(metadata, '$.age') AS age FROM users;

-- SQL Server
SELECT JSON_VALUE(metadata, '$.age') AS age FROM users;
```

### Penanganan Tanggal/Waktu {#datetime-handling}

Pilih representasi yang sesuai dengan driver Anda. Misalnya, driver PostgreSQL dapat mengembalikan `Date` JavaScript, sedangkan `better-sqlite3` mengharapkan tipe binding SQLite yang didukung seperti teks atau angka. Saat menyimpan timestamp UTC sebagai teks, tulis format ISO yang konsisten dan urai secara eksplisit saat membaca. `timestamp` pada SQL Server adalah versi baris. Gunakan `datetime2` atau `datetimeoffset` untuk nilai waktu.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Utilitas Dialek (@kysera/dialects) {#dialect-utilities-kyseradialects}

Paket `@kysera/dialects` menggabungkan operasi khusus dialek di balik antarmuka adapter yang terpadu, sehingga kode multi-database tidak memerlukan percabangan per database:

```bash
pnpm add @kysera/dialects
```

### Adapter {#adapters}

`getAdapter(dialect)` mengembalikan `DialectAdapter` dengan helper introspeksi dan pemformatan yang sadar dialek:

```typescript
import { getAdapter, createDialectAdapter } from '@kysera/dialects'

const adapter = getAdapter('postgres')

const exists = await adapter.tableExists(db, 'users')
const tables = await adapter.getTables(db, { schema: 'admin' })
adapter.escapeIdentifier('user-data') // Dialect-correct quoting
adapter.isUniqueConstraintError(error) // Dialect pre-bound

// Adapter with a custom default schema
const authAdapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
```

Adapter PostgreSQL dan MSSQL juga mendukung manajemen skema:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### URL Koneksi {#connection-urls}

Urai dan bangun URL koneksi tanpa penanganan string per dialek:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Pencocok Error {#error-matchers}

Deteksi pelanggaran batasan tanpa menghafal kode error per database:

```typescript
import { isUniqueConstraintError, errorMatchers, createErrorMatcher } from '@kysera/dialects'

try {
  await db.insertInto('users').values({ email: 'taken@example.com' }).execute()
} catch (error) {
  // Standalone helpers take the dialect explicitly
  if (isUniqueConstraintError(error, 'mysql')) {
    // Handle duplicate email
  }

  // Or use the pre-built matcher table
  if (errorMatchers.postgres.uniqueConstraint(error)) {
    // Handle duplicate email
  }
}

// Custom matcher: codes for PostgreSQL/MySQL, numbers for MSSQL, message patterns everywhere
const isDeadlock = createErrorMatcher({ codes: ['40P01'], messages: ['deadlock'] })
```

`isForeignKeyError` dan `isNotNullError` mengikuti signature `(error, dialect)` yang sama.

### Helper Skema Tenant {#tenant-schema-helpers}

Untuk arsitektur skema-per-tenant (PostgreSQL/MSSQL):

```typescript
import {
  getTenantSchemaName,
  parseTenantSchemaName,
  isTenantSchema,
  filterTenantSchemas,
  extractTenantIds
} from '@kysera/dialects'

getTenantSchemaName('acme') // 'tenant_acme'
parseTenantSchemaName('tenant_acme') // 'acme'
isTenantSchema('tenant_acme') // true

const allSchemas = await pg.getSchemas(db)
const tenantSchemas = filterTenantSchemas(allSchemas) // Only tenant_* schemas
const tenantIds = extractTenantIds(allSchemas) // Tenant IDs without prefix
```

Semua helper tenant menerima `TenantSchemaConfig` opsional untuk menyesuaikan awalan `tenant_`, misalnya `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Konfigurasi Berbasis Lingkungan {#environment-based-configuration}

Buat konfigurasi database fleksibel yang beralih berdasarkan lingkungan:

```typescript example standalone
// db.ts
import { Kysely, PostgresDialect, MysqlDialect, SqliteDialect, MssqlDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createPool } from 'mysql2'
import SQLite from 'better-sqlite3'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

export interface Database {
  users: {
    id: Generated<number>
    name: string
    email: string
    is_active: Generated<boolean | 0 | 1>
    created_at: Generated<Date | string>
    deleted_at: Date | string | null
  }
}

function createDialect() {
  const dbType = process.env.DATABASE_TYPE || 'sqlite'

  switch (dbType) {
    case 'postgres':
      return new PostgresDialect({
        pool: new Pool({
          connectionString: process.env.DATABASE_URL,
          max: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mysql':
      return new MysqlDialect({
        pool: createPool({
          uri: process.env.DATABASE_URL,
          connectionLimit: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mssql':
      return new MssqlDialect({
        tarn: {
          ...Tarn,
          options: {
            min: 0,
            max: Number(process.env.DB_POOL_MAX) || 10
          }
        },
        tedious: {
          ...Tedious,
          connectionFactory: () => new Tedious.Connection({
            server: process.env.DB_HOST || 'localhost',
            authentication: {
              type: 'default',
              options: {
                userName: process.env.DB_USER || 'sa',
                password: process.env.DB_PASSWORD || ''
              }
            },
            options: {
              database: process.env.DB_NAME || 'mydb',
              port: Number(process.env.DB_PORT) || 1433
            }
          })
        }
      })

    case 'sqlite':
      return new SqliteDialect({
        database: new SQLite(process.env.DATABASE_URL || 'mydb.sqlite')
      })
    default:
      throw new Error('Unknown DATABASE_TYPE: ' + dbType)
  }
}

export const db = new Kysely<Database>({
  dialect: createDialect()
})
```

Pilih salah satu grup berikut untuk lingkungan Anda. Berikan kredensial secara lokal.

```bash
# PostgreSQL
DATABASE_TYPE=postgres
DATABASE_URL=postgresql://user:password@localhost:5432/mydb
DB_POOL_MAX=10

# MySQL
DATABASE_TYPE=mysql
DATABASE_URL=mysql://user:password@localhost:3306/mydb
DB_POOL_MAX=10

# SQLite
DATABASE_TYPE=sqlite
DATABASE_URL=mydb.sqlite

# MSSQL
DATABASE_TYPE=mssql
DB_HOST=localhost
DB_PORT=1433
DB_USER=sa
DB_PASSWORD=
DB_NAME=mydb
DB_POOL_MAX=10
```

## Contoh Repository Lintas Database {#cross-database-repository-example}

Contoh ini menggunakan tabel dari migrasi di bawah ini. Contoh ini mengandalkan nilai default database untuk penyisipan dan menormalkan flag driver saat membaca catatan. PostgreSQL menggunakan parameter boolean. MySQL dan SQLite menggunakan `1` untuk flag integer. Untuk SQL Server, gunakan query builder secara langsung saat operasi memerlukan `OUTPUT`.

```typescript
import { detectDialect } from '@kysera/core'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { z } from 'zod'
import { db } from './db'

const storedFlag = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Boolean)
const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
const userRepo = orm.createRepository(executor => {
  const factory = createRepositoryFactory(executor)
  return factory.create({
    tableName: 'users',
    mapRow: row => ({ ...row, is_active: storedFlag.parse(row.is_active) }),
    schemas: {
      create: zodAdapter(z.object({ name: z.string(), email: z.email() }))
    }
  })
})

const active = detectDialect(db) === 'postgres' ? true : 1
const users = await userRepo.find({ where: { is_active: active }, orderBy: 'id' })
```

## Pengujian Lintas Database {#testing-across-databases}

### Konfigurasi Pengujian {#test-configuration}

Gunakan database pengujian terpisah untuk setiap dialek. Terapkan migrasi sebelum membuka transaksi pengujian. Di Vitest, akses database di dalam pengujian atau setelah `beforeEach` selesai. Membaca variabel selama pendaftaran suite akan menangkap nilainya sebelum setup.

### Contoh Pengujian {#test-example}

Gunakan [`testInTransaction`](/id/docs/api/testing) untuk DML yang terisolasi. Contoh ini mengasumsikan database pengujian memiliki tabel `users` dari migrasi di bawah ini. Helper tersebut akan melakukan rollback pada transaksi pengujian.

```typescript
import { testInTransaction } from '@kysera/testing'
import { expect, test } from 'vitest'

test('inserts and reads a user', async () => {
  await testInTransaction(db, async trx => {
    const email = 'alice@example.com'
    await trx.insertInto('users').values({ email, name: 'Alice' }).execute()
    const row = await trx.selectFrom('users')
      .select(['id', 'name']).where('email', '=', email).executeTakeFirstOrThrow()
    expect(row.id).toBeGreaterThan(0)
    expect(row.name).toBe('Alice')
  })
})
```

### Pengaturan Docker {#docker-setup}

Dari checkout Kysera, instal workspace yang terkunci dan gunakan engine Docker lokal dengan plugin Compose. Pratinjau proyek tanpa menghubungi Docker, lalu jalankan suite.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec membuat proyek Compose yang unik untuk setiap eksekusi. PostgreSQL dan MySQL memuat `test/fixtures/database/postgres-init.sql` dan `test/fixtures/database/mysql-init.sql` dari `docker-compose.test.yml`. Setelah kedua layanan lulus pemeriksaan kesehatan, Xec membaca port yang ditetapkan secara dinamis di `127.0.0.1` dan menjalankan `pnpm run test:multi-db` secara serial. Ini menggunakan pengaturan pengujian alih-alih mewarisi kredensial database. Engine yang tidak tersedia atau pemeriksaan kesehatan yang gagal akan menggagalkan eksekusi.

Alias root `pnpm test:docker` menjalankan perintah Xec yang sama. Gunakan `pnpm test:docker --mssql` untuk menyertakan layanan SQL Server 2022 eksperimental. Image tersebut memerlukan dukungan `linux/amd64`. Xec mencoba menghapus proyek dan volumenya bahkan setelah terjadi kegagalan. Jika pembersihan gagal, gunakan nama proyek yang dicetak untuk memeriksa eksekusi tersebut sebelum menghapus sumber daya apa pun.

### Pengujian Matriks CI/CD {#cicd-matrix-testing}

`.github/workflows/ci.yml` milik Kysera menyediakan layanan sekali pakainya sendiri. File ini menerapkan fixture PostgreSQL dan MySQL yang sama dan menjalankan suite bersama secara serial. SQL Server memiliki langkah eksperimental terpisah.

Untuk CI aplikasi, pilih satu pemilik database pengujian. Gunakan `xec test-docker` di checkout Kysera untuk eksekusi Compose sekali pakai. Ketika runner CI sudah menyediakan layanan, konfigurasikan host dan port pengujian serta aktifkan `TEST_POSTGRES=true` atau `TEST_MYSQL=true` hanya setelah pemeriksaan kesehatan lulus. Arahkan suite secara eksklusif ke database sekali pakai. Gunakan [pengaturan registri proyek](/id/docs/getting-started#prerequisites) dan lockfile yang dibekukan. Instalasi publik tidak memerlukan token.

## Pertimbangan Migrasi {#migration-considerations}

Gunakan sistem migrasi Kysera dengan SQL khusus database bila diperlukan:

```typescript example
import { Kysely, sql } from 'kysely'
import { detectDialect } from '@kysera/core'

export async function up(db: Kysely<any>): Promise<void> {
  const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

  // Common structure
  await db.schema
    .createTable('users')
    .addColumn('id', 'integer', col => {
      // Dialect-specific auto-increment
      if (dialect === 'postgres') {
        return col.generatedAlwaysAsIdentity().primaryKey()
      } else if (dialect === 'mysql') {
        return col.autoIncrement().primaryKey()
      } else if (dialect === 'mssql') {
        return col.identity().primaryKey()
      } else {
        // SQLite
        return col.autoIncrement().primaryKey()
      }
    })
    .addColumn('name', 'varchar(255)', col => col.notNull())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('is_active', dialect === 'postgres' ? 'boolean' : 'integer', col =>
      col.notNull().defaultTo(dialect === 'postgres' ? true : 1)
    )
    .addColumn('created_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp', col =>
      col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`)
    )
    .addColumn('deleted_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Praktik Terbaik {#best-practices}

1. **Selalu gunakan ORDER BY dengan paginasi** - Diperlukan untuk MSSQL, praktik yang baik untuk semua database

2. **Uji pada database target** - Meskipun Kysera mengabstraksi perbedaan, selalu uji pada jenis database produksi Anda

3. **Periksa semantik kolom** terhadap driver dan dialek target, terutama ID yang dihasilkan dan field temporal.

4. **Petakan flag secara eksplisit** saat driver mengekspos nilai integer.

5. **Hindari fitur khusus database dalam logika inti** - Simpan kode khusus dialek di dalam migrasi

6. **Gunakan variabel lingkungan** - Buat pemilihan database dapat dikonfigurasi

7. **Connection pooling** - Konfigurasikan ukuran pool yang sesuai untuk beban kerja Anda

8. **Batasan foreign key** - Waspadai batasan cascade pada MSSQL

9. **Operasi JSON** - Abstraksikan di balik fungsi saat menggunakan fitur JSON

10. **Zona waktu tanggal/waktu** - Simpan timestamp UTC, konversi di lapisan aplikasi

## Langkah Selanjutnya {#next-steps}

- [Panduan Migrasi](/id/docs/guides/migrations) - Pembuatan versi skema database
- [Pola Repository](/id/docs/api/repository) - Repository type-safe
- [Pola DAL](/id/docs/api/dal) - Akses data fungsional
- [Plugin](/id/docs/plugins/overview) - Fitur lintas database

## Sumber Daya {#resources}

- [Dokumentasi Dialek Kysely](https://kysely.dev/docs/dialects)
- [Dialek PostgreSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [Dialek MySQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [Dialek SQLite](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [Dialek MSSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
