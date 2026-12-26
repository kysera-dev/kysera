---
title: "SaaS multi-tenant"
description: "Modèles d'architecture multi-tenant"
slug: "/fr/docs/examples/multi-tenant-saas"
locale: "fr"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# SaaS multi-tenant {#multi-tenant-saas}

Architecture multi-tenant d'entreprise illustrant l'isolation automatique des tenants à l'aide du plugin RLS.

> **Note** : Il s'agit d'un exemple de démonstration en ligne de commande illustrant l'isolation automatique des tenants à l'aide du plugin `@kysera/rls`. Il implémente :
>
> - ✅ Le plugin RLS pour le filtrage automatique par tenant (aucune clause WHERE manuelle nécessaire)
> - ✅ La gestion du contexte RLS avec `rlsContext.runAsync()`
> - ✅ Des opérations CRUD complètes avec isolation automatique des tenants
> - ✅ La prise en charge du contexte système pour les opérations inter-tenants
> - ❌ N'implémente PAS la journalisation d'audit (schéma uniquement)
> - ❌ Seul le repository des utilisateurs est implémenté (projects/tasks sont uniquement dans le schéma)
>
> **Note** : Bien qu'une classe `TenantContext` existe dans la base de code, elle n'est PAS utilisée par l'implémentation réelle. L'exemple utilise plutôt `rlsContext` de `@kysera/rls`.

## Ce que démontre cet exemple {#what-this-example-demonstrates}

Cet exemple présente le **modèle prêt pour la production** pour l'isolation des tenants à l'aide du plugin RLS :

- **Modèle de colonne discriminante** - Utilisation de la colonne `tenant_id` pour l'isolation au niveau des lignes
- **Filtrage automatique par tenant** - `filter` restreint les lignes qu'une requête peut lire ou modifier
- **Gestion du contexte RLS** - Utilisation de `rlsContext.runAsync()` pour définir la portée du tenant
- **Protection inter-tenants** - Isolation complète entre tenants, vérifiée par des tests
- **Prise en charge du contexte système** - Possibilité de contourner RLS pour les opérations d'administration ou système
- **Repositories typés en toute sécurité** - Prise en charge complète de TypeScript avec Kysely

C'est l'approche recommandée pour les applications en production, car elle élimine le risque d'oublier d'ajouter manuellement des filtres par tenant.

## Schéma de base de données {#database-schema}

L'implémentation réelle utilise ce schéma TypeScript (voir `src/db/schema.ts`) :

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

**État de l'implémentation** :

- ✅ Repository des utilisateurs - Entièrement implémenté avec isolation par tenant
- 📋 Projets, tâches, journaux d'audit (`projects`, `tasks`, `audit_logs`) - Schéma défini, mais les repositories ne sont pas encore implémentés

## Gestion du contexte RLS {#rls-context-management}

### Configuration du contexte avec rlsContext {#context-setup-with-rlscontext}

L'implémentation réelle utilise le contexte RLS de `@kysera/rls` (voir `src/index.ts`).
Seule la table `users` est présentée ici — le schéma complet de l'exemple applique également le même filtre de tenant à `projects`, `tasks` et `audit_logs` :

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

### Middleware de requête (recommandé pour les applications web) {#request-middleware-recommended-for-web-apps}

> **Note** : L'exemple réel est une application CLI. Le middleware Express suivant constitue un modèle recommandé pour les applications web en production utilisant le plugin RLS.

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

## Repository cloisonné par tenant avec le plugin RLS {#tenant-scoped-repository-with-rls-plugin}

L'implémentation réelle (voir `src/repositories/user.repository.ts`) utilise le plugin RLS pour le filtrage automatique par tenant :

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

**Points clés** :

- **Aucun filtrage manuel par tenant nécessaire** - Le plugin RLS ajoute automatiquement `WHERE tenant_id = ctx.auth.tenantId`
- **Prend uniquement `Executor`** - Pas besoin de passer `TenantContext` ni l'identifiant du tenant
- **Sécurité automatique** - Toutes les requêtes SELECT, UPDATE et DELETE sont filtrées par tenant
- **INSERT explicite** - `tenant_id` doit être défini explicitement depuis `rlsContext` pour les opérations INSERT
- **Validation facultative** - Basée sur une variable d'environnement
- **Élimine les failles de sécurité** - Aucun risque d'oublier d'ajouter des filtres par tenant

