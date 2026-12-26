---
title: "@kysera/testing"
description: "Referensi API utilitas pengujian"
slug: "/id/docs/api/testing"
locale: "id"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Utilitas pengujian untuk Kysera - isolasi transaksi, factory, seeding, dan helper pengujian.

## Instalasi {#installation}

Pasang sebagai dependensi pengembangan:

```bash
npm install --save-dev @kysera/testing
```

## Ringkasan {#overview}

**Dependensi:** @kysera/core
**Peer Dependencies:** kysely >=0.29.0; opsional: @kysera/executor, better-sqlite3

:::info{title="Jenis Paket"}
Ini adalah **paket utilitas** untuk pengujian. Paket ini bukan bagian dari pola Repository/DAL - paket ini menyediakan helper pengujian yang bekerja langsung dengan instance Kysely.
:::

## Fitur Utama {#key-features}

- **Pengujian Rollback Transaksi** - Rollback otomatis untuk pengujian yang terisolasi dan cepat
- **Strategi Pembersihan Basis Data** - Berbagai strategi untuk membersihkan basis data pengujian
- **Factory Data Pengujian** - Hasilkan data pengujian dengan nilai bawaan yang masuk akal
- **Seeding Basis Data** - Seeder yang dapat dikomposisikan untuk data pengujian yang konsisten
- **Helper Pengujian** - Utilitas untuk asersi, menunggu kondisi, dan snapshot

## Mulai Cepat {#quick-start}

```typescript
import { testInTransaction, createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

it('creates user', async () => {
  await testInTransaction(db, async trx => {
    const userData = createUser({ name: 'Alice' })
    const user = await trx.insertInto('users').values(userData).returningAll().executeTakeFirst()
    expect(user?.name).toBe('Alice')
  })
  // Database automatically rolled back - no cleanup needed!
})
```

## Pengujian Transaksi {#transaction-testing}

### testInTransaction() {#testintransaction}

Uji di dalam transaksi yang otomatis melakukan rollback. **Pendekatan pengujian tercepat.**

```typescript
import { testInTransaction } from '@kysera/testing'

it('creates and queries user', async () => {
  await testInTransaction(db, async trx => {
    await trx.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()
    const user = await trx
      .selectFrom('users')
      .where('email', '=', 'test@example.com')
      .selectAll()
      .executeTakeFirst()
    expect(user?.name).toBe('Test')
  })
  // Automatically rolled back
})
```

### testWithSavepoints() {#testwithsavepoints}

Uji dengan savepoint untuk pengujian transaksi bersarang.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

Argumen ketiga opsional `logger` (bawaannya `silentLogger`) menerima
peringatan ketika terjadi kesalahan tak terduga saat melakukan rollback ke
savepoint.

### testWithIsolation() {#testwithisolation}

Uji dengan tingkat isolasi transaksi tertentu.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**Tingkat Isolasi:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

Menggunakan `setIsolationLevel()` milik kysely yang sadar dialek di balik
layar — pernyataan yang tepat dihasilkan per basis data (MySQL menetapkan
tingkat *sebelum* memulai transaksi; `SET TRANSACTION` mentah di dalam
transaksi MySQL yang aktif akan gagal). Driver SQLite mengabaikan
pengaturan isolasi (single-writer).

## Pembersihan Basis Data {#database-cleanup}

### cleanDatabase() {#cleandatabase}

Bersihkan basis data menggunakan strategi yang ditentukan.

```typescript
import { cleanDatabase } from '@kysera/testing'

// Truncate - fast bulk cleanup
afterEach(async () => {
  await cleanDatabase(db, 'truncate', ['users', 'orders', 'order_items'])
})

// Delete - requires FK-safe order (children first)
afterEach(async () => {
  await cleanDatabase(db, 'delete', ['order_items', 'orders', 'users'])
})

// Options form - pass the dialect explicitly (recommended)
afterEach(async () => {
  await cleanDatabase(db, 'truncate', {
    dialect: 'postgres',
    tables: ['users', 'orders', 'order_items']
  })
})
```

Argumen ketiga berupa daftar tabel atau objek `CleanupOptions`
(`{ tables, dialect?, logger? }`). Ketika `dialect` dihilangkan,
`cleanDatabase` mencoba mendeteksinya dari instance Kysely; meneruskannya
secara eksplisit sangat disarankan. Daftar `tables` wajib diisi untuk
strategi `'delete'` dan `'truncate'`.

