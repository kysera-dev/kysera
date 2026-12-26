---
title: "Panduan Pembuatan Plugin"
description: "Cara membuat plugin kustom untuk Kysera"
slug: "/id/docs/plugins/authoring-guide"
locale: "id"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Panduan Pembuatan Plugin {#plugin-authoring-guide}

Pelajari cara membuat plugin kustom untuk memperluas fungsionalitas Kysera menggunakan Unified Execution Layer dari **@kysera/executor**.

## Arsitektur Plugin {#plugin-architecture}

Plugin Kysera ditenagai oleh **@kysera/executor**, yang menyediakan lapisan eksekusi terpadu untuk pola Repository dan DAL. Arsitektur ini menggabungkan:

- **Intersepsi Kueri**: Memodifikasi kueri sebelum eksekusi (berfungsi di kedua pola)
- **Override Metode**: Menambahkan/membungkus metode repositori (khusus Repository)
- **Hook Siklus Hidup**: Menginisialisasi plugin dengan `onInit`
- **Keamanan Tipe**: Dukungan TypeScript penuh secara menyeluruh
- **Manajemen Dependensi**: Validasi, pengurutan, dan deteksi konflik otomatis

Plugin dapat menggunakan intersepsi dan override metode secara bersamaan, memberikan fleksibilitas sekaligus menjaga prediktabilitas.

## Antarmuka Plugin {#plugin-interface}

Hanya `name` dan `version` yang wajib diisi. Deklarasikan `dependencies` untuk plugin yang harus dimuat terlebih dahulu dan `conflictsWith` untuk plugin yang tidak kompatibel. `onInit` menerima instance basis data mentah. `extendRepository` dapat membungkus metode repositori. Plugin ini menghitung **pembuatan builder** di Repository maupun DAL, sehingga kueri yang tidak pernah Anda eksekusi sekalipun tetap menambah penghitung.

```typescript standalone
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

function countQueries() {
  const counts = new Map<QueryBuilderContext['operation'], number>()
  const plugin = {
    name: 'query-counts',
    version: '1.0.0',
    priority: 10, // higher priorities run first
    onInit() {
      counts.clear()
    },
    interceptQuery<QB>(builder: QB, { operation }: QueryBuilderContext): QB {
      counts.set(operation, (counts.get(operation) ?? 0) + 1)
      return builder
    },
    onDestroy() {
      counts.clear()
    }
  } satisfies Plugin
  return { plugin, counts }
}
```

**Properti Konteks:**

- **`schema`**: Diatur saat pengguna memanggil `executor.withSchema('schema_name')`. Gunakan ini untuk mengakses skema yang ditentukan pengguna pada aplikasi multi-tenant.
- **`alias` / `tableExpression`**: Kualifikasikan kondisi kolom dengan `context.alias ?? context.table` — setelah sebuah tabel diberi alias, SQL hanya mengekspos alias tersebut sebagai nama korelasi.
- **`metadata`**: Komunikasi antar-plugin, dan juga dapat diisi dari kode aplikasi melalui `withPluginMetadata(executor, {...})`. Plugin boleh menghormati opt-out *perilaku* dari saluran ini (visibilitas baris, verbositas), tetapi TIDAK boleh menghormati bypass keamanan — saluran ini dapat diakses oleh pemanggil mana pun yang memegang executor.

### Metode yang Diintersepsi {#intercepted-methods}

Executor mengintersepsi metode Kysely berikut untuk pemrosesan plugin:

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → operation: 'select'
  'insertInto',   // INSERT queries → operation: 'insert'
  'updateTable',  // UPDATE queries → operation: 'update'
  'deleteFrom',   // DELETE queries → operation: 'delete'
  'replaceInto',  // MySQL REPLACE → operation: 'replace'
  'mergeInto'     // SQL MERGE → operation: 'merge'
] as const
```

## Membuat Plugin {#creating-a-plugin}

### Langkah 1: Definisikan Opsi {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Langkah 2: Buat Factory Plugin {#step-2-create-plugin-factory}

```typescript example standalone
// src/plugin.ts
import { isRepositoryLike, type Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}

