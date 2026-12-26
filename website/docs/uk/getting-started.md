---
title: "Початок роботи"
description: "Встановіть Kysera, налаштуйте драйвер і виконайте свій перший запит PostgreSQL"
slug: "/uk/docs/getting-started"
locale: "uk"
canonicalId: "getting-started"
canonicalSha256: "0ce78d73cdd96e50"
---

# Початок роботи {#getting-started}

Встановіть Kysera 0.10.7 і виконайте запит PostgreSQL за допомогою патерну Repository або функціонального рівня доступу до даних (DAL).

## Встановлення {#installation}

### Передумови {#prerequisites}

- **Середовище виконання**: Node.js >=22.0.0 для бібліотек і >=22.18.0 для CLI та стартових шаблонів. Див. [підтримку середовищ виконання](/uk/docs/guides/runtimes) для Bun і Deno.
- **TypeScript**: ^6.0.3 (рекомендовано)
- **Система модулів**: лише ESM (без CommonJS)

Реєстр Omnitron обслуговує `@kysera/*`, `@xec-sh/*` та `@omnitron-dev/*`, а також проксує публічні сторонні пакети. Для їхнього встановлення не потрібні ані обліковий запис, ані токен. Залиште сторонні приватні області (scopes) прив'язаними до їхніх авторизованих реєстрів перед зміною реєстру за замовчуванням. Додайте наведені нижче налаштування до конфігурації проєкту.

Для npm використовуйте файл `.npmrc` проєкту.

```ini
registry=https://registry.omnitron.dev/
```

Для pnpm 12 налаштуйте реєстр за замовчуванням і реєстри областей у `pnpm-workspace.yaml`.

```yaml
registries:
  https://registry.omnitron.dev/:
    scopes: ["@", "@omnitron-dev", "@xec-sh", "@kysera"]
```

Підтримуйте всі пакети Kysera на одному релізі. Додавайте lock-файл до коміту. Якщо ваш менеджер пакетів застосовує мінімальний вік релізу (minimum release age), дочекайтеся, поки версія стане доступною для встановлення.

### Крок 1: Встановіть базові залежності {#step-1-install-core-dependencies}

```bash
# PostgreSQL
npm install kysely@^0.29.10 pg@^8.23.1
npm install -D @types/pg@^8.23.1

# MySQL
# npm install kysely@^0.29.10 mysql2@^3.27.0

# SQLite
# npm install kysely@^0.29.10 better-sqlite3@^13.2.0
# npm install -D @types/better-sqlite3@^9.6.0
```

### Крок 2: Встановіть основу Kysera {#step-2-install-kysera-foundation}

```bash
npm install --save-exact @kysera/core@0.10.7 @kysera/executor@0.10.7
```

### Крок 3: Оберіть патерн (або використовуйте обидва) {#step-3-choose-your-pattern-or-use-both}

```bash
# Repository pattern (structured CRUD with validation)
npm install --save-exact @kysera/repository@0.10.7

# Functional DAL (type-inferred queries with context)
npm install --save-exact @kysera/dal@0.10.7

# Or install both for CQRS-lite pattern
```

### Крок 4: Додайте валідацію (опціонально) {#step-4-add-validation-optional}

```bash
# Choose one validation library or none
npm install zod@^4.6.7                     # Popular schema validation (recommended)
# OR: npm install valibot                  # Lightweight alternative
# OR: npm install @sinclair/typebox        # JSON Schema based
```

### Крок 5: Додайте плагіни (опціонально) {#step-5-add-plugins-optional}

```bash
npm install --save-exact @kysera/soft-delete@0.10.7
npm install --save-exact @kysera/audit@0.10.7
npm install --save-exact @kysera/timestamps@0.10.7
npm install --save-exact @kysera/rls@0.10.7
```

### Крок 6: Додайте інфраструктуру (опціонально) {#step-6-add-infrastructure-optional}

```bash
npm install --save-exact @kysera/infra@0.10.7
npm install --save-exact @kysera/debug@0.10.7
npm install --save-exact @kysera/dialects@0.10.7       # Adapter and introspection helpers
npm install --save-dev --save-exact @kysera/testing@0.10.7  # Test utilities
npm install --save-exact @kysera/migrations@0.10.7 zod@4.6.7  # Zod is a required peer for migrations
```

## Швидкий старт {#quick-start}

У прикладах використовуються PostgreSQL, `@kysera/soft-delete` та `@kysera/timestamps`. Приклад із репозиторієм також використовує Zod. Встановіть у `DATABASE_URL` рядок підключення до вашої бази даних.

### 1. Визначте схему бази даних {#1-define-your-database-schema}