**Strategi:**

- `'transaction'` - Tanpa pembersihan (gunakan dengan `testInTransaction`)
- `'delete'` - DELETE FROM setiap tabel (kecepatan sedang, memerlukan urutan yang aman terhadap FK)
- `'truncate'` - TRUNCATE TABLE (pembersihan massal tercepat, menangani FK secara otomatis)

**Fitur Keamanan:**
- **Pencegahan injeksi SQL** - Nama tabel divalidasi dengan regex pengidentifikasi yang ketat (harus dimulai dengan huruf atau garis bawah; hanya huruf, angka, dan garis bawah) sebelum diinterpolasi ke pernyataan `TRUNCATE` mentah
- **Pengutipan pengidentifikasi (identifier quoting)** - Jalur truncate MySQL dan MSSQL selain itu mengutip nama yang telah divalidasi (backtick / tanda kurung siku); jalur PostgreSQL menginterpolasinya tanpa tanda kutip, sehingga keamanannya bergantung pada validasi regex alih-alih escaping

## Factory Data Pengujian {#test-data-factories}

### createFactory() {#createfactory}

Buat factory data pengujian generik.

```typescript standalone
import { createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

const user1 = createUser() // Use defaults
const admin = createUser({ role: 'admin' }) // Override
```

### createMany() {#createmany}

Buat beberapa instance.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

Factory dengan penghitung sekuens bawaan.

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

const createUser = createSequenceFactory(seq => ({
  id: seq,
  email: `user-${seq}@example.com`,
  name: `User ${seq}`
}))

const user1 = createUser() // { id: 1, email: 'user-1@...' }
const user2 = createUser() // { id: 2, email: 'user-2@...' }
```

## Seeding Basis Data {#database-seeding}

### seedDatabase() {#seeddatabase}

Isi basis data dengan data pengujian.

```typescript
import { seedDatabase } from '@kysera/testing'

beforeAll(async () => {
  await seedDatabase(db, async trx => {
    await trx
      .insertInto('users')
      .values([
        { email: 'alice@example.com', name: 'Alice' },
        { email: 'bob@example.com', name: 'Bob' }
      ])
      .execute()
  })
})
```

### composeSeeders() {#composeseeders}

Gabungkan beberapa fungsi seeder.

```typescript standalone
import type { Kysely } from 'kysely'
import { composeSeeders, seedDatabase, type SeedFunction } from '@kysera/testing'

interface Database {
  users: { id: number; name: string }
  posts: { id: number; user_id: number; title: string }
}

const seedUsers: SeedFunction<Database> = async trx => {
  await trx.insertInto('users').values({ id: 1, name: 'Alice' }).execute()
}
const seedPosts: SeedFunction<Database> = async trx => {
  await trx.insertInto('posts').values({ id: 2, user_id: 1, title: 'Welcome' }).execute()
}

// Call from beforeAll with an empty test database.
function seed(db: Kysely<Database>) {
  return seedDatabase(db, composeSeeders([seedUsers, seedPosts]))
}
```

## Helper Pengujian {#test-helpers}

### waitFor() {#waitfor}

Tunggu hingga suatu kondisi terpenuhi.

```typescript
import { waitFor } from '@kysera/testing'

await waitFor(async () => {
  const user = await db
    .selectFrom('users')
    .where('email', '=', 'test@example.com')
    .executeTakeFirst()
  return user !== undefined
})

// With options
await waitFor(async () => (await getProcessedCount()) >= 10, {
  timeout: 10000,
  interval: 200,
  timeoutMessage: 'Jobs did not complete'
})
```

### snapshotTable() {#snapshottable}

Ambil snapshot status tabel untuk perbandingan.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

Hitung jumlah baris dalam suatu tabel.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

Pastikan bahwa suatu baris ada.

```typescript standalone
import { assertRowExists } from '@kysera/testing'
import { z } from 'zod'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

