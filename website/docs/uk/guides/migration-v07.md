---
title: "Посібник із міграції v0.6 → v0.7"
description: "Оновлення Kysera з v0.6 до v0.7"
slug: "/uk/docs/guides/migration-v07"
locale: "uk"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Посібник із міграції: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Цей посібник описує міграцію з Kysera v0.6 на v0.7, у якій представлено **Unified Execution Layer** (єдиний шар виконання) — суттєве архітектурне вдосконалення, що дає змогу плагінам безшовно працювати як із патерном Repository, так і з патерном DAL.

## Огляд {#overview}

**Версія 0.7** — це великий реліз, який додає:

- **@kysera/executor** — новий базовий пакет для виконання запитів з урахуванням плагінів
- **Єдина система плагінів** — тепер плагіни працюють як із патерном Repository, так і з DAL
- **Підтримка MSSQL (SQL Server)** — повна підтримка Microsoft SQL Server
- **Пагінація з урахуванням діалекту** — оптимізована пагінація для кожного діалекту бази даних
- **Покращена архітектура плагінів** — вища продуктивність і гнучкість

:::tip{title="Без критичних змін для більшості користувачів"}
Якщо ви використовуєте Repository або DAL без плагінів, **змінювати код не потрібно**. API у v0.7 зворотно сумісний. Цей посібник орієнтований на користувачів, які хочуть скористатися новими можливостями плагінів.
:::

## Що нового у v0.7 {#whats-new-in-v07}

### 1. Єдиний шар виконання (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

Найбільша зміна у v0.7 — поява `@kysera/executor`, нового базового пакета, який розташовується між Kysely та вашим шаром доступу до даних:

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

У v0.6 кожен патерн звертався до Kysely напряму, тому поведінка плагінів обмежувалася лише межами Repository. У v0.7 обидва патерни використовують спільний виконавець (executor), який застосовує однакове перехоплення плагінами до кожного запиту незалежно від того, який патерн його ініціював.

**Ключові переваги:**

- **Єдина система плагінів** — пишіть плагіни один раз і використовуйте їх як із Repository, так і з DAL
- **Нульові накладні витрати** — жодного зниження продуктивності, коли плагіни не активні
- **Типобезпека** — повна підтримка TypeScript зі збереженням типів Kysely
- **Поширення транзакцій** — плагіни автоматично працюють у межах транзакцій

### 2. Удосконалення системи плагінів {#2-plugin-system-improvements}

**Архітектура плагінів у v0.6:**
- Перехоплювачі запитів працювали лише з патерном Repository
- DAL не мав підтримки плагінів
- Кожен патерн мав власний механізм завантаження плагінів

**Архітектура плагінів у v0.7:**
- `createExecutor` забезпечує уніфіковане перехоплення запитів плагінами
- І Repository, і DAL можуть використовувати плагіни-перехоплювачі запитів
- Repository додатково підтримує плагіни розширення (`restore()`, `softDelete()` тощо)
- Узгоджена поведінка плагінів у всіх патернах

### 3. Підтримка MSSQL (SQL Server) {#3-mssql-sql-server-support}

Додано повну підтримку Microsoft SQL Server:

- Специфічна для MSSQL пагінація з використанням `OFFSET/FETCH NEXT`
- Курсорна пагінація з оптимізацією через конструкцію `TOP`
- Коректне визначення діалекту та генерація SQL
- Усі функції пагінації приймають необов'язковий параметр `dialect: 'mssql'`

### 4. Пагінація з урахуванням діалекту {#4-dialect-aware-pagination}

Тепер функції пагінації оптимізовано для кожної бази даних:

| База даних | Offset-пагінація      | Курсорна пагінація         |
| ---------- | --------------------- | -------------------------- |
| PostgreSQL | `LIMIT/OFFSET`        | Стандартні умови WHERE     |
| MySQL      | `LIMIT/OFFSET`        | Стандартні умови WHERE     |
| SQLite     | `LIMIT/OFFSET`        | Стандартні умови WHERE     |
| MSSQL      | `OFFSET/FETCH NEXT`   | Конструкція `TOP`          |

