---
title: "Zaman Damgaları"
description: "Kysera için otomatik zaman damgası yönetimi eklentisi"
slug: "/tr/docs/plugins/timestamps"
locale: "tr"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Zaman Damgaları Eklentisi {#timestamps-plugin}

Varlıklarınızdaki `created_at` ve `updated_at` zaman damgalarını otomatik olarak yönetin. Bu bir **repository düzeyinde eklentidir**: `extendRepository()` aracılığıyla repository yazma yöntemlerini sarmalayarak çalışır ve sorgu yakalayıcısı (query interceptor) içermez — doğrudan executor üzerinden veya DAL sorguları aracılığıyla yapılan yazma işlemlerine zaman damgası **eklenmez**.

## Kurulum {#installation}

```bash
npm install @kysera/timestamps
```

## Temel Kullanım {#basic-usage}

### Repository Deseni ile {#with-repository-pattern}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

### Executor ve DAL Yazma İşlemlerine Zaman Damgası Eklenmez {#executor-and-dal-writes-are-not-timestamped}

Eklentinin `interceptQuery` kancası yoktur — yalnızca repository'leri genişletir. Doğrudan executor üzerinde (veya bir DAL sorgusundan) çalıştırılan bir ekleme işlemi değişmeden geçer:

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

Otomatik zaman damgaları elde etmek için yazma işlemlerini bir repository üzerinden yönlendirin:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Executor/DAL yazma işlemleri için sütunları kendiniz ayarlayın veya veritabanı varsayılanlarına (`DEFAULT CURRENT_TIMESTAMP`) güvenin.

## Yapılandırma {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### Birincil Anahtar Sütunu Desteği {#primary-key-column-support}

Kimlik tabanlı filtreleme kullanan tüm yöntemler `primaryKeyColumn` yapılandırma seçeneğine uyar:

| Yöntem            | `primaryKeyColumn` Kullanıyor mu? | Notlar                                              |
| ----------------- | --------------------------------- | --------------------------------------------------- |
| `create()`        | Yok                               | Kimlik tabanlı filtreleme yok                       |
| `update()`        | Yok                               | Kimlik tabanlı filtreleme yok                       |
| `touch(id)`       | ✅ Evet                           | Yapılandırılan birincil anahtarı kullanır           |
| `updateMany(ids)` | ✅ Evet                           | Yapılandırılan birincil anahtarı kullanır           |
| `touchMany(ids)`  | ✅ Evet                           | Yapılandırılan birincil anahtarı kullanır           |
| `createMany()`    | ✅ MySQL/MSSQL üzerinde           | Geri dönüş mekanizması eklenen satırları birincil anahtarla getirir |

:::tip{title="UUID Birincil Anahtarları"}
UUID veya özel birincil anahtarlara sahip tablolar için `primaryKeyColumn` seçeneğini yapılandırın:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Yapılandırma Örnekleri {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## Eklenen Yöntemler {#added-methods}

Aşağıdaki yöntemlerin yanı sıra eklenti, temel repository'nin `create()`, `update()`, `bulkCreate()` ve `bulkUpdate()` yöntemlerini (mevcut olduklarında) şeffaf bir şekilde sarmalar; böylece tekil satır ve toplu yazma işlemlerinin tümü aynı zaman damgası enjeksiyonunu alır — ayrı bir çağrı gerekmez.

### Tarih Aralığı Sorguları {#date-range-queries}

| Yöntem                           | Açıklama                            |
| -------------------------------- | ----------------------------------- |
| `findCreatedAfter(date)`         | Tarihten sonra oluşturulan kayıtlar |
| `findCreatedBefore(date)`        | Tarihten önce oluşturulan kayıtlar  |
| `findCreatedBetween(start, end)` | Aralıkta oluşturulan kayıtlar       |
| `findUpdatedAfter(date)`         | Tarihten sonra güncellenen kayıtlar |

### Son Kayıtlar {#recent-records}

| Yöntem                        | Açıklama                                        |
| ----------------------------- | ----------------------------------------------- |
| `findRecentlyCreated(limit?)` | En son oluşturulanlar (varsayılan: 10)          |
| `findRecentlyUpdated(limit?)` | En son güncellenenler (varsayılan: 10)          |

### Toplu İşlemler {#batch-operations}

| Yöntem                   | Açıklama                           | Dönüş Değeri |
| ------------------------ | ---------------------------------- | ------------ |
| `createMany(inputs)`     | Otomatik zaman damgalarıyla oluştur | `T[]`        |
| `updateMany(ids, input)` | Otomatik zaman damgalarıyla güncelle | `T[]`        |
| `touchMany(ids)`         | Yalnızca zaman damgalarını güncelle | `void`       |

### Yardımcı Yöntemler {#utilities}

| Yöntem                              | Açıklama                            | Dönüş Değeri                               |
| ----------------------------------- | ----------------------------------- | ------------------------------------------ |
| `touch(id)`                         | Yalnızca `updated_at` değerini güncelle | `void`                                     |
| `createWithoutTimestamps(input)`    | Eklentiyi atlayarak oluştur         | `T`                                        |
| `updateWithoutTimestamp(id, input)` | Eklentiyi atlayarak güncelle        | `T`                                        |
| `getTimestampColumns()`             | Sütun adlarını al                   | `{ createdAt: string; updatedAt: string }` |

## Kullanım Örnekleri {#usage-examples}

### Son Kayıtlar {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Tarih Aralığı Sorguları {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (Son Etkinlik Takibi) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Toplu İşlemler {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Zaman Damgalarını Atlama {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## Veritabanı Uyumluluğu {#database-compatibility}

Zaman damgaları eklentisi, INSERT işlemlerinden sonra kayıtların nasıl döndürüldüğüne dair veritabanına özgü farklılıkları ele alır:

### RETURNING İfadesi Desteği {#returning-clause-support}

| Veritabanı | RETURNING Desteği | Davranış                                                         |
| ---------- | ----------------- | ---------------------------------------------------------------- |
| PostgreSQL | ✅ Tam destek      | Tek `INSERT ... RETURNING *`                                     |
| SQLite     | ✅ 3.35+           | Tek `INSERT ... RETURNING *`                                     |
| MySQL      | ❌ Desteklenmiyor  | Satır başına ekle-sonra-getir geri dönüş mekanizması              |
| MSSQL      | ❌ Kullanılmıyor   | Satır başına ekle-sonra-getir geri dönüş mekanizması (eklenti OUTPUT ifadesini kullanmaz) |

### Geri Dönüş Mekanizması Nasıl Çalışır {#how-the-fallback-works}

`RETURNING` desteği olmayan lehçelerde (MySQL, MSSQL), `createMany()` satırları **teker teker** eklemeye ve eklenen her satırı birincil anahtarla geri getirmeye yönelir:

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**Performans etkileri:**
- MySQL/MSSQL: `createMany()` satır başına 2 sorgu çalıştırır (ekleme + getirme) — N satır için 2N gidiş-dönüş (round trip)
- PostgreSQL/SQLite: `createMany()` tek bir `RETURNING` içeren toplu INSERT işlemidir
- Yüksek hacimli MySQL/MSSQL senaryolarında zaman damgaları için veritabanı varsayılanlarını kullanmayı düşünün

## Veritabanı Şeması {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## Performans {#performance}

Zaman damgaları eklentisi çok az ek yük ekler:

| İşlem                            | Ek Yük                                                  |
| -------------------------------- | ------------------------------------------------------- |
| create                           | +0.1ms                                                  |
| update                           | +0.1ms                                                  |
| findRecentlyCreated              | +0.2ms                                                  |
| createMany (PostgreSQL/SQLite)   | RETURNING ile tek toplu INSERT                          |
| createMany (MySQL/MSSQL)         | Satır başına 2 sorgu (ekleme + birincil anahtarla getirme) |

## Şema Doğrulaması (İsteğe Bağlı) {#schema-validation-optional}

Eklentinin yapılandırması `/schema` alt yolu üzerinden Zod ile doğrulanabilir:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
Ana `@kysera/timestamps` paketi Zod kurulu olmadan da çalışır. Yalnızca çalışma zamanı doğrulamasına ihtiyacınız varsa `/schema` üzerinden içe aktarın.
:::

## En İyi Uygulamalar {#best-practices}

### 1. Zaman Damgası Sütunlarını İndeksleyin {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Etkinlik Takibi İçin Kullanın {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Diğer Eklentilerle Birleştirin {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## Ayrıca Bakınız {#see-also}

- [@kysera/timestamps API Referansı](/tr/docs/api/timestamps)
- [Denetim (Audit) Eklentisi Rehberi](/tr/docs/plugins/audit)
