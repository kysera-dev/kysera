---
title: "Sécurité au niveau des lignes"
description: "Plugin de sécurité au niveau des lignes pour les applications multi-tenants"
slug: "/fr/docs/plugins/rls"
locale: "fr"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Plugin de sécurité au niveau des lignes (RLS) {#row-level-security-rls-plugin}

Implémentez des politiques d'autorisation déclaratives pour les applications multi-tenants avec une transformation automatique des requêtes utilisant `AsyncLocalStorage` pour la propagation du contexte.

Le plugin RLS utilise l'interface unifiée de plugin `@kysera/executor` et fonctionne avec les modèles **Repository** et **DAL** par interception des requêtes.

:::caution{title="Changement majeur dans la v0.8.0"}
**SÉCURITÉ : `requireContext` vaut désormais `true` par défaut (sécurisé par défaut)**

À partir de la v0.8.0, le plugin RLS exige un contexte RLS par défaut. Si vous mettez à niveau depuis une version antérieure et que votre application autorise des requêtes sans contexte RLS (par exemple, des tâches en arrière-plan ou des opérations système), vous devez configurer explicitement le plugin :

```typescript
// Option 1: Use system context for privileged operations (recommended)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // Runs with full access
})

// Option 2: Disable requireContext and allow unfiltered queries (use with caution)
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,      // Don't throw on missing context
  allowUnfilteredQueries: true // Allow unfiltered access (SECURITY RISK)
})
```

**Ce changement prévient les fuites de données accidentelles en garantissant que toutes les requêtes disposent d'un contexte RLS approprié.**

Consultez [Migration depuis la v0.7](#migration-from-v07) pour plus de détails.
:::


## Installation {#installation}

```bash
npm install @kysera/rls
```

`kysely` et `@kysera/executor` sont des dépendances paires **requises**. `@kysera/repository` est une dépendance paire optionnelle — installez-la lorsque vous utilisez le modèle Repository (`createORM`), ce qui débloque les vérifications de politiques au niveau des valeurs et les extensions de dépôt décrites ci-dessous. `zod` est optionnel et uniquement nécessaire pour le sous-chemin de validation `@kysera/rls/schema`.

## Utilisation de base {#basic-usage}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      filter('read', ctx => ctx.auth.roles.includes('admin') ? {} : { status: 'published' }),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## Configuration {#configuration}

### Options du plugin {#plugin-options}

```typescript
interface RLSPluginOptions<DB = unknown> {
  schema: RLSSchema<DB> // RLS policy schema (required)

  // Table selection
  tables?: string[]        // Whitelist: only these tables get RLS (takes precedence over excludeTables)
  excludeTables?: string[] // Tables to exclude from RLS

  // Security settings
  requireContext?: boolean          // Require RLS context (default: true)
  allowUnfilteredQueries?: boolean  // Allow queries without context (default: false)

  // Bypass options
  bypassRoles?: string[]  // Roles that bypass RLS for all tables

  // Logging & debugging
  logger?: KyseraLogger                          // Logger instance
  auditDecisions?: boolean                       // Log policy decisions
  onViolation?: (violation: RLSPolicyViolation) => void // Custom violation handler

  // Configuration
  primaryKeyColumn?: string  // Primary key column name (default: 'id')
  maxBulkRowChecks?: number  // Per-row policy evaluation bound for bulk mutations (default: 1000)

  // Conditional policy activation (see "Conditional Policy Activation")
  activation?: {
    environment?: string // Environment for whenEnvironment gates (default: NODE_ENV)
    features?: Set<string> | string[] | Record<string, unknown> // Feature flags for whenFeature gates
    meta?: Record<string, unknown> // Static activation metadata; per-request ctx.meta overrides on conflict
  }
}
```

Pour valider ces options à l'exécution, le sous-chemin optionnel `@kysera/rls/schema` (qui requiert `zod`) exporte `RLSPluginOptionsSchema` ainsi que ses types `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`.

### Configuration de sécurité (v0.8.0+) {#security-configuration-v080}

Le plugin RLS propose plusieurs modes de sécurité afin d'équilibrer sûreté et flexibilité :

#### Mode sécurisé (par défaut - recommandé) {#secure-mode-default---recommended}

**Configuration :**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Comportement :**
- **Un contexte manquant lève `RLSContextError`** — empêche tout accès non filtré à la base de données
- Garantit que toutes les requêtes disposent d'un contexte utilisateur approprié
- **Recommandé pour les applications en production**

**Quand l'utiliser :** SaaS multi-tenant, applications orientées utilisateur, tout système où l'isolation des données est critique.

#### Mode opérations système {#system-operations-mode}

**Configuration :**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Comportement :**
- Un contexte manquant autorise un accès non filtré
- Aucune erreur n'est levée
- **À utiliser avec prudence** — peut exposer des données au-delà des limites entre tenants

**Quand l'utiliser :** tâches en arrière-plan, tâches de maintenance système, migrations de données, tâches cron qui n'ont pas de contexte utilisateur.

**Meilleure alternative :** utilisez plutôt le contexte système :
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Mode défensif {#defensive-mode}

**Configuration :**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Comportement :**
- Un contexte manquant journalise un avertissement et **retourne des résultats vides** — les lectures reviennent vides, et les UPDATE/DELETE sont restreints pour ne correspondre à aucune ligne
- Sûr, mais ne lève pas d'erreur
- Utile lors d'une migration vers RLS

**Quand l'utiliser :** transition d'applications existantes vers RLS, chemins de code mixtes avec déploiement progressif.

#### Matrice de sécurité {#security-matrix}

| requireContext | allowUnfilteredQueries | Comportement en cas de contexte manquant | Cas d'usage |
|----------------|------------------------|------------------------------------------|-------------|
| `true` (par défaut) | N/A | **Lève `RLSContextError`** (sécurisé) | Applications en production (par défaut) |
| `false` | `false` (par défaut) | **Retourne des résultats vides ; UPDATE/DELETE ne correspondent à aucune ligne** (sûr) | Migration RLS, mode défensif |
| `false` | `true` | **Autorise l'accès non filtré** (⚠️ non sûr) | Tâches en arrière-plan, migrations |

:::danger{title="Avertissement de sécurité"}
N'utilisez `allowUnfilteredQueries: true` que si vous :
1. Comprenez les implications en matière de sécurité
2. Disposez d'autres contrôles de sécurité en place (par exemple, isolation réseau)
3. Exécutez des tâches en arrière-plan ou des opérations système sans contexte utilisateur
4. Ne pouvez pas utiliser `rlsContext.asSystemAsync()` pour un contournement explicite

**Ce paramètre peut exposer des données sensibles au-delà des limites entre tenants. Utilisez plutôt le contexte système autant que possible.**
:::

#### Exemples {#examples}

**Application SaaS en production :**
```typescript
// Secure by default
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])

// All requests must have context
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles
      },
      timestamp: new Date()
    },
    next
  )
})
```

**Tâche en arrière-plan (Option 1 - recommandée) :**
```typescript
// Use system context explicitly
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema }) // Keep secure defaults
])
const postRepo = orm.createRepository(createPostRepository)

// In your cron job
async function cleanupExpiredPosts() {
  await rlsContext.runAsync(
    {
      auth: {
        userId: 'system',
        roles: [],
        isSystem: true // Explicit bypass
      },
      timestamp: new Date()
    },
    async () => {
      // Full access with clear intent
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**Tâche en arrière-plan (Option 2 - moins sûre) :**
```typescript
// Allow unfiltered queries (use with caution)
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,
    allowUnfilteredQueries: true
  })
])
const postRepo = orm.createRepository(createPostRepository)

