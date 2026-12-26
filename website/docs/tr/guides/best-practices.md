---
title: "En İyi Uygulamalar"
description: "Kysera için üretime hazır desenler"
slug: "/tr/docs/guides/best-practices"
locale: "tr"
canonicalId: "guides/best-practices"
canonicalSha256: "f483c6a870cdc96a"
---

# En İyi Uygulamalar {#best-practices}

Kysera'yı üretim uygulamalarında etkili bir şekilde kullanmak için öneriler.

## Veri Erişim Deseni Seçimi {#choosing-data-access-pattern}

### Repository vs Fonksiyonel DAL {#repository-vs-functional-dal}

Kullanım durumunuz için doğru deseni seçin:

| Kullanım Durumu                                                      | Önerilen                                     |
| -------------------------------------------------------------------- | -------------------------------------------- |
| Repository uzantı eklentileri gerekiyor (`audit.restore()`, timestamps) | **Repository**                               |
| Sorgu kesici (interceptor) eklentileri gerekiyor (soft-delete, RLS filtreleme) | **Repository veya createExecutor ile DAL**   |
| RLS ile çoklu kiracılı (multi-tenant) uygulama                       | **Repository veya createExecutor ile DAL**   |
| Karmaşık özel sorgular, analitik                                     | **DAL**                                      |
| Dikey Dilim Mimarisi (Vertical Slice Architecture)                   | **DAL**                                      |
| Ekip OOP desenlerini tercih ediyor                                   | **Repository**                               |
| Ekip fonksiyonel desenleri tercih ediyor                             | **DAL**                                      |

```typescript
// Repository: Full plugin support (interceptors + extensions)
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Plugin extension method works!

// DAL with createExecutor: Query interceptor plugins only
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const getUsers = createQuery(
  (ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute() // Soft-delete filter applied!
)
await getUsers(executor)

// DAL: Pure functional queries, no plugins
import { sql } from 'kysely'

const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql`count(*)`.as('total')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)
```

:::tip
`orm.transaction()` aracılığıyla **CQRS-lite** desenini kullanarak her iki deseni birleştirebilirsiniz. Yazma işlemleri için Repository (tam eklenti desteğiyle) ve karmaşık okuma işlemleri için DAL (aynı eklentileri paylaşarak) kullanabilirsiniz. Ayrıntılı karşılaştırma için [Repository ve DAL Rehberi](/tr/docs/guides/dal-vs-repository) sayfasına bakın.
:::

## Repository Deseni {#repository-pattern}

### Repository'leri İnce Tutun {#keep-repositories-thin}

Repository'ler yalnızca veri erişimine odaklanmalıdır:

<!-- doc-snippet: skip -->
```typescript
// Good: Data access only
const user = await userRepo.findById(userId)

// Bad: Business logic in repository
const user = await userRepo.findByIdWithValidationAndNotifications(userId)
```

### Fabrika Desenini Kullanın {#use-factory-pattern}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

class UserService {
  constructor(private readonly repos: Repositories) {}
  load(id: number) { return this.repos.users.findById(id) }
}

function userService(db: Kysely<Database>) {
  return new UserService(createRepos(db))
}
```

### Net Şema Sınırları Tanımlayın {#define-clear-schema-boundaries}

```typescript
// Separate schemas for different operations
const schemas = {
  entity: z.object({
    id: z.number(),
    email: z.string().email(),
    createdAt: z.date()
  }),
  create: z.object({
    email: z.string().email(),
    name: z.string().min(1)
  }),
  update: z.object({
    email: z.string().email().optional(),
    name: z.string().min(1).optional()
  })
}
```

## İşlemler (Transactions) {#transactions}

### İlişkili İşlemler İçin Her Zaman Transaction Kullanın {#always-use-transactions-for-related-operations}

<!-- doc-snippet: skip -->
```typescript
// Good: Atomic operations
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)
  const user = await repos.users.create({ ... })
  await repos.profiles.create({ userId: user.id, ... })
})

// Bad: Non-atomic operations
const user = await userRepo.create({ ... })
await profileRepo.create({ userId: user.id, ... })
// If second fails, first is committed!
```

### Transaction'ları Kısa Tutun {#keep-transactions-short}

```typescript
// Good: Prepare outside, execute inside
const userData = await validateData(input)
const externalData = await fetchExternalService(input)

