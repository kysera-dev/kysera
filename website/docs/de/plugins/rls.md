---
title: "Row-Level Security (Zeilenbasierte Sicherheit)"
description: "Row-Level-Security-Plugin für mandantenfähige Anwendungen"
slug: "/de/docs/plugins/rls"
locale: "de"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Plugin für Row-Level Security (RLS) {#row-level-security-rls-plugin}

Implementieren Sie deklarative Autorisierungs-Policies für mandantenfähige Anwendungen mit automatischer Query-Transformation und `AsyncLocalStorage` zur Kontextweitergabe.

Das RLS-Plugin nutzt die einheitliche Plugin-Schnittstelle von `@kysera/executor` und funktioniert durch Query-Interception sowohl mit dem **Repository**- als auch mit dem **DAL**-Pattern.

:::caution{title="Inkompatible Änderung in v0.8.0"}
**SICHERHEIT: `requireContext` hat jetzt standardmäßig den Wert `true` (Secure-by-Default)**

Ab v0.8.0 erfordert das RLS-Plugin standardmäßig einen RLS-Kontext. Wenn Sie von einer früheren Version aktualisieren und Ihre Anwendung Queries ohne RLS-Kontext zulässt (z. B. Hintergrundjobs, Systemoperationen), müssen Sie das Plugin explizit konfigurieren:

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

**Diese Änderung verhindert versehentliche Datenlecks, indem sie sicherstellt, dass alle Queries über einen ordnungsgemäßen RLS-Kontext verfügen.**

Details finden Sie unter [Migration von v0.7](#migration-from-v07).
:::


## Installation {#installation}

```bash
npm install @kysera/rls
```

`kysely` und `@kysera/executor` sind **erforderliche** Peer-Dependencies. `@kysera/repository` ist eine optionale Peer-Dependency – installieren Sie es, wenn Sie das Repository-Pattern (`createORM`) verwenden, wodurch die unten beschriebenen Policy-Prüfungen auf Wertebene und Repository-Erweiterungen freigeschaltet werden. `zod` ist optional und wird nur für den Validierungs-Subpath `@kysera/rls/schema` benötigt.

## Grundlegende Verwendung {#basic-usage}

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

## Konfiguration {#configuration}

### Plugin-Optionen {#plugin-options}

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

Um diese Optionen zur Laufzeit zu validieren, exportiert der optionale Subpath `@kysera/rls/schema` (erfordert `zod`) `RLSPluginOptionsSchema` zusammen mit den Typen `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`.

### Sicherheitskonfiguration (v0.8.0+) {#security-configuration-v080}

Das RLS-Plugin bietet mehrere Sicherheitsmodi, um Sicherheit und Flexibilität auszubalancieren:

#### Sicherer Modus (Standard – Empfohlen) {#secure-mode-default---recommended}

**Konfiguration:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Verhalten:**
- **Ein fehlender Kontext wirft `RLSContextError`** – verhindert ungefilterten Datenbankzugriff
- Stellt sicher, dass alle Queries über einen gültigen Benutzerkontext verfügen
- **Empfohlen für Produktivanwendungen**

**Wann verwenden:** Mandantenfähiges SaaS, benutzerorientierte Anwendungen, jedes System, bei dem Datenisolation kritisch ist.

#### Modus für Systemoperationen {#system-operations-mode}

**Konfiguration:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Verhalten:**
- Bei fehlendem Kontext wird ungefilterter Zugriff erlaubt
- Es werden keine Fehler geworfen
- **Mit Vorsicht verwenden** – kann Daten über Mandantengrenzen hinweg offenlegen

**Wann verwenden:** Hintergrundjobs, Systemwartungsaufgaben, Datenmigrationen, Cronjobs ohne Benutzerkontext.

**Bessere Alternative:** Verwenden Sie stattdessen den Systemkontext:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Defensiver Modus {#defensive-mode}

**Konfiguration:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Verhalten:**
- Bei fehlendem Kontext wird eine Warnung protokolliert und **es werden leere Ergebnisse zurückgegeben** – Leseabfragen liefern leere Resultate, und UPDATE/DELETE werden so eingeschränkt, dass null Zeilen getroffen werden
- Sicher, wirft aber keine Fehler
- Nützlich während der Migration auf RLS

**Wann verwenden:** Umstellung von Bestandsanwendungen auf RLS, gemischte Codepfade mit schrittweisem Rollout.

#### Sicherheitsmatrix {#security-matrix}

| requireContext | allowUnfilteredQueries | Verhalten bei fehlendem Kontext | Anwendungsfall |
|----------------|------------------------|-----------------------------------|----------------|
| `true` (Standard) | N/A | **Wirft `RLSContextError`** (sicher) | Produktiv-Apps (Standard) |
| `false` | `false` (Standard) | **Gibt leere Ergebnisse zurück; UPDATE/DELETE treffen null Zeilen** (sicher) | RLS-Migration, defensiv |
| `false` | `true` | **Erlaubt ungefilterten Zugriff** (⚠️ unsicher) | Hintergrundjobs, Migrationen |

:::danger{title="Sicherheitswarnung"}
Verwenden Sie `allowUnfilteredQueries: true` nur, wenn Sie:
1. Die Sicherheitsauswirkungen verstehen
2. Über andere Sicherheitskontrollen verfügen (z. B. Netzwerkisolation)
3. Hintergrundjobs oder Systemoperationen ohne Benutzerkontext ausführen
4. `rlsContext.asSystemAsync()` nicht für eine explizite Umgehung nutzen können

**Diese Einstellung kann sensible Daten über Mandantengrenzen hinweg offenlegen. Verwenden Sie wann immer möglich stattdessen den Systemkontext.**
:::

#### Beispiele {#examples}

**Produktive SaaS-Anwendung:**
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

**Hintergrundjob (Option 1 – Empfohlen):**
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

**Hintergrundjob (Option 2 – Weniger sicher):**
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

### Tabellenschema-Optionen {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Jedes Element von `policies` ist eine `PolicyDefinition` – eine einzelne Schnittstelle, die von allen Policy-Typen gemeinsam genutzt wird (es gibt keine typ-spezifischen Schnittstellen):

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

Sie schreiben diese nur selten von Hand – die unten beschriebenen [Policy-Builder](#policy-builders) geben sie zurück.

### Vergleich der Bypass-Optionen {#bypass-options-comparison}

**Bypass auf Plugin-Ebene** (`excludeTables`, `bypassRoles`):

- Gilt global für **alle Tabellen**
- Wird bei der Initialisierung des Plugins festgelegt
- Nützlich zum Ausschließen von Systemtabellen oder Super-Admin-Rollen

**Bypass auf Tabellenebene** (`skipFor`):

- Gilt nur für eine **bestimmte Tabelle**
- Wird in der Schemadefinition der Tabelle festgelegt
- Nützlich für tabellenspezifischen Admin-Zugriff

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

## Policy-Builder {#policy-builders}

Alle vier Builder akzeptieren ein optionales letztes Argument `options?: PolicyOptions` und geben eine `ConditionalPolicyDefinition` zurück (eine `PolicyDefinition`, die zusätzlich eine Aktivierungsbedingung tragen kann):

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Gewährt Berechtigungen basierend auf einer Bedingung. Gibt `true` zurück, um den Zugriff zu erlauben, und `false`, um ihn zu verweigern.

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

**Operationen:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'` oder ein Array von Operationen.

### deny {#deny}

Verweigert den Zugriff explizit. Hat Vorrang vor Allow-Policies. Gibt `true` zurück, um den Zugriff zu verweigern.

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

**Priorität:** Deny-Policies haben standardmäßig die Priorität `100` (höher als Allow-Policies).

### filter {#filter}

Fügt Queries WHERE-Bedingungen hinzu. Gibt ein Objekt mit Spalten-Wert-Paaren zurück. Filter-Prädikate werden auf SELECT-Queries **sowie auf den Zeilenbereich von UPDATE- und DELETE-Anweisungen** angewendet – die Policy-Registry ignoriert die deklarierte Operation beim Sammeln der Filter, sodass ein `filter('read', ...)` auch einschränkt, welche Zeilen ein UPDATE oder DELETE berühren darf.

:::warning{title="Nur synchron"}
**Filterbedingungen müssen synchrone Funktionen sein.** Asynchrone Filter-Policies werden nicht unterstützt, da Filter beim Erstellen der Query direkt auf Query-Builder angewendet werden. Verwenden Sie `allow()`- oder `validate()`-Policies, wenn Sie asynchrone Operationen benötigen.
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

**Operationen:** Nur `'read'` oder `'all'` (was zu `'read'` wird).

**Bedingungswerte:** Einfache Werte werden zu `=`-Vergleichen kompiliert und `null` zu `IS NULL`. Übergeben Sie ein Array direkt, um eine SQL-`IN`-Klausel zu erhalten – ein leeres Array erzeugt eine unerfüllbare Bedingung, sodass die Query keine Zeilen findet. Eine Bedingung mit dem Wert `undefined` findet keine Zeilen. Lassen Sie einen Schlüssel explizit weg, wenn eine Policy bewusst einen größeren Bereich zulässt. Die Rückgabe von `{}` fügt durch diesen Filter keine Einschränkung hinzu.

### validate {#validate}

Validiert Eingabedaten vor Create-/Update-Operationen. Gibt `true` zurück, wenn die Daten gültig sind, andernfalls `false`.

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

**Operationen:** `'create'`, `'update'` oder `'all'` (wird sowohl auf Create als auch auf Update erweitert).

## Schemadefinition {#schema-definition}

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

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` validiert das Schema und gibt es zurück; die Tabellenschlüssel sind typmäßig auf die Tabellen von `DB` beschränkt. Jede aufgeführte Tabelle muss `policies` als **Array** bereitstellen – alles andere (z. B. `public_content: {}`) wirft `RLSSchemaError`. Auch ein leeres Array `policies: []` allein bedeutet keinen Vollzugriff: Mit dem Standardwert `defaultDeny: true` werden Mutationen auf dieser Tabelle verweigert, da niemals eine Allow-Policy greifen kann. Vollständiger, ungefilterter Zugriff wird durch Weglassen der Tabelle aus dem Schema (oder über `excludeTables`) ausgedrückt – oder, um die Tabelle explizit aufzuführen, durch `{ policies: [], defaultDeny: false }`, wodurch keine Filter angewendet und alle Mutationen erlaubt werden.

## Kontextverwaltung {#context-management}

RLS nutzt `AsyncLocalStorage` von Node.js, um den Kontext automatisch über asynchrone Operationen hinweg weiterzugeben, ohne dass Parameter manuell durchgereicht werden müssen.

### Kontext setzen {#setting-context}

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

### RLS-Kontextstruktur {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Auth-Kontextstruktur {#auth-context-structure}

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

### Hilfsmethoden für den Kontext {#context-helper-methods}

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

### Systemkontext (RLS umgehen) {#system-context-bypass-rls}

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

**Hinweis:** `asSystem()` und `asSystemAsync()` erfordern einen bestehenden RLS-Kontext und werfen `RLSContextError`, falls keiner existiert.

## Policy-Auswertung {#policy-evaluation}

### In Policies verfügbarer Kontext {#context-available-in-policies}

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

### Ablauf der Policy-Auswertung {#policy-evaluation-flow}

Bei der Initialisierung kompiliert das Plugin das Schema in eine `PolicyRegistry` (die auch für fortgeschrittene Anwendungsfälle exportiert wird), welche die Policies jeder Tabelle in Allows, Denies, Filters und Validates gruppiert. Policies werden dann je nach Operationstyp unterschiedlich ausgewertet:

**Für SELECT-, UPDATE- und DELETE-Anweisungen (`interceptQuery`):**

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

Der Query-Pfad wendet ausschließlich **Filter**-Policies an. Filter stammen aus `registry.getFilters(table)` mit bereits aufgelösten Aktivierungsbedingungen – ein bedingter Filter, der für den aktuellen Kontext inaktiv ist, wird als nicht vorhanden behandelt. Das Ergebnis von `getConditions(ctx)` jedes aktiven Filters (z. B. `{ tenant_id: 1, status: 'active' }`) wird per AND in die `WHERE`-Klausel der Anweisung eingefügt: Bei SELECT schränkt dies Lesezugriffe ein, und bei UPDATE/DELETE (v0.9+) machen dieselben Prädikate Zeilen außerhalb des Zeilenbereichs des Aufrufers über jeden Pfad unangreifbar, einschließlich DAL. INSERT hat keine `WHERE`-Klausel zum Einschränken – dessen Prüfungen auf Wertebene laufen im unten beschriebenen Repository-Guard. Bei fehlendem Kontext wirft das Plugin `RLSContextError` (Standard `requireContext: true`) oder hängt bei `requireContext: false` und ohne `allowUnfilteredQueries` ein unerfüllbares Prädikat an, sodass die Anweisung null Zeilen trifft. Tabellenbezogene `skipFor`-Rollen umgehen den Transformer auf dieselbe Weise wie `bypassRoles` auf Plugin-Ebene.

**Für Mutationen (create/update/delete über `extendRepository`):**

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

Deny-Policies werden zuerst ausgewertet und setzen alles andere außer Kraft – ein einzelnes `true` wirft `RLSPolicyViolation`. Validate-Policies (nur Create und Update) müssen alle bestanden werden. Allow-Policies benötigen anschließend mindestens einen Treffer, und `defaultDeny: true` lehnt jede Mutation auf einer Tabelle ab, für die überhaupt keine aktive Allow-Policy existiert. Aktivierungsbedingungen werden einmal pro Prüfung aufgelöst, und eine inaktive Allow-Policy zählt als nicht vorhanden – was unter `defaultDeny` weiterhin zu einer Verweigerung führt.

### Zusammenfassung der Policy-Typen {#policy-type-summary}

| Typ | Operationen | Auswertung | Verhalten |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter** | SELECT + UPDATE/DELETE-Zeilenbereich | `interceptQuery` | Fügt WHERE-Bedingungen hinzu |
| **deny** | Alle Mutationen | Zuerst im Mutation-Guard | Wenn true → wirft Fehler |
| **validate** | create, update | Nach deny | Alle müssen true sein |
| **allow** | Alle Mutationen | Zuletzt | ≥1 muss true sein |
## Repository-Erweiterungen {#repository-extensions}

Wenn Sie RLS mit dem Repository-Muster verwenden, erweitert das Plugin Repositories automatisch um RLS-fähige Methoden.

### withoutRLS {#withoutrls}

Operationen unter Umgehung von RLS ausführen (erfordert einen bestehenden Kontext):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Entspricht:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Prüfen, ob der aktuelle Benutzer eine Operation auf einer Zeile ausführen darf:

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

**Operationen:** `'read'`, `'create'`, `'update'`, `'delete'`

**Rückgabewert:** `true`, wenn der Zugriff erlaubt ist, andernfalls `false`. Wirft niemals eine Ausnahme.

### Bulk-Mutationen {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` setzen dieselben wertbasierten Richtlinien durch wie N Einzelzeilenaufrufe — eine Bulk-Mutation umgeht niemals Richtlinien:

- **bulkCreate** wertet `validate('create')` / `allow('create')` pro Eingabe aus (es findet kein Zeilenabruf statt, daher ist der Vorgang unbegrenzt).
- **bulkUpdate / bulkDelete** rufen die betroffenen Zeilen in EINEM gebündelten SELECT ab (über den gemeinsam genutzten Zeilencache pro Operation, sodass Zeilen, die das Audit-Plugin bereits zur Erfassung alter Werte abgerufen hat, wiederverwendet werden) und werten `allow`/`deny`/`validate` pro Zeile aus. IDs, die auf keine Zeile passen, werden – genau wie bei Einzelzeilenaufrufen – der Not-Found-Behandlung der Basismethode überlassen.
- Tabellen, deren Richtlinien für die Operation **nur Filter** (und kein Standardverbot) sind, überspringen den Abruf vollständig — `filter()`-Richtlinien werden bei `SELECT`-, `UPDATE`- und `DELETE`-Anweisungen bereits direkt in SQL durchgesetzt.

Die zeilenweise Auswertung ist durch `maxBulkRowChecks` (Standard `1000`) begrenzt. Ein größerer Batch wirft `RLSPolicyEvaluationError`, anstatt stillschweigend herabgestuft zu werden:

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

:::caution{title="Bulk-Methoden für Soft-Delete"}
Die eigenen Methoden des Soft-Delete-Plugins (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) werden auf
SQL-Ebene durch `filter()`-Richtlinien eingegrenzt, aber wertbasierte
`allow`/`deny`-Richtlinien laufen für sie NICHT (das Soft-Delete-Plugin erweitert
Repositories nach RLS, sodass RLS keine Methoden umschließen kann, die noch nicht
existieren). Formulieren Sie Soft-Delete-Zugriffsregeln als `filter()`-Richtlinien
oder sichern Sie diese Aufrufe mit `canAccess()` ab.
:::

Wie die Einzelzeilen-Wrapper folgen auch Bulk-Prüfungen dem Check-then-Act-Prinzip: Führen Sie sie innerhalb einer Transaktion aus, wenn gleichzeitige Schreibvorgänge die Zeileneigentümerschaft zwischen Prüfung und Mutation ändern könnten (TOCTOU).

## Multi-Tenant-Muster {#multi-tenant-patterns}

### Diskriminator-Spalte {#discriminator-column}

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

### Subdomain-Extraktion {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Fehlerbehandlung {#error-handling}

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

### Fehlertypen {#error-types}

Alle RLS-Fehler erben von `RLSError`, das seinerseits von `DatabaseError` aus `@kysera/core` erbt — sodass eine bestehende `instanceof DatabaseError`-Behandlung sie zusammen mit anderen Kysera-Datenbankfehlern abfängt.

**`RLSPolicyViolation`**

- Wird geworfen, wenn der Zugriff legitimerweise durch eine Richtlinie verweigert wird
- Der Benutzer hat keine Berechtigung für die Operation
- Enthält `operation`, `table`, `reason` und optional `policyName` (keine Benutzerinformationen)
- Sollte zu einer 403-Antwort führen

**`RLSPolicyEvaluationError`**

- Wird geworfen, wenn eine Richtlinienbedingung während der Auswertung einen Fehler wirft
- Deutet auf einen Fehler im Richtliniencode selbst hin
- Bewahrt den ursprünglichen Stack-Trace für das Debugging
- Sollte zu einer 500-Antwort und einer genaueren Untersuchung führen

**Beispiel:**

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

- Wird geworfen, wenn der RLS-Kontext fehlt
- Die Operation erfordert eine Authentifizierung, aber es wurde kein Kontext gesetzt
- Standardmeldung: `"No RLS context found. Ensure code runs within withRLSContext()"` (eine benutzerdefinierte Meldung kann übergeben werden)
- Sollte zu einer 401-Antwort führen

## Unterstützung für das DAL-Muster {#dal-pattern-support}

Die RLS-Filterung funktioniert automatisch mit dem DAL-Muster über die Query-Interception von `@kysera/executor`.

### Verwendung mit DAL {#usage-with-dal}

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

### Was mit DAL funktioniert {#what-works-with-dal}

| Funktion                              | Funktioniert im DAL? | Hinweise                                         |
| ------------------------------------- | -------------------- | ------------------------------------------------ |
| `rlsContext.runAsync()`               | ✅ Ja                | Kontextverwaltung                                |
| `rlsContext.getContextOrNull()`       | ✅ Ja                | Kontextzugriff                                   |
| `rlsContext.asSystemAsync()`          | ✅ Ja                | System-Bypass                                    |
| **Automatische SELECT-Filterung**     | ✅ **Ja**            | Über `interceptQuery`                            |
| **UPDATE/DELETE-Zeilenbereichsfilter**| ✅ **Ja**            | Filterprädikate werden an WHERE angehängt        |
| Wertbasierte Mutationsvalidierung     | ❌ Nein              | Nur Repository (`extendRepository`)              |
| INSERT-Richtlinienprüfungen           | ❌ Nein              | Kein WHERE zum Eingrenzen — Repository verwenden |
| `repo.withoutRLS()`                   | ❌ Nein              | Nur Repository-Methode                           |
| `repo.canAccess()`                    | ❌ Nein              | Nur Repository-Methode                           |

:::warning{title="INSERT über DAL wird nicht durch Richtlinien geprüft"}
Eine INSERT-Anweisung hat keine WHERE-Klausel, die RLS eingrenzen könnte, und die
Interception auf Builder-Ebene sieht die später an `.values()` übergebenen Werte
nicht. Leiten Sie Inserts über Repositories (wo `allow`/`validate`/`deny`-Richtlinien
ausgeführt werden) oder ergänzen Sie datenbanknatives RLS als Absicherung.
:::

### Filter- vs. Validierungsrichtlinien {#filter-vs-validation-policies}

- **Filterrichtlinien** (`filter()`) funktionieren sowohl **im Repository als auch im DAL** — angewendet über `interceptQuery()` auf SELECT **und seit v0.9 auf den Zeilenbereich von UPDATE/DELETE**
- **Validierungsrichtlinien** (`allow()`, `deny()`, `validate()`) funktionieren **nur im Repository** — angewendet über `extendRepository()`

Einen umfassenden Vergleich finden Sie im [Leitfaden: Repository vs. DAL](/de/docs/guides/dal-vs-repository).

## Funktionsweise von RLS {#how-rls-works}

Das RLS-Plugin implementiert Row-Level Security auf der **Anwendungsschicht** mithilfe von `@kysera/executor` für Abfragetransformationen:

### Architektur {#architecture}

1. **createORM** oder **createExecutor** erstellt einen Plugin-fähigen Executor
2. Der Executor umschließt Kysely mit einem Proxy, der Abfragemethoden abfängt
3. Der `interceptQuery`-Hook des RLS-Plugins wird für jede Abfrageoperation aufgerufen
4. Bei SELECT-Abfragen fügen Filterrichtlinien WHERE-Bedingungen hinzu
5. Bei UPDATE/DELETE-Anweisungen werden Filterprädikate in `interceptQuery` an die WHERE-Klausel angehängt (v0.9), sodass Mutationen nur Zeilen berühren können, die der Kontext sehen darf
6. Wertbasierte Mutationsrichtlinien (`allow`/`deny`/`validate`) bleiben auf das Repository beschränkt und werden in `extendRepository` angewendet
7. **Funktioniert sowohl mit dem Repository- als auch mit dem DAL-Muster** über eine einheitliche Plugin-Schnittstelle

### Query-Interception {#query-interception}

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

**Abgefangene Operationen:**

- `selectFrom` → Automatische Filterung über `interceptQuery` (funktioniert sowohl im Repository als auch im DAL)
- `insertInto` → Kontext verfügbar; wertbasierte Richtlinienprüfungen laufen in `extendRepository` (nur Repository)
- `updateTable` → Filterprädikate werden in `interceptQuery` an WHERE angehängt (v0.9); wertbasierte allow/validate-Richtlinien bleiben auf das Repository beschränkt
- `deleteFrom` → Filterprädikate werden in `interceptQuery` an WHERE angehängt (v0.9); wertbasierte allow/validate-Richtlinien bleiben auf das Repository beschränkt

### getRawDb() für interne Abfragen {#getrawdb-for-internal-queries}

Wenn RLS-Richtlinien implementiert werden, die bestehende Zeilen abrufen müssen (z. B. für die Update-/Delete-Validierung), verwendet das Plugin `getRawDb()` aus `@kysera/executor`, um die RLS-Filterung zu umgehen und unendliche Rekursion zu verhindern:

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

Dadurch wird sichergestellt, dass interne Abfragen zur Richtlinienauswertung nicht selbst eine RLS-Filterung auslösen.

:::tip{title="Natives PostgreSQL-RLS"}
Für die Durchsetzung auf Datenbankebene — als Defense-in-Depth oder zur Abdeckung von Codepfaden, die den Executor vollständig umgehen — kombinieren Sie dieses Plugin mit dem nativen RLS von PostgreSQL. Sie müssen `CREATE POLICY`-SQL nicht von Hand schreiben: Der [Subpath `@kysera/rls/native`](#database-native-rls-kyserarlsnative) generiert die Anweisungen aus demselben Schema und synchronisiert den RLS-Kontext mit `current_setting()`-Werten.
:::

## Best Practices {#best-practices}

### 1. Kontext immer mit Zeitstempel setzen {#1-always-set-context-with-timestamp}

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

### 2. Systemkontext sparsam verwenden {#2-use-system-context-sparingly}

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

### 3. Kontextanforderungen validieren {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` akzeptiert `{ auth, request?, meta? }`, validiert den Auth-Kontext und setzt `timestamp` für Sie:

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

### 4. Richtlinien gründlich testen {#4-test-policies-thoroughly}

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

### 5. Benannte Richtlinien für das Debugging verwenden {#5-use-named-policies-for-debugging}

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

Benannte Richtlinien liefern aussagekräftigere Fehlermeldungen und Audit-Logs.

## Vollständige Anwendungsbeispiele {#complete-usage-examples}

### Mandantenfähige SaaS-Anwendung {#multi-tenant-saas-application}

Erstellen Sie den Service einmalig. Authentifizieren Sie den Aufrufer auf dem Server, bevor Sie für jeden Request einen Principal konstruieren. Übergeben Sie nur die validierte Post-ID und den Titel an `rename` und halten Sie Autor und Mandant aus der Request-Payload heraus. Übersetzen Sie `RLSPolicyViolation` in der HTTP-Schicht in eine Forbidden-Antwort.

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

### Rollenbasierte Zugriffskontrolle (RBAC) {#role-based-access-control-rbac}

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

### Verwendung mit dem DAL-Muster {#using-with-dal-pattern}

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

### CQRS-lite-Muster (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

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
## Migration von v0.7 {#migration-from-v07}

### Breaking Change: Standardwert für `requireContext` {#breaking-change-requirecontext-default}

**Was sich geändert hat:**
- v0.7.x: `requireContext` ist standardmäßig `false` (permissiv)
- v0.8.0+: `requireContext` ist standardmäßig `true` (standardmäßig sicher)

**Warum es sich geändert hat:**
Der vorherige Standardwert erlaubte Abfragen ohne RLS-Kontext, was in Multi-Tenant-Anwendungen zu versehentlichen Datenlecks führen konnte. Der neue Standardwert stellt sicher, dass alle Abfragen über einen ordnungsgemäßen Kontext verfügen.

**Migrationsstrategien:**

#### Strategie 1: RLS-Kontext überall hinzufügen (Empfohlen) {#strategy-1-add-rls-context-everywhere-recommended}

Aktualisieren Sie Ihre Anwendung so, dass sie immer einen RLS-Kontext bereitstellt:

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

**Vorteile:** Höchste Sicherheit, expliziter Kontext, erkennt fehlenden Kontext zur Laufzeit
**Nachteile:** Erfordert Codeänderungen in der gesamten Anwendung

#### Strategie 2: Systemkontext für Hintergrundjobs verwenden {#strategy-2-use-system-context-for-background-jobs}

Behalten Sie die sicheren Standardwerte bei, aber verwenden Sie den Systemkontext für privilegierte Operationen:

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

**Vorteile:** Standardmäßig sicher, explizite Absicht für privilegierten Zugriff
**Nachteile:** Erfordert das Umschließen von Hintergrundjobs mit einem Systemkontext

#### Strategie 3: Sichere Standardwerte deaktivieren (Nicht empfohlen) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Stellen Sie das alte Verhalten wieder her, indem Sie `requireContext: false` explizit setzen:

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

**Vorteile:** Keine Codeänderungen erforderlich
**Nachteile:** Nicht sicher, kann zu Datenlecks führen, verfehlt den Zweck von RLS

**Verwenden Sie dies nur als vorübergehende Maßnahme während der Migration und wechseln Sie anschließend zu Strategie 1 oder 2.**

### Breaking Change: `skipTables` entfernt {#breaking-change-skiptables-removed}

**Was sich in v0.8.0 geändert hat:**
- Die veraltete Option `skipTables` wurde entfernt
- Verwenden Sie stattdessen `excludeTables` zum Ausschließen von Tabellen

**Migration:**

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

**Migrations-Checkliste:**

1. Suchen Sie in Ihrer Codebasis nach `skipTables`
2. Ersetzen Sie alle Vorkommen durch `excludeTables`
3. Testen Sie, ob ausgeschlossene Tabellen RLS weiterhin umgehen

### Ihre Migration testen {#testing-your-migration}

Testen Sie nach dem Upgrade auf v0.8.0 die folgenden Szenarien:

**1. Benutzerabfragen erfordern einen Kontext**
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

**2. Systemkontext umgeht RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Ausgeschlossene Tabellen umgehen RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. Benutzerkontext filtert korrekt**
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
## Erweiterte Funktionen {#advanced-features}

Das RLS-Plugin bietet Funktionen auf Enterprise-Niveau für komplexe Autorisierungsszenarien. Die folgenden Abschnitte decken die wichtigste API-Oberfläche ab; den vollständigen Satz an Hilfstypen und Utilities finden Sie im Index-Export des Pakets.

### Kontext-Resolver {#context-resolvers}

Rufen Sie asynchrone Daten (wie Organisationsmitgliedschaften) vor der Policy-Auswertung vorab ab und cachen Sie diese. So bleiben Policies synchron und schnell.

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

`cacheKey` kann `undefined` zurückgeben, um das Caching für einen bestimmten Kontext zu deaktivieren; `cacheTtl` wird in Sekunden angegeben (Standard: 300).

### Zugriffskontrolle auf Feldebene {#field-level-access-control}

Steuern Sie den Zugriff auf einzelne Spalten inklusive Unterstützung für Maskierung.

:::caution{title="Eigenständige API"}
Die Zugriffskontrolle auf Feldebene ist **nicht in `rlsPlugin()` integriert** —
Abfragen maskieren Spalten nicht automatisch. Erstellen Sie die Registry und den
Processor selbst und rufen Sie `maskRows()` manuell auf Abfrageergebnissen auf.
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

Die Konfiguration pro Feld lautet `{ read?, write?, maskedValue?, omitWhenHidden? }` (Bedingungen können asynchron sein); die Konfiguration pro Tabelle unterstützt `default: 'allow' | 'deny'` für nicht konfigurierte Felder sowie `skipFor` für Rollen zur Umgehung.

**Processor-Methoden** (der Kontext stammt immer aus AsyncLocalStorage und wird nie als Parameter übergeben):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (oder ein Array davon)
- `validateWrite(table, data, existingRow?)` — wirft `RLSPolicyViolation`, wenn ein Feld in `data` nicht beschreibbar ist
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — entfernt nicht beschreibbare Felder, anstatt einen Fehler zu werfen
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

Die Registry stellt `canReadField(table, field, ctx)` und `canWriteField(table, field, ctx)` bereit — beide sind asynchron, erwarten einen `PolicyEvaluationContext` und geben `Promise<boolean>` zurück — sowie `getFieldConfig`, `getTableConfig`, `getConfiguredFields` und `clear()`.

**Vordefinierte Muster:**

- `ownerOnly(ownerField = 'id')` - Nur der Eigentümer der Zeile darf lesen/schreiben
- `ownerOrRoles(roles, ownerField = 'id')` - Eigentümer oder eine der aufgeführten Rollen
- `rolesOnly(roles)` - Nur angegebene Rollen
- `readOnly(readCondition?)` - Lesbar (optional über eine Bedingung gesteuert), niemals beschreibbar
- `neverAccessible()` - Niemals les- oder beschreibbar (Feld wird in den Ergebnissen weggelassen)
- `maskedField(maskFn, readCondition)` - Wendet `maskFn(value)` an, sofern die Lesebedingung nicht erfüllt ist
- `publicReadRestrictedWrite(writeCondition)` - Alle dürfen lesen, die Bedingung steuert Schreibzugriffe

### Beziehungsbasierte Zugriffskontrolle (ReBAC) {#relationship-based-access-control-rebac}

Definieren Sie Zugriffsrechte basierend auf Beziehungen mithilfe von EXISTS-Unterabfragen.

:::caution{title="Eigenständige API"}
ReBAC ist **nicht in `rlsPlugin()` integriert** — Beziehungs-Policies werden
nicht auf abgefangene Abfragen angewendet. Erstellen Sie die Registry und den
Transformer selbst und führen Sie Abfragen manuell durch `transform()` aus.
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

`transform(qb, table, operation = 'read')` wendet jede passende Beziehungs-Policy auf den Query Builder an. Für das Debugging oder die manuelle SQL-Erstellung gibt `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` das rohe `{ sql, params }` für die EXISTS-Bedingung einer Policy zurück.

`allowRelation(operation, relationshipPath, endCondition, options?)` und `denyRelation(...)` akzeptieren die Endbedingung entweder als einfaches Objekt oder als Funktion `(ctx) => Record<string, unknown>` — es gibt keinen eigenen Endbedingungstyp — sowie optional `{ name?, priority? }`. Deny-Policies haben standardmäßig die Priorität 100 und generieren `NOT EXISTS`.

### Policy-Komposition {#policy-composition}

Erstellen Sie wiederverwendbare Policy-Vorlagen.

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

**Vorgefertigte Vorlagen** (jede gibt eine `ReusablePolicy` zurück, deren `policies`-Array in das Schema eingebunden wird):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — filtert Lesezugriffe nach `tenantColumn` (Standard: `'tenant_id'`); mit `validateOnMutation: true` (Standard) wird außerdem validiert, dass beim Erstellen der Mandant des Aufrufers gesetzt wird und Aktualisierungen diesen nicht verändern
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — erlaubt `ownerOperations` (Standard: `['read', 'update', 'delete']`), wenn `ownerColumn` der Zeile (Standard: `'owner_id'`) mit dem Aufrufer übereinstimmt; `canDelete: false` (Standard: `true`) fügt eine explizite Löschverweigerung hinzu
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — mit `filterOnRead: true` (Standard) werden Lesezugriffe auf Zeilen gefiltert, bei denen `deletedColumn` (Standard: `'deleted_at'`) null ist; `preventHardDelete: true` (Standard) verweigert Löschvorgänge
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — erlaubt öffentliche Lesezugriffe für `publicStatuses` und verweigert Aktualisierungen/Löschungen außerhalb von `editableStatuses`/`deletableStatuses` für `statusColumn` (Standard: `'status'`)
- `createAdminPolicy(roles: string[])` — erlaubt alle Operationen für die angegebenen Rollen

**Eigene Vorlagen erstellen:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — verpackt rohe Policy-Definitionen in eine benannte `ReusablePolicy`
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — mehrere Policy-Typen in einem Aufruf; `allow`/`deny` erwarten nach Operationen aufgeschlüsselte Bedingungs-Maps und `validate` erwartet `{ create?, update? }`

**Kombinieren und Anpassen:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — verkettet die Policies mehrerer Vorlagen unter einem neuen Namen
- `extendPolicy(base, additional: PolicyDefinition[])` — hängt Policies an eine Vorlage an
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — ersetzt die Policies einer Vorlage anhand ihres `name`

### Audit-Trail {#audit-trail}

Protokollieren Sie alle Policy-Entscheidungen mit Pufferung und Sampling.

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

### Policy-Tests {#policy-testing}

Testen Sie Policies mit Unit-Tests ohne Datenbank.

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

### Bedingte Policy-Aktivierung {#conditional-policy-activation}

Hängen Sie Aktivierungsbedingungen an Policies an, um ein umgebungs-, Feature-Flag- oder zeitgesteuertes Verhalten umzusetzen.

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

Jeder Helper umschließt die von `policyFn` zurückgegebene Policy und setzt deren `activationCondition` — dasselbe Feld, das die Builder direkt über `options.condition` akzeptieren:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Aktivierungsbedingungen erhalten einen `PolicyActivationContext`, einen eigenständigen Typ (er erweitert **nicht** `PolicyEvaluationContext`):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` wertet Aktivierungsbedingungen zum Durchsetzungszeitpunkt bei jedem Aufruf aus, bei dem Policies aufgelöst werden. Eine Policy, deren Bedingung `false` zurückgibt, wird für diesen Aufruf als **nicht vorhanden** behandelt: Eine nicht vorhandene `allow`-Policy unter `defaultDeny` verweigert weiterhin den Zugriff, während eine nicht vorhandene `deny`-/`filter`-/`validate`-Policy einfach nicht einschränkt.

Der Aktivierungskontext wird pro Aufruf aus folgenden Quellen zusammengestellt:

- `environment` — die Plugin-Option `activation.environment`, mit Fallback auf die Umgebungsvariable `NODE_ENV`
- `features` — die Plugin-Option `activation.features` (Feature-Flags haben keinen Umgebungs-Fallback)
- `timestamp` — die aktuelle Zeit zum Zeitpunkt der Abfrage bzw. Mutation (sodass `whenTimeRange`-Bedingungen der Systemuhr folgen, nicht der Erstellungszeit des Kontexts)
- `auth` / `meta` — der aktive RLS-Kontext; `meta` führt die statische Option `activation.meta` des Plugins mit dem pro Request übergebenen `meta` des Kontexts zusammen (bei Konflikten hat der Kontext Vorrang)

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

:::info{title="Nur synchron, im Fehlerfall aktiv (Fail-Active)"}
Aktivierungsbedingungen müssen **synchron** sein — sie werden während der Abfragetransformation ausgeführt. Asynchrone Bedingungen werden bei der Plugin-Initialisierung mit `RLSSchemaError` abgelehnt (oder bei der ersten Verwendung, falls eine nicht als `async` deklarierte Funktion ein Promise zurückgibt). Eine Bedingung, die einen **Fehler wirft**, schlägt sicher fehl (Fail-Closed): Die Policy wird als **aktiv** behandelt — die restriktivste Auslegung, damit eine fehlerhafte Bedingung niemals stillschweigend den Zugriff ausweitet — und der Fehler wird über den Plugin-Logger protokolliert. Lösen Sie asynchrone Eingaben (Flag-Dienste, Config-Stores) auf, bevor Sie die Policy definieren, und binden Sie das Ergebnis per Closure ein.
:::

### Datenbank-natives RLS (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

Der Subpath `@kysera/rls/native` generiert PostgreSQL-natives RLS aus demselben Schema, sodass die Datenbank die Isolation selbst bei Verbindungen durchsetzt, die den Executor umgehen:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` gibt `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` sowie `CREATE POLICY`-Anweisungen aus; `generateDropStatements(schema, options?)` erzeugt den Rückbau. Nur `allow`-/`deny`-Policies, die `using`- / `withCheck`-SQL enthalten, werden übersetzt (`deny` wird zu `AS RESTRICTIVE`, `role` wird zur `TO`-Klausel) — `filter`-/`validate`-Policies verbleiben auf Anwendungsseite. Optionen: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` verpackt den Generator in ein vollständiges Up-/Down-Migrationsskript.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — setzt `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` und `app.is_system` über `set_config(..., true)` (auf Transaktionsebene), sodass native Policies sie mit `current_setting()` auslesen können.
- `clearPostgresContext(db)` — setzt diese Einstellungen zurück.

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

## Siehe auch {#see-also}

- [Plugin-Übersicht](/de/docs/plugins/overview)
- [Leitfaden zur Plugin-Erstellung](/de/docs/plugins/authoring-guide)
- [@kysera/rls API-Referenz](/de/docs/api/rls)
- [@kysera/executor API-Referenz](/de/docs/api/executor)
- [@kysera/dal API-Referenz](/de/docs/api/dal)
- [Leitfaden: Repository vs. DAL](/de/docs/guides/dal-vs-repository)
