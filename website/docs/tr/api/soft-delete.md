---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Geçici silme eklentisi API referansı"
slug: "/tr/docs/api/soft-delete"
locale: "tr"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Kysera için geçici silme (soft delete) eklentisi - Kayıtları veritabanından kalıcı olarak kaldırmadan silinmiş olarak işaretleyin.

## Kurulum {#installation}

```bash
npm install @kysera/soft-delete
```

## Genel Bakış {#overview}

| Metrik                    | Değer                                              |
| ------------------------- | -------------------------------------------------- |
| **Paket Boyutu**          | ~4 KB (küçültülmüş)                                |
| **Bağımlılıklar**         | @kysera/core                                       |
| **Eş Bağımlılıklar**      | @kysera/executor, kysely >=0.29.0, zod (isteğe bağlı) |

## Dışa Aktarımlar {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Ayrı Dışa Aktarım"}
`SoftDeleteOptionsSchema` ve `SoftDeleteOptionsSchemaType` paket kökünden dışa **aktarılmaz**. Bunları `@kysera/soft-delete/schema` üzerinden içe aktarın — bu, Zod'un isteğe bağlı bir bağımlılık olarak kalmasını sağlar.
:::

## Mimari {#architecture}

Geçici silme eklentisi, hem **Repository** hem de **DAL** desenleriyle çalışmak için **Birleşik Yürütme Katmanı**'nı (`@kysera/executor`) kullanır:

- **Eklenti Arayüzü**: `@kysera/executor` içindeki standart `Plugin` arayüzünü uygular
- **Sorgu Yakalama**: SELECT sorgularından geçici olarak silinmiş kayıtları filtrelemek ve UPDATE/DELETE ifadelerinin satır kapsamını daraltmak için `interceptQuery()` kancasını kullanır
- **Repository Genişletmeleri**: Repository'lere geçici silme metotları eklemek için `extendRepository()` kancasını kullanır
- **Kapsamlı Devre Dışı Bırakma**: Bir sorgunun geçici olarak silinmiş satırları görmesi gerektiğinde, diğer tüm eklentileri etkin tutarak yürütücüdeki `withPluginMetadata()` kanalını kullanır

### Nasıl Çalışır {#how-it-works}

1. Yürütücü, `.selectFrom()`, `.updateTable()` ve `.deleteFrom()` çağrılarını yakalayan bir Proxy ile Kysely'yi sarmalar
2. Bir sorgu oluşturulduğunda eklentinin `interceptQuery()` kancası çağrılır
3. Eklenti, sorgu oluşturucuya `WHERE deleted_at IS NULL` koşulunu ekler — SELECT sonuçlarını filtreler ve UPDATE/DELETE satır kapsamını daraltır
4. Filtrelenmiş sorgu çalıştırılır
5. Bu mekanizma **hem Repository hem de DAL desenlerinde** otomatik olarak çalışır

## softDeletePlugin {#softdeleteplugin}

Bir geçici silme eklentisi örneği oluşturur.

<!-- doc-snippet: skip -->
```typescript
function softDeletePlugin(options?: SoftDeleteOptions): Plugin
```

### SoftDeleteOptions {#softdeleteoptions}

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp.
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include soft-deleted records by default in queries.
   * When false, soft-deleted records are automatically filtered out.
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete.
   * If not provided, all tables are assumed to support it.
   * Takes precedence over excludeTables when both are provided.
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete.
   * Ignored if the `tables` whitelist is provided.
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records.
   * Tables with different primary key names can be configured.
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations.
   * Uses KyseraLogger interface from @kysera/core.
   * @default silentLogger
   */
  logger?: KyseraLogger
}
```

### Yapılandırma Örnekleri {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

// Default configuration
const plugin = softDeletePlugin()

// Custom column name
const plugin = softDeletePlugin({
  deletedAtColumn: 'removed_at'
})

// UUID primary key
const plugin = softDeletePlugin({
  primaryKeyColumn: 'uuid'
})

// Only specific tables
const plugin = softDeletePlugin({
  tables: ['users', 'posts', 'comments']
})

// Include deleted by default (not recommended)
const plugin = softDeletePlugin({
  includeDeleted: true
})

// Custom logger
import { consoleLogger, createPrefixedLogger } from '@kysera/core'
const plugin = softDeletePlugin({
  logger: createPrefixedLogger('soft-delete', consoleLogger)
})
```

