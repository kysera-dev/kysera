---
title: "Мультитенантность с RLS"
description: "Изоляция тенантов с помощью плагина RLS, разделение по схемам (schema-per-tenant) и нативный RLS в PostgreSQL"
slug: "/ru/docs/guides/multi-tenancy"
locale: "ru"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Мультитенантность с RLS {#multi-tenancy-with-rls}

Это руководство описывает создание мультитенантного приложения с использованием Kysera: выбор архитектуры изоляции, обеспечение построчной изоляции с помощью `@kysera/rls`, разделение по схемам с помощью `@kysera/executor` и опциональную генерацию нативных политик PostgreSQL RLS.

## Выбор архитектуры {#choosing-an-architecture}

**Построчная изоляция** — все тенанты используют общие таблицы; каждая строка, принадлежащая тенанту, содержит столбец `tenant_id`, а [плагин RLS](/ru/docs/plugins/rls) автоматически добавляет `WHERE tenant_id = ...` в запросы. Одна схема, один путь миграций, один пул соединений. Это оптимальный вариант по умолчанию для SaaS со множеством небольших тенантов.

**Отдельная схема для каждого тенанта (schema-per-tenant)** — каждый тенант получает собственную схему PostgreSQL с идентичными таблицами; запросы ограничиваются с помощью `executor.withSchema('tenant_x')`. Более строгое физическое разделение и простой экспорт или удаление данных отдельного тенанта ценой необходимости запускать миграции для каждого тенанта. Выбирайте этот подход для небольшого числа крупных тенантов или когда требования к изоляции обязывают использовать отдельные пространства имён.

Оба подхода можно комбинировать: вы можете применять построчную изоляцию внутри нескольких общих схем.

## Построчная изоляция от начала до конца {#row-based-isolation-end-to-end}

В примерах ниже используется следующая схема:

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. Определение политик {#1-define-policies}

`defineRLSSchema` валидирует и возвращает карту политик для каждой таблицы. Политики создаются с помощью функций-конструкторов:

- `filter(operation, condition, options?)` — добавляет условия WHERE; `operation` принимает значение `'read'` или `'all'`. Условие **должно быть синхронным** и возвращать объект с парами столбец/значение.
- `allow(operation | operations[], condition, options?)` — предоставляет доступ, когда условие истинно (для update/delete вычисляется для затрагиваемой строки).
- `deny(operation, condition?, options?)` — блокирует доступ, когда условие истинно; выполняется перед правилами allow (приоритет по умолчанию — 100). Без условия запрещает доступ всегда.
- `validate('create' | 'update' | 'all', condition, options?)` — проверяет данные мутации перед выполнением.

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

Для мутаций в репозитории по умолчанию установлено `defaultDeny: true`. Валидатор может отклонить запись, но подходящая политика `allow` по-прежнему требуется. Отсутствующий `tenantId` ни в коем случае не должен удалять условие по тенанту. Пустой массив в примере выше не соответствует ни одной строке.

### 2. Создание исполнителя {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

Полезные опции `rlsPlugin` (все необязательны, кроме `schema`): `tables` / `excludeTables` для ограничения списка таблиц, которые затрагивает плагин; `bypassRoles` для ролей, обходящих RLS во **всех** таблицах; `auditDecisions: true` для логирования каждого решения политики; коллбэк `onViolation`; и `primaryKeyColumn` (по умолчанию `'id'`) для поиска строк, выполняемого защитными механизмами мутаций.

### 3. Настройка контекста на уровне запроса {#3-establish-request-scoped-context}

Плагин считывает идентификатор тенанта из контекста на базе `AsyncLocalStorage`. Оборачивайте каждый запрос в `rlsContext.run` / `rlsContext.runAsync`, чтобы каждый запрос внутри обработчика — через Repository, DAL или напрямую через исполнитель — фильтровался без необходимости пробрасывать идентификаторы тенантов вручную:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext` проверяет наличие `userId` и то, что `roles` является массивом. Объект `auth` также принимает `organizationIds`, `permissions`, `attributes` и `isSystem`.

### 4. Что и где применяется (0.9) {#4-what-is-enforced-where-09}

Начиная с версии 0.9, политики `filter` применяются на **уровне SQL для UPDATE и DELETE так же, как и для SELECT** — мутация, выполненная любым способом (Repository, DAL, сырой исполнитель), не сможет затронуть строки за пределами области фильтрации вызывающего, поскольку те же предикаты добавляются в секцию WHERE выражения.

В INSERT нет секции WHERE для сужения выборки, поэтому проверки на уровне значений (политики `validate` и `allow`) выполняются в обёртках методов репозитория (`create` / `update` / `delete` в репозиториях, созданных через `createORM`). Если вы выполняете вставку через DAL или напрямую через исполнитель, направляйте операции создания через репозиторий — или дополните их [нативным RLS в PostgreSQL](#native-postgresql-rls), чтобы сохранить проверки на уровне значений.

Репозитории, расширенные плагином, также получают два вспомогательных метода:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Системные задачи {#5-system-jobs}

Два различных случая:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true` обходит все политики; такой обход привязан к контексту и отражается в логах аудита, в отличие от лазейки в виде сырого подключения.

### 6. Тестирование политик без базы данных {#6-test-policies-without-a-database}

Утилиты для тестирования экспортируются из основной точки входа `@kysera/rls`:

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester` также предоставляет методы `testPolicy(table, policyName, context)`, `listPolicies(table)` и `getTables()`.

## Отдельная схема для каждого тенанта {#schema-per-tenant}

Для изоляции на уровне схем ограничивайте запросы с помощью `withSchema` — возвращаемый экземпляр полностью сохраняет перехват плагинами — и используйте встроенный `schemaPlugin` из `@kysera/executor` для централизованной валидации схем и задания схемы по умолчанию:

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

Примечания:

- `schemaPlugin` выполняется на уровне CONTEXT (приоритет 1100, до плагинов безопасности), а также принимает функцию `resolveSchema(context)` для динамической маршрутизации и асинхронный хук `validateSchema`, проверяемый при инициализации. Другие плагины могут получить результат через `getResolvedSchema(context)`.
- Прокси `withSchema` кэшируются на уровне исполнителя в LRU-кэше с ограничением в **100 схем**; при превышении лимита наименее используемый прокси пересоздаётся по требованию. Вызов `withSchema` на каждый запрос обходится дёшево.
- Миграции должны выполняться по одному разу для каждой схемы тенанта — учитывайте это в вашем пайплайне деплоя.

## Нативный RLS в PostgreSQL {#native-postgresql-rls}

Для эшелонированной защиты в PostgreSQL вы можете применять политики в самой базе данных, чтобы ограничения действовали даже для подключений в обход приложения (`psql`, BI-инструменты). Подмодуль `@kysera/rls/native` генерирует DDL из того же объекта схемы.

Нативная генерация охватывает только политики `allow` / `deny`, содержащие сырой SQL в `using` / `withCheck` — эти поля присутствуют в обычных литералах объектов политик (функции-конструкторы их не задают). Политики `filter` и `validate` работают только на уровне ORM и пропускаются:

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

Во время выполнения дублируйте контекст приложения в настройки сессии PostgreSQL. `syncContextToPostgres` использует `set_config(..., true)` с **областью действия в рамках транзакции** — вызывайте его внутри той же транзакции, которая выполняет защищённые запросы. PostgreSQL сбрасывает эти локальные настройки при коммите или откате.

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## Подводные камни {#pitfalls}

:::warning

- **Никогда не используйте `getRawDb` в коде, обслуживающем тенантов.** Он возвращает необёрнутый экземпляр Kysely и обходит *каждый* плагин, включая RLS. Он предназначен для внутренней логики плагинов. Если вам нужно отключить поведение одного плагина (например, включить мягко удалённые строки), используйте `withPluginMetadata(executor, {...})` — это оставит все остальные плагины активными.
- **`withPluginMetadata` не может отключить RLS.** Канал метаданных доступен любому вызывающему без аутентификации, поэтому `@kysera/rls` намеренно игнорирует его. Санкционированные способы обхода привязаны к контексту и поддаются аудиту: `ctx.auth.isSystem`, `bypassRoles` на уровне плагина, `skipFor` на уровне таблицы или `repo.withoutRLS()`.
- **`requireContext` по умолчанию равен `true`.** Запрос без контекста выбрасывает `RLSContextError` — это безопасное поведение по умолчанию; не отключайте его, чтобы заглушить ошибки в фоновых задачах, лучше передавайте задаче системный контекст. Если вы всё же установите `requireContext: false` при `allowUnfilteredQueries: false`, выражения SELECT/UPDATE/DELETE без контекста получат невыполнимый предикат и не вернут ни одной строки.
- **Условия фильтров синхронны.** Получайте любые асинхронные данные (например, поиск тенанта) *до* создания контекста и считывайте их из `ctx.auth` внутри фильтра.

:::

## Связанные материалы {#related}

- [Плагин RLS](/ru/docs/plugins/rls) — полная документация по плагину
- [Справочник API @kysera/rls](/ru/docs/api/rls)
- [Пример мультитенантного SaaS](/ru/docs/examples/multi-tenant-saas)
- [Конфигурация с несколькими базами данных](/ru/docs/guides/multi-database)
