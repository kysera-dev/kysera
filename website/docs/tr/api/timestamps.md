---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Otomatik zaman damgaları eklentisi API referansı"
slug: "/tr/docs/api/timestamps"
locale: "tr"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Kysera için otomatik zaman damgası yönetimi eklentisi — Varlıklarınızda `created_at` ve `updated_at` zaman damgalarını otomatik olarak yönetin.

## Kurulum {#installation}

```bash
npm install @kysera/timestamps
```

## Genel Bakış {#overview}

| Metrik                | Değer                                                                             |
| --------------------- | --------------------------------------------------------------------------------- |
| **Paket Boyutu**      | ~4 KB (küçültülmüş)                                                               |
| **Bağımlılıklar**     | @kysera/core                                                                      |
| **Eş Bağımlılıklar**  | @kysera/executor, kysely >=0.29.0, @kysera/repository (isteğe bağlı), zod (isteğe bağlı) |

## Dışa Aktarımlar {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

Bir zaman damgaları eklenti örneği oluşturur.

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Yapılandırma Örnekleri {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## Repository Metotları {#repository-methods}

Bir repository zaman damgaları eklentisiyle genişletildiğinde aşağıdaki metotlar eklenir:

### TimestampMethods Arayüzü {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### Tarih Aralığı Sorguları {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Belirli bir tarihten sonra oluşturulan kayıtları bulur.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Parametreler:**

- `date` - Date nesnesi veya ISO dizesi

**Örnek:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Belirli bir tarihten önce oluşturulan kayıtları bulur.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Örnek:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Belirli bir tarih aralığında oluşturulan kayıtları bulur.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Örnek:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Belirli bir tarihten sonra güncellenen kayıtları bulur.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Örnek:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Son Kayıtlar {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

En son oluşturulan kayıtları getirir.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Parametreler:**

- `limit` - Maksimum kayıt sayısı (varsayılan: 10)

**Örnek:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

En son güncellenen kayıtları getirir.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Örnek:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Toplu İşlemler {#batch-operations}

:::info{title="bulkCreate / bulkUpdate da sarmalanır"}
Temel repository `bulkCreate()` ve `bulkUpdate()` sağladığında, eklenti bunları da geçersiz kılar — toplu yazma işlemleri herhangi bir ek çağrıya gerek kalmadan tek satırlı işlemlerle aynı zaman damgalarını alır.
:::

#### createMany {#createmany}

Otomatik zaman damgalarıyla birden fazla kayıt oluşturur.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Örnek:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Otomatik `updated_at` ile birden fazla kaydı günceller. WHERE yan tümcesi için yapılandırılmış `primaryKeyColumn` değerini kullanır.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Dönüş Değeri:** Güncellenen kayıtların dizisi.

**Örnek:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Birden fazla kayıt için yalnızca zaman damgalarını günceller. WHERE yan tümcesi için yapılandırılmış `primaryKeyColumn` değerini kullanır.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Örnek:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Yardımcı Araçlar {#utilities}

#### touch {#touch}

Bir kayıt için yalnızca `updated_at` zaman damgasını günceller. WHERE yan tümcesi için yapılandırılmış `primaryKeyColumn` değerini kullanır.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Parametreler:**

- `id` - Kaydın birincil anahtarı (sayısal)

**Dönüş Değeri:** void (kaydı yerinde günceller)

**Örnek:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Otomatik zaman damgası ayarlamasını atlayarak bir kayıt oluşturur.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Örnek:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

`updated_at` değerini değiştirmeden bir kaydı günceller.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Örnek:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Yapılandırılmış sütun adlarını getirir.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Örnek:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Otomatik Zaman Damgası Ayarlama {#automatic-timestamp-setting}

### Oluşturma Sırasında {#on-create}

Eklenti, kayıt eklerken `created_at` değerini otomatik olarak ayarlar:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### Güncelleme Sırasında {#on-update}

Eklenti, kayıtları güncellerken `updated_at` değerini otomatik olarak ayarlar:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Nasıl Çalışır {#how-it-works}

Eklentinin **sorgu kesicisi (query interceptor) yoktur** — tamamen `extendRepository()` kancası üzerinden çalışır. Bir repository oluşturulduğunda eklenti, yazma metotlarını geçersiz kılar; böylece orijinal metot çalışmadan önce zaman damgaları giriş verilerine enjekte edilir:

- `create()`, `createMany()` ve `bulkCreate()`, `created_at` değerini (ve `setUpdatedAtOnInsert` true olduğunda `updated_at` değerini) ayarlar
- `update()`, `updateMany()` ve `bulkUpdate()`, `updated_at` değerini ayarlar

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

Eklenti sorguları kesmek yerine repository metotlarını sarmaladığından, doğrudan yürütücü veya DAL üzerinden yapılan yazma işlemleri (`executor.insertInto(...)`, ham Kysely sorguları) zaman damgası **almaz** — yalnızca repository metotları zaman damgası alır.

## Eklenti Kapsayıcısı ile Kullanım {#usage-with-plugin-container}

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

## TypeScript Tipleri {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Veritabanı Şeması Tipi {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Performans {#performance}

Zaman damgaları eklentisi çok az ek yük ekler:

| İşlem               | Ek Yük                                                                 |
| ------------------- | ---------------------------------------------------------------------- |
| create              | +0.1ms                                                                 |
| update              | +0.1ms                                                                 |
| findRecentlyCreated | +0.2ms                                                                 |
| createMany          | PostgreSQL/SQLite üzerinde tek toplu INSERT; MySQL/MSSQL üzerinde satır bazlı geri dönüş |

`createMany()`, PostgreSQL ve SQLite üzerinde tek bir toplu `INSERT ... RETURNING` sorgusu çalıştırır. MySQL ve MSSQL `RETURNING` ifadesini desteklemediği için satır satır ekleme yapıp her kaydı birincil anahtarla geri getirmeye geri döner — kayıt başına iki sorgu çalıştırılır, bu nedenle maliyet kayıt sayısıyla doğrusal olarak artar.

## Birincil Anahtar Sütunu Desteği {#primary-key-column-support}

`primaryKeyColumn` seçeneği tüm ID tabanlı metotlar tarafından kullanılır:

| Metot             | `primaryKeyColumn` seçeneğine uyar mı? |
| ----------------- | -------------------------------------- |
| `create()`        | Geçerli değil                          |
| `update()`        | Geçerli değil                          |
| `touch(id)`       | ✅ Evet                                |
| `updateMany(ids)` | ✅ Evet                                |
| `touchMany(ids)`  | ✅ Evet                                |
| `createMany()`    | ✅ Evet (MySQL geri dönüşü için)       |

## En İyi Uygulamalar {#best-practices}

### 1. Zaman Damgası Sütunlarını İndeksleyin {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Aktivite Takibi İçin Kullanın {#2-use-for-activity-tracking}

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

### 4. Sistem Tablolarını Hariç Tutun {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Şema Doğrulama (İsteğe Bağlı) {#schema-validation-optional}

Zaman damgaları eklentisi, yapılandırma doğrulaması için isteğe bağlı Zod şemaları sağlar. Bu özellik CLI araçları, yapılandırma dosyası ayrıştırma ve çalışma zamanı doğrulaması için kullanışlıdır.

:::info{title="Ayrı Dışa Aktarım"}
Zod'u isteğe bağlı bir bağımlılık olarak tutmak için şemalar `@kysera/timestamps/schema` alt yolundan dışa aktarılır. Ana `@kysera/timestamps` dışa aktarımı Zod kurulu olmadan da çalışır.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

`TimestampsOptions` yapılandırmasını doğrulamak için Zod şeması.

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Şema Alanları {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### Tip Çıkarımı {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## Ayrıca Bakınız {#see-also}

- [Timestamps Eklenti Kılavuzu](/tr/docs/plugins/timestamps)
- [@kysera/repository](/tr/docs/api/repository)
- [@kysera/soft-delete](/tr/docs/api/soft-delete)
