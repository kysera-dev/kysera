---
title: "Приложение блога"
description: "Базовый пример CRUD-операций с использованием Kysera"
slug: "/ru/docs/examples/blog-app"
locale: "ru"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# Приложение блога {#blog-application}

Базовый пример, демонстрирующий основные паттерны Kysera на примере блоговой платформы.

## Возможности {#features}

- Паттерн Repository с валидацией Zod
- Мягкое удаление (soft delete) с возможностью восстановления
- Пагинация (на основе смещения и курсора)
- Интеграция проверок состояния (health checks)
- Управление транзакциями
- Обработка ошибок

## Схема базы данных {#database-schema}

В blog-app для описания схемы используются типы TypeScript (а не SQL-выражения CREATE TABLE):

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

## Подключение к базе данных {#database-connection}

В примере используются `@kysera/infra` и `@kysera/debug` для настройки базы данных, готовой к продакшену:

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

### Альтернатива: с плагинами {#alternative-with-plugins}

Для автоматической фильтрации мягкого удаления и других возможностей плагинов:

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

## Реализация репозитория {#repository-implementation}

Этот пример демонстрирует **ручные репозитории** с явными запросами Kysely. Здесь показана ручная фильтрация мягкого удаления, но вы также можете использовать плагины для автоматической фильтрации (см. альтернативный паттерн ниже):

### Репозиторий пользователей {#user-repository}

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

### Альтернативный паттерн: с плагинами {#alternative-pattern-with-plugins}

Для автоматической фильтрации мягкого удаления с помощью `@kysera/executor`:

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

**Ключевые преимущества:**

- Автоматическая фильтрация `deleted_at IS NULL` во всех SELECT-запросах
- Нет риска забыть фильтр в новых запросах
- Единообразное поведение во всех запросах
- По-прежнему можно получить доступ к сырому экземпляру БД через `getRawDb(executor)` для внутренних запросов

## Использование CLI {#cli-usage}

blog-app — это **CLI-демонстрация**. Этот автономный вариант использует репозиторий с плагином мягкого удаления. Передайте выделенный экземпляр базы данных CLI в функцию `main`. При выходе она закрывает этот экземпляр.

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

## Ключевые продемонстрированные паттерны {#key-patterns-demonstrated}

1. **Ручные репозитории** — прямые запросы Kysely без лишних абстракций-обёрток
2. **Паттерн фабрики** — `createUserRepository(executor)` для удобного внедрения зависимостей
3. **Ручное мягкое удаление** — явная фильтрация по `deleted_at` в запросах
4. **Валидация Zod** — типобезопасная валидация входных и выходных данных с помощью `.parse()`
5. **Функции-мапперы** — разделение преобразования строк базы данных в доменные типы
6. **Валидация с учётом окружения** — валидация результатов базы данных только в среде разработки
7. **Пагинация** — встроенная offset-пагинация с помощью `paginate()` из `@kysera/core`
8. **Проверки состояния (Health checks)** — мониторинг для продакшена с `checkDatabaseHealth()` из `@kysera/infra`
9. **Инструментация отладки** — логирование запросов и отслеживание производительности с `@kysera/debug`
10. **Корректное завершение работы (Graceful shutdown)** — правильное освобождение соединений с `@kysera/infra`

## Запуск примера {#running-the-example}

Полное готовое к запуску приложение находится в репозитории по адресу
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

Пример выполнит следующие шаги:

1. Проверит состояние базы данных
2. Создаст пользователя
3. Найдёт пользователя по email
4. Обновит данные пользователя
5. Выведет список пользователей с пагинацией
6. Выполнит мягкое удаление и восстановит пользователя

## Структура проекта {#project-structure}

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

## Чем это отличается от традиционных ORM? {#whats-different-from-traditional-orms}

Kysera — не традиционная ORM. В отличие от ORM с маппингом сущностей, Unit of Work и Identity Map, Kysera предоставляет:

- **Никакой магии** — явные запросы Kysely вместо автогенерируемых методов
- **Типобезопасность** — полный вывод типов TypeScript без декораторов
- **Ручной контроль** — вы пишете запросы, а Kysera предоставляет утилиты
- **Лёгковесность** — никаких накладных расходов во время выполнения, только типобезопасные хелперы
- **Гибкость** — используйте ровно столько возможностей, сколько вам нужно