async function checkUser(db: Kysely<Database>) {
  const row = await assertRowExists(db, 'users', { email: 'test@example.com' })
  // assertRowExists verifies presence, then validate the returned unknown row.
  return z.object({ name: z.literal('Test User') }).parse(row)
}
```

### assertRowNotExists() {#assertrownotexists}

Pastikan bahwa tidak ada baris yang cocok.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## Tipe TypeScript {#typescript-types}

```typescript
type IsolationLevel = 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
type CleanupStrategy = 'truncate' | 'transaction' | 'delete'
type FactoryFunction<T> = (overrides?: Partial<T>) => T
type SeedFunction<DB> = (trx: Transaction<DB>) => Promise<void>

// Per-field defaults for createFactory: plain values or zero-arg functions
type FactoryDefaults<T extends Record<string, unknown>> = {
  [K in keyof T]: T[K] | (() => T[K])
}

// Re-exported from @kysera/core for convenience
type Dialect = 'postgres' | 'mysql' | 'sqlite' | 'mssql'

interface WaitForOptions {
  timeout?: number // Default: 5000
  interval?: number // Default: 100
  timeoutMessage?: string
}
```

## Praktik Terbaik {#best-practices}

### 1. Gunakan Rollback Transaksi untuk Kecepatan {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. Definisikan Factory Sekali Saja {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. Komposisikan Seeder {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. Pilih Strategi Pembersihan yang Tepat {#4-choose-right-cleanup-strategy}

- **Transaction**: Tercepat (gunakan dengan `testInTransaction`)
- **Truncate**: Pembersihan massal yang cepat, menangani FK secara otomatis
- **Delete**: Kecepatan sedang, memerlukan urutan yang aman terhadap FK

## Pengujian Plugin {#plugin-testing}

Utilitas untuk menguji plugin Kysera dalam skenario isolasi maupun integrasi.

### createMockPlugin() {#createmockplugin}

Membuat plugin tiruan (mock plugin) untuk menguji interaksi plugin dan urutan eksekusi.

```typescript
import { createMockPlugin } from '@kysera/testing'

const mockPlugin = createMockPlugin('test-plugin', {
  onIntercept: (qb, ctx) => {
    console.log(`Intercepted ${ctx.operation} on ${ctx.table}`)
    return qb // Return unmodified
  },
  priority: 100
})

const executor = await createExecutor(db, [mockPlugin, softDeletePlugin()])

// Run some queries
await executor.selectFrom('users').selectAll().execute()

// Check recorded operations
expect(mockPlugin.operations).toHaveLength(1)
expect(mockPlugin.operations[0].operation).toBe('select')
expect(mockPlugin.operations[0].table).toBe('users')

// Reset tracking
mockPlugin.reset()
```

**Nilai Kembali:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named MockPlugin interface to import
Plugin & {
  operations: RecordedOperation[]
  reset: () => void
}

interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}
```

### spyOnPlugin() {#spyonplugin}

Membungkus plugin yang sudah ada untuk mencatat semua operasi sambil mempertahankan perilaku aslinya.

```typescript
import { spyOnPlugin } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const spiedPlugin = spyOnPlugin(softDeletePlugin())

const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

// Verify the plugin was called
expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')

// Reset call tracking
spiedPlugin.reset()
```

**Nilai Kembali:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

Memastikan bahwa plugin berperilaku sesuai harapan untuk operasi tertentu.

```typescript
import { assertPluginBehavior } from '@kysera/testing'
import type { QueryBuilderContext } from '@kysera/executor'

const plugin = softDeletePlugin({ deletedAtColumn: 'deleted_at' })

const result = assertPluginBehavior(
  plugin,
  { where: () => mockQb }, // Mock query builder
  { operation: 'select', table: 'users', metadata: {} } as QueryBuilderContext,
  { shouldModifyQuery: true }
)

expect(result.intercepted).toBe(true)
expect(result.modified).toBe(true)
expect(result.error).toBeUndefined()
```

**Nilai Kembali:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

Membuat basis data SQLite dalam memori untuk pengujian plugin yang cepat dan terisolasi.

```typescript
import { createInMemoryDatabase } from '@kysera/testing'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT,
    deleted_at TEXT
  );
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    user_id INTEGER
  )
`)

const executor = await createExecutor(db, [softDeletePlugin()])

// Run tests against in-memory database
await executor.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()