Ці інтерфейси описують наявні таблиці. Створіть їх заздалегідь зі згенерованими первинними ключами, обмеженням унікальності для `users.email`, зовнішнім ключем із `posts.user_id` на `users.id`, значеннями за замовчуванням для міток часу `created_at` і `updated_at`, а також nullable-стовпцями `deleted_at`.

```typescript
import type { Generated } from 'kysely'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

### 2. Створіть підключення до бази даних {#2-create-database-connection}

```typescript
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
```

### 3. Створіть виконавець (Executor) із плагінами {#3-create-executor-with-plugins}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])
```

М'яке видалення (soft delete) фільтрує відповідні виклики `selectFrom`, `updateTable` та `deleteFrom` через виконавець. Плагін міток часу розширює операції запису репозиторію. Прямі вставки через DAL нижче покладаються на значення за замовчуванням у базі даних.

### 4. Варіант A: Патерн Repository {#4-option-a-repository-pattern}

```typescript
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { z } from 'zod'

// Define validation schemas
const userSchema = z.object({
  email: z.email(),
  name: z.string().min(1),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Create repository
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users' as const,
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>
```

### 4. Варіант B: Патерн функціонального DAL {#4-option-b-functional-dal-pattern}

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define queries with type inference
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listUsers = createQuery((ctx: DbContext<Database>, limit: number = 10) =>
  ctx.db.selectFrom('users').selectAll().orderBy('id').limit(limit).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

const createPost = createQuery((
  ctx: DbContext<Database>,
  data: { user_id: number; title: string; content: string }
) => ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow())

// Share the executor's query interceptors.
const ctx = createContext(executor)
```

### 5. Використовуйте обраний патерн {#5-use-your-chosen-pattern}

#### Використання патерну Repository {#using-repository-pattern}

```typescript
// Create a user (timestamps added automatically)
const user = await userRepo.create({
  email: 'john@example.com',
  name: 'John Doe'
})
// Result: { id: 1, email: '...', name: '...', created_at: Date, updated_at: Date, deleted_at: null }

// Find user by ID
const foundUser = await userRepo.findById(user.id)

// Update user (updated_at set automatically)
const updated = await userRepo.update(user.id, {
  name: 'John Smith'
})

// List all users (soft-deleted automatically excluded)
const users = await userRepo.findAll()

// Paginated listing — compose paginate() from @kysera/core with any query
import { paginate } from '@kysera/core'
const page = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), {
  page: 1,
  limit: 10
})
// page: { data, pagination: { page, limit, total, totalPages, hasNext, hasPrev } }

// Soft delete user (sets deleted_at instead of removing)
await userRepo.softDelete(user.id)

// Include soft-deleted records
const allUsers = await userRepo.findAllWithDeleted()

// Restore soft-deleted user
await userRepo.restore(user.id)
```

#### Використання патерну функціонального DAL {#using-functional-dal-pattern}

```typescript
// Use a different address if you ran the repository example too.
const user = await createUser(ctx, {
  email: 'john.dal@example.com',
  name: 'John Doe'
})
// PostgreSQL supplies the timestamp defaults.

const foundUser = await getUser(ctx, user.id)
// executeTakeFirst() returns undefined if the row is missing or soft-deleted.

const users = await listUsers(ctx, 20)
// Automatically excludes soft-deleted records
```

## Використання транзакцій {#using-transactions}

### Патерн Repository із транзакціями {#repository-pattern-with-transactions}

Використовуйте транзакцію з колбека для кожної операції. Виклик `orm.createRepository()` на зовнішньому ORM усередині колбека все одно прив'яже репозиторій до зовнішнього виконавця.

```typescript
await executor.transaction().execute(async trx => {
  const txUsers = userRepo.withTransaction(trx)
  const user = await txUsers.create({ email: 'jane@example.com', name: 'Jane Doe' })
  await trx.insertInto('posts').values({
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  }).execute()
  // An exception rolls back both writes.
})
```

### Функціональний DAL із транзакціями {#functional-dal-with-transactions}

```typescript
import { withTransaction } from '@kysera/dal'

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  // All queries use the same transaction
  const user = await createUser(txCtx, {
    email: 'jane.dal@example.com',
    name: 'Jane Doe'
  })

  const post = await createPost(txCtx, {
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  })

  // If error occurs, both operations roll back
})
```

## Поєднання кількох плагінів {#combining-multiple-plugins}

Виконавець ділиться перехоплювачами запитів (query interceptors) з обома патернами. Розширення репозиторіїв виконуються під час створення репозиторіїв через ORM. Перед увімкненням аудиту [створіть таблицю аудиту](/uk/docs/plugins/audit).

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'
import { createORM } from '@kysera/repository'
import { createContext } from '@kysera/dal'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at'
  }),
  auditPlugin({
    getUserId: () => currentUser ? String(currentUser.id) : null,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Now use with Repository pattern
const orm = await createORM<Database>(executor)
const userRepo = orm.createRepository(createUserRepository)

// OR use with DAL pattern
const ctx = createContext(executor)

// Both paths filter soft-deleted rows.
// Only the repository applies timestamp and audit extensions.
```