// No context needed but less explicit
async function cleanupExpiredPosts() {
  // Runs without RLS filtering
  const expired = await postRepo.findAll()
  // ... cleanup logic
}
```

### Options de schéma de table {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Chaque élément de `policies` est un `PolicyDefinition` — une interface unique partagée par tous les types de politiques (il n'existe pas d'interfaces spécifiques par type) :

```typescript
interface PolicyDefinition {
  type: PolicyType // 'allow' | 'deny' | 'filter' | 'validate'
  operation: Operation | Operation[] // 'read' | 'create' | 'update' | 'delete' | 'all'
  condition: PolicyCondition // returns boolean for allow/deny/validate, a conditions object for filter
  name?: string // Used in error messages, audit logs, and overridePolicy()
  priority?: number // Higher runs first (default 0; deny defaults to 100)
  using?: string // Native RLS only: SQL for the USING clause
  withCheck?: string // Native RLS only: SQL for the WITH CHECK clause
  role?: string // Native RLS only: target database role
  hints?: PolicyHints // Performance optimization hints
}
```

Vous les écrirez rarement à la main — les [constructeurs de politiques](#policy-builders) ci-dessous les retournent directement.

### Comparaison des options de contournement {#bypass-options-comparison}

**Contournement au niveau du plugin** (`excludeTables`, `bypassRoles`) :

- S'applique globalement à **toutes les tables**
- Défini lors de l'initialisation du plugin
- Utile pour exclure des tables système ou des rôles super-administrateur

**Contournement au niveau de la table** (`skipFor`) :

- S'applique uniquement à une **table spécifique**
- Défini dans la définition de schéma de la table
- Utile pour un accès administrateur propre à une table

<!-- doc-snippet: skip -->
```typescript
// Example: Using both levels
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['migrations', 'system_config'],  // Global: Skip these tables entirely
    bypassRoles: ['superadmin'],                      // Global: Superadmins bypass all RLS
  })
])

const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [...],
    skipFor: ['hr_admin'],  // Table-specific: HR admins bypass RLS on users table only
  },
  posts: {
    policies: [...],
    skipFor: ['content_admin'],  // Content admins bypass RLS on posts table only
  },
})
```

## Constructeurs de politiques {#policy-builders}

Les quatre constructeurs acceptent un dernier argument optionnel `options?: PolicyOptions` et retournent un `ConditionalPolicyDefinition` (un `PolicyDefinition` pouvant en plus porter une condition d'activation) :

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Accorde une permission selon une condition. Retourne `true` pour autoriser l'accès, `false` pour le refuser.

```typescript standalone
import { allow } from '@kysera/rls'

// Authors can update their own posts
allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId)

// Admins can do anything
allow(['read', 'create', 'update', 'delete'], ctx => ctx.auth.roles.includes('admin'))

// Multiple operations with options
allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
  name: 'ownership-policy',
  priority: 10
})
```

**Opérations :** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'`, ou un tableau d'opérations.

### deny {#deny}

Refuse explicitement l'accès. Prend le pas sur les politiques `allow`. Retourne `true` pour refuser l'accès.

```typescript standalone
import { deny } from '@kysera/rls'

// Never allow deleting system users
deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_system' in row && row.is_system === true)

// Prevent banned users from any access
deny('all', ctx => ctx.auth.attributes?.banned === true, {
  name: 'block-banned-users',
  priority: 200 // High priority for deny policies
})

// Deny all access (no condition defaults to always deny)
deny('all')
```

**Priorité :** les politiques `deny` ont une priorité par défaut de `100` (supérieure aux politiques `allow`).

### filter {#filter}

Ajoute des conditions `WHERE` aux requêtes. Retourne un objet contenant des paires colonne-valeur. Les prédicats de filtre sont appliqués aux requêtes SELECT **ainsi qu'à la portée des lignes des instructions UPDATE et DELETE** — le registre de politiques ignore l'opération déclarée lors de la collecte des filtres, de sorte qu'un `filter('read', ...)` restreint également les lignes qu'un UPDATE ou un DELETE peut affecter.

:::warning{title="Synchrone uniquement"}
**Les conditions de filtre doivent être des fonctions synchrones.** Les politiques de filtre asynchrones ne sont pas prises en charge, car les filtres sont appliqués directement aux constructeurs de requêtes au moment de la construction de la requête. Utilisez des politiques `allow()` ou `validate()` si vous avez besoin d'opérations asynchrones.
:::

```typescript
// Tenant isolation
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))

// Status-based filtering
filter('read', ctx =>
  ctx.auth.roles?.includes('admin')
    ? {} // Admins see everything
    : { status: 'active', visibility: 'public' }
)

// Multiple conditions
filter('read', ctx => ({
  tenant_id: ctx.auth.tenantId ?? [],
  deleted_at: null,
  status: 'published'
}))

// Arrays become IN (...) clauses — there is no $in operator
filter('read', ctx => ({ organization_id: ctx.auth.organizationIds ?? [] }))
```

**Opérations :** uniquement `'read'` ou `'all'` (qui devient `'read'`).

**Valeurs de condition :** les valeurs simples se compilent en comparaisons `=` et `null` en `IS NULL`. Passez directement un tableau pour obtenir une clause SQL `IN` — un tableau vide produit une condition impossible, de sorte que la requête ne correspond à aucune ligne. Une condition dont la valeur est `undefined` ne correspond à aucune ligne. Omettez explicitement une clé lorsqu'une politique autorise délibérément une portée plus large. Retourner `{}` n'ajoute aucune restriction depuis ce filtre.

### validate {#validate}

Valide les données d'entrée avant les opérations de création ou de mise à jour. Retourne `true` si les données sont valides, `false` sinon.

```typescript standalone
import { validate } from '@kysera/rls'

// Users can only create posts for themselves
validate('create', ({ data, auth }) =>
        typeof data === 'object' && data !== null && 'author_id' in data && data.author_id === auth.userId)

// Validate tenant_id matches user's tenant
validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)

// Validate status transitions
validate('update', ctx => {
  if (typeof ctx.data !== 'object' || ctx.data === null) return false
  if (!('status' in ctx.data)) return true
  const validStatuses = ['draft', 'published', 'archived']
  return typeof ctx.data.status === 'string' && validStatuses.includes(ctx.data.status)
})
```

**Opérations :** `'create'`, `'update'` ou `'all'` (s'étend à la fois à la création et à la mise à jour).

## Définition du schéma {#schema-definition}

```typescript standalone
import { defineRLSSchema, filter, allow, mergeRLSSchemas } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number; author_id: number }
  audit_logs: { id: number; tenant_id: number }
  public_content: { id: number }
}

const rlsSchema = defineRLSSchema<Database>({
  // Table-specific policies
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true // Deny operations not explicitly allowed
  },

  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(
        ['update', 'delete'],
        ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId ||
          auth.roles.includes('admin')
      )
    ]
  },

  // Admin table with role-based bypass
  audit_logs: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))],
    skipFor: ['admin', 'superuser'], // Admins can see all audit logs
    defaultDeny: true
  },

  // To leave a table without RLS, omit it from the schema entirely
  // (or list it in excludeTables). To keep it listed with full access:
  public_content: { policies: [], defaultDeny: false }
})

// Merge multiple schemas
const readAccess = defineRLSSchema<Database>({
  posts: { policies: [allow('read', ctx => ctx.auth.roles.includes('member'))] }
})
const fullSchema = mergeRLSSchemas<Database>(rlsSchema, readAccess)
```

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` valide le schéma et le retourne ; les clés de table sont contraintes par type aux tables de `DB`. Chaque table listée doit fournir `policies` sous forme de **tableau** — toute autre valeur (par exemple `public_content: {}`) lève `RLSSchemaError`. Un tableau vide `policies: []` seul ne donne pas non plus un accès complet : avec `defaultDeny: true` par défaut, les mutations sur cette table sont refusées car aucune politique `allow` ne peut jamais correspondre. Un accès complet et non filtré s'exprime en omettant la table du schéma (ou via `excludeTables`), ou — pour garder la table explicitement listée — avec `{ policies: [], defaultDeny: false }`, ce qui n'applique aucun filtre et autorise toutes les mutations.

## Gestion du contexte {#context-management}

RLS utilise `AsyncLocalStorage` de Node.js pour propager automatiquement le contexte à travers les opérations asynchrones sans passage manuel de paramètres.

### Définition du contexte {#setting-context}

```typescript
import { rlsContext, createRLSContext } from '@kysera/rls'

// Express middleware
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles,
        isSystem: false,
        permissions: user.permissions
      },
      timestamp: new Date()
    },
    async () => {
      next()
    }
  )
})

// Or use the convenience function
import { withRLSContextAsync } from '@kysera/rls'

