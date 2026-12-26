---
symbols:
  - ConsoleAuditAdapter
  - InMemoryAuditAdapter
  - InMemoryCacheProvider
  - PolicyDefinition
  - PolicyEvaluationContext
  - PolicyRegistry
  - PostgresRLSGenerator
  - RLSActivationOptions
  - RLSAuthContext
  - RLSContextValidationError
  - RLSError
  - RLSErrorCodes
  - RLSMigrationGenerator
  - RLSPluginOptionsSchema
  - RLSRequestContext
  - RLSSchema
  - RLSSchemaError
  - allowRelation
  - clearPostgresContext
  - composePolicies
  - createAdminPolicy
  - createAuditLogger
  - createFieldAccessProcessor
  - createFieldAccessRegistry
  - createOwnershipPolicy
  - createPolicyTester
  - createReBAcRegistry
  - createReBAcTransformer
  - createResolverManager
  - createSoftDeletePolicy
  - createStatusAccessPolicy
  - createTenantIsolationPolicy
  - createTestAuthContext
  - createTestRow
  - defineAllowPolicy
  - defineCombinedPolicy
  - defineDenyPolicy
  - defineFilterPolicy
  - definePolicy
  - defineValidatePolicy
  - denyRelation
  - extendPolicy
  - maskedField
  - neverAccessible
  - orgMembershipPath
  - overridePolicy
  - ownerOnly
  - ownerOrRoles
  - policyAssertions
  - publicReadRestrictedWrite
  - readOnly
  - rolesOnly
  - shopOrgMembershipPath
  - syncContextToPostgres
  - teamHierarchyPath
  - whenCondition
  - whenEnvironment
  - whenFeature
  - whenTimeRange
  - withRLSContextAsync
title: "@kysera/rls"
description: "Référence de l'API du plugin de sécurité au niveau des lignes (RLS)"
slug: "/fr/docs/api/rls"
locale: "fr"
canonicalId: "api/rls"
canonicalSha256: "8e600308b41ae7a1"
---

# @kysera/rls {#kysera-rls}

Plugin de sécurité au niveau des lignes (Row-Level Security) pour Kysera — implémentez des politiques d'autorisation déclaratives pour les applications multi-tenants avec transformation automatique des requêtes.

## Installation {#installation}

```bash
npm install @kysera/rls
```

## Vue d'ensemble {#overview}

| Métrique               | Valeur                                                 |
| ---------------------- | ------------------------------------------------------ |
| **Taille du bundle**   | ~10 Ko (minifié)                                       |
| **Dépendances**        | @kysera/core (workspace)                               |
| **Dépendances paires** | kysely >=0.29.0, @kysera/executor (**requise**), @kysera/repository (optionnelle), zod ^4.3.6 (optionnelle) |

## Exports {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { rlsPlugin } from './plugin'

// Schema definition
export { defineRLSSchema, mergeRLSSchemas } from './policy/schema'

// Policy builders
export { allow, deny, filter, validate } from './policy/builder'

// Context management
export { rlsContext, createRLSContext, withRLSContext, withRLSContextAsync } from './context'

// Activation context resolution (conditional policies)
export { resolveActivationContext } from './policy/activation'

// Errors
export { RLSError, RLSPolicyViolation, RLSPolicyEvaluationError, RLSContextError } from './errors'

// Types
export type {
  RLSPluginOptions,
  RLSActivationOptions,
  RLSSchema,
  RLSAuthContext,
  RLSContext,
  TableRLSConfig,
  PolicyDefinition,
  PolicyEvaluationContext,
  RLSRequestContext
}
```

| Export | Rôle |
| --- | --- |
| `createResolverManager` | Crée un gestionnaire de résolveurs de contexte avec les valeurs par défaut courantes |
| `InMemoryCacheProvider` | Implémentation d'un fournisseur de cache en mémoire |
| `createReBAcRegistry` | Crée un registre ReBAC |
| `createReBAcTransformer` | Crée un transformateur ReBAC |
| `createFieldAccessRegistry` | Crée un registre d'accès aux champs |
| `createFieldAccessProcessor` | Crée un processeur d'accès aux champs |
| `createAuditLogger` | Crée un journaliseur d'audit |
| `createPolicyTester` | Crée un testeur de politiques |
| `RLSErrorCodes` | Codes d'erreur spécifiques à RLS |

## rlsPlugin {#rlsplugin}

Crée une instance du plugin Row-Level Security.

<!-- doc-snippet: skip -->
```typescript
function rlsPlugin<DB = unknown>(options: RLSPluginOptions<DB>): Plugin
```

### RLSPluginOptions {#rlspluginoptions}

```typescript
interface RLSPluginOptions<DB = unknown> {
  /**
   * RLS policy schema defining access rules per table
   */
  schema: RLSSchema<DB>

  /**
   * Whitelist: apply RLS only to these tables
   * Takes precedence over excludeTables
   */
  tables?: string[]

  /**
   * Tables to exclude from RLS entirely (global bypass)
   */
  excludeTables?: string[]

  /**
   * Roles that bypass RLS for all tables (global bypass)
   */
  bypassRoles?: string[]

  /**
   * Logger for RLS operations
   */
  logger?: KyseraLogger

  /**
   * Require RLS context for all operations
   * Throws RLSContextError if context not set
   * @default true (changed in v0.8.0 for secure-by-default)
   */
  requireContext?: boolean

  /**
   * Allow queries without filtering when context is missing
   * Only applies when requireContext is false
   * @default false
   */
  allowUnfilteredQueries?: boolean

  /**
   * Log policy decisions for debugging
   * @default false
   */
  auditDecisions?: boolean

  /**
   * Custom handler for policy violations
   */
  onViolation?: (violation: RLSPolicyViolation) => void

  /**
   * Primary key column name for row lookups
   * Used when fetching existing rows for update/delete policy checks
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Per-row policy evaluation bound for bulk mutations
   * (bulkUpdate/bulkDelete). When a table has value-based policies for the
   * operation (allow/deny/validate or default-deny), bulk mutations fetch
   * the affected rows in one batched SELECT and evaluate policies per row,
   * exactly like N single-row calls. Batches larger than this bound throw
   * RLSPolicyEvaluationError (never a silent bypass); express the policy as
   * filter() to enforce it in SQL without row fetches. bulkCreate checks
   * are unbounded (no row fetch — they evaluate caller-supplied inputs).
   * @default 1000
   */
  maxBulkRowChecks?: number

  /**
   * Static inputs for conditional policy activation
   * (whenEnvironment / whenFeature / whenTimeRange / whenCondition
   * and PolicyOptions.condition)
   * environment defaults to NODE_ENV; auth/meta/timestamp resolve per call
   */
  activation?: RLSActivationOptions
}

interface RLSActivationOptions {
  environment?: string
  features?: Set<string> | string[] | Record<string, unknown>
  meta?: Record<string, unknown> // static; per-request ctx.meta overrides on conflict
}
```

### Exemples de configuration {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin, defineRLSSchema, filter, allow } from '@kysera/rls'

// Basic multi-tenant setup
const plugin = rlsPlugin({
  schema: defineRLSSchema({
    users: {
      policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
    }
  })
})

// Full setup with bypass rules
const plugin = rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'system_config'],
  bypassRoles: ['superadmin'],
  requireContext: true,
  auditDecisions: true,
  onViolation: violation => {
    logger.warn('RLS violation', violation)
  }
})
```

## Définition de schéma {#schema-definition}

### defineRLSSchema {#definerlsschema}

Définit les politiques RLS pour vos tables.

<!-- doc-snippet: skip -->
```typescript
function defineRLSSchema<DB>(schema: RLSSchema<DB>): RLSSchema<DB>
```

Les clés de table sont contraintes par type aux tables de `DB`. Le schéma est validé au moment de la définition — chaque table listée doit fournir `policies` sous forme de **tableau**, sinon une erreur `RLSSchemaError` est levée.

### TableRLSConfig {#tablerlsconfig}

```typescript
interface TableRLSConfig {
  /**
   * List of policies for this table
   */
  policies: PolicyDefinition[]

  /**
   * Deny access when no policy matches
   * @default true
   */
  defaultDeny?: boolean

  /**
   * Roles that bypass RLS for this table only
   */
  skipFor?: string[]
}
```