function myPlugin(options: MyPluginOptions = {}): Plugin {
  const { enabled = true, customField = 'queryCount', logger = silentLogger } = options
  const counts = new Map<string, number>()
  let interval: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() {
      if (!enabled || interval !== undefined) return
      interval = setInterval(() => {
        logger.debug('Builder counts', Object.fromEntries(counts))
        counts.clear()
      }, 60000)
    },
    interceptQuery(qb, context) {
      // A builder may never execute. Count constructions, not database requests.
      if (enabled) {
        const count = (counts.get(context.table) ?? 0) + 1
        counts.set(context.table, count)
        context.metadata[customField] = count
      }
      return qb
    },
    extendRepository(repo) {
      if (!enabled || !isRepositoryLike(repo)) return repo
      const table = repo.tableName
      return { ...repo, builderCount: () => counts.get(table) ?? 0 }
    },
    onDestroy() {
      if (interval !== undefined) clearInterval(interval)
      interval = undefined
      counts.clear()
    }
  }
}
```

### Langkah 3: Ekspor Plugin {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Pola Plugin {#plugin-patterns}

### 1. Intersepsi Kueri (Direkomendasikan untuk pemfilteran) {#1-query-interception-recommended-for-filtering}

Memodifikasi kueri sebelum eksekusi. Berfungsi di **pola Repository maupun DAL**:

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Delegate alias handling and scoped opt-outs to the existing filter.
// Register this plugin once, in place of a separate softDeletePlugin instance.
function loggedFilter(): Plugin {
  const visibility = softDeletePlugin({ tables: ['users'] })
  const apply = visibility.interceptQuery
  if (!apply) throw new Error('Missing visibility filter')

  return {
    ...visibility,
    interceptQuery(qb, context) {
      if (context.operation === 'insert') console.debug('Insert into', context.table)
      // QB is generic. Only the filter needs to know which builders support where().
      return apply(qb, context)
    }
  }
}
```

**Metode yang diintersepsi:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Ekstensi Repositori (Direkomendasikan untuk metode baru) {#2-repository-extension-recommended-for-new-methods}

Menambahkan atau mengganti metode repositori (khusus pola Repository):

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

// Wrap findAll so that the original mapping and query filters still run.
const listMetrics: Plugin = {
  name: '@myorg/list-metrics',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo) || !repo.findAll) return repo
    const list = repo.findAll.bind(repo)
    let lastCount = 0
    return {
      ...repo,
      async findAll() {
        const rows = await list()
        lastCount = rows.length
        return rows
      },
      lastListSize: () => lastCount
    }
  }
}
```

### 3. Opt-Out Tercakup dengan withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

Metode ekstensi terkadang perlu melihat baris yang biasanya disembunyikan oleh plugin-nya sendiri — misalnya, `findWithDeleted()` harus melewati filter soft-delete. **Jangan** melewati executor untuk hal ini. Turunkan executor bercakupan metadata dengan `withPluginMetadata` dan buat interceptor Anda menghormati flag tersebut:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
}

// Bind the supplied executor to both soft-delete and RLS at startup.
function userVisibility(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),
    findActive: (id: number) =>
      executor.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
  }
}
```

Saluran metadata bersifat tercakup (scoped): hanya plugin yang secara eksplisit membaca suatu kunci yang akan bereaksi terhadapnya, sementara setiap interceptor lain tetap berjalan. Beginilah cara plugin soft-delete dan audit pihak pertama mengimplementasikan `findWithDeleted()`, `restore()`, dan penangkapan nilai lama. Plugin boleh menghormati opt-out *perilaku* dengan cara ini (visibilitas baris, verbositas), tetapi tidak boleh menghormati bypass keamanan — saluran ini dapat diakses oleh pemanggil mana pun yang memegang executor.

:::danger{title="getRawDb melewati setiap plugin"}
`getRawDb(executor)` mengembalikan instance Kysely mentah dengan **semua** intersepsi dinonaktifkan — termasuk plugin keamanan. Mengimplementasikan `findWithDeleted()` dengan `getRawDb` adalah anti-pola yang telah dihapus di Kysera 0.9: jika digabungkan dengan RLS, hal ini membocorkan baris milik tenant lain. Cadangkan `getRawDb` hanya untuk keperluan internal yang benar-benar bebas plugin (misalnya deteksi dialek), jangan pernah untuk opt-out visibilitas baris.
:::

