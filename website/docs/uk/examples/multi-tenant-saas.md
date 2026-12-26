---
title: "Мультитенантний SaaS"
description: "Архітектурні патерни мультитенантності"
slug: "/uk/docs/examples/multi-tenant-saas"
locale: "uk"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# Мультитенантний SaaS {#multi-tenant-saas}

Корпоративна мультитенантна архітектура, що демонструє автоматичну ізоляцію тенантів за допомогою плагіна RLS.

> **Примітка**: Це демонстраційний CLI-приклад, який показує автоматичну ізоляцію тенантів за допомогою плагіна `@kysera/rls`. У ньому реалізовано:
>
> - ✅ Плагін RLS для автоматичної фільтрації за тенантом (ручні вирази WHERE не потрібні)
> - ✅ Керування контекстом RLS через `rlsContext.runAsync()`
> - ✅ Повні CRUD-операції з автоматичною ізоляцією тенантів
> - ✅ Підтримка системного контексту для міжтенантних операцій
> - ❌ НЕ реалізовано журнал аудиту (лише схема)
> - ❌ Реалізовано лише репозиторій користувачів (проєкти й завдання описані тільки в схемі)
>
> **Примітка**: Хоча в кодовій базі існує клас `TenantContext`, фактична реалізація його НЕ використовує. Натомість у прикладі застосовується `rlsContext` з `@kysera/rls`.

## Що демонструє цей приклад {#what-this-example-demonstrates}

Цей приклад показує **готовий до продакшену патерн** ізоляції тенантів за допомогою плагіна RLS:

- **Патерн колонки-дискримінатора** — використання колонки `tenant_id` для ізоляції на рівні рядків
- **Автоматична фільтрація за тенантом** — `filter` звужує рядки, які запит може прочитати або змінити
- **Керування контекстом RLS** — використання `rlsContext.runAsync()` для встановлення області дії тенанта
- **Міжтенантний захист** — повна ізоляція між тенантами, перевірена тестами
- **Підтримка системного контексту** — можливість обходити RLS для адміністративних або системних операцій
- **Типобезпечні репозиторії** — повна підтримка TypeScript із Kysely

Це рекомендований підхід для продакшен-застосунків, оскільки він усуває ризик забути додати фільтри тенантів вручну.

## Схема бази даних {#database-schema}

Фактична реалізація використовує таку TypeScript-схему (див. `src/db/schema.ts`):

```typescript
interface Database {
  tenants: {
    id: Generated<number>
    name: string
    slug: string // unique identifier (e.g., 'acme-corp')
    plan: 'free' | 'pro' | 'enterprise'
    max_users: number
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  users: {
    id: Generated<number>
    tenant_id: number
    email: string
    name: string
    role: 'owner' | 'admin' | 'member'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  projects: {
    id: Generated<number>
    tenant_id: number
    name: string
    description: string | null
    status: 'active' | 'archived'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  tasks: {
    id: Generated<number>
    tenant_id: number
    project_id: number
    title: string
    description: string | null
    status: 'todo' | 'in_progress' | 'done'
    assigned_to: number | null
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  audit_logs: {
    id: Generated<number>
    tenant_id: number
    table_name: string
    entity_id: string
    operation: 'INSERT' | 'UPDATE' | 'DELETE'
    old_values: string | null // Note: string, not JSONB
    new_values: string | null // Note: string, not JSONB
    user_id: number | null
    created_at: Generated<Date>
  }
}
```

**Статус реалізації**:

- ✅ Репозиторій users — повністю реалізований з ізоляцією тенантів
- 📋 Таблиці projects, tasks, audit_logs — схему визначено, але репозиторії ще не реалізовано

## Керування контекстом RLS {#rls-context-management}

### Налаштування контексту через rlsContext {#context-setup-with-rlscontext}

Фактична реалізація використовує контекст RLS із `@kysera/rls` (див. `src/index.ts`).
Тут показано лише таблицю `users` — повна схема прикладу застосовує такий самий фільтр тенанта також до `projects`, `tasks` і `audit_logs`:

```typescript
import { rlsContext, rlsPlugin, defineRLSSchema, filter } from '@kysera/rls'
import { createExecutor } from '@kysera/executor'

// Define RLS schema with automatic tenant filtering (excerpt: users table;
// the example also covers projects, tasks, and audit_logs)
const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId }))
    ],
    defaultDeny: false
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true,
    allowUnfilteredQueries: false
  })
])

// Usage in CLI example - wrap operations in rlsContext.runAsync():
await rlsContext.runAsync(
  {
    auth: {
      userId: 1,
      roles: ['admin'],
      tenantId: 1, // Acme Corporation
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    const userRepo = createUserRepository(executor)

    // All queries automatically filtered by tenant_id = 1
    const users = await userRepo.findAll()
    // SELECT * FROM users WHERE tenant_id = 1 (automatic!)
  }
)
```

### Middleware для запитів (рекомендовано для вебзастосунків) {#request-middleware-recommended-for-web-apps}

