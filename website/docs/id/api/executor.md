---
title: "@kysera/executor"
description: "Referensi API Lapisan Eksekusi Terpadu"
slug: "/id/docs/api/executor"
locale: "id"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Lapisan Eksekusi Terpadu untuk Kysera - Wrapper Kysely yang mendukung plugin sehingga plugin dapat bekerja secara mulus dengan pola Repository maupun DAL.

## Instalasi {#installation}

```bash
npm install @kysera/executor kysely
```

## Ringkasan {#overview}

**Dependensi:** Tidak ada (peer: kysely >=0.29.0)

`@kysera/executor` menyediakan sistem plugin terpadu yang bekerja secara mulus dengan pola Repository maupun DAL. Paket ini membungkus instance Kysely dengan kemampuan intersepsi plugin sambil mempertahankan keamanan tipe penuh dan tanpa overhead ketika plugin tidak aktif.

## Fitur Utama {#key-features}

- **Sistem Plugin Terpadu** - Arsitektur plugin tunggal untuk Repository maupun DAL
- **Tanpa Overhead** - Tidak ada penalti performa saat tidak ada plugin interceptor yang terdaftar
- **Type Safe** - Dukungan penuh TypeScript dengan tipe Kysely yang tetap terjaga
- **Dukungan Transaksi** - Plugin secara otomatis diteruskan ke dalam transaksi
- **Validasi Plugin** - Mendeteksi konflik, dependensi yang hilang, dan dependensi melingkar
- **Lintas Runtime** - Bekerja dengan Node.js, Bun, dan Deno

## Mulai Cepat {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Metode yang Diintersepsi:**

Executor mengintersepsi metode Kysely berikut untuk menerapkan plugin:

- `selectFrom(table)` - Kueri SELECT
- `insertInto(table)` - Kueri INSERT
- `updateTable(table)` - Kueri UPDATE
- `deleteFrom(table)` - Kueri DELETE
- `replaceInto(table)` - Kueri REPLACE MySQL
- `mergeInto(table)` - Kueri SQL MERGE (Kysely 0.28+)

**Bentuk referensi tabel:**

Setiap bentuk string yang diterima Kysely dapat dipahami — plugin selalu menerima nama
tabel *dasar* agar allowlist tetap cocok, beserta alias untuk kualifikasi kolom
yang tepat:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → menambahkan `context.schema = 'auth'`
- `['users as u', 'posts']` (cross join) → plugin dijalankan satu kali per entri
- Argumen subquery / dynamic-builder diteruskan tanpa intersepsi

Plugin yang menambahkan kondisi kolom harus melakukan kualifikasi dengan `context.alias ?? context.table`
(begitu tabel diberi alias, SQL hanya mengekspos alias tersebut sebagai nama korelasi).
Ekspresi mentah tersedia sebagai `context.tableExpression`, dan
`parseTableReference(expression)` diekspor untuk perkakas kustom.

**Instance turunan (cakupan kysely 0.29):**

API Kysely yang mengembalikan instance turunan akan dibungkus ulang, sehingga intersepsi
plugin tidak pernah hilang secara diam-diam:

- `withSchema()` — di-proxy ulang dengan konteks skema (di-cache dengan LRU)
- `with()` / `withRecursive()` — callback CTE menerima creator yang mendukung plugin;
  bentuk ekspresi langsung kysely 0.29 (`with(name, query)`) diteruskan begitu saja
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — di-proxy ulang
- `withPlugin()` / `withoutPlugins()` mempertahankan interceptor Kysera. `withoutPlugins()` menghapus plugin Kysely, termasuk skema yang ditetapkan oleh `withSchema()`. Terapkan ulang cakupan tersebut sebelum membuat kueri khusus skema.
- `transaction()` — antarmuka builder lengkap termasuk `setIsolationLevel()` dan
  `setAccessMode()`; callback menerima transaksi yang mendukung plugin
- `startTransaction()` — transaksi terkontrol mendukung plugin, termasuk
  transaksi yang dikembalikan oleh perintah `savepoint()` / `rollbackToSavepoint()` /
  `releaseSavepoint()`
- `connection()` — callback menerima instance koneksi tunggal yang mendukung plugin

Semua metode Kysely lainnya diteruskan tanpa perubahan (getter `#private` bawaan
seperti `db.schema`, `db.fn`, `db.dynamic` bekerja dengan benar melalui proxy).

## Fungsi Inti {#core-functions}

