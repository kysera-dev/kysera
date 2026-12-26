---
title: "Zabezpieczenia na poziomie wierszy (RLS)"
description: "Wtyczka zabezpieczeń na poziomie wierszy dla aplikacji multi-tenant"
slug: "/pl/docs/plugins/rls"
locale: "pl"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Wtyczka zabezpieczeń na poziomie wierszy (RLS) {#row-level-security-rls-plugin}

Implementuj deklaratywne polityki autoryzacji dla aplikacji multi-tenant z automatyczną transformacją zapytań przy użyciu `AsyncLocalStorage` do propagacji kontekstu.

Wtyczka RLS korzysta ze zunifikowanego interfejsu wtyczek `@kysera/executor` i współpracuje zarówno ze wzorcem **Repository**, jak i **DAL** poprzez przechwytywanie zapytań.

:::caution{title="Zmiana niezgodna wstecznie w v0.8.0"}
**BEZPIECZEŃSTWO: `requireContext` ma teraz domyślnie wartość `true` (domyślnie bezpieczne)**

Począwszy od wersji v0.8.0, wtyczka RLS domyślnie wymaga kontekstu RLS. Jeśli aktualizujesz wtyczkę z wcześniejszej wersji, a Twoja aplikacja dopuszcza zapytania bez kontekstu RLS (np. zadania w tle, operacje systemowe), musisz jawnie skonfigurować wtyczkę:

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

**Ta zmiana zapobiega przypadkowym wyciekom danych, gwarantując, że wszystkie zapytania mają właściwy kontekst RLS.**

Szczegóły znajdziesz w sekcji [Migracja z v0.7](#migration-from-v07).
:::


## Instalacja {#installation}

```bash
npm install @kysera/rls
```

Pakiety `kysely` oraz `@kysera/executor` są **wymaganymi** zależnościami równorzędnymi (peer dependencies). `@kysera/repository` jest zależnością opcjonalną — zainstaluj ją, jeśli używasz wzorca Repository (`createORM`), co odblokowuje opisane poniżej sprawdzanie polityk na poziomie wartości oraz rozszerzenia repozytoriów. Pakiet `zod` jest opcjonalny i potrzebny wyłącznie dla podścieżki walidacji `@kysera/rls/schema`.

## Podstawowe użycie {#basic-usage}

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

## Konfiguracja {#configuration}

### Opcje wtyczki {#plugin-options}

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

Aby walidować te opcje w czasie wykonywania (runtime), opcjonalna podścieżka `@kysera/rls/schema` (wymaga pakietu `zod`) eksportuje `RLSPluginOptionsSchema` wraz z typami `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`.

### Konfiguracja bezpieczeństwa (v0.8.0+) {#security-configuration-v080}

Wtyczka RLS udostępnia wiele trybów bezpieczeństwa, aby zrównoważyć ochronę i elastyczność:

#### Tryb bezpieczny (domyślny — zalecany) {#secure-mode-default---recommended}

**Konfiguracja:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Zachowanie:**
- **Brak kontekstu zgłasza błąd `RLSContextError`** — zapobiega niefiltrowanemu dostępowi do bazy danych
- Zapewnia, że wszystkie zapytania mają właściwy kontekst użytkownika
- **Zalecany dla aplikacji produkcyjnych**

**Kiedy używać:** aplikacje SaaS typu multi-tenant, aplikacje dla użytkowników końcowych, każdy system, w którym izolacja danych ma kluczowe znaczenie.

#### Tryb operacji systemowych {#system-operations-mode}

**Konfiguracja:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Zachowanie:**
- Brak kontekstu zezwala na niefiltrowany dostęp
- Nie są zgłaszane żadne błędy
- **Używaj ostrożnie** — może ujawniać dane pomiędzy granicami tenantów

**Kiedy używać:** zadania w tle, zadania konserwacji systemu, migracje danych, zadania cron nieposiadające kontekstu użytkownika.

**Lepsza alternatywa:** użyj zamiast tego kontekstu systemowego:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Tryb defensywny {#defensive-mode}

**Konfiguracja:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Zachowanie:**
- Brak kontekstu rejestruje ostrzeżenie i **zwraca puste wyniki** — odczyty zwracają pusty wynik, a instrukcje UPDATE/DELETE są zawężane tak, aby dopasowały zero wierszy
- Bezpieczny, ale nie zgłasza błędów
- Przydatny podczas migracji do RLS

**Kiedy używać:** stopniowe przenoszenie starszych aplikacji na RLS, mieszane ścieżki kodu ze stopniowym wdrażaniem.

#### Macierz bezpieczeństwa {#security-matrix}

| requireContext | allowUnfilteredQueries | Zachowanie przy braku kontekstu | Przypadek użycia |
|----------------|------------------------|---------------------------------|------------------|
| `true` (domyślnie) | Nd. | **Zgłasza `RLSContextError`** (bezpieczne) | Aplikacje produkcyjne (domyślny) |
| `false` | `false` (domyślnie) | **Zwraca puste wyniki; UPDATE/DELETE dopasowują zero wierszy** (bezpieczne) | Migracja RLS, tryb defensywny |
| `false` | `true` | **Zezwala na niefiltrowany dostęp** (⚠️ niebezpieczne) | Zadania w tle, migracje |

:::danger{title="Ostrzeżenie dotyczące bezpieczeństwa"}
Używaj `allowUnfilteredQueries: true` tylko wtedy, gdy:
1. Rozumiesz konsekwencje dla bezpieczeństwa
2. Masz wdrożone inne mechanizmy kontroli bezpieczeństwa (np. izolację sieciową)
3. Uruchamiasz zadania w tle lub operacje systemowe bez kontekstu użytkownika
4. Nie możesz użyć `rlsContext.asSystemAsync()` do jawnego pominięcia RLS

**To ustawienie może ujawnić wrażliwe dane pomiędzy granicami tenantów. Zawsze, gdy to możliwe, używaj zamiast niego kontekstu systemowego.**
:::

#### Przykłady {#examples}

**Produkcyjna aplikacja SaaS:**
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

**Zadanie w tle (Opcja 1 — zalecana):**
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

**Zadanie w tle (Opcja 2 — mniej bezpieczna):**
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

### Opcje schematu tabeli {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Każdy element tablicy `policies` ma typ `PolicyDefinition` — pojedynczy interfejs współdzielony przez wszystkie typy polityk (nie ma osobnych interfejsów dla poszczególnych typów):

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

Rzadko pisze się je ręcznie — zwracają je opisane poniżej [konstruktory polityk](#policy-builders).

### Porównanie opcji pomijania (bypass) {#bypass-options-comparison}

**Pomijanie na poziomie wtyczki** (`excludeTables`, `bypassRoles`):

- Dotyczy **wszystkich tabel** globalnie
- Ustawiane podczas inicjalizacji wtyczki
- Przydatne do wykluczania tabel systemowych lub ról superadministratora

**Pomijanie na poziomie tabeli** (`skipFor`):

- Dotyczy wyłącznie **konkretnej tabeli**
- Ustawiane w definicji schematu tabeli
- Przydatne do nadawania uprawnień administratora dla określonej tabeli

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

## Konstruktory polityk {#policy-builders}

Wszystkie cztery konstruktory przyjmują opcjonalny ostatni argument `options?: PolicyOptions` i zwracają `ConditionalPolicyDefinition` (obiekt `PolicyDefinition`, który może dodatkowo zawierać warunek aktywacji):

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Nadaje uprawnienie na podstawie warunku. Zwraca `true`, aby zezwolić na dostęp, lub `false`, aby go odmówić.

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

**Operacje:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'` lub tablica operacji.

### deny {#deny}

Jawnie odmawia dostępu. Ma pierwszeństwo przed politykami `allow`. Zwraca `true`, aby odmówić dostępu.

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

**Priorytet:** polityki `deny` mają domyślnie priorytet `100` (wyższy niż polityki `allow`).

### filter {#filter}

Dodaje warunki WHERE do zapytań. Zwraca obiekt z parami kolumna–wartość. Predykaty filtrów są stosowane do zapytań SELECT **oraz do zakresu wierszy w instrukcjach UPDATE i DELETE** — rejestr polityk ignoruje zadeklarowaną operację podczas zbierania filtrów, więc `filter('read', ...)` zawęża również to, jakich wierszy mogą dotyczyć operacje UPDATE lub DELETE.

:::warning{title="Tylko operacje synchroniczne"}
**Warunki filtrów muszą być funkcjami synchronicznymi.** Asynchroniczne polityki filtrujące nie są obsługiwane, ponieważ filtry są stosowane bezpośrednio do konstruktorów zapytań w czasie budowania zapytania. Jeśli potrzebujesz operacji asynchronicznych, użyj polityk `allow()` lub `validate()`.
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

**Operacje:** wyłącznie `'read'` lub `'all'` (które staje się `'read'`).

**Wartości warunków:** proste wartości kompilują się do porównań `=`, a `null` do `IS NULL`. Przekaż bezpośrednio tablicę, aby uzyskać klauzulę SQL `IN` — pusta tablica generuje niemożliwy do spełnienia warunek, przez co zapytanie nie dopasowuje żadnych wierszy. Warunek o wartości `undefined` nie dopasowuje żadnych wierszy. Pomiń klucz jawnie, gdy polityka celowo dopuszcza szerszy zakres. Zwrócenie `{}` nie dodaje żadnego ograniczenia z tego filtra.

### validate {#validate}

Waliduje dane wejściowe przed operacjami tworzenia/aktualizacji. Zwraca `true`, jeśli dane są prawidłowe, lub `false` w przeciwnym razie.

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

**Operacje:** `'create'`, `'update'` lub `'all'` (rozwija się zarówno do tworzenia, jak i aktualizacji).

## Definicja schematu {#schema-definition}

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

Funkcja `defineRLSSchema<DB>(schema: RLSSchema<DB>)` waliduje schemat i go zwraca; klucze tabel są ograniczone typami do tabel z `DB`. Każda wymieniona tabela musi dostarczać `policies` jako **tablicę** — cokolwiek innego (np. `public_content: {}`) zgłasza błąd `RLSSchemaError`. Sama pusta tablica `policies: []` również nie oznacza pełnego dostępu: przy domyślnym `defaultDeny: true` mutacje w tej tabeli są odrzucane, ponieważ żadna polityka `allow` nigdy nie zostanie dopasowana. Pełny, niefiltrowany dostęp wyraża się poprzez pominięcie tabeli w schemacie (lub za pomocą `excludeTables`), albo — aby zachować tabelę jawnie na liście — przez `{ policies: [], defaultDeny: false }`, co nie stosuje żadnych filtrów i zezwala na wszystkie mutacje.

## Zarządzanie kontekstem {#context-management}

RLS używa `AsyncLocalStorage` z Node.js do automatycznej propagacji kontekstu przez operacje asynchroniczne bez ręcznego przekazywania parametrów.

### Ustawianie kontekstu {#setting-context}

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

### Struktura kontekstu RLS {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Struktura kontekstu uwierzytelniania {#auth-context-structure}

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

### Metody pomocnicze kontekstu {#context-helper-methods}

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

### Kontekst systemowy (pomijanie RLS) {#system-context-bypass-rls}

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

**Uwaga:** metody `asSystem()` i `asSystemAsync()` wymagają istniejącego kontekstu RLS i zgłaszają błąd `RLSContextError`, jeśli żaden nie istnieje.

## Ewaluacja polityk {#policy-evaluation}

### Kontekst dostępny w politykach {#context-available-in-policies}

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

### Przepływ ewaluacji polityk {#policy-evaluation-flow}

Podczas inicjalizacji wtyczka kompiluje schemat do obiektu `PolicyRegistry` (eksportowanego również do zaawansowanego użytku), który grupuje polityki każdej tabeli na `allow`, `deny`, `filter` oraz `validate`. Polityki są następnie ewaluowane w różny sposób w zależności od typu operacji:

**Dla instrukcji SELECT, UPDATE i DELETE (`interceptQuery`):**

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

Ścieżka zapytania stosuje wyłącznie polityki **filter**. Filtry pochodzą z `registry.getFilters(table)` z już rozwiązanymi bramkami aktywacji — warunkowy filtr, który jest nieaktywny dla bieżącego kontekstu, traktowany jest jako nieobecny. Wynik `getConditions(ctx)` każdego aktywnego filtra (np. `{ tenant_id: 1, status: 'active' }`) jest łączony operatorem AND w klauzuli `WHERE` instrukcji: w przypadku SELECT zawęża to odczyty, a w przypadku UPDATE/DELETE (v0.9+) te same predykaty sprawiają, że wiersze poza zakresem wierszy wywołującego są niedostępne przez żadną ścieżkę, w tym DAL. Instrukcja INSERT nie ma klauzuli `WHERE` do zawężenia — jej sprawdzenia na poziomie wartości działają w poniższej ochronie repozytorium. W przypadku braku kontekstu wtyczka zgłasza `RLSContextError` (domyślne `requireContext: true`) lub, przy `requireContext: false` i bez `allowUnfilteredQueries`, dopisuje niemożliwy do spełnienia predykat, przez co instrukcja dopasowuje zero wierszy. Role `skipFor` na poziomie tabeli omijają transformer w taki sam sposób jak `bypassRoles` na poziomie wtyczki.

**Dla mutacji (create/update/delete poprzez `extendRepository`):**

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

Polityki `deny` są ewaluowane jako pierwsze i mają pierwszeństwo przed wszystkim innym — pojedyncze `true` zgłasza `RLSPolicyViolation`. Wszystkie polityki `validate` (tylko create i update) muszą przejść pomyślnie. Polityki `allow` wymagają następnie co najmniej jednego dopasowania, a `defaultDeny: true` odrzuca każdą mutację w tabeli, która nie ma żadnej aktywnej polityki `allow`. Bramki aktywacji są rozwiązywane raz na sprawdzenie, a nieaktywna polityka `allow` liczy się jako nieobecna — co przy `defaultDeny` nadal skutkuje odmową.

### Podsumowanie typów polityk {#policy-type-summary}

| Typ | Operacje | Ewaluacja | Zachowanie |
| --- | -------- | --------- | ---------- |
| **filter** | SELECT + zakres wierszy UPDATE/DELETE | `interceptQuery` | Dodaje warunki WHERE |
| **deny** | Wszystkie mutacje | Najpierw w ochronie mutacji | Jeśli true → zgłasza błąd |
| **validate** | create, update | Po `deny` | Wszystkie muszą zwrócić true |
| **allow** | Wszystkie mutacje | Na końcu | ≥1 musi zwrócić true |
## Rozszerzenia repozytorium {#repository-extensions}

Podczas korzystania z RLS ze wzorcem Repository wtyczka automatycznie rozszerza repozytoria o metody obsługujące RLS.

### withoutRLS {#withoutrls}

Wykonywanie operacji z pominięciem RLS (wymaga istniejącego kontekstu):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Odpowiednik:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Sprawdź, czy bieżący użytkownik może wykonać operację na wierszu:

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

**Operacje:** `'read'`, `'create'`, `'update'`, `'delete'`

**Zwraca:** `true`, jeśli dostęp jest dozwolony, w przeciwnym razie `false`. Nigdy nie rzuca wyjątku.

### Mutacje zbiorcze {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` egzekwują te same polityki oparte na wartościach co N wywołań jednowierszowych — mutacja zbiorcza nigdy nie stanowi obejścia polityk:

- **bulkCreate** ewaluuje `validate('create')` / `allow('create')` dla każdego
  elementu wejściowego (nie wiąże się to z pobieraniem wierszy, więc nie podlega limitowi).
- **bulkUpdate / bulkDelete** pobierają modyfikowane wiersze w JEDNYM wsadowym
  zapytaniu SELECT (poprzez współdzielony cache wierszy na operację, dzięki czemu
  wiersze pobrane już przez wtyczkę audytu w celu przechwycenia starych wartości
  są ponownie wykorzystywane) i ewaluują `allow`/`deny`/`validate` dla każdego
  wiersza. Identyfikatory niepasujące do żadnego wiersza są przekazywane do
  obsługi braku wyniku w metodzie bazowej, dokładnie tak jak w wywołaniach jednowierszowych.
- Tabele, których polityki dla danej operacji są **oparte wyłącznie na filtrach**
  (i nie stosują domyślnej odmowy), całkowicie pomijają pobieranie — polityki
  `filter()` są już egzekwowane w SQL dla instrukcji `SELECT`, `UPDATE` oraz `DELETE`.

Ewaluacja na poziomie poszczególnych wierszy jest ograniczona przez `maxBulkRowChecks` (domyślnie `1000`). Większa partia rzuca `RLSPolicyEvaluationError` zamiast po cichu degradować działanie:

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

:::caution{title="Zbiorcze metody miękkiego usuwania"}
Własne metody wtyczki soft-delete (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) są ograniczane
przez polityki `filter()` na poziomie SQL, ale polityki `allow`/`deny` oparte
na wartościach NIE są dla nich uruchamiane (wtyczka soft-delete rozszerza repozytoria
po RLS, więc RLS nie może opakować metod, które jeszcze nie istnieją). Reguły
dostępu dla miękkiego usuwania należy wyrażać jako polityki `filter()` albo
poprzedzać takie wywołania sprawdzeniem `canAccess()`.
:::

Podobnie jak wrappery jednowierszowe, sprawdzenia zbiorcze działają w modelu check-then-act:
uruchamiaj je wewnątrz transakcji, gdy współbieżni piszący mogliby zmienić własność wiersza
pomiędzy sprawdzeniem a mutacją (TOCTOU).

## Wzorce multi-tenant {#multi-tenant-patterns}

### Kolumna dyskryminatora {#discriminator-column}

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

### Ekstrakcja subdomeny {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Obsługa błędów {#error-handling}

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

### Typy błędów {#error-types}

Wszystkie błędy RLS dziedziczą po `RLSError`, który z kolei dziedziczy po `DatabaseError` z `@kysera/core` — dzięki czemu istniejąca obsługa `instanceof DatabaseError` przechwytuje je razem z innymi błędami bazodanowymi Kysera.

**`RLSPolicyViolation`**

- Rzucany, gdy dostęp został zasadnie odrzucony przez politykę
- Użytkownik nie ma uprawnień do wykonania operacji
- Zawiera pola `operation`, `table`, `reason` oraz opcjonalnie `policyName` (bez danych użytkownika)
- Powinien skutkować odpowiedzią 403

**`RLSPolicyEvaluationError`**

- Rzucany, gdy warunek polityki rzuci błąd podczas ewaluacji
- Wskazuje na błąd w samym kodzie polityki
- Zachowuje oryginalny ślad stosu (stack trace) na potrzeby debugowania
- Powinien skutkować odpowiedzią 500 i zbadaniem przyczyny

**Przykład:**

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

- Rzucany, gdy brakuje kontekstu RLS
- Operacja wymaga uwierzytelnienia, ale nie ustawiono żadnego kontekstu
- Domyślny komunikat: `"No RLS context found. Ensure code runs within withRLSContext()"` (można przekazać własny komunikat)
- Powinien skutkować odpowiedzią 401

## Wsparcie dla wzorca DAL {#dal-pattern-support}

Filtrowanie RLS działa automatycznie ze wzorcem DAL dzięki przechwytywaniu zapytań w `@kysera/executor`.

### Użycie z DAL {#usage-with-dal}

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

### Co działa z DAL {#what-works-with-dal}

| Funkcja                                      | Działa w DAL? | Uwagi                                                   |
| -------------------------------------------- | ------------- | ------------------------------------------------------- |
| `rlsContext.runAsync()`                      | ✅ Tak        | Zarządzanie kontekstem                                  |
| `rlsContext.getContextOrNull()`              | ✅ Tak        | Dostęp do kontekstu                                     |
| `rlsContext.asSystemAsync()`                 | ✅ Tak        | Obejście systemowe                                      |
| **Automatyczne filtrowanie SELECT**          | ✅ **Tak**    | Poprzez `interceptQuery`                                |
| **Filtrowanie zakresu wierszy UPDATE/DELETE**| ✅ **Tak**    | Predykaty filtrujące dopisywane do WHERE                |
| Walidacja mutacji na poziomie wartości       | ❌ Nie        | Tylko w Repository (`extendRepository`)                 |
| Sprawdzenia polityk INSERT                   | ❌ Nie        | Brak klauzuli WHERE do zawężenia — użyj Repository      |
| `repo.withoutRLS()`                          | ❌ Nie        | Wyłącznie metoda Repository                             |
| `repo.canAccess()`                           | ❌ Nie        | Wyłącznie metoda Repository                             |

:::warning{title="INSERT przez DAL nie jest sprawdzany przez polityki"}
Instrukcja INSERT nie ma klauzuli WHERE, którą RLS mógłby zawęzić, a przechwytywanie
na poziomie buildera nie widzi wartości przekazywanych później do `.values()`. Kieruj
operacje wstawiania przez repozytoria (gdzie uruchamiane są polityki `allow`/`validate`/`deny`)
albo dodaj natywny RLS bazy danych jako zabezpieczenie.
:::

### Polityki filtrujące a polityki walidacyjne {#filter-vs-validation-policies}

- **Polityki filtrujące** (`filter()`) działają **zarówno w Repository, jak i w DAL** — stosowane są przez `interceptQuery()`
  dla zapytań SELECT **oraz, od wersji v0.9, dla zakresu wierszy UPDATE/DELETE**
- **Polityki walidacyjne** (`allow()`, `deny()`, `validate()`) działają **tylko w Repository** — stosowane są przez `extendRepository()`

Szczegółowe porównanie znajdziesz w [przewodniku Repository vs DAL](/pl/docs/guides/dal-vs-repository).

## Jak działa RLS {#how-rls-works}

Wtyczka RLS implementuje zabezpieczenia na poziomie wierszy w **warstwie aplikacji**, wykorzystując `@kysera/executor` do transformacji zapytań:

### Architektura {#architecture}

1. **createORM** lub **createExecutor** tworzy executor świadomy wtyczek
2. Executor opakowuje Kysely w Proxy, które przechwytuje metody zapytań
3. Dla każdej operacji zapytania wywoływany jest hook `interceptQuery` wtyczki RLS
4. Dla zapytań SELECT polityki filtrujące dodają warunki WHERE
5. Dla instrukcji UPDATE/DELETE predykaty filtrujące są dopisywane do klauzuli WHERE w `interceptQuery` (v0.9), dzięki czemu mutacje mogą dotyczyć wyłącznie wierszy, które dany kontekst ma prawo widzieć
6. Polityki mutacji na poziomie wartości (`allow`/`deny`/`validate`) pozostają dostępne wyłącznie w Repository i są stosowane w `extendRepository`
7. **Działa zarówno ze wzorcem Repository, jak i DAL** dzięki ujednoliconemu interfejsowi Plugin

### Przechwytywanie zapytań {#query-interception}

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

**Przechwytywane operacje:**

- `selectFrom` → Automatyczne filtrowanie przez `interceptQuery` (działa zarówno w Repository, jak i w DAL)
- `insertInto` → Kontekst dostępny; sprawdzenia polityk na poziomie wartości działają w `extendRepository` (tylko Repository)
- `updateTable` → Predykaty filtrujące dopisywane do WHERE w `interceptQuery` (v0.9); polityki allow/validate na poziomie wartości pozostają dostępne tylko w Repository
- `deleteFrom` → Predykaty filtrujące dopisywane do WHERE w `interceptQuery` (v0.9); polityki allow/validate na poziomie wartości pozostają dostępne tylko w Repository

### getRawDb() dla zapytań wewnętrznych {#getrawdb-for-internal-queries}

Podczas implementacji polityk RLS wymagających pobrania istniejących wierszy (np. do walidacji operacji update/delete) wtyczka używa `getRawDb()` z `@kysera/executor`, aby ominąć filtrowanie RLS i zapobiec nieskończonej rekurencji:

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

Zapewnia to, że zapytania wewnętrzne używane do ewaluacji polityk same nie wyzwalają filtrowania RLS.

:::tip{title="Natywny RLS w PostgreSQL"}
Aby egzekwować reguły na poziomie bazy danych — w ramach głębokiej obrony (defense in depth) lub pokrycia ścieżek kodu całkowicie omijających executor — połącz tę wtyczkę z natywnym RLS w PostgreSQL. Nie musisz ręcznie pisać instrukcji SQL `CREATE POLICY`: [podścieżka `@kysera/rls/native`](#database-native-rls-kyserarlsnative) generuje odpowiednie instrukcje na podstawie tego samego schematu i synchronizuje kontekst RLS z wartościami `current_setting()`.
:::

## Dobre praktyki {#best-practices}

### 1. Zawsze ustawiaj kontekst ze znacznikiem czasu {#1-always-set-context-with-timestamp}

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

### 2. Używaj kontekstu systemowego oszczędnie {#2-use-system-context-sparingly}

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

### 3. Waliduj wymagania kontekstu {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` przyjmuje `{ auth, request?, meta? }`, waliduje kontekst uwierzytelniania i automatycznie ustawia `timestamp`:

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

### 4. Dokładnie testuj polityki {#4-test-policies-thoroughly}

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

### 5. Używaj nazwanych polityk na potrzeby debugowania {#5-use-named-policies-for-debugging}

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

Nazwane polityki zapewniają czytelniejsze komunikaty błędów i logi audytu.

## Kompletne przykłady użycia {#complete-usage-examples}

### Aplikacja SaaS multi-tenant {#multi-tenant-saas-application}

Zbuduj serwis raz. Uwierzytelnij wywołującego po stronie serwera przed utworzeniem podmiotu (`principal`) dla każdego żądania. Przekazuj do `rename` wyłącznie zwalidowane ID posta i tytuł, utrzymując autora i tenanta poza ładunkiem żądania. W warstwie HTTP mapuj `RLSPolicyViolation` na odpowiedź zabronionego dostępu (403).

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

### Kontrola dostępu oparta na rolach (RBAC) {#role-based-access-control-rbac}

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

### Użycie ze wzorcem DAL {#using-with-dal-pattern}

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

### Wzorzec CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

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
## Migracja z v0.7 {#migration-from-v07}

### Zmiana powodująca niezgodność: domyślna wartość `requireContext` {#breaking-change-requirecontext-default}

**Co się zmieniło:**
- v0.7.x: `requireContext` ma domyślną wartość `false` (tryb pobłażliwy)
- v0.8.0+: `requireContext` ma domyślną wartość `true` (bezpieczeństwo domyślnie włączone)

**Dlaczego to zmieniono:**
Poprzednia wartość domyślna zezwalała na zapytania bez kontekstu RLS, co mogło prowadzić do przypadkowych wycieków danych w aplikacjach wielodostępnych (multi-tenant). Nowa wartość domyślna gwarantuje, że wszystkie zapytania posiadają odpowiedni kontekst.

**Strategie migracji:**

#### Strategia 1: Dodanie kontekstu RLS wszędzie (zalecana) {#strategy-1-add-rls-context-everywhere-recommended}

Zaktualizuj aplikację tak, aby zawsze dostarczała kontekst RLS:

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

**Zalety:** najwyższy poziom bezpieczeństwa, jawny kontekst, wykrywanie brakującego kontekstu w czasie wykonywania
**Wady:** wymaga zmian w kodzie w całej aplikacji

#### Strategia 2: Użycie kontekstu systemowego dla zadań w tle {#strategy-2-use-system-context-for-background-jobs}

Zachowaj bezpieczne ustawienia domyślne, ale użyj kontekstu systemowego dla operacji uprzywilejowanych:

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

**Zalety:** bezpieczeństwo domyślne, jawna intencja dla dostępu uprzywilejowanego
**Wady:** wymaga opakowania zadań w tle w kontekst systemowy

#### Strategia 3: Rezygnacja z bezpiecznych ustawień domyślnych (niezalecana) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Przywróć poprzednie zachowanie, jawnie ustawiając `requireContext: false`:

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

**Zalety:** brak konieczności wprowadzania zmian w kodzie
**Wady:** brak bezpieczeństwa, ryzyko wycieku danych, podważa sens stosowania RLS

**Używaj tego wyłącznie jako rozwiązania tymczasowego podczas migracji, a następnie przejdź na Strategię 1 lub 2.**

### Zmiana powodująca niezgodność: usunięcie `skipTables` {#breaking-change-skiptables-removed}

**Co zmieniło się w v0.8.0:**
- Przestarzała opcja `skipTables` została usunięta
- Zamiast niej używaj `excludeTables` do wykluczania tabel

**Migracja:**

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

**Lista kontrolna migracji:**

1. Wyszukaj `skipTables` w swojej bazie kodu
2. Zamień wszystkie wystąpienia na `excludeTables`
3. Przetestuj, czy wykluczone tabele nadal pomijają RLS

### Testowanie migracji {#testing-your-migration}

Po aktualizacji do v0.8.0 przetestuj następujące scenariusze:

**1. Zapytania użytkowników wymagają kontekstu**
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

**2. Kontekst systemowy pomija RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Wykluczone tabele pomijają RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. Kontekst użytkownika filtruje poprawnie**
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
## Zaawansowane funkcje {#advanced-features}

Wtyczka RLS zawiera funkcje klasy enterprise do złożonych scenariuszy autoryzacji. Poniższe sekcje omawiają główny interfejs; pełny zestaw typów pomocniczych i narzędzi znajdziesz w eksportach głównych (`index`) pakietu.

### Resolwery kontekstu {#context-resolvers}

Wstępnie pobieraj i buforuj w pamięci podręcznej asynchroniczne dane (takie jak członkostwo w organizacjach) przed oceną polityk. Dzięki temu polityki pozostają synchroniczne i szybkie.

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

`cacheKey` może zwrócić `undefined`, aby wyłączyć buforowanie dla danego kontekstu; `cacheTtl` podaje się w sekundach (domyślnie 300).

### Kontrola dostępu na poziomie pól {#field-level-access-control}

Kontroluj dostęp do poszczególnych kolumn z obsługą maskowania.

:::caution{title="Samodzielne API"}
Kontrola dostępu na poziomie pól **nie jest podpięta do `rlsPlugin()`** — zapytania nie
maskują kolumn automatycznie. Utwórz rejestr i procesor samodzielnie oraz ręcznie
wywołaj `maskRows()` na wynikach zapytań.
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

Konfiguracja pojedynczego pola to `{ read?, write?, maskedValue?, omitWhenHidden? }` (warunki mogą być asynchroniczne); konfiguracja tabeli obsługuje `default: 'allow' | 'deny'` dla nieskonfigurowanych pól oraz `skipFor` dla ról pomijających kontrolę.

**Metody procesora** (kontekst zawsze pochodzi z AsyncLocalStorage, nigdy jako parametr):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (lub ich tablicę)
- `validateWrite(table, data, existingRow?)` — rzuca `RLSPolicyViolation`, jeśli dowolne pole w `data` nie jest zapisywalne
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — usuwa niezapisywalne pola zamiast rzucać wyjątek
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

Rejestr udostępnia `canReadField(table, field, ctx)` i `canWriteField(table, field, ctx)` — obie asynchroniczne, przyjmujące `PolicyEvaluationContext` i zwracające `Promise<boolean>` — a także `getFieldConfig`, `getTableConfig`, `getConfiguredFields` oraz `clear()`.

**Predefiniowane wzorce:**

- `ownerOnly(ownerField = 'id')` - Tylko właściciel wiersza może odczytywać i zapisywać
- `ownerOrRoles(roles, ownerField = 'id')` - Właściciel lub wymienione role
- `rolesOnly(roles)` - Tylko określone role
- `readOnly(readCondition?)` - Tylko do odczytu (opcjonalnie z warunkiem), nigdy do zapisu
- `neverAccessible()` - Nigdy do odczytu ani zapisu (pole pomijane w wynikach)
- `maskedField(maskFn, readCondition)` - Stosuje `maskFn(value)`, chyba że warunek odczytu jest spełniony
- `publicReadRestrictedWrite(writeCondition)` - Każdy może odczytywać, warunek ogranicza zapis

### Kontrola dostępu oparta na relacjach (ReBAC) {#relationship-based-access-control-rebac}

Definiuj dostęp na podstawie relacji za pomocą podzapytań EXISTS.

:::caution{title="Samodzielne API"}
ReBAC **nie jest podpięty do `rlsPlugin()`** — polityki relacji nie są
stosowane do przechwyconych zapytań. Utwórz rejestr i transformer samodzielnie
oraz ręcznie przepuść zapytania przez `transform()`.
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

`transform(qb, table, operation = 'read')` stosuje do konstruktora zapytań każdą pasującą politykę relacji. Na potrzeby debugowania lub ręcznego budowania SQL funkcja `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` zwraca surowy obiekt `{ sql, params }` dla warunku EXISTS pojedynczej polityki.

`allowRelation(operation, relationshipPath, endCondition, options?)` i `denyRelation(...)` przyjmują warunek końcowy jako zwykły obiekt lub funkcję `(ctx) => Record<string, unknown>` — nie ma osobnego typu warunku końcowego — oraz opcjonalnie `{ name?, priority? }`. Polityki odmowy mają domyślny priorytet 100 i generują `NOT EXISTS`.

### Kompozycja polityk {#policy-composition}

Twórz wielokrotnego użytku szablony polityk.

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

**Gotowe szablony** (każdy zwraca obiekt `ReusablePolicy`, którego tablica `policies` wpina się w schemat):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — filtruje odczyty według `tenantColumn` (domyślnie `'tenant_id'`); przy `validateOnMutation: true` (domyślnie) sprawdza także, czy tworzenie ustawia najemcę wywołującego, a aktualizacje go nie zmieniają
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — zezwala na `ownerOperations` (domyślnie `['read', 'update', 'delete']`), gdy `ownerColumn` wiersza (domyślnie `'owner_id'`) odpowiada wywołującemu; `canDelete: false` (domyślnie `true`) dodaje jawną odmowę usuwania
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — przy `filterOnRead: true` (domyślnie) filtruje odczyty do wierszy, w których `deletedColumn` (domyślnie `'deleted_at'`) ma wartość null; `preventHardDelete: true` (domyślnie) zabrania usuwania
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — zezwala na publiczny odczyt dla `publicStatuses` i zabrania aktualizacji/usunięć poza `editableStatuses`/`deletableStatuses` w kolumnie `statusColumn` (domyślnie `'status'`)
- `createAdminPolicy(roles: string[])` — zezwala na wszystkie operacje dla podanych ról

**Tworzenie własnych szablonów:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — opakowuje surowe definicje polityk w nazwany obiekt `ReusablePolicy`
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — kilka typów polityk w jednym wywołaniu; `allow`/`deny` przyjmują mapy warunków indeksowane operacjami, a `validate` przyjmuje `{ create?, update? }`

**Łączenie i dostosowywanie:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — łączy polityki kilku szablonów pod nową nazwą
- `extendPolicy(base, additional: PolicyDefinition[])` — dopisuje polityki do szablonu
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — zastępuje polityki szablonu według ich `name`

### Dziennik audytu {#audit-trail}

Loguj wszystkie decyzje polityk z buforowaniem i próbkowaniem.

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

### Testowanie polityk {#policy-testing}

Testuj jednostkowo polityki bez bazy danych.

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

### Warunkowa aktywacja polityk {#conditional-policy-activation}

Dołączaj warunki aktywacji do polityk, aby uzależniać ich działanie od środowiska, flag funkcji (feature flags) lub czasu.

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

Każda funkcja pomocnicza opakowuje politykę zwróconą przez `policyFn` i ustawia jej `activationCondition` — to samo pole, które konstruktory przyjmują bezpośrednio przez `options.condition`:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Warunki aktywacji otrzymują `PolicyActivationContext`, będący samodzielnym typem (**nie** rozszerza `PolicyEvaluationContext`):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` ocenia warunki aktywacji w czasie egzekwowania, przy każdym wywołaniu rozwiązującym polityki. Polityka, której warunek zwróci `false`, jest traktowana jako **nieobecna** dla danego wywołania: nieobecne `allow` w trybie `defaultDeny` nadal odmawia dostępu, natomiast nieobecne `deny`/`filter`/`validate` po prostu nie nakłada ograniczeń.

Kontekst aktywacji jest składany dla każdego wywołania z następujących źródeł:

- `environment` — opcja `activation.environment` wtyczki, z zapasowym odczytem ze zmiennej środowiskowej `NODE_ENV`
- `features` — opcja `activation.features` wtyczki (flagi funkcji nie mają zapasowego źródła w zmiennych środowiskowych)
- `timestamp` — bieżący czas w momencie wykonania zapytania/mutacji (dzięki czemu bramki `whenTimeRange` podążają za zegarem, a nie czasem utworzenia kontekstu)
- `auth` / `meta` — aktywny kontekst RLS; `meta` łączy statyczne `activation.meta` wtyczki z `meta` danego żądania z kontekstu (w razie konfliktu wygrywa kontekst)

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

:::info{title="Tylko synchroniczne, domyślnie aktywne przy błędzie"}
Warunki aktywacji muszą być **synchroniczne** — działają wewnątrz transformacji zapytania. Warunki asynchroniczne są odrzucane błędem `RLSSchemaError` podczas inicjalizacji wtyczki (lub przy pierwszym użyciu, jeśli funkcja nieoznaczona jako `async` zwróci Promise). Warunek, który **rzuci wyjątek**, zachowuje się restrykcyjnie (fail-closed): polityka jest traktowana jako **aktywna** — co stanowi najbardziej restrykcyjną interpretację, dzięki czemu uszkodzona bramka nigdy po cichu nie rozszerzy dostępu — a błąd jest logowany przez logger wtyczki. Rozwiąż asynchroniczne dane wejściowe (usługi flag, magazyny konfiguracji) przed zdefiniowaniem polityki i domknij wynik w jej definicji.
:::

### Natywny RLS na poziomie bazy danych (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

Podścieżka `@kysera/rls/native` generuje natywny RLS dla PostgreSQL na podstawie tego samego schematu, dzięki czemu baza danych wymusza izolację nawet dla połączeń omijających egzekutor:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` generuje instrukcje `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` oraz `CREATE POLICY`; `generateDropStatements(schema, options?)` tworzy instrukcje czyszczące. Tłumaczone są wyłącznie polityki `allow`/`deny` zawierające SQL w `using` / `withCheck` (`deny` staje się `AS RESTRICTIVE`, `role` staje się klauzulą `TO`) — polityki `filter`/`validate` pozostają po stronie aplikacji. Opcje: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` opakowuje generator w kompletny skrypt migracji up/down.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — ustawia `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` oraz `app.is_system` za pomocą `set_config(..., true)` (o zasięgu transakcji), aby natywne polityki mogły je odczytywać przez `current_setting()`.
- `clearPostgresContext(db)` — resetuje te ustawienia.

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

## Zobacz także {#see-also}

- [Przegląd wtyczek](/pl/docs/plugins/overview)
- [Przewodnik tworzenia wtyczek](/pl/docs/plugins/authoring-guide)
- [Dokumentacja API @kysera/rls](/pl/docs/api/rls)
- [Dokumentacja API @kysera/executor](/pl/docs/api/executor)
- [Dokumentacja API @kysera/dal](/pl/docs/api/dal)
- [Przewodnik: Repository a DAL](/pl/docs/guides/dal-vs-repository)