await db.transaction().execute(async trx => {
  // Quick DB operations only
  await trx.insertInto('users').values(userData).execute()
})

// Bad: External calls inside transaction
await db.transaction().execute(async trx => {
  await trx.insertInto('users').values(input).execute()
  await sendEmail(input.email) // External call holds lock!
})
```

## Doğrulama {#validation}

### API Sınırlarında Doğrulama Yapın {#validate-at-api-boundaries}

```typescript
// Good: Validate at API boundary
app.post('/users', async (req, res) => {
  const input = CreateUserSchema.parse(req.body)
  const user = await userRepo.create(input)
  res.json(user)
})

// Bad: Rely only on repository validation
app.post('/users', async (req, res) => {
  try {
    const user = await userRepo.create(req.body) // Unvalidated!
    res.json(user)
  } catch (error) {
    res.status(500).json({ error: String(error) })
  }
})
```

### Doğrulama Kapsamını Kontrol Edin {#control-validation-scope}

Repository doğrulaması ortam değişkeni yerine repository bazında yapılandırılır:

```typescript
const userRepo = factory.create({
  tableName: 'users',
  // Input validation: 'strict' (default) or 'none'
  validationStrategy: 'strict',
  // Result validation: defaults to NODE_ENV === 'development'
  validateDbResults: false
  // ...
})
```

`KYSERA_VALIDATION_MODE` ortam değişkeni (`always` / `never` / `development` / `production`) yalnızca bağımsız doğrulama yardımcılarını (`@kysera/repository` içindeki `getValidationMode()` / `shouldValidate()`) etkiler — repository davranışını değiştirmez.

## Hata Yönetimi {#error-handling}

### Tipli Hatalar Kullanın {#use-typed-errors}

<!-- doc-snippet: skip -->
```typescript
import {
  UniqueConstraintError,
  ForeignKeyError,
  NotNullError,
  parseDatabaseError
} from '@kysera/core'
import { ZodError } from 'zod'

// ✅ Good: Specific error handling with type guards
try {
  await userRepo.create({ email: 'test@test.com' })
} catch (err) {
  // Validation failures surface as the validator's own error type
  // (ZodError when using zodAdapter) — handle them before DB errors
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Invalid input',
      issues: err.issues
    })
  }

  // Parse database-specific errors into typed errors
  const error = parseDatabaseError(err, 'postgres') // or 'mysql', 'sqlite'

  if (error instanceof UniqueConstraintError) {
    return res.status(409).json({
      error: 'Email already exists',
      constraint: error.constraint,
      columns: error.columns,
      table: error.table
    })
  }

  if (error instanceof ForeignKeyError) {
    return res.status(400).json({
      error: 'Referenced record does not exist',
      constraint: error.constraint,
      table: error.table
    })
  }

  if (error instanceof NotNullError) {
    return res.status(400).json({
      error: 'Required field is missing',
      column: error.column,
      table: error.table
    })
  }

  // Unknown error - log and return generic message
  logger.error('Unexpected error', { error })
  return res.status(500).json({ error: 'Internal server error' })
}

// ❌ Bad: Generic error handling
try {
  await userRepo.create(data)
} catch (error) {
  console.log(error) // No specific handling, poor UX
}
```

:::note
`@kysera/repository` bir `ValidationError` **arayüzü** (interface) dışa aktarır (`safeParse` sonuçlarının içindeki hata yapısı: `{ success: false, error: ValidationError }`) — bir sınıf değildir, bu nedenle `instanceof ValidationError` çalışmaz. Doğrulama hatalarını try/catch olmadan ele almak için adaptörünüzde `schema.safeParse(data)` çağırın ve `result.success` değerini kontrol edin.
:::

### Bağlamla Günlükleyin {#log-with-context}

```typescript
import type { KyseraLogger } from '@kysera/core'

try {
  await userRepo.update(userId, data)
} catch (err) {
  logger.error('Failed to update user', {
    userId,
    data: { ...data, password: '[REDACTED]' }, // Redact sensitive fields
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined
  })
  throw err
}
```

### Zarif Bozulma (Graceful Degradation) {#graceful-degradation}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

async function createAppExecutor(db: Kysely<Database>) {
  try {
    // Attempt to create executor with plugins
    return await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])
  } catch (error) {
    logger.warn('Failed to initialize plugins, using base executor', { error })
    // Fallback to executor without plugins
    return await createExecutor(db, [])
  }
}
```

