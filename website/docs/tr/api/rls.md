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
description: "Satır Düzeyinde Güvenlik eklentisi API referansı"
slug: "/tr/docs/api/rls"
locale: "tr"
canonicalId: "api/rls"
canonicalSha256: "8e600308b41ae7a1"
---

# @kysera/rls {#kysera-rls}

Kysera için Satır Düzeyinde Güvenlik (RLS) eklentisi - Otomatik sorgu dönüştürme ile çok kiracılı (multi-tenant) uygulamalar için bildirimsel yetkilendirme politikaları uygulayın.

## Kurulum {#installation}

```bash
npm install @kysera/rls
```

## Genel Bakış {#overview}

| Ölçüt                 | Değer                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| **Paket Boyutu**      | ~10 KB (küçültülmüş)                                                                                    |
| **Bağımlılıklar**     | @kysera/core (çalışma alanı)                                                                            |
| **Eş Bağımlılıklar**  | kysely >=0.29.0, @kysera/executor (**zorunlu**), @kysera/repository (isteğe bağlı), zod ^4.3.6 (isteğe bağlı) |

## Dışa Aktarımlar {#exports}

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

| Dışa Aktarım | Amaç |
| --- | --- |
| `createResolverManager` | Yaygın varsayılanlarla bir bağlam çözümleyici yöneticisi oluşturur |
| `InMemoryCacheProvider` | Bellek içi önbellek sağlayıcısı uygulaması |
| `createReBAcRegistry` | Bir ReBAC kayıt defteri oluşturur |
| `createReBAcTransformer` | Bir ReBAC dönüştürücüsü oluşturur |
| `createFieldAccessRegistry` | Bir alan erişimi kayıt defteri oluşturur |
| `createFieldAccessProcessor` | Bir alan erişimi işleyicisi oluşturur |
| `createAuditLogger` | Bir denetim günlükçüsü oluşturur |
| `createPolicyTester` | Bir politika test aracı oluşturur |
| `RLSErrorCodes` | RLS'ye özgü hata kodları |

## rlsPlugin {#rlsplugin}

Bir Satır Düzeyinde Güvenlik (Row-Level Security) eklenti örneği oluşturur.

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

### Yapılandırma Örnekleri {#configuration-examples}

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

## Şema Tanımı {#schema-definition}

### defineRLSSchema {#definerlsschema}

Tablolarınız için RLS politikaları tanımlayın.

<!-- doc-snippet: skip -->
```typescript
function defineRLSSchema<DB>(schema: RLSSchema<DB>): RLSSchema<DB>
```

Tablo anahtarları tür olarak `DB` tablolarıyla kısıtlanır. Şema tanımlama aşamasında doğrulanır — listelenen her tablo `policies` özelliğini bir **dizi (array)** olarak sağlamalıdır; aksi takdirde `RLSSchemaError` fırlatılır.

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

### Şema Örneği {#schema-example}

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

Birden fazla şemayı tek bir şemada birleştirin.

<!-- doc-snippet: skip -->
```typescript
function mergeRLSSchemas<DB>(...schemas: RLSSchema<DB>[]): RLSSchema<DB>
```

**Örnek:**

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

## Politika Oluşturucuları {#policy-builders}

Dört oluşturucunun tamamı isteğe bağlı bir son `options?: PolicyOptions` argümanı kabul eder ve bir `ConditionalPolicyDefinition` döndürür:

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Bir koşula bağlı olarak izin verin.

<!-- doc-snippet: skip -->
```typescript
function allow(
  operation: Operation | Operation[],
  condition: PolicyCondition, // (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**İşlemler:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'` veya bir işlem dizisi

**Örnekler:**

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

Bir koşula bağlı olarak erişimi açıkça reddedin.

<!-- doc-snippet: skip -->
```typescript
function deny(
  operation: Operation | Operation[],
  condition?: PolicyCondition, // optional — omitting it means "always deny"
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

Reddetme (`deny`) politikaları varsayılan olarak `100` önceliğine sahiptir, dolayısıyla izin (`allow`) politikalarından önce çalışırlar. Koşulsuz `deny('all')` çağrısı, işlemleri koşulsuz olarak engeller.

**Örnekler:**

```typescript standalone
import { deny } from '@kysera/rls'

// Never allow deleting system users
deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_system' in row && row.is_system === true)