### Exemple de schéma {#schema-example}

```typescript standalone
import { defineRLSSchema, filter, allow } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number; author_id: number }
  audit_logs: { id: number; tenant_id: number }
  public_content: { id: number }
}

const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      // Multi-tenant isolation
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // Users can update their own profile
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true
  },

  posts: {
    policies: [
      // Tenant isolation
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // Authors can modify their posts
      allow(
        ['update', 'delete'],
        ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId ||
          auth.roles.includes('admin')
      )
    ]
  },

  audit_logs: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))],
    skipFor: ['admin', 'superuser'], // Admins see all
    defaultDeny: true
  },

  // Full access while staying listed: no filters, no default deny.
  // (`public_content: {}` throws RLSSchemaError — policies must be an array;
  // `policies: []` alone still denies mutations because defaultDeny defaults
  // to true. Alternatively, omit the table or use excludeTables.)
  public_content: { policies: [], defaultDeny: false }
})
```

### mergeRLSSchemas {#mergerlsschemas}

Combine plusieurs schémas en un seul.

<!-- doc-snippet: skip -->
```typescript
function mergeRLSSchemas<DB>(...schemas: RLSSchema<DB>[]): RLSSchema<DB>
```

**Exemple :**

```typescript
const tenantSchema = defineRLSSchema({
  /* tenant policies */
})
const roleSchema = defineRLSSchema({
  /* role-based policies */
})
const customSchema = defineRLSSchema({
  /* custom policies */
})

const fullSchema = mergeRLSSchemas(tenantSchema, roleSchema, customSchema)
```

## Constructeurs de politiques {#policy-builders}

Les quatre constructeurs acceptent un dernier argument optionnel `options?: PolicyOptions` et retournent un `ConditionalPolicyDefinition` :

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Accorde une permission selon une condition.

<!-- doc-snippet: skip -->
```typescript
function allow(
  operation: Operation | Operation[],
  condition: PolicyCondition, // (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Opérations :** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'`, ou un tableau d'opérations

**Exemples :**

```typescript standalone
import { allow } from '@kysera/rls'

// Authors can update their own posts
allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId)

// Admins can do anything
allow(['read', 'create', 'update', 'delete'], ctx => ctx.auth.roles.includes('admin'))

// Members can read
allow('read', ctx => ctx.auth.roles.includes('member'))
```

### deny {#deny}

Refuse explicitement l'accès selon une condition.

<!-- doc-snippet: skip -->
```typescript
function deny(
  operation: Operation | Operation[],
  condition?: PolicyCondition, // optional — omitting it means "always deny"
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

Les politiques de refus (`deny`) ont par défaut une priorité de `100`, de sorte qu'elles s'exécutent avant les politiques d'autorisation (`allow`). `deny('all')` sans condition bloque inconditionnellement les opérations.

**Exemples :**

```typescript standalone
import { deny } from '@kysera/rls'

// Never allow deleting system users
deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_system' in row && row.is_system === true)

// Guests cannot modify
deny(['create', 'update', 'delete'], ctx => ctx.auth.roles.includes('guest'))
```

### filter {#filter}

Ajoute automatiquement des conditions WHERE aux requêtes. Les prédicats de filtre s'appliquent aux requêtes SELECT **et à la portée des lignes des instructions UPDATE et DELETE** — le registre de politiques ignore l'opération déclarée lors de la collecte des filtres, de sorte que toute politique de filtre restreint également les lignes qu'une mutation peut modifier.

:::warning{title="Synchrone uniquement"}
**Les conditions de filtre doivent être des fonctions synchrones.** Les politiques de filtre asynchrones ne sont pas prises en charge actuellement et provoqueront des erreurs à l'exécution. Utilisez `allow()` ou `validate()` pour les politiques nécessitant des opérations asynchrones.
:::

<!-- doc-snippet: skip -->
```typescript
function filter(
  operation: 'read' | 'all', // 'all' normalizes to 'read'
  condition: FilterCondition, // (ctx: PolicyEvaluationContext) => Record<string, unknown>
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Valeurs de condition :** les valeurs simples se compilent en `=`, `null` en `IS NULL`, et les tableaux en `IN (...)` (un tableau vide produit une condition impossible — aucune ligne). Une condition dont la valeur est `undefined` ne correspond à aucune ligne. Omettez explicitement une clé lorsqu'une politique autorise délibérément une portée plus large. Retourner `{}` n'ajoute aucune restriction pour ce filtre.

**Exemples :**

```typescript
// Tenant isolation - all queries filtered by tenant_id
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))

// Status-based filtering
filter('read', ctx =>
  ctx.auth.roles?.includes('admin')
    ? {} // No filter for admins
    : { status: 'active', visibility: 'public' }
)

// Multi-org support — pass the array directly; there is no $in operator
filter('read', ctx => ({
  organization_id: ctx.auth.organizationIds ?? []
}))
```

### validate {#validate}

Valide les données d'entrée avant les opérations.

<!-- doc-snippet: skip -->
```typescript
function validate(
  operation: 'create' | 'update' | 'all', // 'all' expands to both create and update
  condition: PolicyCondition,
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Exemples :**

```typescript standalone
import { validate } from '@kysera/rls'

// Users can only create posts for themselves
validate('create', ({ data, auth }) =>
        typeof data === 'object' && data !== null && 'author_id' in data && data.author_id === auth.userId)

// Users can only update within their tenant
validate(
  'update',
  ({ auth, data }) => auth.tenantId !== undefined &&
    typeof data === 'object' && data !== null &&
    (!('tenant_id' in data) || data.tenant_id === auth.tenantId)
)
```

## Gestion du contexte {#context-management}

### rlsContext {#rlscontext}

Gestionnaire de contexte basé sur AsyncLocalStorage pour l'authentification RLS.

```typescript standalone
import { rlsContext, type RLSContext } from '@kysera/rls'

// Both run and runAsync restore the caller's context after the callback.
async function inspectContext(context: RLSContext) {
  const caller = rlsContext.getContextOrNull()
  const userId = rlsContext.run(context, () => rlsContext.getAuth().userId)
  const permissions = await rlsContext.runAsync(context, async () => ({
    tenant: rlsContext.getTenantId(),
    admin: rlsContext.hasRole('admin'),
    canEdit: rlsContext.hasPermission('posts:edit'),
    system: rlsContext.isSystem()
  }))
  return { userId, permissions, restored: caller === rlsContext.getContextOrNull() }
}
```

### RLSContext et RLSAuthContext {#rlscontext-and-rlsauthcontext}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  /**
   * Authentication context (required)
   */
  auth: RLSAuthContext<TUser>

  /**
   * Request context (optional)
   */
  request?: RLSRequestContext

  /**
   * Custom metadata (optional)
   */
  meta?: TMeta

  /**
   * Context creation timestamp
   * Auto-set to new Date() when omitted
   */
  timestamp?: Date
}

interface RLSAuthContext<TUser = unknown> {
  /**
   * User ID - required
   */
  userId: string | number

  /**
   * User roles - required
   */
  roles: string[]

  /**
   * Tenant ID for multi-tenant apps
   */
  tenantId?: string | number

  /**
   * Organization IDs for multi-org scenarios
   */
  organizationIds?: (string | number)[]

  /**
   * Permission strings
   */
  permissions?: string[]

  /**
   * Custom user attributes
   */
  attributes?: Record<string, unknown>

  /**
   * Full user object if needed
   */
  user?: TUser

  /**
   * Bypass all policies
   * @default false
   */
  isSystem?: boolean
}

interface RLSRequestContext {
  requestId?: string
  ipAddress?: string
  userAgent?: string
  timestamp: Date
  headers?: Record<string, string>
}
```

### Définition du contexte {#setting-context}

```typescript
import { rlsContext } from '@kysera/rls'

// Express middleware
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles,
        permissions: user.permissions
      },
      request: {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        requestId: req.id,
        timestamp: new Date()
      },
      timestamp: new Date()
    },
    async () => {
      next()
    }
  )
})
```

### withRLSContext et withRLSContextAsync {#withrlscontext-and-withrlscontextasync}

Fonctions utilitaires pour encapsuler des opérations.

<!-- doc-snippet: skip -->
```typescript
function withRLSContext<T>(context: RLSContext, fn: () => T): T
async function withRLSContextAsync<T>(context: RLSContext, fn: () => Promise<T>): Promise<T>
```

**Exemple :**

```typescript
const result = await withRLSContextAsync(
  {
    auth: { userId: 1, roles: ['user'], tenantId: 'acme' },
    timestamp: new Date()
  },
  async () => {
    return await postRepo.findAll()
  }
)
```

### createRLSContext {#createrlscontext}

Construit et valide un objet de contexte sans entrer dans une portée.

<!-- doc-snippet: skip -->
```typescript
function createRLSContext<TUser = unknown, TMeta = unknown>(
  options: CreateRLSContextOptions<TUser, TMeta>
): RLSContext<TUser, TMeta>

interface CreateRLSContextOptions<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser>
  request?: Partial<RLSRequestContext>
  meta?: TMeta
}
```

Valide le contexte d'authentification (lève `RLSContextValidationError` si l'entrée est invalide), définit `isSystem` à `false` par défaut et renseigne automatiquement `timestamp`.