### createExecutor {#createexecutor}

Membuat executor yang mendukung plugin dengan inisialisasi plugin asinkron.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Parameter:**

- `db` - Instance database Kysely
- `plugins` - Array plugin yang akan diterapkan (default: `[]`)
- `config.enabled` - Mengaktifkan/menonaktifkan intersepsi plugin saat runtime (default: `true`)

**Mengembalikan:** `KyseraExecutor<DB>` - Wrapper Kysely yang mendukung plugin

**Contoh:**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**Inisialisasi Plugin:**

Plugin akan:

1. Divalidasi terhadap konflik dan dependensi
2. Diurutkan berdasarkan prioritas dan dependensi (topological sort)
3. Diinisialisasi melalui hook siklus hidup `onInit` (asinkron)
4. Di-cache untuk intersepsi yang efisien

**Performa:**

- **Tanpa plugin / tanpa interceptor:** Mengembalikan Proxy ringan yang menambahkan properti penanda `__kysera*` dan melewati intersepsi kueri sepenuhnya (mendekati nol overhead). API instance turunan (`transaction()`, `connection()`, `withSchema()`, `with()`) tetap mengembalikan instance yang dibungkus ulang sehingga penanda dan plugin tetap terjaga
- **Dengan interceptor:** Menggunakan Proxy yang dioptimalkan dengan caching metode

### destroyExecutor {#destroyexecutor}

Menghancurkan executor dan memanggil hook pembersihan untuk semua plugin.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Parameter:**

- `executor` - Instance KyseraExecutor yang akan dihancurkan

**Mengembalikan:** `Promise<void>` - Selesai ketika semua hook `onDestroy` plugin telah selesai dijalankan

**Contoh:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Kasus Penggunaan:**

- Penutupan aplikasi - membersihkan sumber daya plugin (koneksi, timer, dll.)
- Pengujian - memastikan kondisi bersih di antara pengujian
- Hot reloading - menghancurkan executor lama sebelum membuat yang baru
- Manajemen sumber daya - melepaskan sumber daya plugin secara eksplisit

**Perilaku:**

- Memanggil hook `onDestroy()` untuk setiap plugin dalam urutan terbalik (dependensi terakhir)
- Mengabaikan plugin tanpa hook `onDestroy`
- Error pada hook `onDestroy` dikumpulkan — setiap hook tetap dijalankan, lalu satu aggregate error dilemparkan di akhir
- Memanggil beberapa kali akan menjalankan hook `onDestroy` lagi -- pastikan Anda hanya memanggilnya satu kali

### createExecutorSync {#createexecutorsync}

Versi sinkron dari `createExecutor` yang melewati inisialisasi plugin asinkron.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Parameter:**

- `db` - Instance database Kysely
- `plugins` - Array plugin yang akan diterapkan (default: `[]`)
- `config.enabled` - Mengaktifkan/menonaktifkan intersepsi plugin (default: `true`)

**Mengembalikan:** `KyseraExecutor<DB>` - Wrapper Kysely yang mendukung plugin

**Contoh:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Kasus Penggunaan:**

- Plugin tanpa hook `onInit`
- Jalur inisialisasi yang kritis terhadap performa
- Skenario pengujian di mana inisialisasi tidak diperlukan

**Batasan:**

- Tidak memanggil hook `plugin.onInit()`
- Plugin yang memerlukan inisialisasi asinkron tidak akan bekerja dengan benar

### isKyseraExecutor {#iskyseraexecutor}

