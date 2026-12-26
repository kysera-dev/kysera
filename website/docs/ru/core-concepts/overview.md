---
title: "Обзор"
description: "Ключевые концепции и архитектура Kysera"
slug: "/ru/docs/core-concepts/overview"
locale: "ru"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Обзор ключевых концепций {#core-concepts-overview}


Kysera — это **типобезопасный набор инструментов для доступа к данным**, построенный на слоистой архитектуре, которая позволяет использовать только то, что вам нужно, сохраняя полную типобезопасность и готовность к продакшену.

:::info{title="Чем Kysera НЕ является"}
Kysera **не является традиционной ORM**. В ней отсутствуют:

- Маппинг сущностей или паттерн Active Record
- Unit of Work или Identity Map
- Ленивая загрузка или автоматическая загрузка связей
- Скрытое управление состоянием или отслеживание изменений

Вместо этого Kysera предоставляет легковесные паттерны (Repository, DAL) и плагины поверх конструктора запросов Kysely.
:::

## Слоистая архитектура {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

Уровни — это ступени внедрения, а не зависимости пакетов: каждый из них опционален, а инфраструктурные пакеты находятся сбоку от стека, а не внутри него (ничто другое от них не зависит). Реальный граф зависимостей смотрите в разделе [Архитектура](/ru/docs/core-concepts/architecture).

### Уровень 0: Основа Kysely {#layer-0-kysely-foundation}

Вы можете использовать Kysely напрямую без каких-либо обёрток Kysera:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Уровень 1: Базовые утилиты {#layer-1-core-utilities}

Минималистичный базовый пакет (~8KB) предоставляет ключевые утилиты:

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### Уровень 2: Базовый слой — унифицированное выполнение {#layer-2-foundation-layer---unified-execution}

Пакет `@kysera/executor` является **фундаментом** системы плагинов Kysera, предоставляя обёртку вокруг Kysely с поддержкой плагинов:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**Ключевые возможности:**

- **Перехват запросов** — плагины могут модифицировать запросы перед выполнением
- **Нулевые накладные расходы** — отсутствие потери производительности, если не зарегистрированы плагины-перехватчики
- **Типобезопасность** — полная поддержка TypeScript с сохранением типов Kysely
- **Распространение транзакций** — плагины автоматически работают внутри транзакций
- **Валидация плагинов** — обнаруживает конфликты, отсутствующие и циклические зависимости

**Почему `@kysera/executor` является фундаментом:**

- **Обеспечивает единую систему плагинов** — плагины работают как с паттерном Repository, так и с DAL
- **Перехват запросов** — автоматическая фильтрация (мягкое удаление, RLS) без изменения кода
- **Минимальные зависимости** — сфокусированный пакет, от которого зависят и `@kysera/dal`, и `@kysera/repository`
- **Распространение транзакций** — плагины автоматически работают во вложенных транзакциях

### Уровень 1.5: Инфраструктура (опционально) {#layer-15-infrastructure-opt-in}

Добавляйте продакшен-утилиты из отдельных пакетов:

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### Уровень 3: Доступ к данным {#layer-3-data-access}

Выберите подходящий стиль доступа к данным:

**Паттерн Repository** — структурированный CRUD с валидацией и **полной поддержкой плагинов**:

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Функциональный DAL** — запросы с выводом типов и **поддержкой перехватчиков запросов** через `KyseraExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Выбор между Repository и DAL"}
Оба паттерна теперь поддерживают плагины-перехватчики запросов через `@kysera/executor`:

- **Repository**: перехватчики запросов + методы расширения (например, `repo.softDelete()`)
- **DAL с KyseraExecutor**: только перехватчики запросов (автоматическая фильтрация)
- **DAL без KyseraExecutor**: без поддержки плагинов (всё вручную)

Используйте **Repository**, когда вам нужны методы расширения и валидация.
Используйте **DAL с KyseraExecutor**, когда вам нужна фильтрация через плагины без накладных расходов репозитория.
Подробное сравнение смотрите в руководстве [Repository и DAL](/ru/docs/guides/dal-vs-repository).
:::

### Уровень 4: Плагины {#layer-4-plugins}

Расширяйте функциональность репозиториев с помощью плагинов:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Ключевые концепции {#key-concepts}

### Унифицированный слой выполнения {#unified-execution-layer}

Пакет `@kysera/executor` предоставляет `KyseraExecutor` — обёртку вокруг Kysely с поддержкой плагинов:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Это обеспечивает:

1. **Перехват плагинами** — модификация запросов перед выполнением
2. **Распространение транзакций** — плагины автоматически работают в транзакциях
3. **Единая система плагинов** — одни и те же плагины работают с паттернами Repository и DAL

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**Типы плагинов:**

- **Перехватчики запросов** (`interceptQuery`) — работают как с Repository, так и с DAL
- **Расширения репозитория** (`extendRepository`) — работают только с Repository

### Паттерн Executor (устаревший) {#executor-pattern-legacy}

Тип `Executor` позволяет фабрикам работать как с Kysely, так и с Transaction:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Теперь этот паттерн дополнен с помощью `KyseraExecutor`, который расширяет его поддержкой плагинов:

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### Умная валидация {#smart-validation}

Для оптимальной производительности Kysera использует стратегию умной валидации:

- **Валидация входных данных**: всегда включена (проверяет пользовательские данные)
- **Валидация выходных данных**: настраиваемая (разработка против продакшена)

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### Сопоставление типов {#type-mapping}

Kysera сохраняет полную типобезопасность благодаря трёхуровневой системе типов:

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## Что дальше {#whats-next}

- [Архитектура](/ru/docs/core-concepts/architecture) — глубокое погружение в архитектуру
- [Паттерн Repository](/ru/docs/core-concepts/repository-pattern) — подробнее о репозиториях
- [Repository и DAL](/ru/docs/guides/dal-vs-repository) — выбор подходящего паттерна доступа к данным
- [Транзакции](/ru/docs/core-concepts/transactions) — работа с транзакциями
- [Валидация](/ru/docs/core-concepts/validation) — стратегии валидации
- [Обработка ошибок](/ru/docs/core-concepts/error-handling) — типы ошибок и их разбор