### Contexte système (contournement) {#system-context-bypass}

```typescript
// System operations bypass all policies
await rlsContext.runAsync(
  {
    auth: {
      userId: 'system',
      roles: [],
      isSystem: true // Bypass all RLS
    },
    timestamp: new Date()
  },
  async () => {
    // Full access to all data
    const allPosts = await postRepo.findAll()
  }
)

// Or within existing context
await repo.withoutRLS(async () => {
  // Temporarily bypass RLS
  return await repo.findAll()
})
```

## Contexte d'évaluation des politiques {#policy-evaluation-context}

Contexte disponible lors de l'évaluation des politiques.

```typescript
interface PolicyEvaluationContext<TAuth = unknown, TRow = unknown, TData = unknown, TDB = unknown> {
  /**
   * Authentication context
   */
  auth: RLSAuthContext<TAuth>

  /**
   * Current row data (for update/delete)
   */
  row?: TRow

  /**
   * Input data (for create/update)
   */
  data?: TData

  /**
   * Request context
   */
  request?: RLSRequestContext

  /**
   * Database instance for complex policies
   */
  db?: Kysely<TDB>

  /**
   * Custom metadata
   */
  meta?: Record<string, unknown>

  /**
   * Current table name
   */
  table?: string

  /**
   * Current operation (e.g. 'create', 'update', 'delete')
   */
  operation?: string
}
```

## Priorité des politiques {#policy-precedence}

À l'initialisation, le schéma est compilé en un `PolicyRegistry` (également exporté pour un usage avancé), qui regroupe les politiques de chaque table en autorisations (`allow`), refus (`deny`), filtres (`filter`) et validations (`validate`). Les politiques sont évaluées différemment selon le type d'opération.

**Pour les requêtes SELECT (via `interceptQuery`) :**
- Les politiques **`filter`** ajoutent des conditions WHERE au constructeur de requêtes

**Pour les instructions UPDATE/DELETE (via `interceptQuery`, v0.9+) :**
- Les prédicats **`filter`** sont ajoutés à la clause WHERE de l'instruction, restreignant les lignes que la mutation peut modifier

**Pour les mutations (create/update/delete via `extendRepository`) :**

1. Politiques **`deny`** - évaluées en premier ; si AU MOINS UNE condition de refus retourne `true`, l'accès est refusé
2. Politiques **`validate`** - évaluées ensuite (create/update uniquement) ; TOUTES doivent retourner `true`
3. Politiques **`allow`** - évaluées en dernier ; au moins UNE doit retourner `true`
4. **`defaultDeny`** - si `true` et qu'aucune politique d'autorisation n'existe, l'accès est refusé

**Les mutations en masse (`bulkCreate`/`bulkUpdate`/`bulkDelete`, v0.10+)** exécutent la
même évaluation par entrée ou par ligne affectée, afin qu'un appel en masse ne constitue jamais
un contournement des politiques. `bulkUpdate`/`bulkDelete` récupèrent les lignes affectées en
un seul SELECT groupé (partagé avec la récupération des anciennes valeurs du plugin d'audit via le
cache de lignes par opération dans `@kysera/core`) et sont limités par
`maxBulkRowChecks` — les lots plus volumineux lèvent `RLSPolicyEvaluationError`.
Les tables utilisant uniquement des filtres avec `defaultDeny: false` ignorent cette récupération (la restriction SQL WHERE
les applique déjà).

La ligne récupérée pour les vérifications sur une seule ligne de `update()`/`delete()` passe également
par ce cache de lignes par opération : empilée avec `@kysera/audit`, une mutation protégée
émet un seul SELECT de pré-récupération partagé au lieu d'un par
plugin. Le cache n'existe que pour la durée exacte d'un appel de dépôt et n'est jamais partagé
entre plusieurs appels.

```typescript standalone
import { defineRLSSchema, allow, deny, validate, filter } from '@kysera/rls'

const rlsSchema = defineRLSSchema({
  posts: {
    policies: [
      // 1. Deny evaluated first (takes precedence)
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_pinned' in row && row.is_pinned === true),

      // 2. Validate evaluated next (for create/update)
      validate('create', ({ data, auth }) =>
        typeof data === 'object' && data !== null && 'author_id' in data && data.author_id === auth.userId),

      // 3. Allow evaluated last (at least one must match)
      allow('create', ctx => ctx.auth.roles.includes('author')),
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId),

      // Filter adds WHERE to SELECT and narrows UPDATE/DELETE row scope
      // (not part of the value-level mutation evaluation above)
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ],
    defaultDeny: true // 4. Deny if no allow policies match
  }
})
```

## Options de contournement {#bypass-options}

### Contournement global {#global-bypass}

Appliqué à l'initialisation du plugin, affecte toutes les tables :

```typescript
rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'system_config'], // Exclude these tables
  bypassRoles: ['superadmin'] // These roles bypass all
})
```

### Contournement au niveau de la table {#table-level-bypass}

Appliqué par table dans la définition du schéma :

<!-- doc-snippet: skip -->
```typescript
const rlsSchema = defineRLSSchema({
  users: {
    policies: [...],
    skipFor: ['hr_admin'],  // HR admins bypass RLS on users only
  },
  posts: {
    policies: [...],
    skipFor: ['content_admin'],  // Content admins bypass RLS on posts only
  },
})
```

## Gestion des erreurs {#error-handling}

### Types d'erreurs {#error-types}

<!-- doc-snippet: skip -->
```typescript
import {
  RLSError,
  RLSPolicyViolation,
  RLSPolicyEvaluationError,
  RLSContextError
} from '@kysera/rls'

// Base error class — extends DatabaseError from @kysera/core,
// so `instanceof DatabaseError` also catches all RLS errors
class RLSError extends DatabaseError {
  constructor(message: string, code: RLSErrorCode)
}

// Policy violation (legitimate access denial)
class RLSPolicyViolation extends RLSError {
  operation: string
  table: string
  reason: string
  policyName?: string
}

// Policy evaluation error (bug in policy code)
class RLSPolicyEvaluationError extends RLSError {
  operation: string
  table: string
  policyName?: string
  originalError?: Error
}

// Missing context — default message:
// "No RLS context found. Ensure code runs within withRLSContext()"
class RLSContextError extends RLSError {
  constructor(message?: string)
}
```

Sont également exportés : `RLSSchemaError` (définition de schéma invalide, porte `details`) et `RLSContextValidationError` (contexte invalide, porte `field`).

### RLSPolicyViolation {#rlspolicyviolation}

Levée lorsque l'accès est légitimement refusé par une politique RLS.

**Propriétés :**

- `operation` - L'opération qui a été refusée (read, create, update, delete)
- `table` - La table où la violation s'est produite
- `reason` - Raison lisible par l'humain justifiant le refus
- `policyName` - Nom de la politique qui a refusé l'accès (optionnel)
- `code` - Code d'erreur : `'RLS_POLICY_VIOLATION'`

**Quand l'utiliser :**

- L'utilisateur n'a pas la permission pour une opération
- La condition de la politique a été évaluée à `false` (accès refusé)
- Devrait entraîner une réponse HTTP 403

