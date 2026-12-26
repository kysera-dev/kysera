---
title: "Мультитенантність із RLS"
description: "Ізоляція тенантів за допомогою плагіна RLS, розмежування на рівні схем для кожного тенанта та нативний RLS у PostgreSQL"
slug: "/uk/docs/guides/multi-tenancy"
locale: "uk"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Мультитенантність із RLS {#multi-tenancy-with-rls}

Цей посібник описує побудову мультитенантного застосунку з Kysera: вибір архітектури ізоляції, забезпечення ізоляції на рівні рядків за допомогою `@kysera/rls`, розмежування за схемами через `@kysera/executor` та опціональне генерування нативних політик PostgreSQL RLS.

## Вибір архітектури {#choosing-an-architecture}

**Ізоляція на рівні рядків** — усі тенанти спільно використовують одні й ті самі таблиці; кожен рядок, що належить тенанту, містить стовпець `tenant_id`, а [плагін RLS](/uk/docs/plugins/rls) автоматично додає `WHERE tenant_id = ...` до запитів. Одна схема, один шлях міграцій, один пул з'єднань. Це оптимальний варіант за замовчуванням для SaaS із великою кількістю невеликих тенантів.

**Окрема схема для кожного тенанта** — кожен тенант отримує власну схему PostgreSQL з ідентичними таблицями; запити обмежуються областю видимості за допомогою `executor.withSchema('tenant_x')`. Сильніше фізичне розділення та простий експорт або видалення даних окремого тенанта, але ціною запуску міграцій для кожного тенанта окремо. Обирайте цей підхід для меншої кількості великих тенантів або коли вимоги до ізоляції потребують окремих просторів імен.

Обидва підходи можна поєднувати: ви можете використовувати ізоляцію на рівні рядків усередині кількох спільних схем.

## Ізоляція на рівні рядків від А до Я {#row-based-isolation-end-to-end}

У прикладах нижче використовується така схема:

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

### 1. Визначення політик {#1-define-policies}

`defineRLSSchema` валідує та повертає карту політик для кожної таблиці. Політики створюються за допомогою функцій-конструкторів:

- `filter(operation, condition, options?)` — додає умови WHERE; `operation` може бути `'read'` або `'all'`. Умова **має бути синхронною** і повертати об'єкт із пар стовпець/значення.
- `allow(operation | operations[], condition, options?)` — надає доступ, коли умова є істинною (для оновлення та видалення перевіряється відносно зачепленого рядка).
- `deny(operation, condition?, options?)` — блокує доступ, коли умова є істинною; виконується перед правилами `allow` (пріоритет за замовчуванням — 100). Без умови забороняє доступ завжди.
- `validate('create' | 'update' | 'all', condition, options?)` — перевіряє дані мутації перед виконанням.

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

Мутації репозиторіїв за замовчуванням мають `defaultDeny: true`. Валідатор може відхилити запис, але відповідне правило `allow` все одно необхідне. Відсутній `tenantId` ніколи не повинен прибирати умову тенанта. Порожній масив вище не відповідає жодному рядку.

### 2. Створення виконавця {#2-create-the-executor}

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

Корисні параметри `rlsPlugin` (усі опціональні, крім `schema`): `tables` / `excludeTables` для визначення таблиць, яких торкається плагін, `bypassRoles` для ролей, що обходять RLS на **всіх** таблицях, `auditDecisions: true` для журналювання кожного рішення політики, функція зворотного виклику `onViolation` та `primaryKeyColumn` (за замовчуванням `'id'`) для вибірки рядків, яку виконують запобіжники мутацій.

### 3. Налаштування контексту на рівні запиту {#3-establish-request-scoped-context}

Плагін зчитує ідентифікатор тенанта з контексту на основі `AsyncLocalStorage`. Обгорніть кожен запит у `rlsContext.run` / `rlsContext.runAsync`, щоб кожен запит усередині обробника — через Repository, DAL або безпосередньо через виконавець — фільтрувався без передавання ідентифікаторів тенанта вручну:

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

`createRLSContext` перевіряє наявність `userId` і те, що `roles` є масивом. Об'єкт `auth` також приймає `organizationIds`, `permissions`, `attributes` та `isSystem`.

### 4. Що і де застосовується (0.9) {#4-what-is-enforced-where-09}

Починаючи з версії v0.9, політики фільтрації застосовуються на **рівні SQL як для UPDATE і DELETE, так і для SELECT** — мутація, виконана будь-яким способом (Repository, DAL, необроблений виконавець), не зможе зачепити рядки поза межами області фільтрації викликача, оскільки ті самі предикати додаються до умови WHERE виразу.

INSERT не має умови WHERE для звуження вибірки, тому перевірки на рівні значень (політики `validate` та `allow`) виконуються в обгортках методів репозиторію (`create` / `update` / `delete` у репозиторіях, створених через `createORM`). Якщо ви виконуєте вставку через DAL або безпосередньо через виконавець, спрямовуйте створення через репозиторій — або підкріплюйте їх [нативним RLS у PostgreSQL](#native-postgresql-rls) — щоб зберегти контроль на рівні значень.

Репозиторії, розширені цим плагіном, також отримують два допоміжні методи:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Системні завдання {#5-system-jobs}

Два окремі випадки:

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

`isSystem: true` обходить усі політики; він прив'язаний до контексту та відображається в журналах аудиту, на відміну від прямого доступу до сирого з'єднання.

### 6. Тестування політик без бази даних {#6-test-policies-without-a-database}

Утиліти для тестування експортуються з основної точки входу `@kysera/rls`:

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

`PolicyTester` також надає методи `testPolicy(table, policyName, context)`, `listPolicies(table)` та `getTables()`.

## Окрема схема для кожного тенанта {#schema-per-tenant}

Для ізоляції на основі схем обмежуйте запити за допомогою `withSchema` — повернений екземпляр зберігає повне перехоплення плагінами — і використовуйте вбудований `schemaPlugin` з `@kysera/executor` для централізованої валідації та задання схем за замовчуванням:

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

Примітки:

- `schemaPlugin` працює на рівні CONTEXT (пріоритет 1100, перед плагінами безпеки), а також приймає функцію `resolveSchema(context)` для динамічної маршрутизації та асинхронний хук `validateSchema`, що перевіряється під час ініціалізації. Інші плагіни можуть зчитувати результат через `getResolvedSchema(context)`.
- Проксі `withSchema` кешуються для кожного виконавця в LRU-кеші з обмеженням у **100 схем**; понад цей ліміт найдавніше використаний проксі перебудовується за вимогою. Виклик `withSchema` на кожен запит є дешевим.
- Міграції мають виконуватися один раз для кожної схеми тенанта — закладіть це у свій пайплайн розгортання.

## Нативний RLS у PostgreSQL {#native-postgresql-rls}

Для глибокого захисту в PostgreSQL ви можете застосовувати політики безпосередньо в самій базі даних, щоб навіть з'єднання в обхід застосунку (psql, BI-інструменти) були обмежені. Підшлях `@kysera/rls/native` генерує DDL із того самого об'єкта схеми.

Нативне генерування охоплює лише політики `allow` / `deny`, які містять сирий SQL у `using` / `withCheck` — ці поля існують у звичайних літералах об'єктів політик (функції-конструктори їх не встановлюють). Політики `filter` і `validate` працюють лише на рівні ORM і пропускаються:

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

Під час виконання віддзеркалюйте контекст застосунку в налаштування сесії PostgreSQL. `syncContextToPostgres` використовує `set_config(..., true)`, що має **область дії транзакції** — викликайте його всередині транзакції, яка виконує захищені запити. PostgreSQL очищує ці локальні налаштування під час commit або rollback.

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

## Підводні камені {#pitfalls}

:::warning

- **Ніколи не використовуйте `getRawDb` у коді, що працює з даними тенантів.** Він повертає необгорнутий екземпляр Kysely та обходить *кожен* плагін, зокрема RLS. Він існує для внутрішніх потреб плагінів. Якщо потрібно вимкнути поведінку одного плагіна (наприклад, включити м'яко видалені рядки), використовуйте `withPluginMetadata(executor, {...})` — це залишає всі інші плагіни активними.
- **`withPluginMetadata` не може вимкнути RLS.** Канал метаданих доступний будь-якому викликачу без автентифікації, тому `@kysera/rls` навмисно його ігнорує. Санкціоновані обходи прив'язані до контексту та підлягають аудиту: `ctx.auth.isSystem`, `bypassRoles` на рівні плагіна, `skipFor` на рівні таблиці або `repo.withoutRLS()`.
- **`requireContext` за замовчуванням має значення `true`.** Запит без контексту викидає `RLSContextError` — це безпечна поведінка за замовчуванням; не вимикайте її, щоб приховати помилки у фонових завданнях, натомість передайте завданню системний контекст. Якщо ви все ж встановите `requireContext: false`, зберігши `allowUnfilteredQueries: false`, оператори SELECT/UPDATE/DELETE без контексту отримають неможливий предикат і не відповідатимуть жодному рядку.
- **Умови фільтрів є синхронними.** Отримуйте будь-які асинхронні дані (наприклад, пошук тенанта) *до* створення контексту й зчитуйте їх із `ctx.auth` усередині фільтра.

:::

## Пов'язані матеріали {#related}

- [Плагін RLS](/uk/docs/plugins/rls) — повна документація плагіна
- [Довідник API @kysera/rls](/uk/docs/api/rls)
- [Приклад мультитенантного SaaS](/uk/docs/examples/multi-tenant-saas)
- [Конфігурація з кількома базами даних](/uk/docs/guides/multi-database)
