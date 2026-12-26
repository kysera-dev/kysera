---
title: "Örneklere Genel Bakış"
description: "Üretime hazır örnek uygulamalar"
slug: "/tr/docs/examples/overview"
locale: "tr"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Örnekler {#examples}

Kysera desenlerini gösteren üretime hazır örnek uygulamalar.

:::info{title="Dokümantasyon ve Kaynak Kod Karşılaştırması"}
Bu dokümantasyon, eklentiler dahil tam Kysera API'sini kullanan **önerilen üretim desenlerini** gösterir. `/examples/` dizinindeki gerçek örnek uygulamalar **basitleştirilmiş gösterimlerdir** ve burada gösterilen tüm özellikleri kullanmayabilir. Üretim uygulamaları geliştirirken bu dokümanları bir rehber olarak kullanın.
:::

## Mevcut Örnekler {#available-examples}

### [Blog Uygulaması](/tr/docs/examples/blog-app) {#blog-application}

Temel Kysera özelliklerini gösteren başlangıç seviyesi örnek.

**Özellikler:**

- Zod doğrulamalı repository deseni
- Geri yükleme (restore) destekli soft delete
- Sayfalama (offset ve cursor)
- Sistem durumu kontrolü (health checks) entegrasyonu
- Transaction yönetimi

**En uygun kullanım:** Temelleri öğrenme, basit CRUD uygulamaları.

### [E-Ticaret Uygulaması](/tr/docs/examples/e-commerce) {#e-commerce-application}

Üretim e-ticaret sistemleri için gelişmiş desenler.

**Özellikler:**

- Karmaşık ACID transaction'ları
- Kilitleme (locking) ile envanter yönetimi
- Alışveriş sepeti işlemleri
- Sipariş yaşam döngüsü (durum makinesi)
- Stok doğrulama

**En uygun kullanım:** Transaction'ları ve karmaşık iş mantığını anlama.

### [Çok Kiracılı SaaS](/tr/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Kurumsal çok kiracılı (multi-tenant) mimari desenleri.

**Özellikler:**

- Kiracı izolasyonu (ayırıcı sütun / discriminator column)
- Otomatik kiracı filtreleme
- İstek kapsamlı bağlam (request-scoped context)
- Kiracılar arası koruma
- Kiracı başına denetim günlüğü (audit logging)

**En uygun kullanım:** SaaS uygulamaları, kurumsal sistemler.

## Öğrenme Yolu {#learning-path}

1. **Blog Uygulaması ile Başlayın** - Repository desenini, doğrulamayı ve temel CRUD işlemlerini öğrenin
2. **E-Ticaret Uygulamasına Geçin** - Transaction'ları, durum makinelerini ve kilitlemeyi kavrayın
3. **Çok Kiracılı Mimariyi Keşfedin** - Kiracı izolasyonu, RLS ve bağlam yönetiminde uzmanlaşın

## Ortak Desenler {#common-patterns}

### Repository Factory {#repository-factory}

Tüm örnekler elle yazılmış repository factory desenini kullanır:

```typescript example
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'
import { z } from 'zod'

// Validation schemas
export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Repository factory function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number) {
      // ... implementation
    },
    async create(input: unknown) {
      const validated = CreateUserSchema.parse(input)
      // ... implementation
    }
    // ... other methods
  }
}
```

### Transaction Kullanımı {#transaction-usage}

```typescript
await db.transaction().execute(async trx => {
  // Create repositories with transaction executor
  const userRepo = createUserRepository(trx)
  const postRepo = createPostRepository(trx)

  const user = await userRepo.create({
    email: 'user@example.com',
    name: 'John Doe'
  })

  await postRepo.create({
    user_id: user.id,
    title: 'My First Post',
    content: 'Hello World'
  })

  // Both succeed or both fail
})
```

### Doğrulama Stratejisi {#validation-strategy}

```typescript standalone
import { z } from 'zod'
import type { Generated, Selectable } from 'kysely'

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
type Input = z.infer<typeof CreateUserSchema>
type UsersTable = Input & { id: Generated<number>; created_at: Generated<Date> }
type User = Input & { id: number; createdAt: Date }

// Row mapper for domain types
const mapUserRow = (row: Selectable<UsersTable>): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  createdAt: row.created_at
})
```

## Örnekleri Çalıştırma {#running-examples}

```bash
# Clone repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera

# Install dependencies
pnpm install

# Navigate to example
cd examples/blog-app

# Set up database
createdb blog_example
cp .env.example .env

# Run migrations
pnpm migrate

# Start example
pnpm dev
```
