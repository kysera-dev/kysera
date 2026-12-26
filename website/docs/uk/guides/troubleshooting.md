---
title: "Вирішення проблем і FAQ"
description: "Поширені проблеми, способи їх вирішення та відповіді на часті запитання щодо Kysera"
slug: "/uk/docs/guides/troubleshooting"
locale: "uk"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Вирішення проблем і FAQ {#troubleshooting-faq}

Цей посібник охоплює поширені проблеми, з якими ви можете зіткнутися під час використання Kysera, а також містить рішення та обхідні шляхи.

## Вирішення проблем {#troubleshooting}

### Поширені помилки {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Причина:** Microsoft SQL Server вимагає наявності виразу `ORDER BY` при використанні пагінації зі зміщенням (offset pagination).

**Рішення:** Завжди додавайте `.orderBy()` перед викликом методів пагінації:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

При використанні допоміжних функцій пагінації:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Помилки "Invalid pagination cursor" {#invalid-pagination-cursor-errors}

**Причина:** Курсор походить з іншого запиту або був пошкоджений чи змінений.

**Рішення:** Переконайтеся, що курсор відповідає стовпцям, зазначеним у `orderBy`:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Важливо:** Курсори прив'язані до конкретного запиту та не можуть використовуватися повторно для різних запитів або іншого порядку стовпців.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Причина:** Відсутня залежність. Пакет виконавця (executor) необхідний для роботи плагінів.

**Рішення:** Встановіть пакет виконавця:

```bash
pnpm add @kysera/executor
```

Переконайтеся, що всі пакети оновлені:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Плагін не перехоплює запити {#plugin-not-intercepting-queries}

**Причина:** Використання сирого екземпляра Kysely замість виконавця (executor).

**Рішення:** Створіть та використовуйте виконавець із вашими плагінами:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Для патерну Repository:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Для патерну DAL:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Помилки типізації в діалектно-залежному коді {#type-errors-with-dialect-specific-code}

**Причина:** Обробка булевих значень і типів даних відрізняється залежно від бази даних.

**Рішення:** Використовуйте значення або утиліти, специфічні для конкретного діалекту:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Таймаут з'єднання з MSSQL {#connection-timeout-with-mssql}

**Причина:** База даних не існує, неправильний рядок підключення або проблеми з мережею.

**Рішення:** Перевірте конфігурацію Tedious та переконайтеся, що база даних існує:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Створіть базу даних, якщо вона не існує:

```sql
CREATE DATABASE kysera_test;
```

---

### Проблеми продуктивності {#performance-issues}

#### Повільна пагінація зі зміщенням на великих наборах даних {#slow-offset-pagination-on-large-datasets}

**Проблема:** Пагінація зі зміщенням сповільнюється зі збільшенням зміщення, оскільки базі даних доводиться сканувати та пропускати рядки.

**Рішення:** Використовуйте курсорну пагінацію для великих наборів даних:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Бенчмарк:** Курсорна пагінація зберігає час виконання запиту на рівні ~1-2 мс незалежно від позиції, тоді як пагінація зі зміщенням може деградувати до 100+ мс при великих зміщеннях.

---

#### Проблеми з пам'яттю на великих наборах результатів {#memory-issues-with-large-result-sets}

**Проблема:** Завантаження тисяч рядків у пам'ять призводить до помилок нестачі пам'яті (out-of-memory).

**Рішення:** Використовуйте вбудоване потокове передавання Kysely або обмежуйте розмір сторінок:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Примітка:** Kysera не надає окремої утиліти `executeStream`. Використовуйте вбудований метод Kysely `.stream()` безпосередньо для потокової обробки великих наборів даних.

---

#### Повільні запити з плагінами {#slow-queries-with-plugins}

**Проблема:** Кілька об'єднаних у ланцюжок плагінів сповільнюють виконання запитів.

**Рішення:** Порядок виконання плагінів фіксований і визначається параметром `priority` (більше значення виконується першим: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — порядок елементів у переданому масиві значення не має. Оптимізуйте запити таким чином:

1. Використовуйте індекси бази даних для стовпців, за якими фільтрують плагіни
2. Профілюйте запити за допомогою `withDebug` із `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## FAQ {#faq}

### Загальні питання {#general-questions}

#### П: Чи можна використовувати Kysera без executor? {#q-can-i-use-kysera-without-the-executor}

**В:** Так, але плагіни не перехоплюватимуть запити. Базові утиліти (пагінація, парсинг помилок, логування) працюють із сирим Kysely:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Для повноцінної роботи плагінів (soft-delete, RLS, аудит тощо) використовуйте `createExecutor()`.

---

#### П: Які бази даних підтримуються? {#q-which-databases-are-supported}

**В:** Kysera підтримує всі бази даних, які підтримує Kysely:

| База даних | Перевірено | Примітки |
| --- | --- | --- |
| PostgreSQL | ✅ | Основна цільова платформа розробки |
| MySQL | ✅ | Повна підтримка |
| SQLite | ✅ | Булеві значення використовують 1/0 |
| MSSQL (SQL Server) | ✅ | Вимагає ORDER BY для OFFSET |
| PlanetScale | ⚠️ | Сумісна з MySQL |
| CockroachDB | ⚠️ | Сумісна з PostgreSQL |
| Oracle | ❓ | Не тестувалася, має працювати через Kysely |

---

#### П: Як обробляти різні булеві типи в різних базах даних? {#q-how-do-i-handle-different-boolean-types-across-databases}

**В:** Використовуйте значення, специфічні для діалекту, або створіть утиліти абстракції:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### П: Чи можна використовувати кілька плагінів одночасно? {#q-can-i-use-multiple-plugins-together}

**В:** Так, передайте масив у `createExecutor()`:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Зверніть увагу, що `timestampsPlugin` та `auditPlugin` працюють лише через `extendRepository` — вони нічого не роблять у прямих запитах через executor або DAL. Щоб отримувати автоматичні мітки часу та журнал аудиту, використовуйте `createORM()` і репозиторії, створені за допомогою `orm.createRepository()`.

Порядок у масиві не має значення: порядок виконання визначається за значенням `priority` кожного плагіна (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### П: Як запускати тести на кількох базах даних? {#q-how-do-i-run-tests-against-multiple-databases}

Запустіть ці команди в корені робочої копії Kysera за наявності локального рушія Docker та Compose. Попередній перегляд показує список кроків без звернення до Docker.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

Скрипт `test:docker` викликає `xec test-docker`. Він запускає тимчасовий проєкт PostgreSQL і MySQL, очікує їх готовності, виконує серіалізований набір тестів і прибирає ресурси. Опція `--mssql` додає експериментальний SQL Server.
Детальніше дивіться у [налаштуванні Docker](/uk/docs/guides/multi-database#docker-setup).

Для наявних виділених тестових сервісів спочатку встановіть їхні хости та порти.
Використовуйте `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`,
щоб вибрати PostgreSQL і вимкнути виявлення інших мережевих сервісів.
Невстановлений прапорець може спричинити перевірку локального порту.

В окремому наборі тестів застосунку використовуйте явні прапорці ввімкнення (opt-in) для кожного сервісу.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### П: Який максимальний розмір сторінки? {#q-whats-the-maximum-page-size}

**В:** Максимум становить **10 000 елементів на сторінку**. Більші ліміти обмежуються внутрішньо — це обмеження є приватним для модуля, тому його не можна імпортувати чи налаштувати:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Чому встановлено такий ліміт?**

- Запобігає випадковим проблемам із пам'яттю
- Захищає базу даних від надто важких запитів
- Заохочує використання курсорної пагінації для великих наборів даних

**Щоб перевизначити (не рекомендується):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Питання щодо Repository та DAL {#repository--dal-questions}

#### П: Що варто використовувати — Repository чи DAL? {#q-should-i-use-repository-or-dal}

**В:** Використовуйте обидва підходи разом (патерн CQRS-lite):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Використовуйте Repository, коли:**
- Потрібні CRUD-операції
- Потрібна валідація через Zod
- Потрібні типобезпечні мутації
- Ви працюєте з окремими сутностями

**Використовуйте DAL, коли:**
- Потрібні складні join-запити
- Потрібні агрегації
- Потрібні нестандартні запити
- Виконуються операції лише для читання

---

#### П: Як спільно використовувати плагіни між Repository та DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**В:** Спільне використання плагінів забезпечується через executor:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### П: Чи можна вимкнути плагіни для окремих запитів? {#q-can-i-disable-plugins-for-specific-queries}

**В:** Так — обійдіть усі плагіни за допомогою сирого екземпляра Kysely або вимкніть поведінку окремого плагіна через метадані запиту:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Як альтернатива, використовуйте метадані плагіна на рівні запиту — soft-delete пропускає свій фільтр, коли задано `includeDeleted`:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Питання щодо плагінів {#plugin-questions}

#### П: Як створити власні плагіни? {#q-how-do-i-create-custom-plugins}

**В:** Реалізуйте інтерфейс `Plugin` із `@kysera/executor`:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Плагіни Kysera перехоплюють **конструктори запитів** (`interceptQuery`), а не AST запиту. Хук `transformQuery` належить до власного API `KyselyPlugin` у Kysely — якщо вам потрібні перетворення на рівні AST, напишіть плагін Kysely і підключіть його через `db.withPlugin()`.

Приклади в наявних плагінах:
- `@kysera/soft-delete` — просте додавання умови WHERE
- `@kysera/rls` — фільтрація на основі тенанта
- `@kysera/audit` — методи розширення репозиторію (журналювання аудиту + відновлення)

---

#### П: Чи працюють плагіни у транзакціях? {#q-do-plugins-work-with-transactions}

**В:** Так, плагіни зберігаються в транзакціях:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Для Repository:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Додаткові ресурси {#additional-resources}

- [Основні концепції](/uk/docs/core-concepts/overview)
- [Посібник із пагінації](/uk/docs/guides/pagination)
- [Посібник з обробки помилок](/uk/docs/core-concepts/error-handling)
- [Розробка плагінів](/uk/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Усе ще виникають проблеми?** [Створіть issue на GitHub](https://github.com/kysera-dev/kysera/issues/new), вказавши:
- Версію Kysera (`@kysera/core`, `@kysera/executor` тощо)
- Тип і версію бази даних
- Мінімальний код для відтворення проблеми
- Повідомлення про помилки та трасування стека (stack traces)