**Exemple :**

```typescript
try {
  await postRepo.delete(postId)
} catch (error) {
  if (error instanceof RLSPolicyViolation) {
    console.error('Access denied:', {
      operation: error.operation, // 'delete'
      table: error.table, // 'posts'
      reason: error.reason, // 'User does not own this post'
      policyName: error.policyName // 'ownership_policy'
    })
    res.status(403).json({ error: 'Permission denied' })
  }
}
```

### RLSPolicyEvaluationError {#rlspolicyevaluationerror}

Levée lorsqu'une condition de politique lève une erreur pendant l'évaluation. Elle se distingue de `RLSPolicyViolation` — elle indique un **bogue dans le code de la politique elle-même**, et non un refus d'accès légitime.

**Propriétés :**

- `operation` - L'opération en cours d'exécution lorsque l'erreur s'est produite
- `table` - La table où l'erreur s'est produite
- `policyName` - Nom de la politique qui a levé l'erreur (optionnel)
- `originalError` - L'erreur d'origine levée par la politique (optionnel)
- `code` - Code d'erreur : `'RLS_POLICY_EVALUATION_ERROR'`
- `stack` - Trace d'appels combinée incluant la trace de l'erreur d'origine

**Quand elle est levée :**

- Une condition de politique lève une erreur inattendue
- Un bogue dans le code de la politique (p. ex. accès à une propriété non définie)
- Des erreurs de type dans la logique de la politique

**Pourquoi la séparer de RLSPolicyViolation :**

- Aide à distinguer un « accès refusé » (attendu) d'un « bogue de politique » (inattendu)
- Préserve la trace d'appels d'origine pour le débogage
- Indique qu'il faut corriger le code de la politique, et non les permissions utilisateur

**Exemple :**

```typescript standalone
import { allow, RLSPolicyEvaluationError } from '@kysera/rls'

// To reproduce this error in a test, register this policy for the posts table.
const broken = allow('update', () => {
  throw new TypeError('Cannot evaluate owner')
}, { name: 'owner-check' })

async function updatePost<T>(update: () => Promise<T>) {
  try {
    return await update()
  } catch (error) {
    if (error instanceof RLSPolicyEvaluationError) {
      // Record the failing policy internally. Map this to a generic HTTP 500 response.
      console.error('Policy evaluation failed', {
        operation: error.operation,
        table: error.table,
        policy: error.policyName
      })
    }
    throw error
  }
}
```

**Bonnes pratiques :**

- Journalisez ces erreurs avec les traces d'appels complètes pour le débogage
- Retournez un code HTTP 500 (et non 403) car il s'agit d'une erreur serveur
- Corrigez le code de la politique pour gérer correctement les cas limites
- Ajoutez des vérifications de nullité et une gestion d'erreurs appropriée dans les politiques

**Exemple de correction d'une politique :**

```typescript standalone
import { allow } from '@kysera/rls'

// Check the row supplied to a repository mutation before reading nested fields.
// If either field is absent, this policy grants nothing.
const allowEditor = allow('update', ({ row }) => {
  if (!row || typeof row !== 'object' || !('permissions' in row)) return false
  const permissions = row.permissions
  return typeof permissions === 'object' && permissions !== null &&
    'edit' in permissions && permissions.edit === true
})
```

### RLSContextError {#rlscontexterror}

Levée lorsque le contexte RLS est manquant alors qu'il est requis pour une opération.

**Quand elle est levée :**

- Opération exécutée en dehors de `rlsContext.runAsync()`
- `requireContext: true` est défini dans les options du plugin
- Aucun contexte d'authentification disponible

**Exemple :**

```typescript
try {
  // Missing context
  await postRepo.findAll()
} catch (error) {
  if (error instanceof RLSContextError) {
    res.status(401).json({ error: 'Not authenticated' })
  }
}
```

### Gestion des erreurs {#handling-errors}

```typescript
try {
  await postRepo.delete(postId)
} catch (error) {
  if (error instanceof RLSPolicyViolation) {
    // User doesn't have permission (legitimate access denial)
    res.status(403).json({
      error: 'Permission denied',
      table: error.table,
      operation: error.operation,
      reason: error.reason
    })
  }

  if (error instanceof RLSPolicyEvaluationError) {
    // Bug in policy code - should be investigated
    logger.error('Policy evaluation error:', {
      operation: error.operation,
      table: error.table,
      policyName: error.policyName,
      originalError: error.originalError,
      stack: error.stack
    })
    res.status(500).json({ error: 'Internal server error' })
  }

  if (error instanceof RLSContextError) {
    // No RLS context set
    res.status(401).json({ error: 'Not authenticated' })
  }
}
```

### Gestionnaire de violation personnalisé {#custom-violation-handler}

```typescript
rlsPlugin({
  schema: rlsSchema,
  onViolation: violation => {
    // RLSPolicyViolation carries operation/table/reason/policyName only —
    // read the user from rlsContext if you need it
    logger.warn('RLS violation', {
      table: violation.table,
      operation: violation.operation,
      reason: violation.reason,
      policyName: violation.policyName,
      userId: rlsContext.getContextOrNull()?.auth.userId
    })

    // Send to monitoring
    monitoring.trackEvent('rls_violation', violation)
  }
})
```
## Fonctionnement de RLS {#how-rls-works}

Le plugin implémente la sécurité au niveau des lignes (RLS) au niveau de la **couche applicative** à l'aide de **@kysera/executor** pour les transformations de requêtes :

```typescript
// Original query
const posts = await postRepo.findAll()

// With RLS filter policy
// SQL: SELECT * FROM posts WHERE tenant_id = $1

// Filter is automatically added based on context
```

### Architecture {#architecture}

1. **createORM** ou **createExecutor** crée un exécuteur compatible avec les plugins
2. L'exécuteur encapsule Kysely avec un Proxy qui intercepte les méthodes de requête
3. Le hook `interceptQuery` du plugin RLS est appelé pour chaque opération de requête
4. Pour les requêtes SELECT, les politiques de filtrage ajoutent des conditions WHERE
5. Pour les instructions UPDATE/DELETE, les prédicats de filtrage sont ajoutés à la clause WHERE dans `interceptQuery` (v0.9), de sorte que les mutations ne puissent modifier que les lignes que le contexte est autorisé à voir
6. Les politiques de mutation au niveau des valeurs (`allow`/`deny`/`validate`) restent réservées au modèle Repository, appliquées dans `extendRepository`
7. **Fonctionne avec les modèles Repository et DAL** via une interface Plugin unifiée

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

- `selectFrom` → Filtrage automatique via `interceptQuery`
- `insertInto` → Contexte disponible ; les vérifications de politiques au niveau des valeurs s'exécutent dans `extendRepository` (Repository uniquement)
- `updateTable` → Prédicats de filtrage ajoutés à la clause WHERE dans `interceptQuery` (v0.9) ; les politiques `allow`/`validate` au niveau des valeurs restent réservées au modèle Repository
- `deleteFrom` → Prédicats de filtrage ajoutés à la clause WHERE dans `interceptQuery` (v0.9) ; les politiques `allow`/`validate` au niveau des valeurs restent réservées au modèle Repository

### Mutations via la DAL {#dal-mutations}

