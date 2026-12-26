---
title: "Sicurezza a livello di riga (Row-Level Security)"
description: "Plugin di sicurezza a livello di riga per applicazioni multi-tenant"
slug: "/it/docs/plugins/rls"
locale: "it"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Plugin Row-Level Security (RLS) {#row-level-security-rls-plugin}

Implementa policy di autorizzazione dichiarative per applicazioni multi-tenant con trasformazione automatica delle query utilizzando AsyncLocalStorage per la propagazione del contesto.

Il plugin RLS utilizza l'interfaccia unificata Plugin di `@kysera/executor` e funziona sia con il pattern **Repository** che con il pattern **DAL** tramite l'intercettazione delle query.

:::caution{title="Modifica incompatibile nella v0.8.0"}
**SICUREZZA: `requireContext` ora ha come valore predefinito `true` (sicuro per impostazione predefinita)**

A partire dalla v0.8.0, il plugin RLS richiede un contesto RLS per impostazione predefinita. Se stai aggiornando da una versione precedente e la tua applicazione consente query senza contesto RLS (ad es., job in background, operazioni di sistema), devi configurare esplicitamente il plugin:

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

**Questa modifica previene perdite accidentali di dati garantendo che tutte le query dispongano di un contesto RLS appropriato.**

Consulta [Migrazione dalla v0.7](#migration-from-v07) per i dettagli.
:::


## Installazione {#installation}

```bash
npm install @kysera/rls
```

`kysely` e `@kysera/executor` sono peer dependency **obbligatorie**. `@kysera/repository` è una peer dependency opzionale — installala quando utilizzi il pattern Repository (`createORM`), che abilita i controlli delle policy a livello di valore e le estensioni del repository descritti di seguito. `zod` è opzionale ed è necessario solo per il subpath di validazione `@kysera/rls/schema`.

## Utilizzo base {#basic-usage}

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

## Configurazione {#configuration}

### Opzioni del plugin {#plugin-options}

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

Per validare queste opzioni a runtime, il subpath opzionale `@kysera/rls/schema` (richiede `zod`) esporta `RLSPluginOptionsSchema` insieme ai relativi tipi `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`.

### Configurazione della sicurezza (v0.8.0+) {#security-configuration-v080}

Il plugin RLS offre diverse modalità di sicurezza per bilanciare protezione e flessibilità:

#### Modalità sicura (Predefinita - Consigliata) {#secure-mode-default---recommended}

**Configurazione:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Comportamento:**
- **L'assenza di contesto solleva `RLSContextError`** - impedisce l'accesso non filtrato al database
- Garantisce che tutte le query abbiano un contesto utente appropriato
- **Consigliata per applicazioni in produzione**

**Quando usarla:** SaaS multi-tenant, applicazioni rivolte agli utenti, qualsiasi sistema in cui l'isolamento dei dati è critico.

#### Modalità operazioni di sistema {#system-operations-mode}

**Configurazione:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Comportamento:**
- L'assenza di contesto consente l'accesso non filtrato
- Non viene sollevato alcun errore
- **Usare con cautela** - può esporre dati oltre i confini del tenant

**Quando usarla:** Job in background, attività di manutenzione di sistema, migrazioni di dati, cron job che non dispongono di un contesto utente.

**Alternativa migliore:** Usa invece il contesto di sistema:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Modalità difensiva {#defensive-mode}

**Configurazione:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Comportamento:**
- L'assenza di contesto registra un avviso e **restituisce risultati vuoti** — le letture tornano vuote e le operazioni UPDATE/DELETE vengono ristrette in modo da non corrispondere ad alcuna riga
- Sicura, ma non solleva errori
- Utile durante la migrazione a RLS

**Quando usarla:** Transizione di applicazioni legacy a RLS, percorsi di codice misti con rollout graduale.

#### Matrice di sicurezza {#security-matrix}

| requireContext | allowUnfilteredQueries | Comportamento in assenza di contesto | Caso d'uso |
|----------------|------------------------|-----------------------------------------------|-----------------------------|
| `true` (predefinito) | N/D | **Solleva `RLSContextError`** (sicuro) | App in produzione (predefinito) |
| `false` | `false` (predefinito) | **Restituisce risultati vuoti; UPDATE/DELETE non corrispondono ad alcuna riga** (sicuro) | Migrazione RLS, modalità difensiva |
| `false` | `true` | **Consente l'accesso non filtrato** (⚠️ non sicuro) | Job in background, migrazioni |

:::danger{title="Avviso di sicurezza"}
Usa `allowUnfilteredQueries: true` solo se:
1. Comprendi le implicazioni di sicurezza
2. Disponi di altri controlli di sicurezza attivi (ad es., isolamento di rete)
3. Esegui job in background o operazioni di sistema senza contesto utente
4. Non puoi utilizzare `rlsContext.asSystemAsync()` per il bypass esplicito

**Questa impostazione può esporre dati sensibili oltre i confini del tenant. Quando possibile, usa invece il contesto di sistema.**
:::

#### Esempi {#examples}

**Applicazione SaaS in produzione:**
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

**Job in background (Opzione 1 - Consigliata):**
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

**Job in background (Opzione 2 - Meno sicura):**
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

### Opzioni dello schema della tabella {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Ogni elemento di `policies` è una `PolicyDefinition` — una singola interfaccia condivisa da tutti i tipi di policy (non esistono interfacce specifiche per tipo):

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

Raramente si scrivono a mano — i [builder di policy](#policy-builders) descritti di seguito le restituiscono.

### Confronto tra le opzioni di bypass {#bypass-options-comparison}

**Bypass a livello di plugin** (`excludeTables`, `bypassRoles`):

- Si applica globalmente a **tutte le tabelle**
- Impostato al momento dell'inizializzazione del plugin
- Utile per escludere tabelle di sistema o ruoli di super-amministratore

**Bypass a livello di tabella** (`skipFor`):

- Si applica solo a una **tabella specifica**
- Impostato nella definizione dello schema della tabella
- Utile per l'accesso amministrativo specifico di una tabella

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

## Builder di policy {#policy-builders}

Tutti e quattro i builder accettano un argomento finale opzionale `options?: PolicyOptions` e restituiscono una `ConditionalPolicyDefinition` (una `PolicyDefinition` che può inoltre contenere una condizione di attivazione):

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Concede il permesso in base a una condizione. Restituisce `true` per consentire l'accesso, `false` per negarlo.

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

**Operazioni:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'`, oppure un array di operazioni.

### deny {#deny}

Nega esplicitamente l'accesso. Ha la precedenza sulle policy allow. Restituisce `true` per negare l'accesso.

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

**Priorità:** Le policy deny hanno una priorità predefinita di `100` (superiore alle policy allow).

### filter {#filter}

Aggiunge condizioni WHERE alle query. Restituisce un oggetto con coppie colonna-valore. I predicati di filtro vengono applicati alle query SELECT **e all'ambito delle righe delle istruzioni UPDATE e DELETE** — il registro delle policy ignora l'operazione dichiarata quando raccoglie i filtri, quindi un `filter('read', ...)` restringe anche le righe che un'operazione UPDATE o DELETE può modificare.

:::warning{title="Solo sincrono"}
**Le condizioni di filtro devono essere funzioni sincrone.** Le policy di filtro asincrone non sono supportate perché i filtri vengono applicati direttamente ai query builder al momento della costruzione della query. Usa le policy `allow()` o `validate()` se hai bisogno di operazioni asincrone.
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

**Operazioni:** Solo `'read'` o `'all'` (che diventa `'read'`).

**Valori delle condizioni:** i valori semplici vengono compilati in confronti `=` e `null` in `IS NULL`. Passa direttamente un array per ottenere una clausola SQL `IN` — un array vuoto produce una condizione impossibile, quindi la query non restituisce alcuna riga. Una condizione il cui valore è `undefined` non corrisponde ad alcuna riga. Ometti esplicitamente una chiave quando una policy consente deliberatamente un ambito più ampio. Restituire `{}` non aggiunge alcuna restrizione da quel filtro.

### validate {#validate}

Valida i dati di input prima delle operazioni di creazione/aggiornamento. Restituisce `true` se i dati sono validi, `false` altrimenti.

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

**Operazioni:** `'create'`, `'update'` o `'all'` (si espande sia a create che a update).

## Definizione dello schema {#schema-definition}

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

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` valida lo schema e lo restituisce; le chiavi delle tabelle sono vincolate dal sistema di tipi alle tabelle di `DB`. Ogni tabella elencata deve fornire `policies` come **array** — qualsiasi altro valore (ad es. `public_content: {}`) solleva `RLSSchemaError`. Neanche un array vuoto `policies: []` da solo garantisce l'accesso completo: con il valore predefinito `defaultDeny: true`, le mutazioni su quella tabella vengono negate perché nessuna policy allow può mai corrispondere. L'accesso completo e non filtrato si esprime omettendo la tabella dallo schema (o tramite `excludeTables`), oppure — per mantenere la tabella elencata esplicitamente — `{ policies: [], defaultDeny: false }`, che non applica filtri e consente tutte le mutazioni.

## Gestione del contesto {#context-management}

RLS utilizza `AsyncLocalStorage` di Node.js per propagare automaticamente il contesto attraverso le operazioni asincrone senza passare manualmente i parametri.

### Impostazione del contesto {#setting-context}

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

### Struttura del contesto RLS {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Struttura del contesto di autenticazione {#auth-context-structure}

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

### Metodi helper del contesto {#context-helper-methods}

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

### Contesto di sistema (Bypass RLS) {#system-context-bypass-rls}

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

**Nota:** `asSystem()` e `asSystemAsync()` richiedono un contesto RLS esistente e sollevano `RLSContextError` se non ne esiste alcuno.

## Valutazione delle policy {#policy-evaluation}

### Contesto disponibile nelle policy {#context-available-in-policies}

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

### Flusso di valutazione delle policy {#policy-evaluation-flow}

All'inizializzazione il plugin compila lo schema in una `PolicyRegistry` (esportata anche per utilizzi avanzati), che raggruppa le policy di ciascuna tabella in allow, deny, filter e validate. Le policy vengono poi valutate in modo diverso a seconda del tipo di operazione:

**Per istruzioni SELECT, UPDATE e DELETE (`interceptQuery`):**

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

Il percorso delle query applica solo le policy **filter**. I filtri provengono da `registry.getFilters(table)` con i gate di attivazione già risolti — un filtro condizionale che risulta inattivo per il contesto corrente viene trattato come assente. Il risultato `getConditions(ctx)` di ogni filtro attivo (ad es. `{ tenant_id: 1, status: 'active' }`) viene combinato in AND nella clausola `WHERE` dell'istruzione: per SELECT questo delimita le letture, mentre per UPDATE/DELETE (v0.9+) gli stessi predicati rendono irraggiungibili le righe al di fuori dell'ambito del chiamante attraverso qualsiasi percorso, incluso il DAL. INSERT non ha una clausola `WHERE` da restringere — i suoi controlli a livello di valore vengono eseguiti nella guardia del repository qui sotto. In assenza di contesto il plugin solleva `RLSContextError` (impostazione predefinita `requireContext: true`) oppure, con `requireContext: false` e senza `allowUnfilteredQueries`, aggiunge un predicato impossibile affinché l'istruzione non corrisponda ad alcuna riga. I ruoli `skipFor` per singola tabella bypassano il trasformatore nello stesso modo in cui lo fanno i `bypassRoles` a livello di plugin.

**Per le mutazioni (create/update/delete tramite `extendRepository`):**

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

Le policy deny vengono valutate per prime e prevalgono su tutto il resto — un singolo `true` solleva `RLSPolicyViolation`. Tutte le policy validate (solo create e update) devono essere superate. Le policy allow richiedono poi almeno una corrispondenza, e `defaultDeny: true` rifiuta ogni mutazione su una tabella priva di qualsiasi policy allow attiva. I gate di attivazione vengono risolti una sola volta per controllo, e una policy allow inattiva conta come assente — il che, con `defaultDeny`, comporta comunque il rifiuto.

### Riepilogo dei tipi di policy {#policy-type-summary}

| Tipo         | Operazioni     | Valutazione             | Comportamento         |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter**   | SELECT + ambito righe UPDATE/DELETE | `interceptQuery`        | Aggiunge condizioni WHERE |
| **deny**     | Tutte le mutazioni | Prima nella guardia delle mutazioni | Se true → solleva eccezione |
| **validate** | create, update | Dopo deny               | Tutte devono essere true |
| **allow**    | Tutte le mutazioni | Per ultima              | ≥1 deve essere true   |
## Estensioni dei Repository {#repository-extensions}

Quando si utilizza RLS con il pattern Repository, il plugin estende automaticamente i repository con metodi compatibili con RLS.

### withoutRLS {#withoutrls}

Esegue operazioni bypassando RLS (richiede un contesto esistente):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Equivalente a:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Verifica se l'utente corrente può eseguire un'operazione su una riga:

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

**Operazioni:** `'read'`, `'create'`, `'update'`, `'delete'`

**Restituisce:** `true` se l'accesso è consentito, `false` altrimenti. Non lancia mai eccezioni.

### Mutazioni massive (Bulk) {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` applicano le stesse policy basate sui valori di N chiamate a riga singola — una mutazione massiva non aggira mai le policy:

- **bulkCreate** valuta `validate('create')` / `allow('create')` per ogni input
  (non comporta alcun recupero di righe, quindi non ha limiti di dimensione).
- **bulkUpdate / bulkDelete** recuperano le righe interessate in UN'UNICA SELECT in batch
  (tramite la cache di righe condivisa per operazione, così le righe già recuperate
  dal plugin di audit per acquisire i valori precedenti vengono riutilizzate) e valutano
  `allow`/`deny`/`validate` per ogni riga. Gli ID che non corrispondono ad alcuna riga vengono gestiti
  dal meccanismo di elemento non trovato del metodo base, esattamente come nelle chiamate a riga singola.
- Le tabelle le cui policy per l'operazione sono **solo di filtro** (e non
  *default-deny*) saltano del tutto il recupero — le policy `filter()` sono già
  applicate in SQL per le istruzioni `SELECT`, `UPDATE` e `DELETE`.

La valutazione per riga è limitata da `maxBulkRowChecks` (predefinito `1000`). Un
batch più grande lancia `RLSPolicyEvaluationError` invece di degradare silenziosamente:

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

:::caution{title="Metodi bulk per soft-delete"}
I metodi propri del plugin soft-delete (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) sono limitati
dalle policy `filter()` a livello SQL, ma le policy `allow`/`deny` basate sui valori
NON vengono eseguite per essi (il plugin soft-delete estende i repository
dopo RLS, quindi RLS non può avvolgere metodi che non esistono ancora). Esprimi
le regole di accesso per il soft-delete come policy `filter()`, oppure proteggi tali chiamate con
`canAccess()`.
:::

Come i wrapper a riga singola, i controlli bulk seguono lo schema check-then-act: eseguili all'interno
di una transazione quando scrittori concorrenti potrebbero modificare la proprietà delle righe tra il
controllo e la mutazione (TOCTOU).

## Pattern Multi-Tenant {#multi-tenant-patterns}

### Colonna discriminatore {#discriminator-column}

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

### Estrazione dal sottodominio {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Gestione degli errori {#error-handling}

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

### Tipi di errore {#error-types}

Tutti gli errori RLS estendono `RLSError`, che a sua volta estende `DatabaseError` di `@kysera/core` — pertanto la gestione esistente tramite `instanceof DatabaseError` li intercetta insieme agli altri errori di database Kysera.

**`RLSPolicyViolation`**

- Lanciato quando l'accesso viene legittimamente negato da una policy
- L'utente non dispone dei permessi per l'operazione
- Include `operation`, `table`, `reason` e opzionalmente `policyName` (nessuna informazione sull'utente)
- Dovrebbe restituire una risposta HTTP 403

**`RLSPolicyEvaluationError`**

- Lanciato quando la condizione di una policy lancia un errore durante la valutazione
- Indica un bug nel codice stesso della policy
- Preserva lo stack trace originale per il debugging
- Dovrebbe restituire una risposta HTTP 500 e richiedere un'indagine

**Esempio:**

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

- Lanciato quando il contesto RLS è mancante
- L'operazione richiede autenticazione ma non è stato impostato alcun contesto
- Messaggio predefinito: `"No RLS context found. Ensure code runs within withRLSContext()"` (è possibile passare un messaggio personalizzato)
- Dovrebbe restituire una risposta HTTP 401

## Supporto al pattern DAL {#dal-pattern-support}

Il filtraggio RLS funziona automaticamente con il pattern DAL tramite l'intercettazione delle query di `@kysera/executor`.

### Utilizzo con DAL {#usage-with-dal}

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

### Cosa funziona con DAL {#what-works-with-dal}

| Funzionalità                              | Funziona in DAL? | Note                                         |
| ----------------------------------------- | ---------------- | -------------------------------------------- |
| `rlsContext.runAsync()`                   | ✅ Sì            | Gestione del contesto                        |
| `rlsContext.getContextOrNull()`           | ✅ Sì            | Accesso al contesto                          |
| `rlsContext.asSystemAsync()`              | ✅ Sì            | Bypass di sistema                            |
| **Filtraggio automatico delle SELECT**    | ✅ **Sì**        | Tramite `interceptQuery`                     |
| **Filtraggio scope righe UPDATE/DELETE**  | ✅ **Sì**        | Predicati di filtro aggiunti a WHERE         |
| Validazione mutazioni a livello di valore | ❌ No            | Solo Repository (`extendRepository`)         |
| Controlli policy INSERT                   | ❌ No            | Nessun WHERE da restringere — usa Repository |
| `repo.withoutRLS()`                       | ❌ No            | Solo metodo Repository                       |
| `repo.canAccess()`                        | ❌ No            | Solo metodo Repository                       |

:::warning{title="Le INSERT tramite DAL non sono verificate dalle policy"}
Un'istruzione INSERT non ha una clausola WHERE che RLS possa restringere e l'intercettazione a livello di builder
non può vedere i valori passati successivamente a `.values()`. Instrada gli inserimenti
attraverso i repository (dove vengono eseguite le policy `allow`/`validate`/`deny`), oppure aggiungi
RLS nativo del database come livello di sicurezza aggiuntivo.
:::

### Policy di filtro vs policy di validazione {#filter-vs-validation-policies}

- **Policy di filtro** (`filter()`) funzionano **sia con Repository che con DAL** — applicate tramite `interceptQuery()`
  alle SELECT **e, a partire dalla v0.9, all'ambito delle righe di UPDATE/DELETE**
- **Policy di validazione** (`allow()`, `deny()`, `validate()`) funzionano **solo con Repository** — applicate tramite `extendRepository()`

Per un confronto completo, consulta la [Guida Repository vs DAL](/it/docs/guides/dal-vs-repository).

## Come funziona RLS {#how-rls-works}

Il plugin RLS implementa la sicurezza a livello di riga (row-level security) al **livello applicativo** utilizzando `@kysera/executor` per le trasformazioni delle query:

### Architettura {#architecture}

1. **createORM** o **createExecutor** crea un executor compatibile con i plugin
2. L'executor avvolge Kysely con un Proxy che intercetta i metodi delle query
3. L'hook `interceptQuery` del plugin RLS viene chiamato per ogni operazione di query
4. Per le query SELECT, le policy di filtro aggiungono condizioni WHERE
5. Per le istruzioni UPDATE/DELETE, i predicati di filtro vengono aggiunti alla clausola WHERE in `interceptQuery` (v0.9), in modo che le mutazioni possano agire solo sulle righe che il contesto è autorizzato a vedere
6. Le policy di mutazione a livello di valore (`allow`/`deny`/`validate`) rimangono esclusive dei Repository, applicate in `extendRepository`
7. **Funziona sia con il pattern Repository che con il pattern DAL** tramite l'interfaccia unificata dei Plugin

### Intercettazione delle query {#query-interception}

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

**Operazioni intercettate:**

- `selectFrom` → Filtraggio automatico tramite `interceptQuery` (funziona sia in Repository che in DAL)
- `insertInto` → Contesto disponibile; i controlli delle policy a livello di valore vengono eseguiti in `extendRepository` (solo Repository)
- `updateTable` → Predicati di filtro aggiunti a WHERE in `interceptQuery` (v0.9); le policy `allow`/`validate` a livello di valore restano esclusive di Repository
- `deleteFrom` → Predicati di filtro aggiunti a WHERE in `interceptQuery` (v0.9); le policy `allow`/`validate` a livello di valore restano esclusive di Repository

### getRawDb() per le query interne {#getrawdb-for-internal-queries}

Quando si implementano policy RLS che necessitano di recuperare le righe esistenti (ad es., per la validazione di update/delete), il plugin utilizza `getRawDb()` da `@kysera/executor` per bypassare il filtraggio RLS ed evitare ricorsioni infinite:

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

Ciò garantisce che le query interne utilizzate per la valutazione delle policy non attivino a loro volta il filtraggio RLS.

:::tip{title="RLS nativo di PostgreSQL"}
Per l'applicazione a livello di database — difesa in profondità o copertura di percorsi di codice che bypassano completamente l'executor — combina questo plugin con l'RLS nativo di PostgreSQL. Non è necessario scrivere manualmente SQL `CREATE POLICY`: il [subpath `@kysera/rls/native`](#database-native-rls-kyserarlsnative) genera le istruzioni dallo stesso schema e sincronizza il contesto RLS con i valori di `current_setting()`.
:::

## Best practice {#best-practices}

### 1. Imposta sempre il contesto con un timestamp {#1-always-set-context-with-timestamp}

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

### 2. Usa il contesto di sistema con parsimonia {#2-use-system-context-sparingly}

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

### 3. Valida i requisiti del contesto {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` accetta `{ auth, request?, meta? }`, valida il contesto di autenticazione e imposta `timestamp` automaticamente:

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

### 4. Testa accuratamente le policy {#4-test-policies-thoroughly}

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

### 5. Usa policy con nome per il debugging {#5-use-named-policies-for-debugging}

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

Le policy con nome forniscono messaggi di errore e log di audit più chiari.

## Esempi completi di utilizzo {#complete-usage-examples}

### Applicazione SaaS Multi-Tenant {#multi-tenant-saas-application}

Crea il servizio una sola volta. Autentica il chiamante sul server prima di costruire un principal per ogni richiesta. Passa solo l'ID del post validato e il titolo a `rename`, mantenendo l'autore e il tenant fuori dal payload della richiesta. Traduci `RLSPolicyViolation` in una risposta forbidden nel livello HTTP.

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

### Controllo degli accessi basato sui ruoli (RBAC) {#role-based-access-control-rbac}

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

### Utilizzo con il pattern DAL {#using-with-dal-pattern}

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
## Migrazione dalla v0.7 {#migration-from-v07}

### Breaking Change: valore predefinito di `requireContext` {#breaking-change-requirecontext-default}

**Cosa è cambiato:**
- v0.7.x: `requireContext` ha come valore predefinito `false` (permissivo)
- v0.8.0+: `requireContext` ha come valore predefinito `true` (sicuro per impostazione predefinita)

**Perché è cambiato:**
Il valore predefinito precedente consentiva query senza contesto RLS, il che poteva causare fughe accidentali di dati nelle applicazioni multi-tenant. Il nuovo valore predefinito garantisce che tutte le query abbiano un contesto adeguato.

**Strategie di migrazione:**

#### Strategia 1: Aggiungere il contesto RLS ovunque (Consigliata) {#strategy-1-add-rls-context-everywhere-recommended}

Aggiorna la tua applicazione per fornire sempre il contesto RLS:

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

**Vantaggi:** massima sicurezza, contesto esplicito, rileva il contesto mancante a runtime
**Svantaggi:** richiede modifiche al codice in tutta l'applicazione

#### Strategia 2: Usare il contesto di sistema per i job in background {#strategy-2-use-system-context-for-background-jobs}

Mantieni le impostazioni predefinite sicure, ma usa il contesto di sistema per le operazioni privilegiate:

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

**Vantaggi:** sicuro per impostazione predefinita, intento esplicito per l'accesso privilegiato
**Svantaggi:** richiede di incapsulare i job in background nel contesto di sistema

#### Strategia 3: Disattivare le impostazioni predefinite sicure (Non consigliata) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Ripristina il comportamento precedente impostando esplicitamente `requireContext: false`:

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

**Vantaggi:** nessuna modifica al codice richiesta
**Svantaggi:** non sicuro, può esporre dati, vanifica lo scopo della RLS

**Usa questa opzione solo come misura temporanea durante la migrazione, poi passa alla Strategia 1 o 2.**

### Breaking Change: rimozione di `skipTables` {#breaking-change-skiptables-removed}

**Cosa è cambiato nella v0.8.0:**
- L'opzione deprecata `skipTables` è stata rimossa
- Usa `excludeTables` al suo posto per escludere le tabelle

**Migrazione:**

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

**Checklist di migrazione:**

1. Cerca `skipTables` nella tua codebase
2. Sostituisci tutte le occorrenze con `excludeTables`
3. Verifica che le tabelle escluse continuino a bypassare la RLS

### Test della migrazione {#testing-your-migration}

Dopo l'aggiornamento alla v0.8.0, testa questi scenari:

**1. Le query utente richiedono un contesto**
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

**2. Il contesto di sistema bypassa la RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Le tabelle escluse bypassano la RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. Il contesto utente filtra correttamente**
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
## Funzionalità avanzate {#advanced-features}

Il plugin RLS include funzionalità di livello enterprise per scenari di autorizzazione complessi. Le sezioni seguenti coprono la superficie principale; consulta l'export dell'indice del pacchetto per l'elenco completo dei tipi helper e delle utility.

### Resolver di contesto {#context-resolvers}

Pre-carica e memorizza nella cache i dati asincroni (come le appartenenze a un'organizzazione) prima della valutazione delle policy. Questo mantiene le policy sincrone e veloci.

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

`cacheKey` può restituire `undefined` per disabilitare la cache per un determinato contesto; `cacheTtl` è espresso in secondi (predefinito 300).

### Controllo degli accessi a livello di campo {#field-level-access-control}

Controlla l'accesso alle singole colonne con supporto per il mascheramento.

:::caution{title="API standalone"}
Il controllo degli accessi a livello di campo **non è collegato a `rlsPlugin()`**: le query non
mascherano automaticamente le colonne. Crea manualmente il registry e il processor e chiama
`maskRows()` sui risultati delle query.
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

La configurazione per campo è `{ read?, write?, maskedValue?, omitWhenHidden? }` (le condizioni possono essere asincrone); la configurazione per tabella supporta `default: 'allow' | 'deny'` per i campi non configurati e `skipFor` per i ruoli di bypass.

**Metodi del processor** (il contesto proviene sempre da AsyncLocalStorage, mai come parametro):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (o un array di questi)
- `validateWrite(table, data, existingRow?)` — lancia `RLSPolicyViolation` se un campo in `data` non è scrivibile
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — rimuove i campi non scrivibili invece di lanciare un'eccezione
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

Il registry espone `canReadField(table, field, ctx)` e `canWriteField(table, field, ctx)` — entrambi asincroni, accettano un `PolicyEvaluationContext` e restituiscono `Promise<boolean>` — oltre a `getFieldConfig`, `getTableConfig`, `getConfiguredFields` e `clear()`.

**Pattern predefiniti:**

- `ownerOnly(ownerField = 'id')` - Solo il proprietario della riga può leggere/scrivere
- `ownerOrRoles(roles, ownerField = 'id')` - Il proprietario o i ruoli elencati
- `rolesOnly(roles)` - Solo i ruoli specificati
- `readOnly(readCondition?)` - Leggibile (opzionalmente vincolato da una condizione), mai scrivibile
- `neverAccessible()` - Mai leggibile né scrivibile (campo omesso dai risultati)
- `maskedField(maskFn, readCondition)` - Applica `maskFn(value)` a meno che la condizione di lettura non sia soddisfatta
- `publicReadRestrictedWrite(writeCondition)` - Chiunque può leggere, la condizione regola le scritture

### Controllo degli accessi basato sulle relazioni (ReBAC) {#relationship-based-access-control-rebac}

Definisci l'accesso in base alle relazioni utilizzando sottoquery EXISTS.

:::caution{title="API standalone"}
ReBAC **non è collegato a `rlsPlugin()`**: le policy basate sulle relazioni non vengono
applicate alle query intercettate. Crea manualmente il registry e il transformer
ed esegui le query attraverso `transform()`.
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

`transform(qb, table, operation = 'read')` applica al query builder ogni policy di relazione corrispondente. Per il debug o la composizione SQL manuale, `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` restituisce `{ sql, params }` grezzi per la condizione EXISTS di una singola policy.

`allowRelation(operation, relationshipPath, endCondition, options?)` e `denyRelation(...)` accettano la condizione finale come oggetto semplice oppure come funzione `(ctx) => Record<string, unknown>` — non esiste un tipo dedicato per la condizione finale — oltre a `{ name?, priority? }` opzionali. Le policy deny hanno priorità predefinita 100 e generano `NOT EXISTS`.

### Composizione delle policy {#policy-composition}

Crea template di policy riutilizzabili.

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

**Template predefiniti** (ciascuno restituisce una `ReusablePolicy` il cui array `policies` si integra nello schema):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — filtra le letture per `tenantColumn` (predefinito `'tenant_id'`); con `validateOnMutation: true` (predefinito) verifica anche che le operazioni di creazione impostino il tenant del chiamante e che gli aggiornamenti non lo modifichino
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — consente `ownerOperations` (predefinito `['read', 'update', 'delete']`) quando `ownerColumn` (predefinito `'owner_id'`) della riga corrisponde al chiamante; `canDelete: false` (predefinito `true`) aggiunge un deny esplicito per l'eliminazione
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — con `filterOnRead: true` (predefinito) filtra le letture alle righe in cui `deletedColumn` (predefinito `'deleted_at'`) è null; `preventHardDelete: true` (predefinito) nega le eliminazioni
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — consente le letture pubbliche per `publicStatuses` e nega gli aggiornamenti/eliminazioni al di fuori di `editableStatuses`/`deletableStatuses` su `statusColumn` (predefinito `'status'`)
- `createAdminPolicy(roles: string[])` — consente tutte le operazioni per i ruoli specificati

**Creazione di template personalizzati:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — racchiude definizioni di policy grezze in una `ReusablePolicy` con nome
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — più tipi di policy in una sola chiamata; `allow`/`deny` accettano mappe di condizioni indicizzate per operazione e `validate` accetta `{ create?, update? }`

**Composizione e adattamento:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — concatena le policy di più template sotto un nuovo nome
- `extendPolicy(base, additional: PolicyDefinition[])` — aggiunge policy in coda a un template
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — sostituisce le policy di un template tramite il loro `name`

### Audit Trail {#audit-trail}

Registra tutte le decisioni delle policy con buffering e campionamento.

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

### Test delle policy {#policy-testing}

Esegui unit test sulle policy senza un database.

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

### Attivazione condizionale delle policy {#conditional-policy-activation}

Associa condizioni di attivazione alle policy per un comportamento basato su ambiente, feature flag o intervalli temporali.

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

Ogni helper avvolge la policy restituita da `policyFn` e ne imposta `activationCondition`, lo stesso campo che i builder accettano direttamente tramite `options.condition`:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Le condizioni di attivazione ricevono un `PolicyActivationContext`, un tipo standalone (**non** estende `PolicyEvaluationContext`):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` valuta le condizioni di attivazione al momento dell'applicazione, ad ogni chiamata in cui le policy vengono risolte. Una policy la cui condizione restituisce `false` viene considerata **assente** per quella chiamata: una `allow` assente con `defaultDeny` continua a negare l'accesso, mentre una `deny`/`filter`/`validate` assente semplicemente non applica vincoli.

Il contesto di attivazione viene assemblato per ogni chiamata da queste fonti:

- `environment` — l'opzione `activation.environment` del plugin, con fallback sulla variabile d'ambiente `NODE_ENV`
- `features` — l'opzione `activation.features` del plugin (i feature flag non hanno fallback su variabili d'ambiente)
- `timestamp` — l'ora corrente al momento della query o mutazione (in modo che i controlli `whenTimeRange` seguano l'orologio di sistema, non l'ora di creazione del contesto)
- `auth` / `meta` — il contesto RLS attivo; `meta` unisce il campo statico `activation.meta` del plugin con il campo `meta` per-richiesta del contesto (in caso di conflitto prevale il contesto)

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

:::info{title="Solo sincrono, fail-active in caso di errore"}
Le condizioni di attivazione devono essere **sincrone**, poiché vengono eseguite durante la trasformazione della query. Le condizioni asincrone vengono rifiutate con `RLSSchemaError` all'inizializzazione del plugin (o al primo utilizzo, se una funzione non `async` restituisce una Promise). Una condizione che **lancia un'eccezione** applica una modalità fail-closed: la policy viene considerata **attiva** — l'interpretazione più restrittiva, in modo che una condizione difettosa non ampli mai silenziosamente l'accesso — e l'errore viene registrato tramite il logger del plugin. Risolvi gli input asincroni (servizi di feature flag, archivi di configurazione) prima di definire la policy e acquisisci il risultato nella closure.
:::

### RLS nativo del database (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

Il subpath `@kysera/rls/native` genera RLS nativo per PostgreSQL dallo stesso schema, in modo che il database applichi l'isolamento anche per le connessioni che aggirano l'executor:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` genera le istruzioni `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` oltre alle istruzioni `CREATE POLICY`; `generateDropStatements(schema, options?)` produce la rimozione. Vengono tradotte solo le policy `allow`/`deny` che includono SQL `using` / `withCheck` (deny diventa `AS RESTRICTIVE`, `role` diventa la clausola `TO`), mentre le policy `filter`/`validate` rimangono lato applicazione. Opzioni: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` racchiude il generatore in uno script di migrazione up/down completo.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — imposta `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` e `app.is_system` tramite `set_config(..., true)` (con ambito transazione), in modo che le policy native possano leggerli con `current_setting()`.
- `clearPostgresContext(db)` — reimposta tali impostazioni.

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

## Vedi anche {#see-also}

- [Panoramica dei plugin](/it/docs/plugins/overview)
- [Guida alla creazione di plugin](/it/docs/plugins/authoring-guide)
- [Riferimento API @kysera/rls](/it/docs/api/rls)
- [Riferimento API @kysera/executor](/it/docs/api/executor)
- [Riferimento API @kysera/dal](/it/docs/api/dal)
- [Guida Repository vs DAL](/it/docs/guides/dal-vs-repository)