Type guard untuk memeriksa apakah suatu nilai adalah `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Parameter:**

- `value` - Instance Kysely atau KyseraExecutor yang akan diperiksa

**Mengembalikan:** `true` jika nilai adalah KyseraExecutor, `false` jika sebaliknya

**Contoh:**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

Mendapatkan daftar plugin dari sebuah KyseraExecutor.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Parameter:**

- `executor` - Instance KyseraExecutor

**Mengembalikan:** Array plugin dalam urutan eksekusi

**Contoh:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Mendapatkan instance Kysely mentah dari sebuah executor, dengan melewati interceptor plugin.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Parameter:**

- `executor` - Instance Kysely atau KyseraExecutor

**Mengembalikan:** Instance Kysely mentah tanpa intersepsi plugin

**Contoh:**

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Kasus Penggunaan:**

- Kueri internal plugin yang tidak boleh memicu interceptor
- Menghindari pemfilteran ganda (misalnya, plugin soft-delete yang memeriksa datanya sendiri)
- Operasi admin yang membutuhkan akses database penuh
- Kueri yang kritis terhadap performa di mana overhead plugin harus dihindari

**Keamanan:**

Gunakan dengan hati-hati - melewati plugin dapat mengekspos data yang telah dihapus, melanggar kebijakan RLS, dll.
**Pilih `withPluginMetadata` ketika Anda hanya perlu menonaktifkan perilaku SATU plugin** —
`getRawDb` menonaktifkan semua plugin sekaligus.

### withPluginMetadata {#withpluginmetadata}

Menurunkan executor yang konteks plugin-nya dimulai dengan metadata yang diberikan —
alternatif yang aman dan terlingkup dibandingkan `getRawDb`.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Parameter:**

- `executor` - Instance Kysely atau KyseraExecutor (dikembalikan tanpa perubahan jika bukan KyseraExecutor)
- `metadata` - Metadata dasar yang digabungkan ke dalam setiap `QueryBuilderContext.metadata`

**Contoh:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Kasus Penggunaan:**

- Kueri internal plugin yang harus melewati predikat milik plugin tersebut saja
  (`findAllWithDeleted`/`restore`/`hardDelete` milik soft-delete menggunakan cara ini)
- Meneruskan flag *perilaku* per pemanggilan yang dibaca oleh plugin dari `context.metadata`

:::danger{title="Kontrak keamanan untuk pembuat plugin"}
Saluran ini dapat dijangkau oleh pemanggil mana pun yang memegang executor, **tanpa
konteks autentikasi apa pun**. Plugin boleh menghormati opt-out perilaku di sini
(visibilitas baris soft-deleted, verbositas), tetapi **tidak boleh** menghormati
bypass keamanan. `@kysera/rls` secara sengaja mengabaikan saluran ini sepenuhnya —
satu-satunya bypass-nya terikat pada konteks dan dapat diaudit (`ctx.auth.isSystem`,
`bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Membungkus transaksi dengan plugin dari sebuah executor.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Parameter:**

- `trx` - Instance transaksi Kysely
- `plugins` - Array plugin yang akan diterapkan

**Mengembalikan:** `KyseraTransaction<DB>` - Transaksi yang mendukung plugin

**Contoh:**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**Catatan:** Biasanya tidak diperlukan - `executor.transaction()` secara otomatis membungkus transaksi.

### applyPlugins {#applyplugins}

Menerapkan plugin secara manual ke sebuah query builder.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Parameter:**

- `qb` - Instance query builder
- `plugins` - Array plugin yang akan diterapkan
- `context` - Konteks kueri (operation, table, metadata)

**Mengembalikan:** Query builder yang telah dimodifikasi

**Contoh:**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**Kasus Penggunaan:**

- Pembuatan kueri dinamis di mana intersepsi otomatis tidak bekerja
- Pola query builder kustom
- Menguji perilaku plugin secara terisolasi

### validatePlugins {#validateplugins}

Memvalidasi plugin terhadap konflik, dependensi, dan dependensi melingkar.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Parameter:**

- `plugins` - Array plugin yang akan divalidasi

**Melempar:** `PluginValidationError` jika validasi gagal

**Contoh:**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**Pemeriksaan Validasi:**

1. **Nama Duplikat** - Setiap plugin harus memiliki nama yang unik
2. **Dependensi yang Hilang** - Semua dependensi harus terdaftar
3. **Konflik** - Plugin yang berkonflik tidak dapat dimuat bersamaan
4. **Dependensi Melingkar** - Graf dependensi harus asiklik

**Tipe Error:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Menentukan urutan eksekusi plugin menggunakan topological sort dengan prioritas.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Parameter:**

- `plugins` - Array plugin yang akan diurutkan

**Mengembalikan:** Array plugin yang sudah diurutkan sesuai urutan eksekusi

**Contoh:**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**Algoritma Pengurutan:**

1. **Topological Sort** - Plugin dengan dependensi dijalankan setelah dependensinya
2. **Prioritas** - Dalam level yang sama, prioritas lebih tinggi dijalankan lebih dulu (default: 0)
3. **Penentu Seri** - Secara alfabetis berdasarkan nama untuk stabilitas

**Panduan Prioritas:**