Comme les prédicats de filtrage sont appliqués dans `interceptQuery`, les instructions UPDATE et DELETE
construites via la DAL (ou via des requêtes brutes de l'exécuteur) sont automatiquement
restreintes aux lignes que le contexte actuel est autorisé à voir. Les politiques au niveau des valeurs
(`allow`, `deny`, `validate`) continuent de s'exécuter uniquement via les dépôts (repositories).

:::warning{title="Les instructions INSERT via la DAL ne sont pas vérifiées par les politiques"}
Une instruction INSERT ne comporte pas de clause WHERE que la sécurité RLS puisse restreindre, et l'interception
au niveau du constructeur de requêtes ne peut pas voir les valeurs passées ultérieurement à `.values()`. Faites passer les insertions
par les dépôts (où les politiques `allow`/`validate`/`deny` s'exécutent), ou ajoutez
une RLS native au niveau de la base de données comme filet de sécurité.
:::

### getRawDb() pour les requêtes internes {#getrawdb-for-internal-queries}

Lors de l'implémentation de politiques RLS qui doivent récupérer des lignes existantes (par exemple, pour la validation de mise à jour ou de suppression), le plugin utilise `getRawDb()` de `@kysera/executor` pour contourner le filtrage RLS et éviter toute récursion infinie :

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

## Modèles multi-tenants {#multi-tenant-patterns}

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

### Extraction du sous-domaine {#subdomain-extraction}

```typescript
// Express middleware
app.use(async (req, res, next) => {
  const tenantId = extractTenantFromSubdomain(req.hostname)
  // 'acme.app.com' → 'acme'

  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId,
        roles: user.roles
      },
      timestamp: new Date()
    },
    next
  )
})
```

### Multi-organisation {#multi-organization}

```typescript
// Pass the array directly — it compiles to an IN (...) clause;
// an empty array yields an impossible condition (no rows match)
filter('read', ctx => ({
  organization_id: ctx.auth.organizationIds ?? []
}))
```

## Utilisation avec le modèle Repository {#usage-with-repository-pattern}

<!-- doc-snippet: skip -->
```typescript
import { createORM, createRepositoryFactory } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx =>
        ctx.auth.userId === ctx.row?.author_id
      ),
    ],
    defaultDeny: true,
  },
})

const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])

const postRepo = orm.createRepository((executor) => {
  const factory = createRepositoryFactory(executor)
  return factory.create({
    tableName: 'posts',
    mapRow: (row) => ({ ... }),
    schemas: { create: ... }
  })
})

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    // Automatically filtered by tenant_id
    const posts = await postRepo.findAll()

    // Will throw RLSPolicyViolation if not author
    await postRepo.delete(postId)
  }
)
```

### Extensions de Repository {#repository-extensions}

Le plugin RLS ajoute ces méthodes aux dépôts :

```typescript
// Bypass RLS for specific operation (requires existing context)
await repo.withoutRLS(async () => {
  return await repo.findAll() // No RLS filtering
})

// Check if current user can perform operation
const post = await repo.findById(1)
const canUpdate = await repo.canAccess('update', post)
if (canUpdate) {
  await repo.update(1, { title: 'New title' })
}
```

## Utilisation avec le modèle DAL {#usage-with-dal-pattern}

Le filtrage RLS fonctionne désormais avec le modèle DAL via l'interception de l'exécuteur.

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

**Remarque** : Le modèle DAL prend en charge **uniquement les politiques de filtrage** — elles filtrent les requêtes SELECT et restreignent également la portée des lignes des instructions UPDATE/DELETE. Les politiques de validation (`allow`, `deny`, `validate`) fonctionnent uniquement avec le modèle Repository, car elles nécessitent l'interception des méthodes du dépôt.

## Modèle CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

Combinez les deux modèles pour les écritures et les lectures complexes :

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { rlsPlugin, rlsContext } from '@kysera/rls'

const orm = await createORM(db, [rlsPlugin({ schema: rlsSchema })])

// Complex read query (DAL)
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('posts')
    .select(eb => [eb.fn.count('id').as('total'), eb.fn.avg('views').as('avgViews')])
    .where('author_id', '=', userId)
    .executeTakeFirst()
)

await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    await orm.transaction(async ctx => {
      // RLS and the database transaction both apply to this write.
      const userRepo = orm.createRepository(createUserRepository)
        .withTransaction(ctx.db as import('kysely').Transaction<Database>)
      const user = await userRepo.create({ name: 'Alice' })

      // DAL for complex reads (with RLS filtering)
      const stats = await getDashboardStats(ctx, user.id)
    })
  }
)
```

## Bonnes pratiques {#best-practices}

### 1. Toujours définir le contexte {#1-always-set-context}

```typescript
app.use(async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  await rlsContext.runAsync(
    {
      auth: req.user,
      timestamp: new Date()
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
  }
)
```

### 3. Tester les politiques {#3-test-policies}

```typescript
describe('Post RLS Policies', () => {
  it('should filter by tenant', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: [] },
        timestamp: new Date()
      },
      async () => {
        const posts = await postRepo.findAll()
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })

  it('should deny cross-tenant access', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'other', roles: [] },
        timestamp: new Date()
      },
      async () => {
        const post = await postRepo.findById(acmePostId)
        expect(post).toBeNull()
      }
    )
  })
})
```

### 4. Combiner avec la RLS de la base de données {#4-combine-with-database-rls}

Pour une sécurité maximale, combinez la RLS au niveau applicatif avec la RLS native de PostgreSQL. Vous n'avez pas besoin d'écrire manuellement du SQL `CREATE POLICY` — le [sous-chemin `@kysera/rls/native`](#native-postgresql-rls-kyserarlsnative) génère les instructions à partir de votre schéma et synchronise le contexte RLS avec les valeurs `current_setting()` :

```typescript standalone
import type { Kysely } from 'kysely'
import { defineRLSSchema } from '@kysera/rls'
import { RLSMigrationGenerator, syncContextToPostgres } from '@kysera/rls/native'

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
const migration = new RLSMigrationGenerator().generateMigration(nativeSchema)

// After installing the policies, set context on the transaction that reads the rows.
function readPosts(db: Kysely<Database>, userId: number, tenantId: string) {
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, { userId, tenantId })
    return trx.selectFrom('posts').selectAll().execute()
  })
}
```

## Types TypeScript {#typescript-types}

### Définitions de types complètes {#full-type-definitions}

```typescript
type Operation = 'read' | 'create' | 'update' | 'delete' | 'all'

type PolicyType = 'allow' | 'deny' | 'filter' | 'validate'

// ONE shared interface for all policy types — there are no per-type interfaces
interface PolicyDefinition<
  TOperation extends Operation = Operation,
  TCondition = PolicyCondition
> {
  type: PolicyType
  operation: TOperation | TOperation[]
  condition: TCondition // boolean-returning for allow/deny/validate; conditions object for filter
  name?: string
  priority?: number // Higher runs first (default 0; deny defaults to 100)
  using?: string // Native RLS only: SQL for the USING clause
  withCheck?: string // Native RLS only: SQL for the WITH CHECK clause
  role?: string // Native RLS only: target database role
  hints?: PolicyHints // Performance hints (e.g. indexColumns)
}

// What the policy builders actually return
interface ConditionalPolicyDefinition extends PolicyDefinition {
  activationCondition?: PolicyActivationCondition
}
```

## Résolveurs de contexte {#context-resolvers}

Préchargez et mettez en cache les données asynchrones avant l'évaluation des politiques.

### ResolverManager {#resolvermanager}

<!-- doc-snippet: skip -->
```typescript
class ResolverManager<TResolved extends ResolvedData = ResolvedData> {
  constructor(options?: ResolverManagerOptions)

  // Register/unregister resolvers
  register<T extends ResolvedData>(resolver: ContextResolver<T>): void
  unregister(name: string): boolean
  hasResolver(name: string): boolean
  getResolverNames(): string[]

  // Resolve context
  resolve(baseContext: BaseResolverContext): Promise<EnhancedRLSContext<unknown, TResolved>>
  resolveOne<T>(name: string, baseContext: BaseResolverContext): Promise<T | null>

  // Cache management
  invalidateCache(userId: string | number, resolverName?: string): Promise<void>
  clearCache(): Promise<void>
}
```

### createResolver {#createresolver}

<!-- doc-snippet: skip -->
```typescript
function createResolver<TResolved extends ResolvedData>(
  config: ContextResolver<TResolved>
): ContextResolver<TResolved>

interface ContextResolver<TResolved = ResolvedData> {
  name: string
  resolve: (ctx: BaseResolverContext) => Promise<TResolved>
  cacheKey?: (ctx: BaseResolverContext) => string | undefined // undefined disables caching
  cacheTtl?: number
  dependsOn?: string[]
  required?: boolean
  priority?: number
}
```

### ResolverManagerOptions {#resolvermanageroptions}

```typescript
interface ResolverManagerOptions {
  cacheProvider?: ResolverCacheProvider
  defaultCacheTtl?: number // Default: 300
  parallelResolution?: boolean // Default: true
  resolverTimeout?: number // Default: 5000ms
  logger?: KyseraLogger
}
```

## Contrôle d'accès au niveau des champs {#field-level-access-control}

### FieldAccessRegistry {#fieldaccessregistry}

<!-- doc-snippet: skip -->
```typescript
class FieldAccessRegistry<DB = unknown> {
  constructor(schema?: FieldAccessSchema<DB>, options?: { logger?: KyseraLogger })