await withRLSContextAsync(
  { auth: { userId: 1, roles: ['user'], tenantId: 'acme' }, timestamp: new Date() },
  async () => {
    // Your code here
  }
)
```

### Structure du contexte RLS {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Structure du contexte d'authentification {#auth-context-structure}

```typescript
interface RLSAuthContext<TUser = unknown> {
  userId: string | number // Required: Unique user identifier
  roles: string[] // Required: User roles array
  tenantId?: string | number // Optional: Tenant ID for multi-tenancy
  organizationIds?: (string | number)[] // Optional: For multi-org scenarios
  permissions?: string[] // Optional: Granular permissions
  attributes?: Record<string, unknown> // Optional: Custom attributes
  user?: TUser // Optional: Full user object
  isSystem?: boolean // Optional: Bypass all policies (default: false)
}
```

### Méthodes utilitaires de contexte {#context-helper-methods}

<!-- doc-snippet: skip -->
```typescript
// Get current context (throws if not set)
const ctx = rlsContext.getContext()

// Get current context or null (safe)
const ctx = rlsContext.getContextOrNull()

// Check if context exists
if (rlsContext.hasContext()) {
  // Context is available
}

// Get auth context
const auth = rlsContext.getAuth() // Throws if no context

// Get specific auth properties
const userId = rlsContext.getUserId() // Throws if no context
const tenantId = rlsContext.getTenantId() // Returns undefined if no tenant

// Check roles and permissions
if (rlsContext.hasRole('admin')) {
  // User has admin role
}

if (rlsContext.hasPermission('posts:delete')) {
  // User has specific permission
}

// Check if system context
if (rlsContext.isSystem()) {
  // Running in system/bypass mode
}
```

### Contexte système (contournement RLS) {#system-context-bypass-rls}

```typescript
// Create system context from existing context
await rlsContext.asSystemAsync(async () => {
  // All policies bypassed - full data access
  const allPosts = await postRepo.findAll()
})

// Synchronous version
const result = rlsContext.asSystem(() => {
  // System operations
  return someValue
})

// Or set isSystem: true directly
await rlsContext.runAsync(
  { auth: { userId: 'system', roles: [], isSystem: true }, timestamp: new Date() },
  async () => {
    // Full access to all data
    const allPosts = await postRepo.findAll()
  }
)
```

**Remarque :** `asSystem()` et `asSystemAsync()` nécessitent un contexte RLS existant et lèvent `RLSContextError` s'il n'en existe aucun.

## Évaluation des politiques {#policy-evaluation}

### Contexte disponible dans les politiques {#context-available-in-policies}

```typescript
interface PolicyEvaluationContext {
  auth: RLSAuthContext // Authentication context
  row?: Record<string, unknown> // Current row (for update/delete)
  data?: Record<string, unknown> // Input data (for create/update)
  request?: RLSRequestContext // Request context (optional)
  db?: Kysely<DB> // Database instance for complex policies
  meta?: Record<string, unknown> // Custom metadata
  table?: string // Table name
  operation?: string // Operation being performed
}
```

### Flux d'évaluation des politiques {#policy-evaluation-flow}

À l'initialisation, le plugin compile le schéma dans un `PolicyRegistry` (également exporté pour un usage avancé), qui regroupe les politiques de chaque table en `allow`, `deny`, `filter` et `validate`. Les politiques sont ensuite évaluées différemment selon le type d'opération :

**Pour les instructions SELECT, UPDATE et DELETE (`interceptQuery`) :**

```mermaid
flowchart TD
    Q["Query enters interceptQuery"] --> EX{"Table excluded?"}
    EX -->|Yes| PASS["Query unchanged"]
    EX -->|No| CTX{"RLS context present?"}
    CTX -->|No| MISS["Blocked: RLSContextError or zero-row predicate"]
    CTX -->|Yes| BYP{"System user or bypass role?"}
    BYP -->|Yes| PASS
    BYP -->|No| OP{"Operation"}
    OP -->|INSERT| INS["Unchanged (value checks run in repository guard)"]
    OP -->|SELECT / UPDATE / DELETE| ACT["Resolve activation gates"]
    ACT --> FIL{"Active filter policies?"}
    FIL -->|None| PASS
    FIL -->|Some| COND["Evaluate each filter's getConditions"]
    COND --> WHERE["AND conditions into WHERE clause"]
    WHERE --> OUT["Transformed query"]
```

Le chemin de requête applique uniquement les politiques **filter**. Les filtres proviennent de `registry.getFilters(table)` avec les conditions d'activation déjà résolues — un filtre conditionnel inactif pour le contexte courant est traité comme absent. Le résultat `getConditions(ctx)` de chaque filtre actif (par exemple `{ tenant_id: 1, status: 'active' }`) est combiné avec `AND` dans la clause `WHERE` de l'instruction : pour SELECT, cela délimite les lectures, et pour UPDATE/DELETE (v0.9+), les mêmes prédicats rendent les lignes situées hors de la portée de l'appelant inatteignables par quelque chemin que ce soit, y compris via DAL. INSERT ne possède pas de clause `WHERE` à restreindre — ses vérifications au niveau des valeurs s'exécutent dans le garde du dépôt ci-dessous. En cas de contexte manquant, le plugin lève `RLSContextError` (valeur par défaut `requireContext: true`) ou, avec `requireContext: false` et sans `allowUnfilteredQueries`, ajoute un prédicat impossible afin que l'instruction ne corresponde à aucune ligne. Les rôles `skipFor` définis par table contournent le transformateur de la même manière que `bypassRoles` au niveau du plugin.

**Pour les mutations (create/update/delete via `extendRepository`) :**

```mermaid
flowchart TD
    M["Repository create / update / delete"] --> CTX{"RLS context present?"}
    CTX -->|No| DENIED["RLSPolicyViolation"]
    CTX -->|Yes| BYP{"System user or bypass / skipFor role?"}
    BYP -->|Yes| OK["Mutation allowed"]
    BYP -->|No| ACT["Resolve activation gates"]
    ACT --> DENY{"Any deny policy true?"}
    DENY -->|Yes| DENIED
    DENY -->|No| VAL{"All validate policies pass? (create / update)"}
    VAL -->|No| DENIED
    VAL -->|Yes| HAS{"Any allow policies active?"}
    HAS -->|No| DD{"defaultDeny?"}
    DD -->|Yes| DENIED
    DD -->|No| OK
    HAS -->|Yes| ANY{"At least one allow true?"}
    ANY -->|No| DENIED
    ANY -->|Yes| OK
```

Les politiques `deny` sont évaluées en premier et l'emportent sur tout le reste — un seul `true` lève `RLSPolicyViolation`. Les politiques `validate` (création et mise à jour uniquement) doivent toutes réussir. Les politiques `allow` nécessitent ensuite au moins une correspondance, et `defaultDeny: true` rejette toute mutation sur une table ne disposant d'aucune politique `allow` active. Les conditions d'activation sont résolues une fois par vérification, et une politique `allow` inactive compte comme absente — ce qui, avec `defaultDeny`, entraîne toujours un refus.

### Récapitulatif des types de politiques {#policy-type-summary}

| Type | Opérations | Évaluation | Comportement |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter** | SELECT + portée des lignes UPDATE/DELETE | `interceptQuery` | Ajoute des conditions `WHERE` |
| **deny** | Toutes les mutations | En premier dans le garde de mutation | Si `true` → lève une erreur |
| **validate** | create, update | Après `deny` | Toutes doivent être `true` |
| **allow** | Toutes les mutations | En dernier | ≥1 doit être `true` |
## Extensions de Repository {#repository-extensions}

Lorsque vous utilisez RLS avec le pattern Repository, le plugin étend automatiquement les repositories avec des méthodes compatibles RLS.

### withoutRLS {#withoutrls}

Exécute des opérations en contournant RLS (nécessite un contexte existant) :

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Équivalent à :** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Vérifie si l'utilisateur actuel peut effectuer une opération sur une ligne :

```typescript
const post = await postRepo.findById(1)

// Check permissions before attempting operation
const canUpdate = await postRepo.canAccess('update', post)
if (canUpdate) {
  await postRepo.update(1, { title: 'New title' })
} else {
  throw new Error('Permission denied')
}

