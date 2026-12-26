---
title: "Руководство по миграции с v0.6 на v0.7"
description: "Обновление с Kysera v0.6 до v0.7"
slug: "/ru/docs/guides/migration-v07"
locale: "ru"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Руководство по миграции: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Это руководство описывает миграцию с Kysera v0.6 на v0.7, в которой представлен **единый уровень выполнения** (Unified Execution Layer) — значительное архитектурное улучшение, позволяющее плагинам одинаково работать как с паттерном Repository, так и с паттерном DAL.

## Обзор {#overview}

**Версия 0.7** — это крупный релиз, в котором представлены:

- **@kysera/executor** — новый базовый пакет для выполнения запросов с поддержкой плагинов
- **Единая система плагинов** — плагины теперь работают как с паттерном Repository, так и с DAL
- **Поддержка MSSQL (SQL Server)** — полноценная поддержка Microsoft SQL Server
- **Пагинация с учётом диалекта** — оптимизированная пагинация для каждого диалекта базы данных
- **Улучшенная архитектура плагинов** — более высокая производительность и гибкость

:::tip{title="Для большинства пользователей критических изменений нет"}
Если вы используете Repository или DAL без плагинов, **менять код не требуется**. API версии v0.7 обратно совместим. Это руководство ориентировано на пользователей, которые хотят задействовать новые возможности плагинов.
:::

## Что нового в v0.7 {#whats-new-in-v07}

### 1. Единый уровень выполнения (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

Самое крупное изменение в v0.7 — появление `@kysera/executor`, нового базового пакета, расположенного между Kysely и вашим уровнем доступа к данным:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

В v0.6 каждый паттерн взаимодействовал с Kysely напрямую, поэтому работа плагинов ограничивалась (и заканчивалась) внутри Repository. В v0.7 оба паттерна используют общий исполнитель (executor), который применяет один и тот же перехват плагинами ко всем запросам независимо от того, каким паттерном они были вызваны.

**Ключевые преимущества:**

- **Единая система плагинов** — пишите плагины один раз и используйте их как с Repository, так и с DAL
- **Нулевые накладные расходы** — отсутствие потери производительности, когда плагины не активны
- **Типобезопасность** — полная поддержка TypeScript с сохранением типов Kysely
- **Распространение транзакций** — плагины автоматически работают внутри транзакций

### 2. Улучшения системы плагинов {#2-plugin-system-improvements}

**Архитектура плагинов v0.6:**
- Перехватчики запросов работали только с паттерном Repository
- В DAL не было поддержки плагинов
- У каждого паттерна был собственный механизм загрузки плагинов

**Архитектура плагинов v0.7:**
- `createExecutor` обеспечивает единый перехват запросов плагинами
- И Repository, и DAL могут использовать плагины-перехватчики запросов
- Repository дополнительно поддерживает плагины-расширения (`restore()`, `softDelete()` и т. д.)
- Единообразное поведение плагинов во всех паттернах

### 3. Поддержка MSSQL (SQL Server) {#3-mssql-sql-server-support}

Добавлена полноценная поддержка Microsoft SQL Server:

- Пагинация специально для MSSQL с использованием `OFFSET/FETCH NEXT`
- Курсорная пагинация с оптимизацией через предложение `TOP`
- Корректное определение диалекта и генерация SQL
- Все функции пагинации принимают необязательный параметр `dialect: 'mssql'`

### 4. Пагинация с учётом диалекта {#4-dialect-aware-pagination}

Функции пагинации теперь оптимизированы для каждой базы данных:

| База данных | Offset-пагинация      | Курсорная пагинация        |
| ----------- | --------------------- | -------------------------- |
| PostgreSQL  | `LIMIT/OFFSET`        | Стандартные условия WHERE  |
| MySQL       | `LIMIT/OFFSET`        | Стандартные условия WHERE  |
| SQLite      | `LIMIT/OFFSET`        | Стандартные условия WHERE  |
| MSSQL       | `OFFSET/FETCH NEXT`   | Предложение `TOP`          |