> **Примітка**: Фактичний приклад є CLI-застосунком. Наведене нижче middleware для Express є рекомендованим патерном для продакшен-вебзастосунків, які використовують плагін RLS.

```typescript example
// Recommended pattern for Express applications
import { Request, Response, NextFunction } from 'express'
import { rlsContext } from '@kysera/rls'

export async function tenantMiddleware(req: Request, res: Response, next: NextFunction) {
  // Extract tenant from subdomain
  const subdomain = extractSubdomain(req.hostname)

  if (!subdomain) {
    return res.status(400).json({ error: 'Tenant not specified' })
  }

  // Look up tenant
  const tenant = await db
    .selectFrom('tenants')
    .where('slug', '=', subdomain)
    .selectAll()
    .executeTakeFirst()

  if (!tenant) {
    return res.status(404).json({ error: 'Tenant not found' })
  }

  // Set RLS context for this request
  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user?.id || 0,
        tenantId: tenant.id,
        roles: req.user?.roles || [],
        isSystem: false
      },
      timestamp: new Date()
    },
    next
  )
}

function extractSubdomain(hostname: string): string | null {
  // acme.app.com → acme
  const parts = hostname.split('.')
  if (parts.length >= 3) {
    return parts[0] ?? null
  }
  return null
}
```

## Репозиторій з областю дії тенанта та плагіном RLS {#tenant-scoped-repository-with-rls-plugin}

Фактична реалізація (див. `src/repositories/user.repository.ts`) використовує плагін RLS для автоматичної фільтрації за тенантом:

```typescript example
import { rlsContext } from '@kysera/rls'
import type { Executor } from '@kysera/core'

export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      // Get tenant_id from RLS context
      const ctx = rlsContext.getContextOrNull()
      if (typeof ctx?.auth?.tenantId !== 'number') {
        throw new Error('RLS context with tenantId is required for create operations')
      }

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: ctx.auth.tenantId, // Use the verified numeric ID
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .updateTable('users')
        .set({
          ...validated,
          updated_at: new Date()
        })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async delete(id: number): Promise<void> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      await executor
        .deleteFrom('users')
        .where('id', '=', id)
        .execute()
    }
  }
}
```

**Ключові моменти**:

- **Ручна фільтрація за тенантом не потрібна** — плагін RLS автоматично додає `WHERE tenant_id = ctx.auth.tenantId`
- **Приймає лише `Executor`** — не потрібно передавати `TenantContext` або ідентифікатор тенанта
- **Автоматична безпека** — усі запити SELECT, UPDATE та DELETE фільтруються за тенантом
- **Явний INSERT** — для операцій INSERT значення `tenant_id` потрібно вказувати явно з `rlsContext`
- **Валідація є опціональною** — керується змінною середовища
- **Усуває помилки безпеки** — немає ризику забути додати фільтри тенантів

## Альтернативний патерн: ручна фільтрація за тенантом (не використовується в прикладі) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Важливо**: Фактична реалізація прикладу в `examples/multi-tenant-saas` справді використовує плагін `@kysera/rls`, як показано вище. Проте ви також можете реалізувати ізоляцію тенантів за допомогою ручної фільтрації, якщо віддаєте перевагу більш явному контролю. У цьому розділі показано ручний підхід для ознайомлення, хоча він більш схильний до помилок, оскільки фільтри тенантів можна випадково забути додати.

### Ручна фільтрація через TenantContext {#manual-filtering-with-tenantcontext}

Хоча в кодовій базі за шляхом `src/middleware/tenant-context.ts` існує клас `TenantContext`, фактична реалізація його НЕ використовує. Ось як ви могли б застосувати його для ручної фільтрації:

```typescript example
import { TenantContext } from './middleware/tenant-context.js'

export function createUserRepository(executor: Executor<Database>, tenantContext: TenantContext) {
  const getTenantId = () => tenantContext.getTenantId()

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Manual filter - easy to forget!
        .executeTakeFirst()

      return row ? mapUserRow(row) : null
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: getTenantId(), // Manual injection
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set({ ...validated, updated_at: new Date() })
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Critical for security!
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    }
  }
}
```

**Недоліки ручної фільтрації**:

- **Схильність до помилок** — легко забути `.where('tenant_id', '=', getTenantId())`
- **Багатослівність** — фільтр доводиться додавати до кожного запиту
- **Ризик для безпеки** — один забутий фільтр може призвести до витоку даних між тенантами
- **Складність аудиту** — кожен запит потрібно перевіряти вручну

**Переваги плагіна RLS (використовується в прикладі)**:

- **Автоматичність** — фільтри обмежують читання, оновлення й видалення в налаштованих таблицях
- **Вища безпека** — єдина політика тенантів для читань через репозиторій і DAL
- **Чистіший код** — без повторюваних виразів WHERE
- **Системний контекст** — за потреби легко обійти обмеження для адміністративних операцій

### З патерном ORM (альтернатива поточній реалізації) {#with-orm-pattern-alternative-to-current-implementation}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