// Check multiple operations
const canDelete = await postRepo.canAccess('delete', post)
const canRead = await postRepo.canAccess('read', post)
```

**Opérations :** `'read'`, `'create'`, `'update'`, `'delete'`

**Retourne :** `true` si l'accès est autorisé, `false` sinon. Ne lève jamais d'erreur.

### Mutations en masse {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` appliquent les mêmes politiques basées sur les valeurs
que N appels sur une seule ligne — une mutation en masse ne contourne jamais les politiques :

- **bulkCreate** évalue `validate('create')` / `allow('create')` pour chaque entrée
  (aucune récupération de ligne n'est impliquée, l'opération n'est donc pas bornée).
- **bulkUpdate / bulkDelete** récupèrent les lignes affectées en UN seul SELECT groupé
  (via le cache de lignes partagé par opération, de sorte que les lignes déjà récupérées
  par le plugin d'audit pour la capture des anciennes valeurs sont réutilisées) et évaluent
  `allow`/`deny`/`validate` ligne par ligne. Les identifiants ne correspondant à aucune ligne sont laissés
  à la gestion des éléments introuvables de la méthode de base, exactement comme pour les appels sur une seule ligne.
- Les tables dont les politiques pour l'opération sont **uniquement basées sur des filtres** (et non
  sur un refus par défaut) évitent complètement cette récupération — les politiques `filter()` sont déjà
  appliquées en SQL pour les requêtes `SELECT`, `UPDATE` et `DELETE`.

L'évaluation par ligne est bornée par `maxBulkRowChecks` (`1000` par défaut). Un
lot plus important lève une erreur `RLSPolicyEvaluationError` au lieu de se dégrader silencieusement :

```typescript standalone
import type { Repository } from '@kysera/repository'

interface User { id: number; active: boolean }
interface Database { users: User }

function deactivate(repo: Repository<User, Database>, ids: number[]) {
  // Use the configured row-check budget and keep the whole operation atomic.
  const batchSize = 1000
  return repo.transaction(async trx => {
    const current = repo.withTransaction(trx)
    for (let offset = 0; offset < ids.length; offset += batchSize) {
      const batch = ids.slice(offset, offset + batchSize)
      await current.bulkUpdate(batch.map(id => ({ id, data: { active: false } })))
    }
  })
}
```

:::caution{title="Méthodes en masse de suppression logique (soft-delete)"}
Les méthodes propres au plugin de suppression logique (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) sont restreintes
par les politiques `filter()` au niveau SQL, mais les politiques `allow`/`deny` basées sur les valeurs
ne s'exécutent PAS pour elles (le plugin soft-delete étend les repositories
après RLS, donc RLS ne peut pas encapsuler des méthodes qui n'existent pas encore). Exprimez
les règles d'accès de suppression logique sous forme de politiques `filter()`, ou protégez ces appels avec
`canAccess()`.
:::

Tout comme les wrappers sur une seule ligne, les vérifications en masse suivent un modèle « vérifier puis agir » : exécutez-les
dans une transaction lorsque des écritures concurrentes pourraient modifier la propriété des lignes entre la
vérification et la mutation (TOCTOU).

## Patterns multi-tenant {#multi-tenant-patterns}

### Colonne discriminante {#discriminator-column}

```typescript standalone
import { defineRLSSchema, filter, allow, validate } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number }
}

const tenantSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('create', ctx => ctx.auth.roles.includes('admin')),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)
    ]
  },
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

### Extraction de sous-domaine {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Gestion des erreurs {#error-handling}

```typescript
import {
  RLSError,
  RLSPolicyViolation,
  RLSPolicyEvaluationError,
  RLSContextError
} from '@kysera/rls'

try {
  await postRepo.delete(postId)
} catch (error) {
  if (error instanceof RLSPolicyViolation) {
    // User doesn't have permission (legitimate access denial)
    res.status(403).json({ error: 'Permission denied' })
  }
  if (error instanceof RLSPolicyEvaluationError) {
    // Bug in policy code - should be investigated
    logger.error('Policy evaluation error:', {
      operation: error.operation,
      table: error.table,
      policyName: error.policyName,
      originalError: error.originalError
    })
    res.status(500).json({ error: 'Internal server error' })
  }
  if (error instanceof RLSContextError) {
    // No RLS context set
    res.status(401).json({ error: 'Not authenticated' })
  }
}
```

### Types d'erreurs {#error-types}

Toutes les erreurs RLS étendent `RLSError`, qui étend elle-même `DatabaseError` de `@kysera/core` — la gestion existante de `instanceof DatabaseError` les intercepte donc au même titre que les autres erreurs de base de données Kysera.

**`RLSPolicyViolation`**

- Levée lorsque l'accès est légitimement refusé par une politique
- L'utilisateur n'a pas la permission pour l'opération
- Contient `operation`, `table`, `reason` et éventuellement `policyName` (aucune information utilisateur)
- Devrait entraîner une réponse 403

**`RLSPolicyEvaluationError`**

- Levée lorsqu'une condition de politique lève une erreur lors de son évaluation
- Indique un bogue dans le code de la politique elle-même
- Préserve la stack trace d'origine pour le débogage
- Devrait entraîner une réponse 500 et une investigation

**Exemple :**

```typescript standalone
import { allow } from '@kysera/rls'

// A broken policy. Do not register it in production.
const broken = allow('update', () => {
  throw new TypeError('Cannot evaluate owner')
}, { name: 'owner-check' })

// During a repository update, the plugin wraps the thrown error in
// RLSPolicyEvaluationError with operation, table, policyName and originalError.
```

**`RLSContextError`**

- Levée lorsque le contexte RLS est manquant
- L'opération nécessite une authentification mais aucun contexte n'a été défini
- Message par défaut : `"No RLS context found. Ensure code runs within withRLSContext()"` (un message personnalisé peut être passé)
- Devrait entraîner une réponse 401

## Prise en charge du pattern DAL {#dal-pattern-support}

Le filtrage RLS fonctionne automatiquement avec le pattern DAL grâce à l'interception de requêtes de `@kysera/executor`.

### Utilisation avec le DAL {#usage-with-dal}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

// Define schema
const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getAllPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

const getPostById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('id', '=', id).executeTakeFirst()
)

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    // RLS filter automatically applied
    const posts = await getAllPosts(createContext(executor))

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const post = await getPostById(txCtx, 1)
      // RLS filtering still active in transaction
    })
  }
)
```

### Ce qui fonctionne avec le DAL {#what-works-with-dal}

| Fonctionnalité                                  | Fonctionne en DAL ? | Notes                                             |
| ----------------------------------------------- | ------------------- | ------------------------------------------------- |
| `rlsContext.runAsync()`                         | ✅ Oui              | Gestion du contexte                               |
| `rlsContext.getContextOrNull()`                 | ✅ Oui              | Accès au contexte                                 |
| `rlsContext.asSystemAsync()`                    | ✅ Oui              | Contournement système                             |
| **Filtrage SELECT automatique**                 | ✅ **Oui**          | Via `interceptQuery`                              |
| **Filtrage de portée des lignes UPDATE/DELETE** | ✅ **Oui**          | Prédicats de filtre ajoutés au WHERE              |
| Validation des mutations au niveau des valeurs  | ❌ Non              | Repository uniquement (`extendRepository`)        |
| Vérifications de politique INSERT               | ❌ Non              | Pas de WHERE à restreindre — utilisez Repository  |
| `repo.withoutRLS()`                             | ❌ Non              | Méthode Repository uniquement                     |
| `repo.canAccess()`                              | ❌ Non              | Méthode Repository uniquement                     |

:::warning{title="Les INSERT via DAL ne sont pas vérifiés par les politiques"}
Une requête INSERT n'a pas de clause WHERE que RLS pourrait restreindre, et l'interception au niveau du builder
ne peut pas voir les valeurs passées ultérieurement à `.values()`. Faites passer les insertions
par les repositories (où les politiques `allow`/`validate`/`deny` s'exécutent), ou ajoutez
RLS natif de la base de données comme filet de sécurité.
:::

### Politiques de filtre vs politiques de validation {#filter-vs-validation-policies}

- **Les politiques de filtre** (`filter()`) fonctionnent **à la fois en Repository et en DAL** — appliquées via `interceptQuery()`
  aux requêtes SELECT **et, depuis la v0.9, à la portée des lignes UPDATE/DELETE**
- **Les politiques de validation** (`allow()`, `deny()`, `validate()`) fonctionnent **en Repository uniquement** — appliquées via `extendRepository()`

Pour une comparaison complète, consultez le [Guide Repository vs DAL](/fr/docs/guides/dal-vs-repository).

## Comment fonctionne RLS {#how-rls-works}

Le plugin RLS implémente la sécurité au niveau des lignes au niveau de la **couche applicative** en utilisant `@kysera/executor` pour les transformations de requêtes :

### Architecture {#architecture}

1. **createORM** ou **createExecutor** crée un exécuteur compatible avec les plugins
2. L'exécuteur encapsule Kysely dans un Proxy qui intercepte les méthodes de requête
3. Le hook `interceptQuery` du plugin RLS est appelé pour chaque opération de requête
4. Pour les requêtes SELECT, les politiques de filtre ajoutent des conditions WHERE
5. Pour les requêtes UPDATE/DELETE, les prédicats de filtre sont ajoutés à la clause WHERE dans `interceptQuery` (v0.9), afin que les mutations ne puissent affecter que les lignes que le contexte est autorisé à voir
6. Les politiques de mutation au niveau des valeurs (`allow`/`deny`/`validate`) restent réservées à Repository et sont appliquées dans `extendRepository`
7. **Fonctionne avec les patterns Repository et DAL** via l'interface Plugin unifiée

### Interception des requêtes {#query-interception}

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
interceptQuery(qb, context) {
  const rlsCtx = rlsContext.getContextOrNull()

  if (!rlsCtx && requireContext) {
    throw new RLSContextError()
  }

  // Check bypass rules
  if (rlsCtx?.auth.isSystem) {
    return qb  // No filtering
  }

  // Apply filter policies
  for (const policy of filterPolicies) {
    if (policy.operations.includes(context.operation)) {
      const filter = policy.getFilter({ auth: rlsCtx.auth, ...context })
      qb = qb.where(filter)
    }
  }

  return qb
}
```

**Opérations interceptées :**

- `selectFrom` → Filtrage automatique via `interceptQuery` (fonctionne en Repository et en DAL)
- `insertInto` → Contexte disponible ; les vérifications de politique au niveau des valeurs s'exécutent dans `extendRepository` (Repository uniquement)
- `updateTable` → Prédicats de filtre ajoutés au WHERE dans `interceptQuery` (v0.9) ; les politiques allow/validate au niveau des valeurs restent réservées à Repository
- `deleteFrom` → Prédicats de filtre ajoutés au WHERE dans `interceptQuery` (v0.9) ; les politiques allow/validate au niveau des valeurs restent réservées à Repository

### getRawDb() pour les requêtes internes {#getrawdb-for-internal-queries}

Lors de l'implémentation de politiques RLS nécessitant de récupérer des lignes existantes (par exemple pour la validation des mises à jour ou suppressions), le plugin utilise `getRawDb()` de `@kysera/executor` pour contourner le filtrage RLS et éviter toute récursion infinie :

```typescript standalone
import { getRawDb, type KyseraExecutor } from '@kysera/executor'

interface Database {
  posts: { id: number; author_id: number; tenant_id: number }
}

// Private to the plugin. Never return an unfiltered row to a caller.
async function isAuthor(
  executor: KyseraExecutor<Database>,
  id: number,
  userId: number,
  tenantId: number
) {
  const row = await getRawDb<Database>(executor)
    .selectFrom('posts')
    .select('author_id')
    .where('id', '=', id)
    .where('tenant_id', '=', tenantId)
    .executeTakeFirst()
  return row?.author_id === userId
}
```

Cela garantit que les requêtes internes utilisées pour l'évaluation des politiques ne déclenchent pas elles-mêmes le filtrage RLS.

:::tip{title="RLS natif PostgreSQL"}
Pour une application au niveau de la base de données — défense en profondeur, ou couverture des chemins de code qui contournent entièrement l'exécuteur — combinez ce plugin avec le RLS natif de PostgreSQL. Vous n'avez pas besoin d'écrire manuellement du SQL `CREATE POLICY` : le [sous-chemin `@kysera/rls/native`](#database-native-rls-kyserarlsnative) génère les instructions à partir du même schéma et synchronise le contexte RLS avec les valeurs `current_setting()`.
:::

## Bonnes pratiques {#best-practices}

### 1. Toujours définir le contexte avec un horodatage {#1-always-set-context-with-timestamp}

```typescript
// Every request should have RLS context
app.use(async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user.id,
        roles: req.user.roles,
        tenantId: req.user.tenantId,
        isSystem: false
      },
      timestamp: new Date() // Always include timestamp
    },
    next
  )
})
```

### 2. Utiliser le contexte système avec parcimonie {#2-use-system-context-sparingly}

```typescript
// Only for background jobs, migrations, etc.
await rlsContext.runAsync(
  {
    auth: { userId: 'system', roles: [], isSystem: true },
    timestamp: new Date()
  },
  async () => {
    // Full access - use carefully!
    await runMigration()
  }
)
```

### 3. Valider les prérequis du contexte {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` accepte `{ auth, request?, meta? }`, valide le contexte d'authentification et définit `timestamp` pour vous :

