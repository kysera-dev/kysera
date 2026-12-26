---
title: "Blog Uygulaması"
description: "Kysera ile temel CRUD örneği"
slug: "/tr/docs/examples/blog-app"
locale: "tr"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# Blog Uygulaması {#blog-application}

Bir blog platformu için temel Kysera örüntülerini gösteren başlangıç örneği.

## Özellikler {#features}

- Zod doğrulaması ile Repository örüntüsü
- Geri yükleme (restore) özellikli yumuşak silme (soft delete)
- Sayfalama (offset ve cursor tabanlı)
- Sağlık kontrolleri entegrasyonu
- İşlem (transaction) yönetimi
- Hata işleme

## Veritabanı Şeması {#database-schema}

blog-app, şema tanımı için (SQL CREATE TABLE ifadeleri yerine) TypeScript türlerini kullanır:

```typescript
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    published: boolean // Note: boolean, not status enum
    created_at: Generated<Date>
    updated_at: Date | null
    deleted_at: Date | null
  }
  comments: {
    id: Generated<number>
    post_id: number
    user_id: number
    content: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

## Veritabanı Bağlantısı {#database-connection}

Örnek, üretime hazır veritabanı kurulumu için `@kysera/infra` ve `@kysera/debug` paketlerini kullanır:

```typescript example
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { gracefulShutdown, createMetricsPool } from '@kysera/infra'
import { withDebug } from '@kysera/debug'
import type { Database } from './schema.js'

// Create base pool
const basePool = new Pool({
  connectionString: process.env['DATABASE_URL'] || 'postgresql://localhost/blog_example',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})

// Wrap pool with metrics (for health checks)
export const pool = createMetricsPool(basePool)

// Create Kysely instance
const baseDb = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: basePool }),
  log: process.env['NODE_ENV'] === 'development' ? ['query', 'error'] : ['error']
})

// Add debug wrapper in development
export const db = withDebug(baseDb, {
  logQuery: process.env['NODE_ENV'] === 'development',
  logParams: false,
  slowQueryThreshold: 100,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms):`, sql)
  }
})
```

### Alternatif: Eklentilerle {#alternative-with-plugins}

Otomatik yumuşak silme filtrelemesi ve diğer eklenti özellikleri için:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
export const executor = await createExecutor(db, [softDeletePlugin()])

// Use executor instead of db in repositories
const userRepo = createUserRepository(executor)

// Queries automatically filter deleted records
const users = await userRepo.findAll() // WHERE deleted_at IS NULL applied automatically
```

## Repository Uygulaması {#repository-implementation}

Bu örnek, açık Kysely sorgularıyla **elle yazılmış repository'leri** gösterir. Örnek manuel yumuşak silme filtrelemesini gösterir, ancak otomatik filtreleme için eklentileri de kullanabilirsiniz (aşağıdaki Alternatif Örüntü bölümüne bakın):

### Kullanıcı Repository'si {#user-repository}

```typescript example
import type { Selectable } from 'kysely'
import { z } from 'zod'
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'

// Domain types
export type User = Selectable<UsersTable>

// Validation schemas
export const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  created_at: z.date(),
  deleted_at: z.date().nullable()
})

export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Mapper function
function mapUserRow(row: Selectable<UsersTable>): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    created_at: row.created_at,
    deleted_at: row.deleted_at
  }
}

// Repository function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('deleted_at', 'is', null) // Manual soft-delete filtering
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .where('deleted_at', 'is', null)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          deleted_at: null
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set(validated)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

### Alternatif Örüntü: Eklentilerle {#alternative-pattern-with-plugins}

`@kysera/executor` kullanarak otomatik yumuşak silme filtrelemesi için:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Executor } from '@kysera/core'
import { z } from 'zod'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository function (no manual deleted_at filtering needed)
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        // No manual deleted_at filter needed!
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        // No manual deleted_at filter needed!
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    // Soft delete and restore still implemented manually
    // (plugin only provides filtering, not extension methods)
    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

**Temel Avantajlar:**

- Tüm SELECT sorgularında otomatik `deleted_at IS NULL` filtrelemesi
- Yeni sorgularda filtreyi unutma riskinin olmaması
- Tüm sorgular arasında tutarlı davranış
- Dahili sorgular için `getRawDb(executor)` üzerinden ham veritabanına erişebilme

## CLI Kullanımı {#cli-usage}

