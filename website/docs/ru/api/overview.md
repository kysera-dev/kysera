---
title: "Обзор API"
description: "Обзор справочника API для всех пакетов Kysera"
slug: "/ru/docs/api/overview"
locale: "ru"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# Справочник API {#api-reference}

Полная документация API для всех пакетов Kysera.

:::info{title="Что такое Kysera?"}
Kysera — это **типобезопасный набор инструментов для доступа к данным**, построенный поверх Kysely, а не традиционная ORM. Он предоставляет композируемые паттерны (Repository, DAL) и плагины для типичных задач работы с базами данных, сохраняя легковесную философию Kysely и полный контроль над SQL.
:::

:::tip{title="Единый слой выполнения"}
В Kysera теперь реализован **единый слой выполнения** (Unified Execution Layer) на базе `@kysera/executor`. Этот базовый пакет позволяет плагинам бесшовно работать как с паттерном Repository, так и с DAL благодаря перехвату запросов. [Подробнее об архитектуре](#architecture-overview).
:::

## Обзор архитектуры {#architecture-overview}

Kysera построена по многослойной архитектуре, в основе которой лежит `@kysera/executor`:

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**Ключевые концепции:**

- **@kysera/executor** оборачивает экземпляры Kysely, добавляя возможности перехвата запросов плагинами
- **Перехватчики запросов** (например, фильтры мягкого удаления и политики RLS) применяются к поддерживаемым вызовам построителя запросов через executor как в коде Repository, так и в DAL. См. [ограничения перехвата](/ru/docs/api/executor#limitations).
- **Расширения репозиториев** предоставляют такие методы, как `repo.softDelete()` и `repo.restore()`, а также оборачивают операции записи репозитория для управления временными метками и ведения журнала аудита.

## Список пакетов {#package-index}

### Основные пакеты {#core-packages}

| Пакет                                         | Описание                                            | Размер бандла |
| --------------------------------------------- | --------------------------------------------------- | -------------- |
| [@kysera/core](/ru/docs/api/core)             | Базовые утилиты — ошибки, пагинация, логгер, типы   | ~8 KB          |
| [@kysera/executor](/ru/docs/api/executor)     | **Основа**: единый слой выполнения плагинов         | ~8 KB          |
| [@kysera/repository](/ru/docs/api/repository) | Паттерн Repository с валидацией                     | ~22 KB         |
| [@kysera/dal](/ru/docs/api/dal)               | Функциональный слой доступа к данным (DAL)          | ~4 KB          |

### Инфраструктурные пакеты {#infrastructure-packages}

| Пакет                                         | Описание                                                               | Размер бандла |
| --------------------------------------------- | ---------------------------------------------------------------------- | -------------- |
| [@kysera/infra](/ru/docs/api/infra)           | Проверки состояния, повторы, circuit breaker, завершение работы        | ~12 KB         |
| [@kysera/dialects](/ru/docs/api/dialects)     | Утилиты для конкретных диалектов — PostgreSQL, MySQL, SQLite, MSSQL    | ~22 KB         |
| [@kysera/debug](/ru/docs/api/debug)           | Логирование запросов, профилирование, форматирование SQL               | ~5 KB          |
| [@kysera/testing](/ru/docs/api/testing)       | Утилиты и фабрики для тестирования                                     | ~6 KB          |
| [@kysera/migrations](/ru/docs/api/migrations) | Система миграций базы данных                                           | ~12 KB         |

### Пакеты плагинов {#plugin-packages}

| Пакет                                           | Описание                                                 | Размер бандла |
| ----------------------------------------------- | -------------------------------------------------------- | -------------- |
| [@kysera/soft-delete](/ru/docs/api/soft-delete) | Функциональность мягкого удаления                        | ~4 KB          |
| [@kysera/timestamps](/ru/docs/api/timestamps)   | Автоматическое управление временными метками             | ~4 KB          |
| [@kysera/audit](/ru/docs/api/audit)             | Комплексное ведение журнала аудита                       | ~12 KB         |
| [@kysera/rls](/ru/docs/api/rls)                 | Безопасность на уровне строк (RLS) для мультитенантности | ~53 KB         |

## @kysera/core {#kyseracore}

Базовые утилиты, включая обработку ошибок, пагинацию и логирование.

| Модуль                                        | Описание                               |
| --------------------------------------------- | -------------------------------------- |
| [Ошибки](/ru/docs/api/core/errors)            | Разбор ошибок различных баз данных     |
| [Пагинация](/ru/docs/api/core/pagination)     | Пагинация по смещению и курсору        |
| [Логгер](/ru/docs/api/core/logger)            | Настраиваемый интерфейс логирования    |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Зависимости пакетов {#package-dependencies}

Понимание иерархии зависимостей поможет выбрать нужные пакеты. Сплошные стрелки обозначают зависимости времени выполнения (runtime dependencies); пунктирные — peer-зависимости или импорты только типов:

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

Все четыре пакета плагинов зависят от `@kysera/core` во время выполнения и объявляют `@kysera/executor` обязательной peer-зависимостью для интерфейса `Plugin`; кроме того, `@kysera/audit`, `@kysera/rls` и `@kysera/timestamps` объявляют `@kysera/repository` как peer-зависимость для своих расширений репозиториев. На инфраструктурном уровне каждый пакет зависит от `@kysera/core`, а `@kysera/testing` дополнительно объявляет `@kysera/executor` и `better-sqlite3` как peer-зависимости.

:::note
`@kysera/core` указывает `@kysera/executor` в своих npm `dependencies`, но импортирует оттуда только типы — код времени выполнения executor не попадает в бандлы core.
:::

**Возможности плагинов:**

| Возможность плагина                             | Работает с Repository | Работает с DAL        |
| ----------------------------------------------- | --------------------- | --------------------- |
| Перехватчики запросов (`interceptQuery`)        | ✅ Да                 | ✅ Да (через executor) |
| Расширения репозиториев (`extendRepository`)    | ✅ Да                 | ❌ Нет                |

**Примеры:**

- `@kysera/soft-delete`: автоматическая фильтрация работает в обоих вариантах; метод `repo.softDelete()` — только в Repository
- `@kysera/rls`: политики RLS работают в обоих вариантах; методы валидации — только в Repository
- `@kysera/timestamps`: только Repository (перехват запросов не требуется)
- `@kysera/audit`: только Repository (перехват запросов не требуется)

## @kysera/executor {#kyseraexecutor}

**Базовый пакет** — единый слой выполнения плагинов, позволяющий им работать как с паттерном Repository, так и с DAL. [Полная документация →](/ru/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Основная идея:** оборачивает экземпляры Kysely механизмом перехвата плагинами, позволяя автоматически модифицировать запросы (фильтрация, политики) перед выполнением с сохранением полной типобезопасности.

**Ключевые возможности:**

- Нулевые накладные расходы, если не зарегистрировано ни одного плагина-перехватчика
- Автоматическая валидация плагинов (конфликты, зависимости, циклические зависимости)
- Распространение на транзакции — плагины автоматически работают внутри транзакций
- Приоритеты плагинов и разрешение зависимостей
- `getRawDb()` для обхода перехватчиков при необходимости

**Краткий пример:**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

Типобезопасная реализация паттерна Repository с полной поддержкой плагинов. [Полная документация →](/ru/docs/api/repository)

| Модуль                                             | Описание                     |
| -------------------------------------------------- | ---------------------------- |
| [Фабрика](/ru/docs/api/repository/factory)         | Функции-фабрики репозиториев |
| [Валидация](/ru/docs/api/repository/validation)    | Утилиты валидации            |
| [Типы](/ru/docs/api/repository/types)              | Определения типов            |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Интеграция с плагинами:** внутри использует `@kysera/executor`, поддерживая как перехватчики запросов (`interceptQuery`), так и расширения репозиториев (`extendRepository`).

## @kysera/dal {#kyseradal}

Функциональный слой доступа к данным (DAL) для композируемых запросов с поддержкой перехватчиков запросов через `KyseraExecutor`. [Полная документация →](/ru/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Интеграция с плагинами:** работает совместно с `@kysera/executor` для поддержки плагинов-перехватчиков запросов (мягкое удаление, RLS и др.). Плагины расширения репозиториев в DAL недоступны.

## @kysera/dialects {#kyseradialects}

Утилиты для конкретных диалектов PostgreSQL, MySQL, SQLite и MSSQL. [Полная документация →](/ru/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**Основная идея:** предоставляет единый интерфейс адаптера для операций, специфичных для диалекта, позволяя писать переносимый код для PostgreSQL, MySQL, SQLite и MSSQL.

**Ключевые возможности:**

- Единый интерфейс адаптера для всех поддерживаемых диалектов
- Разбор и формирование URL подключения
- Интроспекция базы данных (tableExists, getTableColumns, getTables)
- Определение ошибок (ограничения уникальности, внешнего ключа, NOT NULL)
- SQL-хелперы для конкретных диалектов (escapeIdentifier, getCurrentTimestamp, formatDate)
- Утилиты для тестирования (truncateAllTables, getDatabaseSize)

**Краткий пример:**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

Инфраструктурные утилиты для продакшен-приложений.

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

Утилиты для отладки и профилирования.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Утилиты для тестирования приложений на Kysera.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Система миграций базы данных.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Пакеты плагинов {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Пометка записей как удалённых без их физического удаления.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Автоматическое управление временными метками.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Комплексное ведение журнала аудита.

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

Безопасность на уровне строк (Row-Level Security) для мультитенантных приложений.

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## Краткий справочник {#quick-reference}

### Создание репозитория {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

Обычные схемы Zod не соответствуют интерфейсу `ValidationSchema`, который ожидает `schemas` — оборачивайте их с помощью `zodAdapter()` (или `valibotAdapter()` / `typeboxAdapter()` для других валидаторов).

### Использование плагинов (единый подход) {#using-plugins-unified-approach}

С единым слоем выполнения создайте executor с плагинами, которые работают и в Repository, и в DAL:

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**Ключевые моменты:**

- **Плагины-перехватчики запросов** (soft-delete, RLS) → добавляйте в executor
- **Плагины расширения репозиториев** (timestamps, audit) → добавляйте в `createORM` (контейнер плагинов)
- Оба паттерна используют одни и те же перехватчики запросов для согласованного поведения
- `createORM` — это контейнер плагинов и менеджер репозиториев, а не традиционная ORM

### Обработка ошибок {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### Проверки состояния (Health Checks) {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### Пагинация {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### Транзакции с плагинами {#transactions-with-plugins}

Используйте дескриптор транзакции для каждой операции записи и контекст колбэка для каждого чтения в DAL.

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## Совместимость версий {#version-compatibility}

| Пакет | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| Все 13 библиотек | `>=0.29.0` (peer) | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` (runtime-зависимость) | `>=22.18.0` | `>=1.0` |

В рабочем пространстве используется Kysely 0.29.10. Zod `^4.3.6` обязателен для `@kysera/migrations` и опционален для `@kysera/repository`. Таблицу совместимости драйверов и сред выполнения см. в разделе [Node.js, Bun и Deno](/ru/docs/guides/runtimes).
## Поддержка баз данных {#database-support}

В таблице представлена сводка возможностей баз данных. Поддержка в отдельных вспомогательных функциях различается. В частности, [вспомогательные функции upsert репозитория](/ru/docs/api/repository#upsert-helpers) требуют явного указания цели `ON CONFLICT`, а репозиторий не преобразует `RETURNING` в `OUTPUT` для SQL Server.

| Возможность                  | PostgreSQL           | MySQL                | SQLite               | MSSQL                |
| ---------------------------- | -------------------- | -------------------- | -------------------- | -------------------- |
| Конструкция RETURNING        | Нативно              | Эмуляция             | Нативно              | OUTPUT               |
| Столбцы JSONB                | Нативно              | Тип JSON             | TEXT                 | NVARCHAR             |
| Частичные индексы            | Поддерживаются       | Ограниченно          | Поддерживаются       | Фильтруемые          |
| Безопасность на уровне строк | Нативно + приложение | На уровне приложения | На уровне приложения | На уровне приложения |
| Логический тип               | true/false           | 1/0                  | 1/0                  | BIT (1/0)            |
| Пагинация                    | LIMIT/OFFSET         | LIMIT/OFFSET         | LIMIT/OFFSET         | OFFSET/FETCH         |