```typescript
// Use createRLSContext for validation
import { createRLSContext } from '@kysera/rls'

try {
  const ctx = createRLSContext({
    auth: {
      userId: user.id,
      roles: user.roles, // Required array
      tenantId: user.tenantId
    }
  })
  // Context is valid, timestamp added automatically
} catch (error) {
  // Will throw RLSContextValidationError if invalid
  console.error('Invalid RLS context:', error)
}
```

### 4. Tester les politiques de manière approfondie {#4-test-policies-thoroughly}

```typescript
describe('Post RLS Policies', () => {
  it('should filter by tenant', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await postRepo.findAll()
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })

  it('should enforce ownership policies', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 2, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const post = await postRepo.findById(1) // Owned by user 1
        const canUpdate = await postRepo.canAccess('update', post)
        expect(canUpdate).toBe(false)
      }
    )
  })

  it('should work with DAL queries', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await getAllPosts(createContext(executor))
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })
})
```

### 5. Utiliser des politiques nommées pour le débogage {#5-use-named-policies-for-debugging}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

const rlsSchema = defineRLSSchema({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
        name: 'tenant-isolation',
        priority: 1000
      }),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
        name: 'author-ownership'
      }),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published', {
        name: 'prevent-delete-published',
        priority: 200
      })
    ]
  }
})
```

Les politiques nommées fournissent de meilleurs messages d'erreur et journaux d'audit.

## Exemples complets d'utilisation {#complete-usage-examples}

### Application SaaS multi-tenant {#multi-tenant-saas-application}

Construisez le service une seule fois. Authentifiez l'appelant sur le serveur avant de construire un principal pour chaque requête. Ne passez que l'ID et le titre validés de l'article à `rename`, en gardant l'auteur et le tenant hors de la charge utile de la requête. Traduisez `RLSPolicyViolation` en une réponse d'accès interdit dans la couche HTTP.

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import {
  createTenantIsolationPolicy, defineRLSSchema, allow, deny, rlsPlugin, rlsContext, createRLSContext
} from '@kysera/rls'

interface Database {
  users: { id: number; email: string; tenant_id: number; role: string }
  resources: { id: number; name: string; owner_id: number; tenant_id: number; is_archived: boolean }
  posts: { id: number; title: string; user_id: number; tenant_id: number; status: string }
}

const tenant = createTenantIsolationPolicy()
const schema = defineRLSSchema<Database>({
  users: {
    policies: [
      ...tenant.policies,
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny('delete', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true
  },
  resources: {
    policies: [
      ...tenant.policies,
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'is_archived' in row &&
        row.is_archived === true && !auth.roles.includes('admin'))
    ],
    defaultDeny: true
  },
  posts: {
    policies: [
      ...tenant.policies,
      allow('create', ({ auth, data }) =>
        typeof data === 'object' && data !== null && 'user_id' in data && data.user_id === auth.userId),
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'user_id' in row && row.user_id === auth.userId),
      allow('update', ({ auth }) => auth.roles.includes('editor')),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})

interface Principal { userId: number; tenantId: number; roles: string[] }

async function postService(db: Kysely<Database>) {
  const orm = await createORM(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  return (principal: Principal) => {
    const { userId, tenantId, roles } = principal
    const context = createRLSContext({ auth: { userId, tenantId, roles, isSystem: false } })
    return {
      list: () => rlsContext.runAsync(context, () => posts.findAll()),
      rename: (id: number, title: string) => rlsContext.runAsync(context, () =>
        posts.update(id, { title })
      )
    }
  }
}
```