blog-app bir **CLI gösterimidir**. Bu bağımsız varyant, soft-delete eklentisine sahip bir repository kullanır. CLI'ın özel veritabanı örneğini `main` işlevine iletin. Çıkış yaparken bu örneği kapatır.

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { paginate } from '@kysera/core'
import { checkDatabaseHealth } from '@kysera/infra'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}

async function main(db: Kysely<Database>, pool?: Parameters<typeof checkDatabaseHealth>[1]) {
  try {
    const health = await checkDatabaseHealth(db, pool)
    console.log('Database health:', health)
    const orm = await createORM(db, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<Awaited<ReturnType<typeof base.create>>>

    const user = await users.create({ email: 'john@example.com', name: 'John Doe' })
    const found = await db.selectFrom('users').selectAll()
      .where('email', '=', user.email).where('deleted_at', 'is', null).executeTakeFirstOrThrow()
    console.log('Updated:', await users.update(found.id, { name: 'John Updated' }))

    const query = db.selectFrom('users').selectAll().where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc').orderBy('id', 'desc')
    console.log('Page:', await paginate(query, { page: 1, limit: 10 }))

    await users.softDelete(found.id)
    console.log('After soft delete:', await users.findById(found.id)) // null
    await users.restore(found.id)
    console.log('After restore:', await users.findById(found.id))
  } finally {
    await db.destroy()
  }
}
```

## Gösterilen Temel Örüntüler {#key-patterns-demonstrated}

1. **Elle yazılmış repository'ler** - Sarmalayıcı soyutlamalar olmadan doğrudan Kysely sorguları
2. **Fabrika örüntüsü** - Kolay bağımlılık enjeksiyonu için `createUserRepository(executor)`
3. **Manuel yumuşak silme** - Sorgularda açık `deleted_at` filtrelemesi
4. **Zod doğrulaması** - `.parse()` ile tür güvenli girdi/çıktı doğrulaması
5. **Eşleyici (mapper) işlevleri** - Veritabanı satırlarından alan (domain) türlerine ayrı veri eşleme
6. **Ortam duyarlı doğrulama** - Yalnızca geliştirme ortamında veritabanı sonucu doğrulaması
7. **Sayfalama** - `@kysera/core` içindeki `paginate()` ile yerleşik offset sayfalama
8. **Sağlık kontrolleri** - `@kysera/infra` içindeki `checkDatabaseHealth()` ile üretime hazır izleme
9. **Hata ayıklama enstrümantasyonu** - `@kysera/debug` ile sorgu günlüğü ve performans takibi
10. **Zarif kapanış** - `@kysera/infra` ile düzgün bağlantı temizliği

## Örneği Çalıştırma {#running-the-example}

Çalıştırılabilir tam uygulama depoda
[examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app) konumunda yer almaktadır.

```bash
# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb blog_example
export DATABASE_URL="postgresql://localhost/blog_example"

# Create tables
pnpm migrate

# Build the example
pnpm build

# Run the CLI demonstration
pnpm start
```

Örnek şunları yapacaktır:

1. Veritabanı sağlığını kontrol etme
2. Bir kullanıcı oluşturma
3. E-postaya göre kullanıcı bulma
4. Kullanıcıyı güncelleme
5. Kullanıcıları sayfalama ile listeleme
6. Kullanıcıyı yumuşak silme ve geri yükleme

## Proje Yapısı {#project-structure}

```text
blog-app/
├── src/
│   ├── db/
│   │   ├── connection.ts    # Database connection with metrics
│   │   ├── schema.ts        # TypeScript schema definitions
│   │   ├── migrations.ts    # Migration functions
│   │   └── migrate.ts       # Migration runner
│   ├── repositories/
│   │   └── user.repository.ts  # User repository implementation
│   └── index.ts             # Main CLI runner
├── package.json
└── tsconfig.json
```

## Geleneksel ORM'lerden Farkı Nedir? {#whats-different-from-traditional-orms}

Kysera geleneksel bir ORM değildir. Varlık eşleme (entity mapping), Unit of Work ve Identity Map içeren ORM'lerin aksine Kysera şunları sağlar:

- **Sihir yok** - Otomatik üretilen yöntemler değil, açık Kysely sorguları
- **Tür güvenli** - Dekoratörler olmadan tam TypeScript çıkarımı
- **Manuel kontrol** - Sorguları siz yazarsınız, Kysera yardımcı araçları sağlar
- **Hafif** - Çalışma zamanı ek yükü yok, yalnızca tür güvenli yardımcılar
- **Esnek** - İhtiyacınız olduğu kadar az veya çok kullanın