// Guests cannot modify
deny(['create', 'update', 'delete'], ctx => ctx.auth.roles.includes('guest'))
```

### filter {#filter}

Sorgulara otomatik olarak WHERE koşulları ekleyin. Filtre yüklemleri (predicates) SELECT sorgularına **ve UPDATE ile DELETE ifadelerinin satır kapsamına** uygulanır — politika kayıt defteri filtreleri toplarken bildirilen işlemi yoksayar, bu nedenle herhangi bir filtre politikası bir mutasyonun dokunabileceği satırları da daraltır.

:::warning{title="Yalnızca Senkron"}
**Filtre koşulları senkron fonksiyonlar olmalıdır.** Asenkron filtre politikaları şu anda desteklenmemektedir ve çalışma zamanı hatalarına yol açar. Asenkron işlemler gerektiren politikalar için `allow()` veya `validate()` kullanın.
:::

<!-- doc-snippet: skip -->
```typescript
function filter(
  operation: 'read' | 'all', // 'all' normalizes to 'read'
  condition: FilterCondition, // (ctx: PolicyEvaluationContext) => Record<string, unknown>
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Koşul değerleri:** düz değerler `=` olarak, `null` değerler `IS NULL` olarak, diziler `IN (...)` olarak derlenir (boş bir dizi gerçekleşmesi imkânsız bir koşul üretir — hiç satır eşleşmez). Değeri `undefined` olan bir koşul hiçbir satırla eşleşmez. Bir politika kasıtlı olarak daha geniş bir kapsama izin verdiğinde ilgili anahtarı açıkça dışarıda bırakın. `{}` döndürmek o filtreden herhangi bir kısıtlama eklemez.

**Örnekler:**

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

İşlemlerden önce girdi verilerini doğrulayın.

<!-- doc-snippet: skip -->
```typescript
function validate(
  operation: 'create' | 'update' | 'all', // 'all' expands to both create and update
  condition: PolicyCondition,
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Örnekler:**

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

## Bağlam Yönetimi {#context-management}

### rlsContext {#rlscontext}

RLS kimlik doğrulaması için AsyncLocalStorage tabanlı bağlam yöneticisi.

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

### RLSContext ve RLSAuthContext {#rlscontext-and-rlsauthcontext}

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

### Bağlam Ayarlama {#setting-context}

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

### withRLSContext ve withRLSContextAsync {#withrlscontext-and-withrlscontextasync}

İşlemleri sarmalamak için yardımcı fonksiyonlar.

<!-- doc-snippet: skip -->
```typescript
function withRLSContext<T>(context: RLSContext, fn: () => T): T
async function withRLSContextAsync<T>(context: RLSContext, fn: () => Promise<T>): Promise<T>
```

**Örnek:**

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

Bir kapsama girmeden bir bağlam nesnesi oluşturun ve doğrulayın.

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

Kimlik doğrulama bağlamını doğrular (geçersiz girdide `RLSContextValidationError` fırlatır), `isSystem` değerini varsayılan olarak `false` yapar ve `timestamp` değerini otomatik olarak ayarlar.

### Sistem Bağlamı (Atlama) {#system-context-bypass}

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

## Politika Değerlendirme Bağlamı {#policy-evaluation-context}

Politikalar değerlendirilirken kullanılabilen bağlam.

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

## Politika Önceliği {#policy-precedence}

Başlatma sırasında şema, her tablonun politikalarını `allow`, `deny`, `filter` ve `validate` gruplarına ayıran bir `PolicyRegistry` (ileri düzey kullanım için de dışa aktarılır) içine derlenir. Politikalar işlem türüne göre farklı şekillerde değerlendirilir.

**SELECT sorguları için (`interceptQuery` aracılığıyla):**
- **`filter`** politikaları sorgu oluşturucuya WHERE koşulları ekler

**UPDATE/DELETE ifadeleri için (`interceptQuery` aracılığıyla, v0.9+):**
- **`filter`** yüklemleri ifadenin WHERE yan tümcesine eklenerek mutasyonun dokunabileceği satırları daraltır

**Mutasyonlar için (`extendRepository` aracılığıyla create/update/delete):**

1. **`deny`** politikaları - ilk olarak değerlendirilir; HERHANGİ bir reddetme koşulu `true` döndürürse erişim reddedilir
2. **`validate`** politikaları - ardından değerlendirilir (yalnızca create/update); TÜMÜ `true` döndürmelidir
3. **`allow`** politikaları - son olarak değerlendirilir; en az BİRİ `true` döndürmelidir
4. **`defaultDeny`** - `true` ise ve hiç `allow` politikası yoksa erişim reddedilir

**Toplu mutasyonlar (`bulkCreate`/`bulkUpdate`/`bulkDelete`, v0.10+)** aynı değerlendirmeyi her girdi / etkilenen her satır için çalıştırır; böylece toplu bir çağrı hiçbir zaman politika atlatma (bypass) yolu olmaz. `bulkUpdate`/`bulkDelete` etkilenen satırları tek bir toplu SELECT ile getirir (`@kysera/core` içindeki işlem başına satır önbelleği aracılığıyla denetim eklentisinin eski değerleri getirme işlemiyle paylaşılır) ve `maxBulkRowChecks` ile sınırlandırılır — daha büyük yığınlar `RLSPolicyEvaluationError` fırlatır. `defaultDeny: false` olan yalnızca filtreli (filter-only) tablolar bu getirme işlemini atlar (SQL WHERE daraltması bunları zaten uygular).

Tek satırlı `update()`/`delete()` kontrolleri için getirilen satır da bu işlem başına satır önbelleğinden geçer: `@kysera/audit` ile birlikte kullanıldığında, korunan bir mutasyon her eklenti için ayrı ayrı değil, tek bir paylaşılan ön-getirme (pre-fetch) SELECT sorgusu çalıştırır. Önbellek tam olarak tek bir repository çağrısı boyunca yaşar ve çağrılar arasında asla paylaşılmaz.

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

## Atlama Seçenekleri {#bypass-options}

### Genel Atlama {#global-bypass}

Eklenti başlatılırken uygulanır, tüm tabloları etkiler:

```typescript
rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'system_config'], // Exclude these tables
  bypassRoles: ['superadmin'] // These roles bypass all
})
```

### Tablo Düzeyinde Atlama {#table-level-bypass}

Şema tanımında tablo başına uygulanır:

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

## Hata Yönetimi {#error-handling}

### Hata Türleri {#error-types}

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

Ayrıca dışa aktarılanlar: `RLSSchemaError` (geçersiz şema tanımı, `details` taşır) ve `RLSContextValidationError` (geçersiz bağlam, `field` taşır).

### RLSPolicyViolation {#rlspolicyviolation}

Erişim bir RLS politikası tarafından meşru şekilde reddedildiğinde fırlatılır.

**Özellikler:**

- `operation` - Reddedilen işlem (read, create, update, delete)
- `table` - İhlalin gerçekleştiği tablo
- `reason` - Reddetme için insan tarafından okunabilir neden
- `policyName` - Erişimi reddeden politikanın adı (isteğe bağlı)
- `code` - Hata kodu: `'RLS_POLICY_VIOLATION'`

**Ne zaman kullanılır:**

- Kullanıcının bir işlem için izni olmadığında
- Politika koşulu `false` olarak değerlendirildiğinde (erişim reddedildi)
- HTTP 403 yanıtı ile sonuçlanmalıdır

**Örnek:**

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

Değerlendirme sırasında bir politika koşulu hata fırlattığında fırlatılır. Bu durum `RLSPolicyViolation` hatasından farklıdır — meşru bir erişim reddini değil, **politika kodunun kendisindeki bir hatayı** gösterir.

**Özellikler:**

- `operation` - Hata oluştuğunda gerçekleştirilmekte olan işlem
- `table` - Hatanın gerçekleştiği tablo
- `policyName` - Hata fırlatan politikanın adı (isteğe bağlı)
- `originalError` - Politika tarafından fırlatılan özgün hata (isteğe bağlı)
- `code` - Hata kodu: `'RLS_POLICY_EVALUATION_ERROR'`
- `stack` - Özgün hatanın yığın izini de içeren birleşik yığın izi (stack trace)

**Ne zaman fırlatılır:**

- Politika koşulu beklenmeyen bir hata fırlattığında
- Politika kodunda hata olduğunda (ör. tanımlanmamış bir özelliğe erişme)
- Politika mantığında tür hataları olduğunda

**Neden RLSPolicyViolation hatasından ayrıdır:**

- "Erişim reddedildi" (beklenen) ile "politika hatası" (beklenmeyen) durumlarını ayırt etmeye yardımcı olur
- Hata ayıklama için özgün yığın izini korur
- Kullanıcı izinlerinin değil, politika kodunun düzeltilmesi gerektiğini gösterir

**Örnek:**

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

**En iyi uygulamalar:**

- Hata ayıklama için bu hataları tam yığın izleriyle günlüğe kaydedin
- Bir sunucu hatası olduğu için HTTP 500 döndürün (403 değil)
- Uç durumları düzgün işlemek için politika kodunu düzeltin
- Politikalara null kontrolleri ve uygun hata yönetimi ekleyin

**Bir politikayı düzeltme örneği:**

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

Bir işlem için RLS bağlamı gerekli olmasına rağmen eksik olduğunda fırlatılır.

**Ne zaman fırlatılır:**

- İşlem `rlsContext.runAsync()` dışında yürütüldüğünde
- Eklenti seçeneklerinde `requireContext: true` ayarlandığında
- Kullanılabilir kimlik doğrulama bağlamı olmadığında

**Örnek:**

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

### Hataları Yönetme {#handling-errors}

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

### Özel İhlal İşleyicisi {#custom-violation-handler}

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
## RLS Nasıl Çalışır {#how-rls-works}

Eklenti, sorgu dönüşümleri için **@kysera/executor** kullanarak **uygulama katmanında** satır düzeyinde güvenlik uygular:

```typescript
// Original query
const posts = await postRepo.findAll()