## Repository Deseni {#repository-pattern}

`@kysera/repository` ile birlikte kullanıldığında eklenti, repository'leri ek metotlarla genişletir.

### Repository ile Kurulum {#setup-with-repository}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [
  softDeletePlugin({
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']
  })
])

const userRepo = orm.createRepository(createUserRepository)

// Automatic filtering - findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// Soft delete operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
```

### SoftDeleteMethods Arayüzü {#softdeletemethods-interface}

Repository'ler şu metotlarla genişletilir:

```typescript
interface SoftDeleteMethods<T> {
  // Single record operations
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>

  // Query methods
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>

  // Bulk operations
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

### softDelete {#softdelete}

`deleted_at` zaman damgasını ayarlayarak bir kaydı geçici olarak siler.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Parametreler:**

- `id` - Kaydın birincil anahtarı

**Dönüş Değeri:** `deleted_at` değeri ayarlanmış, geçici olarak silinmiş kayıt

**Fırlatılan Hatalar:** Kayıt mevcut değilse `NotFoundError`

**Örnek:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

`deleted_at` zaman damgasını temizleyerek geçici olarak silinmiş bir kaydı geri yükler.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Parametreler:**

- `id` - Kaydın birincil anahtarı

**Dönüş Değeri:** `deleted_at` değeri null olarak ayarlanmış, geri yüklenen kayıt

**Fırlatılan Hatalar:**

- Kayıt mevcut değilse `NotFoundError`
- Kayıt mevcut ancak geçici olarak silinmemişse `RecordNotDeletedError`
- Geri yükleme sırasında kayıt ortadan kaybolursa (yarış durumu) `SoftDeleteError`

Bu üç hata sınıfının tamamı `@kysera/core` paketinden dışa aktarılır.

**Örnek:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Bir kaydı veritabanından kalıcı olarak siler (geçici silmeyi atlar).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Parametreler:**

- `id` - Kaydın birincil anahtarı

**Örnek:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Geçici olarak silinmiş kayıtlar dahil olmak üzere ID'ye göre bir kayıt bulur.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Parametreler:**

- `id` - Kaydın birincil anahtarı

**Dönüş Değeri:** Kayıt veya bulunamazsa `null`

**Örnek:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Geçici olarak silinmiş olanlar dahil tüm kayıtları bulur.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Dönüş Değeri:** Geçici olarak silinmiş olanlar dahil tüm kayıtların dizisi

**Örnek:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Yalnızca geçici olarak silinmiş kayıtları bulur.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Dönüş Değeri:** Yalnızca geçici olarak silinmiş kayıtların dizisi

**Örnek:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Tek bir sorguda birden fazla kaydı geçici olarak siler (toplu işlem).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Parametreler:**

- `ids` - Birincil anahtarların dizisi

**Dönüş Değeri:** Geçici olarak silinmiş kayıtların dizisi

**Not:** Bazı ID'ler bulunamazsa bir uyarı günlüğe kaydedilir ve kısmi sonuçlar döndürülür. İşlem, eksik kayıtlar için hata fırlatmaz -- çağıran taraf eksik kayıtları tespit etmek için döndürülen dizinin uzunluğunu kontrol edebilir.

**Örnek:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Tek bir sorguda birden fazla geçici olarak silinmiş kaydı geri yükler (toplu işlem).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Parametreler:**

- `ids` - Birincil anahtarların dizisi

**Dönüş Değeri:** Geri yüklenen kayıtların dizisi

**Örnek:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Tek bir sorguda birden fazla kaydı kalıcı olarak siler (toplu işlem).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Parametreler:**

- `ids` - Birincil anahtarların dizisi

**Örnek:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## DAL Deseni {#dal-pattern}

Eklenti, birleşik yürütücü katmanı aracılığıyla `@kysera/dal` ile sorunsuz bir şekilde çalışır.

### DAL ile Kurulum {#setup-with-dal}

```typescript standalone
import { createQuery, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

async function createReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const ctx = createContext<Database>(executor)
  return (id: number) => getUser(ctx, id)
}
```

### Transaction Desteği (DAL) {#transaction-support-dal}

Eklentiler transaction'lara otomatik olarak yayılır:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Filtreleri Atlama (DAL) {#bypassing-filters-dal}

DAL sorgularında geçici olarak silinmiş satırları dahil etmek için `withPluginMetadata()` ile
meta veri kapsamlı bir yürütücü türetin — yalnızca geçici silme filtresi kapatılır ve
diğer tüm eklentiler (RLS, timestamps, ...) etkin kalır:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Bunun için getRawDb() kullanmaktan kaçının"}
`getRawDb()`, yalnızca geçici silmeyi değil, **tüm** eklenti yakalayıcılarını atlar.
Yüklü bir RLS eklentisi varsa kiracı (tenant) filtrelemesini de kaldırır — bu da kiracılar arası
veri sızıntısına yol açar. Kapsamlı devre dışı bırakmalar için `withPluginMetadata()` kullanın.
:::

## CQRS-lite Deseni {#cqrs-lite-pattern}

Paylaşılan eklentilerle Repository (yazma) ve DAL (okuma) desenlerini birleştirin:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Otomatik Sorgu Filtreleme {#automatic-query-filtering}

Eklenti, geçici olarak silinmiş kayıtları SELECT sorgularından otomatik olarak filtreler:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Sorgu Yakalama Uygulaması {#query-interception-implementation}

Eklenti, `@kysera/executor` Plugin arayüzündeki `interceptQuery()` kancasını kullanır:

<!-- doc-snippet: skip -->
```typescript
// Simplified plugin implementation
{
  name: '@kysera/soft-delete',
  version: '0.10.7', // injected from package.json at build time

  interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
    // Filter SELECT/UPDATE/DELETE when not explicitly including deleted
    if (
      ['select', 'update', 'delete'].includes(context.operation) &&
      !context.metadata['includeDeleted'] &&
      !includeDeleted
    ) {
      return qb.where(`${context.table}.${deletedAtColumn}`, 'is', null)
    }
    return qb
  },

  extendRepository<T>(repo: T): T {
    // Add softDelete, restore, hardDelete methods...
  }
}
```

**Nasıl çalışır:**

1. `createExecutor`, Kysely'yi bir Proxy ile sarmalar
2. `.selectFrom()`, `.updateTable()` veya `.deleteFrom()` çağrıldığında eklentinin `interceptQuery()` kancası çalıştırılır
3. Sorgu oluşturucuya `WHERE deleted_at IS NULL` filtresi uygulanır — SELECT sonuçlarını filtreler ve UPDATE/DELETE satır kapsamını daraltır
4. Değiştirilmiş sorgu çalıştırılır
5. **Hem Repository hem de DAL desenlerinde** otomatik olarak çalışır

## Metot Geçersiz Kılma Deseni {#method-override-pattern}

**ÖNEMLİ**: Geçici silme işleminin kendisi **Metot Geçersiz Kılma (Method Override)** desenini kullanır — bir `DELETE` işlemi asla sessizce dönüştürülmez:

- ✅ **SELECT sorguları**, geçici olarak silinmiş kayıtları hariç tutacak şekilde otomatik olarak filtrelenir
- ✅ **UPDATE/DELETE ifadeleri** `deleted_at IS NULL` ile daraltılır (geçici olarak silinmiş satırlara dokunulamaz)
- ❌ **DELETE işlemleri** otomatik olarak geçici silmeye DÖNÜŞTÜRÜLMEZ
- ✅ `delete()` yerine açıkça `softDelete()` metodunu kullanın
- ✅ Geçici silmeyi atlayıp gerçek bir DELETE gerçekleştirmek için `hardDelete()` metodunu kullanın

Bu tasarım, basitlik ve açıklık sağlamak amacıyla kasıtlı olarak tercih edilmiştir.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Transaction Desteği {#transaction-support}

Geçici silme işlemleri ACID özelliklerine uyar ve transaction'larla doğru şekilde çalışır.

### Repository Deseni Transaction'ları {#repository-pattern-transactions}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

function archiveUsers(db: Kysely<Database>) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<User>
    await users.softDelete(1)
    await users.softDeleteMany([2, 3, 4])
  })
}
```

### DAL Deseni Transaction'ları {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Zincirleme Geçici Silme Deseni {#cascade-soft-delete-pattern}

İlişkili varlıklar için zincirleme (cascade) geçici silmeyi manuel olarak uygulayın:

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

## withPluginMetadata() - Kapsamlı Devre Dışı Bırakma {#withpluginmetadata---scoped-opt-out}

Geçici olarak silinmiş satırlara ulaşması gereken genişletme metotları (`restore()`,
`findAllWithDeleted()`, `findDeleted()`, ...), `@kysera/executor` içindeki `withPluginMetadata()` ile
meta veri kapsamlı bir yürütücü türetir. Meta veriye yalnızca geçici silme filtresi tepki verir;
diğer tüm eklentiler etkin kalır:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const list = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

function createReaders(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    active: () => list(executor),
    // Both reads still pass through every other interceptor, including RLS.
    includingDeleted: () => list(withDeleted),
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
  }
}
```

:::warning{title="Neden getRawDb() değil?"}
Önceki `getRawDb()` kaçış yolu **tüm** eklentileri atlıyordu — RLS ile birlikte kullanıldığında
`findAllWithDeleted()` diğer kiracıların satırlarını sızdırıyordu. `getRawDb()` gerçekten eklentisiz
iç işlemler için kullanılabilir olmaya devam etmektedir, ancak kapsamlı devre dışı bırakmalar için
`withPluginMetadata()` kullanılmalıdır.
:::

## Veritabanı Şeması {#database-schema}

Tablolarınızda `deleted_at` sütununun bulunduğundan emin olun:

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

## TypeScript Tipleri {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

İkinci parametre temel repository tipinizdir — sonuç, onun metotlarını `SoftDeleteMethods<Entity>` ile birleştirir:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Veritabanı Şeması Tipi {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Eklenti Tipi {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Performans Değerlendirmeleri {#performance-considerations}

### Toplu İşlemler {#batch-operations}

Toplu işlemler verimli tekli sorgular kullanır:

| Kayıtlar | Döngü Süresi | Toplu İşlem Süresi | Hızlanma |
| -------- | ------------ | ------------------ | -------- |
| 10       | 200ms        | 15ms               | 13x      |
| 100      | 2000ms       | 20ms               | 100x     |
| 1000     | 20000ms      | 50ms               | 400x     |

### Kısmi İndeks (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Sorgu Performansı {#query-performance}

Geçici silme filtresi çok az ek yük getirir:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## En İyi Uygulamalar {#best-practices}

### 1. Null Olabilen deleted_at Kullanın {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Zincirleme Silmeyi Yönetin {#2-handle-cascade-delete}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

### 3. Eski Kayıtları Temizleyin {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Diğer Eklentilerle Birleştirin {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Açık Metotlar Kullanın {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Hata Yönetimi {#error-handling}

```typescript
import { NotFoundError } from '@kysera/core'

try {
  await userRepo.softDelete(userId)
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error(error.message) // 'Record not found'
    console.error(error.detail) // '{"id":123}' — JSON string of the lookup filters
  }
}
```

## Tam Örnekler {#complete-examples}

### Repository Deseni Örneği {#repository-pattern-example}

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function compare(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const active = await users.findAll()
  const includingDeleted = await users.findAllWithDeleted()
  await users.restore(id)
  return { active, includingDeleted }
}
```

### DAL Deseni Örneği {#dal-pattern-example}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Define queries
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Execute queries
const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Scoped opt-out: soft-delete filter off, all other plugins stay active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const allUsers = await getAllUsers(withDeleted) // Includes soft-deleted
```

### CQRS-lite Örneği {#cqrs-lite-example}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function rename(db: Kysely<Database>, id: number, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).update(id, { name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Ayrıca Bakınız {#see-also}

- [Geçici Silme Eklentisi Kılavuzu](/tr/docs/plugins/soft-delete)
- [@kysera/executor](/tr/docs/api/executor) - Birleşik Yürütme Katmanı
- [@kysera/repository](/tr/docs/api/repository) - Repository Deseni
- [@kysera/dal](/tr/docs/api/dal) - Veri Erişim Katmanı
- [@kysera/audit](/tr/docs/api/audit) - Denetim Günlüğü
