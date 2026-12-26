---
title: "Mandantenfähiges SaaS"
description: "Architekturmuster für Mandantenfähigkeit"
slug: "/de/docs/examples/multi-tenant-saas"
locale: "de"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# Mandantenfähiges SaaS {#multi-tenant-saas}

Mandantenfähige Enterprise-Architektur, die eine automatische Mandantenisolation mithilfe des RLS-Plugins demonstriert.

> **Hinweis**: Dies ist ein CLI-Demonstrationsbeispiel, das eine automatische Mandantenisolation mit dem Plugin `@kysera/rls` zeigt. Es implementiert:
>
> - ✅ RLS-Plugin für automatische Mandantenfilterung (keine manuellen WHERE-Klauseln erforderlich)
> - ✅ Verwaltung des RLS-Kontexts mit `rlsContext.runAsync()`
> - ✅ Vollständige CRUD-Operationen mit automatischer Mandantenisolation
> - ✅ Unterstützung für Systemkontexte bei mandantenübergreifenden Operationen
> - ❌ Implementiert KEIN Audit-Logging (nur Schema)
> - ❌ Nur das Benutzer-Repository ist implementiert (`projects`/`tasks` sind nur als Schema vorhanden)
>
> **Hinweis**: Obwohl eine `TenantContext`-Klasse in der Codebasis existiert, wird sie von der eigentlichen Implementierung NICHT verwendet. Das Beispiel nutzt stattdessen `rlsContext` aus `@kysera/rls`.

## Was dieses Beispiel zeigt {#what-this-example-demonstrates}

Dieses Beispiel zeigt das **produktionsreife Muster** für Mandantenisolation mithilfe des RLS-Plugins:

- **Diskriminatorspalten-Muster** – Verwendung der Spalte `tenant_id` für die Isolation auf Zeilenebene
- **Automatische Mandantenfilterung** – `filter` schränkt die Zeilen ein, die eine Abfrage lesen oder ändern kann
- **Verwaltung des RLS-Kontexts** – Verwendung von `rlsContext.runAsync()` zum Festlegen des Mandantenbereichs
- **Mandantenübergreifender Schutz** – Vollständige Isolation zwischen Mandanten, verifiziert durch Tests
- **Unterstützung für Systemkontexte** – Möglichkeit, RLS für Admin-/Systemoperationen zu umgehen
- **Typsichere Repositories** – Vollständige TypeScript-Unterstützung mit Kysely

Dies ist der empfohlene Ansatz für Produktionsanwendungen, da er das Risiko eliminiert, Mandantenfilter manuell hinzuzufügen zu vergessen.

## Datenbankschema {#database-schema}

Die eigentliche Implementierung verwendet dieses TypeScript-Schema (siehe `src/db/schema.ts`):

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

**Implementierungsstatus**:

- ✅ Benutzer-Repository – Vollständig mit Mandantenisolation implementiert
- 📋 Projekte, Aufgaben, Audit-Logs (`projects`, `tasks`, `audit_logs`) – Schema definiert, Repositories aber noch nicht implementiert

## RLS-Kontextverwaltung {#rls-context-management}

### Kontext-Einrichtung mit rlsContext {#context-setup-with-rlscontext}

Die eigentliche Implementierung verwendet den RLS-Kontext aus `@kysera/rls` (siehe `src/index.ts`).
Hier ist nur die Tabelle `users` dargestellt — das vollständige Schema des Beispiels wendet denselben Mandantenfilter auch auf `projects`, `tasks` und `audit_logs` an:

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

### Request-Middleware (Empfohlen für Web-Apps) {#request-middleware-recommended-for-web-apps}

> **Hinweis**: Das eigentliche Beispiel ist eine CLI-Anwendung. Die folgende Express-Middleware ist ein empfohlenes Muster für produktive Webanwendungen, die das RLS-Plugin verwenden.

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

## Mandantenbezogenes Repository mit RLS-Plugin {#tenant-scoped-repository-with-rls-plugin}

Die eigentliche Implementierung (siehe `src/repositories/user.repository.ts`) nutzt das RLS-Plugin für eine automatische Mandantenfilterung:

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

**Wichtige Punkte**:

- **Keine manuelle Mandantenfilterung erforderlich** – Das RLS-Plugin fügt automatisch `WHERE tenant_id = ctx.auth.tenantId` hinzu
- **Akzeptiert nur `Executor`** – Es muss weder `TenantContext` noch eine Mandanten-ID übergeben werden
- **Automatische Sicherheit** – Alle SELECT-, UPDATE- und DELETE-Abfragen werden nach Mandant gefiltert
- **Explizites INSERT** – Bei INSERT-Operationen muss `tenant_id` explizit aus `rlsContext` gesetzt werden
- **Validierung ist optional** – Basierend auf einer Umgebungsvariable
- **Verhindert Sicherheitslücken** – Kein Risiko, das Hinzufügen von Mandantenfiltern zu vergessen

