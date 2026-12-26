---
title: "Mimari"
description: "Kysera'nın mimari tasarımını ve desenlerini anlama"
slug: "/tr/docs/core-concepts/architecture"
locale: "tr"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Mimari {#architecture}


Kysera; esneklik, tip güvenliği ve üretim ortamına hazırlık için tasarlanmış modüler, katmanlı bir mimari izler. Mimari üç temel katman üzerine kuruludur: **Çekirdek Yardımcılar (Core Utilities)** → **Executor (Temel Katman)** → **Veri Erişim Desenleri (DAL/Repository)**.

## Tasarım İlkeleri {#design-principles}

### 1. Minimal Çekirdek, İsteğe Bağlı Her Şey {#1-minimal-core-optional-everything}

Çekirdek paket bilinçli olarak minimaldir (~8KB):

- Hata yönetimi ve hata kodları
- Sayfalama yardımcıları (ofset ve imleç tabanlı)
- Tip tanımları (`Executor`, `Timestamps` vb.)
- Günlükleyici (Logger) arayüzü

Altyapı yardımcıları (sağlık kontrolü, yeniden deneme, hata ayıklama, test) ayrı isteğe bağlı paketlerdir:

- `@kysera/infra` - Sağlık kontrolleri, yeniden deneme, devre kesici (circuit breaker), kapatma (shutdown)
- `@kysera/debug` - Sorgu günlükleme, profilleme, SQL biçimlendirme
- `@kysera/testing` - Test yardımcıları (işlem geri alma, fabrikalar)

Diğer her şey (repository deseni, eklentiler) isteğe bağlıdır ve tree-shaking ile temizlenebilir.

### 2. Minimum Dış Bağımlılık {#2-minimal-external-dependencies}

Çekirdek paketlerin çalışma zamanı bağımlılıkları minimum düzeydedir:

- `@kysera/executor` sıfır çalışma zamanı bağımlılığına sahiptir (yalnızca eş bağımlılık olarak `kysely`)
- `@kysera/core`, `@kysera/executor` paketini bağımlılık olarak listeler ancak ondan yalnızca tipleri içe aktarır
- Diğer tüm çekirdek paketler yalnızca dahili Kysera paketlerine bağımlıdır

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

Bu şunları sağlar:

- Minimal güvenlik yüzeyi
- Geçişli bağımlılıklardan kaynaklanan şişkinliğin olmaması
- Kod yürütme üzerinde tam kontrol
- Tree-shake edilebilir dışa aktarımlar

### 3. Yalnızca ESM Mimarisi {#3-esm-only-architecture}

Kysera, modern ortamlar için yalnızca ESM (ESM-only) destekler:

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

Avantajları:

- Daha hızlı modül yükleme
- Daha iyi tree-shaking
- Deno ve Bun uyumluluğu
- CommonJS ek yükünün olmaması

### 4. TypeScript Katı (Strict) Modu {#4-typescript-strict-mode}

Tüm paketler en katı TypeScript yapılandırmasını kullanır:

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

## 3 Katmanlı Mimari {#3-layer-architecture}

Modern mimari, temel katman olarak **@kysera/executor**'ı içerir:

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

Düz çizgili yol sorgu yoludur: uygulamanız bir repository veya DAL sorgusu çağırır, executor kayıtlı eklentileri sorgu oluşturucuya uygular ve son SQL, Kysely üzerinden veritabanına karşı çalıştırılır. Diyagramın özetlediği ayrıntılar:

- **Eklentiler**, executor'a bir kez kaydedilir (`createExecutor(db, [...])`) ve o andan itibaren hangi veri erişim deseninin başlattığına bakılmaksızın her sorguyu yakalar.
- **@kysera/executor**, sıfır çalışma zamanı bağımlılığı ile ~8KB boyutundadır; `KyseraExecutor` tipi `Kysely<DB>` tipini genişlettiğinden bir Kysely örneğinin beklendiği her yere doğrudan bırakılabilir.
- **Yardımcı paketler** sorgu yolunun içinde değil, yığının yanında yer alır: `@kysera/core` (~8KB) desen ve eklenti paketlerinin çalışma zamanı bağımlılığıdır; `@kysera/infra`, `@kysera/debug` ve `@kysera/testing` ise isteğe bağlıdır ve başka hiçbir paket tarafından bağımlılık olarak kullanılmaz.

### Bağımlılık Akışı {#dependency-flow}

Oklar bir paketin bağımlı olduğu pakete doğru işaret eder:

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

İki kenar not edilmeyi hak ediyor: `@kysera/core`, `@kysera/executor` paketini bağımlılık olarak listeler ancak ondan yalnızca tipleri içe aktarır; bu nedenle çekirdek paket derlemelerine hiçbir executor kodu dahil edilmez. Ayrıca `@kysera/audit`, `@kysera/rls` ve `@kysera/timestamps` paketleri, repository genişletmeleri için `@kysera/repository` paketini ek olarak eş bağımlılık (peer dependency) şeklinde bildirir — `@kysera/soft-delete` paketinin ise buna ihtiyacı yoktur.

## Repository Fabrika Deseni {#repository-factory-pattern}

Fabrika deseni temiz bağımlılık enjeksiyonu (dependency injection) sağlar:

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

## Eklenti Mimarisi {#plugin-architecture}

Eklentiler, `@kysera/executor` temel katmanı üzerinden işlevselliği genişletir:

### Executor Üzerinden Eklenti Akışı {#plugin-flow-through-executor}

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

### 1. Sorgu Yakalayıcılar (Hem Repository Hem de DAL ile Çalışır) {#1-query-interceptors-work-with-both-repository--dal}

Sorguları yürütmeden önce executor aracılığıyla değiştirin:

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

### 2. Repository Genişletmeleri (Yalnızca Repository ile Çalışır) {#2-repository-extensions-work-with-repository-only}

Repository'lere yeni metotlar ekleyin:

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

## Performans Özellikleri {#performance-characteristics}

| Paket              | Boyut            | Ek Yük                         | Bağımlılıklar       |
| ------------------ | ---------------- | ------------------------------ | ------------------- |
| @kysera/core       | ~8KB             | Minimal                        | executor            |
| @kysera/executor   | ~8KB             | &lt;0.1ms (yakalayıcı yokken)  | 0                   |
|                    |                  | &lt;0.2ms (yakalayıcılarla)    | (kysely eş bağ.)    |
| @kysera/repository | ~22KB            | Sorgu başına &lt;0.3ms         | executor, dal, core |
| @kysera/dal        | ~4KB             | Sorgu başına &lt;0.2ms         | executor, core      |
| @kysera/infra      | ~12KB            | Sorgu başına &lt;0.2ms         | core                |
| @kysera/debug      | ~5KB             | Sorgu başına &lt;0.1ms         | core                |
| @kysera/testing    | ~6KB             | Yalnızca geliştirme            | core                |
| Eklentiler         | Her biri 4-12KB  | Sorgu başına &lt;0.1ms         | executor, core      |

### Kıyaslama Testleri (Benchmarks) {#benchmarks}

- İmleç sayfalama (Cursor pagination): 72K sorgu/saniye
- Hata ayıklama (Debug) eklentisi: bellek yönetimi ile 18K sorgu/saniye
- İmleç kodlama (Cursor encoding): 4-5M işlem/saniye
