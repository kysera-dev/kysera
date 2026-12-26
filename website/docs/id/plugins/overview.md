---
title: "Ikhtisar Plugin"
description: "Ikhtisar sistem plugin Kysera"
slug: "/id/docs/plugins/overview"
locale: "id"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Sistem Plugin {#plugin-system}

Sistem plugin Kysera memungkinkan Anda memperluas fungsionalitas repository tanpa memodifikasi kode inti. Semua plugin bekerja melalui Unified Execution Layer milik **@kysera/executor**, yang memberikan perilaku konsisten pada pola Repository maupun DAL.

## Plugin yang Tersedia {#available-plugins}

| Plugin                                      | Paket                 | Deskripsi                                       |
| ------------------------------------------- | --------------------- | ----------------------------------------------- |
| [Soft Delete](/id/docs/plugins/soft-delete) | `@kysera/soft-delete` | Menandai data sebagai terhapus tanpa menghapus  |
| [Audit](/id/docs/plugins/audit)             | `@kysera/audit`       | Melacak semua perubahan database beserta riwayat |
| [Timestamps](/id/docs/plugins/timestamps)   | `@kysera/timestamps`  | Pengisian otomatis `created_at`/`updated_at`    |
| [RLS](/id/docs/plugins/rls)                 | `@kysera/rls`         | Row-level security untuk aplikasi multi-tenant  |

## Menggunakan Plugin {#using-plugins}

### Pengaturan Dasar dengan Pola Repository {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### Pengaturan Dasar dengan Pola DAL {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## Arsitektur Plugin {#plugin-architecture}

Sistem plugin Kysera dibangun di atas **@kysera/executor**, yang menyediakan lapisan eksekusi terpadu untuk pola Repository dan DAL. Plugin divalidasi, diurutkan berdasarkan dependensi dan prioritas, serta dapat memperluas fungsionalitas melalui beberapa cara:

### 1. Intersepsi Kueri {#1-query-interception}

Memodifikasi query builder sebelum eksekusi. Berfungsi pada **pola Repository maupun DAL**:

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**Operasi yang diintersepsi:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Ekstensi Repository (Khusus Repository) {#2-repository-extension-repository-only}

Menambahkan metode baru ke repository:

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### Siklus Hidup Plugin {#plugin-lifecycle}

Plugin melalui siklus hidup lengkap yang dikelola oleh executor:

1. **Validasi**: Plugin divalidasi untuk memeriksa dependensi, konflik, dan referensi melingkar
2. **Pengurutan**: Urutan plugin diselesaikan melalui pengurutan topologis berdasarkan prioritas
3. **Inisialisasi**: `onInit()` dipanggil untuk setiap plugin secara berurutan
4. **Eksekusi**: Intersepsi kueri dan ekstensi repository diterapkan
5. **Pembersihan**: `onDestroy()` dipanggil saat executor dihancurkan (jika diimplementasikan)

### Cara Kerjanya {#how-it-works}

1. **createORM** atau **createExecutor** memvalidasi dan menginisialisasi plugin
2. **Executor** membungkus Kysely dengan Proxy yang mengintersepsi metode pembuat kueri
3. **Intersepsi kueri** berlaku untuk: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Ekstensi repository** menambahkan metode melalui `extendRepository()`
5. **Pembungkusan transaksi** mempertahankan perilaku plugin di dalam transaksi
6. **Pembersihan** dilakukan melalui `onDestroy()` saat executor dihancurkan

**Metode yang Diintersepsi:**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## Antarmuka Plugin {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="Tabel beralias"}
Saat menambahkan kondisi kolom di dalam `interceptQuery`, kualifikasikan kolom tersebut dengan `context.alias ?? context.table` — setelah sebuah tabel diberi alias, SQL hanya mengekspos alias tersebut sebagai nama korelasinya.
:::

## Urutan Plugin {#plugin-order}

Urutan plugin ditentukan oleh algoritma `resolvePluginOrder`:

1. **Pengurutan topologis**: Plugin yang memiliki dependensi HARUS berjalan setelah dependensinya
2. **Prioritas**: Pada level yang sama, `priority` yang lebih tinggi berjalan lebih dulu (bawaan: 0)
3. **Penentu seri**: Secara alfabetis berdasarkan nama demi stabilitas

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="Panduan Prioritas"}

- **1100**: Plugin konteks (perutean skema, pembatasan cakupan permintaan) - berjalan sebelum keamanan sehingga plugin keamanan dapat membaca konteks yang telah diselesaikan; `schemaPlugin` bawaan dari `@kysera/executor` berjalan di sini
- **1000**: Plugin keamanan (RLS) - harus menegakkan kebijakan akses sebelum hal lainnya
- **500**: Plugin filter (soft-delete) - menyaring data setelah keamanan
- **100**: Plugin transformasi (timestamps) - memodifikasi data
- **50**: Plugin audit - menangkap status akhir setelah semua transformasi
- **0**: Prioritas bawaan
- **-100**: Plugin debug - pencatatan log, profiling (berjalan paling akhir)

Tier ini diekspor sebagai `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) dari `@kysera/core`.
:::

## Validasi Plugin {#plugin-validation}

Paket **@kysera/executor** memvalidasi plugin selama inisialisasi untuk memastikan kebenarannya:

**Pemeriksaan validasi:**

- ✅ Tidak ada nama plugin yang duplikat
- ✅ Semua dependensi tersedia
- ✅ Tidak ada dependensi melingkar (dideteksi melalui DFS)
- ✅ Tidak ada plugin yang saling bertentangan

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**Validasi terjadi secara otomatis:**

- Saat memanggil `createORM(db, plugins)` (melalui `createExecutor`)
- Saat memanggil `createExecutor(db, plugins)` secara langsung

Jika `onInit()` sebuah plugin melempar error saat pembuatan executor, kegagalan tersebut muncul sebagai `PluginValidationError` dengan tipe `'INITIALIZATION_FAILED'`.

## Membuat Plugin Kustom {#creating-custom-plugins}

Lihat [Panduan Penulisan Plugin](/id/docs/plugins/authoring-guide) untuk instruksi terperinci tentang cara membuat plugin Anda sendiri.

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