## Toolkit Plugin (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` mengekspor toolkit dasar plugin kecil yang menjadi landasan plugin pihak pertama. Gunakan untuk mendapatkan opsi, nilai default, dan pemfilteran tabel yang konsisten:

```typescript example
import {
  createPluginConfig,
  createPluginMetadata,
  shouldApplyToTable,
  PLUGIN_PRIORITIES,
  type BasePluginOptionsWithPrimaryKey
} from '@kysera/core'
import type { Plugin } from '@kysera/executor'

// Extend the base options: logger + tables/excludeTables (+ primaryKeyColumn)
export interface MyPluginOptions extends BasePluginOptionsWithPrimaryKey {
  myColumn?: string
}

export const myPlugin = (options: MyPluginOptions = {}): Plugin => {
  // Resolve defaults once: logger → silentLogger, primaryKeyColumn → 'id', ...
  const config = createPluginConfig('my-plugin', options)

  return {
    ...createPluginMetadata('@myorg/my-plugin', '1.0.0', {
      priority: PLUGIN_PRIORITIES.FILTER // 500
    }),

    interceptQuery(qb, context) {
      // Consistent whitelist/blacklist filtering across the ecosystem
      if (!shouldApplyToTable(context.table, config)) {
        return qb
      }
      // ... plugin logic
      return qb
    }
  }
}
```

| Ekspor | Tujuan |
| ------ | ------ |
| `BasePluginOptions` | Opsi standar yang harus diterima setiap plugin: `logger` ditambah bidang `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Menambahkan `primaryKeyColumn` (default `'id'`) |
| `createPluginConfig(name, options)` | Menyelesaikan opsi menjadi konfigurasi dengan nilai default yang diterapkan |
| `createPluginMetadata(name, version, options?)` | Membangun blok `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Tingkat prioritas: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Pencocokan whitelist/blacklist — whitelist `tables` diprioritaskan di atas `excludeTables` |

## Keamanan Tipe {#type-safety}

### Definisikan Tipe Repositori yang Diperluas {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Ekspor Skema Opsi {#export-options-schema}

```typescript example standalone
import { z } from 'zod'

export const SoftDeleteOptionsSchema = z.object({
  deletedAtColumn: z.string().default('deleted_at'),
  includeDeleted: z.boolean().default(false),
  tables: z.array(z.string()).optional(),
  primaryKeyColumn: z.string().default('id')
})

export type SoftDeleteOptions = z.infer<typeof SoftDeleteOptionsSchema>
```

## Menguji Plugin {#testing-plugins}

### Pengujian Unit {#unit-tests}

```typescript
import { describe, it, expect } from 'vitest'
import { myPlugin } from '../src'

describe('MyPlugin', () => {
  it('should create plugin with default options', () => {
    const plugin = myPlugin()

    expect(plugin.name).toBe('@myorg/my-plugin')
    expect(plugin.version).toBe('1.0.0')
  })

  it('should extend repository', () => {
    const plugin = myPlugin()

    const repo = {
      tableName: 'users',
      executor: {} as any,
      findAll: async () => []
    }

    const extended = plugin.extendRepository!(repo)

    expect(extended).toHaveProperty('myCustomMethod')
  })
})
```

### Pengujian Integrasi {#integration-tests}

```typescript
import { createORM } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { myPlugin } from '../src'

describe('MyPlugin Integration', () => {
  it('should work with createORM', async () => {
    const orm = await createORM(db, [myPlugin()])

    const repo = orm.createRepository(createUserRepository)

    const result = await repo.myCustomMethod()
    expect(result).toBe('result')
  })

  it('should work with executor directly', async () => {
    const executor = await createExecutor(db, [myPlugin()])

    // Query interception works with executor
    const users = await executor.selectFrom('users').selectAll().execute()

    // Plugin filtering applied automatically
    expect(users.every(u => u.is_active === true)).toBe(true)
  })
})
```

## Praktik Terbaik {#best-practices}

### 1. Gunakan Semantic Versioning {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Dokumentasikan Keterbatasan {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Tangani Error dengan Baik {#3-handle-errors-gracefully}

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