## Критические изменения {#breaking-changes}

:::warning{title="Критические изменения"}
Хотя версия v0.7 в основном обратно совместима, есть несколько критических изменений, о которых следует знать.
:::

### 1. Зависимости пакетов {#1-package-dependencies}

Пакет `@kysera/executor` теперь является основой системы плагинов:

- `@kysera/repository` и `@kysera/dal` включают его как **обычную зависимость** — он устанавливается вместе с ними автоматически
- Пакеты плагинов (`@kysera/soft-delete`, `@kysera/rls` и т. д.) объявляют его как **peer dependency**

**Требуемое действие:** добавляйте `@kysera/executor` явно только в том случае, если вы импортируете из него напрямую (например, `createExecutor`), либо если ваш пакетный менеджер не устанавливает peer dependencies автоматически:

```bash
pnpm add @kysera/executor
```

### 2. Изменения в архитектуре плагинов {#2-plugin-architecture-changes}

**v0.6:** Плагины передавались напрямую в `createORM()` или фабрики репозиториев.

**v0.7:** Плагины сначала загружаются через `createExecutor()`, а затем исполнитель передаётся в `createORM()`.

**До (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**После (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="Упрощённый API"}
На самом деле в v0.7 функция `createORM()` для удобства по-прежнему принимает плагины! Работают оба подхода:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Используйте **подход 2**, если вы применяете оба паттерна — Repository и DAL — с общими плагинами.
:::

### 3. Поддержка плагинов в DAL {#3-dal-plugin-support}

**v0.6:** Запросы DAL **не поддерживали плагины**. Вся фильтрация выполнялась вручную.

**v0.7:** Запросы DAL поддерживают плагины через `createExecutor()`.

**До (v0.6) — ручная фильтрация:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**После (v0.7) — автоматическая фильтрация:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. Для пагинации в MSSQL требуется ORDER BY {#4-mssql-pagination-requires-order-by}

Синтаксис `OFFSET/FETCH NEXT` в MSSQL **требует** наличия предложения `ORDER BY`:

**До (v0.6) — могло работать без ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**После (v0.7) — в MSSQL требуется ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Указание диалекта"}
Параметр `dialect` **не** определяется автоматически — `paginate` и `paginateCursor` генерируют стандартный SQL с `LIMIT/OFFSET`, если вы его не передадите. PostgreSQL, MySQL и SQLite работают без него; для MSSQL необходимо передавать `dialect: 'mssql'`. Чтобы определить диалект во время выполнения, используйте `detectDialect(db)` из `@kysera/core`.
:::

## Шаги миграции {#migration-steps}

### Шаг 1. Обновите зависимости {#step-1-update-dependencies}

Обновите все пакеты Kysera до v0.7.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**Новое в v0.7:**
- При использовании плагинов теперь требуется `@kysera/executor`

### Шаг 2. Обновите импорты {#step-2-update-imports}

При базовом использовании менять импорты не нужно. Если вы используете плагины, может потребоваться импортировать `createExecutor`:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Шаг 3. Обновите паттерн Repository (если используете плагины) {#step-3-update-repository-pattern-if-using-plugins}

Если вы используете паттерн Repository с плагинами:

**До (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**После (v0.7) — вариант 1 (обратно совместимый):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**После (v0.7) — вариант 2 (рекомендуется для DAL + Repository):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**Почему вариант 2?** Если вы используете оба паттерна — Repository и DAL, вариант 2 позволяет **использовать один и тот же исполнитель и плагины** в обоих паттернах.

### Шаг 4. Обновите паттерн DAL (новая поддержка плагинов) {#step-4-update-dal-pattern-new-plugin-support}

Паттерн DAL теперь поддерживает плагины через `createExecutor`:

**До (v0.6) — без плагинов:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**После (v0.7) — с плагинами:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**Транзакции также работают:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Шаг 5. Обновите пагинацию для MSSQL (если применимо) {#step-5-update-pagination-for-mssql-if-applicable}

Если вы используете MSSQL, убедитесь, что все запросы с offset-пагинацией содержат предложение `ORDER BY`:

**До (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**После (v0.7) — в MSSQL требуется ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**Курсорная пагинация (оптимизирована для MSSQL):**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### Шаг 6. Обновите тесты {#step-6-update-tests}

Если вы тестируете код с плагинами, обновите настройку тестов:

**До (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**После (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="Освобождение ресурсов"}
Всегда вызывайте `destroyExecutor(executor)` в тестах или при завершении работы приложения, чтобы освободить ресурсы плагинов (подключения, таймеры и т. д.). Метод `executor.destroy()` уничтожает только базовый экземпляр Kysely — он **не** запускает хуки плагинов `onDestroy`.
:::

## Новые возможности в v0.7 {#new-features-in-v07}

### 1. Паттерн CQRS-lite (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Теперь вы можете использовать паттерны Repository и DAL в одном приложении с **общими плагинами**:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**Преимущества:**
- Repository для операций записи (с методами расширения вроде `softDelete()`, `restore()`)
- DAL для сложных операций чтения (лучший вывод типов, меньшие накладные расходы)
- Общие плагины для обоих паттернов
- Единая транзакция, охватывающая оба паттерна

### 2. Конфигурация исполнителя {#2-executor-configuration}

Настраивайте поведение плагинов во время выполнения:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. Хуки жизненного цикла плагинов {#3-plugin-lifecycle-hooks}

Плагины теперь поддерживают хуки жизненного цикла `onInit` и `onDestroy`:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. Валидация плагинов {#4-plugin-validation}

Автоматическая валидация плагинов выявляет конфликты и отсутствующие зависимости:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**Проверки при валидации:**
- Дублирующиеся имена плагинов
- Отсутствующие зависимости
- Конфликтующие плагины
- Циклические зависимости

### 5. Прямой доступ к базе данных {#5-raw-database-access}

Обходите перехватчики плагинов, когда это необходимо:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Сценарии использования:**
- Административные операции, требующие полного доступа к базе данных
- Внутренние запросы плагинов (чтобы избежать двойной фильтрации)
- Критичные к производительности запросы

### 6. Тестирование на нескольких базах данных {#6-multi-database-testing}

При проверке миграции на текущей рабочей копии Kysera запускайте набор тестов для нескольких баз данных с использованием одноразовых сервисов. Корневая команда делегирует выполнение `xec test-docker`. Docker Compose предоставляет PostgreSQL и MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Если CI уже поднимает выделенные тестовые сервисы, настройте хосты и порты, дождитесь их готовности и запустите набор тестов напрямую.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Уведомления об устаревании {#deprecation-notices}

### 1. Передача экземпляра Kysely напрямую при использовании плагинов (мягкое устаревание) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Что устарело:**
Передача «сырых» экземпляров Kysely в Repository или DAL при использовании плагинов.

**Текущее поведение (v0.7):**
По-прежнему работает, но плагины не будут перехватывать запросы в DAL.

**Рекомендуемый подход:**
Используйте `createExecutor()` для поддержки плагинов:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**График:**
- v0.7: Мягкое устаревание (предупреждение в документации)
- v0.8: Предупреждение об устаревании в консоли
- v1.0: Для плагинов может потребоваться исполнитель

### 2. Вспомогательные функции в @kysera/dialects (мягкое устаревание) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Что устарело:**
Вспомогательные функции вроде `tableExists(db, table, dialect)`.

**Рекомендуемый подход:**
Используйте паттерн адаптера:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**График:**
- v0.7: Мягкое устаревание (рекомендация в документации)
- Будущие версии: могут быть удалены в пользу паттерна адаптера

## Решение проблем {#troubleshooting}

### Проблема: «Cannot find module '@kysera/executor'» {#issue-cannot-find-module-kyseraexecutor}

**Причина:** Отсутствует peer dependency.

**Решение:** Установите `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Проблема: «MSSQL requires ORDER BY for offset pagination» {#issue-mssql-requires-order-by-for-offset-pagination}

**Причина:** Синтаксис `OFFSET/FETCH NEXT` в MSSQL требует наличия предложения `ORDER BY`.

**Решение:** Добавьте `.orderBy()` в ваш запрос:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### Проблема: плагины не применяются к запросам DAL {#issue-plugins-not-applying-in-dal-queries}

**Причина:** Передан «сырой» экземпляр Kysely вместо исполнителя.

**Решение:** Создайте исполнитель и передайте его в запросы DAL:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Проблема: утечка памяти в тестах {#issue-memory-leak-in-tests}

**Причина:** Исполнитель не уничтожается после завершения тестов.

**Решение:** Вызывайте `destroyExecutor(executor)` на этапе очистки:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### Проблема: ошибки типов после обновления {#issue-type-errors-after-upgrade}

**Причина:** Устаревшие определения типов.

**Решение:** Очистите кэши и пересоберите проект:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## Вопросы производительности {#performance-considerations}

### Нулевые накладные расходы без плагинов {#zero-overhead-when-no-plugins}

У executor **нулевые накладные расходы**, когда плагины не зарегистрированы или не используют перехватчики:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Накладные расходы на перехват плагинов {#plugin-interception-overhead}

Результаты бенчмарков (относительно чистого Kysely):

| Сценарий | Накладные расходы |
| -------- | ----------------- |
| Чистый Kysely | 1.0x |
| Executor без плагинов | ~1.0x |
| Executor с 1 плагином | ~1.1x |
| Executor с 3 плагинами | ~1.2x |
| Executor с 5 плагинами | ~1.3x |

**Оптимизация:** Используйте конкретные плагины только там, где это необходимо, а не глобально.

### Производительность транзакций {#transaction-performance}

Транзакции наследуют плагины с минимальными накладными расходами:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Обновления тестирования {#testing-updates}

### Тестирование на нескольких базах данных {#multi-database-testing}

Чтобы включить экспериментальную поддержку SQL Server наряду с PostgreSQL и MySQL в текущей рабочей копии Kysera, используйте ту же [настройку Docker](/ru/docs/guides/multi-database#docker-setup) с флагом `--mssql`. Запуск, выполнение тестов и очистку берет на себя Xec.

```bash
pnpm test:docker --mssql
```

### Утилиты для тестирования {#test-utilities}

Новые утилиты для тестирования в v0.7:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## Следующие шаги {#next-steps}

После миграции на v0.7:

1. **Изучите документацию по Executor:** [Справочник API](/ru/docs/api/executor)
2. **Ознакомьтесь с возможностями плагинов:** [Обзор плагинов](/ru/docs/plugins/overview)
3. **Просмотрите лучшие практики:** [Руководство по лучшим практикам](/ru/docs/guides/best-practices)
4. **Попробуйте паттерн CQRS-lite:** [Сравнение Repository и DAL](/ru/docs/guides/dal-vs-repository)
5. **Проверьте поддержку MSSQL:** [API диалектов](/ru/docs/api/dialects)

## Получение помощи {#getting-help}

Если вы столкнетесь с проблемами во время миграции:

- **Документация:** Обратитесь к [Справочнику API](/ru/docs/api/overview)
- **GitHub Issues:** [Сообщите об ошибке или задайте вопрос](https://github.com/kysera-dev/kysera/issues)

## См. также {#see-also}

- [Executor API](/ru/docs/api/executor) — полный справочник по executor
- [Repository API](/ru/docs/api/repository) — справочник по паттерну Repository
- [DAL API](/ru/docs/api/dal) — справочник по функциональному DAL
- [Лучшие практики](/ru/docs/guides/best-practices) — паттерны для продакшена
- [Repository vs DAL](/ru/docs/guides/dal-vs-repository) — сравнение паттернов
- [Руководство по пагинации](/ru/docs/guides/pagination) — поддержка пагинации в MSSQL
- [Dialects API](/ru/docs/api/dialects) — поддержка нескольких баз данных