// With RLS filter policy
// SQL: SELECT * FROM posts WHERE tenant_id = $1

// Filter is automatically added based on context
```

### Mimari {#architecture}

1. **createORM** veya **createExecutor**, eklenti farkındalığına sahip bir yürütücü (executor) oluşturur
2. Yürütücü, Kysely'yi sorgu metotlarını yakalayan bir Proxy ile sarmalar
3. Her sorgu işlemi için RLS eklentisinin `interceptQuery` kancası (hook) çağrılır
4. SELECT sorguları için filtre ilkeleri WHERE koşulları ekler
5. UPDATE/DELETE ifadeleri için filtre yüklemleri `interceptQuery` içinde WHERE yan tümcesine eklenir (v0.9); böylece değişiklik işlemleri yalnızca bağlamın görmesine izin verilen satırlara dokunabilir
6. Değer düzeyindeki değişiklik ilkeleri (`allow`/`deny`/`validate`) yalnızca Repository ile sınırlı kalır ve `extendRepository` içinde uygulanır
7. Birleşik Plugin arayüzü aracılığıyla **hem Repository hem de DAL desenleriyle çalışır**

### Sorgu Yakalama {#query-interception}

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

**Yakalanan işlemler:**

- `selectFrom` → `interceptQuery` aracılığıyla otomatik filtreleme
- `insertInto` → Bağlam kullanılabilir; değer düzeyindeki ilke denetimleri `extendRepository` içinde çalışır (yalnızca Repository)
- `updateTable` → Filtre yüklemleri `interceptQuery` içinde WHERE'e eklenir (v0.9); değer düzeyindeki allow/validate ilkeleri yalnızca Repository ile sınırlı kalır
- `deleteFrom` → Filtre yüklemleri `interceptQuery` içinde WHERE'e eklenir (v0.9); değer düzeyindeki allow/validate ilkeleri yalnızca Repository ile sınırlı kalır

### DAL Değişiklik İşlemleri {#dal-mutations}

Filtre yüklemleri `interceptQuery` içinde uygulandığından, DAL (veya ham yürütücü sorguları) üzerinden oluşturulan UPDATE ve DELETE ifadeleri, mevcut bağlamın görebileceği satırlarla otomatik olarak sınırlandırılır. Değer düzeyindeki ilkeler (`allow`, `deny`, `validate`) hâlâ yalnızca repository'ler aracılığıyla çalışır.

:::warning{title="DAL üzerinden INSERT ilke denetimine tabi değildir"}
Bir INSERT ifadesinin RLS tarafından daraltılabilecek bir WHERE yan tümcesi yoktur ve oluşturucu (builder) düzeyindeki yakalama, daha sonra `.values()` metoduna geçirilen değerleri göremez. Ekleme işlemlerini repository'ler üzerinden yönlendirin (`allow`/`validate`/`deny` ilkelerinin çalıştığı yer) veya ek güvence olarak veritabanı yerel RLS'si ekleyin.
:::

### Dahili Sorgular için getRawDb() {#getrawdb-for-internal-queries}

Mevcut satırları getirmesi gereken RLS ilkelerini uygularken (ör. güncelleme/silme doğrulaması için), eklenti RLS filtrelemesini atlamak ve sonsuz özyinelemeyi önlemek için `@kysera/executor` içindeki `getRawDb()` fonksiyonunu kullanır:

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

Bu, ilke değerlendirmesi için kullanılan dahili sorguların kendilerinin RLS filtrelemesini tetiklememesini sağlar.

## Çok Kiracılı (Multi-Tenant) Desenler {#multi-tenant-patterns}

### Ayırıcı Sütun (Discriminator Column) {#discriminator-column}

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

### Alt Alan Adı Çıkarımı {#subdomain-extraction}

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

### Çoklu Organizasyon {#multi-organization}

```typescript
// Pass the array directly — it compiles to an IN (...) clause;
// an empty array yields an impossible condition (no rows match)
filter('read', ctx => ({
  organization_id: ctx.auth.organizationIds ?? []
}))
```

## Repository Deseni ile Kullanım {#usage-with-repository-pattern}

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

### Repository Uzantıları {#repository-extensions}

RLS eklentisi repository'lere şu metotları ekler:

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

## DAL Deseni ile Kullanım {#usage-with-dal-pattern}

RLS filtrelemesi artık yürütücü (executor) yakalaması aracılığıyla DAL deseniyle de çalışır.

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

**Not**: DAL deseni **yalnızca filtre ilkelerini** destekler — SELECT sorgularını filtreler ve ayrıca UPDATE/DELETE ifadelerinin satır kapsamını daraltır. Doğrulama ilkeleri (`allow`, `deny`, `validate`), repository metot yakalaması gerektirdiğinden yalnızca Repository deseniyle çalışır.

## CQRS-lite Deseni (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

Yazma ve karmaşık okuma işlemleri için her iki deseni birleştirin:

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

## En İyi Uygulamalar {#best-practices}

### 1. Bağlamı Her Zaman Ayarlayın {#1-always-set-context}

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

### 2. Sistem Bağlamını İdareli Kullanın {#2-use-system-context-sparingly}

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

### 3. İlkeleri Test Edin {#3-test-policies}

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

### 4. Veritabanı RLS'si ile Birleştirin {#4-combine-with-database-rls}

Maksimum güvenlik için uygulama düzeyindeki RLS'yi PostgreSQL'in yerel RLS'si ile birleştirin. `CREATE POLICY` SQL ifadelerini elle yazmanıza gerek yoktur — [`@kysera/rls/native` alt yolu](#native-postgresql-rls-kyserarlsnative) ifadeleri şemanızdan üretir ve RLS bağlamını `current_setting()` değerleriyle senkronize eder:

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

## TypeScript Türleri {#typescript-types}

### Tam Tür Tanımları {#full-type-definitions}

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

## Bağlam Çözümleyiciler (Context Resolvers) {#context-resolvers}

İlke değerlendirmesinden önce eşzamansız (async) verileri önceden getirin ve önbelleğe alın.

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

## Alan Düzeyinde Erişim Denetimi {#field-level-access-control}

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

### Önceden Tanımlı Erişim Desenleri {#predefined-access-patterns}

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

## ReBAC (İlişki Tabanlı Erişim Denetimi) {#rebac-relationship-based-access-control}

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

### Önceden Tanımlı İlişki Yolları {#predefined-relationship-paths}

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

### İlke Oluşturucular {#policy-builders-1}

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

## İlke Bileşimi {#policy-composition}

### Önceden Tanımlı İlke Şablonları {#predefined-policy-templates}

<!-- doc-snippet: skip -->
```typescript
function createTenantIsolationPolicy(config?: TenantIsolationConfig): ReusablePolicy
function createOwnershipPolicy(config?: OwnershipConfig): ReusablePolicy
function createSoftDeletePolicy(config?: SoftDeleteConfig): ReusablePolicy
function createStatusAccessPolicy(config: StatusAccessConfig): ReusablePolicy
function createAdminPolicy(roles: string[]): ReusablePolicy
```

### Yapılandırma Türleri {#configuration-types}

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

### Bileşim Fonksiyonları {#composition-functions}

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

### İlke Tanımı Oluşturucular {#policy-definition-builders}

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

## Denetim İzi (Audit Trail) {#audit-trail}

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

### Yerleşik Bağdaştırıcılar {#built-in-adapters}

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

## İlke Testi {#policy-testing}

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

### Sonuç Türleri {#result-types}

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

### Test Yardımcıları {#test-helpers}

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

## Koşullu İlke Etkinleştirme {#conditional-policy-activation}

### Etkinleştirme Sarmalayıcıları {#activation-wrappers}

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

Her sarmalayıcı ilkenin `activationCondition` alanını ayarlar — bu, ilke oluşturucuların `options.condition` üzerinden kabul ettiği alanın aynısıdır. `rlsPlugin()`, ilkelerin çözümlendiği her çağrıda uygulama anında etkinleştirme koşullarını değerlendirir; koşulu `false` döndüren bir ilke o çağrı için yok sayılır (`defaultDeny` altında eksik bir `allow` ilkesi yine de erişimi reddeder).

Anlamsal Kurallar:

- **Yalnızca senkron**: koşullar sorgu dönüşümü içinde çalışır. Eşzamansız (async) koşullar eklenti başlatılırken `RLSSchemaError` fırlatır; `async` olmayan ancak Promise döndüren bir fonksiyon ise ilk kullanımda `RLSSchemaError` fırlatır.
- **Hata durumunda etkin kalma (fail-active)**: hata fırlatan bir koşul eklenti günlükçüsü (logger) aracılığıyla kaydedilir ve ilke **etkin** kalır (en kısıtlayıcı yorum — bozuk bir kapı hiçbir zaman erişimi genişletmez).
- **Kayıt defteri erişimi**: `PolicyRegistry.getAllows/getDenies/getValidates/getFilters` metotları isteğe bağlı sondan bir `activation?: PolicyActivationContext` parametresi kabul eder; bu parametre verilmediğinde etkinleştirme denetimi uygulanmaz.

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

Eklentinin dahili olarak kullandığı çağrı başına etkinleştirme bağlamını oluşturur — gelişmiş/manuel kullanım için dışa aktarılmıştır:

<!-- doc-snippet: skip -->
```typescript
function resolveActivationContext(
  options: RLSActivationOptions | undefined,
  ctx: RLSContext | null
): PolicyActivationContext
```

Çözümleme: `environment` değeri `options.environment` üzerinden alınır ve yoksa `NODE_ENV` değerine geri döner; `features` değeri `options.features` üzerinden alınır; `timestamp` geçerli zamandır; `auth` ve `meta` ise RLS bağlamından gelir (`meta`, `options.meta` üzerine birleştirilir ve çakışmalarda bağlam kazanır).

## Yerel PostgreSQL RLS (`@kysera/rls/native`) {#native-postgresql-rls-kyserarlsnative}

Derinlemesine savunma veya yürütücüyü (executor) atlayan bağlantılar için aynı şemadan veritabanı yerel RLS'si üretir.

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

## Eklenti Seçenekleri Doğrulaması (`@kysera/rls/schema`) {#plugin-options-validation-kyserarlsschema}

İsteğe bağlı çalışma zamanı `RLSPluginOptions` doğrulaması (`zod` gerektirir):

```typescript
import {
  RLSPluginOptionsSchema,
  type RLSPluginOptionsInput,
  type RLSPluginOptionsOutput
} from '@kysera/rls/schema'
```

## Tüm Dışa Aktarımlar {#complete-exports}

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

Destekleyici türler (`PolicyOptions`, `CreateRLSContextOptions`, `PolicyActivationContext`, çözümleyici/denetim/alan-erişimi/ReBAC türleri, ...) paket kökünden yeniden dışa aktarılır — tam tür yüzeyi için paketin `index.ts` dosyasına bakın.

## Ayrıca Bakınız {#see-also}

- [RLS Eklenti Kılavuzu](/tr/docs/plugins/rls)
- [Executor API Referansı](/tr/docs/api/executor)
- [DAL API Referansı](/tr/docs/api/dal)
- [Repository API Referansı](/tr/docs/api/repository)
- [Denetim Eklentisi API Referansı](/tr/docs/api/audit)