## Критичні зміни {#breaking-changes}

:::warning{title="Критичні зміни"}
Хоча v0.7 переважно зворотно сумісна, є кілька критичних змін, про які варто знати.
:::

### 1. Залежності пакетів {#1-package-dependencies}

`@kysera/executor` тепер є основою системи плагінів:

- `@kysera/repository` та `@kysera/dal` включають його як **звичайну залежність** — він встановлюється разом із ними автоматично
- Пакети плагінів (`@kysera/soft-delete`, `@kysera/rls` тощо) оголошують його як **peer dependency**

**Необхідна дія:** додайте `@kysera/executor` явно лише тоді, коли ви імпортуєте з нього напряму (наприклад, `createExecutor`), або якщо ваш менеджер пакетів не встановлює peer dependencies автоматично:

```bash
pnpm add @kysera/executor
```

### 2. Зміни в архітектурі плагінів {#2-plugin-architecture-changes}

**v0.6:** плагіни передавалися напряму до `createORM()` або фабрик репозиторіїв.

**v0.7:** плагіни спочатку завантажуються через `createExecutor()`, а потім виконавець передається до `createORM()`.

**До (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Після (v0.7):**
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

:::tip{title="Спрощений API"}
Насправді у v0.7 `createORM()` усе ще приймає плагіни для зручності! Обидва підходи працюють:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Використовуйте **Підхід 2**, якщо поєднуєте патерни Repository і DAL зі спільними плагінами.
:::

### 3. Підтримка плагінів у DAL {#3-dal-plugin-support}

**v0.6:** запити DAL **не мали підтримки плагінів**. Усе фільтрування виконувалося вручну.

**v0.7:** запити DAL підтримують плагіни через `createExecutor()`.

**До (v0.6) — ручне фільтрування:**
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

**Після (v0.7) — автоматичне фільтрування:**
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

### 4. Пагінація в MSSQL вимагає ORDER BY {#4-mssql-pagination-requires-order-by}

Синтаксис `OFFSET/FETCH NEXT` у MSSQL **обов'язково вимагає** наявності конструкції `ORDER BY`:

**До (v0.6) — може працювати без ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Після (v0.7) — MSSQL вимагає ORDER BY:**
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

:::tip{title="Зазначення діалекту"}
Параметр `dialect` **не** визначається автоматично — `paginate` і `paginateCursor` генерують стандартний SQL із `LIMIT/OFFSET`, якщо ви його не передасте. PostgreSQL, MySQL та SQLite працюють і без нього; для MSSQL необхідно передавати `dialect: 'mssql'`. Щоб визначити діалект під час виконання, використовуйте `detectDialect(db)` із `@kysera/core`.
:::

## Кроки міграції {#migration-steps}

### Крок 1: Оновлення залежностей {#step-1-update-dependencies}

Оновіть усі пакети Kysera до v0.7.x:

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

**Нове у v0.7:**
- `@kysera/executor` тепер необхідний при використанні плагінів

### Крок 2: Оновлення імпортів {#step-2-update-imports}

Для базового використання змінювати імпорти не потрібно. Якщо ви використовуєте плагіни, варто імпортувати `createExecutor`:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Крок 3: Оновлення патерну Repository (якщо використовуються плагіни) {#step-3-update-repository-pattern-if-using-plugins}

Якщо ви використовуєте патерн Repository із плагінами:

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

**Після (v0.7) — Варіант 1 (зворотно сумісний):**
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

**Після (v0.7) — Варіант 2 (рекомендовано для DAL + Repository):**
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

**Чому Варіант 2?** Якщо ви використовуєте одночасно патерни Repository та DAL, Варіант 2 дає змогу **спільно використовувати один і той самий executor і плагіни** в обох патернах.

### Крок 4: Оновлення патерну DAL (НОВА підтримка плагінів) {#step-4-update-dal-pattern-new-plugin-support}

Патерн DAL тепер підтримує плагіни через `createExecutor`:

**До (v0.6) — без плагінів:**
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

**Після (v0.7) — із плагінами:**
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

**Транзакції також працюють:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Крок 5: Оновлення пагінації для MSSQL (за потреби) {#step-5-update-pagination-for-mssql-if-applicable}

Якщо ви використовуєте MSSQL, переконайтеся, що всі запити offset-пагінації містять конструкцію `ORDER BY`:

**До (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Після (v0.7) — MSSQL вимагає ORDER BY:**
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

**Курсорна пагінація (оптимізована для MSSQL):**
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

### Крок 6: Оновлення тестів {#step-6-update-tests}

Якщо ви тестуєте з плагінами, оновіть налаштування тестів:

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

**Після (v0.7):**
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

:::tip{title="Очищення ресурсів"}
Завжди викликайте `destroyExecutor(executor)` у тестах або під час завершення роботи застосунку, щоб звільнити ресурси плагінів (з'єднання, таймери тощо). Метод `executor.destroy()` знищує лише базовий екземпляр Kysely — він **не** запускає хуки `onDestroy` плагінів.
:::

## Нові можливості у v0.7 {#new-features-in-v07}

### 1. Патерн CQRS-lite (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Тепер ви можете використовувати патерни Repository і DAL в одному застосунку зі **спільними плагінами**:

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

**Переваги:**
- Repository для записів (із методами розширення, такими як `softDelete()`, `restore()`)
- DAL для складних читань (краще виведення типів, менші накладні витрати)
- Спільні плагіни в обох патернах
- Єдина транзакція, що охоплює обидва патерни

### 2. Конфігурація Executor {#2-executor-configuration}

Налаштовуйте поведінку плагінів під час виконання:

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

### 3. Хуки життєвого циклу плагінів {#3-plugin-lifecycle-hooks}

Тепер плагіни підтримують хуки життєвого циклу `onInit` і `onDestroy`:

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

### 4. Валідація плагінів {#4-plugin-validation}

Автоматична валідація плагінів виявляє конфлікти та відсутні залежності:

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

**Перевірки валідації:**
- Дубльовані імена плагінів
- Відсутні залежності
- Конфліктні плагіни
- Циклічні залежності

### 5. Прямий доступ до бази даних {#5-raw-database-access}

За потреби обходьте перехоплювачі плагінів:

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

**Сценарії використання:**
- Адміністративні операції, що потребують повного доступу до бази даних
- Внутрішні запити плагінів (щоб уникнути подвійного фільтрування)
- Критичні до продуктивності запити

### 6. Мультибазове тестування {#6-multi-database-testing}

Під час перевірки міграції на поточній кодовій базі Kysera запускайте набір мультибазових тестів на тимчасових сервісах. Коренева команда делегує виконання до `xec test-docker`. Docker Compose надає PostgreSQL і MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Якщо в CI уже підготовлено виділені тестові сервіси, налаштуйте хости й порти, дочекайтеся готовності та запустіть набір тестів напряму.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Повідомлення про застарівання {#deprecation-notices}

### 1. Передача екземпляра Kysely напряму з плагінами (м'яке застарівання) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Що застаріло:**
Передача «сирого» екземпляра Kysely до Repository або DAL під час використання плагінів.

**Поточна поведінка (v0.7):**
Усе ще працює, але в DAL плагіни не перехоплюватимуть запити.

**Рекомендований підхід:**
Використовуйте `createExecutor()` для підтримки плагінів:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Графік:**
- v0.7: м'яке застарівання (попередження в документації)
- v0.8: попередження про застарівання в консолі
- v1.0: для роботи плагінів може вимагатися executor

### 2. Допоміжні функції в @kysera/dialects (м'яке застарівання) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Що застаріло:**
Допоміжні функції на кшталт `tableExists(db, table, dialect)`.

**Рекомендований підхід:**
Використовуйте патерн адаптера:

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

**Графік:**
- v0.7: м'яке застарівання (рекомендація в документації)
- Майбутні версії: можуть бути видалені на користь патерну адаптера

## Усунення несправностей {#troubleshooting}

### Проблема: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Причина:** відсутня peer dependency.

**Рішення:** встановіть `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Проблема: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Причина:** синтаксис `OFFSET/FETCH NEXT` у MSSQL вимагає наявності конструкції `ORDER BY`.

**Рішення:** додайте `.orderBy()` до свого запиту:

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

### Проблема: плагіни не застосовуються в запитах DAL {#issue-plugins-not-applying-in-dal-queries}

**Причина:** передано «сирий» екземпляр Kysely замість executor.

**Рішення:** створіть executor і передайте його в запити DAL:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Проблема: витік пам'яті в тестах {#issue-memory-leak-in-tests}

**Причина:** executor не знищується після завершення тестів.

**Рішення:** викликайте `destroyExecutor(executor)` на етапі очищення:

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

### Проблема: помилки типів після оновлення {#issue-type-errors-after-upgrade}

**Причина:** застарілі визначення типів.

**Рішення:** очистьте кеші та перезберіть проєкт:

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
## Аспекти продуктивності {#performance-considerations}

### Нульові накладні витрати без плагінів {#zero-overhead-when-no-plugins}

Виконавець має **нульові накладні витрати**, якщо не зареєстровано жодного плагіна або якщо плагіни не використовують перехоплювачі:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Накладні витрати на перехоплення плагінами {#plugin-interception-overhead}

Результати бенчмарків (відносно звичайного Kysely):

| Сценарій                     | Накладні витрати |
| ---------------------------- | ---------------- |
| Звичайний Kysely             | 1.0x             |
| Виконавець без плагінів      | ~1.0x            |
| Виконавець із 1 плагіном     | ~1.1x            |
| Виконавець із 3 плагінами    | ~1.2x            |
| Виконавець із 5 плагінами    | ~1.3x            |

**Оптимізація:** використовуйте конкретні плагіни лише там, де це потрібно, а не глобально.

### Продуктивність транзакцій {#transaction-performance}

Транзакції успадковують плагіни з мінімальними накладними витратами:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Оновлення тестування {#testing-updates}

### Тестування з кількома базами даних {#multi-database-testing}

Щоб додати експериментальну підтримку SQL Server разом із PostgreSQL та MySQL у
поточній робочій копії Kysera, використовуйте те саме [налаштування Docker](/uk/docs/guides/multi-database#docker-setup)
із прапором `--mssql`. Xec відповідає за запуск, виконання тестів і очищення.

```bash
pnpm test:docker --mssql
```

### Утиліти для тестування {#test-utilities}

Нові утиліти для тестування у v0.7:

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

## Наступні кроки {#next-steps}

Після міграції на v0.7:

1. **Ознайомтеся з документацією виконавця:** [Довідник API](/uk/docs/api/executor)
2. **Дослідіть можливості плагінів:** [Огляд плагінів](/uk/docs/plugins/overview)
3. **Перегляньте найкращі практики:** [Посібник із найкращих практик](/uk/docs/guides/best-practices)
4. **Спробуйте патерн CQRS-lite:** [Посібник Repository проти DAL](/uk/docs/guides/dal-vs-repository)
5. **Перевірте підтримку MSSQL:** [API діалектів](/uk/docs/api/dialects)

## Отримання допомоги {#getting-help}

Якщо під час міграції виникнуть проблеми:

- **Документація:** перегляньте [Довідник API](/uk/docs/api/overview)
- **GitHub Issues:** [Повідомити про помилку або поставити запитання](https://github.com/kysera-dev/kysera/issues)

## Дивіться також {#see-also}

- [API виконавця](/uk/docs/api/executor) — повний довідник щодо виконавця
- [API репозиторію](/uk/docs/api/repository) — довідник щодо патерну Repository
- [API DAL](/uk/docs/api/dal) — довідник щодо функціонального DAL
- [Найкращі практики](/uk/docs/guides/best-practices) — патерни для продакшену
- [Repository проти DAL](/uk/docs/guides/dal-vs-repository) — порівняння патернів
- [Посібник із пагінації](/uk/docs/guides/pagination) — підтримка пагінації в MSSQL
- [API діалектів](/uk/docs/api/dialects) — підтримка кількох баз даних
