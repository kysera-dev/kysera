---
title: "Geçiş Kılavuzu v0.7 → v0.8"
description: "Kysera v0.7 sürümünden v0.8 sürümüne yükseltme"
slug: "/tr/docs/guides/migration-v08"
locale: "tr"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Geçiş Kılavuzu: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Bu kılavuz, kullanımdan kaldırılmış API'leri temizleyen ve kod tabanı genelinde adlandırma kurallarını standartlaştıran **büyük bir temizlik sürümü** olan Kysera v0.7'den v0.8'e geçiş sürecini kapsar.

## Genel Bakış {#overview}

**Sürüm 0.8**, şu konulara odaklanan geriye dönük uyumsuz (breaking change) bir sürümdür:

- **Varsayılan Olarak Güvenli RLS** - Daha yüksek güvenlik için `requireContext` artık varsayılan olarak `true` değerini alır
- **Kullanımdan Kaldırılmış API'lerin Temizlenmesi** - v0.7'deki tüm kullanımdan kaldırılmış seçenekler ve tür takma adları artık kaldırılmıştır
- **Standartlaştırılmış Adlandırma** - Tüm paketlerde `Dialect` türünün tutarlı kullanımı
- **Daha Temiz API Yüzeyi** - Basitleştirilmiş içe aktarımlar ve daha az eski dışa aktarım

:::warning{title="Geriye Dönük Uyumsuz Değişiklikler"}
v0.8, v0.7'deki tüm kullanımdan kaldırılmış API'leri kaldırır. Kullanımdan kaldırılmış API'lerden henüz geçiş yapmadıysanız **önce v0.7 geçiş kılavuzunu inceleyin**, ardından v0.8'e yükseltmenizi tamamlamak için bu kılavuzu izleyin.
:::

## v0.8'deki Değişiklikler {#whats-changed-in-v08}

### 1. İmleç Kodlaması Artık Kriptoyu Geç Yüklüyor {#1-cursor-encoding-now-lazy-loads-crypto}

`paginateCursor` ve `paginateCursorSimple` içindeki imleç (cursor) kodlaması artık imleç güvenlik mekanizmasını geç yükler (lazy-load), böylece `node:crypto` yalnızca imleç imzalama veya şifreleme gerçekten kullanıldığında dahil edilir. Bu sayede imzalı imleçlere ihtiyaç duymayan tüketiciler için çalışma zamanları arası uyumluluk (Node.js, Bun, Deno) korunur.

Çağrı noktalarında herhangi bir değişiklik gerekmez: her iki sayfalama işlevi de zaten eşzamansızdı (async) ve imleçler `pagination.nextCursor` ve `cursor` seçeneği üzerinden opak dizeler olarak akmaya devam eder. (`encodeCursor`/`decodeCursor` dahili yardımcılardır — hiçbir zaman `@kysera/core` paketinin herkese açık dışa aktarımları olmamışlardır.)

### 2. İmleç Kriptosu Alt Yol Dışa Aktarımı Olarak Sunuluyor {#2-cursor-crypto-available-as-subpath-export}

İmleç imzalama ve şifreleme işlevleri, ihtiyaç duymayan tüketiciler için `node:crypto` modülünü dahil etmekten kaçınmak amacıyla artık özel bir alt yol dışa aktarımı (subpath export) üzerinden sunulmaktadır:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

`CursorSecurityOptions` türü ana `@kysera/core` giriş noktasından yeniden dışa aktarılmaya devam etmektedir.

### 3. RLS Eklentisi: `requireContext` Artık Varsayılan Olarak `true` {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Etki:** Bu bir güvenlik iyileştirmesidir.

RLS eklentisi artık daha iyi güvenlik sağlamak için varsayılan olarak bağlam zorunluluğu uygular. Daha önce, RLS bağlamı olmayan sorgular filtrelenmeden çalışıyordu ve bu durum çok kiracılı (multi-tenant) uygulamalarda kazara veri sızıntılarına yol açabiliyordu.

**Etki:** Uygulamanızda RLS bağlamı olmadan çalışan kod yolları (ör. arka plan işleri, sistem işlemleri) varsa şunlardan birini yapmalısınız:
- Bunları `rlsContext.asSystemAsync()` içine sarın (önerilen)
- Veya eklenti seçeneklerinde `requireContext: false` ayarını açıkça belirtin

### 4. RLS Eklentisi: `skipTables` Seçeneği Kaldırıldı {#4-rls-plugin-skiptables-option-removed}