## Alternatives Muster: Manuelle Mandantenfilterung (im Beispiel nicht verwendet) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Wichtig**: Die eigentliche Beispielimplementierung in `examples/multi-tenant-saas` VERWENDET wie oben gezeigt das Plugin `@kysera/rls`. Sie können die Mandantenisolation jedoch auch über manuelle Filterung umsetzen, wenn Sie eine explizitere Kontrolle bevorzugen. Dieser Abschnitt zeigt den manuellen Ansatz zu Lernzwecken, auch wenn er fehleranfälliger ist, da Mandantenfilter versehentlich vergessen werden können.

### Manuelle Filterung mit TenantContext {#manual-filtering-with-tenantcontext}

Obwohl in der Codebasis unter `src/middleware/tenant-context.ts` eine `TenantContext`-Klasse existiert, wird sie von der eigentlichen Implementierung NICHT genutzt. So würden Sie sie für eine manuelle Filterung einsetzen:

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

**Nachteile manueller Filterung**:

- **Fehleranfällig** – `.where('tenant_id', '=', getTenantId())` wird leicht vergessen
- **Umständlich** – Der Filter muss jeder einzelnen Abfrage hinzugefügt werden
- **Sicherheitsrisiko** – Ein einziger vergessener Filter kann Daten über Mandantengrenzen hinweg preisgeben
- **Schwer zu prüfen** – Jede Abfrage muss manuell überprüft werden

**Vorteile des RLS-Plugins (im Beispiel verwendet)**:

- **Automatisch** – Filter schränken Lese-, Aktualisierungs- und Löschvorgänge auf konfigurierten Tabellen ein
- **Sicherer** – Eine einzige Mandantenrichtlinie für Repository- und DAL-Lesezugriffe
- **Sauberer Code** – Keine sich wiederholenden WHERE-Klauseln
- **Systemkontext** – Bei Bedarf einfach für Admin-Operationen zu umgehen

### Mit ORM-Muster (Alternative zur aktuellen Implementierung) {#with-orm-pattern-alternative-to-current-implementation}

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

### Mit DAL-Muster {#with-dal-pattern}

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

**Vorteile bei der Verwendung von @kysera/rls:**

- Der SQL-Filter schränkt SELECT, UPDATE und DELETE ein. Bei INSERT geben Sie den Mandanten explizit an.
- Zentrale Richtliniendefinitionen
- Unterstützung für Systemkontexte über `rlsContext.asSystemAsync()`
- Zugriffsprüfung auf Zeilenebene
- Geringeres Risiko von Sicherheitslücken durch vergessene Filter

## Alternatives Muster: Verwendung des @kysera/audit-Plugins {#alternative-pattern-using-kyseraaudit-plugin}

> **Wichtig**: Das eigentliche Beispiel in `examples/multi-tenant-saas` implementiert KEINE Audit-Logging-Funktionalität. Obwohl das Schema eine `audit_logs`-Tabellenstruktur (mit `string`-Spalten für `old_values`/`new_values`, nicht JSONB) enthält, gibt es dafür keine Repository-Implementierung und kein konfiguriertes Plugin. Dieser Abschnitt zeigt, wie Sie Audit-Logging mithilfe des Pakets `@kysera/audit` in Ihrer eigenen Anwendung hinzufügen können.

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

**Hinweis**: Wenn Sie Audit-Logging in Ihrer Anwendung implementieren, denken Sie daran, dass das `audit_logs`-Schema des Beispiels `string`-Spalten für `old_values`/`new_values` verwendet. Sie müssten Ihre Daten vor dem Speichern mit `JSON.stringify` serialisieren oder das Schema auf JSONB umstellen, sofern Ihre Datenbank dies unterstützt.

## Zentrale Muster {#key-patterns}

1. **Diskriminatorspalte** – `tenant_id` in jeder mandantenbezogenen Tabelle
2. **Automatische RLS-Filterung** – `filter` schränkt die Zeilen ein, die eine Abfrage lesen oder ändern kann
3. **RLS-Kontextverwaltung** – Verwendung von `rlsContext.runAsync()`, um den Mandantenbereich für jeden Request/jede Operation festzulegen
4. **Explizite `tenant_id` bei INSERT** – Bei INSERT-Operationen wird `tenant_id` explizit über `rlsContext.getTenantId()` abgerufen
5. **Unterstützung für Systemkontexte** – Verwendung von `isSystem: true` im RLS-Kontext, um Mandantenfilter für Admin-Operationen zu umgehen
6. **Mandantenisolation** – Testen Sie fehlenden Kontext, falsche Mandanten sowie sowohl Lese- als auch Schreibpfade. Rohe Kysely-Aufrufe umgehen Anwendungsrichtlinien.
7. **Typsicherheit** – Vollständige TypeScript-Unterstützung mit Kysely

## Sicherheitsüberlegungen {#security-considerations}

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

## Beispiel ausführen {#running-the-example}

Die vollständige ausführbare Anwendung befindet sich im Repository unter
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

Eine vollständige Schritt-für-Schritt-Anleitung finden Sie in der [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) der Anwendung.