// Clean up
await db.destroy()
```

:::note{title="Dependensi"}
Memerlukan `better-sqlite3` sebagai dependensi pengembangan:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

Membuat test harness terstruktur untuk pengujian integrasi plugin dengan fase setup, execute, verify, dan teardown.

```typescript standalone
import { createPluginTestHarness } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated } from 'kysely'
import assert from 'node:assert/strict'

interface Database {
  posts: {
    id: Generated<number>
    title: string
    deleted_at: string | null
    created_at: string | null
    updated_at: string | null
  }
}

const harness = createPluginTestHarness<Database>({
  plugins: [softDeletePlugin(), timestampsPlugin({ setUpdatedAtOnInsert: true })],
  schema: `CREATE TABLE posts (
    id INTEGER PRIMARY KEY, title TEXT, deleted_at TEXT, created_at TEXT, updated_at TEXT
  )`,
  seedData: async executor => {
    await executor.insertInto('posts').values({ title: 'Seed Post' }).execute()
  }
})

try {
  await harness.setup()
  const post = await harness.execute(async executor => {
    // Timestamps are added by repository extensions, not by raw insertInto().
    const orm = await createORM<Database>(executor, [])
    const posts = orm.createRepository(db => createSimpleRepository(db, 'posts', row => row))
    return posts.create({ title: 'Test Post' })
  })
  harness.verify(post, row => {
    assert.equal(row.title, 'Test Post')
    assert.ok(row.created_at)
    assert.ok(row.updated_at)
  })
} finally {
  await harness.teardown()
}
```

**Metode Harness:**

| Metode | Deskripsi |
|--------|-------------|
| `setup()` | Membuat basis data, menerapkan skema, menjalankan seedData |
| `execute(fn)` | Menjalankan fungsi pengujian dengan executor |
| `verify(result, assertions)` | Menjalankan asersi pada hasil |
| `getDb()` | Mengembalikan instance Kysely mentah |
| `teardown()` | Menghancurkan basis data, membersihkan sumber daya |

### createTestExecutor() {#createtestexecutor}

Alternatif sekali pakai untuk harness: membungkus basis data pengujian yang sudah ada (misalnya dari `createInMemoryDatabase`) dalam executor yang sadar plugin. Dengan `debug: true`, plugin perekam berprioritas rendah ditambahkan untuk menangkap setiap operasi yang dicegat pada array `operations` yang dikembalikan.

```typescript
import { createInMemoryDatabase, createTestExecutor } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, deleted_at TEXT)
`)

const { executor, operations, cleanup } = await createTestExecutor({
  db,
  plugins: [softDeletePlugin()],
  debug: true
})

// Queries through `executor` are intercepted by the plugins;
// queries through `db` bypass them
const users = await executor.selectFrom('users').selectAll().execute()
expect(operations[0]?.operation).toBe('select')

await cleanup() // destroys the underlying database
```

<!-- doc-snippet: skip -->
```typescript
function createTestExecutor<DB>(
  options: CreateTestExecutorOptions<DB>
): Promise<TestExecutorResult<DB>>
```

Memerlukan peer opsional `@kysera/executor` (executor dibuat melalui `createExecutor` di balik layar).

### Tipe Pengujian Plugin {#plugin-testing-types}

```typescript
interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}

interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}

interface PluginAssertionOptions {
  expectedOperation?: QueryBuilderContext['operation']
  expectedTable?: string
  shouldModifyQuery?: boolean
}

// Mock executor context for unit-testing plugin hooks without a database
interface MockOperationContext {
  operation: QueryBuilderContext['operation']
  table: string
  executor: Kysely<unknown> | Transaction<unknown>
}

// Options for createTestExecutor()
interface CreateTestExecutorOptions<DB> {
  db: Kysely<DB> // database to wrap (e.g. from createInMemoryDatabase)
  plugins: Plugin[] // plugins to apply to the executor
  debug?: boolean // record intercepted operations on the result's `operations`
}

// Result of createTestExecutor()
interface TestExecutorResult<DB> {
  executor: KyseraExecutor<DB> // plugin-aware executor
  db: Kysely<DB> // the underlying database (bypasses plugins)
  operations: RecordedOperation[] // empty unless debug: true
  cleanup: () => Promise<void> // destroys the underlying database
}
```