## Modèle alternatif : filtrage manuel par tenant (non utilisé dans l'exemple) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Important** : L'implémentation réelle de l'exemple dans `examples/multi-tenant-saas` UTILISE bien le plugin `@kysera/rls` comme indiqué ci-dessus. Toutefois, vous pouvez aussi implémenter l'isolation des tenants avec un filtrage manuel si vous préférez un contrôle plus explicite. Cette section présente l'approche manuelle à des fins pédagogiques, bien qu'elle soit plus sujette aux erreurs puisqu'on peut oublier par inadvertance d'ajouter les filtres par tenant.

### Filtrage manuel avec TenantContext {#manual-filtering-with-tenantcontext}

Bien qu'une classe `TenantContext` existe dans la base de code sous `src/middleware/tenant-context.ts`, elle n'est PAS utilisée par l'implémentation réelle. Voici comment vous l'utiliseriez pour un filtrage manuel :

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

**Inconvénients du filtrage manuel** :

- **Sujet aux erreurs** - Facile d'oublier `.where('tenant_id', '=', getTenantId())`
- **Verbeux** - Il faut ajouter le filtre à chaque requête
- **Risque de sécurité** - Un seul filtre oublié peut entraîner une fuite de données entre tenants
- **Difficile à auditer** - Nécessite de vérifier manuellement chaque requête

**Avantages du plugin RLS (utilisé dans l'exemple)** :

- **Automatique** - Les filtres restreignent la portée des lectures, mises à jour et suppressions sur les tables configurées
- **Plus sûr** - Utilisez une seule politique de tenant sur l'ensemble des lectures des repositories et de la DAL
- **Code plus propre** - Pas de clauses WHERE répétitives
- **Contexte système** - Facile à contourner pour les opérations d'administration lorsque nécessaire

### Avec le modèle ORM (alternative à l'implémentation actuelle) {#with-orm-pattern-alternative-to-current-implementation}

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

### Avec le modèle DAL {#with-dal-pattern}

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

**Avantages de l'utilisation de @kysera/rls :**

- Le filtre SQL restreint SELECT, UPDATE et DELETE. Lors d'un INSERT, fournissez le tenant explicitement.
- Définitions de politiques centralisées
- Prise en charge du contexte système via `rlsContext.asSystemAsync()`
- Validation de l'accès au niveau des lignes
- Risque réduit de failles de sécurité dues à des filtres oubliés

## Modèle alternatif : utilisation du plugin @kysera/audit {#alternative-pattern-using-kyseraaudit-plugin}

> **Important** : L'exemple réel dans `examples/multi-tenant-saas` n'implémente PAS la journalisation d'audit. Bien que le schéma inclue une structure de table `audit_logs` (avec des colonnes `string` pour old_values/new_values, et non JSONB), aucun repository ni plugin n'est configuré pour celle-ci. Cette section montre comment ajouter la journalisation d'audit avec le paquet `@kysera/audit` dans votre propre application.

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

**Note** : Si vous implémentez la journalisation d'audit dans votre application, rappelez-vous que le schéma `audit_logs` de l'exemple utilise des colonnes `string` pour old_values/new_values. Vous devrez sérialiser vos données avec `JSON.stringify` avant de les enregistrer, ou modifier le schéma pour utiliser JSONB si votre base de données le prend en charge.

## Modèles clés {#key-patterns}

1. **Colonne discriminante** - `tenant_id` sur chaque table cloisonnée par tenant
2. **Filtrage RLS automatique** - `filter` restreint les lignes qu'une requête peut lire ou modifier
3. **Gestion du contexte RLS** - Utilisation de `rlsContext.runAsync()` pour définir la portée du tenant pour chaque requête ou opération
4. **tenant_id explicite lors de l'INSERT** - Pour les opérations INSERT, `tenant_id` est extrait explicitement de `rlsContext.getTenantId()`
5. **Prise en charge du contexte système** - Utilisez `isSystem: true` dans le contexte RLS pour contourner les filtres de tenant lors des opérations d'administration
6. **Isolation des tenants** - Testez les contextes manquants, les mauvais tenants, ainsi que les chemins de lecture et d'écriture. Les appels Kysely bruts contournent les politiques applicatives.
7. **Sûreté du typage** - Prise en charge complète de TypeScript avec Kysely

## Considérations de sécurité {#security-considerations}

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

## Exécuter l'exemple {#running-the-example}

L'application complète et exécutable se trouve dans le dépôt à l'adresse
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

Consultez le [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) de l'application pour le guide complet.
