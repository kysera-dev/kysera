---
title: "@kysera/testing"
description: "Test yardımcıları API referansı"
slug: "/tr/docs/api/testing"
locale: "tr"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Kysera için test yardımcıları — işlem (transaction) yalıtımı, fabrikalar (factories), tohumlama (seeding) ve test araçları.

## Kurulum {#installation}

Geliştirme bağımlılığı olarak yükleyin:

```bash
npm install --save-dev @kysera/testing
```

## Genel Bakış {#overview}

**Bağımlılıklar:** @kysera/core
**Eş Bağımlılıklar (Peer Dependencies):** kysely >=0.29.0; isteğe bağlı: @kysera/executor, better-sqlite3

:::info{title="Paket Türü"}
Bu, test amaçlı bir **yardımcı pakettir (utility package)**. Repository/DAL deseninin bir parçası değildir; doğrudan Kysely örnekleriyle çalışan test yardımcıları sunar.
:::

## Temel Özellikler {#key-features}

- **İşlem Geri Alma (Transaction Rollback) Testi** - Yalıtılmış ve hızlı testler için otomatik geri alma
- **Veritabanı Temizleme Stratejileri** - Test veritabanlarını temizlemek için birden fazla strateji
- **Test Verisi Fabrikaları** - Mantıklı varsayılan değerlerle test verisi oluşturma
- **Veritabanı Tohumlama (Seeding)** - Tutarlı test verileri için birleştirilebilir tohumlayıcılar
- **Test Yardımcıları** - Doğrulamalar (assertions), bekleme ve anlık görüntüler (snapshots) için araçlar

## Hızlı Başlangıç {#quick-start}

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

## İşlem (Transaction) Testi {#transaction-testing}

### testInTransaction() {#testintransaction}

Otomatik olarak geri alınan bir işlem (transaction) içinde test edin. **En hızlı test yaklaşımıdır.**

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

İç içe işlem testleri için kayıt noktalarıyla (savepoints) test edin.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

İsteğe bağlı üçüncü bir `logger` argümanı (varsayılanı `silentLogger`),
kayıt noktasına geri dönerken beklenmeyen bir hata oluştuğunda uyarıları alır.

### testWithIsolation() {#testwithisolation}

Belirli bir işlem yalıtım (isolation) düzeyiyle test edin.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**Yalıtım Düzeyleri:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

Arka planda Kysely'nin diyalekte duyarlı `setIsolationLevel()` yöntemini kullanır —
her veritabanı için doğru ifadeler üretilir (MySQL düzeyi işlemi başlatmadan *önce* ayarlar;
etkin bir MySQL işlemi içindeki ham bir `SET TRANSACTION` ifadesi başarısız olur).
SQLite sürücüsü yalıtım ayarlarını yoksayar (tek yazıcı).

## Veritabanı Temizleme {#database-cleanup}

### cleanDatabase() {#cleandatabase}

Belirtilen stratejiyi kullanarak veritabanını temizler.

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

Üçüncü argüman, tablo listesi veya bir `CleanupOptions` nesnesidir
(`{ tables, dialect?, logger? }`). `dialect` atlandığında `cleanDatabase` bunu
Kysely örneğinden algılamaya çalışır; açıkça belirtilmesi önerilir. `'delete'`
ve `'truncate'` stratejileri için `tables` listesi zorunludur.

**Stratejiler:**

- `'transaction'` - Temizleme yok (`testInTransaction` ile kullanın)
- `'delete'` - Her tablodan `DELETE FROM` (orta hız, yabancı anahtar (FK) açısından güvenli sıra gerekir)
- `'truncate'` - `TRUNCATE TABLE` (en hızlı toplu temizleme, yabancı anahtarları otomatik yönetir)

**Güvenlik Özellikleri:**
- **SQL enjeksiyonu önleme** - Tablo adları ham `TRUNCATE` ifadelerine yerleştirilmeden önce katı bir tanımlayıcı düzenli ifadesiyle (bir harf veya alt çizgi ile başlamalı; yalnızca harf, rakam ve alt çizgi içermeli) doğrulanır
- **Tanımlayıcı tırnaklama (quoting)** - MySQL ve MSSQL truncate yolları ayrıca doğrulanan adı tırnak içine alır (ters tırnak / köşeli parantez); PostgreSQL yolu adı tırnaksız yerleştirir, dolayısıyla güvenlik kaçış karakterlerinden ziyade düzenli ifade doğrulamasına dayanır