## Sayfalama {#pagination}

### Büyük Veri Setleri İçin İmleç (Cursor) Sayfalaması Kullanın {#use-cursor-pagination-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Good: Cursor pagination for large datasets
const result = await paginateCursor(query, {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Bad: Offset pagination at high pages
const page = 10000 // Skip 200,000 rows!
const result = await paginate(query, { page, limit: 20 })
```

### Uygun İndeksler Oluşturun {#create-appropriate-indexes}

```sql
-- Index for cursor pagination
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## Eklentiler {#plugins}

### Eklentileri Manuel Olarak Sıralamayın {#dont-order-plugins-manually}

```typescript
import { createORM } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

// Array order does NOT matter — execution order is resolved from each
// plugin's priority (higher runs first):
// RLS (1000) → soft-delete (500) → timestamps (100) → audit (50)
const orm = await createORM(db, [
  auditPlugin(),
  timestampsPlugin(),
  softDeletePlugin()
])
```

### Denetim Tablosunu Denetlemeyin {#dont-audit-the-audit-table}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### Eklenti Kaynaklarını Temizleyin {#cleanup-plugin-resources}

Eklentiler kaynaklar (bağlantılar, zamanlayıcılar vb.) ayırabilir. İşiniz bittiğinde her zaman temizleyin:

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...

// Cleanup when shutting down
await destroyExecutor(executor) // Calls plugin.onDestroy() for each plugin that implements it
await db.destroy()              // Then close the underlying connection pool
```

Not: `executor.destroy()` çağrısı Kysely'nin kendi `destroy()` metoduna iletilir — bağlantı havuzunu kapatır ancak eklenti `onDestroy` kancalarını (hooks) **çalıştırmaz**. Eklenti temizliği için `destroyExecutor()` kullanın.

Temizlik gerektiren özel eklentiler için:

```typescript example
import type { Plugin } from '@kysera/executor'

export function myPlugin(): Plugin {
  let interval: NodeJS.Timeout | undefined

  return {
    name: 'my-plugin',
    version: '1.0.0',

    async onInit() {
      // Start background task
      interval = setInterval(() => {
        // Periodic task...
      }, 60000)
    },

    async onDestroy() {
      // Cleanup resources
      if (interval) {
        clearInterval(interval)
      }
    }
  }
}
```

## Performans {#performance}

### Toplu İşlemleri Kullanın {#use-bulk-operations}

```typescript
// Good: Bulk operations (validates all inputs, consistent error behavior)
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } }
])
```

:::note
`bulkUpdate`, tutarlı sıralama ve öngörülebilir hata davranışı sağlamak için güncellemeleri sırayla (tek tek) yürütür. Atomiklik için bir transaction içine alın: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — geri çağırma (callback), transaction'a bağlı bir repository kullanmalıdır (dış repository çağrıları transaction dışına çıkar ve kysely 0.29 sürümünden itibaren tek bağlantılı SQLite üzerinde kilitlenmeye (deadlock) yol açar). Çok sayıda satırla gerçek toplu işlem performansı için Kysely'nin ham sorgu oluşturucusunu tek bir UPDATE ifadesiyle kullanmayı düşünün.
:::

### Debug Eklentisi Belleğini Sınırlayın {#limit-debug-plugin-memory}

```typescript
const debugDb = withDebug(db, {
  maxMetrics: 1000 // Circular buffer prevents memory leaks (default: 1000)
})
```

### Yalnızca Gereken Sütunları Seçin {#select-only-needed-columns}

<!-- doc-snippet: skip -->
```typescript
// Good: Select only needed columns
const users = await db.selectFrom('users').select(['id', 'name']).execute()

// Bad: Select all when only need few
const users = await db.selectFrom('users').selectAll().execute()
const names = users.map(u => u.name)
```

## Güvenlik {#security}

### Kullanıcı Girdisini Temizleyin {#sanitize-user-input}

```typescript standalone
import { z } from 'zod'

