---
title: "Geçici Silme"
description: "Kysera için geçici silme eklentisi"
slug: "/tr/docs/plugins/soft-delete"
locale: "tr"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Geçici Silme Eklentisi {#soft-delete-plugin}

Kayıtları veritabanından kalıcı olarak kaldırmadan silinmiş olarak işaretleyin. Geçici silme filtrelemesi, birleştirilmiş `@kysera/executor` katmanı aracılığıyla hem **Repository** hem de **DAL** desenleriyle otomatik olarak çalışır.

## Kurulum {#installation}

```bash
npm install @kysera/soft-delete
```

## Hızlı Başlangıç {#quick-start}

### Repository Deseni {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### DAL Deseni {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## Yapılandırma {#configuration}

Tüm seçenekler isteğe bağlıdır ve makul varsayılan değerlere sahiptir:

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### Yapılandırma Örnekleri {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Repository Uzantıları {#repository-extensions}

Eklenti, `@kysera/repository` ile oluşturulan repository'lere aşağıdaki metotları ekler:

### Tekli Kayıt İşlemleri {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Metot                 | Açıklama                                 | Dönüş Değeri        | Fırlattığı Hatalar                      |
| --------------------- | ---------------------------------------- | ------------------- | --------------------------------------- |
| `softDelete(id)`      | deleted_at değerini geçerli zamana ayarlar (istemci tarafında üretilen, lehçeye uygun biçimlendirilmiş zaman damgası — SQL `CURRENT_TIMESTAMP` değildir) | Geçici olarak silinmiş kayıt | Kayıt mevcut değilse `NotFoundError` |
| `restore(id)`         | deleted_at değerini NULL olarak ayarlar  | Geri yüklenmiş kayıt | Kayıt bulunamazsa `NotFoundError`, silinmemişse `RecordNotDeletedError` |
| `hardDelete(id)`      | Kaydı kalıcı olarak siler (gerçek DELETE) | void                | Yok                                     |
| `findWithDeleted(id)` | Geçici olarak silinmişler dahil ID ile arar | Kayıt veya null     | Yok                                     |

### Toplu İşlemler {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Metot                 | Açıklama                             | Dönüş Değeri                  | Fırlattığı Hatalar                          |
| --------------------- | ------------------------------------ | ----------------------------- | ------------------------------------------- |
| `softDeleteMany(ids)` | Birden fazla kaydı geçici olarak siler | Geçici olarak silinmiş kayıt dizisi | Herhangi bir kayıt bulunamazsa uyarı verir (kısmi sonuçlar döndürür) |
| `restoreMany(ids)`    | Birden fazla kaydı geri yükler       | Geri yüklenmiş kayıt dizisi   | Yok                                         |
| `hardDeleteMany(ids)` | Birden fazla kaydı kalıcı olarak siler | void                          | Yok                                         |

### Sorgu Metotları {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Metot                  | Açıklama                                          | Dönüş Değeri                 |
| ---------------------- | ------------------------------------------------- | ---------------------------- |
| `findAll()`            | Yalnızca etkin kayıtları döndürür (otomatik filtreleme) | Silinmemiş kayıt dizisi      |
| `findById(id)`         | Yalnızca silinmemişse döndürür (otomatik filtreleme) | Kayıt veya null              |
| `findAllWithDeleted()` | Geçici olarak silinmişler dahil tüm kayıtları döndürür | Tüm kayıtların dizisi        |
| `findDeleted()`        | Yalnızca geçici olarak silinmiş kayıtları döndürür | Silinmiş kayıt dizisi        |

## Otomatik Sorgu Filtreleme {#automatic-query-filtering}

SELECT sorguları, hem Repository hem de DAL desenlerinde geçici olarak silinmiş kayıtları otomatik olarak hariç tutar:

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### Nasıl Çalışır {#how-it-works}

Eklenti, `@kysera/executor` katmanındaki sorgu yakalama (query interception) mekanizmasını kullanır:

1. `createORM` veya `createExecutor`, Kysely'yi eklenti farkındalığına sahip bir yürütücü (executor) ile sarmalar
2. Yürütücü, bir Proxy kullanarak `.selectFrom()`, `.updateTable()` ve `.deleteFrom()` çağrılarını yakalar
3. Bir sorgu oluşturulduğunda, her eklenti için `interceptQuery()` çağrılır
4. Geçici silme eklentisi, sorgu oluşturucuya `WHERE deleted_at IS NULL` koşulunu ekler — SELECT sonuçlarını filtreler ve UPDATE/DELETE işlemlerinin satır kapsamını daraltır
5. Filtrelenmiş sorgu çalıştırılır

**Bu mekanizma hem Repository hem de DAL desenlerinde otomatik olarak çalışır.**

Takma ad (alias) verilmiş referanslar doğru şekilde ele alınır: `selectFrom('users as u')` için eklenti temel tablo adı olan `users` değerini alır (böylece `tables`/`excludeTables` izin listeleri eşleşmeye devam eder) ve filtreyi takma adla niteler (`WHERE u.deleted_at IS NULL`). Dizi biçimindeki çapraz birleştirme (`selectFrom(['users as u', 'posts'])`), filtreyi eşleşen her tablo girdisi için bir kez uygular.

Ortak tablo ifadeleri (CTE) de desteklenir: yürütücü, `with()` / `withRecursive()` metotlarına geçirilen string adları kaydeder; böylece bir CTE adı hiçbir zaman geçici silme tablosuyla karıştırılmaz — bir CTE üzerindeki `selectFrom('active_users')` çağrısına filtre eklenmez. CTE *gövdesi* ise yine yürütücü üzerinden oluşturulur ve normal şekilde filtrelenir.

### Filtreleme Davranışı {#filtering-behavior}

| Sorgu Türü | Filtrelenir mi? | Notlar                               |
| ---------- | --------------- | ------------------------------------ |
| SELECT     | ✅ Evet         | Otomatik `WHERE deleted_at IS NULL` |
| INSERT     | ❌ Hayır        | Ekleme işlemleri etkilenmez          |
| UPDATE     | ✅ Evet         | `deleted_at IS NULL` ile daraltılır — geçici olarak silinmiş satırlara dokunulamaz |
| DELETE     | ✅ Evet         | `deleted_at IS NULL` ile daraltılır; geçici silmeye dönüştürülmez — `softDelete()` kullanın |

**Önemli**: DELETE ifadeleri etkin satırlarla daraltılır ancak otomatik olarak geçici silmeye DÖNÜŞTÜRÜLMEZ. Bu, sadelik ve açıklık amacıyla bilinçli bir tasarımdır. Geçici silme işlemlerini gerçekleştirmek için `softDelete()` metodunu kullanın.

## Kullanım Örnekleri {#usage-examples}

### Repository Deseni Örnekleri {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### DAL Deseni Örnekleri {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### Birleşik Desen (CQRS-lite) {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## Veritabanı Şeması {#database-schema}

Tablolarınızın deleted_at sütununa sahip olduğundan emin olun:

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## Transaction Desteği {#transaction-support}

Değişiklik yapmadan önce repository'leri `withTransaction(trx)` ile transaction'a bağlayın. Yalnızca `orm.createRepository` çağırmak, repository'yi yine dıştaki yürütücüye bağlar.

### Repository Deseni {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### DAL Deseni {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### Kademeli Geçici Silme {#cascade-soft-delete}

İlişkili varlıklar için kademeli geçici silmeyi (cascade soft delete) manuel olarak uygulayın:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**Eklentiler transaction'lara otomatik olarak aktarılır**, bu nedenle geçici silme filtrelemesi her iki desende de doğru çalışır.

## Sorgu Bazında Geçersiz Kılma {#per-query-override}

Meta veri kapsamlı bir yürütücü türeterek, diğer hiçbir eklentiyi devre dışı bırakmadan sorguları geçici silme filtresinin dışında bırakabilirsiniz.

### withPluginMetadata Kullanımı (Önerilen) {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

Meta veri kanalı kapsamlıdır: yalnızca bir anahtarı açıkça okuyan eklentiler buna tepki verir. Geçici silme eklentisi, `metadata.includeDeleted === true` olduğunda filtresini atlar; RLS gibi güvenlik eklentileri bu kanalı kasıtlı olarak yok sayar, böylece kapsam dışı bırakma işlemi kiracı (tenant) görünürlüğünü genişletemez.

### Neden getRawDb Değil? {#why-not-getrawdb}

`getRawDb()` ham Kysely örneğini döndürür ve yalnızca geçici silmeyi değil **tüm** eklenti yakalayıcılarını (interceptor) atlar. Kurulu bir RLS eklentisi varsa bu durum, zararsız bir "silinmiş satırları dahil et" sorgusunu kiracılar arası bir veri sızıntısına dönüştürür. `getRawDb()` kullanımını yalnızca gerçekten eklentiden bağımsız iç işlemler için saklayın ve kapsamlı devre dışı bırakmalar için `withPluginMetadata` kullanın.

## En İyi Uygulamalar {#best-practices}

### 1. Şema Tasarımı {#1-schema-design}

Her zaman null değer alabilen (nullable) `deleted_at` sütunları kullanın:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Veritabanı İndeksleri {#2-database-indexes}

Etkin kayıtlar için kısmi indeksler (partial indexes) oluşturun (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

MySQL ve SQLite için normal indeksler kullanın:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Periyodik Temizlik {#3-periodic-cleanup}

Tablo şişmesini önlemek için eski geçici olarak silinmiş kayıtları kalıcı olarak silin:

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. Kademeli İşlemler {#4-cascade-operations}

İlişkili varlıklar için kademeli geçici silme uygulayın:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. Benzersizlik Kısıtlamaları {#5-unique-constraints}

E-posta başına yalnızca bir etkin satır olmasını zorunlu kılmak için, gözden geçirilmiş bir migrasyon kapsamında `email` üzerindeki koşulsuz benzersizlik kısıtlamasını kaldırın. `deleted_at` null değer alabildiği için `UNIQUE (email, deleted_at)` birden fazla etkin satıra izin verir. Silinmiş bir kaydı geri yüklemeden önce, daha yeni bir etkin satırla oluşabilecek olası bir çakışmayı ele alın.

PostgreSQL ve SQLite kısmi benzersiz indeksi (partial unique index) destekler.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

MySQL için, yalnızca silinmiş satırlarda `NULL` olan üretilmiş bir değeri indeksleyin. Kaynak e-posta sütununun uzunluğunu ve harmanlamasını (collation) eşleştirin. Bu örnek, etkin satırların null olmayan bir e-postaya sahip olduğunu varsayar.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Şema Doğrulama (İsteğe Bağlı) {#schema-validation-optional}

Geçici silme eklentisi, yapılandırma için isteğe bağlı olarak Zod şema doğrulamasını destekler:

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
Ana `@kysera/soft-delete` paketi Zod kurulu olmadan da çalışır. Yalnızca çalışma zamanı doğrulamasına ihtiyacınız varsa `/schema` üzerinden içe aktarın.
:::

## Mimari {#architecture}

Geçici silme eklentisi birleştirilmiş `@kysera/executor` katmanını kullanır:

### Eklenti Arayüzü {#plugin-interface}

Eklenti, `@kysera/executor` içindeki standart `Plugin` arayüzünü uygular:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Nasıl Çalışır {#how-it-works-1}

1. **Sorgu Yakalama**: `interceptQuery()` kancası SELECT sorgularına `WHERE deleted_at IS NULL` ekler ve UPDATE/DELETE ifadelerinin satır kapsamını daraltır
2. **Repository Uzantıları**: `extendRepository()` kancası geçici silme metotlarını (softDelete, restore vb.) ekler
3. **Kapsamlı Devre Dışı Bırakma**: Geçici olarak silinmiş satırlara ulaşması gereken uzantı metotları (`restore()`, `findDeleted()`, ...), tüm eklentileri atlamak yerine dahili olarak `withPluginMetadata` kanalını kullanır
4. **Desenler Arası Destek**: Hem Repository hem de DAL desenleriyle çalışır

`restore()` metodunun varlık yoklaması ayrıca `@kysera/core`'un işlem başına satır önbelleği (v0.10+) üzerinden okur: denetim (audit) eklentisi aynı çağrıyı sarmaladığında, eski değerleri getirme işlemi aynı görünürlüğe sahip olur ve yoklama ikinci bir SELECT göndermek yerine bu SELECT sorgusunu yeniden kullanır. Eklenti tek başına çalıştığında davranış değişmez.

PostgreSQL ve SQLite'da `softDelete()`, güncelleme sonrası geri okuma işlemini tek bir `UPDATE ... RETURNING` ifadesinde birleştirir (v0.10+); MySQL ve MSSQL ise iki ifadeli UPDATE + SELECT yolunu korur. Sonuçlar ve hatalar tüm lehçelerde aynıdır.

### Metot Geçersiz Kılma Deseni {#method-override-pattern}

**ÖNEMLİ**: Geçici silme işleminin kendisi **Metot Geçersiz Kılma (Method Override)** desenini kullanır — bir `DELETE` işlemi hiçbir zaman sessizce dönüştürülmez:

| İşlem                | Davranış                                            |
| -------------------- | --------------------------------------------------- |
| ✅ SELECT sorguları  | Otomatik olarak filtrelenir (`WHERE deleted_at IS NULL`) |
| ✅ UPDATE ifadeleri  | `deleted_at IS NULL` ile daraltılır — geçici olarak silinmiş satırlara dokunulamaz |
| ✅ DELETE ifadeleri  | `deleted_at IS NULL` ile daraltılır; geçici silmeye DÖNÜŞTÜRÜLMEZ |
| ✅ Repository metotları | `softDelete()`, `restore()` vb. ile genişletilir   |
| ✅ Kalıcı silme      | Gerçek DELETE için `hardDelete()` metodunu kullanın |

**Bu tasarım, sadelik ve açıklık amacıyla kasıtlı olarak seçilmiştir.** Kullanıcılar geçici silme yapmak için `delete()` yerine açıkça `softDelete()` çağırmalıdır.

### Performans Özellikleri {#performance-characteristics}

- **SELECT ek yükü**: Minimum düzeydedir (yalnızca bir WHERE koşulu ekler)
- **Toplu işlemler**: Birden fazla kayıt için tek sorgu
- **İndeks desteği**: Kısmi indeksler önerilir (PostgreSQL)
- **Transaction desteği**: Tam ACID uyumluluğu
## Ayrıca Bakınız {#see-also}

- [Eklentiye Genel Bakış](/tr/docs/plugins/overview)
- [Eklenti Geliştirme Rehberi](/tr/docs/plugins/authoring-guide)
- [@kysera/soft-delete API Referansı](/tr/docs/api/soft-delete)
- [@kysera/executor API Referansı](/tr/docs/api/executor)
- [@kysera/dal API Referansı](/tr/docs/api/dal)
