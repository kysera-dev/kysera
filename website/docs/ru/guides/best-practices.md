---
title: "Лучшие практики"
description: "Готовые к продакшену паттерны для Kysera"
slug: "/ru/docs/guides/best-practices"
locale: "ru"
canonicalId: "guides/best-practices"
canonicalSha256: "f483c6a870cdc96a"
---

# Лучшие практики {#best-practices}

Рекомендации по эффективному использованию Kysera в продакшен-приложениях.

## Выбор паттерна доступа к данным {#choosing-data-access-pattern}

### Репозиторий против функционального DAL {#repository-vs-functional-dal}

Выберите паттерн, подходящий для вашей задачи:

| Сценарий использования                                                      | Рекомендуемый вариант                     |
| --------------------------------------------------------------------------- | ----------------------------------------- |
| Нужны плагины расширения репозитория (`audit.restore()`, временные метки)   | **Repository**                            |
| Нужны плагины-перехватчики запросов (мягкое удаление, фильтрация RLS)       | **Repository или DAL с `createExecutor`** |
| Мультитенантное приложение с RLS                                            | **Repository или DAL с `createExecutor`** |
| Сложные пользовательские запросы, аналитика                                 | **DAL**                                   |
| Архитектура вертикальных срезов (Vertical Slice Architecture)               | **DAL**                                   |
| Команда предпочитает ООП-паттерны                                           | **Repository**                            |
| Команда предпочитает функциональные паттерны                                | **DAL**                                   |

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
Вы можете комбинировать оба паттерна с помощью подхода **CQRS-lite** через `orm.transaction()`. Используйте Repository для записи (с полной поддержкой плагинов) и DAL для сложных чтений (с теми же плагинами). Подробное сравнение см. в [руководстве по Repository и DAL](/ru/docs/guides/dal-vs-repository).
:::

## Паттерн Repository {#repository-pattern}

### Держите репозитории тонкими {#keep-repositories-thin}

Репозитории должны отвечать исключительно за доступ к данным:

<!-- doc-snippet: skip -->
```typescript
// Good: Data access only
const user = await userRepo.findById(userId)

// Bad: Business logic in repository
const user = await userRepo.findByIdWithValidationAndNotifications(userId)
```

### Используйте паттерн фабрики {#use-factory-pattern}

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

### Чётко определяйте границы схемы {#define-clear-schema-boundaries}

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

## Транзакции {#transactions}

### Всегда используйте транзакции для связанных операций {#always-use-transactions-for-related-operations}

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

### Держите транзакции короткими {#keep-transactions-short}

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

## Валидация {#validation}

### Валидируйте данные на границах API {#validate-at-api-boundaries}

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

### Контролируйте область действия валидации {#control-validation-scope}

Валидация репозитория настраивается индивидуально для каждого репозитория, а не через переменную окружения:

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

Переменная окружения `KYSERA_VALIDATION_MODE` (`always` / `never` / `development` / `production`) влияет только на автономные хелперы валидации (`getValidationMode()` / `shouldValidate()` из `@kysera/repository`) — она не изменяет поведение репозитория.

## Обработка ошибок {#error-handling}

### Используйте типизированные ошибки {#use-typed-errors}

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
`@kysera/repository` экспортирует **интерфейс** `ValidationError` (структуру ошибки внутри результатов `safeParse`: `{ success: false, error: ValidationError }`) — это не класс, поэтому проверка `instanceof ValidationError` не работает. Чтобы обрабатывать ошибки валидации без `try/catch`, вызывайте `schema.safeParse(data)` у вашего адаптера и проверяйте `result.success`.
:::

### Логируйте с контекстом {#log-with-context}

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

### Плавная деградация (Graceful Degradation) {#graceful-degradation}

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

## Пагинация {#pagination}

### Используйте курсорную пагинацию для больших наборов данных {#use-cursor-pagination-for-large-datasets}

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

### Создавайте подходящие индексы {#create-appropriate-indexes}

