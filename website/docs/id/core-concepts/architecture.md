---
title: "Arsitektur"
description: "Memahami desain dan pola arsitektur Kysera"
slug: "/id/docs/core-concepts/architecture"
locale: "id"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Arsitektur {#architecture}


Kysera mengikuti arsitektur modular berlapis yang dirancang untuk fleksibilitas, keamanan tipe, dan kesiapan produksi. Arsitektur ini dibangun di atas tiga lapisan inti: **Utilitas Inti** → **Executor (Fondasi)** → **Pola Akses Data (DAL/Repository)**.

## Prinsip Desain {#design-principles}

### 1. Inti Minimal, Semuanya Opsional {#1-minimal-core-optional-everything}

Paket inti sengaja dibuat minimal (~8KB):

- Penanganan error dan kode error
- Helper paginasi (berbasis offset dan kursor)
- Definisi tipe (Executor, Timestamps, dll.)
- Antarmuka logger

Utilitas infrastruktur (kesehatan, percobaan ulang, debug, pengujian) adalah paket opt-in terpisah:

- `@kysera/infra` - Pemeriksaan kesehatan, retry, circuit breaker, shutdown
- `@kysera/debug` - Logging kueri, profiling, pemformatan SQL
- `@kysera/testing` - Utilitas pengujian (rollback transaksi, factory)

Semua hal lainnya (pola repositori, plugin) bersifat opsional dan mendukung tree-shaking.

### 2. Dependensi Eksternal Minimal {#2-minimal-external-dependencies}

Paket inti memiliki dependensi runtime minimal:

- `@kysera/executor` tidak memiliki dependensi runtime (hanya `kysely` sebagai peer dependency)
- `@kysera/core` mencantumkan `@kysera/executor` sebagai dependensi tetapi hanya mengimpor tipe darinya
- Semua paket inti lainnya hanya bergantung pada paket internal Kysera

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

Hal ini memastikan:

- Permukaan keamanan minimal
- Tidak ada pembengkakan dari dependensi transitif
- Kontrol penuh atas eksekusi kode
- Ekspor yang mendukung tree-shaking

### 3. Arsitektur Khusus ESM {#3-esm-only-architecture}

Kysera hanya menggunakan ESM untuk lingkungan modern:

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

Manfaat:

- Pemuatan modul lebih cepat
- Tree-shaking lebih baik
- Kompatibel dengan Deno dan Bun
- Tanpa overhead CommonJS

### 4. Mode Ketat TypeScript {#4-typescript-strict-mode}

Semua paket menggunakan konfigurasi TypeScript yang paling ketat:

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## Arsitektur 3-Lapis {#3-layer-architecture}

Arsitektur modern menghadirkan **@kysera/executor** sebagai lapisan fondasi:

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

Jalur solid adalah jalur kueri: aplikasi Anda memanggil kueri repository atau DAL, executor menerapkan plugin yang terdaftar ke query builder, dan SQL akhir dijalankan melalui Kysely terhadap basis data. Detail yang diringkas oleh diagram:

- **Plugin** mendaftar ke executor satu kali (`createExecutor(db, [...])`) dan sejak saat itu mengintersepsi setiap kueri, apa pun pola akses data yang menerbitkannya.
- **@kysera/executor** berukuran ~8KB tanpa dependensi runtime; tipe `KyseraExecutor`-nya memperluas `Kysely<DB>`, sehingga dapat langsung digunakan di mana saja instance Kysely diharapkan.
- **Paket utilitas** berada di samping tumpukan, bukan di dalam jalur kueri: `@kysera/core` (~8KB) merupakan dependensi runtime dari paket pola dan plugin, sedangkan `@kysera/infra`, `@kysera/debug`, dan `@kysera/testing` bersifat opt-in dan tidak menjadi dependensi paket lain.

### Alur Dependensi {#dependency-flow}

Panah menunjuk dari suatu paket ke paket yang menjadi dependensinya:

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

Dua garis panah perlu dicatat: `@kysera/core` mencantumkan `@kysera/executor` sebagai dependensi tetapi hanya mengimpor tipe darinya, sehingga tidak ada kode executor yang masuk ke bundle core. Selain itu, `@kysera/audit`, `@kysera/rls`, dan `@kysera/timestamps` turut mendeklarasikan `@kysera/repository` sebagai peer dependency untuk ekstensi repositorinya — `@kysera/soft-delete` tidak memerlukannya.

## Pola Factory Repositori {#repository-factory-pattern}

Pola factory memungkinkan injeksi dependensi yang bersih:

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## Arsitektur Plugin {#plugin-architecture}

Plugin memperluas fungsionalitas melalui lapisan fondasi `@kysera/executor`:

### Alur Plugin Melalui Executor {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. Interceptor Kueri (Berfungsi dengan Repository & DAL) {#1-query-interceptors-work-with-both-repository--dal}

Memodifikasi kueri sebelum eksekusi melalui executor:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. Ekstensi Repositori (Hanya Berfungsi dengan Repository) {#2-repository-extensions-work-with-repository-only}

Menambahkan metode baru ke repositori:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## Karakteristik Performa {#performance-characteristics}

| Paket              | Ukuran               | Overhead                     | Dependensi          |
| ------------------ | -------------------- | ---------------------------- | ------------------- |
| @kysera/core       | ~8KB                 | Minimal                      | executor            |
| @kysera/executor   | ~8KB                 | &lt;0.1ms (tanpa interceptor)| 0                   |
|                    |                      | &lt;0.2ms (dengan interceptor)| (peer kysely)      |
| @kysera/repository | ~22KB                | &lt;0.3ms per kueri          | executor, dal, core |
| @kysera/dal        | ~4KB                 | &lt;0.2ms per kueri          | executor, core      |
| @kysera/infra      | ~12KB                | &lt;0.2ms per kueri          | core                |
| @kysera/debug      | ~5KB                 | &lt;0.1ms per kueri          | core                |
| @kysera/testing    | ~6KB                 | Khusus dev                   | core                |
| Plugin             | 4-12KB masing-masing | &lt;0.1ms per kueri          | executor, core      |

### Tolok Ukur {#benchmarks}

- Paginasi kursor: 72K kueri/detik
- Plugin debug: 18K kueri/detik dengan manajemen memori
- Pengodean kursor: 4-5M operasi/detik
