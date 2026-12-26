---
title: "Устранение неполадок и частые вопросы"
description: "Распространённые проблемы, их решения и часто задаваемые вопросы по работе с Kysera"
slug: "/ru/docs/guides/troubleshooting"
locale: "ru"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Устранение неполадок и частые вопросы {#troubleshooting-faq}

В этом руководстве описаны распространённые проблемы, с которыми можно столкнуться при работе с Kysera, а также их решения и обходные пути.

## Устранение неполадок {#troubleshooting}

### Частые ошибки {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Причина:** Microsoft SQL Server требует указывать `ORDER BY` при использовании offset-пагинации.

**Решение:** Всегда добавляйте `.orderBy()` перед вызовом методов пагинации:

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

При использовании вспомогательных функций пагинации:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Ошибки "Invalid pagination cursor" {#invalid-pagination-cursor-errors}

**Причина:** Курсор получен из другого запроса либо был повреждён или изменён.

**Решение:** Убедитесь, что курсор соответствует столбцам, указанным в `orderBy`:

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

**Важно:** Курсоры привязаны к конкретному запросу и не могут переиспользоваться между разными запросами или при другом порядке столбцов.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Причина:** Отсутствует зависимость. Пакет executor необходим для работы плагинов.

**Решение:** Установите пакет executor:

```bash
pnpm add @kysera/executor
```

Убедитесь, что все пакеты обновлены:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Плагин не перехватывает запросы {#plugin-not-intercepting-queries}

**Причина:** Используется исходный экземпляр Kysely вместо executor.

**Решение:** Создайте и используйте executor с вашими плагинами:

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

Для паттерна Repository:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Для паттерна DAL:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Ошибки типов в коде для конкретного диалекта {#type-errors-with-dialect-specific-code}

**Причина:** Работа с логическими значениями и типами данных отличается в разных базах данных.

**Решение:** Используйте значения или утилиты для конкретного диалекта:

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

#### Тайм-аут подключения к MSSQL {#connection-timeout-with-mssql}

**Причина:** База данных не существует, указана неверная строка подключения или возникли проблемы с сетью.

**Решение:** Проверьте конфигурацию Tedious и убедитесь, что база данных существует:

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

Создайте базу данных, если её нет:

```sql
CREATE DATABASE kysera_test;
```

---

### Проблемы с производительностью {#performance-issues}

#### Медленная offset-пагинация на больших наборах данных {#slow-offset-pagination-on-large-datasets}

**Проблема:** Offset-пагинация замедляется по мере роста смещения, поскольку базе данных приходится сканировать и пропускать строки.

**Решение:** Для больших наборов данных используйте курсорную пагинацию:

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

**Бенчмарк:** Курсорная пагинация сохраняет время выполнения запроса ~1–2 мс независимо от позиции, тогда как offset-пагинация при больших смещениях может деградировать до 100+ мс.

---

#### Проблемы с памятью при больших выборках {#memory-issues-with-large-result-sets}

**Проблема:** Загрузка тысяч строк в память приводит к ошибкам нехватки памяти.

**Решение:** Используйте встроенную потоковую обработку Kysely или ограничивайте размер страниц:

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

**Примечание:** Kysera не предоставляет отдельную утилиту `executeStream`. Для потокового чтения больших наборов данных используйте напрямую встроенный метод Kysely `.stream()`.

---

#### Медленные запросы при использовании плагинов {#slow-queries-with-plugins}

**Проблема:** Цепочка из нескольких плагинов замедляет выполнение запросов.

**Решение:** Порядок выполнения плагинов фиксируется их свойством `priority` (большее значение выполняется раньше: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — порядок элементов в передаваемом массиве значения не имеет. Оптимизируйте запросы следующим образом:

1. Добавьте индексы базы данных на столбцы, по которым фильтруют плагины
2. Профилируйте запросы с помощью `withDebug` из `@kysera/debug`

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

## Частые вопросы (FAQ) {#faq}

### Общие вопросы {#general-questions}

#### В: Можно ли использовать Kysera без executor? {#q-can-i-use-kysera-without-the-executor}

**О:** Да, но плагины не будут перехватывать запросы. Базовые утилиты (пагинация, разбор ошибок, логирование) работают с исходным Kysely:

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

Для полноценной работы плагинов (soft-delete, RLS, аудит и т. д.) используйте `createExecutor()`.

---

#### В: Какие базы данных поддерживаются? {#q-which-databases-are-supported}

**О:** Kysera поддерживает все базы данных, с которыми работает Kysely:

| База данных        | Протестирована | Примечания                           |
| ------------------ | -------------- | ------------------------------------ |
| PostgreSQL         | ✅             | Основная целевая платформа           |
| MySQL              | ✅             | Полная поддержка                     |
| SQLite             | ✅             | Логические значения хранятся как 1/0 |
| MSSQL (SQL Server) | ✅             | Требует ORDER BY для OFFSET          |
| PlanetScale        | ⚠️             | Совместима с MySQL                   |
| CockroachDB        | ⚠️             | Совместима с PostgreSQL              |
| Oracle             | ❓             | Не тестировалась, должна работать через Kysely |

---

#### В: Как работать с разными типами boolean в разных базах данных? {#q-how-do-i-handle-different-boolean-types-across-databases}

**О:** Используйте значения для конкретного диалекта или создайте вспомогательные функции абстракции:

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

#### В: Можно ли использовать несколько плагинов вместе? {#q-can-i-use-multiple-plugins-together}

**О:** Да, передайте массив в `createExecutor()`:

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

Обратите внимание, что `timestampsPlugin` и `auditPlugin` работают только через `extendRepository` — они ничего не делают при прямых запросах через executor или DAL. Чтобы получить автоматические метки времени и аудит-логирование, используйте `createORM()` и репозитории, созданные с помощью `orm.createRepository()`.

Порядок элементов в массиве не имеет значения: порядок выполнения определяется по свойству `priority` каждого плагина (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### В: Как запускать тесты сразу для нескольких баз данных? {#q-how-do-i-run-tests-against-multiple-databases}

Выполните эти команды в корне клона репозитория Kysera при запущенном локальном Docker Engine и Compose. Предварительный просмотр выводит список шагов без обращения к Docker.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

Скрипт `test:docker` вызывает `xec test-docker`. Он запускает временный проект с PostgreSQL и MySQL, дожидается готовности сервисов, последовательно прогоняет набор тестов и очищает окружение. Опция `--mssql` добавляет экспериментальный SQL Server. Подробнее см. в разделе [Настройка Docker](/ru/docs/guides/multi-database#docker-setup).

При использовании уже развёрнутых выделенных тестовых сервисов сначала задайте их хосты и порты. Используйте `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`, чтобы выбрать PostgreSQL и отключить поиск остальных сетевых сервисов. Незаданный флаг может запустить опрос локальных портов.

В отдельном наборе тестов приложения явно включайте флаги для каждого сервиса.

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

#### В: Каков максимальный размер страницы? {#q-whats-the-maximum-page-size}

**О:** Максимум составляет **10 000 элементов на страницу**. Большие значения лимита усекаются внутри модуля — это ограничение является приватным для модуля, поэтому его нельзя импортировать или настроить:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Зачем нужно это ограничение?**

- Предотвращает случайные проблемы с памятью
- Защищает базу данных от слишком тяжёлых запросов
- Стимулирует использование курсорной пагинации для больших наборов данных

**Как обойти (не рекомендуется):**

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

### Вопросы о Repository и DAL {#repository--dal-questions}

#### В: Что использовать: Repository или DAL? {#q-should-i-use-repository-or-dal}

**О:** Используйте оба подхода вместе (паттерн CQRS-lite):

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

**Используйте Repository для:**
- CRUD-операций
- Проверки данных через Zod
- Типобезопасных мутаций
- Работы с отдельными сущностями

**Используйте DAL для:**
- Сложных join-запросов
- Агрегаций
- Пользовательских запросов
- Операций только для чтения

---

#### В: Как использовать общие плагины для Repository и DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**О:** Общее использование плагинов обеспечивается через executor:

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

#### В: Можно ли отключить плагины для отдельных запросов? {#q-can-i-disable-plugins-for-specific-queries}

**О:** Да — обойдите все плагины, используя исходный экземпляр Kysely, либо отключите поведение конкретного плагина через метаданные на уровне запроса:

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

В качестве альтернативы используйте метаданные плагина для конкретного запроса — например, soft-delete пропускает фильтрацию, если задан флаг `includeDeleted`:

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

### Вопросы о плагинах {#plugin-questions}

#### В: Как создать собственные плагины? {#q-how-do-i-create-custom-plugins}

**О:** Реализуйте интерфейс `Plugin` из `@kysera/executor`:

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

Плагины Kysera перехватывают **построители запросов** (`interceptQuery`), а не AST запроса. Хук `transformQuery` относится к собственному API `KyselyPlugin` в Kysely — если вам нужны преобразования на уровне AST, напишите плагин Kysely и подключите его через `db.withPlugin()`.

Примеры можно посмотреть в существующих плагинах:
- `@kysera/soft-delete` — простое добавление условий WHERE
- `@kysera/rls` — фильтрация по арендаторам (tenant-based)
- `@kysera/audit` — методы расширения репозитория (аудит-логирование и восстановление)

---

#### В: Работают ли плагины в транзакциях? {#q-do-plugins-work-with-transactions}

**О:** Да, плагины сохраняются внутри транзакций:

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

## Дополнительные ресурсы {#additional-resources}

- [Основные концепции](/ru/docs/core-concepts/overview)
- [Руководство по пагинации](/ru/docs/guides/pagination)
- [Руководство по обработке ошибок](/ru/docs/core-concepts/error-handling)
- [Разработка плагинов](/ru/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Проблема не решена?** [Создайте issue на GitHub](https://github.com/kysera-dev/kysera/issues/new), указав:
- Версию Kysera (`@kysera/core`, `@kysera/executor` и др.)
- Тип и версию базы данных
- Минимальный воспроизводимый код
- Сообщения об ошибках и трассировки стека