  loadSchema(schema: FieldAccessSchema<DB>): void
  registerTable(table: string, config: TableFieldAccessConfig): void

  // Both async; conditions take the standard PolicyEvaluationContext
  // (there is no separate FieldAccessContext type)
  canReadField(table: string, field: string, ctx: PolicyEvaluationContext): Promise<boolean>
  canWriteField(table: string, field: string, ctx: PolicyEvaluationContext): Promise<boolean>

  getFieldConfig(table: string, field: string): CompiledFieldAccess | undefined
  getTableConfig(table: string): CompiledTableFieldAccess | undefined
  getConfiguredFields(table: string): string[]

  hasTable(table: string): boolean
  getTables(): string[]
  clear(): void
}
```

### FieldAccessProcessor {#fieldaccessprocessor}

<!-- doc-snippet: skip -->
```typescript
class FieldAccessProcessor<DB = unknown> {
  constructor(registry: FieldAccessRegistry<DB>, defaultMaskValue?: unknown) // default: null

  // The RLS context comes from AsyncLocalStorage (rlsContext), never as a parameter —
  // call these inside rlsContext.runAsync(...)
  maskRow<T extends Record<string, unknown>>(
    table: string,
    row: T,
    options?: FieldAccessOptions
  ): Promise<MaskedRow<T>>

  maskRows<T extends Record<string, unknown>>(
    table: string,
    rows: T[],
    options?: FieldAccessOptions
  ): Promise<MaskedRow<T>[]>

  // Throws RLSPolicyViolation if any field in data is not writable
  validateWrite(
    table: string,
    data: Record<string, unknown>,
    existingRow?: Record<string, unknown>
  ): Promise<void>

  // Strips unwritable fields instead of throwing
  filterWritableFields(
    table: string,
    data: Record<string, unknown>,
    existingRow?: Record<string, unknown>
  ): Promise<{ data: Record<string, unknown>; removedFields: string[] }>

  getReadableFields(table: string, row: Record<string, unknown>): Promise<string[]>
  getWritableFields(table: string, row: Record<string, unknown>): Promise<string[]>
}

interface MaskedRow<T = Record<string, unknown>> {
  data: Partial<T> // Row with field access applied
  maskedFields: string[]
  omittedFields: string[]
}

