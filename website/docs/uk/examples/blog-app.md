---
title: "Застосунок блогу"
description: "Базовий приклад CRUD із використанням Kysera"
slug: "/uk/docs/examples/blog-app"
locale: "uk"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# Застосунок блогу {#blog-application}

Базовий приклад, що демонструє основні патерни Kysera для платформи блогу.

## Можливості {#features}

- Патерн Repository із валідацією Zod
- М'яке видалення (soft delete) з можливістю відновлення
- Пагінація (на основі зміщення та курсора)
- Інтеграція перевірок стану (health checks)
- Керування транзакціями
- Обробка помилок

## Схема бази даних {#database-schema}

Застосунок блогу використовує типи TypeScript для визначення схеми (а не інструкції SQL CREATE TABLE):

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

## Підключення до бази даних {#database-connection}

Приклад використовує `@kysera/infra` та `@kysera/debug` для налаштування бази даних, готового до продакшену:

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

### Альтернатива: із плагінами {#alternative-with-plugins}

Для автоматичної фільтрації м'якого видалення та інших можливостей плагінів:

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

## Реалізація репозиторію {#repository-implementation}

Цей приклад демонструє **написані вручну репозиторії** з явними запитами Kysely. У прикладі показано ручну фільтрацію м'якого видалення, але ви також можете використовувати плагіни для автоматичної фільтрації (дивіться альтернативний патерн нижче):

### Репозиторій користувачів {#user-repository}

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

### Альтернативний патерн: із плагінами {#alternative-pattern-with-plugins}

Для автоматичної фільтрації м'якого видалення за допомогою `@kysera/executor`:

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

**Основні переваги:**

- Автоматична фільтрація `deleted_at IS NULL` у всіх запитах SELECT
- Немає ризику забути фільтр у нових запитах
- Узгоджена поведінка в усіх запитах
- Усе ще можна отримати доступ до сирого екземпляра БД через `getRawDb(executor)` для внутрішніх запитів

## Використання в CLI {#cli-usage}

Застосунок блогу — це **CLI-демонстрація**. Цей автономний варіант використовує репозиторій із плагіном м'якого видалення. Передайте виділений екземпляр бази даних CLI у `main`. Він закриває цей екземпляр після завершення роботи.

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

## Продемонстровані ключові патерни {#key-patterns-demonstrated}

1. **Написані вручну репозиторії** — прямі запити Kysely без обгорткових абстракцій
2. **Фабричний патерн** — `createUserRepository(executor)` для простого впровадження залежностей
3. **Ручне м'яке видалення** — явна фільтрація `deleted_at` у запитах
4. **Валідація Zod** — типобезпечна валідація вхідних і вихідних даних за допомогою `.parse()`
5. **Функції-мапери** — відокремлення перетворення рядків бази даних у доменні типи
6. **Валідація з урахуванням середовища** — валідація результатів бази даних лише в середовищі розробки
7. **Пагінація** — вбудована пагінація за зміщенням із `paginate()` із `@kysera/core`
8. **Перевірки стану** — готовий до продакшену моніторинг із `checkDatabaseHealth()` із `@kysera/infra`
9. **Інструментація налагодження** — логування запитів і відстеження продуктивності з `@kysera/debug`
10. **Коректне завершення роботи** — належне очищення з'єднань за допомогою `@kysera/infra`

## Запуск прикладу {#running-the-example}

Повний виконуваний застосунок міститься в репозиторії за адресою
[examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app).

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

Приклад виконає такі дії:

1. Перевірить стан бази даних
2. Створить користувача
3. Знайде користувача за електронною поштою
4. Оновить користувача
5. Виведе список користувачів із пагінацією
6. М'яко видалить і відновить користувача

## Структура проєкту {#project-structure}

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

## Чим це відрізняється від традиційних ORM? {#whats-different-from-traditional-orms}

Kysera — не традиційна ORM. На відміну від ORM із відображенням сутностей (entity mapping), Unit of Work та Identity Map, Kysera надає:

- **Жодної магії** — явні запити Kysely, а не автогенеровані методи
- **Типобезпечність** — повне виведення типів TypeScript без декораторів
- **Ручний контроль** — ви пишете запити, а Kysera надає утиліти
- **Легковаговість** — жодних накладних витрат під час виконання, лише типобезпечні помічники
- **Гнучкість** — використовуйте рівно стільки, скільки вам потрібно