RLS eklentisindeki kullanımdan kaldırılmış `skipTables` seçeneği tamamen kaldırıldı. Bu seçenek v0.7.x sürümünde daha açıklayıcı olan `excludeTables` seçeneği lehine kullanımdan kaldırılmıştı.

**Etki:** Hâlâ `skipTables` kullanıyorsanız kodunuz v0.8'de hata verecektir.

### 5. `DatabaseDialect` Tür Takma Adı Kaldırıldı {#5-databasedialect-type-alias-removed}

`DatabaseDialect` tür takma adı birden fazla paketten kaldırıldı:
- `@kysera/dialects`
- `@kysera/testing`
- Bunu yeniden dışa aktaran diğer paketler

**Etki:** `Dialect` yerine `DatabaseDialect` içe aktarıyorsanız TypeScript hata bildirecektir.

### 6. Daha Temiz Paket Dışa Aktarımları {#6-cleaner-package-exports}

v0.8, eski yeniden dışa aktarımları kaldırır ve tüm paketlerde herkese açık API yüzeyini standartlaştırır.

**Etki:** Belgelenmemiş veya dahili bazı içe aktarımlar artık çalışmayabilir.

## Geriye Dönük Uyumsuz Değişiklikler {#breaking-changes}

:::danger{title="Gerekli Eylem"}
v0.7'deki tüm kullanımdan kaldırılmış API'ler kaldırıldı. v0.8'e yükseltmeden önce kodunuzu güncellemelisiniz.
:::

### 3. RLS Eklentisi: `requireContext` Artık Varsayılan Olarak `true` {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Ne Değişti:**
`requireContext` seçeneği artık `false` yerine varsayılan olarak `true` değerini alır. Bu, kazara veri sızıntılarını önleyen bir güvenlik iyileştirmesidir.

**Öncesi (v0.7.x - izin verici varsayılan):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Sonrası (v0.8.0 - güvenli varsayılan):**
```typescript
const postRepo = orm.createRepository(createPostRepository)

// Option 1: Always run within RLS context (recommended)
await rlsContext.runAsync(userContext, async () => {
  await postRepo.findAll() // ✅ Properly filtered
})

// Option 2: Use system context for privileged operations
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // ✅ Explicit bypass
})

// Option 3: Opt out of secure defaults (not recommended)
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,       // Restore old behavior
    allowUnfilteredQueries: true // Allow unfiltered access
  })
])
```

**Geçiş Adımları:**
1. RLS bağlamı ayarlamayan kod yollarını belirleyin (arka plan işleri, cron görevleri, sistem işlemleri)
2. Açık yetkili erişim için bunları `rlsContext.asSystemAsync()` içine sarın
3. Veya eski davranışa ihtiyacınız varsa `requireContext: false` ayarlayın (önerilmez)

### 4. RLS Eklentisi: `skipTables` Kaldırıldı {#4-rls-plugin-skiptables-removed}

**Ne Değişti:**
`skipTables` seçeneği artık RLS eklentisi yapılandırmasında mevcut değildir.

**Öncesi (v0.7.x, kullanımdan kaldırma uyarısı ile):**
<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'audit_trail']  // ❌ Removed in v0.8
  })
])
```

**Sonrası (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Geçiş Adımları:**
1. Kod tabanınızdaki tüm `skipTables` kullanımlarını bulun
2. `excludeTables` olarak yeniden adlandırın (işlevsellik aynıdır)
3. Başka bir değişiklik gerekmez - seçenekler aynı şekilde çalışır

**Arama Kalıbı:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. `DatabaseDialect` Tür Takma Adı Kaldırıldı {#5-databasedialect-type-alias-removed-1}

**Ne Değişti:**
`DatabaseDialect` tür takma adı kaldırıldı. Bunun yerine `@kysera/core` paketinden `Dialect` türünü kullanın.

**Öncesi (v0.7.x, kullanımdan kaldırma bildirimi ile):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Sonrası (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { Dialect } from '@kysera/core'  // ✅ Use this instead

// Or use the re-exported version for convenience
import { Dialect } from '@kysera/dialects'  // ✅ Re-exported from @kysera/core
import { Dialect } from '@kysera/testing'   // ✅ Re-exported from @kysera/core

function query(dialect: Dialect) {
  // ...
}
```

**Geçiş Adımları:**
1. Tüm `DatabaseDialect` içe aktarımlarını bulun
2. Aynı paketten `Dialect` ile değiştirin (artık `@kysera/core` üzerinden yeniden dışa aktarılır)
3. Veya tercih ederseniz doğrudan `@kysera/core` paketinden içe aktarın

