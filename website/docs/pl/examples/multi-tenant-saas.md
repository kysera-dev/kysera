---
title: "SaaS w architekturze multi-tenant"
description: "Wzorce architektury multi-tenant"
slug: "/pl/docs/examples/multi-tenant-saas"
locale: "pl"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# SaaS w architekturze multi-tenant {#multi-tenant-saas}

Korporacyjna architektura multi-tenant demonstrująca automatyczną izolację tenantów za pomocą wtyczki RLS.

> **Uwaga**: To jest przykładowa aplikacja CLI demonstrująca automatyczną izolację tenantów przy użyciu wtyczki `@kysera/rls`. Implementuje ona:
>
> - ✅ Wtyczkę RLS do automatycznego filtrowania tenantów (bez konieczności ręcznego dodawania klauzul WHERE)
> - ✅ Zarządzanie kontekstem RLS za pomocą `rlsContext.runAsync()`
> - ✅ Pełne operacje CRUD z automatyczną izolacją tenantów
> - ✅ Obsługę kontekstu systemowego dla operacji między tenantami
> - ❌ NIE implementuje rejestrowania audytu (tylko schemat)
> - ❌ Zaimplementowano wyłącznie repozytorium użytkowników (projekty i zadania istnieją tylko w schemacie)
>
> **Uwaga**: Choć w bazie kodu istnieje klasa `TenantContext`, NIE jest ona używana przez właściwą implementację. Przykład wykorzystuje zamiast tego `rlsContext` z `@kysera/rls`.

## Co demonstruje ten przykład {#what-this-example-demonstrates}

Ten przykład przedstawia **wzorzec gotowy do użycia produkcyjnego** dla izolacji tenantów z wykorzystaniem wtyczki RLS:

- **Wzorzec kolumny dyskryminującej** — użycie kolumny `tenant_id` do izolacji na poziomie wierszy
- **Automatyczne filtrowanie tenantów** — `filter` zawęża wiersze, które zapytanie może odczytać lub zmodyfikować
- **Zarządzanie kontekstem RLS** — użycie `rlsContext.runAsync()` do ustawienia zakresu tenanta
- **Ochrona przed dostępem między tenantami** — pełna izolacja między tenantami, zweryfikowana testami
- **Obsługa kontekstu systemowego** — możliwość pominięcia RLS dla operacji administracyjnych i systemowych
- **Repozytoria z bezpieczeństwem typów** — pełne wsparcie TypeScript z Kysely

Jest to zalecane podejście dla aplikacji produkcyjnych, ponieważ eliminuje ryzyko przypadkowego pominięcia ręcznych filtrów tenanta.

## Schemat bazy danych {#database-schema}

Właściwa implementacja korzysta z poniższego schematu TypeScript (zobacz `src/db/schema.ts`):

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

**Status implementacji**:

- ✅ Repozytorium użytkowników — w pełni zaimplementowane z izolacją tenantów
- 📋 Projekty, zadania, audit_logs — schemat zdefiniowany, ale repozytoria nie zostały jeszcze zaimplementowane

## Zarządzanie kontekstem RLS {#rls-context-management}

### Konfiguracja kontekstu za pomocą rlsContext {#context-setup-with-rlscontext}

Właściwa implementacja korzysta z kontekstu RLS z pakietu `@kysera/rls` (zobacz `src/index.ts`).
Pokazano tu wyłącznie tabelę `users` — pełny schemat w przykładzie stosuje
ten sam filtr tenanta również do tabel `projects`, `tasks` oraz `audit_logs`:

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

### Middleware żądań (zalecane dla aplikacji webowych) {#request-middleware-recommended-for-web-apps}

> **Uwaga**: Właściwy przykład jest aplikacją CLI. Poniższe middleware Express stanowi zalecany wzorzec dla produkcyjnych aplikacji webowych korzystających z wtyczki RLS.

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

## Repozytorium w zakresie tenanta z wtyczką RLS {#tenant-scoped-repository-with-rls-plugin}

Właściwa implementacja (zobacz `src/repositories/user.repository.ts`) wykorzystuje wtyczkę RLS do automatycznego filtrowania tenantów:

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

**Kluczowe punkty**:

- **Brak potrzeby ręcznego filtrowania tenanta** — wtyczka RLS automatycznie dodaje `WHERE tenant_id = ctx.auth.tenantId`
- **Przyjmuje wyłącznie `Executor`** — nie trzeba przekazywać `TenantContext` ani identyfikatora tenanta
- **Automatyczne bezpieczeństwo** — wszystkie zapytania SELECT, UPDATE i DELETE są filtrowane według tenanta
- **Jawny INSERT** — w przypadku operacji INSERT wartość `tenant_id` musi zostać jawnie ustawiona z `rlsContext`
- **Walidacja jest opcjonalna** — zależy od zmiennej środowiskowej
- **Eliminuje błędy bezpieczeństwa** — brak ryzyka pominięcia filtrów tenanta

