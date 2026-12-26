---
title: "Огляд API"
description: "Огляд довідника API для всіх пакетів Kysera"
slug: "/uk/docs/api/overview"
locale: "uk"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# Довідник API {#api-reference}

Повна документація API для всіх пакетів Kysera.

:::info{title="Що таке Kysera?"}
Kysera — це **типобезпечний інструментарій доступу до даних**, побудований на базі Kysely, а не традиційна ORM. Він надає компоновані патерни (Repository, DAL) та плагіни для поширених функцій баз даних, зберігаючи легковагову філософію Kysely та повний контроль над SQL.
:::

:::tip{title="Уніфікований рівень виконання"}
Kysera тепер має **уніфікований рівень виконання (Unified Execution Layer)** на базі `@kysera/executor`. Цей базовий пакет дозволяє плагінам безшовно працювати як із патерном Repository, так і з DAL завдяки перехопленню запитів. [Дізнайтеся більше про архітектуру](#architecture-overview).
:::

## Огляд архітектури {#architecture-overview}

Kysera побудована за шаровою архітектурою, основою якої є `@kysera/executor`:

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

**Ключові концепції:**

- **@kysera/executor** обгортає екземпляри Kysely, додаючи можливості перехоплення запитів плагінами
- **Перехоплювачі запитів** (наприклад, фільтри м'якого видалення, політики RLS) застосовуються до підтримуваних викликів конструктора запитів через виконавець як у коді Repository, так і в DAL. Див. [обмеження перехоплення](/uk/docs/api/executor#limitations).
- **Розширення репозиторію** надають такі методи, як `repo.softDelete()` і `repo.restore()`, а також обгортають операції запису репозиторію для керування часовими мітками та журналювання аудиту.

## Індекс пакетів {#package-index}

### Основні пакети {#core-packages}

| Пакет                                         | Опис                                                     | Розмір бандла |
| --------------------------------------------- | -------------------------------------------------------- | ------------- |
| [@kysera/core](/uk/docs/api/core)             | Основні утиліти — помилки, пагінація, логер, типи        | ~8 KB         |
| [@kysera/executor](/uk/docs/api/executor)     | **Основа**: уніфікований рівень виконання плагінів       | ~8 KB         |
| [@kysera/repository](/uk/docs/api/repository) | Патерн Repository із валідацією                          | ~22 KB        |
| [@kysera/dal](/uk/docs/api/dal)               | Функціональний рівень доступу до даних (DAL)             | ~4 KB         |

### Інфраструктурні пакети {#infrastructure-packages}

| Пакет                                         | Опис                                                                                     | Розмір бандла |
| --------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------- |
| [@kysera/infra](/uk/docs/api/infra)           | Перевірки стану, повторні спроби, автоматичний вимикач, коректне завершення роботи       | ~12 KB        |
| [@kysera/dialects](/uk/docs/api/dialects)     | Утиліти для конкретних діалектів — PostgreSQL, MySQL, SQLite, MSSQL                      | ~22 KB        |
| [@kysera/debug](/uk/docs/api/debug)           | Логування запитів, профілювання, форматування SQL                                        | ~5 KB         |
| [@kysera/testing](/uk/docs/api/testing)       | Утиліти для тестування та фабрики                                                        | ~6 KB         |
| [@kysera/migrations](/uk/docs/api/migrations) | Система міграцій баз даних                                                               | ~12 KB        |

### Пакети плагінів {#plugin-packages}

| Пакет                                           | Опис                                            | Розмір бандла |
| ----------------------------------------------- | ----------------------------------------------- | ------------- |
| [@kysera/soft-delete](/uk/docs/api/soft-delete) | Функціональність м'якого видалення              | ~4 KB         |
| [@kysera/timestamps](/uk/docs/api/timestamps)   | Автоматичне керування часовими мітками          | ~4 KB         |
| [@kysera/audit](/uk/docs/api/audit)             | Комплексне журналювання аудиту                  | ~12 KB        |
| [@kysera/rls](/uk/docs/api/rls)                 | Row-Level Security (RLS) для мультитенантності  | ~53 KB        |

## @kysera/core {#kyseracore}

Основні утиліти, зокрема обробка помилок, пагінація та логування.

| Модуль                                        | Опис                                  |
| --------------------------------------------- | ------------------------------------- |
| [Помилки](/uk/docs/api/core/errors)           | Розбір помилок для різних баз даних   |
| [Пагінація](/uk/docs/api/core/pagination)     | Offset- і cursor-пагінація            |
| [Логер](/uk/docs/api/core/logger)             | Налаштовуваний інтерфейс логування    |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Залежності пакетів {#package-dependencies}

Розуміння ієрархії залежностей допомагає обрати потрібні пакети. Суцільні стрілки позначають залежності часу виконання; пунктирні стрілки — peer-залежності або імпорти лише типів:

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

Усі чотири пакети плагінів залежать від `@kysera/core` під час виконання й оголошують `@kysera/executor` як обов'язкову peer-залежність для інтерфейсу `Plugin`; `@kysera/audit`, `@kysera/rls` і `@kysera/timestamps` також оголошують `@kysera/repository` як peer-залежність для своїх розширень репозиторію. На інфраструктурному рівні кожен пакет залежить від `@kysera/core`, а `@kysera/testing` додатково оголошує `@kysera/executor` і `better-sqlite3` як peer-залежності.

:::note
`@kysera/core` вказує `@kysera/executor` у своєму списку npm `dependencies`, але імпортує з нього лише типи — код часу виконання виконавця не потрапляє до бандлів ядра.
:::

**Можливості плагінів:**

| Можливість плагіна                         | Працює з Repository | Працює з DAL          |
| ------------------------------------------ | ------------------- | --------------------- |
| Перехоплювачі запитів (`interceptQuery`)   | ✅ Так              | ✅ Так (через executor) |
| Розширення репозиторію (`extendRepository`) | ✅ Так              | ❌ Ні                 |

**Приклади:**

- `@kysera/soft-delete`: автоматична фільтрація працює в обох патернах; метод `repo.softDelete()` — лише в Repository
- `@kysera/rls`: політики RLS працюють в обох патернах; методи валідації — лише в Repository
- `@kysera/timestamps`: лише Repository (перехоплення запитів не потрібне)
- `@kysera/audit`: лише Repository (перехоплення запитів не потрібне)

## @kysera/executor {#kyseraexecutor}

**Базовий пакет** — уніфікований рівень виконання плагінів, що дозволяє плагінам працювати як із патерном Repository, так і з DAL. [Повна документація →](/uk/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Основна ідея:** обгортає екземпляри Kysely перехопленням на рівні плагінів, дозволяючи автоматично модифікувати запити (фільтрація, політики) перед виконанням зі збереженням повної типобезпеки.

**Ключові особливості:**

- Нульові накладні витрати, коли не зареєстровано жодного плагіна-перехоплювача
- Автоматична валідація плагінів (конфлікти, залежності, циклічні залежності)
- Поширення транзакцій — плагіни автоматично працюють у межах транзакцій
- Пріоритети плагінів і розв'язання залежностей
- `getRawDb()` для обходу перехоплювачів за потреби

**Швидкий приклад:**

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

Типобезпечна реалізація патерну Repository із повною підтримкою плагінів. [Повна документація →](/uk/docs/api/repository)

| Модуль                                           | Опис                         |
| ------------------------------------------------ | ---------------------------- |
| [Фабрика](/uk/docs/api/repository/factory)       | Фабричні функції репозиторію |
| [Валідація](/uk/docs/api/repository/validation)  | Утиліти для валідації        |
| [Типи](/uk/docs/api/repository/types)            | Визначення типів             |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Інтеграція з плагінами:** використовує `@kysera/executor` усередині, підтримуючи як перехоплювачі запитів (`interceptQuery`), так і розширення репозиторію (`extendRepository`).

## @kysera/dal {#kyseradal}

Функціональний рівень доступу до даних для компонованих запитів із підтримкою перехоплювачів запитів через `KyseraExecutor`. [Повна документація →](/uk/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Інтеграція з плагінами:** працює з `@kysera/executor` для підтримки плагінів-перехоплювачів запитів (soft-delete, RLS тощо). Плагіни розширення репозиторію недоступні в DAL.

## @kysera/dialects {#kyseradialects}

Утиліти для конкретних діалектів: PostgreSQL, MySQL, SQLite та MSSQL. [Повна документація →](/uk/docs/api/dialects)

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

**Основна ідея:** надає уніфікований інтерфейс адаптера для операцій, специфічних для діалектів, що дозволяє писати переносимий код для PostgreSQL, MySQL, SQLite та MSSQL.

**Ключові особливості:**

- Уніфікований інтерфейс адаптера для всіх підтримуваних діалектів
- Розбір і побудова URL підключення
- Інтроспекція бази даних (tableExists, getTableColumns, getTables)
- Виявлення помилок (обмеження unique, foreign key, not-null)
- SQL-помічники для конкретних діалектів (escapeIdentifier, getCurrentTimestamp, formatDate)
- Утиліти для тестування (truncateAllTables, getDatabaseSize)

**Швидкий приклад:**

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

Інфраструктурні утиліти для продакшн-застосунків.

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

Утиліти для налагодження та профілювання.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Утиліти для тестування застосунків Kysera.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Система міграцій баз даних.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Пакети плагінів {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Позначення записів як видалених без їх фізичного вилучення.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Автоматичне керування часовими мітками.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Комплексне журналювання аудиту.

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

Row-Level Security для мультитенантних застосунків.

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

## Швидка довідка {#quick-reference}

### Створення репозиторію {#creating-a-repository}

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

Необроблені схеми Zod не відповідають інтерфейсу `ValidationSchema`, якого очікує `schemas` — обгорніть їх за допомогою `zodAdapter()` (або `valibotAdapter()` / `typeboxAdapter()` для інших валідаторів).

### Використання плагінів (уніфікований підхід) {#using-plugins-unified-approach}

За допомогою уніфікованого рівня виконання створіть виконавець із плагінами, які працюватимуть як із Repository, так і з DAL:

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

**Ключові моменти:**

- **Плагіни-перехоплювачі запитів** (soft-delete, RLS) → додаються до виконавця
- **Плагіни розширення репозиторію** (timestamps, audit) → додаються до `createORM` (контейнера плагінів)
- Обидва патерни використовують спільні перехоплювачі запитів для узгодженої поведінки
- `createORM` — це контейнер плагінів / менеджер репозиторіїв, а не традиційна ORM

### Обробка помилок {#error-handling}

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

### Перевірки стану {#health-checks}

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

### Пагінація {#pagination}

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

### Транзакції з плагінами {#transactions-with-plugins}

Використовуйте дескриптор транзакції для кожного запису та контекст зворотного виклику для кожного читання в DAL.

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

## Сумісність версій {#version-compatibility}

| Пакет | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| Усі 13 бібліотек | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` залежність часу виконання | `>=22.18.0` | `>=1.0` |

Робочий простір використовує Kysely 0.29.10. Zod `^4.3.6` є обов'язковим для `@kysera/migrations` і необов'язковим для `@kysera/repository`. Див. [Node.js, Bun і Deno](/uk/docs/guides/runtimes), щоб переглянути матрицю тестування драйверів і середовищ виконання.
## Підтримка баз даних {#database-support}

У таблиці наведено зведення можливостей баз даних. Підтримка окремих допоміжних функцій відрізняється. Зокрема, [допоміжні функції upsert репозиторію](/uk/docs/api/repository#upsert-helpers) вимагають явно вказаної цілі `ON CONFLICT`, а репозиторій не перетворює `RETURNING` на `OUTPUT` для SQL Server.

| Можливість | PostgreSQL | MySQL | SQLite | MSSQL |
| ---------- | ---------- | ----- | ------ | ----- |
| Вираз RETURNING | Нативно | Емулюється | Нативно | OUTPUT |
| Стовпці JSONB | Нативно | Тип JSON | TEXT | NVARCHAR |
| Часткові індекси | Підтримуються | Обмежено | Підтримуються | Фільтровані |
| Безпека на рівні рядків | Нативно + у застосунку | На рівні застосунку | На рівні застосунку | На рівні застосунку |
| Логічний тип | true/false | 1/0 | 1/0 | BIT (1/0) |
| Пагінація | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET | OFFSET/FETCH |