- **1100**: Plugin skema/konteks - menetapkan konteks sebelum hal lain berjalan
- **1000**: Plugin keamanan (RLS) - harus memfilter sebelum plugin lain melihat data
- **500**: Plugin filter (soft-delete) - visibilitas baris
- **100**: Plugin transformasi (timestamps) - memodifikasi nilai
- **50**: Plugin audit - menangkap kondisi akhir
- **0**: Plugin standar (default)

### parseTableReference {#parsetablereference}

Mengurai string ekspresi tabel persis seperti yang dilakukan Kysely. Berguna untuk plugin
kustom dan perkakas yang perlu menyelesaikan nama tabel dasar dari ekspresi.

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**Contoh:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Mengikuti tata bahasa Kysely sendiri (`parseAliasedTable`), pemisah alias adalah
string **huruf kecil** literal `' as '` — `'users AS u'` tidak dipisah — dan
pemisah skema adalah `.`.
## Tipe {#types}

### Plugin {#plugin}

Antarmuka plugin untuk memperluas fungsionalitas Kysera.

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**Pembungkusan Error pada interceptQuery:**

Jika `interceptQuery` milik sebuah plugin melempar error, executor akan membungkusnya ke dalam `Error` generik beserta informasi konteks; error aslinya dipertahankan sebagai `error.cause`:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Hal ini berlaku baik untuk intersepsi otomatis (melalui proxy) maupun pemanggilan `applyPlugins()` secara manual. Karena pembungkusan tersebut, pemeriksaan `instanceof` terhadap kelas error milik plugin itu sendiri harus dilakukan pada `error.cause`, bukan pada error yang tertangkap secara langsung. (Error yang dilempar dari `onInit` dibungkus secara berbeda — ke dalam `PluginValidationError` bertipe `INITIALIZATION_FAILED`.)

**Hook Plugin:**

| Hook               | Kapan Dipanggil                               | Kasus Penggunaan                             |
| ------------------ | --------------------------------------------- | -------------------------------------------- |
| `onInit`           | Sekali selama `createExecutor`                | Penyiapan, validasi, pemeriksaan skema       |
| `onDestroy`        | Saat pembersihan (manual atau shutdown)       | Menutup koneksi, melepaskan sumber daya      |
| `interceptQuery`   | Sebelum eksekusi kueri                        | Menambahkan klausa WHERE, memodifikasi kueri |
| `extendRepository` | Pembuatan repository (khusus pola Repository) | Menambahkan metode kustom                    |

**Contoh:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

Konteks yang diteruskan ke hook `interceptQuery`.

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Konteks Skema:**

Ketika `executor.withSchema()` digunakan, properti `schema` berisi nama skema saat ini. Hal ini memungkinkan plugin menyesuaikan perilakunya berdasarkan konteks skema:

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**Contoh:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Penggunaan Metadata:**

Objek `metadata` memiliki dua tujuan: plugin dapat menulis nilai yang dibaca oleh plugin lain dalam rantai, dan kode aplikasi dapat mengisinya melalui `withPluginMetadata(executor, {...})` untuk mengecualikan (opt-out) perilaku plugin tertentu (misalnya, `{ includeDeleted: true }` untuk soft-delete).

:::note{title="Kontrak keamanan"}
Kanal metadata dapat diakses oleh pemanggil mana pun yang memegang executor, tanpa
konteks autentikasi apa pun. Plugin boleh menghormati opt-out *perilaku* darinya
(visibilitas baris, verbositas, ...) tetapi TIDAK boleh menghormati bypass keamanan —
`@kysera/rls` secara sengaja mengabaikan kanal ini sepenuhnya.
:::

Plugin dapat menggunakan `context.metadata` untuk berkomunikasi:

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

Tipe wrapper Kysely yang sadar-plugin (plugin-aware).

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Properti:**

- `__kysera` - Penanda tipe (selalu `true`)
- `__plugins` - Plugin yang terdaftar dalam urutan eksekusi
- `__rawDb` - Instans Kysely mentah yang melewati interceptor
- `__schema` - Konteks skema saat ini (ketika `withSchema()` digunakan)

**Contoh:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

Tipe wrapper Transaction yang sadar-plugin (plugin-aware).

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Transaksi yang dibuat dari `KyseraExecutor` secara otomatis mewarisi plugin:

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

Konfigurasi untuk pembuatan executor.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Contoh:**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

Error yang dilempar ketika validasi plugin gagal.

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**Contoh:**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

Antarmuka dasar untuk objek mirip repository (repository-like) yang dapat diperluas oleh plugin.

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

