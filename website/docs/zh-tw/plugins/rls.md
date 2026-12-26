---
title: "資料列層級安全性"
description: "適用於多租戶應用程式的資料列層級安全性外掛"
slug: "/zh-tw/docs/plugins/rls"
locale: "zh-tw"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# 資料列層級安全性（RLS）外掛 {#row-level-security-rls-plugin}

為多租戶應用程式實作宣告式授權原則，並透過 `AsyncLocalStorage` 傳遞上下文，自動進行查詢轉換。

RLS 外掛採用統一的 `@kysera/executor` Plugin 介面，透過查詢攔截機制同時支援 **Repository** 與 **DAL** 模式。

:::caution{title="v0.8.0 重大變更"}
**安全性：`requireContext` 現預設為 `true`（預設安全）**

自 v0.8.0 起，RLS 外掛預設需要提供 RLS 上下文。如果您是從較早版本升級，且應用程式允許在沒有 RLS 上下文的情況下執行查詢（例如背景工作、系統操作），則需要明確設定外掛：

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

**此變更確保所有查詢皆具備適當的 RLS 上下文，以防止意外的資料外洩。**

詳細資訊請參閱[從 v0.7 遷移](#migration-from-v07)。
:::


## 安裝 {#installation}

```bash
npm install @kysera/rls
```

`kysely` 與 `@kysera/executor` 為**必要**的同級相依套件（peer dependencies）。`@kysera/repository` 為選用的同級相依套件——當您使用 Repository 模式（`createORM`）時請安裝它，以啟用下文所述的值層級原則檢查與 Repository 擴充功能。`zod` 為選用套件，僅在使用 `@kysera/rls/schema` 驗證子路徑時需要。

## 基本用法 {#basic-usage}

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

## 設定 {#configuration}

### 外掛選項 {#plugin-options}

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

若要在執行階段驗證這些選項，選用的 `@kysera/rls/schema` 子路徑（需要 `zod`）匯出了 `RLSPluginOptionsSchema` 及其對應的 `RLSPluginOptionsInput` / `RLSPluginOptionsOutput` 型別。

### 安全性設定（v0.8.0+） {#security-configuration-v080}

RLS 外掛提供多種安全性模式，以在安全性與彈性之間取得平衡：

#### 安全模式（預設 - 建議使用） {#secure-mode-default---recommended}

**設定：**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**行為：**
- **缺少上下文時會擲出 `RLSContextError`** —— 防止未經篩選的資料庫存取
- 確保所有查詢皆具備適當的使用者上下文
- **建議用於正式環境應用程式**

**適用時機：** 多租戶 SaaS、面向使用者的應用程式，以及任何對資料隔離有嚴格要求的系統。

#### 系統操作模式 {#system-operations-mode}

**設定：**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**行為：**
- 缺少上下文時允許未經篩選的存取
- 不會擲出錯誤
- **請謹慎使用** —— 可能導致跨租戶邊界的資料暴露

**適用時機：** 沒有使用者上下文的背景工作、系統維護任務、資料遷移、排程工作（cron jobs）。

**更好的替代方案：** 改用系統上下文：
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### 防禦模式 {#defensive-mode}

**設定：**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**行為：**
- 缺少上下文時會記錄警告並**回傳空結果** —— 讀取查詢會回傳空集合，且 UPDATE/DELETE 會被限縮為符合零筆資料列
- 具備安全性但不會擲出錯誤
- 適用於遷移至 RLS 的過渡期間

**適用時機：** 將舊版應用程式過渡到 RLS、採用漸進式導入的混合程式碼路徑。

#### 安全性矩陣 {#security-matrix}

| requireContext | allowUnfilteredQueries | 缺少上下文時的行為 | 使用情境 |
|----------------|------------------------|-----------------------------------------------|-----------------------------|
| `true`（預設） | 不適用 | **擲出 `RLSContextError`**（安全） | 正式環境應用程式（預設） |
| `false` | `false`（預設） | **回傳空結果；UPDATE/DELETE 符合零筆資料列**（安全） | RLS 遷移、防禦模式 |
| `false` | `true` | **允許未經篩選的存取**（⚠️ 不安全） | 背景工作、資料遷移 |

:::danger{title="安全性警告"}
僅在符合以下所有條件時才使用 `allowUnfilteredQueries: true`：
1. 您完全了解其安全性影響
2. 您已部署其他安全控制措施（例如網路隔離）
3. 您正在執行沒有使用者上下文的背景工作或系統操作
4. 無法使用 `rlsContext.asSystemAsync()` 進行明確略過

**此設定可能導致跨租戶邊界的敏感資料暴露。請盡可能改用系統上下文。**
:::

#### 範例 {#examples}

**正式環境 SaaS 應用程式：**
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

**背景工作（選項 1 - 建議使用）：**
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

**背景工作（選項 2 - 較不安全）：**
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

### 資料表結構選項 {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

`policies` 的每個元素皆為 `PolicyDefinition` —— 所有原則類型共用的單一介面（沒有針對各類型的獨立介面）：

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

您通常不需要手動撰寫這些物件——下方的[原則建構器](#policy-builders)會直接回傳它們。

### 略過選項比較 {#bypass-options-comparison}

**外掛層級略過**（`excludeTables`、`bypassRoles`）：

- 全域套用至**所有資料表**
- 於外掛初始化時設定
- 適用於排除系統資料表或超級管理員角色

**資料表層級略過**（`skipFor`）：

- 僅套用至**特定資料表**
- 於資料表的結構定義中設定
- 適用於特定資料表的管理員存取權限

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

## 原則建構器 {#policy-builders}

這四個建構器皆接受一個選用的最後參數 `options?: PolicyOptions`，並回傳 `ConditionalPolicyDefinition`（可額外攜帶啟用條件的 `PolicyDefinition`）：

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

依據條件授予權限。回傳 `true` 表示允許存取，`false` 表示拒絕。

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

**操作類型：** `'read'`、`'create'`、`'update'`、`'delete'`、`'all'`，或操作類型的陣列。

### deny {#deny}

明確拒絕存取。優先權高於 allow 原則。回傳 `true` 表示拒絕存取。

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

**優先權：** deny 原則的預設優先權為 `100`（高於 allow 原則）。

### filter {#filter}

為查詢新增 WHERE 條件。回傳包含欄位與對應值的物件。篩選述詞會套用至 SELECT 查詢，**同時也會套用至 UPDATE 與 DELETE 陳述式的資料列範圍** —— 原則登錄表在收集篩選條件時會忽略宣告的操作類型，因此 `filter('read', ...)` 也會限制 UPDATE 或 DELETE 所能觸及的資料列。

:::warning{title="僅支援同步函式"}
**篩選條件必須為同步函式。** 由於篩選條件會在查詢建構期間直接套用至查詢建構器，因此不支援非同步的 filter 原則。若您需要非同步操作，請改用 `allow()` 或 `validate()` 原則。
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

**操作類型：** 僅限 `'read'` 或 `'all'`（會轉換為 `'read'`）。

**條件值：** 一般值會編譯為 `=` 比較，而 `null` 會編譯為 `IS NULL`。直接傳入陣列即可產生 SQL `IN` 子句——空陣列會產生不可能成立的條件，使查詢無法匹配任何資料列。值為 `undefined` 的條件同樣不會匹配任何資料列。當原則刻意允許更寬鬆的範圍時，請明確省略該鍵。回傳 `{}` 則不會從該篩選器新增任何限制。

### validate {#validate}

在建立／更新操作前驗證輸入資料。資料有效時回傳 `true`，否則回傳 `false`。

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

**操作類型：** `'create'`、`'update'` 或 `'all'`（會展開為 create 與 update 兩者）。

## 結構定義 {#schema-definition}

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

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` 會驗證結構並將其回傳；資料表鍵值的型別會受到 `DB` 的資料表型別約束。每個列出的資料表都必須將 `policies` 提供為**陣列** —— 任何其他形式（例如 `public_content: {}`）都會擲出 `RLSSchemaError`。僅有空陣列 `policies: []` 也不代表完全開放存取：在預設的 `defaultDeny: true` 下，對該資料表的變更操作將會被拒絕，因為永遠沒有任何 allow 原則能匹配。若要表示完全且未經篩選的存取，可以從結構定義中省略該資料表（或透過 `excludeTables` 設定）；或者，若想明確保留在清單中，可設定 `{ policies: [], defaultDeny: false }`，這將不套用任何篩選條件並允許所有變更操作。

## 上下文管理 {#context-management}

RLS 使用 Node.js 的 `AsyncLocalStorage`，無需手動傳遞參數即可在非同步操作之間自動傳遞上下文。

### 設定上下文 {#setting-context}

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

### RLS 上下文結構 {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Auth 上下文結構 {#auth-context-structure}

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

### 上下文輔助方法 {#context-helper-methods}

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

### 系統上下文（略過 RLS） {#system-context-bypass-rls}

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

**注意：** `asSystem()` 與 `asSystemAsync()` 需要已存在 RLS 上下文，若上下文不存在則會擲出 `RLSContextError`。

## 原則評估 {#policy-evaluation}

### 原則中可用的上下文 {#context-available-in-policies}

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

### 原則評估流程 {#policy-evaluation-flow}

於初始化階段，外掛會將結構定義編譯成 `PolicyRegistry`（亦會匯出供進階用途使用），將每個資料表的原則分組為 allows、denies、filters 與 validates。接著依據操作類型以不同方式評估原則：

**針對 SELECT、UPDATE 與 DELETE 陳述式（`interceptQuery`）：**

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

查詢路徑僅套用 **filter** 原則。篩選條件來自 `registry.getFilters(table)`，且已解析啟用條件（activation gates）——對目前上下文而言未啟用的條件式篩選器會被視為不存在。每個啟用中的篩選器所回傳的 `getConditions(ctx)` 結果（例如 `{ tenant_id: 1, status: 'active' }`）會以 AND 連接至陳述式的 `WHERE` 子句中：對 SELECT 而言這會限制讀取範圍，而對 UPDATE/DELETE（v0.9+）而言，相同的述詞會讓呼叫端資料列範圍之外的資料列無法透過任何路徑（包含 DAL）被修改。INSERT 沒有 `WHERE` 子句可供限縮——其值層級檢查會在下方的 Repository 防護機制中執行。若缺少上下文，外掛會擲出 `RLSContextError`（預設 `requireContext: true`），或在 `requireContext: false` 且未設定 `allowUnfilteredQueries` 時附加不可能成立的述詞，使陳述式匹配零筆資料列。資料表層級的 `skipFor` 角色會以與外掛層級 `bypassRoles` 相同的方式略過轉換器。

**針對變更操作（透過 `extendRepository` 執行的 create/update/delete）：**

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

系統會優先評估 deny 原則，且其效力覆蓋所有其他原則——只要有任一筆回傳 `true` 即會擲出 `RLSPolicyViolation`。接著 validate 原則（僅限 create 與 update）必須全部通過。隨後 allow 原則需要至少一筆匹配；而 `defaultDeny: true` 會拒絕所有在該資料表上沒有任何啟用中之 allow 原則的變更操作。每次檢查僅會解析一次啟用條件，未啟用的 allow 原則視為不存在——在 `defaultDeny` 模式下仍會遭到拒絕。

### 原則類型摘要 {#policy-type-summary}

| 類型 | 操作 | 評估方式 | 行為 |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter** | SELECT + UPDATE/DELETE 資料列範圍 | `interceptQuery` | 新增 WHERE 條件 |
| **deny** | 所有變更操作 | 於變更防護中優先執行 | 若為 true → 擲出錯誤 |
| **validate** | create、update | 於 deny 之後 | 必須全部為 true |
| **allow** | 所有變更操作 | 最後執行 | 至少須有一個為 true |
## Repository 擴充功能 {#repository-extensions}

搭配 Repository 模式使用 RLS 時，外掛程式會自動為 Repository 擴充支援 RLS 的方法。

### withoutRLS {#withoutrls}

略過 RLS 執行操作（需要現有的 Context）：

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**相當於：** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

檢查目前使用者是否可以對特定資料列執行操作：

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

**操作類型：** `'read'`、`'create'`、`'update'`、`'delete'`

**回傳值：** 若允許存取則回傳 `true`，否則回傳 `false`。絕對不會擲出例外。

### 批次變更 {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` 會強制執行與 N 次單列呼叫相同的基於數值的原則——批次變更絕對不會繞過原則檢查：

- **bulkCreate** 會針對每筆輸入評估 `validate('create')` / `allow('create')`
  （不涉及查詢資料列，因此不受筆數上限限制）。
- **bulkUpdate / bulkDelete** 會透過單一次批次 SELECT 擷取受影響的資料列
  （透過每次操作共用的資料列快取，因此稽核外掛程式先前為擷取舊值而查詢的資料列可重複利用），並逐列評估
  `allow`/`deny`/`validate`。找不到對應資料列的 ID 會交由基礎方法的 not-found 處理機制處理，行為與單列呼叫完全一致。
- 若資料表針對該操作的原則為**僅限過濾（filter-only）**（且非預設拒絕），則會完全略過擷取步驟——`filter()` 原則在 `SELECT`、`UPDATE` 與 `DELETE` 陳述式中已透過 SQL 層級強制執行。

逐列評估受 `maxBulkRowChecks`（預設為 `1000`）限制。超過此筆數的批次會擲出 `RLSPolicyEvaluationError`，而不會靜默降級：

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

:::caution{title="軟刪除批次方法"}
軟刪除（soft-delete）外掛程式自身的方法（`softDelete`、`restore`、
`softDeleteMany`、`restoreMany`、`hardDelete`、`hardDeleteMany`）會在 SQL 層級受
`filter()` 原則限制範圍，但基於數值的 `allow`/`deny`
原則**不會**對這些方法執行（因為軟刪除外掛程式是在 RLS 之後才擴充 Repository，所以 RLS 無法包裝當時尚未存在的方法）。請將軟刪除的存取規則表示為
`filter()` 原則，或在呼叫這些方法前先以 `canAccess()` 進行閘控。
:::

與單列包裝方法相同，批次檢查屬於「先檢查後執行（check-then-act）」模式：當並行寫入者可能在檢查與變更之間改變資料列擁有權時，請在交易內執行（以避免 TOCTOU 問題）。

## 多租戶模式 {#multi-tenant-patterns}

### 區分欄位 {#discriminator-column}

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

### 子網域擷取 {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## 錯誤處理 {#error-handling}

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

### 錯誤類型 {#error-types}

所有 RLS 錯誤皆繼承自 `RLSError`，而 `RLSError` 本身繼承自 `@kysera/core` 的 `DatabaseError`——因此現有的 `instanceof DatabaseError` 處理邏輯可連同其他 Kysera 資料庫錯誤一併擷取這些錯誤。

**`RLSPolicyViolation`**

- 當存取遭原則合法拒絕時擲出
- 使用者不具備執行該操作的權限
- 夾帶 `operation`、`table`、`reason`，以及選用的 `policyName`（不含使用者資訊）
- 應對應回傳 HTTP 403 回應

**`RLSPolicyEvaluationError`**

- 當原則條件在評估期間擲出錯誤時擲出
- 表示原則程式碼本身存在缺陷
- 保留原始堆疊追蹤（stack trace）以便除錯
- 應對應回傳 HTTP 500 回應並進行調查

**範例：**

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

- 當缺少 RLS Context 時擲出
- 操作需要驗證身分，但尚未設定 Context
- 預設訊息：`"No RLS context found. Ensure code runs within withRLSContext()"`（可傳入自訂訊息）
- 應對應回傳 HTTP 401 回應

## DAL 模式支援 {#dal-pattern-support}

透過 `@kysera/executor` 的查詢攔截機制，RLS 過濾會自動適用於 DAL 模式。

### 搭配 DAL 使用 {#usage-with-dal}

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

### DAL 支援的功能 {#what-works-with-dal}

| 功能                                  | 適用於 DAL？  | 備註                                  |
| ------------------------------------- | ------------- | ------------------------------------- |
| `rlsContext.runAsync()`               | ✅ 支援       | Context 管理                          |
| `rlsContext.getContextOrNull()`       | ✅ 支援       | Context 存取                          |
| `rlsContext.asSystemAsync()`          | ✅ 支援       | 系統層級略過                          |
| **自動 SELECT 過濾**                  | ✅ **支援**   | 透過 `interceptQuery`                 |
| **UPDATE/DELETE 資料列範圍過濾**      | ✅ **支援**   | 過濾條件附加至 WHERE 子句             |
| 數值層級變更驗證                      | ❌ 不支援     | 僅限 Repository（`extendRepository`） |
| INSERT 原則檢查                       | ❌ 不支援     | 無 WHERE 子句可限縮——請使用 Repository |
| `repo.withoutRLS()`                   | ❌ 不支援     | 僅限 Repository 方法                  |
| `repo.canAccess()`                    | ❌ 不支援     | 僅限 Repository 方法                  |

:::warning{title="透過 DAL 執行的 INSERT 不會進行原則檢查"}
INSERT 陳述式沒有可供 RLS 限縮範圍的 WHERE 子句，且建構器（builder）層級的攔截無法取得稍後才傳入 `.values()` 的值。請將新增操作導向
Repository（此處會執行 `allow`/`validate`/`deny` 原則），或加上資料庫原生的 RLS 作為最後防線。
:::

### 過濾原則與驗證原則比較 {#filter-vs-validation-policies}

- **過濾原則**（`filter()`）適用於 **Repository 與 DAL 兩者**——透過 `interceptQuery()` 套用至
  SELECT，**且自 v0.9 起亦套用至 UPDATE/DELETE 的資料列範圍**
- **驗證原則**（`allow()`、`deny()`、`validate()`）**僅適用於 Repository**——透過 `extendRepository()` 套用

如需完整比較，請參閱 [Repository 與 DAL 指南](/zh-tw/docs/guides/dal-vs-repository)。

## RLS 的運作方式 {#how-rls-works}

RLS 外掛程式使用 `@kysera/executor` 進行查詢轉換，在**應用程式層**實作行級安全性（Row-Level Security）：

### 架構 {#architecture}

1. **createORM** 或 **createExecutor** 會建立一個支援外掛程式的執行器（executor）
2. 執行器會使用 Proxy 包裝 Kysely 以攔截查詢方法
3. 每次查詢操作都會呼叫 RLS 外掛程式的 `interceptQuery` hook
4. 針對 SELECT 查詢，過濾原則會自動加上 WHERE 條件
5. 針對 UPDATE/DELETE 陳述式，過濾條件會在 `interceptQuery` 中附加至 WHERE 子句（v0.9），使變更操作只能影響目前 Context 有權檢視的資料列
6. 數值層級的變更原則（`allow`/`deny`/`validate`）仍僅限 Repository 使用，於 `extendRepository` 中套用
7. 透過統一的 Plugin 介面**同時支援 Repository 與 DAL 模式**

### 查詢攔截 {#query-interception}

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

**攔截的操作：**

- `selectFrom` → 透過 `interceptQuery` 自動過濾（同時適用於 Repository 與 DAL）
- `insertInto` → Context 可用；數值層級的原則檢查於 `extendRepository` 執行（僅限 Repository）
- `updateTable` → 在 `interceptQuery` 中將過濾條件附加至 WHERE（v0.9）；數值層級的 allow/validate 原則仍僅限 Repository
- `deleteFrom` → 在 `interceptQuery` 中將過濾條件附加至 WHERE（v0.9）；數值層級的 allow/validate 原則仍僅限 Repository

### 用於內部查詢的 getRawDb() {#getrawdb-for-internal-queries}

實作需要擷取現有資料列（例如用於 update/delete 驗證）的 RLS 原則時，外掛程式會使用來自 `@kysera/executor` 的 `getRawDb()` 以略過 RLS 過濾並防止無窮遞迴：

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

這能確保用於原則評估的內部查詢本身不會再次觸發 RLS 過濾。

:::tip{title="PostgreSQL 原生 RLS"}
若需要資料庫層級的強制執行——實現縱深防禦（defense in depth），或涵蓋完全繞過執行器的程式路徑——請將此外掛程式與 PostgreSQL 的原生 RLS 結合使用。您不需要手寫 `CREATE POLICY` SQL：[`@kysera/rls/native` 子路徑](#database-native-rls-kyserarlsnative) 會從相同的 schema 產生對應的陳述式，並將 RLS Context 同步至 `current_setting()` 的值。
:::

## 最佳實踐 {#best-practices}

### 1. 一律設定包含時間戳記的 Context {#1-always-set-context-with-timestamp}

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

### 2. 謹慎使用系統 Context {#2-use-system-context-sparingly}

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

### 3. 驗證 Context 需求 {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` 接受 `{ auth, request?, meta? }`，會驗證 auth Context 並自動為您設定 `timestamp`：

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

### 4. 徹底測試原則 {#4-test-policies-thoroughly}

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

### 5. 使用具名原則以便除錯 {#5-use-named-policies-for-debugging}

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

具名原則能提供更清晰的錯誤訊息與稽核日誌。

## 完整使用範例 {#complete-usage-examples}

### 多租戶 SaaS 應用程式 {#multi-tenant-saas-application}

只需建構服務一次。在為每個請求建立主體（principal）之前，先於伺服器端驗證呼叫端身分。僅將驗證過的文章 ID 與標題傳入 `rename`，不要將作者與租戶資訊放在請求酬載中。在 HTTP 層將 `RLSPolicyViolation` 轉換為 403 Forbidden 回應。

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

### 角色型存取控制（RBAC） {#role-based-access-control-rbac}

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

### 搭配 DAL 模式使用 {#using-with-dal-pattern}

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

### 輕量 CQRS 模式（Repository + DAL） {#cqrs-lite-pattern-repository--dal}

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
## 從 v0.7 遷移 {#migration-from-v07}

### 重大變更：`requireContext` 預設值 {#breaking-change-requirecontext-default}

**變更內容：**
- v0.7.x：`requireContext` 預設為 `false`（寬鬆模式）
- v0.8.0+：`requireContext` 預設為 `true`（預設安全）

**變更原因：**
先前的預設值允許在沒有 RLS 上下文的情況下執行查詢，這可能導致多租戶應用程式中發生意外的資料外洩。新的預設值可確保所有查詢都具備正確的上下文。

**遷移策略：**

#### 策略 1：在各處加入 RLS 上下文（建議） {#strategy-1-add-rls-context-everywhere-recommended}

更新您的應用程式，以確保始終提供 RLS 上下文：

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

**優點：** 最安全、上下文明確，且能在執行時期捕捉缺少上下文的情況
**缺點：** 需要在整個應用程式中修改程式碼

#### 策略 2：在背景作業中使用系統上下文 {#strategy-2-use-system-context-for-background-jobs}

保留安全預設值，但對高權限操作使用系統上下文：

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

**優點：** 預設安全，且高權限存取的意圖明確
**缺點：** 需要將背景作業包裝在系統上下文中

#### 策略 3：停用安全預設值（不建議） {#strategy-3-opt-out-of-secure-defaults-not-recommended}

透過明確設定 `requireContext: false` 來恢復舊行為：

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

**優點：** 不需要修改程式碼
**缺點：** 不安全、可能外洩資料，且違背使用 RLS 的初衷

**請僅將此作為遷移期間的暫時措施，之後應切換至策略 1 或 2。**

### 重大變更：移除 `skipTables` {#breaking-change-skiptables-removed}

**v0.8.0 的變更內容：**
- 已移除棄用的 `skipTables` 選項
- 請改用 `excludeTables` 來排除資料表

**遷移方式：**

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

**遷移檢查清單：**

1. 在程式碼庫中搜尋 `skipTables`
2. 將所有項目替換為 `excludeTables`
3. 測試被排除的資料表是否仍會略過 RLS

### 測試您的遷移 {#testing-your-migration}

升級至 v0.8.0 後，請測試以下情境：

**1. 使用者查詢需要上下文**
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

**2. 系統上下文會略過 RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. 被排除的資料表會略過 RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. 使用者上下文能正確篩選**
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
## 進階功能 {#advanced-features}

RLS 外掛包含適用於複雜授權情境的企業級功能。以下章節涵蓋主要介面；如需完整的輔助型別與公用函式，請參閱套件的 index 匯出項目。

### 上下文解析器 {#context-resolvers}

在進行策略評估之前，預先擷取並快取非同步資料（例如組織成員資格）。這可讓策略保持同步且高效能。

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

`cacheKey` 可回傳 `undefined` 以停用特定上下文的快取；`cacheTtl` 單位為秒（預設為 300）。

### 欄位層級存取控制 {#field-level-access-control}

控制個別欄位的存取權限，並支援遮罩功能。

:::caution{title="獨立 API"}
欄位層級存取控制**並未整合至 `rlsPlugin()` 中** — 查詢不會自動對欄位進行遮罩。請自行建立註冊表與處理器，並在查詢結果上手動呼叫 `maskRows()`。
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

每個欄位的設定為 `{ read?, write?, maskedValue?, omitWhenHidden? }`（條件可為非同步）；每個資料表的設定支援針對未設定欄位使用的 `default: 'allow' | 'deny'`，以及用於略過檢查的角色 `skipFor`。

**處理器方法**（上下文一律來自 AsyncLocalStorage，絕不會作為參數傳入）：

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>`（或其陣列）
- `validateWrite(table, data, existingRow?)` — 若 `data` 中有任何欄位不可寫入，則拋出 `RLSPolicyViolation`
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — 過濾掉不可寫入的欄位，而非拋出錯誤
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

註冊表公開了 `canReadField(table, field, ctx)` 與 `canWriteField(table, field, ctx)` — 兩者皆為非同步，接收 `PolicyEvaluationContext` 並回傳 `Promise<boolean>` — 此外還提供 `getFieldConfig`、`getTableConfig`、`getConfiguredFields` 以及 `clear()`。

**預定義模式：**

- `ownerOnly(ownerField = 'id')` - 僅資料列擁有者可讀取/寫入
- `ownerOrRoles(roles, ownerField = 'id')` - 擁有者或列出的角色
- `rolesOnly(roles)` - 僅限指定的角色
- `readOnly(readCondition?)` - 可讀取（可選條件閘控），永遠不可寫入
- `neverAccessible()` - 永遠不可讀取或寫入（欄位會從結果中省略）
- `maskedField(maskFn, readCondition)` - 除非通過讀取條件，否則套用 `maskFn(value)`
- `publicReadRestrictedWrite(writeCondition)` - 任何人皆可讀取，寫入權限由條件閘控

### 基於關聯的存取控制（ReBAC） {#relationship-based-access-control-rebac}

使用 EXISTS 子查詢來根據關聯定義存取權限。

:::caution{title="獨立 API"}
ReBAC **並未整合至 `rlsPlugin()` 中** — 關聯策略不會套用至被攔截的查詢。請自行建立註冊表與轉換器，並手動透過 `transform()` 執行查詢。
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

`transform(qb, table, operation = 'read')` 會將每個相符的關聯策略套用至查詢建構器。若要進行除錯或手動組裝 SQL，`generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` 會回傳單一策略之 EXISTS 條件的原始 `{ sql, params }`。

`allowRelation(operation, relationshipPath, endCondition, options?)` 與 `denyRelation(...)` 接收的終端條件（end condition）可為純物件或函式 `(ctx) => Record<string, unknown>` — 沒有專用的終端條件型別 — 並可選填 `{ name?, priority? }`。拒絕策略預設優先權為 100，並產生 `NOT EXISTS`。

### 策略組合 {#policy-composition}

建立可重複使用的策略範本。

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

**預建範本**（每個範本皆會回傳一個 `ReusablePolicy`，其 `policies` 陣列可直接接入結構描述）：

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — 依 `tenantColumn`（預設 `'tenant_id'`）篩選讀取；當 `validateOnMutation: true`（預設）時，也會驗證建立操作是否設定了呼叫者的租戶，且更新操作未變更該租戶
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — 當資料列的 `ownerColumn`（預設 `'owner_id'`）符合呼叫者時，允許 `ownerOperations`（預設 `['read', 'update', 'delete']`）；`canDelete: false`（預設 `true`）會新增明確的刪除拒絕規則
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — 當 `filterOnRead: true`（預設）時，將讀取篩選為 `deletedColumn`（預設 `'deleted_at'`）為 null 的資料列；`preventHardDelete: true`（預設）會拒絕刪除操作
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — 針對 `statusColumn`（預設 `'status'`），允許對 `publicStatuses` 進行公開讀取，並拒絕超出 `editableStatuses`/`deletableStatuses` 範圍的更新/刪除操作
- `createAdminPolicy(roles: string[])` — 允許指定角色執行所有操作

**建置您自己的範本：**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — 將原始策略定義包裝為具名的 `ReusablePolicy`
- `defineFilterPolicy(name, filterFn, options?)`、`defineAllowPolicy(name, operation, condition, options?)`、`defineDenyPolicy(name, operation, condition?, options?)`、`defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — 在單次呼叫中定義多種策略類型；`allow`/`deny` 接收以操作為鍵的條件對應表，而 `validate` 接收 `{ create?, update? }`

**組合與調整：**

- `composePolicies(name: string, policies: ReusablePolicy[])` — 將多個範本的策略串接至一個新名稱之下
- `extendPolicy(base, additional: PolicyDefinition[])` — 將額外策略附加至範本
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — 依 `name` 取代範本中的策略

### 稽核軌跡 {#audit-trail}

透過緩衝與取樣機制記錄所有策略決策。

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

### 策略測試 {#policy-testing}

無需資料庫即可對策略進行單元測試。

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

### 條件式策略啟用 {#conditional-policy-activation}

為策略附加啟用條件，以實現依環境、功能旗標或時間閘控的行為。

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

每個輔助函式都會包裝 `policyFn` 回傳的策略，並設定其 `activationCondition` — 即建構器透過 `options.condition` 直接接收的同一個欄位：

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

啟用條件會接收 `PolicyActivationContext`，這是一個獨立型別（它**不會**繼承 `PolicyEvaluationContext`）：

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` 會在執行強制檢查時，於每次解析策略的呼叫中評估啟用條件。若策略的條件回傳 `false`，則該策略在該次呼叫中會被視為**不存在**：在 `defaultDeny` 下不存在的 `allow` 仍會遭到拒絕，而不存在的 `deny`/`filter`/`validate` 則單純不會產生限制。

啟用上下文會在每次呼叫時從以下來源組裝：

- `environment` — 外掛的 `activation.environment` 選項，若未設定則退回使用 `NODE_ENV` 環境變數
- `features` — 外掛的 `activation.features` 選項（功能旗標沒有環境變數備援）
- `timestamp` — 查詢/變更時的目前時間（因此 `whenTimeRange` 閘道會依循時鐘時間，而非上下文的建立時間）
- `auth` / `meta` — 使用中的 RLS 上下文；`meta` 會合併外掛的靜態 `activation.meta` 與上下文的單次請求 `meta`（衝突時以請求上下文為準）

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

:::info{title="僅限同步，發生錯誤時預設啟用（fail-active）"}
啟用條件必須為**同步函式** — 它們會在查詢轉換期間執行。非同步條件會在初始化外掛時（或若非 `async` 函式回傳 Promise，則於首次使用時）拋出 `RLSSchemaError` 而遭拒絕。**拋出錯誤**的條件會採用 fail-closed 行為：策略會被視為**啟用** — 即最嚴格的解讀方式，確保損壞的閘道永遠不會靜默放寬存取權限 — 並透過外掛記錄器記錄該錯誤。請在定義策略之前先解析非同步輸入（例如旗標服務、設定存放區），並透過閉包擷取結果。
:::

### 資料庫原生 RLS（`@kysera/rls/native`） {#database-native-rls-kyserarlsnative}

`@kysera/rls/native` 子路徑會從相同的結構描述產生 PostgreSQL 原生 RLS，讓資料庫即使在連線繞過執行器時也能強制執行隔離：

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` 會輸出 `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` 以及 `CREATE POLICY` 陳述式；`generateDropStatements(schema, options?)` 會產生卸除（teardown）陳述式。僅包含 `using` / `withCheck` SQL 的 `allow`/`deny` 策略會被轉換（deny 會轉為 `AS RESTRICTIVE`，`role` 會轉為 `TO` 子句） — `filter`/`validate` 策略則保留在應用程式端。選項：`{ force?, schemaName?, policyPrefix? }`。
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` 會將產生器包裝成完整的 up/down 遷移指令碼。
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — 透過 `set_config(..., true)`（交易範圍）設定 `app.user_id`、`app.tenant_id`、`app.roles`、`app.permissions` 與 `app.is_system`，讓原生策略能使用 `current_setting()` 讀取這些值。
- `clearPostgresContext(db)` — 重設上述設定。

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

## 延伸閱讀 {#see-also}

- [外掛概覽](/zh-tw/docs/plugins/overview)
- [外掛編寫指南](/zh-tw/docs/plugins/authoring-guide)
- [@kysera/rls API 參考](/zh-tw/docs/api/rls)
- [@kysera/executor API 參考](/zh-tw/docs/api/executor)
- [@kysera/dal API 參考](/zh-tw/docs/api/dal)
- [Repository 與 DAL 比較指南](/zh-tw/docs/guides/dal-vs-repository)