```sql
-- Index for cursor pagination
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## Плагины {#plugins}

### Не упорядочивайте плагины вручную {#dont-order-plugins-manually}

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

### Не аудируйте таблицу аудита {#dont-audit-the-audit-table}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### Очищайте ресурсы плагинов {#cleanup-plugin-resources}

Плагины могут выделять ресурсы (соединения, таймеры и т. д.). Всегда освобождайте их по завершении работы:

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...

// Cleanup when shutting down
await destroyExecutor(executor) // Calls plugin.onDestroy() for each plugin that implements it
await db.destroy()              // Then close the underlying connection pool
```

Примечание: `executor.destroy()` делегирует вызов собственному методу `destroy()` в Kysely — он закрывает пул соединений, но **не** запускает хуки `onDestroy` плагинов. Для очистки ресурсов плагинов используйте `destroyExecutor()`.

Для пользовательских плагинов, требующих очистки:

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

## Производительность {#performance}

### Используйте массовые операции {#use-bulk-operations}

```typescript
// Good: Bulk operations (validates all inputs, consistent error behavior)
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } }
])
```

:::note
`bulkUpdate` выполняет обновления последовательно (по одному), чтобы гарантировать предсказуемый порядок и поведение при ошибках. Для атомарности оборачивайте вызов в транзакцию: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — внутри колбэка обязательно должен использоваться репозиторий, привязанный к транзакции (вызовы внешнего репозитория выходят за пределы транзакции и, начиная с kysely 0.29, приводят к взаимоблокировке при использовании SQLite с одним соединением). Для максимальной пакетной производительности на большом количестве строк рассмотрите использование конструктора сырых запросов Kysely с одним оператором UPDATE.
:::

### Ограничивайте память плагина отладки {#limit-debug-plugin-memory}

```typescript
const debugDb = withDebug(db, {
  maxMetrics: 1000 // Circular buffer prevents memory leaks (default: 1000)
})
```

### Выбирайте только необходимые столбцы {#select-only-needed-columns}

<!-- doc-snippet: skip -->
```typescript
// Good: Select only needed columns
const users = await db.selectFrom('users').select(['id', 'name']).execute()

// Bad: Select all when only need few
const users = await db.selectFrom('users').selectAll().execute()
const names = users.map(u => u.name)
```

## Безопасность {#security}

### Санитизируйте пользовательский ввод {#sanitize-user-input}

```typescript standalone
import { z } from 'zod'

const createUserSchema = z.object({
  email: z.string().email().toLowerCase(), // Sanitize
  name: z.string().min(1).max(100).trim(), // Limit
  role: z.enum(['user', 'admin']) // Restrict
})
```

### Используйте параметризованные запросы (защита от SQL-инъекций) {#use-parameterized-queries-sql-injection-prevention}

Kysera (через Kysely) автоматически использует параметризованные запросы для предотвращения SQL-инъекций:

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

**Ключевые правила безопасности:**
1. **Всегда используйте конструктор запросов Kysely** для пользовательского ввода (автоматическая параметризация)
2. **Никогда не используйте интерполяцию строк** (`${userInput}`) внутри `sql.raw()`
3. **Используйте `sql.ref()`** для динамических имён столбцов и таблиц
4. **Валидируйте и санитизируйте** весь пользовательский ввод перед выполнением запросов
5. **Используйте белые списки (allowlist)** для динамических имён столбцов вместо прямой подстановки пользовательского ввода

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

### Не логируйте конфиденциальные данные {#dont-log-sensitive-data}

```typescript
// ❌ Bad: Logs password
logger.info('User created', { password: user.password })

// ✅ Good: No sensitive data
logger.info('User created', { userId: user.id, email: user.email })

// ✅ Good: Redact sensitive fields
const { password, ...safeData } = userData
logger.info('User data', safeData)
```

## Тестирование {#testing}

### Используйте тесты на основе транзакций {#use-transaction-based-tests}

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

### Используйте фабрики для тестовых данных {#use-factories-for-test-data}

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

// Sequence factories receive an auto-incrementing counter
const userFactory = createSequenceFactory(seq => ({
  email: `user${seq}@test.com`,
  name: `User ${seq}`
}))

const users = Array.from({ length: 10 }, () => userFactory())
```

При использовании обычной `createFactory` функции значений по умолчанию не принимают **никаких аргументов** (например, `email: () => randomEmail()`) — если вам нужны нумерованные последовательности, используйте `createSequenceFactory`.
