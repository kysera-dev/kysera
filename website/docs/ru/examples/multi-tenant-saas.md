---
title: "Мультитенантный SaaS"
description: "Паттерны мультитенантной архитектуры"
slug: "/ru/docs/examples/multi-tenant-saas"
locale: "ru"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# Мультитенантный SaaS {#multi-tenant-saas}

Мультитенантная архитектура корпоративного уровня, демонстрирующая автоматическую изоляцию тенантов с помощью плагина RLS.

> **Примечание**: Это демонстрационный CLI-пример, показывающий автоматическую изоляцию тенантов с использованием плагина `@kysera/rls`. В нём реализовано:
>
> - ✅ Плагин RLS для автоматической фильтрации по тенанту (без необходимости вручную добавлять условия WHERE)
> - ✅ Управление контекстом RLS с помощью `rlsContext.runAsync()`
> - ✅ Полный набор CRUD-операций с автоматической изоляцией тенантов
> - ✅ Поддержка системного контекста для кросс-тенантных операций
> - ❌ НЕ реализовано журналирование аудита (только схема)
> - ❌ Реализован только репозиторий пользователей (проекты и задачи представлены только в схеме)
>
> **Примечание**: Хотя в кодовой базе присутствует класс `TenantContext`, он НЕ используется в фактической реализации. Вместо него в примере применяется `rlsContext` из `@kysera/rls`.

## Что демонстрирует этот пример {#what-this-example-demonstrates}

Этот пример показывает **готовый к продакшену паттерн** изоляции тенантов с помощью плагина RLS:

- **Паттерн столбца-дискриминатора** — использование столбца `tenant_id` для изоляции на уровне строк
- **Автоматическая фильтрация по тенанту** — `filter` ограничивает набор строк, которые запрос может прочитать или изменить
- **Управление контекстом RLS** — использование `rlsContext.runAsync()` для задания области видимости тенанта
- **Защита от кросс-тенантного доступа** — полная изоляция между тенантами, подтверждённая тестами
- **Поддержка системного контекста** — возможность обхода RLS для административных и системных операций
- **Типобезопасные репозитории** — полная поддержка TypeScript с Kysely

Это рекомендуемый подход для продакшен-приложений, поскольку он устраняет риск случайно забыть добавить фильтры по тенанту вручную.

## Схема базы данных {#database-schema}

В фактической реализации используется следующая схема TypeScript (см. `src/db/schema.ts`):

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

**Статус реализации**:

- ✅ Репозиторий пользователей — полностью реализован с изоляцией тенантов
- 📋 Проекты, задачи, журналы аудита (`audit_logs`) — схема определена, но репозитории пока не реализованы

## Управление контекстом RLS {#rls-context-management}

### Настройка контекста с помощью rlsContext {#context-setup-with-rlscontext}

Фактическая реализация использует контекст RLS из `@kysera/rls` (см. `src/index.ts`).
Здесь показана только таблица `users` — в полной схеме примера тот же фильтр по тенанту применяется также к `projects`, `tasks` и `audit_logs`:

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

### Middleware запросов (рекомендуется для веб-приложений) {#request-middleware-recommended-for-web-apps}

> **Примечание**: Фактический пример представляет собой CLI-приложение. Приведённое ниже middleware для Express является рекомендуемым паттерном для продакшен-веб-приложений, использующих плагин RLS.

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

## Репозиторий в области видимости тенанта с плагином RLS {#tenant-scoped-repository-with-rls-plugin}

Фактическая реализация (см. `src/repositories/user.repository.ts`) использует плагин RLS для автоматической фильтрации по тенанту:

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

**Ключевые моменты**:

- **Ручная фильтрация по тенанту не нужна** — плагин RLS автоматически добавляет `WHERE tenant_id = ctx.auth.tenantId`
- **Принимает только `Executor`** — не нужно передавать `TenantContext` или идентификатор тенанта
- **Автоматическая безопасность** — все запросы SELECT, UPDATE и DELETE фильтруются по тенанту
- **Явная вставка (INSERT)** — для операций INSERT значение `tenant_id` необходимо явно задать из `rlsContext`
- **Валидация опциональна** — зависит от переменной окружения
- **Устраняет уязвимости безопасности** — нет риска забыть добавить фильтры по тенанту