Antarmuka ini merepresentasikan kontrak minimum yang harus dipenuhi oleh objek mirip repository agar dapat diperluas oleh plugin. Antarmuka ini dirancang untuk bekerja baik dengan pola `@kysera/repository` maupun implementasi repository kustom.

### isRepositoryLike {#isrepositorylike}

Type guard untuk memeriksa apakah suatu objek merupakan objek mirip repository.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Parameter:**

- `obj` - Objek yang akan diperiksa

**Nilai Kembali:** `true` jika objek tersebut mirip repository, `false` jika tidak

**Contoh:**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## Metode yang Diintersepsi {#intercepted-methods}

Executor mengintersepsi metode Kysely berikut untuk menerapkan plugin:

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

Pemetaan metode-ke-operasi ditangani secara internal:

| Metode        | Operasi     |
| ------------- | ----------- |
| `selectFrom`  | `'select'`  |
| `insertInto`  | `'insert'`  |
| `updateTable` | `'update'`  |
| `deleteFrom`  | `'delete'`  |
| `replaceInto` | `'replace'` |
| `mergeInto`   | `'merge'`   |

**Intersepsi Metode:**

| Metode Kysely                       | Tipe Operasi | Plugin Diterapkan |
| ----------------------------------- | ------------ | ----------------- |
| `selectFrom(table)`                 | `'select'`   | ✅ Ya             |
| `insertInto(table)`                 | `'insert'`   | ✅ Ya             |
| `updateTable(table)`                | `'update'`   | ✅ Ya             |
| `deleteFrom(table)`                 | `'delete'`   | ✅ Ya             |
| `replaceInto(table)`                | `'replace'`  | ✅ Ya             |
| `mergeInto(table)`                  | `'merge'`    | ✅ Ya             |
| Metode yang tidak tercantum di atas | N/A          | ❌ Diteruskan langsung (terikat pada target) |

**Artinya:**