**TypeScript Geçiş Kalıbı:**
```typescript
// Use TypeScript's rename feature in VS Code:
// 1. Place cursor on "DatabaseDialect"
// 2. Press F2 (Rename Symbol)
// 3. Type "Dialect"
// 4. Press Enter

// Or use find-and-replace:
// Find:    import { DatabaseDialect } from
// Replace: import { Dialect } from
```

**Arama Kalıbı:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Geçiş Adımları {#migration-steps}

### Adım 1: v0.7 Kullanımdan Kaldırmalarını Gözden Geçirin {#step-1-review-v07-deprecations}

v0.8'e yükseltmeden önce tüm v0.7 kullanımdan kaldırmalarından geçiş yaptığınızdan emin olun:

**Kullanımdan kaldırılmış API'leri kontrol edin:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Herhangi bir eşleşme bulursanız yukarıdaki **Geriye Dönük Uyumsuz Değişiklikler** bölümündeki geçiş adımlarını izleyin.

### Adım 2: Bağımlılıkları Güncelleyin {#step-2-update-dependencies}

Tüm Kysera paketlerini v0.8.x sürümüne güncelleyin:

```bash
# Update all packages
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5
```

**Eş Bağımlılıklar (Peer Dependencies):**
Eş bağımlılıkların güncel olduğundan emin olun:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Adım 3: RLS Eklentisi Yapılandırmasını Güncelleyin {#step-3-update-rls-plugin-configuration}

Tüm `skipTables` seçeneklerini `excludeTables` ile değiştirin:

**Öncesi (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'migrations', 'audit_trail']  // ❌ Old option
  })
])
```

**Sonrası (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'migrations', 'audit_trail']  // ✅ New option
  })
])
```

**Otomatik Geçiş:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Adım 4: Tür İçe Aktarımlarını Güncelleyin {#step-4-update-type-imports}

`DatabaseDialect` yerine `Dialect` kullanın:

**Öncesi (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'
import type { DatabaseDialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: DatabaseDialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Sonrası (v0.8.0):**
```typescript
import { Dialect } from '@kysera/dialects'
import type { Dialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Veya doğrudan @kysera/core paketinden içe aktarın:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Otomatik Geçiş:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Adım 5: Tür Denetimini Çalıştırın {#step-5-run-type-checking}

İçe aktarımları ve seçenekleri güncelledikten sonra tür hatası olmadığını doğrulayın:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Yaygın Tür Hataları:**

1. **Eksik excludeTables:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Çözüm:** `skipTables` yerine `excludeTables` kullanın

2. **Bilinmeyen tür DatabaseDialect:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Çözüm:** Bunun yerine `Dialect` içe aktarın

### Adım 6: Testleri Güncelleyin {#step-6-update-tests}

Testleriniz kullanımdan kaldırılmış API'lere başvuruyorsa bunları güncelleyin:

**Öncesi (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { DatabaseDialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: DatabaseDialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        skipTables: ['system_logs']  // ❌ Old option
      })
    ])

    // Test code...
  })
})
```

**Sonrası (v0.8.0):**
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { Dialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: Dialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        excludeTables: ['system_logs']  // ✅ New option
      })
    ])

    // Test code...
  })
})
```

### Adım 7: Tam Test Paketini Çalıştırın {#step-7-run-full-test-suite}

v0.8 ile tüm testlerin geçtiğini doğrulayın:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Adım 8: Dokümantasyonu Güncelleyin (Varsa) {#step-8-update-documentation-if-applicable}

Dahili dokümantasyon veya kod örnekleri tutuyorsanız:

1. Tüm `skipTables` referanslarını → `excludeTables` olarak güncelleyin
2. Tüm `DatabaseDialect` referanslarını → `Dialect` olarak güncelleyin
3. Örneklerdeki sürüm numaralarını v0.8.x olarak güncelleyin

## Eksiksiz Geçiş Örneği {#complete-migration-example}

Tüm değişiklikleri bir arada gösteren eksiksiz bir örnek:

**Öncesi (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { DatabaseDialect } from '@kysera/dialects'  // ❌ Old type
import type { RLSSchema } from '@kysera/rls'

const dialect: DatabaseDialect = 'postgres'  // ❌ Old type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      skipTables: ['migrations', 'system_logs']  // ❌ Old option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

**Sonrası (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Dialect } from '@kysera/dialects'  // ✅ New type
import type { RLSSchema } from '@kysera/rls'

const dialect: Dialect = 'postgres'  // ✅ New type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      excludeTables: ['migrations', 'system_logs']  // ✅ New option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

## Geriye Dönük Uyumsuz Değişiklikler Özeti {#breaking-changes-summary}

v0.8.0 sürümündeki geriye dönük uyumsuz değişikliklerin tam listesi:

### @kysera/core {#kyseracore}

| Değişiklik                         | Önceki Davranış              | Yeni Davranış                                       |
| ---------------------------------- | ---------------------------- | --------------------------------------------------- |
| Dahili imleç kodlaması             | Kripto hemen yükleniyordu    | Kriptoyu geç yükler (herkese açık API değişikliği yok) |
| İmleç kriptosu alt yolu            | Mevcut değildi               | `@kysera/core/cursor-crypto` üzerinden kullanılabilir |

### @kysera/rls {#kyserarls}

| Değişiklik                       | Önceki Davranış           | Yeni Davranış                                     |
| -------------------------------- | ------------------------- | ------------------------------------------------- |
| `requireContext` varsayılanı     | `false` (izin verici)     | `true` (varsayılan olarak güvenli)                |
| `skipTables` seçeneği            | Kullanımdan kaldırılmış ama mevcut | **Kaldırıldı** - `excludeTables` kullanın |

### Tür Takma Adları {#type-aliases}

| Kaldırılan Tür      | Yeni Karşılığı | Paket                |
| ------------------- | -------------- | -------------------- |
| `DatabaseDialect`   | `Dialect`      | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`      | `@kysera/testing`    |

