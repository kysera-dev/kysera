---
title: "Giriş"
description: "Kysely için tip güvenli repository'ler, fonksiyonel sorgular ve eklentiler"
slug: "/tr/docs/introduction"
locale: "tr"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Tek bir Kysely yürütücüsünü paylaşarak doğrulanmış yazma işlemleri için repository'leri, okuma işlemleri içinse fonksiyonel sorguları kullanın.

## Kysera Nedir? {#what-is-kysera}

Kysera, [Kysely](https://kysely.dev) üzerine inşa edilmiştir. Tablo tiplerini tanımlar ve hangi repository'leri, sorguları ve eklentileri kullanacağınızı seçersiniz. Kysera; entity takibini, tembel yüklemeyi (lazy loading) ve transaction sınırlarını uygulamaya bırakır.

- **Birleşik Yürütme Katmanı** (`@kysera/executor`) - Tüm sorgu kalıplarında eklenti yakalaması (interception) için temel
- Doğrulamadan bağımsız tasarıma sahip **Repository Deseni** (Zod, Valibot, TypeBox veya yerel)
- Tip çıkarımlı sorgular ve bağlam tabanlı transaction'lar için **Fonksiyonel DAL**
- Soft delete, audit, timestamps ve RLS için paylaşılan sorgu yakalayıcıları ve repository'ye özgü uzantılar sunan **Eklenti Sistemi**
- İsteğe bağlı paketler olarak **Altyapı Yardımcı Araçları** (sağlık kontrolleri, yeniden deneme, devre kesici)
- Çekirdek paketlerde **Sıfır Harici Bağımlılık**
- Strict mod destekli **Tam TypeScript**
- **Çapraz Çalışma Zamanı Uyumluluğu** - Node.js >=22.0.0, Bun >=1.0.0, Deno (deneysel)

## Felsefe {#philosophy}

> "Minimal başla, ihtiyaç duydukça büyü, şeffaf kal."

### Temel İlkeler {#core-principles}

1. **Minimal Çekirdek, Her Şey İsteğe Bağlı**
   - Çekirdek yalnızca temel yardımcı araçları (~8KB) içerir: hatalar, sayfalama, tipler, günlükleyici (logger)
   - Altyapı (sağlık, yeniden deneme, kapatma) ayrı bir isteğe bağlı pakettir
   - Repository deseni isteğe bağlıdır
   - Tüm özellikler isteğe bağlı eklentilerdir
   - Tree-shakeable ESM mimarisi

2. **Örtük Yerine Açık**
   - Her işlem izlenebilir
   - Gizli bağlam yayılımı yoktur
   - Transaction sınırları nettir
   - Otomatik davranış yoktur

3. **Doğrulamadan Bağımsız Tasarım**
   - İstediğiniz doğrulama kütüphanesini kullanın: Zod, Valibot, TypeBox veya hiçbiri
   - Kütüphane bağımsızlığı için ValidationSchema adaptör arayüzü
   - Mevcut Zod şemalarıyla geriye dönük uyumlu

4. **İkili API Yaklaşımı**
   - **Repository Deseni**: Yapılandırılmış erişim için doğrulamalı CRUD işlemleri
   - **Fonksiyonel DAL**: Karmaşık işlemler için bağlam aktarımlı tip çıkarımlı sorgular

5. **Önce Üretim (Production-First) Tasarım**
   - @kysera/infra aracılığıyla sağlık kontrolleri (isteğe bağlı)
   - Zarif kapatma (graceful shutdown) desteği
   - Devre kesici (circuit breaker) ve yeniden deneme mantığı
   - Kapsamlı hata yönetimi

## Paketlere Genel Bakış {#package-overview}

### Çekirdek Paketler {#core-packages}

| Paket                                         | Açıklama                                         | Boyut |
| --------------------------------------------- | ------------------------------------------------ | ----- |
| [@kysera/core](/tr/docs/api/core)             | Hata yönetimi, sayfalama, tipler, günlükleyici   | ~8KB  |
| [@kysera/executor](/tr/docs/api/executor)     | Birleşik Yürütme Katmanı (eklenti temeli)        | ~9KB  |
| [@kysera/repository](/tr/docs/api/repository) | Doğrulama adaptörlü Repository deseni            | ~22KB |
| [@kysera/dal](/tr/docs/api/dal)               | Fonksiyonel Veri Erişim Katmanı (DAL)            | ~4KB  |

### Altyapı Paketleri (İsteğe Bağlı) {#infrastructure-packages-opt-in}

| Paket                                         | Açıklama                                                     | Boyut |
| --------------------------------------------- | ------------------------------------------------------------ | ----- |
| [@kysera/dialects](/tr/docs/api/dialects)     | Veritabanı adaptörleri ve şema incelemesi (introspection)    | ~22KB |
| [@kysera/infra](/tr/docs/api/infra)           | Sağlık kontrolleri, yeniden deneme, devre kesici, kapatma    | ~12KB |
| [@kysera/debug](/tr/docs/api/debug)           | Sorgu günlükleme, profilleme, SQL biçimlendirme              | ~5KB  |
| [@kysera/testing](/tr/docs/api/testing)       | Test araçları (transaction geri alma, factory'ler)           | ~6KB  |
| [@kysera/migrations](/tr/docs/api/migrations) | Dry-run destekli migration sistemi                           | ~14KB |

### Eklentiler {#plugins}

| Paket                                               | Açıklama                       | Boyut |
| --------------------------------------------------- | ------------------------------ | ----- |
| [@kysera/soft-delete](/tr/docs/plugins/soft-delete) | Soft delete eklentisi          | ~4KB  |
| [@kysera/audit](/tr/docs/plugins/audit)             | Denetim günlüğü eklentisi      | ~11KB |
| [@kysera/timestamps](/tr/docs/plugins/timestamps)   | Otomatik zaman damgası eklentisi | ~4KB  |
| [@kysera/rls](/tr/docs/plugins/rls)                 | Satır düzeyinde güvenlik eklentisi | ~53KB |

## Mimari {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## Hızlı Örnek {#quick-example}

### Eklentilerle Repository Deseni {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### Eklentilerle Fonksiyonel DAL {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## Gereksinimler {#requirements}

- **Çalışma Zamanı**: Node.js >=22.0.0, Bun >=1.0.0 veya Deno (deneysel)
- **TypeScript**: ^6.0.3 (en iyi tip çıkarımı için önerilir)
- **Kysely**: >=0.29.0 (peer dependency)
- **Repository doğrulaması** isteğe bağlıdır. Zod ^4.3.6, Valibot, TypeBox veya özel bir adaptör kullanın. `@kysera/migrations` için Zod ^4.3.6 gereklidir.
- **Modül Sistemi**: Yalnızca ESM (CommonJS yok)

## Veritabanı Desteği {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Sonraki Adımlar {#next-steps}

- [Başlarken](/tr/docs/getting-started) - Hızlı 5 dakikalık kurulum kılavuzu
- [Temel Kavramlar](/tr/docs/core-concepts/overview) - Mimariyi anlayın
- [API Referansı](/tr/docs/api/overview) - Tüm paketlere göz atın
- [CLI](/tr/docs/cli/overview) - Bir proje başlatın ve migration'ları çalıştırın