## Wzorzec alternatywny: ręczne filtrowanie tenantów (nieużywane w przykładzie) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Ważne**: Właściwa implementacja przykładu w `examples/multi-tenant-saas` FAKTYCZNIE korzysta z wtyczki `@kysera/rls`, tak jak pokazano powyżej. Możesz jednak wdrożyć izolację tenantów za pomocą ręcznego filtrowania, jeśli preferujesz bardziej jawną kontrolę. Ta sekcja przedstawia podejście ręczne w celach edukacyjnych, choć jest ono bardziej podatne na błędy, ponieważ łatwo przypadkowo zapomnieć o dodaniu filtrów tenanta.

### Ręczne filtrowanie za pomocą TenantContext {#manual-filtering-with-tenantcontext}

Choć w bazie kodu pod ścieżką `src/middleware/tenant-context.ts` znajduje się klasa `TenantContext`, NIE jest ona używana przez właściwą implementację. Oto jak wyglądałoby jej użycie do ręcznego filtrowania:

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

**Wady ręcznego filtrowania**:

- **Podatne na błędy** — łatwo zapomnieć o `.where('tenant_id', '=', getTenantId())`
- **Rozwlekłe** — filtr trzeba dodawać do każdego zapytania
- **Ryzyko bezpieczeństwa** — pojedynczy pominięty filtr może doprowadzić do wycieku danych między tenantami
- **Trudne w audycie** — konieczność ręcznej weryfikacji każdego zapytania

**Zalety wtyczki RLS (użytej w przykładzie)**:

- **Automatyczna** — filtry zawężają odczyty, aktualizacje i usunięcia w skonfigurowanych tabelach
- **Bezpieczniejsza** — jedna polityka tenanta dla odczytów zarówno z repozytorium, jak i z DAL
- **Czytelniejszy kod** — brak powtarzalnych klauzul WHERE
- **Kontekst systemowy** — łatwe pomijanie ograniczeń w operacjach administracyjnych, gdy jest to potrzebne

### Ze wzorcem ORM (alternatywa dla obecnej implementacji) {#with-orm-pattern-alternative-to-current-implementation}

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

### Ze wzorcem DAL {#with-dal-pattern}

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

**Zalety korzystania z @kysera/rls:**

- Filtr SQL zawęża operacje SELECT, UPDATE i DELETE. Przy operacji INSERT należy jawnie podać tenanta.
- Scentralizowane definicje polityk
- Obsługa kontekstu systemowego przez `rlsContext.asSystemAsync()`
- Walidacja dostępu na poziomie wierszy
- Zmniejszone ryzyko błędów bezpieczeństwa wynikających z pominiętych filtrów

## Wzorzec alternatywny: użycie wtyczki @kysera/audit {#alternative-pattern-using-kyseraaudit-plugin}

> **Ważne**: Właściwy przykład w `examples/multi-tenant-saas` NIE implementuje funkcji rejestrowania audytu. Choć schemat zawiera strukturę tabeli `audit_logs` (z kolumnami typu `string` dla old_values/new_values, a nie JSONB), nie ma dla niej implementacji repozytorium ani skonfigurowanej wtyczki. Ta sekcja pokazuje, jak można dodać rejestrowanie audytu za pomocą pakietu `@kysera/audit` we własnej aplikacji.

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

**Uwaga**: Jeśli implementujesz rejestrowanie audytu w swojej aplikacji, pamiętaj, że schemat tabeli audit_logs w przykładzie używa kolumn typu `string` dla old_values/new_values. Przed zapisaniem danych należy je przekonwertować za pomocą JSON.stringify lub zmodyfikować schemat tak, aby używał JSONB, jeśli Twoja baza danych go obsługuje.

## Kluczowe wzorce {#key-patterns}

1. **Kolumna dyskryminująca** — `tenant_id` w każdej tabeli przypisanej do tenanta
2. **Automatyczne filtrowanie RLS** — `filter` zawęża wiersze, które zapytanie może odczytać lub zmodyfikować
3. **Zarządzanie kontekstem RLS** — użycie `rlsContext.runAsync()` do ustawienia zakresu tenanta dla każdego żądania lub operacji
4. **Jawne `tenant_id` przy INSERT** — w operacjach INSERT wartość `tenant_id` jest jawnie pobierana z `rlsContext.getTenantId()`
5. **Obsługa kontekstu systemowego** — użycie `isSystem: true` w kontekście RLS, aby pominąć filtry tenanta w operacjach administracyjnych
6. **Izolacja tenantów** — testuj brak kontekstu, błędnych tenantów oraz zarówno ścieżki odczytu, jak i zapisu. Surowe wywołania Kysely omijają polityki na poziomie aplikacji.
7. **Bezpieczeństwo typów** — pełne wsparcie TypeScript z Kysely

## Kwestie bezpieczeństwa {#security-considerations}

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

## Uruchamianie przykładu {#running-the-example}

Pełna, możliwa do uruchomienia aplikacja znajduje się w repozytorium pod ścieżką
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

Pełny opis znajdziesz w pliku [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) aplikacji.
