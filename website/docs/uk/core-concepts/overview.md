---
title: "Огляд"
description: "Основні концепції та архітектура Kysera"
slug: "/uk/docs/core-concepts/overview"
locale: "uk"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Огляд основних концепцій {#core-concepts-overview}


Kysera — це **типобезпечний інструментарій доступу до даних**, побудований на багаторівневій архітектурі, яка дає змогу використовувати лише те, що вам потрібно, зберігаючи повну типобезпечність і готовність до промислової експлуатації.

:::info{title="Чим Kysera НЕ є"}
Kysera **не є традиційною ORM**. Вона не має:

- Мапінгу сутностей (Entity mapping) або патерну Active Record
- Unit of Work або Identity Map
- Лінивого завантаження або автоматичного завантаження зв'язків
- Прихованого керування станом або відстеження змін

Натомість Kysera надає легковісні патерни (Repository, DAL) та плагіни поверх конструктора запитів Kysely.
:::

## Багаторівнева архітектура {#layered-architecture}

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

Рівні — це етапи впровадження, а не залежності між пакетами: кожен із них є опційним, а інфраструктурні пакети розташовані поруч зі стеком, а не всередині нього (жоден інший пакет від них не залежить). Реальний граф залежностей дивіться в розділі [Архітектура](/uk/docs/core-concepts/architecture).

### Рівень 0: Основа Kysely {#layer-0-kysely-foundation}

Ви можете використовувати Kysely безпосередньо без жодної обгортки Kysera:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Рівень 1: Базові утиліти {#layer-1-core-utilities}

Мінімальний базовий пакет (~8 КБ) надає необхідні базові утиліти:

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

### Рівень 2: Фундаментальний рівень — Уніфіковане виконання {#layer-2-foundation-layer---unified-execution}

Пакет `@kysera/executor` є **фундаментом** для системи плагінів Kysera, забезпечуючи обгортку навколо Kysely з підтримкою плагінів:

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

**Ключові можливості:**

- **Перехоплення запитів** — плагіни можуть змінювати запити перед виконанням
- **Нульові накладні витрати** — відсутність втрат продуктивності, якщо не зареєстровано жодного плагіна-перехоплювача
- **Типобезпечність** — повна підтримка TypeScript зі збереженням типів Kysely
- **Поширення транзакцій** — плагіни автоматично працюють усередині транзакцій
- **Валідація плагінів** — виявлення конфліктів, відсутніх залежностей і циклічних залежностей

**Чому `@kysera/executor` є фундаментом:**

- **Забезпечує уніфіковану систему плагінів** — плагіни працюють як із патерном Repository, так і з DAL
- **Перехоплення запитів** — автоматична фільтрація (м'яке видалення, RLS) без змін у коді
- **Мінімальні залежності** — сфокусований пакет, від якого залежать як `@kysera/dal`, так і `@kysera/repository`
- **Поширення транзакцій** — плагіни автоматично працюють у вкладених транзакціях

### Рівень 1.5: Інфраструктура (опційно) {#layer-15-infrastructure-opt-in}

Додавайте продакшен-утиліти з окремих пакетів:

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

### Рівень 3: Доступ до даних {#layer-3-data-access}

Обирайте стиль доступу до даних:

**Патерн Repository** — структурований CRUD із валідацією та **повною підтримкою плагінів**:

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

**Функціональний DAL** — запити з виведенням типів і **підтримкою перехоплювачів запитів** через `KyseraExecutor`:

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

:::tip{title="Вибір між Repository та DAL"}
Тепер обидва патерни підтримують плагіни-перехоплювачі запитів через `@kysera/executor`:

- **Repository**: перехоплювачі запитів + методи розширення (наприклад, `repo.softDelete()`)
- **DAL із KyseraExecutor**: лише перехоплювачі запитів (автоматична фільтрація)
- **DAL без KyseraExecutor**: без підтримки плагінів (усе вручну)

Використовуйте **Repository**, коли потрібні методи розширення та валідація.
Використовуйте **DAL із KyseraExecutor**, коли потрібна фільтрація через плагіни без накладних витрат репозиторію.
Детальне порівняння дивіться в посібнику [Repository проти DAL](/uk/docs/guides/dal-vs-repository).
:::

### Рівень 4: Плагіни {#layer-4-plugins}

Розширюйте функціональність репозиторію за допомогою плагінів:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Ключові концепції {#key-concepts}

### Уніфікований рівень виконання {#unified-execution-layer}

Пакет `@kysera/executor` надає `KyseraExecutor` — обгортку над Kysely з підтримкою плагінів:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Це забезпечує:

1. **Перехоплення плагінами** — модифікація запитів перед виконанням
2. **Поширення транзакцій** — автоматична робота плагінів у транзакціях
3. **Уніфікована система плагінів** — ті самі плагіни працюють із патернами Repository та DAL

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

**Типи плагінів:**

- **Перехоплювачі запитів** (`interceptQuery`) — працюють як із Repository, так і з DAL
- **Розширення репозиторію** (`extendRepository`) — працюють лише з Repository

### Патерн Executor (застарілий) {#executor-pattern-legacy}

Тип `Executor` дозволяє фабрикам працювати як із `Kysely`, так і з `Transaction`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Тепер цей патерн удосконалено за допомогою `KyseraExecutor`, який розширює його підтримкою плагінів:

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

### Розумна валідація {#smart-validation}

Kysera використовує стратегію розумної валідації для оптимальної продуктивності:

- **Валідація вхідних даних**: завжди ввімкнена (перевіряє дані користувача)
- **Валідація вихідних даних**: налаштовувана (розробка проти продакшену)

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

### Мапінг типів {#type-mapping}

Kysera підтримує повну типобезпечність завдяки трирівневій системі типів:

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

## Що далі {#whats-next}

- [Архітектура](/uk/docs/core-concepts/architecture) — поглиблене вивчення архітектури
- [Патерн Repository](/uk/docs/core-concepts/repository-pattern) — дізнайтеся про репозиторії
- [Repository проти DAL](/uk/docs/guides/dal-vs-repository) — вибір відповідного патерну доступу до даних
- [Транзакції](/uk/docs/core-concepts/transactions) — робота з транзакціями
- [Валідація](/uk/docs/core-concepts/validation) — стратегії валідації
- [Обробка помилок](/uk/docs/core-concepts/error-handling) — типи помилок і їх розбір