const createUserSchema = z.object({
  email: z.string().email().toLowerCase(), // Sanitize
  name: z.string().min(1).max(100).trim(), // Limit
  role: z.enum(['user', 'admin']) // Restrict
})
```

### Parametreli Sorgular Kullanın (SQL Injection Önleme) {#use-parameterized-queries-sql-injection-prevention}

Kysera (Kysely aracılığıyla), SQL enjeksiyonunu önlemek için otomatik olarak parametreli sorgular kullanır:

<!-- doc-snippet: skip -->
```typescript
import { sql } from 'kysely'

// ✅ SAFE: Parameterized query (Kysely default)
const users = await db
  .selectFrom('users')
  .where('email', '=', userInput) // Automatically parameterized
  .execute()

// ✅ SAFE: sql.ref() for dynamic column names
const sortColumn = userInput // e.g., 'created_at'
const users = await db
  .selectFrom('users')
  .selectAll()
  .orderBy(sql.ref(sortColumn)) // Safe dynamic column
  .execute()

// ❌ DANGEROUS: String interpolation in raw SQL
await sql`SELECT * FROM users WHERE email = '${userInput}'`.execute(db)
// SQL injection vulnerability!

// ✅ SAFE: Use sql.raw() with parameterized values
const users = await sql`
  SELECT * FROM users
  WHERE email = ${userInput}
`.execute(db) // Kysely automatically parameterizes ${userInput}

// ❌ DANGEROUS: Template literal with sql.raw()
const query = sql.raw(`SELECT * FROM users WHERE email = '${userInput}'`)
// Vulnerable to SQL injection!

// ✅ SAFE: Use sql.raw() only for SQL fragments, not values
const orderByClause = sql.raw('created_at DESC, id DESC')
const users = await db
  .selectFrom('users')
  .selectAll()
  .orderBy(orderByClause)
  .execute()
```

**Temel Güvenlik Kuralları:**
1. Kullanıcı girdisi için **her zaman Kysely sorgu oluşturucusunu kullanın** (otomatik olarak parametrelendirilir)
2. `sql.raw()` içinde **asla string enterpolasyonu (`${userInput}`) kullanmayın**
3. Dinamik sütun/tablo adları için **`sql.ref()` kullanın**
4. Sorgulardan önce tüm kullanıcı girdilerini **doğrulayın ve temizleyin**
5. Doğrudan kullanıcı girdisi yerine dinamik sütun adları için **izin verilenler listesi (allowlist) kullanın**

```typescript
// Best practice: Allowlist for dynamic sorting
const ALLOWED_SORT_COLUMNS = ['created_at', 'name', 'email'] as const
type SortColumn = typeof ALLOWED_SORT_COLUMNS[number]

function getUsers(sortBy: string) {
  // Validate against allowlist
  if (!ALLOWED_SORT_COLUMNS.includes(sortBy as SortColumn)) {
    throw new Error('Invalid sort column')
  }

  return db
    .selectFrom('users')
    .selectAll()
    .orderBy(sql.ref(sortBy)) // Safe after validation
    .execute()
}
```

### Hassas Verileri Günlüklemeyin {#dont-log-sensitive-data}

```typescript
// ❌ Bad: Logs password
logger.info('User created', { password: user.password })

// ✅ Good: No sensitive data
logger.info('User created', { userId: user.id, email: user.email })

// ✅ Good: Redact sensitive fields
const { password, ...safeData } = userData
logger.info('User data', safeData)
```

## Test Etme {#testing}

### Transaction Tabanlı Testler Kullanın {#use-transaction-based-tests}

<!-- doc-snippet: skip -->
```typescript
it('creates user', async () => {
  await testInTransaction(db, async (trx) => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ ... })
    expect(user.id).toBeDefined()
    // Auto-rollback - no cleanup!
  })
})
```

### Test Verileri İçin Fabrikalar Kullanın {#use-factories-for-test-data}

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

// Sequence factories receive an auto-incrementing counter
const userFactory = createSequenceFactory(seq => ({
  email: `user${seq}@test.com`,
  name: `User ${seq}`
}))

const users = Array.from({ length: 10 }, () => userFactory())
```

Düz `createFactory` ile varsayılan değer fonksiyonları **argüman almaz** (ör. `email: () => randomEmail()`) — numaralandırılmış sıralara ihtiyacınız olduğunda `createSequenceFactory` kullanın.