### Contrôle d'accès basé sur les rôles (RBAC) {#role-based-access-control-rbac}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

interface Database {
  documents: { id: number; author_id: number; status: string }
}

const rbacSchema = defineRLSSchema<Database>({
  documents: {
    policies: [
      // Admins see everything
      allow('all', ctx => ctx.auth.roles.includes('admin')),

      // Editors can read and update
      allow(['read', 'update'], ctx => ctx.auth.roles.includes('editor')),

      // Viewers can only read
      allow('read', ctx => ctx.auth.roles.includes('viewer')),

      // Authors may update or delete their documents
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId),

      // Hide draft documents from viewers
      filter('read', ctx => (ctx.auth.roles.includes('viewer') && !ctx.auth.roles.includes('admin') ? { status: 'published' } : {})),

      // Prevent deletion of published documents
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})
```

### Utilisation avec le pattern DAL {#using-with-dal-pattern}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, rlsContext } from '@kysera/rls'

// Create executor with RLS
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getUserPosts = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', userId).selectAll().execute()
)

const getDashboardStats = createQuery(async (ctx: DbContext<Database>, userId: number) => {
  // All queries automatically get RLS filtering
  const posts = await ctx.db.selectFrom('posts').selectAll().execute()
  const resources = await ctx.db.selectFrom('resources').selectAll().execute()

  return {
    totalPosts: posts.length,
    totalResources: resources.length,
    userPosts: posts.filter(p => p.user_id === userId).length
  }
})

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const ctx = createContext(executor)

    // RLS filtering applied automatically
    const posts = await getUserPosts(ctx, 1)
    const stats = await getDashboardStats(ctx, 1)

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const newPost = await txCtx.db
        .insertInto('posts')
        .values({ title: 'New Post', user_id: 1, tenant_id: 'acme' })
        .returningAll()
        .executeTakeFirst()

      // RLS filtering still active
      const allPosts = await getUserPosts(txCtx, 1)
    })
  }
)
```

### Pattern CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, createContext } from '@kysera/dal'
import { rlsPlugin, rlsContext } from '@kysera/rls'

const orm = await createORM(db, [rlsPlugin({ schema: rlsSchema })])

// DAL for complex reads
const getPostAnalytics = createQuery(async (ctx: DbContext<Database>, postId: number) => {
  const post = await ctx.db
    .selectFrom('posts')
    .where('id', '=', postId)
    .selectAll()
    .executeTakeFirst()

  const comments = await ctx.db
    .selectFrom('comments')
    .where('post_id', '=', postId)
    .selectAll()
    .execute()

  return {
    post,
    commentCount: comments.length,
    authors: [...new Set(comments.map(c => c.author_id))]
  }
})

// Use both patterns in same transaction
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    await orm.transaction(async ctx => {
      // Keep the write in the same transaction as the DAL read.
      const postRepo = orm.createRepository(createPostRepository)
        .withTransaction(ctx.db as import('kysely').Transaction<Database>)
      const post = await postRepo.create({
        title: 'New Post',
        user_id: 1,
        tenant_id: 'acme',
        status: 'draft'
      })

      // DAL for complex reads (same transaction, same RLS context)
      const analytics = await getPostAnalytics(ctx, post.id)

      console.log(`Created post with ${analytics.commentCount} comments`)
    })
  }
)
```
## Migration depuis la v0.7 {#migration-from-v07}

### Changement incompatible : valeur par défaut de `requireContext` {#breaking-change-requirecontext-default}

**Ce qui a changé :**
- v0.7.x : `requireContext` vaut `false` par défaut (permissif)
- v0.8.0+ : `requireContext` vaut `true` par défaut (sécurisé par défaut)

**Pourquoi ce changement :**
L'ancienne valeur par défaut autorisait les requêtes sans contexte RLS, ce qui pouvait entraîner des fuites de données accidentelles dans les applications multi-tenant. La nouvelle valeur par défaut garantit que toutes les requêtes disposent d'un contexte approprié.

**Stratégies de migration :**

#### Stratégie 1 : Ajouter le contexte RLS partout (Recommandé) {#strategy-1-add-rls-context-everywhere-recommended}

Mettez à jour votre application pour toujours fournir un contexte RLS :

```typescript
// Before v0.8.0 (worked without context)
const posts = await postRepo.findAll()

// After v0.8.0 (requires context)
await rlsContext.runAsync(
  {
    auth: {
      userId: user.id,
      tenantId: user.tenantId,
      roles: user.roles
    },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
  }
)
```

**Avantages :** Solution la plus sûre, contexte explicite, détecte l'absence de contexte à l'exécution
**Inconvénients :** Nécessite des modifications de code dans l'ensemble de votre application

#### Stratégie 2 : Utiliser le contexte système pour les tâches en arrière-plan {#strategy-2-use-system-context-for-background-jobs}

Conservez les valeurs par défaut sécurisées, mais utilisez le contexte système pour les opérations privilégiées :

```typescript
// Plugin config (secure defaults)
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])
const postRepo = orm.createRepository(createPostRepository)

// User requests (require context)
app.get('/api/posts', async (req, res) => {
  await rlsContext.runAsync(userContext, async () => {
    const posts = await postRepo.findAll()
    res.json(posts)
  })
})

