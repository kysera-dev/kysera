---
title: "Satır Düzeyinde Güvenlik"
description: "Çok kiracılı uygulamalar için satır düzeyinde güvenlik eklentisi"
slug: "/tr/docs/plugins/rls"
locale: "tr"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Satır Düzeyinde Güvenlik (RLS) Eklentisi {#row-level-security-rls-plugin}

Bağlam yayılımı için AsyncLocalStorage kullanarak otomatik sorgu dönüştürmeyle çok kiracılı uygulamalar için bildirimsel yetkilendirme politikaları uygulayın.

RLS eklentisi, birleştirilmiş `@kysera/executor` Plugin arayüzünü kullanır ve sorgu yakalama aracılığıyla hem **Repository** hem de **DAL** desenleriyle çalışır.

:::caution{title="v0.8.0 Sürümünde Geriye Dönük Uyumsuz Değişiklik"}
**GÜVENLİK: `requireContext` artık varsayılan olarak `true` değerini alır (varsayılan olarak güvenli)**

v0.8.0 sürümünden itibaren RLS eklentisi varsayılan olarak bir RLS bağlamı gerektirir. Daha önceki bir sürümden yükseltme yapıyorsanız ve uygulamanız RLS bağlamı olmadan sorgulara izin veriyorsa (ör. arka plan işleri, sistem işlemleri), eklentiyi açıkça yapılandırmanız gerekir:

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

**Bu değişiklik, tüm sorguların uygun RLS bağlamına sahip olmasını sağlayarak kazara oluşabilecek veri sızıntılarını önler.**

Ayrıntılar için [v0.7 Sürümünden Geçiş](#migration-from-v07) bölümüne bakın.
:::


## Kurulum {#installation}

```bash
npm install @kysera/rls
```

`kysely` ve `@kysera/executor` **zorunlu** eş bağımlılıklardır. `@kysera/repository` isteğe bağlı bir eş bağımlılıktır — aşağıda açıklanan değer düzeyindeki politika denetimlerini ve repository uzantılarını etkinleştiren Repository desenini (`createORM`) kullandığınızda yükleyin. `zod` isteğe bağlıdır ve yalnızca `@kysera/rls/schema` doğrulama alt yolu için gereklidir.

## Temel Kullanım {#basic-usage}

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

## Yapılandırma {#configuration}

### Eklenti Seçenekleri {#plugin-options}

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

Bu seçenekleri çalışma zamanında doğrulamak için isteğe bağlı `@kysera/rls/schema` alt yolu (`zod` gerektirir), `RLSPluginOptionsSchema` şemasını `RLSPluginOptionsInput` / `RLSPluginOptionsOutput` tipleriyle birlikte dışa aktarır.

### Güvenlik Yapılandırması (v0.8.0+) {#security-configuration-v080}

RLS eklentisi, güvenlik ve esnekliği dengelemek için birden fazla güvenlik modu sunar:

#### Güvenli Mod (Varsayılan - Önerilen) {#secure-mode-default---recommended}

**Yapılandırma:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Davranış:**
- **Eksik bağlam `RLSContextError` fırlatır** - filtrelenmemiş veritabanı erişimini önler
- Tüm sorguların uygun kullanıcı bağlamına sahip olmasını sağlar
- **Üretim uygulamaları için önerilir**

**Ne zaman kullanılır:** Çok kiracılı SaaS, kullanıcıya dönük uygulamalar, veri izolasyonunun kritik olduğu tüm sistemler.

#### Sistem İşlemleri Modu {#system-operations-mode}

**Yapılandırma:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Davranış:**
- Eksik bağlam filtrelenmemiş erişime izin verir
- Hata fırlatılmaz
- **Dikkatli kullanın** - kiracı sınırları arasında verileri açığa çıkarabilir

**Ne zaman kullanılır:** Kullanıcı bağlamına sahip olmayan arka plan işleri, sistem bakım görevleri, veri göçleri, cron işleri.

**Daha iyi alternatif:** Bunun yerine sistem bağlamını kullanın:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Savunmacı Mod {#defensive-mode}

**Yapılandırma:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Davranış:**
- Eksik bağlam uyarı günlüğe kaydeder ve **boş sonuçlar döndürür** — okuma sorguları boş döner ve UPDATE/DELETE işlemleri sıfır satırla eşleşecek şekilde daraltılır
- Güvenlidir ancak hata fırlatmaz
- RLS geçişi sırasında kullanışlıdır

**Ne zaman kullanılır:** Eski uygulamaları RLS'ye geçirirken, kademeli yaygınlaştırmaya sahip karma kod yollarında.

#### Güvenlik Matrisi {#security-matrix}

| requireContext | allowUnfilteredQueries | Eksik Bağlam Davranışı                        | Kullanım Alanı              |
|----------------|------------------------|-----------------------------------------------|-----------------------------|
| `true` (varsayılan) | Geçerli değil     | **`RLSContextError` fırlatır** (güvenli)      | Üretim uygulamaları (varsayılan) |
| `false`        | `false` (varsayılan)   | **Boş sonuç döndürür; UPDATE/DELETE sıfır satırla eşleşir** (güvenli) | RLS geçişi, savunmacı       |
| `false`        | `true`                 | **Filtrelenmemiş erişime izin verir** (⚠️ güvensiz) | Arka plan işleri, veri göçleri |

:::danger{title="Güvenlik Uyarısı"}
Yalnızca aşağıdaki durumlarda `allowUnfilteredQueries: true` kullanın:
1. Güvenlik etkilerini anlıyorsanız
2. Yerinde başka güvenlik denetimleriniz varsa (ör. ağ izolasyonu)
3. Kullanıcı bağlamı olmadan arka plan işleri veya sistem işlemleri çalıştırıyorsanız
4. Açık atlama için `rlsContext.asSystemAsync()` kullanamıyorsanız

**Bu ayar, hassas verileri kiracı sınırları ötesinde açığa çıkarabilir. Mümkün olan her durumda bunun yerine sistem bağlamını kullanın.**
:::

#### Örnekler {#examples}

**Üretim SaaS Uygulaması:**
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

**Arka Plan İşi (Seçenek 1 - Önerilen):**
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

**Arka Plan İşi (Seçenek 2 - Daha Az Güvenli):**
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

### Tablo Şeması Seçenekleri {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

`policies` dizisinin her öğesi bir `PolicyDefinition` nesnesidir — bu, tüm politika türleri tarafından paylaşılan tek bir arayüzdür (tür bazlı ayrı arayüzler yoktur):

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

Bunları nadiren elle yazarsınız — aşağıdaki [politika oluşturucular](#policy-builders) bunları döndürür.

### Atlama (Bypass) Seçenekleri Karşılaştırması {#bypass-options-comparison}

**Eklenti düzeyinde atlama** (`excludeTables`, `bypassRoles`):

- Genel olarak **tüm tablolara** uygulanır
- Eklenti başlatma sırasında ayarlanır
- Sistem tablolarını veya süper yönetici rollerini hariç tutmak için kullanışlıdır

**Tablo düzeyinde atlama** (`skipFor`):

- Yalnızca **belirli bir tabloya** uygulanır
- Tablonun şema tanımında ayarlanır
- Tabloya özgü yönetici erişimi için kullanışlıdır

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

## Politika Oluşturucular {#policy-builders}

Dört oluşturucunun tamamı isteğe bağlı son argüman olarak `options?: PolicyOptions` alır ve bir `ConditionalPolicyDefinition` (ek olarak bir etkinleştirme koşulu taşıyabilen bir `PolicyDefinition`) döndürür:

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Koşula göre izin verin. Erişime izin vermek için `true`, reddetmek için `false` döndürür.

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

**İşlemler:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'` veya bir işlem dizisi.

### deny {#deny}

Erişimi açıkça reddedin. İzin politikalarına göre önceliğe sahiptir. Erişimi reddetmek için `true` döndürür.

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

**Öncelik:** Reddetme politikalarının varsayılan önceliği `100` değeridir (izin politikalarından daha yüksektir).

### filter {#filter}

Sorgulara WHERE koşulları ekleyin. Sütun-değer çiftlerini içeren bir nesne döndürür. Filtre yüklemleri SELECT sorgularına **ve UPDATE ile DELETE ifadelerinin satır kapsamına** uygulanır — politika kayıt defteri filtreleri toplarken bildirilen işlemi yok sayar; dolayısıyla bir `filter('read', ...)`, UPDATE veya DELETE işleminin dokunabileceği satırları da daraltır.

:::warning{title="Yalnızca Senkron"}
**Filtre koşulları senkron fonksiyonlar olmalıdır.** Filtreler, sorgu oluşturma zamanında doğrudan sorgu oluşturuculara uygulandığı için asenkron filtre politikaları desteklenmez. Asenkron işlemlere ihtiyacınız varsa `allow()` veya `validate()` politikalarını kullanın.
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

**İşlemler:** Yalnızca `'read'` veya `'all'` (`'read'` olur).

**Koşul değerleri:** Düz değerler `=` karşılaştırmalarına, `null` ise `IS NULL` ifadesine derlenir. Bir SQL `IN` yan tümcesi elde etmek için doğrudan bir dizi geçin — boş bir dizi imkânsız bir koşul üretir, bu nedenle sorgu hiçbir satırla eşleşmez. Değeri `undefined` olan bir koşul hiçbir satırla eşleşmez. Bir politika kasıtlı olarak daha geniş bir kapsama izin veriyorsa anahtarı açıkça dışarıda bırakın. `{}` döndürmek o filtreden hiçbir kısıtlama eklemez.

### validate {#validate}

Oluşturma/güncelleme işlemlerinden önce girdi verilerini doğrulayın. Veriler geçerliyse `true`, aksi halde `false` döndürür.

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

**İşlemler:** `'create'`, `'update'` veya `'all'` (hem create hem de update işlemlerini kapsayacak şekilde genişler).

## Şema Tanımı {#schema-definition}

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

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` şemayı doğrular ve döndürür; tablo anahtarları tip açısından `DB` tablolarıyla sınırlandırılmıştır. Listelenen her tablo, `policies` alanını bir **dizi** olarak sağlamalıdır — bunun dışındaki herhangi bir şey (ör. `public_content: {}`) `RLSSchemaError` fırlatır. Tek başına boş bir `policies: []` dizisi de tam erişim anlamına gelmez: varsayılan `defaultDeny: true` ile bu tablodaki mutasyonlar reddedilir çünkü hiçbir allow politikası eşleşemez. Tam ve filtrelenmemiş erişim, tabloyu şemadan çıkararak (veya `excludeTables` aracılığıyla) ya da — tabloyu açıkça listede tutmak için — hiçbir filtre uygulamayan ve tüm mutasyonlara izin veren `{ policies: [], defaultDeny: false }` ile ifade edilir.

## Bağlam Yönetimi {#context-management}

RLS, elle parametre aktarmaya gerek kalmadan bağlamı asenkron işlemler boyunca otomatik olarak yaymak için Node.js `AsyncLocalStorage` kullanır.

### Bağlamı Ayarlama {#setting-context}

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

### RLS Bağlam Yapısı {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Kimlik Doğrulama Bağlam Yapısı {#auth-context-structure}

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

### Bağlam Yardımcı Metotları {#context-helper-methods}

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

### Sistem Bağlamı (RLS Atlama) {#system-context-bypass-rls}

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

**Not:** `asSystem()` ve `asSystemAsync()`, mevcut bir RLS bağlamı gerektirir ve hiç bağlam yoksa `RLSContextError` fırlatır.

## Politika Değerlendirmesi {#policy-evaluation}

### Politikalarda Kullanılabilen Bağlam {#context-available-in-policies}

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

### Politika Değerlendirme Akışı {#policy-evaluation-flow}

Başlatma sırasında eklenti, şemayı her tablonun politikalarını allow, deny, filter ve validate olarak gruplayan bir `PolicyRegistry` (ileri düzey kullanım için de dışa aktarılır) içine derler. Politikalar daha sonra işlem türüne bağlı olarak farklı şekilde değerlendirilir:

**SELECT, UPDATE ve DELETE ifadeleri için (`interceptQuery`):**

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

Sorgu yolu yalnızca **filter** politikalarını uygular. Filtreler, etkinleştirme kapıları önceden çözümlenmiş olarak `registry.getFilters(table)` üzerinden gelir — geçerli bağlam için etkin olmayan koşullu bir filtre yok sayılır. Her etkin filtrenin `getConditions(ctx)` sonucu (ör. `{ tenant_id: 1, status: 'active' }`) ifadenin `WHERE` yan tümcesine AND ile eklenir: SELECT için bu işlem okumaları sınırlar ve UPDATE/DELETE (v0.9+) için aynı yüklemler çağıranın satır kapsamı dışındaki satırları DAL dahil herhangi bir yoldan erişilemez hale getirir. INSERT için daraltılacak bir `WHERE` yan tümcesi yoktur — değer düzeyindeki denetimleri aşağıdaki repository korumasında çalışır. Bağlam eksik olduğunda eklenti `RLSContextError` fırlatır (varsayılan `requireContext: true`) veya `requireContext: false` ile `allowUnfilteredQueries` olmadan ifadenin sıfır satırla eşleşmesi için imkânsız bir yüklem ekler. Tablo bazlı `skipFor` rolleri, dönüştürücüyü eklenti düzeyindeki `bypassRoles` ile aynı şekilde atlar.

**Mutasyonlar için (`extendRepository` üzerinden create/update/delete):**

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

Önce deny politikaları değerlendirilir ve diğer her şeyi geçersiz kılar — tek bir `true` sonucu `RLSPolicyViolation` fırlatır. Validate politikalarının (yalnızca create ve update) tamamı geçmelidir. Ardından allow politikalarının en az bir eşleşmeye ihtiyacı vardır ve `defaultDeny: true`, hiç etkin allow politikası olmayan bir tablodaki tüm mutasyonları reddeder. Etkinleştirme kapıları her denetim için bir kez çözümlenir ve etkin olmayan bir allow politikası yok sayılır — bu da `defaultDeny` altında yine reddetme sonucunu doğurur.

### Politika Türü Özeti {#policy-type-summary}

| Tür          | İşlemler       | Değerlendirme           | Davranış              |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter**   | SELECT + UPDATE/DELETE satır kapsamı | `interceptQuery`        | WHERE koşulları ekler |
| **deny**     | Tüm mutasyonlar | Mutasyon korumasında ilk | true ise → fırlatır   |
| **validate** | create, update | deny sonrasında         | Tümü true olmalıdır   |
| **allow**    | Tüm mutasyonlar | En son                  | ≥1 tanesi true olmalıdır |
## Repository Uzantıları {#repository-extensions}

RLS'i Repository deseniyle kullanırken eklenti, repository'leri otomatik olarak RLS farkındalığına sahip metotlarla genişletir.

### withoutRLS {#withoutrls}

İşlemleri RLS'i atlayarak yürütün (mevcut bir bağlam gerektirir):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Eşdeğeri:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Mevcut kullanıcının bir satır üzerinde işlem yapıp yapamayacağını kontrol edin:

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

**İşlemler:** `'read'`, `'create'`, `'update'`, `'delete'`

**Döndürdüğü değer:** Erişime izin veriliyorsa `true`, aksi halde `false`. Hiçbir zaman hata fırlatmaz.

### Toplu Değişiklikler {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete`, N adet tek satırlık çağrıyla aynı değer tabanlı
politikaları uygular — toplu bir değişiklik hiçbir zaman politika atlatma yolu değildir:

- **bulkCreate**, girdi başına `validate('create')` / `allow('create')` değerlendirmesi yapar
  (herhangi bir satır getirme işlemi içermediğinden sınırsızdır).
- **bulkUpdate / bulkDelete**, etkilenen satırları TEK bir toplu SELECT sorgusuyla getirir
  (işlem başına paylaşılan satır önbelleği üzerinden; böylece denetim eklentisinin eski değerleri
  yakalamak için halihazırda getirdiği satırlar yeniden kullanılır) ve her satır için
  `allow`/`deny`/`validate` kurallarını değerlendirir. Hiçbir satırla eşleşmeyen kimlikler,
  tıpkı tek satırlık çağrılarda olduğu gibi temel metodun bulunamadı (not-found) işlemesine bırakılır.
- Söz konusu işlem için politikaları **yalnızca filtre (filter-only)** olan (ve varsayılan olarak
  reddetme uygulamayan) tablolar getirme adımını tamamen atlar — `filter()` politikaları `SELECT`,
  `UPDATE` ve `DELETE` ifadeleri için zaten SQL düzeyinde uygulanır.

Satır bazında değerlendirme `maxBulkRowChecks` (varsayılan `1000`) ile sınırlandırılmıştır. Daha büyük
bir toplu işlem, sessizce performanstan ödün vermek yerine `RLSPolicyEvaluationError` fırlatır:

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

:::caution{title="Soft-delete toplu metotları"}
Soft-delete eklentisinin kendi metotları (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) SQL düzeyinde
`filter()` politikalarıyla kapsanır, ancak değer tabanlı `allow`/`deny`
politikaları bunlar için ÇALIŞMAZ (soft-delete eklentisi repository'leri
RLS'ten sonra genişlettiği için RLS henüz var olmayan metotları sarmalayamaz).
Soft-delete erişim kurallarını `filter()` politikaları olarak ifade edin veya
bu çağrıları `canAccess()` ile denetleyin.
:::

Tek satırlık sarmalayıcılar gibi, toplu denetimler de check-then-act (önce kontrol et, sonra uygula)
yapısındadır: eşzamanlı yazıcıların kontrol ile değişiklik arasında satır sahipliğini değiştirebileceği
durumlarda (TOCTOU) bunları bir transaction içinde çalıştırın.

## Çok Kiracılı (Multi-Tenant) Desenler {#multi-tenant-patterns}

### Ayırıcı Sütun {#discriminator-column}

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
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Hata Yönetimi {#error-handling}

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

### Hata Türleri {#error-types}

Tüm RLS hataları `RLSError` sınıfından türer; bu sınıfın kendisi de `@kysera/core` içindeki `DatabaseError` sınıfından türer — dolayısıyla mevcut `instanceof DatabaseError` yakalayıcıları bunları diğer Kysera veritabanı hatalarıyla birlikte yakalar.

**`RLSPolicyViolation`**

- Erişim bir politika tarafından meşru şekilde reddedildiğinde fırlatılır
- Kullanıcının işlem için izni yoktur
- `operation`, `table`, `reason` ve isteğe bağlı olarak `policyName` alanlarını taşır (kullanıcı bilgisi içermez)
- 403 yanıtı döndürmelidir

**`RLSPolicyEvaluationError`**

- Değerlendirme sırasında bir politika koşulu hata fırlattığında oluşur
- Politika kodunun kendisinde bir hata olduğunu gösterir
- Hata ayıklama için orijinal yığın izini (stack trace) korur
- 500 yanıtı döndürmeli ve incelenmelidir

**Örnek:**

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

- RLS bağlamı eksik olduğunda fırlatılır
- İşlem kimlik doğrulaması gerektirir ancak hiçbir bağlam ayarlanmamıştır
- Varsayılan mesaj: `"No RLS context found. Ensure code runs within withRLSContext()"` (özel bir mesaj geçirilebilir)
- 401 yanıtı döndürmelidir

## DAL Deseni Desteği {#dal-pattern-support}

RLS filtrelemesi, `@kysera/executor` sorgu araya girme (interception) mekanizması aracılığıyla DAL deseniyle otomatik olarak çalışır.

### DAL ile Kullanım {#usage-with-dal}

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

### DAL ile Neler Çalışır? {#what-works-with-dal}

| Özellik                                     | DAL'da Çalışır mı? | Notlar                                     |
| ------------------------------------------- | ------------------ | ------------------------------------------ |
| `rlsContext.runAsync()`                     | ✅ Evet            | Bağlam yönetimi                            |
| `rlsContext.getContextOrNull()`             | ✅ Evet            | Bağlama erişim                             |
| `rlsContext.asSystemAsync()`                | ✅ Evet            | Sistem atlaması (bypass)                   |
| **Otomatik SELECT filtrelemesi**            | ✅ **Evet**        | `interceptQuery` aracılığıyla              |
| **UPDATE/DELETE satır kapsamı filtrelemesi** | ✅ **Evet**        | Filtre koşulları WHERE'e eklenir           |
| Değer düzeyinde değişiklik doğrulaması      | ❌ Hayır           | Yalnızca Repository (`extendRepository`)   |
| INSERT politika denetimleri                 | ❌ Hayır           | Daraltılacak WHERE yok — Repository kullanın |
| `repo.withoutRLS()`                         | ❌ Hayır           | Yalnızca Repository metodu                 |
| `repo.canAccess()`                          | ❌ Hayır           | Yalnızca Repository metodu                 |

:::warning{title="DAL üzerinden INSERT işlemleri politika denetiminden geçmez"}
Bir INSERT ifadesinde RLS'in daraltabileceği bir WHERE yan tümcesi yoktur ve builder
düzeyindeki araya girme mekanizması daha sonra `.values()` metoduna geçirilen değerleri
göremez. Ekleme işlemlerini repository'ler üzerinden yönlendirin (`allow`/`validate`/`deny`
politikalarının çalıştığı yer) veya ek güvence olarak veritabanı düzeyinde yerel RLS ekleyin.
:::

### Filtre ve Doğrulama Politikaları Karşılaştırması {#filter-vs-validation-policies}

- **Filtre politikaları** (`filter()`) **hem Repository hem de DAL'da** çalışır — `interceptQuery()`
  aracılığıyla SELECT sorgularına **ve v0.9 itibarıyla UPDATE/DELETE satır kapsamına** uygulanır
- **Doğrulama politikaları** (`allow()`, `deny()`, `validate()`) **yalnızca Repository'de** çalışır — `extendRepository()` aracılığıyla uygulanır

Kapsamlı bir karşılaştırma için [Repository ve DAL Kılavuzu](/tr/docs/guides/dal-vs-repository) sayfasına bakın.

## RLS Nasıl Çalışır? {#how-rls-works}

RLS eklentisi, sorgu dönüşümleri için `@kysera/executor` kullanarak **uygulama katmanında** satır düzeyi güvenlik uygular:

### Mimari {#architecture}

1. **createORM** veya **createExecutor**, eklenti farkındalığına sahip bir executor oluşturur
2. Executor, sorgu metotlarını yakalayan bir Proxy ile Kysely'yi sarmalar
3. Her sorgu işlemi için RLS eklentisinin `interceptQuery` kancası (hook) çağrılır
4. SELECT sorguları için filtre politikaları WHERE koşulları ekler
5. UPDATE/DELETE ifadeleri için filtre koşulları `interceptQuery` içinde WHERE yan tümcesine eklenir (v0.9); böylece değişiklikler yalnızca bağlamın görmesine izin verilen satırlara dokunabilir
6. Değer düzeyindeki değişiklik politikaları (`allow`/`deny`/`validate`) yalnızca Repository'de kalır ve `extendRepository` içinde uygulanır
7. Birleşik Plugin arayüzü sayesinde **hem Repository hem de DAL desenleriyle çalışır**

### Sorgu Araya Girme (Interception) {#query-interception}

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

- `selectFrom` → `interceptQuery` aracılığıyla otomatik filtreleme (hem Repository hem de DAL'da çalışır)
- `insertInto` → Bağlam kullanılabilir; değer düzeyindeki politika denetimleri `extendRepository` içinde çalışır (yalnızca Repository)
- `updateTable` → Filtre koşulları `interceptQuery` içinde WHERE'e eklenir (v0.9); değer düzeyindeki allow/validate politikaları yalnızca Repository'de kalır
- `deleteFrom` → Filtre koşulları `interceptQuery` içinde WHERE'e eklenir (v0.9); değer düzeyindeki allow/validate politikaları yalnızca Repository'de kalır

### Dahili Sorgular İçin getRawDb() {#getrawdb-for-internal-queries}

Mevcut satırları getirmesi gereken RLS politikaları uygulanırken (örneğin, güncelleme/silme doğrulaması için), eklenti RLS filtrelemesini atlamak ve sonsuz özyinelemeyi önlemek amacıyla `@kysera/executor` içindeki `getRawDb()` metodunu kullanır:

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

Bu sayede politika değerlendirmesi için kullanılan dahili sorguların kendilerinin RLS filtrelemesini tetiklememesi sağlanır.

:::tip{title="PostgreSQL Yerel RLS"}
Veritabanı düzeyinde zorlama — derinlemesine savunma veya executor'ı tamamen atlayan kod yollarını kapsama — için bu eklentiyi PostgreSQL'in yerel RLS özelliğiyle birleştirin. `CREATE POLICY` SQL ifadelerini elle yazmanıza gerek yoktur: [`@kysera/rls/native` alt yolu](#database-native-rls-kyserarlsnative) ifadeleri aynı şemadan üretir ve RLS bağlamını `current_setting()` değerleriyle senkronize eder.
:::

## En İyi Uygulamalar {#best-practices}

### 1. Bağlamı Her Zaman Zaman Damgasıyla Ayarlayın {#1-always-set-context-with-timestamp}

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
    await runMigration()
  }
)
```

### 3. Bağlam Gereksinimlerini Doğrulayın {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` `{ auth, request?, meta? }` seçeneklerini kabul eder, kimlik doğrulama bağlamını doğrular ve sizin için `timestamp` alanını ayarlar:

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

### 4. Politikaları Kapsamlı Şekilde Test Edin {#4-test-policies-thoroughly}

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

### 5. Hata Ayıklama İçin Adlandırılmış Politikalar Kullanın {#5-use-named-policies-for-debugging}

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

Adlandırılmış politikalar daha iyi hata mesajları ve denetim günlükleri sağlar.

## Eksiksiz Kullanım Örnekleri {#complete-usage-examples}

### Çok Kiracılı SaaS Uygulaması {#multi-tenant-saas-application}

Servisi bir kez oluşturun. Her istek için bir principal oluşturmadan önce sunucuda çağıranın kimliğini doğrulayın. İstek yükünden yazarı ve kiracıyı dışarıda tutarak `rename` metoduna yalnızca doğrulanmış gönderi kimliğini ve başlığı geçirin. HTTP katmanında `RLSPolicyViolation` hatasını yasaklı (forbidden) yanıtına dönüştürün.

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

### Rol Tabanlı Erişim Denetimi (RBAC) {#role-based-access-control-rbac}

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

### DAL Deseniyle Kullanım {#using-with-dal-pattern}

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

### CQRS-lite Deseni (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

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
## v0.7'den Geçiş {#migration-from-v07}

### Geriye Dönük Uyumsuz Değişiklik: `requireContext` Varsayılanı {#breaking-change-requirecontext-default}

**Neler değişti:**
- v0.7.x: `requireContext` varsayılan olarak `false` değerini alır (izin verici)
- v0.8.0+: `requireContext` varsayılan olarak `true` değerini alır (varsayılan olarak güvenli)

**Neden değişti:**
Önceki varsayılan değer, RLS bağlamı olmadan sorgular çalıştırılmasına izin veriyordu; bu da çok kiracılı (multi-tenant) uygulamalarda kazara veri sızıntılarına yol açabiliyordu. Yeni varsayılan değer, tüm sorguların uygun bir bağlama sahip olmasını sağlar.

**Geçiş stratejileri:**

#### Strateji 1: Her Yere RLS Bağlamı Ekleyin (Önerilen) {#strategy-1-add-rls-context-everywhere-recommended}

Uygulamanızı her zaman RLS bağlamı sağlayacak şekilde güncelleyin:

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

**Artıları:** En güvenli yöntemdir, bağlam açıkça belirtilir, eksik bağlamı çalışma zamanında yakalar
**Eksileri:** Uygulamanız genelinde kod değişiklikleri gerektirir

#### Strateji 2: Arka Plan İşleri için Sistem Bağlamı Kullanın {#strategy-2-use-system-context-for-background-jobs}

Güvenli varsayılanları koruyun ancak ayrıcalıklı işlemler için sistem bağlamı kullanın:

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

**Artıları:** Varsayılan olarak güvenlidir, ayrıcalıklı erişim niyeti açıkça belirtilir
**Eksileri:** Arka plan işlerinin sistem bağlamı içine alınmasını gerektirir

#### Strateji 3: Güvenli Varsayılanları Devre Dışı Bırakın (Önerilmez) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

`requireContext: false` değerini açıkça ayarlayarak eski davranışı geri yükleyin:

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

**Artıları:** Kod değişikliği gerektirmez
**Eksileri:** Güvenli değildir, veri sızıntısına yol açabilir, RLS'nin amacını ortadan kaldırır

**Bunu yalnızca geçiş sırasında geçici bir önlem olarak kullanın, ardından Strateji 1 veya 2'ye geçin.**

### Geriye Dönük Uyumsuz Değişiklik: `skipTables` Kaldırıldı {#breaking-change-skiptables-removed}

**v0.8.0'da neler değişti:**
- Kullanımdan kaldırılmış (deprecated) `skipTables` seçeneği kaldırıldı
- Tabloları hariç tutmak için bunun yerine `excludeTables` kullanın

**Geçiş:**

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

**Geçiş kontrol listesi:**

1. Kod tabanınızda `skipTables` araması yapın
2. Tüm kullanımları `excludeTables` ile değiştirin
3. Hariç tutulan tabloların hâlâ RLS'yi atladığını test edin

### Geçişinizi Test Etme {#testing-your-migration}

v0.8.0 sürümüne yükselttikten sonra şu senaryoları test edin:

**1. Kullanıcı Sorguları Bağlam Gerektirir**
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

**2. Sistem Bağlamı RLS'yi Atlar**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Hariç Tutulan Tablolar RLS'yi Atlar**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. Kullanıcı Bağlamı Doğru Şekilde Filtreler**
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
## Gelişmiş Özellikler {#advanced-features}

RLS eklentisi, karmaşık yetkilendirme senaryoları için kurumsal düzeyde özellikler içerir. Aşağıdaki bölümler temel yüzeyi kapsar; yardımcı türlerin ve araçların tam listesi için paketin index dışa aktarımına bakın.

### Bağlam Çözümleyiciler {#context-resolvers}

Politika değerlendirmesinden önce asenkron verileri (örneğin organizasyon üyeliklerini) önceden getirip önbelleğe alın. Bu, politikaların senkron ve hızlı kalmasını sağlar.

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

`cacheKey` belirli bir bağlam için önbelleğe almayı devre dışı bırakmak amacıyla `undefined` döndürebilir; `cacheTtl` saniye cinsindendir (varsayılan 300).

### Alan Düzeyinde Erişim Kontrolü {#field-level-access-control}

Maskeleme desteğiyle tekil sütunlara erişimi kontrol edin.

:::caution{title="Bağımsız API"}
Alan düzeyinde erişim kontrolü **`rlsPlugin()` içine bağlı değildir** — sorgular
sütunları otomatik olarak maskelemez. Kayıt defterini ve işlemciyi kendiniz oluşturun ve
sorgu sonuçları üzerinde `maskRows()` yöntemini manuel olarak çağırın.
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

Alan başına yapılandırma `{ read?, write?, maskedValue?, omitWhenHidden? }` şeklindedir (koşullar asenkron olabilir); tablo başına yapılandırma ise yapılandırılmamış alanlar için `default: 'allow' | 'deny'` ve atlama rolleri için `skipFor` seçeneklerini destekler.

**İşlemci yöntemleri** (bağlam hiçbir zaman parametre olarak geçirilmez, her zaman AsyncLocalStorage üzerinden alınır):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (veya bunlardan oluşan bir dizi)
- `validateWrite(table, data, existingRow?)` — `data` içindeki herhangi bir alan yazılabilir değilse `RLSPolicyViolation` hatası fırlatır
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — hata fırlatmak yerine yazılamayan alanları çıkarır
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

Kayıt defteri `canReadField(table, field, ctx)` ve `canWriteField(table, field, ctx)` yöntemlerini (ikisi de asenkrondur, bir `PolicyEvaluationContext` alır ve `Promise<boolean>` döndürür) ayrıca `getFieldConfig`, `getTableConfig`, `getConfiguredFields` ve `clear()` yöntemlerini sunar.

**Önceden Tanımlı Desenler:**

- `ownerOnly(ownerField = 'id')` - Yalnızca satır sahibi okuyabilir/yazabilir
- `ownerOrRoles(roles, ownerField = 'id')` - Sahip veya listelenen roller
- `rolesOnly(roles)` - Yalnızca belirtilen roller
- `readOnly(readCondition?)` - Okunabilir (isteğe bağlı olarak koşullu), hiçbir zaman yazılamaz
- `neverAccessible()` - Hiçbir zaman okunamaz veya yazılamaz (alan sonuçlardan çıkarılır)
- `maskedField(maskFn, readCondition)` - Okuma koşulu sağlanmadığı sürece `maskFn(value)` uygular
- `publicReadRestrictedWrite(writeCondition)` - Herkes okuyabilir, yazma işlemini koşul belirler

### İlişki Tabanlı Erişim Kontrolü (ReBAC) {#relationship-based-access-control-rebac}

EXISTS alt sorgularını kullanarak ilişkilere dayalı erişim tanımlayın.

:::caution{title="Bağımsız API"}
ReBAC **`rlsPlugin()` içine bağlı değildir** — ilişki politikaları yakalanan
sorgulara uygulanmaz. Kayıt defterini ve dönüştürücüyü kendiniz oluşturun ve
sorguları manuel olarak `transform()` üzerinden çalıştırın.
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

`transform(qb, table, operation = 'read')` eşleşen her ilişki politikasını sorgu oluşturucuya uygular. Hata ayıklama veya manuel SQL oluşturma için `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` bir politikanın EXISTS koşuluna ait ham `{ sql, params }` değerini döndürür.

`allowRelation(operation, relationshipPath, endCondition, options?)` ve `denyRelation(...)` uç koşulu düz bir nesne veya `(ctx) => Record<string, unknown>` fonksiyonu olarak alır — ayrı bir uç koşul türü yoktur — ayrıca isteğe bağlı `{ name?, priority? }` seçeneklerini kabul eder. Reddetme politikaları varsayılan olarak 100 önceliğine sahiptir ve `NOT EXISTS` üretir.

### Politika Bileşimi {#policy-composition}

Yeniden kullanılabilir politika şablonları oluşturun.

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

**Önceden oluşturulmuş şablonlar** (her biri, şemaya eklenen `policies` dizisine sahip bir `ReusablePolicy` döndürür):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — okumaları `tenantColumn` (varsayılan `'tenant_id'`) sütununa göre filtreler; `validateOnMutation: true` (varsayılan) ile ayrıca oluşturma işlemlerinin çağıranın kiracısını ayarladığını ve güncellemelerin bunu değiştirmediğini doğrular
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — satırın `ownerColumn` (varsayılan `'owner_id'`) sütunu çağıranla eşleştiğinde `ownerOperations` (varsayılan `['read', 'update', 'delete']`) işlemlerine izin verir; `canDelete: false` (varsayılan `true`) açık bir silme reddi ekler
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — `filterOnRead: true` (varsayılan) ile okumaları `deletedColumn` (varsayılan `'deleted_at'`) değeri null olan satırlara göre filtreler; `preventHardDelete: true` (varsayılan) silme işlemlerini reddeder
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — `publicStatuses` için herkese açık okumalara izin verir ve `statusColumn` (varsayılan `'status'`) üzerinde `editableStatuses`/`deletableStatuses` dışındaki güncelleme/silme işlemlerini reddeder
- `createAdminPolicy(roles: string[])` — belirtilen roller için tüm işlemlere izin verir

**Kendi şablonlarınızı oluşturma:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — ham politika tanımlarını adlandırılmış bir `ReusablePolicy` içine sarar
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — tek çağrıda birden fazla politika türü; `allow`/`deny` işlem anahtarlı koşul eşlemeleri, `validate` ise `{ create?, update? }` alır

**Birleştirme ve uyarlama:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — birden fazla şablonun politikalarını yeni bir ad altında birleştirir
- `extendPolicy(base, additional: PolicyDefinition[])` — bir şablona yeni politikalar ekler
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — bir şablonun politikalarını `name` değerlerine göre değiştirir

### Denetim İzi {#audit-trail}

Arabelleğe alma ve örnekleme ile tüm politika kararlarını günlüğe kaydedin.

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

### Politika Testi {#policy-testing}

Veritabanı olmadan politikalar için birim testi yazın.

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

### Koşullu Politika Etkinleştirme {#conditional-policy-activation}

Ortam, özellik bayrağı veya zaman kısıtlamalı davranışlar için politikalara etkinleştirme koşulları ekleyin.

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

Her yardımcı, `policyFn` tarafından döndürülen politikayı sarar ve `activationCondition` alanını ayarlar — bu, oluşturucuların doğrudan `options.condition` üzerinden kabul ettiği alanın aynısıdır:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Etkinleştirme koşulları, bağımsız bir tür olan `PolicyActivationContext` alır (bu tür `PolicyEvaluationContext` türünü **genişletmez**):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` politikaların çözümlendiği her çağrıda yürütme zamanında etkinleştirme koşullarını değerlendirir. Koşulu `false` döndüren bir politika o çağrı için **yokmuş** gibi değerlendirilir: `defaultDeny` altında bulunmayan bir `allow` yine reddeder; bulunmayan bir `deny`/`filter`/`validate` ise yalnızca kısıtlama uygulamaz.

Etkinleştirme bağlamı her çağrıda şu kaynaklardan oluşturulur:

- `environment` — eklentinin `activation.environment` seçeneği; belirtilmezse `NODE_ENV` ortam değişkenine geri döner
- `features` — eklentinin `activation.features` seçeneği (özellik bayraklarının ortam değişkeni yedeği yoktur)
- `timestamp` — sorgu/değişiklik anındaki geçerli zaman (böylece `whenTimeRange` kısıtlamaları bağlamın oluşturulma zamanını değil saati izler)
- `auth` / `meta` — etkin RLS bağlamı; `meta`, eklentinin statik `activation.meta` değerini bağlamın istek başına `meta` değeriyle birleştirir (çakışmalarda bağlam önceliklidir)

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

:::info{title="Yalnızca senkron, hatada etkin kalır"}
Etkinleştirme koşulları **senkron** olmalıdır — sorgu dönüştürme sırasında çalışırlar. Asenkron koşullar eklenti başlatılırken (veya `async` olmayan bir fonksiyon Promise döndürürse ilk kullanımda) `RLSSchemaError` ile reddedilir. **Hata fırlatan** bir koşul güvenli tarafta kalarak başarısız olur: politika **etkin** olarak değerlendirilir — bozuk bir kontrolün erişimi sessizce genişletmemesi için en kısıtlayıcı yorum uygulanır — ve hata eklenti günlükleyicisi üzerinden kaydedilir. Asenkron girdileri (bayrak servisleri, yapılandırma depoları) politikayı tanımlamadan önce çözümleyin ve sonucu closure içine alın.
:::

### Veritabanına Özgü RLS (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

`@kysera/rls/native` alt yolu aynı şemadan PostgreSQL'e özgü RLS üretir; böylece yürütücüyü atlayan bağlantılar için bile veritabanı yalıtımı uygular:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` ve `CREATE POLICY` ifadelerini üretir; `generateDropStatements(schema, options?)` ise kaldırma ifadelerini oluşturur. Yalnızca `using` / `withCheck` SQL'i taşıyan `allow`/`deny` politikaları çevrilir (`deny` `AS RESTRICTIVE`, `role` ise `TO` yan tümcesi olur) — `filter`/`validate` politikaları uygulama tarafında kalır. Seçenekler: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` üreticiyi eksiksiz bir up/down migration betiğine sarar.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — yerel politikaların `current_setting()` ile okuyabilmesi için `set_config(..., true)` (işlem kapsamlı) aracılığıyla `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` ve `app.is_system` ayarlarını yapar.
- `clearPostgresContext(db)` — bu ayarları sıfırlar.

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

## Ayrıca Bakınız {#see-also}

- [Eklentiye Genel Bakış](/tr/docs/plugins/overview)
- [Eklenti Yazma Kılavuzu](/tr/docs/plugins/authoring-guide)
- [@kysera/rls API Referansı](/tr/docs/api/rls)
- [@kysera/executor API Referansı](/tr/docs/api/executor)
- [@kysera/dal API Referansı](/tr/docs/api/dal)
- [Repository ve DAL Karşılaştırma Kılavuzu](/tr/docs/guides/dal-vs-repository)