**Not:** `Dialect`, `@kysera/core` paketinden dışa aktarılır ve kolaylık sağlamak amacıyla `@kysera/dialects` ile `@kysera/testing` tarafından yeniden dışa aktarılır.

## Sorun Giderme {#troubleshooting}

### Sorun: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**Tam Hata:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Neden:** v0.8.0 sürümüne (varsayılanı `requireContext: true` olan) yükselttikten sonra RLS bağlamı olmadan sorgu çalıştırılması.

**Çözümler:**

```typescript
const postRepo = orm.createRepository(createPostRepository)

// Solution 1: Wrap in RLS context (for user operations)
await rlsContext.runAsync(
  { auth: { userId: user.id, tenantId: user.tenantId, roles: user.roles }, timestamp: new Date() },
  async () => {
    await postRepo.findAll()
  }
)

// Solution 2: Use system context (for background jobs)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll()
})

// Solution 3: Opt out of secure defaults (not recommended)
rlsPlugin({
  schema: rlsSchema,
  requireContext: false,
  allowUnfilteredQueries: true
})
```

### Sorun: "Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**Tam Hata:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Neden:** Kaldırılan `skipTables` seçeneğinin kullanılması.

**Çözüm:** `excludeTables` ile değiştirin:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Sorun: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**Tam Hata:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Neden:** Kaldırılan `DatabaseDialect` türünün içe aktarılması.