const descriptions: Plugin = {
  name: '@myorg/descriptions',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo)) return repo
    return { ...repo, describeTable: () => repo.tableName }
  }
}
```

### 4. Dukung Konfigurasi {#4-support-configuration}

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface MyPluginOptions { enabled?: boolean }

function myPlugin({ enabled = true }: MyPluginOptions = {}): Plugin {
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    interceptQuery(qb, context) {
      if (enabled) context.metadata['tracked'] = true
      return qb
    }
  }
}
```

### 5. Gunakan Logging {#5-use-logging}

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

function myPlugin(options: { logger?: KyseraLogger } = {}): Plugin {
  const logger = options.logger ?? silentLogger
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() { logger.debug('Plugin ready') },
    onDestroy() { logger.debug('Plugin stopped') }
  }
}
```

### 6. Deklarasikan Dependensi dan Prioritas {#6-declare-dependencies-and-priority}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  // Dependencies: Must load after these plugins
  dependencies: ['@kysera/soft-delete'],

  // Conflicts: Cannot be used with these plugins
  conflictsWith: ['@other/similar-plugin'],

  // Priority: Higher runs first (default: 0)
  // 1100: Schema/context plugins
  // 1000: Security plugins (RLS)
  //  500: Filter plugins (soft-delete)
  //  100: Transform plugins (timestamps)
  //   50: Audit plugins
  //    0: Standard plugins (default)
  priority: 100
})
```

**Resolusi urutan plugin:**

1. Pengurutan topologis berdasarkan dependensi
2. Pengurutan berdasarkan prioritas (lebih tinggi lebih dulu)
3. Berdasarkan abjad nama (untuk stabilitas)

**Validasi:**

- Nama duplikat → `PluginValidationError`
- Dependensi hilang → `PluginValidationError`
- Dependensi melingkar → `PluginValidationError`
- Konflik → `PluginValidationError`

## Contoh Lengkap: Plugin Cache dengan Siklus Hidup {#complete-example-cache-plugin-with-lifecycle}

Plugin ini meng-cache nilai string publik berdasarkan kunci eksplisit. Daftarkan objek yang dikembalikan ke `createExecutor`, lalu gunakan metode `get`, `set`, dan `invalidate` miliknya di sekitar operasi baca dan tulis. Jauhkan hasil kueri privat dari cache bersama ini. `destroyExecutor` menghentikan timer pembersihan dan menghapus entri.

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { z } from 'zod'

export const CachePluginOptionsSchema = z.object({
  ttl: z.number().int().positive().default(60000),
  maxSize: z.number().int().positive().default(100),
  enabled: z.boolean().default(true)
})

type CachePluginOptions = z.input<typeof CachePluginOptionsSchema>

function cachePlugin(options: CachePluginOptions = {}) {
  const { ttl, maxSize, enabled } = CachePluginOptionsSchema.parse(options)
  const cache = new Map<string, { value: string; expires: number }>()
  let timer: ReturnType<typeof setInterval> | undefined

  function get(key: string): string | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expires > Date.now()) return entry.value
    cache.delete(key)
    return undefined
  }

  const plugin = {
    name: '@kysera/cache',
    version: '1.0.0',
    onInit() {
      if (!enabled || timer !== undefined) return
      timer = setInterval(() => {
        for (const key of cache.keys()) get(key)
      }, 60000)
    },
    onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      cache.clear()
    }
  } satisfies Plugin

  return {
    ...plugin,
    get,
    set(key: string, value: string) {
      if (timer === undefined) return
      cache.delete(key)
      if (cache.size >= maxSize) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, { value, expires: Date.now() + ttl })
    },
    invalidate(key: string) {
      cache.delete(key)
    }
  }
}
```

### Praktik Terbaik Siklus Hidup {#lifecycle-best-practices}

1. **onInit**: Siapkan sumber daya (koneksi, interval, cache)
2. **interceptQuery/extendRepository**: Implementasikan fungsionalitas plugin
3. **onDestroy**: Bersihkan sumber daya untuk mencegah kebocoran memori

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface Resource {
  cleanup(): void
  close(): Promise<void>
}

// Inject an application-owned factory and close only what the plugin opens.
function myPlugin(open: () => Promise<Resource>): Plugin {
  let resource: Resource | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    async onInit() {
      resource = await open()
      timer = setInterval(() => resource?.cleanup(), 60000)
    },
    async onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      await resource?.close()
      resource = undefined
    }
  }
}
```