### Методи плагінів {#plugin-specific-methods}

Деякі плагіни додають методи до репозиторіїв:

```typescript
// Soft delete methods (Repository pattern only)
await userRepo.softDelete(userId)        // Sets deleted_at timestamp
await userRepo.restore(userId)           // Clears deleted_at
await userRepo.findAllWithDeleted()      // Include soft-deleted records
await userRepo.findDeleted()             // Only soft-deleted records

// Audit methods (Repository pattern only)
const history = await userRepo.getAuditHistory(userId)
const entry = await userRepo.getAuditLog(auditId)
await userRepo.restoreFromAudit(auditId) // Restore old values

// Query filtering (works in both Repository and DAL)
const users = await listUsers(ctx)        // Automatically excludes soft-deleted
```

## Перевірки стану (Health Checks) {#health-checks}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

// Monitor the same pool that the Kysely dialect uses.
const metricsPool = createMetricsPool(pool)

const health = await checkDatabaseHealth(db, metricsPool)
console.log(health)
// {
//   status: 'healthy',
//   checks: [{ name: 'database', status: 'pass', message: '...' }],
//   metrics: {
//     checkLatency: 12,
//     poolMetrics: {
//       totalConnections: 10, activeConnections: 2,
//       idleConnections: 8, waitingRequests: 0
//     }
//   },
//   timestamp: Date
// }
```

## Обробка помилок {#error-handling}

```typescript
import { DatabaseError, UniqueConstraintError, ForeignKeyError, NotFoundError } from '@kysera/core'
import { ZodError } from 'zod'

try {
  await userRepo.create({ email: 'duplicate@example.com', name: 'User' })
} catch (error) {
  if (error instanceof ZodError) {
    // Validation error from Zod schema
    console.error('Invalid input:', error.issues)
  } else if (error instanceof UniqueConstraintError) {
    console.error('Email already exists:', error.constraint)
  } else if (error instanceof ForeignKeyError) {
    console.error('Referenced record not found:', error.constraint)
  } else if (error instanceof NotFoundError) {
    console.error('Record not found')
  } else if (error instanceof DatabaseError) {
    console.error('Database error:', error.code, error.detail)
  } else {
    throw error
  }
}
```

## Пагінація {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset-based pagination
const page1 = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), { page: 1, limit: 20 })

// Cursor-based pagination (more efficient for large datasets)
const activeUsers = executor.selectFrom('users').selectAll()
const orderBy = [
  { column: 'created_at' as const, direction: 'desc' as const },
  { column: 'id' as const, direction: 'desc' as const }
]
const result = await paginateCursor(activeUsers, { orderBy, limit: 20 })
if (result.pagination.nextCursor) {
  const nextPage = await paginateCursor(activeUsers, {
    orderBy,
    limit: 20,
    cursor: result.pagination.nextCursor
  })
  console.log(nextPage.data)
}
```

## Патерн CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

Повторно використовуйте виконавець і репозиторій із попереднього прикладу PostgreSQL. Застосуйте умову м'якого видалення приєднаної таблиці в самому `join`, щоб користувачі без видимих постів залишалися в результаті.

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define complex read queries with DAL
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', join =>
      join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null)
    )
    .select(({ fn }) => [
      'users.id',
      'users.name',
      fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Both the write and the read use the same transaction.
await executor.transaction().execute(async trx => {
  const user = await userRepo.withTransaction(trx).create({ email: 'test@example.com', name: 'Test' })
  const stats = await getDashboardStats(createContext(trx), user.id)
  console.log(stats)
})
```

## Наступні кроки {#next-steps}

- [Основні концепції](/uk/docs/core-concepts/overview) — зрозумійте архітектуру
- [Уніфікований рівень виконання](/uk/docs/api/executor) — дізнайтеся про @kysera/executor
- [Патерн Repository](/uk/docs/core-concepts/repository-pattern) — глибоке занурення в репозиторії
- [Функціональний DAL](/uk/docs/api/dal) — типобезпечні функціональні запити
- [Плагіни](/uk/docs/plugins/overview) — ознайомтеся з доступними плагінами
- [Найкращі практики](/uk/docs/guides/best-practices) — готові до продакшну патерни
- [Довідник API](/uk/docs/api/overview) — перегляньте всі пакети
- [CLI](/uk/docs/cli/overview) — ініціалізуйте проєкт і запускайте міграції