**Çözüm:** Bunun yerine `Dialect` içe aktarın:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Sorun: Yükseltme Sonrası Derleme Başarısız Oluyor {#issue-build-fails-after-upgrade}

**Neden:** Güncel olmayan tür tanımları veya önbelleğe alınmış derlemeler.

**Çözüm:** Önbellekleri temizleyin ve yeniden derleyin:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```

### Sorun: Geçiş Sonrası Testler Başarısız Oluyor {#issue-tests-fail-after-migration}

**Neden:** Test yardımcılarının veya mock nesnelerinin kullanımdan kaldırılmış API'leri kullanması.

**Çözüm:** Test dosyalarında kullanımdan kaldırılmış API'leri arayın:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Ardından yukarıdaki geçiş adımlarına göre güncelleyin.

### Sorun: Üçüncü Taraf Eklentiler Çalışmıyor {#issue-third-party-plugins-dont-work}

**Neden:** Üçüncü taraf eklentiler hâlâ kullanımdan kaldırılmış API'leri kullanıyor olabilir.

**Çözüm:**
1. Eklentinin v0.8 uyumlu bir sürümü olup olmadığını kontrol edin
2. v0.8 güncellemesi için eklenti yazarıyla iletişime geçin
3. Eklentinin bakımı yapılmıyorsa çatallayıp (fork) güncellemeyi değerlendirin

**Geçici Çözüm:**
Eklentiler güncellenene kadar v0.7.x sürümünde kalın veya resmi Kysera eklentilerine geçin.
## Geçiş Kontrol Listesi {#migration-checklist}

Geçişin eksiksiz tamamlandığından emin olmak için bu kontrol listesini kullanın:

- [ ] **package.json dosyasını güncelleyin** - Tüm Kysera paketleri ^0.8.0 sürümüne yükseltildi
- [ ] **RLS bağlamını yönetin** - Tüm sorguların `rlsContext.runAsync()` içinde çalıştığından emin olun veya sistem işlemleri için `asSystemAsync()` kullanın
- [ ] **skipTables kullanımını değiştirin** - Tüm kullanımlar `excludeTables` ile değiştirildi
- [ ] **DatabaseDialect kullanımını değiştirin** - Tüm kullanımlar `Dialect` ile değiştirildi
- [ ] **İçe aktarmaları güncelleyin** - `Dialect` türünü doğru paketten içe aktarın
- [ ] **Tür denetimini çalıştırın** - TypeScript hatası yok
- [ ] **Testleri güncelleyin** - Tüm test dosyaları geçirildi (testlerde RLSContextError hatalarını kontrol edin)
- [ ] **Test paketini çalıştırın** - Tüm testler geçiyor
- [ ] **Dokümantasyonu güncelleyin** - Kurum içi dokümantasyon güncellendi (varsa)
- [ ] **Değişiklik günlüğünü inceleyin** - Pakete özgü değişiklikleri kontrol edin

## Otomatik Geçiş Betiği {#automated-migration-script}

Geçiş sürecinin büyük bölümünü otomatikleştirmek için bu bash betiğini kullanın:

```bash
#!/bin/bash

# kysera-v08-migrate.sh - Automated migration to v0.8.0

echo "🔄 Migrating to Kysera v0.8.0..."

# 1. Replace skipTables with excludeTables
echo "📝 Replacing skipTables with excludeTables..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +

# 2. Replace DatabaseDialect with Dialect
echo "📝 Replacing DatabaseDialect with Dialect..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +

# 3. Update package.json
echo "📦 Updating dependencies..."
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5

# 4. Clear cache and rebuild
echo "🧹 Clearing cache..."
turbo daemon clean
rm -rf node_modules/.cache

# 5. Run type checking
echo "🔍 Running type check..."
pnpm typecheck

# 6. Run tests
echo "🧪 Running tests..."
pnpm test

echo "✅ Migration complete!"
echo ""
echo "⚠️  Please review the changes and verify all tests pass."
echo "📚 See migration guide: https://kysera.dev/docs/guides/migration-v08"
```

**Kullanım:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Not:** Değişiklikleri commit etmeden önce otomatik olarak yapılan düzenlemeleri her zaman gözden geçirin!

## Sonraki Adımlar {#next-steps}

v0.8 sürümüne geçişi başarıyla tamamladıktan sonra:

1. **Değişiklik Günlüğünü İnceleyin:** [v0.8.0 Sürüm Notları](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **CI/CD Yapılandırmasını Güncelleyin:** Dağıtım hatlarının v0.8.x kullandığından emin olun
3. **Sorunları İzleyin:** Üretim ortamında uç durumları takip edin
4. **Bir sonraki yükseltmeyi planlayın:** v0.9 kullanılabilir durumda — bkz. [Geçiş Kılavuzu v0.8 → v0.9](/tr/docs/guides/migration-v09)

## Yardım Alma {#getting-help}

Geçiş sırasında sorunlarla karşılaşırsanız:

- **Dokümantasyon:** [API Referansı](/tr/docs/api/overview) sayfasını inceleyin
- **GitHub Issues:** [Hata bildirin veya soru sorun](https://github.com/kysera-dev/kysera/issues)

## Ayrıca Bakınız {#see-also}

- [Geçiş Kılavuzu v0.6 → v0.7](/tr/docs/guides/migration-v07) - Önceki geçiş kılavuzu
- [RLS Eklentisi](/tr/docs/plugins/rls) - Satır Düzeyinde Güvenlik (Row-Level Security) dokümantasyonu
- [Dialects API](/tr/docs/api/dialects) - Veritabanı diyalekti desteği
- [Test Kılavuzu](/tr/docs/guides/testing) - Test yazma en iyi uygulamaları
- [En İyi Uygulamalar](/tr/docs/guides/best-practices) - Üretim ortamı desenleri
- [Değişiklik Günlüğü](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - Tam değişiklik günlüğü