- Hanya metode yang memulai dari tabel yang memicu intersepsi plugin
- Metode builder (`.where()`, `.select()`, `.join()`, dll.) diteruskan tanpa perubahan
- Metode eksekusi (`.execute()`, `.executeTakeFirst()`) diteruskan tanpa perubahan
- Metode skema (`.schema`, `.introspection`) diteruskan tanpa perubahan
- Metode instans turunan (`withSchema()`, `transaction()`, `with()`, ...) dibungkus ulang sehingga intersepsi tidak pernah hilang secara diam-diam — lihat daftar instans turunan di [Mulai Cepat](#quick-start)

**Contoh:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## Batasan {#limitations}

Meskipun executor menyediakan kapabilitas plugin yang kuat, terdapat beberapa batasan yang perlu diperhatikan:

### 1. String Template SQL {#1-sql-template-strings-sql}

String template SQL mentah melewati intersepsi plugin sepenuhnya:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**Solusi Alternatif:** Gunakan metode query builder Kysely alih-alih SQL mentah saat plugin diperlukan.

### 2. CTE (Common Table Expressions) {#2-ctes-common-table-expressions}

CTE yang menggunakan `.with()` dan `.withRecursive()` **tetap** diintersepsi. Executor membungkus callback sehingga kueri di dalam definisi CTE melewati proxy plugin, dan hasil dari `.with()` juga ikut dibungkus:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. Pembuatan Kueri Dinamis {#3-dynamic-query-building}

Kueri yang dibuat di luar konteks executor tidak mendapatkan intersepsi plugin:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**Solusi Alternatif:** Selalu mulai kueri dari executor, bukan dari instans database mentah.

### 4. Subkueri {#4-subqueries}

Subkueri yang dibuat dengan `.selectFrom()` di dalam ekspresi tidak memicu intersepsi:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**Solusi Alternatif:** Gunakan join alih-alih subkueri, atau terapkan filter plugin secara manual.

### 5. Introspeksi Skema {#5-schema-introspection}

Metode introspeksi skema Kysely melewati plugin:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Catatan:** Ini adalah perilaku yang diharapkan - introspeksi hanya berupa metadata dan tidak boleh difilter.

## Pola Penggunaan {#usage-patterns}

### Dengan Pola Repository {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### Dengan Pola DAL {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### Propagasi Transaksi {#transaction-propagation}

Plugin secara otomatis merambat melalui transaksi:

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### Melewati Plugin {#bypassing-plugins}

Gunakan `getRawDb` untuk melewati interceptor plugin:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

### Contoh Plugin Kustom {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## Arsitektur {#architecture}

### Cara Kerja {#how-it-works}

Executor menggunakan strategi yang berbeda berdasarkan konfigurasi plugin:

**1. Jalur Hanya-Penanda (Marker-Only Path)** (tidak ada plugin, atau tidak ada plugin yang memiliki `interceptQuery`):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

Instans tersebut tidak pernah dimutasi dengan `Object.assign` — Kysely bergantung pada
field `#private`, dan memutasi instans milik pemanggil akan membocorkan penanda
ke dalamnya. `__plugins` selalu mencerminkan plugin yang Anda berikan (plugin tersebut masih dapat
menyediakan `extendRepository` atau hook siklus hidup meskipun tanpa interceptor).

Bahkan pada jalur ini, tidak semuanya diteruskan secara mentah: API instans turunan
(`transaction()`, `connection()`, `withSchema()`, `with()`, ...) tetap mengembalikan
instans yang dibungkus ulang sehingga penanda dan plugin tetap bertahan saat derivasi. Metode
kueri biasa diikat ke instans Kysely yang mendasarinya dan diteruskan langsung.

**2. Jalur Proxy** (dengan interceptor):

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### Metode yang Diintersepsi {#intercepted-methods-1}

Metode berikut memicu intersepsi plugin:

| Metode               | Operasi     | Konteks                     |
| -------------------- | ----------- | --------------------------- |
| `selectFrom(table)`  | `'select'`  | Query builder untuk SELECT  |
| `insertInto(table)`  | `'insert'`  | Query builder untuk INSERT  |
| `updateTable(table)` | `'update'`  | Query builder untuk UPDATE  |
| `deleteFrom(table)`  | `'delete'`  | Query builder untuk DELETE  |
| `replaceInto(table)` | `'replace'` | Query builder untuk REPLACE |
| `mergeInto(table)`   | `'merge'`   | Query builder untuk MERGE   |

Metode yang tidak tercantum di atas diteruskan tanpa intersepsi (terikat pada target); metode instans turunan (`withSchema()`, `transaction()`, `with()`, ...) mengembalikan instans yang dibungkus ulang sehingga plugin tidak pernah hilang secara diam-diam.

:::note{title="Intersepsi di dalam common table expression"}
Pada `with()` dan `withRecursive()`, callback menerima pembuat kueri yang sadar-plugin. Pembacaan tabel fisik seperti `qb.selectFrom('users')` di dalam callback tersebut akan menjalankan interceptor kueri. Pembacaan berikutnya terhadap nama CTE tanpa kualifikasi skema akan melewatinya, sehingga executor tidak pernah menambahkan filter tambahan pada hasil CTE.

Tabel fisik yang terkualifikasi skema atau target penulisan tetap menerima intersepsi meskipun ada CTE dengan nama yang sama. Ekspresi prakompilasi (prebuilt) yang diteruskan langsung ke `with()` mempertahankan aturan dari builder yang membuatnya. Bangun ekspresi tersebut melalui executor untuk menerapkan filter Kysera.
:::

### Siklus Hidup Plugin {#plugin-lifecycle}

1. **Validasi** - `validatePlugins()` memeriksa konflik, dependensi, dan dependensi melingkar
2. **Pengurutan** - `resolvePluginOrder()` melakukan topological sort berdasarkan prioritas
3. **Inisialisasi** - `onInit()` masing-masing plugin dipanggil secara berurutan (asinkron)
4. **Pemfilteran** - Hanya plugin dengan `interceptQuery` yang di-cache sebagai interceptor
5. **Eksekusi** - Interceptor diterapkan pada setiap pemanggilan metode yang diintersepsi

### Penanganan Transaksi {#transaction-handling}

Transaksi mewarisi plugin secara otomatis:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

Pembungkusan manual juga didukung melalui `wrapTransaction(trx, plugins)`.

Perhatikan bahwa builder transaksi dan koneksi yang dibungkus secara struktural
kompatibel dengan builder Kysely tetapi **bukan** `instanceof` dari builder tersebut; ketika sebuah
pustaka mengharuskan kelas asli, `__rawDb` adalah jalan keluarnya. Tipe
keduanya diekspor sebagai `WrappedTransactionBuilder<DB>` (dari
`executor.transaction()`, dengan `setAccessMode` / `setIsolationLevel` /
`execute`) dan `WrappedControlledTransactionBuilder<DB>` (dari
`executor.startTransaction()`) untuk digunakan dalam signature Anda sendiri.

## Performa {#performance}

### Jalur Cepat Tanpa Overhead {#zero-overhead-fast-paths}

Executor menggunakan beberapa strategi optimasi:

1. **Tanpa plugin / tanpa interceptor:** Mengembalikan Proxy hanya-penanda (overhead mendekati nol)
2. **Dengan interceptor:** Menggunakan Proxy yang dioptimalkan dengan:
   - Caching metode (menghindari pemanggilan `.bind()` berulang)
   - Pencarian berbasis Set (O(1) alih-alih O(n))
   - Metode terintersepsi yang di-cache
   - Wrapper transaksi yang di-cache

### Tolok Ukur {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Plugin Skema {#schema-plugin}

Paket executor menyertakan Plugin Skema bawaan untuk pengelolaan skema terpadu di semua kueri.

### schemaPlugin {#schemaplugin}

Membuat plugin pengelolaan skema dengan kemampuan validasi dan resolusi.

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### Contoh Penggunaan {#usage-examples}

**Penggunaan dasar dengan skema default:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Hanya validasi dan metadata — bukan penulisan ulang kueri"}
`schemaPlugin` **tidak** menulis ulang kueri ke skema lain. `interceptQuery` miliknya hanya memvalidasi skema (terhadap `allowedSchemas`) dan mencatat skema yang diresolusi ke dalam `context.metadata.__resolvedSchema` untuk plugin hilir. Untuk benar-benar mengarahkan kueri ke suatu skema, gunakan `executor.withSchema('...')` — seperti pada contoh multi-tenant di bawah ini.
:::

**Dengan daftar putih (whitelist) skema yang diizinkan:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**Multi-tenant dengan daftar putih skema:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**Resolusi skema dinamis (metadata per kueri):**

Gunakan `resolveSchema` untuk menghitung *skema yang diresolusi* per kueri — untuk validasi dan untuk digunakan oleh plugin hilir. Ini tidak mengubah skema tempat SQL dijalankan:

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

Nilai yang diresolusi divalidasi terhadap `allowedSchemas` (melempar error atau melakukan fallback sesuai `strictValidation`) dan disimpan dalam `context.metadata.__resolvedSchema`, tempat plugin keamanan atau pemfilteran dapat membacanya melalui `getResolvedSchema()`. Untuk perutean skema yang sebenarnya, gabungkan dengan `executor.withSchema()`.

**Dengan validasi skema:**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

Fungsi utilitas untuk mengambil skema yang diresolusi dari metadata konteks kueri.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Digunakan oleh plugin lain untuk mengakses skema yang diresolusi:

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

Error yang dilempar saat validasi skema gagal.

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**Contoh:**

Saat dilempar dari `interceptQuery`, executor membungkus error tersebut dalam `Error` generik dengan error aslinya tersedia sebagai `error.cause` (lihat [Pembungkusan Error di interceptQuery](#plugin)) — jadi periksa `error.cause`:

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

Selama `createExecutor()` (yaitu dilempar dari `onInit`, misalnya `defaultSchema` yang tidak valid), error tersebut muncul sebagai `PluginValidationError` bertipe `INITIALIZATION_FAILED`.

### Detail Plugin {#plugin-details}

- **Nama:** `@kysera/schema`
- **Versi:** `1.0.0`
- **Prioritas:** `1100` (tingkat CONTEXT — sengaja di atas SECURITY/RLS pada 1000)

Prioritas tingkat CONTEXT memastikan konteks skema diresolusi sebelum plugin keamanan seperti RLS (prioritas 1000) dan plugin filter seperti soft-delete (prioritas 500) memproses kueri, sehingga plugin-plugin tersebut dapat membaca `metadata.__resolvedSchema`.

## Lihat Juga {#see-also}

- [API Repository](/id/docs/api/repository) - Referensi pola Repository
- [API DAL](/id/docs/api/dal) - Referensi Data Access Layer fungsional
- [Ikhtisar Plugin](/id/docs/plugins/overview) - Ikhtisar sistem plugin
- [Panduan Pembuatan Plugin](/id/docs/plugins/authoring-guide) - Membuat plugin kustom
- [Plugin Soft Delete](/id/docs/api/soft-delete) - Fungsionalitas soft delete
- [Plugin RLS](/id/docs/api/rls) - Row-Level Security