## Альтернативный паттерн: ручная фильтрация по тенанту (не используется в примере) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Важно**: Фактическая реализация примера в `examples/multi-tenant-saas` ДЕЙСТВИТЕЛЬНО использует плагин `@kysera/rls`, как показано выше. Однако вы также можете реализовать изоляцию тенантов с помощью ручной фильтрации, если предпочитаете более явный контроль. В этом разделе показан ручной подход в образовательных целях, хотя он более подвержен ошибкам, поскольку фильтр по тенанту можно случайно забыть добавить.

### Ручная фильтрация с помощью TenantContext {#manual-filtering-with-tenantcontext}

Хотя класс `TenantContext` присутствует в кодовой базе по пути `src/middleware/tenant-context.ts`, в фактической реализации он НЕ используется. Вот как можно было бы применять его для ручной фильтрации:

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

**Недостатки ручной фильтрации**:

- **Подверженность ошибкам** — легко забыть `.where('tenant_id', '=', getTenantId())`
- **Многословность** — фильтр приходится добавлять в каждый запрос
- **Риск безопасности** — один забытый фильтр может привести к утечке данных между тенантами
- **Сложность аудита** — необходимо проверять каждый запрос вручную

**Преимущества плагина RLS (используется в примере)**:

- **Автоматизм** — фильтры ограничивают чтение, обновление и удаление в настроенных таблицах
- **Повышенная безопасность** — единая политика тенанта используется для чтений как через репозиторий, так и через DAL
- **Более чистый код** — никаких повторяющихся условий WHERE
- **Системный контекст** — при необходимости легко обойти ограничения для административных операций

### С паттерном ORM (альтернатива текущей реализации) {#with-orm-pattern-alternative-to-current-implementation}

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

### С паттерном DAL {#with-dal-pattern}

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

**Преимущества использования @kysera/rls:**

- SQL-фильтр сужает область действия SELECT, UPDATE и DELETE. При INSERT тенант указывается явно.
- Централизованное определение политик
- Поддержка системного контекста через `rlsContext.asSystemAsync()`
- Проверка доступа на уровне строк
- Снижение риска уязвимостей из-за забытых фильтров

## Альтернативный паттерн: использование плагина @kysera/audit {#alternative-pattern-using-kyseraaudit-plugin}

> **Важно**: В фактическом примере `examples/multi-tenant-saas` НЕ реализована функциональность журналирования аудита. Хотя схема включает структуру таблицы `audit_logs` (со столбцами типа `string` для `old_values`/`new_values`, а не JSONB), для неё нет реализации репозитория или настроенного плагина. В этом разделе показано, как можно добавить журналирование аудита с помощью пакета `@kysera/audit` в вашем собственном приложении.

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

**Примечание**: Если вы реализуете журналирование аудита в своём приложении, помните, что в схеме `audit_logs` примера для `old_values`/`new_values` используются столбцы типа `string`. Вам потребуется сериализовать данные через `JSON.stringify` перед сохранением или изменить схему на JSONB, если ваша база данных это поддерживает.

## Ключевые паттерны {#key-patterns}

1. **Столбец-дискриминатор** — `tenant_id` в каждой таблице, привязанной к тенанту
2. **Автоматическая фильтрация RLS** — `filter` ограничивает строки, которые запрос может прочитать или изменить
3. **Управление контекстом RLS** — использование `rlsContext.runAsync()` для задания области видимости тенанта на каждый запрос или операцию
4. **Явный `tenant_id` при INSERT** — для операций INSERT `tenant_id` явно извлекается из `rlsContext.getTenantId()`
5. **Поддержка системного контекста** — используйте `isSystem: true` в контексте RLS для обхода фильтров тенанта в административных операциях
6. **Изоляция тенантов** — тестируйте отсутствие контекста, чужих тенантов, а также пути чтения и записи. Прямые вызовы Kysely обходят политики приложения.
7. **Типобезопасность** — полная поддержка TypeScript с Kysely

## Вопросы безопасности {#security-considerations}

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

## Запуск примера {#running-the-example}

Полное готовое к запуску приложение находится в репозитории по пути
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

Подробное руководство см. в файле [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) приложения.