## Test Verisi Fabrikaları {#test-data-factories}

### createFactory() {#createfactory}

Genel amaçlı bir test verisi fabrikası oluşturur.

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

Birden fazla örnek oluşturur.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

Yerleşik sıra sayacına (sequence counter) sahip fabrika.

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

## Veritabanı Tohumlama (Seeding) {#database-seeding}

### seedDatabase() {#seeddatabase}

Veritabanını test verileriyle tohumlar.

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

Birden fazla tohumlama işlevini birleştirir.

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

## Test Yardımcıları {#test-helpers}

### waitFor() {#waitfor}

Bir koşulun doğru (true) olmasını bekler.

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

Karşılaştırma için tablo durumunun anlık görüntüsünü alır.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

Bir tablodaki satırları sayar.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

Bir satırın var olduğunu doğrular.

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

Hiçbir satırın var olmadığını doğrular.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## TypeScript Tipleri {#typescript-types}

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

## En İyi Uygulamalar {#best-practices}

### 1. Hız İçin İşlem Geri Alma Kullanın {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. Fabrikaları Bir Kez Tanımlayın {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. Tohumlayıcıları Birleştirin {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. Doğru Temizleme Stratejisini Seçin {#4-choose-right-cleanup-strategy}

- **Transaction**: En hızlı (`testInTransaction` ile kullanın)
- **Truncate**: Hızlı toplu temizleme, yabancı anahtarları otomatik yönetir
- **Delete**: Orta hız, yabancı anahtar açısından güvenli sıra gerektirir

## Eklenti Testi {#plugin-testing}

Kysera eklentilerini yalıtılmış ve entegrasyon senaryolarında test etmek için yardımcı araçlar.

### createMockPlugin() {#createmockplugin}

Eklenti etkileşimlerini ve yürütme sırasını test etmek için sahte (mock) bir eklenti oluşturur.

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

**Dönüş Değeri:**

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

Özgün davranışı koruyarak tüm işlemleri kaydetmek için mevcut bir eklentiyi sarmalar.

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

**Dönüş Değeri:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

Bir eklentinin belirli bir işlem için beklendiği gibi davrandığını doğrular.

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

**Dönüş Değeri:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

Hızlı ve yalıtılmış eklenti testleri için bellek içi (in-memory) bir SQLite veritabanı oluşturur.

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

:::note{title="Bağımlılık"}
Geliştirme bağımlılığı olarak `better-sqlite3` gerektirir:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

Kurulum, yürütme, doğrulama ve sonlandırma (teardown) aşamalarıyla eklenti entegrasyon testi için yapılandırılmış bir test düzeneği (test harness) oluşturur.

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

**Düzenek Yöntemleri:**

| Yöntem | Açıklama |
|--------|----------|
| `setup()` | Veritabanını oluşturur, şemayı uygular, `seedData` çalıştırır |
| `execute(fn)` | Test işlevini yürütücü (executor) ile çalıştırır |
| `verify(result, assertions)` | Sonuç üzerinde doğrulamaları çalıştırır |
| `getDb()` | Ham Kysely örneğini döndürür |
| `teardown()` | Veritabanını yok eder, kaynakları temizler |

### createTestExecutor() {#createtestexecutor}

Test düzeneğine tek seferlik alternatif: mevcut bir test veritabanını (örneğin `createInMemoryDatabase` ile oluşturulmuş) eklenti farkındalığına sahip bir yürütücüyle sarmalar. `debug: true` ayarlandığında, yakalanan her işlemi döndürülen `operations` dizisine kaydeden düşük öncelikli bir kaydedici eklenti sona eklenir.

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

İsteğe bağlı `@kysera/executor` eş bağımlılığını gerektirir (yürütücü arka planda `createExecutor` aracılığıyla oluşturulur).

### Eklenti Testi Tipleri {#plugin-testing-types}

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
