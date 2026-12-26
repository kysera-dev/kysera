---
title: "Keamanan Tingkat Baris (Row-Level Security)"
description: "Plugin keamanan tingkat baris untuk aplikasi multi-tenant"
slug: "/id/docs/plugins/rls"
locale: "id"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Plugin Row-Level Security (RLS) {#row-level-security-rls-plugin}

Terapkan kebijakan otorisasi deklaratif untuk aplikasi multi-tenant dengan transformasi kueri otomatis menggunakan AsyncLocalStorage untuk propagasi konteks.

Plugin RLS menggunakan antarmuka Plugin `@kysera/executor` yang terpadu dan bekerja dengan pola **Repository** maupun **DAL** melalui intersepsi kueri.

:::caution{title="Perubahan Mendobrak (Breaking Change) di v0.8.0"}
**KEAMANAN: `requireContext` kini bernilai default `true` (aman secara default)**

Mulai v0.8.0, plugin RLS mewajibkan adanya konteks RLS secara default. Jika Anda melakukan upgrade dari versi sebelumnya dan aplikasi Anda mengizinkan kueri tanpa konteks RLS (misalnya, background job, operasi sistem), Anda perlu mengonfigurasi plugin secara eksplisit:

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

**Perubahan ini mencegah kebocoran data yang tidak disengaja dengan memastikan semua kueri memiliki konteks RLS yang tepat.**

Lihat [Migrasi dari v0.7](#migration-from-v07) untuk detailnya.
:::


## Instalasi {#installation}

```bash
npm install @kysera/rls
```

`kysely` dan `@kysera/executor` adalah peer dependency **wajib**. `@kysera/repository` adalah peer opsional — instal saat Anda menggunakan pola Repository (`createORM`), yang membuka pemeriksaan kebijakan tingkat nilai dan ekstensi repositori yang dijelaskan di bawah ini. `zod` bersifat opsional dan hanya diperlukan untuk subpath validasi `@kysera/rls/schema`.

## Penggunaan Dasar {#basic-usage}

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

## Konfigurasi {#configuration}

### Opsi Plugin {#plugin-options}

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

Untuk memvalidasi opsi ini saat runtime, subpath opsional `@kysera/rls/schema` (memerlukan `zod`) mengekspor `RLSPluginOptionsSchema` beserta tipe `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`.

### Konfigurasi Keamanan (v0.8.0+) {#security-configuration-v080}

Plugin RLS menyediakan beberapa mode keamanan untuk menyeimbangkan keamanan dan fleksibilitas:

#### Mode Aman (Default - Direkomendasikan) {#secure-mode-default---recommended}

**Konfigurasi:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Perilaku:**
- **Konteks yang hilang melempar `RLSContextError`** - mencegah akses database tanpa filter
- Memastikan semua kueri memiliki konteks pengguna yang tepat
- **Direkomendasikan untuk aplikasi produksi**

**Kapan digunakan:** SaaS multi-tenant, aplikasi yang berhadapan langsung dengan pengguna, sistem apa pun di mana isolasi data bersifat kritis.

#### Mode Operasi Sistem {#system-operations-mode}

**Konfigurasi:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Perilaku:**
- Konteks yang hilang mengizinkan akses tanpa filter
- Tidak ada error yang dilempar
- **Gunakan dengan hati-hati** - dapat mengekspos data melintasi batas tenant

**Kapan digunakan:** Background job, tugas pemeliharaan sistem, migrasi data, cron job yang tidak memiliki konteks pengguna.

**Alternatif yang lebih baik:** Gunakan konteks sistem sebagai gantinya:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Mode Defensif {#defensive-mode}

**Konfigurasi:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Perilaku:**
- Konteks yang hilang mencatat peringatan dan **mengembalikan hasil kosong** — operasi baca mengembalikan hasil kosong, dan UPDATE/DELETE dipersempit agar tidak cocok dengan baris mana pun
- Aman tetapi tidak melempar error
- Berguna selama migrasi RLS

**Kapan digunakan:** Transisi aplikasi lama ke RLS, jalur kode campuran dengan peluncuran bertahap.

#### Matriks Keamanan {#security-matrix}

| requireContext | allowUnfilteredQueries | Perilaku Saat Konteks Hilang | Kasus Penggunaan |
|----------------|------------------------|------------------------------|------------------|
| `true` (default) | N/A                  | **Melempar `RLSContextError`** (aman) | Aplikasi produksi (default) |
| `false`        | `false` (default)    | **Mengembalikan hasil kosong; UPDATE/DELETE tidak cocok dengan baris mana pun** (aman) | Migrasi RLS, defensif |
| `false`        | `true`               | **Mengizinkan akses tanpa filter** (⚠️ tidak aman) | Background job, migrasi |

:::danger{title="Peringatan Keamanan"}
Hanya gunakan `allowUnfilteredQueries: true` jika Anda:
1. Memahami implikasi keamanannya
2. Memiliki kontrol keamanan lain yang diterapkan (misalnya, isolasi jaringan)
3. Menjalankan background job atau operasi sistem tanpa konteks pengguna
4. Tidak dapat menggunakan `rlsContext.asSystemAsync()` untuk bypass eksplisit

**Pengaturan ini dapat mengekspos data sensitif melintasi batas tenant. Gunakan konteks sistem sebagai gantinya kapan pun memungkinkan.**
:::

#### Contoh {#examples}

**Aplikasi SaaS Produksi:**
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

**Background Job (Opsi 1 - Direkomendasikan):**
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

**Background Job (Opsi 2 - Kurang Aman):**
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

### Opsi Skema Tabel {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Setiap elemen dari `policies` adalah `PolicyDefinition` — satu antarmuka tunggal yang digunakan bersama oleh semua jenis kebijakan (tidak ada antarmuka per jenis):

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

Anda jarang perlu menulis ini secara manual — [pembuat kebijakan](#policy-builders) di bawah ini mengembalikannya.

### Perbandingan Opsi Bypass {#bypass-options-comparison}

**Bypass tingkat plugin** (`excludeTables`, `bypassRoles`):

- Berlaku untuk **semua tabel** secara global
- Diatur saat inisialisasi plugin
- Berguna untuk mengecualikan tabel sistem atau peran super-admin

**Bypass tingkat tabel** (`skipFor`):

- Berlaku untuk **tabel tertentu** saja
- Diatur dalam definisi skema tabel
- Berguna untuk akses admin khusus tabel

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

## Pembuat Kebijakan (Policy Builders) {#policy-builders}

Keempat builder mengambil argumen akhir opsional `options?: PolicyOptions` dan mengembalikan `ConditionalPolicyDefinition` (sebuah `PolicyDefinition` yang juga dapat membawa kondisi aktivasi):

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Berikan izin berdasarkan kondisi. Mengembalikan `true` untuk mengizinkan akses, `false` untuk menolak.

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

**Operasi:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'`, atau array operasi.

### deny {#deny}

Tolak akses secara eksplisit. Memiliki prioritas lebih tinggi daripada kebijakan allow. Mengembalikan `true` untuk menolak akses.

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

**Prioritas:** Kebijakan deny memiliki prioritas default `100` (lebih tinggi daripada kebijakan allow).

### filter {#filter}

Tambahkan kondisi WHERE ke kueri. Mengembalikan objek dengan pasangan kolom-nilai. Predikat filter diterapkan ke kueri SELECT **dan ke cakupan baris pernyataan UPDATE dan DELETE** — registri kebijakan mengabaikan operasi yang dideklarasikan saat mengumpulkan filter, sehingga `filter('read', ...)` juga mempersempit baris mana yang dapat disentuh oleh UPDATE atau DELETE.

:::warning{title="Hanya Sinkron"}
**Kondisi filter harus berupa fungsi sinkron.** Kebijakan filter asinkron tidak didukung karena filter diterapkan langsung ke query builder pada waktu konstruksi kueri. Gunakan kebijakan `allow()` atau `validate()` jika Anda memerlukan operasi asinkron.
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

**Operasi:** Hanya `'read'` atau `'all'` (yang menjadi `'read'`).

**Nilai kondisi:** nilai biasa dikompilasi menjadi perbandingan `=` dan `null` menjadi `IS NULL`. Teruskan array secara langsung untuk mendapatkan klausa SQL `IN` — array kosong menghasilkan kondisi yang tidak mungkin terpenuhi, sehingga kueri tidak cocok dengan baris mana pun. Kondisi yang nilainya `undefined` tidak cocok dengan baris mana pun. Hilangkan kunci secara eksplisit ketika sebuah kebijakan sengaja mengizinkan cakupan yang lebih luas. Mengembalikan `{}` tidak menambahkan batasan apa pun dari filter tersebut.

### validate {#validate}

Validasi data input sebelum operasi create/update. Mengembalikan `true` jika data valid, `false` jika tidak.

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

**Operasi:** `'create'`, `'update'`, atau `'all'` (diperluas ke create dan update sekaligus).

## Definisi Skema {#schema-definition}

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

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` memvalidasi skema dan mengembalikannya; kunci tabel dibatasi secara tipe ke tabel-tabel dalam `DB`. Setiap tabel yang terdaftar harus menyediakan `policies` sebagai **array** — selain itu (misalnya `public_content: {}`) akan melempar `RLSSchemaError`. Array `policies: []` yang kosong saja juga bukan berarti akses penuh: dengan default `defaultDeny: true`, mutasi pada tabel tersebut ditolak karena tidak ada kebijakan allow yang pernah cocok. Akses penuh tanpa filter dinyatakan dengan menghilangkan tabel dari skema (atau melalui `excludeTables`), atau — agar tabel tetap tercantum secara eksplisit — `{ policies: [], defaultDeny: false }`, yang tidak menerapkan filter dan mengizinkan semua mutasi.

## Manajemen Konteks {#context-management}

RLS menggunakan `AsyncLocalStorage` dari Node.js untuk mempropagasi konteks secara otomatis melalui operasi asinkron tanpa meneruskan parameter secara manual.

### Mengatur Konteks {#setting-context}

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

### Struktur Konteks RLS {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Struktur Konteks Auth {#auth-context-structure}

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

### Metode Pembantu Konteks {#context-helper-methods}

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

### Konteks Sistem (Bypass RLS) {#system-context-bypass-rls}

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

**Catatan:** `asSystem()` dan `asSystemAsync()` memerlukan konteks RLS yang sudah ada dan melempar `RLSContextError` jika tidak ada.

## Evaluasi Kebijakan {#policy-evaluation}

### Konteks yang Tersedia di Kebijakan {#context-available-in-policies}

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

### Alur Evaluasi Kebijakan {#policy-evaluation-flow}

Pada saat inisialisasi, plugin mengompilasi skema menjadi `PolicyRegistry` (juga diekspor untuk penggunaan tingkat lanjut), yang mengelompokkan kebijakan setiap tabel menjadi allow, deny, filter, dan validate. Kebijakan kemudian dievaluasi secara berbeda tergantung pada jenis operasinya:

**Untuk pernyataan SELECT, UPDATE, dan DELETE (`interceptQuery`):**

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

Jalur kueri hanya menerapkan kebijakan **filter**. Filter berasal dari `registry.getFilters(table)` dengan gerbang aktivasi yang sudah diselesaikan — filter bersyarat yang tidak aktif untuk konteks saat ini dianggap tidak ada. Hasil `getConditions(ctx)` dari setiap filter aktif (misalnya `{ tenant_id: 1, status: 'active' }`) digabungkan dengan AND ke dalam klausa `WHERE` pernyataan: untuk SELECT hal ini membatasi cakupan baca, dan untuk UPDATE/DELETE (v0.9+) predikat yang sama membuat baris di luar cakupan baris pemanggil tidak dapat disentuh melalui jalur mana pun, termasuk DAL. INSERT tidak memiliki klausa `WHERE` untuk dipersempit — pemeriksaan tingkat nilainya berjalan di guard repositori di bawah ini. Saat konteks hilang, plugin melempar `RLSContextError` (default `requireContext: true`) atau, dengan `requireContext: false` dan tanpa `allowUnfilteredQueries`, menambahkan predikat yang tidak mungkin terpenuhi sehingga pernyataan tidak cocok dengan baris mana pun. Peran `skipFor` per tabel melewati transformer dengan cara yang sama seperti `bypassRoles` tingkat plugin.

**Untuk mutasi (create/update/delete melalui `extendRepository`):**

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

Kebijakan deny dievaluasi terlebih dahulu dan mengesampingkan yang lainnya — satu saja nilai `true` akan melempar `RLSPolicyViolation`. Kebijakan validate (hanya create dan update) semuanya harus lolos. Kebijakan allow kemudian memerlukan setidaknya satu kecocokan, dan `defaultDeny: true` menolak setiap mutasi pada tabel yang sama sekali tidak memiliki kebijakan allow aktif. Gerbang aktivasi diselesaikan sekali per pemeriksaan, dan kebijakan allow yang tidak aktif dihitung sebagai tidak ada — yang di bawah `defaultDeny` tetap ditolak.

### Ringkasan Tipe Kebijakan {#policy-type-summary}

| Tipe         | Operasi        | Evaluasi                | Perilaku              |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter**   | SELECT + cakupan baris UPDATE/DELETE | `interceptQuery` | Menambahkan kondisi WHERE |
| **deny**     | Semua mutasi   | Pertama di guard mutasi | Jika true → lempar error |
| **validate** | create, update | Setelah deny            | Semua harus true      |
| **allow**    | Semua mutasi   | Terakhir                | ≥1 harus true         |
## Ekstensi Repository {#repository-extensions}

Saat menggunakan RLS dengan pola Repository, plugin secara otomatis memperluas repository dengan metode yang sadar-RLS.

### withoutRLS {#withoutrls}

Menjalankan operasi dengan melewati RLS (memerlukan konteks yang sudah ada):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Setara dengan:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Memeriksa apakah pengguna saat ini dapat melakukan operasi pada suatu baris:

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

**Operasi:** `'read'`, `'create'`, `'update'`, `'delete'`

**Mengembalikan:** `true` jika akses diizinkan, `false` jika tidak. Tidak pernah melempar error.

### Mutasi Massal {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` menerapkan kebijakan berbasis nilai yang sama
dengan N pemanggilan baris tunggal — mutasi massal tidak pernah menjadi jalan pintas kebijakan:

- **bulkCreate** mengevaluasi `validate('create')` / `allow('create')` per input
  (tidak ada pengambilan baris yang terlibat, sehingga tidak dibatasi).
- **bulkUpdate / bulkDelete** mengambil baris yang terpengaruh dalam SATU SELECT batch
  (melalui cache baris per operasi bersama, sehingga baris yang sudah diambil oleh
  plugin audit untuk menangkap nilai lama digunakan kembali) dan mengevaluasi
  `allow`/`deny`/`validate` per baris. ID yang tidak cocok dengan baris mana pun diserahkan ke
  penanganan not-found dari metode dasar, persis seperti pemanggilan baris tunggal.
- Tabel yang kebijakannya untuk operasi tersebut **hanya berupa filter** (dan bukan
  default-deny) melewati pengambilan baris sepenuhnya — kebijakan `filter()` sudah
  diterapkan di SQL untuk pernyataan `SELECT`, `UPDATE`, dan `DELETE`.

Evaluasi per baris dibatasi oleh `maxBulkRowChecks` (default `1000`). Batch yang lebih
besar akan melempar `RLSPolicyEvaluationError` alih-alih menurun secara diam-diam:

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

:::caution{title="Metode bulk soft-delete"}
Metode milik plugin soft-delete itu sendiri (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) dibatasi cakupannya
oleh kebijakan `filter()` pada level SQL, tetapi kebijakan `allow`/`deny` berbasis nilai
TIDAK berjalan untuk metode-metode tersebut (plugin soft-delete memperluas repository
setelah RLS, sehingga RLS tidak dapat membungkus metode yang belum ada). Nyatakan
aturan akses soft-delete sebagai kebijakan `filter()`, atau lindungi pemanggilan tersebut dengan
`canAccess()`.
:::

Seperti pembungkus baris tunggal, pemeriksaan massal bersifat check-then-act: jalankan di dalam
transaksi ketika penulis konkuren dapat mengubah kepemilikan baris di antara
pemeriksaan dan mutasi (TOCTOU).

## Pola Multi-Tenant {#multi-tenant-patterns}

### Kolom Diskriminator {#discriminator-column}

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

### Ekstraksi Subdomain {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Penanganan Error {#error-handling}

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

### Jenis Error {#error-types}

Semua error RLS memperluas `RLSError`, yang itu sendiri memperluas `DatabaseError` dari `@kysera/core` — sehingga penanganan `instanceof DatabaseError` yang sudah ada akan menangkapnya bersama error database Kysera lainnya.

**`RLSPolicyViolation`**

- Dilempar ketika akses secara sah ditolak oleh kebijakan
- Pengguna tidak memiliki izin untuk operasi tersebut
- Membawa `operation`, `table`, `reason`, dan secara opsional `policyName` (tanpa informasi pengguna)
- Seharusnya menghasilkan respons 403

**`RLSPolicyEvaluationError`**

- Dilempar ketika kondisi kebijakan melempar error saat evaluasi
- Menunjukkan adanya bug pada kode kebijakan itu sendiri
- Mempertahankan stack trace asli untuk debugging
- Seharusnya menghasilkan respons 500 dan investigasi

**Contoh:**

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

- Dilempar ketika konteks RLS tidak ada
- Operasi memerlukan autentikasi tetapi tidak ada konteks yang ditetapkan
- Pesan default: `"No RLS context found. Ensure code runs within withRLSContext()"` (pesan kustom dapat diteruskan)
- Seharusnya menghasilkan respons 401

## Dukungan Pola DAL {#dal-pattern-support}

Penyaringan RLS bekerja secara otomatis dengan pola DAL melalui intersepsi kueri `@kysera/executor`.

### Penggunaan dengan DAL {#usage-with-dal}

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

### Apa yang Berfungsi dengan DAL {#what-works-with-dal}

| Fitur                                      | Berfungsi di DAL? | Catatan                                                |
| ------------------------------------------ | ----------------- | ------------------------------------------------------ |
| `rlsContext.runAsync()`                    | ✅ Ya             | Manajemen konteks                                      |
| `rlsContext.getContextOrNull()`            | ✅ Ya             | Akses konteks                                          |
| `rlsContext.asSystemAsync()`               | ✅ Ya             | Pintasan sistem                                        |
| **Penyaringan SELECT otomatis**            | ✅ **Ya**         | Melalui `interceptQuery`                               |
| **Penyaringan cakupan baris UPDATE/DELETE** | ✅ **Ya**         | Predikat filter ditambahkan ke WHERE                   |
| Validasi mutasi level nilai                | ❌ Tidak          | Hanya Repository (`extendRepository`)                  |
| Pemeriksaan kebijakan INSERT               | ❌ Tidak          | Tidak ada WHERE untuk dipersempit — gunakan Repository |
| `repo.withoutRLS()`                        | ❌ Tidak          | Hanya metode Repository                                |
| `repo.canAccess()`                         | ❌ Tidak          | Hanya metode Repository                                |

:::warning{title="INSERT melalui DAL tidak diperiksa kebijakannya"}
Pernyataan INSERT tidak memiliki klausa WHERE untuk dipersempit oleh RLS, dan intersepsi
level builder tidak dapat melihat nilai yang diteruskan kemudian ke `.values()`. Arahkan insert
melalui repository (tempat kebijakan `allow`/`validate`/`deny` dijalankan), atau tambahkan
RLS native database sebagai pengaman cadangan.
:::

### Kebijakan Filter vs Validasi {#filter-vs-validation-policies}

- **Kebijakan filter** (`filter()`) berfungsi di **Repository maupun DAL** — diterapkan melalui `interceptQuery()`
  ke SELECT **dan, sejak v0.9, ke cakupan baris UPDATE/DELETE**
- **Kebijakan validasi** (`allow()`, `deny()`, `validate()`) hanya berfungsi di **Repository** — diterapkan melalui `extendRepository()`

Untuk perbandingan lengkap, lihat [Panduan Repository vs DAL](/id/docs/guides/dal-vs-repository).

## Cara Kerja RLS {#how-rls-works}

Plugin RLS mengimplementasikan row-level security pada **lapisan aplikasi** menggunakan `@kysera/executor` untuk transformasi kueri:

### Arsitektur {#architecture}

1. **createORM** atau **createExecutor** membuat executor yang sadar-plugin
2. Executor membungkus Kysely dengan Proxy yang mengintersepsi metode kueri
3. Hook `interceptQuery` milik plugin RLS dipanggil untuk setiap operasi kueri
4. Untuk kueri SELECT, kebijakan filter menambahkan kondisi WHERE
5. Untuk pernyataan UPDATE/DELETE, predikat filter ditambahkan ke klausa WHERE di `interceptQuery` (v0.9), sehingga mutasi hanya dapat menyentuh baris yang diizinkan untuk dilihat oleh konteks
6. Kebijakan mutasi level nilai (`allow`/`deny`/`validate`) tetap hanya untuk Repository, diterapkan di `extendRepository`
7. **Berfungsi dengan pola Repository maupun DAL** melalui antarmuka Plugin terpadu

### Intersepsi Kueri {#query-interception}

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

**Operasi yang diintersepsi:**

- `selectFrom` → Penyaringan otomatis melalui `interceptQuery` (berfungsi di Repository maupun DAL)
- `insertInto` → Konteks tersedia; pemeriksaan kebijakan level nilai berjalan di `extendRepository` (hanya Repository)
- `updateTable` → Predikat filter ditambahkan ke WHERE di `interceptQuery` (v0.9); kebijakan allow/validate level nilai tetap hanya untuk Repository
- `deleteFrom` → Predikat filter ditambahkan ke WHERE di `interceptQuery` (v0.9); kebijakan allow/validate level nilai tetap hanya untuk Repository

### getRawDb() untuk Kueri Internal {#getrawdb-for-internal-queries}

Saat mengimplementasikan kebijakan RLS yang perlu mengambil baris yang ada (misalnya, untuk validasi update/delete), plugin menggunakan `getRawDb()` dari `@kysera/executor` untuk melewati penyaringan RLS dan mencegah rekursi tak terbatas:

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

Hal ini memastikan bahwa kueri internal yang digunakan untuk evaluasi kebijakan tidak memicu penyaringan RLS itu sendiri.

:::tip{title="RLS Native PostgreSQL"}
Untuk penegakan di level database — pertahanan berlapis, atau cakupan jalur kode yang melewati executor sepenuhnya — gabungkan plugin ini dengan RLS native PostgreSQL. Anda tidak perlu menulis SQL `CREATE POLICY` secara manual: [subpath `@kysera/rls/native`](#database-native-rls-kyserarlsnative) menghasilkan pernyataan tersebut dari skema yang sama dan menyinkronkan konteks RLS ke nilai `current_setting()`.
:::

## Praktik Terbaik {#best-practices}

### 1. Selalu Tetapkan Konteks dengan Timestamp {#1-always-set-context-with-timestamp}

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

### 2. Gunakan Konteks Sistem Seperlunya {#2-use-system-context-sparingly}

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

### 3. Validasi Persyaratan Konteks {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` menerima `{ auth, request?, meta? }`, memvalidasi konteks auth, dan menetapkan `timestamp` untuk Anda:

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

### 4. Uji Kebijakan Secara Menyeluruh {#4-test-policies-thoroughly}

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

### 5. Gunakan Kebijakan Bernama untuk Debugging {#5-use-named-policies-for-debugging}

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

Kebijakan bernama memberikan pesan error dan log audit yang lebih baik.

## Contoh Penggunaan Lengkap {#complete-usage-examples}

### Aplikasi SaaS Multi-Tenant {#multi-tenant-saas-application}

Bangun layanan sekali. Autentikasi pemanggil di server sebelum membuat principal untuk setiap permintaan. Teruskan hanya ID postingan dan judul yang telah divalidasi ke `rename`, sambil menjaga author dan tenant di luar payload permintaan. Terjemahkan `RLSPolicyViolation` menjadi respons forbidden di lapisan HTTP.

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

### Kontrol Akses Berbasis Peran (RBAC) {#role-based-access-control-rbac}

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

### Menggunakan dengan Pola DAL {#using-with-dal-pattern}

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

### Pola CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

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
## Migrasi dari v0.7 {#migration-from-v07}

### Perubahan Besar: Default `requireContext` {#breaking-change-requirecontext-default}

**Yang berubah:**
- v0.7.x: `requireContext` secara default bernilai `false` (permisif)
- v0.8.0+: `requireContext` secara default bernilai `true` (aman secara default)

**Mengapa ini berubah:**
Nilai default sebelumnya mengizinkan kueri tanpa konteks RLS, yang dapat menyebabkan kebocoran data yang tidak disengaja pada aplikasi multi-tenant. Nilai default yang baru memastikan semua kueri memiliki konteks yang tepat.

**Strategi migrasi:**

#### Strategi 1: Tambahkan Konteks RLS di Mana Saja (Direkomendasikan) {#strategy-1-add-rls-context-everywhere-recommended}

Perbarui aplikasi Anda agar selalu menyediakan konteks RLS:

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

**Kelebihan:** Paling aman, konteks eksplisit, menangkap konteks yang hilang saat runtime
**Kekurangan:** Memerlukan perubahan kode di seluruh aplikasi Anda

#### Strategi 2: Gunakan Konteks Sistem untuk Background Job {#strategy-2-use-system-context-for-background-jobs}

Pertahankan default yang aman, tetapi gunakan konteks sistem untuk operasi berhak akses khusus:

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

**Kelebihan:** Aman secara default, niat eksplisit untuk akses berhak khusus
**Kekurangan:** Memerlukan pembungkusan background job di dalam konteks sistem

#### Strategi 3: Menonaktifkan Default yang Aman (Tidak Direkomendasikan) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Kembalikan perilaku lama dengan menetapkan `requireContext: false` secara eksplisit:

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

**Kelebihan:** Tidak memerlukan perubahan kode
**Kekurangan:** Tidak aman, dapat membocorkan data, menghilangkan tujuan RLS

**Gunakan ini hanya sebagai langkah sementara selama migrasi, lalu beralihlah ke Strategi 1 atau 2.**

### Perubahan Besar: `skipTables` Dihapus {#breaking-change-skiptables-removed}

**Yang berubah di v0.8.0:**
- Opsi `skipTables` yang telah usang (deprecated) telah dihapus
- Gunakan `excludeTables` sebagai gantinya untuk pengecualian tabel

**Migrasi:**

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

**Daftar periksa migrasi:**

1. Cari `skipTables` di basis kode Anda
2. Ganti semua kemunculannya dengan `excludeTables`
3. Uji bahwa tabel yang dikecualikan tetap melewati RLS

### Menguji Migrasi Anda {#testing-your-migration}

Setelah melakukan upgrade ke v0.8.0, uji skenario berikut:

**1. Kueri Pengguna Memerlukan Konteks**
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

**2. Konteks Sistem Melewati RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Tabel yang Dikecualikan Melewati RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. Konteks Pengguna Memfilter dengan Benar**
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
## Fitur Lanjutan {#advanced-features}

Plugin RLS menyertakan fitur kelas enterprise untuk skenario otorisasi yang kompleks. Bagian di bawah ini membahas permukaan API utama; lihat ekspor indeks paket untuk rangkaian lengkap tipe pembantu dan utilitas.

### Resolver Konteks {#context-resolvers}

Ambil lebih dulu (pre-fetch) dan simpan sementara (cache) data asinkron (seperti keanggotaan organisasi) sebelum evaluasi kebijakan. Hal ini menjaga kebijakan tetap sinkron dan cepat.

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

`cacheKey` dapat mengembalikan `undefined` untuk menonaktifkan caching bagi konteks tertentu; `cacheTtl` dinyatakan dalam detik (default 300).

### Kontrol Akses Tingkat Field {#field-level-access-control}

Kontrol akses ke kolom individual dengan dukungan masking.

:::caution{title="API Mandiri"}
Kontrol akses tingkat field **tidak terhubung ke dalam `rlsPlugin()`** — kueri tidak
melakukan masking kolom secara otomatis. Buat registri dan prosesornya sendiri lalu panggil
`maskRows()` pada hasil kueri secara manual.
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

Konfigurasi per field adalah `{ read?, write?, maskedValue?, omitWhenHidden? }` (kondisi dapat bersifat asinkron); konfigurasi per tabel mendukung `default: 'allow' | 'deny'` untuk field yang tidak dikonfigurasi dan peran bypass `skipFor`.

**Metode prosesor** (konteks selalu berasal dari AsyncLocalStorage, tidak pernah sebagai parameter):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (atau lariknya)
- `validateWrite(table, data, existingRow?)` — melempar `RLSPolicyViolation` jika ada field dalam `data` yang tidak dapat ditulis
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — menghapus field yang tidak dapat ditulis alih-alih melempar error
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

Registri menyediakan `canReadField(table, field, ctx)` dan `canWriteField(table, field, ctx)` — keduanya bersifat asinkron, menerima `PolicyEvaluationContext` dan mengembalikan `Promise<boolean>` — serta `getFieldConfig`, `getTableConfig`, `getConfiguredFields`, dan `clear()`.

**Pola Bawaan:**

- `ownerOnly(ownerField = 'id')` - Hanya pemilik baris yang dapat membaca/menulis
- `ownerOrRoles(roles, ownerField = 'id')` - Pemilik atau peran yang tercantum
- `rolesOnly(roles)` - Hanya peran yang ditentukan
- `readOnly(readCondition?)` - Dapat dibaca (secara opsional dibatasi kondisi), tidak pernah dapat ditulis
- `neverAccessible()` - Tidak pernah dapat dibaca atau ditulis (field dihilangkan dari hasil)
- `maskedField(maskFn, readCondition)` - Menerapkan `maskFn(value)` kecuali kondisi baca terpenuhi
- `publicReadRestrictedWrite(writeCondition)` - Siapa saja dapat membaca, kondisi membatasi penulisan

### Kontrol Akses Berbasis Relasi (ReBAC) {#relationship-based-access-control-rebac}

Tentukan akses berdasarkan relasi menggunakan subkueri EXISTS.

:::caution{title="API Mandiri"}
ReBAC **tidak terhubung ke dalam `rlsPlugin()`** — kebijakan relasi tidak
diterapkan pada kueri yang diintersepsi. Buat registri dan transformer sendiri
lalu jalankan kueri melalui `transform()` secara manual.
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

`transform(qb, table, operation = 'read')` menerapkan setiap kebijakan relasi yang cocok ke query builder. Untuk debugging atau penyusunan SQL secara manual, `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` mengembalikan `{ sql, params }` mentah untuk kondisi EXISTS satu kebijakan.

`allowRelation(operation, relationshipPath, endCondition, options?)` dan `denyRelation(...)` menerima kondisi akhir baik sebagai objek biasa maupun fungsi `(ctx) => Record<string, unknown>` — tidak ada tipe kondisi akhir khusus — ditambah `{ name?, priority? }` opsional. Kebijakan deny memiliki prioritas default 100 dan menghasilkan `NOT EXISTS`.

### Komposisi Kebijakan {#policy-composition}

Buat templat kebijakan yang dapat digunakan kembali.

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

**Templat bawaan** (masing-masing mengembalikan `ReusablePolicy` yang larik `policies`-nya langsung masuk ke skema):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — memfilter pembacaan berdasarkan `tenantColumn` (default `'tenant_id'`); dengan `validateOnMutation: true` (default) juga memvalidasi bahwa operasi create menetapkan tenant pemanggil dan update tidak mengubahnya
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — mengizinkan `ownerOperations` (default `['read', 'update', 'delete']`) ketika `ownerColumn` baris (default `'owner_id'`) cocok dengan pemanggil; `canDelete: false` (default `true`) menambahkan penolakan delete secara eksplisit
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — dengan `filterOnRead: true` (default) memfilter pembacaan pada baris yang kolom `deletedColumn`-nya (default `'deleted_at'`) bernilai null; `preventHardDelete: true` (default) menolak operasi delete
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — mengizinkan pembacaan publik untuk `publicStatuses` dan menolak pembaruan/penghapusan di luar `editableStatuses`/`deletableStatuses` pada `statusColumn` (default `'status'`)
- `createAdminPolicy(roles: string[])` — mengizinkan semua operasi untuk peran yang diberikan

**Membangun templat Anda sendiri:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — membungkus definisi kebijakan mentah menjadi `ReusablePolicy` bernama
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — beberapa tipe kebijakan dalam satu pemanggilan; `allow`/`deny` menerima peta kondisi berkunci operasi dan `validate` menerima `{ create?, update? }`

**Menyusun dan mengadaptasi:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — menggabungkan kebijakan dari beberapa templat di bawah nama baru
- `extendPolicy(base, additional: PolicyDefinition[])` — menambahkan kebijakan ke sebuah templat
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — mengganti kebijakan templat berdasarkan `name`-nya

### Jejak Audit {#audit-trail}

Catat semua keputusan kebijakan dengan buffering dan sampling.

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

### Pengujian Kebijakan {#policy-testing}

Lakukan unit test kebijakan tanpa database.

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

### Aktivasi Kebijakan Kondisional {#conditional-policy-activation}

Lampirkan kondisi aktivasi pada kebijakan untuk perilaku yang dibatasi oleh lingkungan, feature flag, atau waktu.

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

Setiap helper membungkus kebijakan yang dikembalikan oleh `policyFn` dan menetapkan `activationCondition`-nya — field yang sama dengan yang diterima langsung oleh builder melalui `options.condition`:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Kondisi aktivasi menerima `PolicyActivationContext`, sebuah tipe mandiri (tipe ini **tidak** mewarisi `PolicyEvaluationContext`):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` mengevaluasi kondisi aktivasi pada saat penegakan (enforcement time), di setiap pemanggilan saat kebijakan diselesaikan. Kebijakan yang kondisinya mengembalikan `false` diperlakukan sebagai **tidak ada** untuk pemanggilan tersebut: `allow` yang tidak ada di bawah `defaultDeny` tetap menolak, sedangkan `deny`/`filter`/`validate` yang tidak ada hanya tidak membatasi.

Konteks aktivasi disusun per pemanggilan dari sumber-sumber berikut:

- `environment` — opsi `activation.environment` milik plugin, dengan fallback ke variabel lingkungan `NODE_ENV`
- `features` — opsi `activation.features` milik plugin (feature flag tidak memiliki fallback variabel lingkungan)
- `timestamp` — waktu saat ini pada saat kueri/mutasi (sehingga gerbang `whenTimeRange` mengikuti jam saat itu, bukan waktu pembuatan konteks)
- `auth` / `meta` — konteks RLS yang aktif; `meta` menggabungkan `activation.meta` statis milik plugin dengan `meta` per permintaan milik konteks (konteks menang jika terjadi konflik)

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

:::info{title="Hanya sinkron, fail-active saat error"}
Kondisi aktivasi harus **sinkron** — kondisi tersebut berjalan di dalam transformasi kueri. Kondisi asinkron ditolak dengan `RLSSchemaError` saat inisialisasi plugin (atau pada penggunaan pertama, jika fungsi non-`async` mengembalikan Promise). Kondisi yang **melempar error** akan fail-closed: kebijakan diperlakukan sebagai **aktif** — interpretasi paling ketat, sehingga gerbang yang rusak tidak pernah memperluas akses secara diam-diam — dan error dicatat melalui logger plugin. Selesaikan input asinkron (layanan flag, penyimpanan konfigurasi) sebelum mendefinisikan kebijakan dan tangkap hasilnya dalam closure.
:::

### RLS Native Database (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

Subpath `@kysera/rls/native` menghasilkan RLS native PostgreSQL dari skema yang sama, sehingga database menegakkan isolasi bahkan untuk koneksi yang melewati eksekutor:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` menghasilkan pernyataan `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` ditambah pernyataan `CREATE POLICY`; `generateDropStatements(schema, options?)` menghasilkan pembongkarannya (teardown). Hanya kebijakan `allow`/`deny` yang membawa SQL `using` / `withCheck` yang diterjemahkan (deny menjadi `AS RESTRICTIVE`, `role` menjadi klausa `TO`) — kebijakan `filter`/`validate` tetap berada di sisi aplikasi. Opsi: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` membungkus generator menjadi skrip migrasi up/down yang lengkap.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — menetapkan `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions`, dan `app.is_system` melalui `set_config(..., true)` (cakupan transaksi), sehingga kebijakan native dapat membacanya dengan `current_setting()`.
- `clearPostgresContext(db)` — mengatur ulang pengaturan tersebut.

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

## Lihat Juga {#see-also}

- [Ringkasan Plugin](/id/docs/plugins/overview)
- [Panduan Pembuatan Plugin](/id/docs/plugins/authoring-guide)
- [Referensi API @kysera/rls](/id/docs/api/rls)
- [Referensi API @kysera/executor](/id/docs/api/executor)
- [Referensi API @kysera/dal](/id/docs/api/dal)
- [Panduan Repository vs DAL](/id/docs/guides/dal-vs-repository)