async function createUserReader(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const users = orm.createRepository(executor =>
    createSimpleRepository(executor, 'users', row => row)
  )

  // Call from the request handler after authentication and tenant resolution.
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => users.findAll())
}
```

### З патерном DAL {#with-dal-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').select(['id', 'email']).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, email: string) => {
  const tenantId = rlsContext.getTenantId()
  if (typeof tenantId !== 'number') throw new Error('Missing numeric tenant')
  // A SQL filter cannot supply INSERT values. Do not accept tenant_id from the body.
  return ctx.db.insertInto('users')
    .values({ email, tenant_id: tenantId })
    .returning(['id', 'email'])
    .executeTakeFirstOrThrow()
})

async function createUserAccess(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema })])
  return {
    list(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        getUsers(executor)
      )
    },
    // Invoke only after checking the caller may add users to this tenant.
    add(userId: number, tenantId: number, email: string) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        createUser(executor, email)
      )
    }
  }
}
```

**Переваги використання @kysera/rls:**

- SQL-фільтр звужує SELECT, UPDATE та DELETE. Під час INSERT передавайте тенанта явно.
- Централізоване визначення політик
- Підтримка системного контексту через `rlsContext.asSystemAsync()`
- Перевірка доступу на рівні рядків
- Знижений ризик помилок безпеки через забуті фільтри

## Альтернативний патерн: використання плагіна @kysera/audit {#alternative-pattern-using-kyseraaudit-plugin}

> **Важливо**: Фактичний приклад у `examples/multi-tenant-saas` НЕ реалізує функціональність журналювання аудиту. Хоча схема містить структуру таблиці `audit_logs` (зі стовпцями типу `string` для old_values/new_values, а не JSONB), для неї немає реалізації репозиторію чи налаштованого плагіна. У цьому розділі показано, як ви можете додати журнал аудиту за допомогою пакета `@kysera/audit` у власному застосунку.

```typescript
import { auditPlugin } from '@kysera/audit'

const audit = auditPlugin({
  getUserId: () => getCurrentUserId(),
  metadata: () => ({
    tenant_id: tenantContext.getTenantId(),
    ip: getCurrentRequest().ip
  })
})

const orm = await createORM(db, [audit])

// All changes logged with tenant context
```

**Примітка**: Якщо ви реалізуєте журналювання аудиту у власному застосунку, пам'ятайте, що схема `audit_logs` у прикладі використовує стовпці типу `string` для old_values/new_values. Вам знадобиться серіалізувати дані через JSON.stringify перед збереженням або змінити схему на JSONB, якщо ваша база даних це підтримує.

## Ключові патерни {#key-patterns}

1. **Колонка-дискримінатор** — `tenant_id` у кожній таблиці з областю дії тенанта
2. **Автоматична фільтрація RLS** — `filter` звужує рядки, які запит може прочитати або змінити
3. **Керування контекстом RLS** — використання `rlsContext.runAsync()` для встановлення області дії тенанта для кожного запиту/операції
4. **Явний tenant_id для INSERT** — для операцій INSERT `tenant_id` явно береться з `rlsContext.getTenantId()`
5. **Підтримка системного контексту** — використання `isSystem: true` у контексті RLS для обходу фільтрів тенантів в адміністративних операціях
6. **Ізоляція тенантів** — тестуйте відсутній контекст, чужих тенантів, а також шляхи читання й запису. Прямі виклики Kysely обходять політики застосунку.
7. **Типобезпека** — повна підтримка TypeScript із Kysely

## Міркування щодо безпеки {#security-considerations}

```typescript
// With RLS plugin, tenant filtering is automatic and enforced
await rlsContext.runAsync(
  {
    auth: {
      userId: req.user.id,
      tenantId: req.tenant.id, // From server-side tenant resolution, NEVER from client
      roles: req.user.roles,
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    // All queries automatically filtered - no way to forget!
    await executor
      .updateTable('users')
      .set(data)
      .where('id', '=', id)
      .execute()
    // WHERE tenant_id = req.tenant.id is added automatically by RLS plugin
  }
)

// CRITICAL: Never trust client-provided tenant ID
// Always resolve tenant server-side from:
// - Subdomain (acme.app.com → tenant lookup)
// - Verified JWT token
// - Session data
// - Database lookup

// For admin/system operations that need cross-tenant access
await rlsContext.runAsync(
  {
    auth: {
      userId: adminUserId,
      tenantId: 0,
      roles: ['system'],
      isSystem: true // Bypasses RLS filters
    },
    timestamp: new Date()
  },
  async () => {
    // Can access all tenants' data
    const allUsers = await executor.selectFrom('users').selectAll().execute()
  }
)
```

## Запуск прикладу {#running-the-example}

Повний готовий до запуску застосунок знаходиться в репозиторії за посиланням
[examples/multi-tenant-saas](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas).

```bash
# Clone the repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera/examples/multi-tenant-saas

# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb multitenant_example
export DATABASE_URL="postgresql://localhost/multitenant_example"

# Run migrations and seed test data (2 tenants with users, projects, tasks)
pnpm migrate
pnpm seed

# Run the example
pnpm dev
```

Повний покроковий опис дивіться у файлі [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) застосунку.