interface FieldAccessOptions {
  throwOnDenied?: boolean // Default: false
  includeMetadata?: boolean // Default: false
  includeFields?: string[] // Whitelist
  excludeFields?: string[] // Blacklist
}
```

### Modèles d'accès prédéfinis {#predefined-access-patterns}

<!-- doc-snippet: skip -->
```typescript
type FieldAccessCondition = (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>

// Only row owner can read/write (compares ctx.auth.userId to row[ownerField])
function ownerOnly(ownerField?: string): FieldAccessConfig // ownerField default: 'id'

// Only specified roles can access
function rolesOnly(roles: string[]): FieldAccessConfig

// Readable (optionally gated by a condition), never writable
function readOnly(readCondition?: FieldAccessCondition): FieldAccessConfig

// Never readable or writable; field omitted from results
function neverAccessible(): FieldAccessConfig

// Anyone reads, the condition gates writes
function publicReadRestrictedWrite(writeCondition: FieldAccessCondition): FieldAccessConfig

// Applies maskFn(value) unless the read condition passes
function maskedField(
  maskFn: (value: unknown) => unknown,
  readCondition: FieldAccessCondition
): FieldAccessConfig & { maskFn: (value: unknown) => unknown }

// Owner or specified roles
function ownerOrRoles(roles: string[], ownerField?: string): FieldAccessConfig
```

## ReBAC (Contrôle d'accès basé sur les relations) {#rebac-relationship-based-access-control}

### ReBAcRegistry {#rebacregistry}

<!-- doc-snippet: skip -->
```typescript
class ReBAcRegistry<DB = unknown> {
  constructor(schema?: ReBAcSchema<DB>, options?: { logger?: KyseraLogger })

  loadSchema(schema: ReBAcSchema<DB>): void
  registerTable(table: string, config: TableReBAcConfig): void
  registerRelationship(path: RelationshipPath): void

  getPolicies(table: string, operation: Operation): CompiledReBAcPolicy[]
  getRelationship(name: string, table?: string): CompiledRelationshipPath | undefined

  hasTable(table: string): boolean
  getTables(): string[]
  clear(): void
}
```

### ReBAcTransformer {#rebactransformer}

<!-- doc-snippet: skip -->
```typescript
class ReBAcTransformer<DB = unknown> {
  constructor(registry: ReBAcRegistry<DB>, options?: ReBAcQueryOptions)

  // Applies every matching relationship policy as an EXISTS / NOT EXISTS
  // condition. Reads the RLS context from AsyncLocalStorage; returns the
  // query unchanged when there is no context or the caller is a system user.
  transform<TB extends keyof DB & string, O>(
    qb: SelectQueryBuilder<DB, TB, O>,
    table: string,
    operation?: Operation // default: 'read'
  ): SelectQueryBuilder<DB, TB, O>

  // Raw SQL for one policy's EXISTS condition (debugging / manual assembly)
  generateExistsSql(
    policy: CompiledReBAcPolicy,
    ctx: RLSContext,
    mainTable: string,
    mainTableAlias?: string
  ): { sql: string; params: unknown[] }
}

interface ReBAcQueryOptions {
  qualifyColumns?: boolean // Default: true
  dialect?: 'postgres' | 'mysql' | 'sqlite' // Default: 'postgres'
  mainTableAlias?: string
}
```

### Chemins de relations prédéfinis {#predefined-relationship-paths}

<!-- doc-snippet: skip -->
```typescript
// table -> organizations -> org_members
function orgMembershipPath(
  resourceTable: string,
  orgIdColumn?: string
): RelationshipPath

// table -> shops -> organizations -> org_members
function shopOrgMembershipPath(
  resourceTable: string,
  shopIdColumn?: string
): RelationshipPath

// table -> teams (recursive) -> team_members
function teamHierarchyPath(
  resourceTable: string,
  teamIdColumn?: string
): RelationshipPath
```

### Constructeurs de politiques {#policy-builders-1}

<!-- doc-snippet: skip -->
```typescript
// The end condition is a plain object or a context function —
// there is no dedicated end-condition type
function allowRelation(
  operation: Operation | Operation[],
  relationshipPath: string,
  endCondition: ((ctx: PolicyEvaluationContext) => Record<string, unknown>) | Record<string, unknown>,
  options?: { name?: string; priority?: number }
): ReBAcPolicyDefinition

// Same signature; generates NOT EXISTS and defaults to priority 100
function denyRelation(
  operation: Operation | Operation[],
  relationshipPath: string,
  endCondition: ((ctx: PolicyEvaluationContext) => Record<string, unknown>) | Record<string, unknown>,
  options?: { name?: string; priority?: number }
): ReBAcPolicyDefinition
```

## Composition de politiques {#policy-composition}

### Modèles de politiques prédéfinis {#predefined-policy-templates}

<!-- doc-snippet: skip -->
```typescript
function createTenantIsolationPolicy(config?: TenantIsolationConfig): ReusablePolicy
function createOwnershipPolicy(config?: OwnershipConfig): ReusablePolicy
function createSoftDeletePolicy(config?: SoftDeleteConfig): ReusablePolicy
function createStatusAccessPolicy(config: StatusAccessConfig): ReusablePolicy
function createAdminPolicy(roles: string[]): ReusablePolicy
```

### Types de configuration {#configuration-types}

```typescript
interface TenantIsolationConfig {
  tenantColumn?: string // Default: 'tenant_id'
  operations?: Operation[] // Default: ['read', 'create', 'update', 'delete']
  validateOnMutation?: boolean // Default: true — validates create sets the caller's
                               // tenant and update doesn't change it
}

interface OwnershipConfig {
  ownerColumn?: string // Default: 'owner_id'
  ownerOperations?: Operation[] // Default: ['read', 'update', 'delete']
  canDelete?: boolean // Default: true — false adds an explicit delete deny
}

interface SoftDeleteConfig {
  deletedColumn?: string // Default: 'deleted_at'
  filterOnRead?: boolean // Default: true — filters rows where deletedColumn is not null
  preventHardDelete?: boolean // Default: true — denies delete operations
}

interface StatusAccessConfig {
  statusColumn?: string // Default: 'status'
  publicStatuses?: string[] // Statuses that are publicly readable
  editableStatuses?: string[] // Statuses that can be updated
  deletableStatuses?: string[] // Statuses that can be deleted
}
```

### Fonctions de composition {#composition-functions}

<!-- doc-snippet: skip -->
```typescript
// Concatenates the policies of several templates under a new name
function composePolicies(name: string, policies: ReusablePolicy[]): ReusablePolicy

// Appends policy definitions to a template (name becomes `${base.name}_extended`)
function extendPolicy(base: ReusablePolicy, additional: PolicyDefinition[]): ReusablePolicy

// Replaces a template's policies by their `name` (name becomes `${base.name}_overridden`)
function overridePolicy(
  base: ReusablePolicy,
  overrides: Record<string, PolicyDefinition>
): ReusablePolicy
```

### Constructeurs de définitions de politiques {#policy-definition-builders}

<!-- doc-snippet: skip -->
```typescript
// Wrap raw policy definitions into a named ReusablePolicy
function definePolicy(
  config: { name: string; description?: string; tags?: string[] },
  policies: PolicyDefinition[]
): ReusablePolicy

function defineFilterPolicy(
  name: string,
  filterFn: (ctx: PolicyEvaluationContext) => Record<string, unknown>,
  options?: { priority?: number }
): ReusablePolicy

function defineAllowPolicy(
  name: string,
  operation: Operation | Operation[],
  condition: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>,
  options?: { priority?: number }
): ReusablePolicy

function defineDenyPolicy(
  name: string,
  operation: Operation | Operation[],
  condition?: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>, // omit = always deny
  options?: { priority?: number }
): ReusablePolicy

function defineValidatePolicy(
  name: string,
  operation: 'create' | 'update' | 'all',
  condition: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>,
  options?: { priority?: number }
): ReusablePolicy

// Several policy types in one call — allow/deny take operation-keyed
// condition maps; validate takes { create?, update? }
function defineCombinedPolicy(
  name: string,
  config: {
    filter?: (ctx: PolicyEvaluationContext) => Record<string, unknown>
    allow?: Record<string, (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>>
    deny?: Record<string, (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>>
    validate?: {
      create?: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>
      update?: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>
    }
  }
): ReusablePolicy
```

## Piste d'audit {#audit-trail}

### AuditLogger {#auditlogger}

<!-- doc-snippet: skip -->
```typescript
class AuditLogger {
  constructor(config: AuditConfig)

  // Log decisions — per-call options are inline object types
  // (there is no AuditLogOptions type)
  logDecision(
    operation: Operation,
    table: string,
    decision: AuditDecision,
    policyName?: string,
    options?: {
      reason?: string
      rowIds?: (string | number)[]
      queryHash?: string
      durationMs?: number
      context?: Record<string, unknown>
    }
  ): Promise<void>

  logAllow(
    operation: Operation,
    table: string,
    policyName?: string,
    options?: { reason?: string; rowIds?: (string | number)[]; context?: Record<string, unknown> }
  ): Promise<void>
  logDeny(
    operation: Operation,
    table: string,
    policyName?: string,
    options?: { reason?: string; rowIds?: (string | number)[]; context?: Record<string, unknown> }
  ): Promise<void>
  logFilter(table: string, policyName?: string, options?: { context?: Record<string, unknown> }): Promise<void>

  // Buffer management
  flush(): Promise<void>
  close(): Promise<void>

  // Properties
  get bufferSize(): number
  get enabled(): boolean
  setEnabled(enabled: boolean): void
}
```

### AuditConfig {#auditconfig}

```typescript
interface AuditConfig {
  adapter: RLSAuditAdapter
  enabled?: boolean // Default: true
  bufferSize?: number // Default: 100
  flushInterval?: number // Default: 5000ms
  async?: boolean // Default: true
  sampleRate?: number // Default: 1.0

  defaults?: {
    logAllowed?: boolean // Default: false
    logDenied?: boolean // Default: true
    logFilters?: boolean // Default: false
    includeContext?: string[]
    excludeContext?: string[]
  }

  tables?: Record<string, TableAuditConfig>
  onError?: (error: Error, events: RLSAuditEvent[]) => void
}
```

### Adaptateurs intégrés {#built-in-adapters}

<!-- doc-snippet: skip -->
```typescript
class ConsoleAuditAdapter implements RLSAuditAdapter {
  constructor(options?: {
    format?: 'text' | 'json'
    colors?: boolean
    includeTimestamp?: boolean
  })
}

class InMemoryAuditAdapter implements RLSAuditAdapter {
  constructor(maxSize?: number)

  getEvents(): RLSAuditEvent[]
  query(params: AuditQueryParams): RLSAuditEvent[]
  getStats(params?: { startTime?: Date; endTime?: Date }): AuditStats
  clear(): void
  get size(): number
}
```

### RLSAuditEvent {#rlsauditevent}

```typescript
interface RLSAuditEvent {
  timestamp: Date
  userId: string | number
  tenantId?: string | number
  operation: Operation
  table: string
  policyName?: string
  decision: 'allow' | 'deny' | 'filter'
  reason?: string
  context?: Record<string, unknown>
  rowIds?: (string | number)[]
  queryHash?: string
  requestId?: string
  ipAddress?: string
  userAgent?: string
  durationMs?: number
}
```

## Test des politiques {#policy-testing}

### PolicyTester {#policytester}

<!-- doc-snippet: skip -->
```typescript
class PolicyTester<DB = unknown> {
  constructor(schema: RLSSchema<DB>)

  // Evaluate full policy chain
  evaluate(
    table: string,
    operation: Operation,
    context: TestContext
  ): Promise<PolicyEvaluationResult>

  // Get filter conditions
  getFilters(
    table: string,
    operation: 'read',
    context: Pick<TestContext, 'auth' | 'meta'>
  ): FilterEvaluationResult

  // Test specific policy
  testPolicy(
    table: string,
    policyName: string,
    context: TestContext
  ): Promise<{ found: boolean; result?: boolean }>

  // Introspection
  listPolicies(table: string): {
    allows: string[]
    denies: string[]
    filters: string[]
    validates: string[]
  }

  getTables(): string[]
}
```

### Types de résultats {#result-types}

```typescript
interface PolicyEvaluationResult {
  allowed: boolean
  policyName?: string
  decisionType: 'allow' | 'deny' | 'default'
  reason?: string
  evaluatedPolicies: {
    name: string
    type: 'allow' | 'deny' | 'validate'
    result: boolean
  }[]
}

interface FilterEvaluationResult {
  conditions: Record<string, unknown>
  appliedFilters: string[]
}
```

### Utilitaires de test {#test-helpers}

<!-- doc-snippet: skip -->
```typescript
function createTestAuthContext(
  overrides: Partial<RLSAuthContext> & { userId: string | number }
): RLSAuthContext

function createTestRow<T extends Record<string, unknown>>(data: T): T

const policyAssertions: {
  assertAllowed(result: PolicyEvaluationResult, message?: string): void
  assertDenied(result: PolicyEvaluationResult, message?: string): void
  assertPolicyUsed(result: PolicyEvaluationResult, policyName: string, message?: string): void
  assertFiltersInclude(result: FilterEvaluationResult, expected: Record<string, unknown>, message?: string): void
}
```

## Activation conditionnelle des politiques {#conditional-policy-activation}

### Enveloppes d'activation {#activation-wrappers}

<!-- doc-snippet: skip -->
```typescript
// Takes an ARRAY of environment names
function whenEnvironment(
  environments: string[],
  policyFn: () => ConditionalPolicyDefinition
): ConditionalPolicyDefinition

function whenFeature(
  feature: string,
  policyFn: () => ConditionalPolicyDefinition
): ConditionalPolicyDefinition

// Start hour inclusive, end hour exclusive; supports overnight ranges (e.g. 22 → 6)
function whenTimeRange(
  startHour: number,
  endHour: number,
  policyFn: () => ConditionalPolicyDefinition
): ConditionalPolicyDefinition

function whenCondition(
  condition: PolicyActivationCondition, // (ctx: PolicyActivationContext) => boolean
  policyFn: () => ConditionalPolicyDefinition
): ConditionalPolicyDefinition
```

Chaque enveloppe définit le champ `activationCondition` de la politique — le même champ que les constructeurs de politiques acceptent via `options.condition`. `rlsPlugin()` évalue les conditions d'activation au moment de l'application sur chaque appel où les politiques sont résolues ; une politique dont la condition renvoie `false` est traitée comme absente pour cet appel (une politique `allow` absente sous `defaultDeny` continue de refuser l'accès).

Sémantique :

- **Synchrone uniquement** : les conditions s'exécutent pendant la transformation de la requête. Les conditions asynchrones lèvent `RLSSchemaError` lors de l'initialisation du plugin ; une fonction non-`async` renvoyant une Promise lève `RLSSchemaError` dès la première utilisation.
- **Échec en mode actif (fail-active) en cas d'erreur** : une condition qui lève une exception est journalisée via le logger du plugin et la politique reste **active** (interprétation la plus restrictive — un garde-fou défaillant n'élargit jamais l'accès).
- **Accès au registre** : `PolicyRegistry.getAllows/getDenies/getValidates/getFilters` acceptent un paramètre final optionnel `activation?: PolicyActivationContext` ; sans lui, aucun filtrage par activation n'est appliqué.

### PolicyActivationContext {#policyactivationcontext}

```typescript
// Standalone type — does NOT extend PolicyEvaluationContext
interface PolicyActivationContext {
  environment?: string
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

### resolveActivationContext {#resolveactivationcontext}

Construit le contexte d'activation par appel utilisé en interne par le plugin — exporté pour une utilisation avancée ou manuelle :

<!-- doc-snippet: skip -->
```typescript
function resolveActivationContext(
  options: RLSActivationOptions | undefined,
  ctx: RLSContext | null
): PolicyActivationContext
```

Résolution : `environment` provient de `options.environment` avec repli sur `NODE_ENV` ; `features` provient de `options.features` ; `timestamp` correspond à l'heure actuelle ; `auth` et `meta` proviennent du contexte RLS (`meta` est fusionné par-dessus `options.meta`, le contexte l'emportant en cas de conflit).

## RLS native PostgreSQL (`@kysera/rls/native`) {#native-postgresql-rls-kyserarlsnative}

Génère une RLS native au niveau de la base de données à partir du même schéma, pour une défense en profondeur ou pour les connexions qui contournent l'exécuteur.

<!-- doc-snippet: skip -->
```typescript
import {
  PostgresRLSGenerator,
  RLSMigrationGenerator,
  syncContextToPostgres,
  clearPostgresContext,
  type PostgresRLSOptions,
  type MigrationOptions
} from '@kysera/rls/native'

interface PostgresRLSOptions {
  force?: boolean // FORCE ROW LEVEL SECURITY (default: true)
  schemaName?: string // Default: 'public'
  policyPrefix?: string // Prefix for generated policy names (default: 'rls')
}

class PostgresRLSGenerator {
  // ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY + CREATE POLICY statements.
  // Only allow/deny policies that carry `using` / `withCheck` SQL are translated
  // (deny → AS RESTRICTIVE, `role` → TO clause); filter/validate stay application-side.
  generateStatements<DB>(schema: RLSSchema<DB>, options?: PostgresRLSOptions): string[]
  generateDropStatements<DB>(schema: RLSSchema<DB>, options?: PostgresRLSOptions): string[]
}

interface MigrationOptions extends PostgresRLSOptions {
  name?: string // Default: 'rls_policies'
  includeContextFunctions?: boolean // Default: true
}

class RLSMigrationGenerator {
  // Complete up/down migration script
  generateMigration<DB>(schema: RLSSchema<DB>, options?: MigrationOptions): string
}

// Sets app.user_id / app.tenant_id / app.roles / app.permissions / app.is_system
// via set_config(..., true) — transaction-scoped, readable with current_setting()
function syncContextToPostgres<DB>(
  db: Kysely<DB>,
  context: {
    userId: string | number
    tenantId?: string | number
    roles?: string[]
    permissions?: string[]
    isSystem?: boolean
  }
): Promise<void>

// Resets those settings
function clearPostgresContext<DB>(db: Kysely<DB>): Promise<void>
```

## Validation des options du plugin (`@kysera/rls/schema`) {#plugin-options-validation-kyserarlsschema}

Validation optionnelle à l'exécution de `RLSPluginOptions` (nécessite `zod`) :

```typescript
import {
  RLSPluginOptionsSchema,
  type RLSPluginOptionsInput,
  type RLSPluginOptionsOutput
} from '@kysera/rls/schema'
```

## Exportations complètes {#complete-exports}

```typescript
// Core
export { defineRLSSchema, mergeRLSSchemas } from '@kysera/rls'
export { allow, deny, filter, validate } from '@kysera/rls'
export { whenEnvironment, whenFeature, whenTimeRange, whenCondition } from '@kysera/rls'
export { rlsPlugin } from '@kysera/rls'
export { rlsContext, createRLSContext, withRLSContext, withRLSContextAsync } from '@kysera/rls'

// Context Resolvers
export { ResolverManager, createResolverManager, createResolver, InMemoryCacheProvider } from '@kysera/rls'

// ReBAC
export { ReBAcRegistry, ReBAcTransformer, createReBAcRegistry, createReBAcTransformer } from '@kysera/rls'
export { orgMembershipPath, shopOrgMembershipPath, teamHierarchyPath, allowRelation, denyRelation } from '@kysera/rls'

// Field Access
export { FieldAccessRegistry, FieldAccessProcessor, createFieldAccessRegistry, createFieldAccessProcessor } from '@kysera/rls'
export { ownerOnly, rolesOnly, readOnly, neverAccessible, publicReadRestrictedWrite, maskedField, ownerOrRoles } from '@kysera/rls'

// Policy registry (advanced — compiled schema, exported for tooling)
export { PolicyRegistry } from '@kysera/rls'

// Policy Composition
export { createTenantIsolationPolicy, createOwnershipPolicy, createSoftDeletePolicy, createStatusAccessPolicy, createAdminPolicy } from '@kysera/rls'
export { composePolicies, extendPolicy, overridePolicy } from '@kysera/rls'
export { definePolicy, defineFilterPolicy, defineAllowPolicy, defineDenyPolicy, defineValidatePolicy, defineCombinedPolicy } from '@kysera/rls'

// Audit Trail
export { AuditLogger, createAuditLogger, ConsoleAuditAdapter, InMemoryAuditAdapter } from '@kysera/rls'

// Testing
export { PolicyTester, createPolicyTester, createTestAuthContext, createTestRow, policyAssertions } from '@kysera/rls'

// Errors
export { RLSError, RLSContextError, RLSPolicyViolation, RLSPolicyEvaluationError, RLSSchemaError, RLSContextValidationError, RLSErrorCodes } from '@kysera/rls'

// Subpaths
export { PostgresRLSGenerator, RLSMigrationGenerator, syncContextToPostgres, clearPostgresContext } from '@kysera/rls/native'
export { RLSPluginOptionsSchema } from '@kysera/rls/schema'
```

Les types auxiliaires (`PolicyOptions`, `CreateRLSContextOptions`, `PolicyActivationContext`, les types de résolveur/audit/contrôle d'accès aux champs/ReBAC, ...) sont réexportés depuis la racine du paquet — consultez le fichier `index.ts` du paquet pour connaître toute la surface des types.

## Voir aussi {#see-also}

- [Guide du plugin RLS](/fr/docs/plugins/rls)
- [Référence de l'API Executor](/fr/docs/api/executor)
- [Référence de l'API DAL](/fr/docs/api/dal)
- [Référence de l'API Repository](/fr/docs/api/repository)
- [Référence de l'API du plugin Audit](/fr/docs/api/audit)