// Background jobs (explicit system context)
async function cleanupJob() {
  await rlsContext.runAsync(
    {
      auth: { userId: 'system', roles: [], isSystem: true },
      timestamp: new Date()
    },
    async () => {
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**Avantages :** Sécurisé par défaut, intention explicite pour les accès privilégiés
**Inconvénients :** Nécessite d'encapsuler les tâches en arrière-plan dans un contexte système

#### Stratégie 3 : Désactiver les valeurs par défaut sécurisées (Non recommandé) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Restaurez l'ancien comportement en définissant explicitement `requireContext: false` :

```typescript
// ⚠️ Not recommended - only for temporary migration
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,      // Restore old behavior
    allowUnfilteredQueries: true // Allow queries without context
  })
])
```

**Avantages :** Aucune modification de code requise
**Inconvénients :** Non sécurisé, risque de fuite de données, va à l'encontre de l'objectif du RLS

**N'utilisez cette approche qu'à titre temporaire pendant la migration, puis passez à la Stratégie 1 ou 2.**

### Changement incompatible : suppression de `skipTables` {#breaking-change-skiptables-removed}

**Ce qui a changé dans la v0.8.0 :**
- L'option dépréciée `skipTables` a été supprimée
- Utilisez désormais `excludeTables` pour exclure des tables

**Migration :**

<!-- doc-snippet: skip -->
```typescript
// ❌ No longer supported (removed in v0.8.0)
rlsPlugin({
  schema: rlsSchema,
  skipTables: ['migrations', 'audit_logs', 'system_config']
})

// ✅ Use excludeTables instead
rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

**Liste de contrôle de migration :**

1. Recherchez `skipTables` dans votre base de code
2. Remplacez toutes les occurrences par `excludeTables`
3. Vérifiez que les tables exclues contournent toujours le RLS

### Tester votre migration {#testing-your-migration}

Après la mise à niveau vers la v0.8.0, testez les scénarios suivants :

**1. Les requêtes utilisateur nécessitent un contexte**
```typescript
// Should throw RLSContextError (if requireContext: true)
try {
  await postRepo.findAll() // ❌ No context
} catch (error) {
  if (error instanceof RLSContextError) {
    console.log('✅ Correctly requires context')
  }
}
```

**2. Le contexte système contourne le RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Les tables exclues contournent le RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. Le contexte utilisateur filtre correctement**
```typescript
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
    // Should only return posts for tenant 'acme'
    console.log('✅ RLS filtering works', posts.every(p => p.tenant_id === 'acme'))
  }
)
```
## Fonctionnalités avancées {#advanced-features}

Le plugin RLS inclut des fonctionnalités de niveau entreprise pour les scénarios d'autorisation complexes. Les sections ci-dessous couvrent la surface principale ; consultez l'exportation d'index du package pour l'ensemble complet des types et utilitaires d'aide.

### Résolveurs de contexte {#context-resolvers}

Préchargez et mettez en cache les données asynchrones (comme les appartenances à une organisation) avant l'évaluation des politiques. Cela permet de garder des politiques synchrones et rapides.

```typescript
import {
  createResolverManager,
  createResolver,
  type EnhancedRLSContext
} from '@kysera/rls'

const orgResolver = createResolver({
  name: 'org-memberships',
  resolve: async (ctx) => {
    const memberships = await db
      .selectFrom('organization_members')
      .where('user_id', '=', ctx.auth.userId)
      .select(['organization_id', 'role'])
      .execute()
    return {
      resolvedAt: new Date(),
      organizationIds: memberships.map(m => m.organization_id)
    }
  },
  cacheKey: (ctx) => `rls:org:${ctx.auth.userId}`,
  cacheTtl: 300
})

const manager = createResolverManager({ parallelResolution: true })
manager.register(orgResolver)

// Resolve context before using RLS
const enhancedCtx = await manager.resolve(baseCtx)

await rlsContext.runAsync(enhancedCtx, async () => {
  // Policies can access ctx.auth.resolved.organizationIds synchronously
  const posts = await postRepo.findAll()
})
```

`cacheKey` peut renvoyer `undefined` pour désactiver la mise en cache pour un contexte donné ; `cacheTtl` est exprimé en secondes (300 par défaut).

### Contrôle d'accès au niveau des champs {#field-level-access-control}

Contrôlez l'accès aux colonnes individuelles avec prise en charge du masquage.

:::caution{title="API autonome"}
Le contrôle d'accès au niveau des champs n'est **pas connecté à `rlsPlugin()`** — les requêtes ne
masquent pas les colonnes automatiquement. Créez vous-même le registre et le processeur, puis appelez
`maskRows()` manuellement sur les résultats des requêtes.
:::

```typescript standalone
import {
  createFieldAccessRegistry,
  createFieldAccessProcessor,
  ownerOnly,
  rolesOnly,
  maskedField,
  rlsContext
} from '@kysera/rls'

const fieldSchema = {
  users: {
    fields: {
      email: ownerOnly('id'),
      salary: rolesOnly(['hr', 'admin']),
      // maskedField takes a masking FUNCTION and a read condition
      ssn: maskedField(
        () => '***-**-****',
        ({ row, auth }) => typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId
      )
    }
  }
}

const registry = createFieldAccessRegistry(fieldSchema)
// Optional second argument: defaultMaskValue used for inaccessible fields (default: null)
const processor = createFieldAccessProcessor(registry)

// Reads the active RLS context — call inside rlsContext.runAsync(...)
const rows = [{ id: 42, email: 'person@example.org', salary: 50000, ssn: 'private' }]
const masked = await rlsContext.runAsync(
  { auth: { userId: 42, roles: ['user'] } },
  () => processor.maskRows('users', rows, { includeMetadata: true })
)
// Each entry is a MaskedRow wrapper:
// { data: { ...row with masking applied }, maskedFields: ['ssn'], omittedFields: [] }
const safeRows = masked.map(m => m.data)
```

La configuration par champ est `{ read?, write?, maskedValue?, omitWhenHidden? }` (les conditions peuvent être asynchrones) ; la configuration par table prend en charge `default: 'allow' | 'deny'` pour les champs non configurés et `skipFor` pour les rôles de contournement.

**Méthodes du processeur** (le contexte provient toujours d'AsyncLocalStorage, jamais en tant que paramètre) :

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (ou un tableau de ceux-ci)
- `validateWrite(table, data, existingRow?)` — lève `RLSPolicyViolation` si un champ de `data` n'est pas accessible en écriture
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — retire les champs non accessibles en écriture au lieu de lever une erreur
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

Le registre expose `canReadField(table, field, ctx)` et `canWriteField(table, field, ctx)` — toutes deux asynchrones, prenant un `PolicyEvaluationContext` et renvoyant `Promise<boolean>` — ainsi que `getFieldConfig`, `getTableConfig`, `getConfiguredFields` et `clear()`.

**Modèles prédéfinis :**

- `ownerOnly(ownerField = 'id')` - Seul le propriétaire de la ligne peut lire/écrire
- `ownerOrRoles(roles, ownerField = 'id')` - Le propriétaire ou les rôles listés
- `rolesOnly(roles)` - Uniquement les rôles spécifiés
- `readOnly(readCondition?)` - Lisible (conditionnellement en option), jamais accessible en écriture
- `neverAccessible()` - Jamais lisible ni accessible en écriture (champ omis des résultats)
- `maskedField(maskFn, readCondition)` - Applique `maskFn(value)` sauf si la condition de lecture est satisfaite
- `publicReadRestrictedWrite(writeCondition)` - Tout le monde peut lire, la condition restreint les écritures

### Contrôle d'accès basé sur les relations (ReBAC) {#relationship-based-access-control-rebac}

Définissez l'accès en fonction des relations à l'aide de sous-requêtes EXISTS.

:::caution{title="API autonome"}
ReBAC n'est **pas connecté à `rlsPlugin()`** — les politiques relationnelles ne sont pas
appliquées aux requêtes interceptées. Créez vous-même le registre et le transformateur
et passez manuellement les requêtes par `transform()`.
:::

```typescript
import {
  createReBAcRegistry,
  createReBAcTransformer,
  shopOrgMembershipPath,
  allowRelation
} from '@kysera/rls'

const rebacSchema = {
  products: {
    relationships: [
      shopOrgMembershipPath('products', 'shop_id')
    ],
    policies: [
      allowRelation('read', 'products_shop_org_membership', ctx => ({
        user_id: ctx.auth.userId,
        status: 'active'
      }))
    ]
  }
}

const registry = createReBAcRegistry(rebacSchema)
const transformer = createReBAcTransformer(registry) // options?: { dialect?, qualifyColumns?, mainTableAlias? }

// Adds an EXISTS subquery for the relationship check
// (reads the RLS context from AsyncLocalStorage)
const products = await transformer
  .transform(db.selectFrom('products').selectAll(), 'products', 'read')
  .execute()
```

`transform(qb, table, operation = 'read')` applique chaque politique relationnelle correspondante au constructeur de requêtes. Pour le débogage ou l'assemblage SQL manuel, `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` renvoie les `{ sql, params }` bruts pour la condition EXISTS d'une politique.

`allowRelation(operation, relationshipPath, endCondition, options?)` et `denyRelation(...)` acceptent la condition finale soit sous forme d'objet simple, soit sous forme de fonction `(ctx) => Record<string, unknown>` — il n'existe pas de type dédié pour la condition finale — ainsi qu'un paramètre optionnel `{ name?, priority? }`. Les politiques de refus ont une priorité de 100 par défaut et génèrent `NOT EXISTS`.

### Composition de politiques {#policy-composition}

Créez des modèles de politiques réutilisables.

```typescript
import {
  createTenantIsolationPolicy,
  createOwnershipPolicy,
  createSoftDeletePolicy,
  composePolicies
} from '@kysera/rls'

const tenantPolicy = createTenantIsolationPolicy({ tenantColumn: 'tenant_id' })
const ownerPolicy = createOwnershipPolicy({ ownerColumn: 'user_id' })
const softDeletePolicy = createSoftDeletePolicy({ deletedColumn: 'deleted_at' })

const combinedPolicy = composePolicies('post-access', [tenantPolicy, ownerPolicy, softDeletePolicy])

const schema = defineRLSSchema({
  posts: {
    policies: combinedPolicy.policies,
    defaultDeny: true
  }
})
```

**Modèles prêts à l'emploi** (chacun renvoie un `ReusablePolicy` dont le tableau `policies` s'intègre directement dans le schéma) :

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — filtre les lectures selon `tenantColumn` (`'tenant_id'` par défaut) ; avec `validateOnMutation: true` (par défaut), valide également que les créations définissent le locataire de l'appelant et que les mises à jour ne le modifient pas
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — autorise `ownerOperations` (`['read', 'update', 'delete']` par défaut) lorsque la colonne `ownerColumn` (`'owner_id'` par défaut) de la ligne correspond à l'appelant ; `canDelete: false` (`true` par défaut) ajoute un refus explicite pour la suppression
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — avec `filterOnRead: true` (par défaut), filtre les lectures sur les lignes où `deletedColumn` (`'deleted_at'` par défaut) est nul ; `preventHardDelete: true` (par défaut) refuse les suppressions
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — autorise les lectures publiques pour `publicStatuses` et refuse les mises à jour/suppressions en dehors de `editableStatuses`/`deletableStatuses` sur `statusColumn` (`'status'` par défaut)
- `createAdminPolicy(roles: string[])` — autorise toutes les opérations pour les rôles donnés

**Créer vos propres modèles :**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — encapsule des définitions de politiques brutes dans un `ReusablePolicy` nommé
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — plusieurs types de politiques en un seul appel ; `allow`/`deny` acceptent des tables de conditions indexées par opération et `validate` accepte `{ create?, update? }`

**Composer et adapter :**

- `composePolicies(name: string, policies: ReusablePolicy[])` — concatène les politiques de plusieurs modèles sous un nouveau nom
- `extendPolicy(base, additional: PolicyDefinition[])` — ajoute des politiques à un modèle
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — remplace les politiques d'un modèle selon leur `name`

### Piste d'audit {#audit-trail}

Journalisez toutes les décisions de politique avec mise en tampon et échantillonnage.

```typescript standalone
import {
  createAuditLogger,
  ConsoleAuditAdapter
} from '@kysera/rls'

const auditLogger = createAuditLogger({
  adapter: new ConsoleAuditAdapter({ format: 'json' }),
  bufferSize: 100,
  flushInterval: 5000,
  defaults: {
    logAllowed: false,
    logDenied: true
  },
  tables: {
    sensitive_data: { logAllowed: true }
  }
})

await auditLogger.logAllow('read', 'posts', 'ownership-allow')
await auditLogger.logDeny('delete', 'posts', 'status-check', {
  reason: 'Cannot delete published posts'
})
```

### Test des politiques {#policy-testing}

Testez unitairement les politiques sans base de données.

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  createTestRow,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

it('should allow owner to update', async () => {
  const result = await tester.evaluate('posts', 'update', {
    auth: createTestAuthContext({ userId: 'user-1', roles: ['user'] }),
    row: createTestRow({ author_id: 'user-1' })
  })

  policyAssertions.assertAllowed(result)
})

it('should apply tenant filter', () => {
  const filters = tester.getFilters('posts', 'read', {
    auth: createTestAuthContext({ userId: 'user-1', tenantId: 'tenant-1' })
  })

  policyAssertions.assertFiltersInclude(filters, { tenant_id: 'tenant-1' })
})
```

### Activation conditionnelle des politiques {#conditional-policy-activation}

Attachez des conditions d'activation aux politiques pour obtenir un comportement conditionné par l'environnement, les indicateurs de fonctionnalité ou l'horaire.

```typescript standalone
import {
  allow, deny, filter, defineRLSSchema,
  whenEnvironment,
  whenFeature,
  whenTimeRange,
  whenCondition
} from '@kysera/rls'

const schema = defineRLSSchema({
  posts: {
    policies: [
      // Only in these environments (takes an ARRAY of environment names)
      whenEnvironment(['production'], () =>
        filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
      ),

      // Feature flag controlled (features can be a Set, array, or object map)
      whenFeature('strict-rls', () =>
        deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
      ),

      // Time window: start hour inclusive, end hour exclusive;
      // supports overnight ranges (e.g. 22 → 6)
      whenTimeRange(9, 18, () =>
        allow('create', ctx => ctx.auth.roles.includes('user'))
      ),

      // Arbitrary activation condition
      whenCondition(ctx => ctx.meta?.['betaUser'] === true, () =>
        allow('read', () => true)
      )
    ]
  }
})
```

Chaque fonction d'aide encapsule la politique renvoyée par `policyFn` et définit son champ `activationCondition` — le même champ que les constructeurs acceptent directement via `options.condition` :

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Les conditions d'activation reçoivent un `PolicyActivationContext`, un type autonome (il n'étend **pas** `PolicyEvaluationContext`) :

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` évalue les conditions d'activation au moment de l'application, à chaque appel où les politiques sont résolues. Une politique dont la condition renvoie `false` est traitée comme **absente** pour cet appel : une politique `allow` absente sous `defaultDeny` continue de refuser, tandis qu'une politique `deny`/`filter`/`validate` absente n'impose tout simplement aucune contrainte.

Le contexte d'activation est assemblé à chaque appel à partir de ces sources :

- `environment` — l'option `activation.environment` du plugin, avec repli sur la variable d'environnement `NODE_ENV`
- `features` — l'option `activation.features` du plugin (les indicateurs de fonctionnalité n'ont pas de valeur de repli d'environnement)
- `timestamp` — l'heure actuelle au moment de la requête/mutation (ainsi les conditions `whenTimeRange` suivent l'horloge, et non l'heure de création du contexte)
- `auth` / `meta` — le contexte RLS actif ; `meta` fusionne l'option statique `activation.meta` du plugin avec le `meta` par requête du contexte (le contexte l'emporte en cas de conflit)

```typescript
const orm = await createORM(db, [
  rlsPlugin({
    schema,
    activation: {
      environment: config.env,          // default: NODE_ENV
      features: { 'strict-rls': true }, // Set, array, or object map
      meta: { region: 'eu' }
    }
  })
])
```

:::info{title="Synchrone uniquement, actif par défaut en cas d'erreur"}
Les conditions d'activation doivent être **synchrones** — elles s'exécutent pendant la transformation de la requête. Les conditions asynchrones sont rejetées avec `RLSSchemaError` à l'initialisation du plugin (ou lors de la première utilisation, si une fonction non `async` renvoie une Promise). Une condition qui **lève une exception** échoue en mode fermé (fail-closed) : la politique est traitée comme **active** — l'interprétation la plus restrictive, afin qu'une condition défaillante n'élargisse jamais silencieusement l'accès — et l'erreur est journalisée via le logger du plugin. Résolvez les entrées asynchrones (services de feature flags, dépôts de configuration) avant de définir la politique et capturez le résultat dans une fermeture.
:::

### RLS natif en base de données (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

Le sous-chemin `@kysera/rls/native` génère des politiques RLS natives PostgreSQL à partir du même schéma, afin que la base de données applique l'isolation même pour les connexions qui contournent l'exécuteur :

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` émet les instructions `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` ainsi que `CREATE POLICY` ; `generateDropStatements(schema, options?)` produit les instructions de suppression. Seules les politiques `allow`/`deny` contenant du SQL `using` / `withCheck` sont traduites (`deny` devient `AS RESTRICTIVE`, `role` devient la clause `TO`) — les politiques `filter`/`validate` restent côté application. Options : `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` encapsule le générateur dans un script de migration up/down complet.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — définit `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` et `app.is_system` via `set_config(..., true)` (à portée transactionnelle), afin que les politiques natives puissent les lire avec `current_setting()`.
- `clearPostgresContext(db)` — réinitialise ces paramètres.

```typescript standalone
import type { Kysely } from 'kysely'
import { defineRLSSchema } from '@kysera/rls'
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  posts: { id: number; tenant_id: string; title: string }
}

// The built-in tenant helper expects a UUID. Set role to your application role.
const nativeSchema = defineRLSSchema<Database>({
  posts: {
    policies: [{
      type: 'allow',
      operation: 'read',
      condition: '',
      role: 'app_reader',
      using: 'tenant_id = rls_current_tenant_id()'
    }]
  }
})
const generator = new PostgresRLSGenerator()
const statements = [
  generator.generateContextFunctions(),
  ...generator.generateStatements(nativeSchema, { schemaName: 'public' })
]

// After installing the policies, set context on the transaction that reads the rows.
function readPosts(db: Kysely<Database>, userId: number, tenantId: string) {
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, { userId, tenantId })
    return trx.selectFrom('posts').selectAll().execute()
  })
}
```

## Voir aussi {#see-also}

- [Aperçu des plugins](/fr/docs/plugins/overview)
- [Guide de création de plugins](/fr/docs/plugins/authoring-guide)
- [Référence API @kysera/rls](/fr/docs/api/rls)
- [Référence API @kysera/executor](/fr/docs/api/executor)
- [Référence API @kysera/dal](/fr/docs/api/dal)
- [Guide Repository vs DAL](/fr/docs/guides/dal-vs-repository)
