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
description: "Tài liệu tham khảo API của plugin Row-Level Security"
slug: "/vi/docs/api/rls"
locale: "vi"
canonicalId: "api/rls"
canonicalSha256: "8e600308b41ae7a1"
---

# @kysera/rls {#kysera-rls}

Plugin Row-Level Security cho Kysera - Triển khai các chính sách phân quyền khai báo cho ứng dụng multi-tenant với khả năng tự động biến đổi truy vấn.

## Cài đặt {#installation}

```bash
npm install @kysera/rls
```

## Tổng quan {#overview}

| Chỉ số                | Giá trị                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| **Kích thước bundle** | ~10 KB (đã minify)                                                                                        |
| **Dependencies**      | @kysera/core (workspace)                                                                                  |
| **Peer Dependencies** | kysely >=0.29.0, @kysera/executor (**bắt buộc**), @kysera/repository (tùy chọn), zod ^4.3.6 (tùy chọn)     |

## Các thành phần export {#exports}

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

| Export | Mục đích |
| --- | --- |
| `createResolverManager` | Tạo trình quản lý context resolver với các giá trị mặc định phổ biến |
| `InMemoryCacheProvider` | Bản triển khai cache provider trong bộ nhớ |
| `createReBAcRegistry` | Tạo ReBAC registry |
| `createReBAcTransformer` | Tạo ReBAC transformer |
| `createFieldAccessRegistry` | Tạo field access registry |
| `createFieldAccessProcessor` | Tạo field access processor |
| `createAuditLogger` | Tạo audit logger |
| `createPolicyTester` | Tạo policy tester |
| `RLSErrorCodes` | Các mã lỗi dành riêng cho RLS |

## rlsPlugin {#rlsplugin}

Tạo một instance của plugin Row-Level Security.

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

### Ví dụ cấu hình {#configuration-examples}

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

## Định nghĩa Schema {#schema-definition}

### defineRLSSchema {#definerlsschema}

Định nghĩa các chính sách RLS cho các bảng của bạn.

<!-- doc-snippet: skip -->
```typescript
function defineRLSSchema<DB>(schema: RLSSchema<DB>): RLSSchema<DB>
```

Khóa của các bảng được ràng buộc kiểu theo các bảng của `DB`. Schema được kiểm tra hợp lệ tại thời điểm định nghĩa — mỗi bảng được liệt kê phải cung cấp `policies` dưới dạng một **mảng**, nếu không `RLSSchemaError` sẽ được ném ra.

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

### Ví dụ về Schema {#schema-example}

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

Kết hợp nhiều schema thành một.

<!-- doc-snippet: skip -->
```typescript
function mergeRLSSchemas<DB>(...schemas: RLSSchema<DB>[]): RLSSchema<DB>
```

**Ví dụ:**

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

## Các Policy Builder {#policy-builders}

Cả bốn builder đều nhận một tham số cuối tùy chọn `options?: PolicyOptions` và trả về một `ConditionalPolicyDefinition`:

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Cấp quyền dựa trên một điều kiện.

<!-- doc-snippet: skip -->
```typescript
function allow(
  operation: Operation | Operation[],
  condition: PolicyCondition, // (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Thao tác:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'`, hoặc một mảng các thao tác

**Ví dụ:**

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

Từ chối quyền truy cập một cách tường minh dựa trên một điều kiện.

<!-- doc-snippet: skip -->
```typescript
function deny(
  operation: Operation | Operation[],
  condition?: PolicyCondition, // optional — omitting it means "always deny"
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

Các chính sách deny có độ ưu tiên mặc định là `100`, vì vậy chúng chạy trước các chính sách allow. `deny('all')` không kèm điều kiện sẽ chặn vô điều kiện các thao tác đó.

**Ví dụ:**

```typescript standalone
import { deny } from '@kysera/rls'

// Never allow deleting system users
deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_system' in row && row.is_system === true)

// Guests cannot modify
deny(['create', 'update', 'delete'], ctx => ctx.auth.roles.includes('guest'))
```

### filter {#filter}

Tự động thêm các điều kiện WHERE vào truy vấn. Các biểu thức điều kiện filter được áp dụng cho truy vấn SELECT **và cho phạm vi hàng của các câu lệnh UPDATE và DELETE** — policy registry bỏ qua thao tác được khai báo khi thu thập các filter, do đó bất kỳ chính sách filter nào cũng đồng thời thu hẹp tập các hàng mà một thao tác ghi có thể tác động.

:::warning{title="Chỉ hỗ trợ đồng bộ"}
**Các điều kiện filter phải là hàm đồng bộ.** Các chính sách filter bất đồng bộ hiện chưa được hỗ trợ và sẽ gây ra lỗi runtime. Hãy sử dụng `allow()` hoặc `validate()` cho các chính sách cần thao tác bất đồng bộ.
:::

<!-- doc-snippet: skip -->
```typescript
function filter(
  operation: 'read' | 'all', // 'all' normalizes to 'read'
  condition: FilterCondition, // (ctx: PolicyEvaluationContext) => Record<string, unknown>
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Giá trị điều kiện:** các giá trị thông thường được biên dịch thành `=`, `null` thành `IS NULL`, mảng thành `IN (...)` (mảng rỗng tạo ra điều kiện bất khả thi — không khớp hàng nào). Một điều kiện có giá trị `undefined` không khớp với hàng nào. Hãy bỏ qua khóa đó một cách tường minh khi một chính sách chủ đích cho phép phạm vi rộng hơn. Trả về `{}` sẽ không thêm ràng buộc nào từ filter đó.

**Ví dụ:**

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

Kiểm tra hợp lệ dữ liệu đầu vào trước khi thực hiện thao tác.

<!-- doc-snippet: skip -->
```typescript
function validate(
  operation: 'create' | 'update' | 'all', // 'all' expands to both create and update
  condition: PolicyCondition,
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Ví dụ:**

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

## Quản lý Context {#context-management}

### rlsContext {#rlscontext}

Trình quản lý context dựa trên AsyncLocalStorage dùng cho xác thực RLS.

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

### RLSContext và RLSAuthContext {#rlscontext-and-rlsauthcontext}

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

### Thiết lập Context {#setting-context}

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

### withRLSContext và withRLSContextAsync {#withrlscontext-and-withrlscontextasync}

Các hàm trợ giúp để bao bọc các thao tác.

<!-- doc-snippet: skip -->
```typescript
function withRLSContext<T>(context: RLSContext, fn: () => T): T
async function withRLSContextAsync<T>(context: RLSContext, fn: () => Promise<T>): Promise<T>
```

**Ví dụ:**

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

Xây dựng và kiểm tra hợp lệ một đối tượng context mà không cần đi vào một scope.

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

Kiểm tra hợp lệ auth context (ném `RLSContextValidationError` khi đầu vào không hợp lệ), đặt mặc định `isSystem` là `false` và tự động thiết lập `timestamp`.

### Context hệ thống (Bypass) {#system-context-bypass}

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

## Context đánh giá chính sách {#policy-evaluation-context}

Context khả dụng khi đánh giá các chính sách.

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

## Thứ tự ưu tiên chính sách {#policy-precedence}

Khi khởi tạo, schema được biên dịch thành một `PolicyRegistry` (cũng được export cho nhu cầu nâng cao), nhóm các chính sách của từng bảng thành allow, deny, filter và validate. Các chính sách được đánh giá khác nhau tùy theo loại thao tác.

**Đối với truy vấn SELECT (qua `interceptQuery`):**
- Các chính sách **`filter`** thêm điều kiện WHERE vào query builder

**Đối với câu lệnh UPDATE/DELETE (qua `interceptQuery`, v0.9+):**
- Các biểu thức điều kiện **`filter`** được nối vào mệnh đề WHERE của câu lệnh, thu hẹp các hàng mà thao tác ghi có thể tác động

**Đối với các thao tác ghi (create/update/delete qua `extendRepository`):**

1. Chính sách **`deny`** - được đánh giá trước tiên; nếu BẤT KỲ điều kiện deny nào trả về `true`, quyền truy cập bị từ chối
2. Chính sách **`validate`** - được đánh giá tiếp theo (chỉ với create/update); TẤT CẢ phải trả về `true`
3. Chính sách **`allow`** - được đánh giá cuối cùng; ít nhất MỘT chính sách phải trả về `true`
4. **`defaultDeny`** - nếu là `true` và không có chính sách allow nào tồn tại, quyền truy cập bị từ chối

**Các thao tác ghi hàng loạt (`bulkCreate`/`bulkUpdate`/`bulkDelete`, v0.10+)** chạy
cùng quy trình đánh giá cho từng đầu vào/từng hàng bị ảnh hưởng, nên một lệnh hàng loạt không bao giờ bỏ qua chính sách.
`bulkUpdate`/`bulkDelete` truy xuất các hàng bị ảnh hưởng trong một câu lệnh SELECT theo lô duy nhất
(dùng chung với việc lấy old-values của plugin audit thông qua
row cache theo từng thao tác trong `@kysera/core`) và được giới hạn bởi
`maxBulkRowChecks` — các lô lớn hơn sẽ ném `RLSPolicyEvaluationError`.
Các bảng chỉ dùng filter với `defaultDeny: false` sẽ bỏ qua bước truy xuất này (việc thu hẹp qua SQL WHERE
đã thực thi chúng sẵn rồi).

Hàng được truy xuất cho các kiểm tra `update()`/`delete()` đơn lẻ cũng đi
qua row cache theo từng thao tác đó: khi kết hợp cùng `@kysera/audit`, một
thao tác ghi có bảo vệ chỉ phát sinh một câu lệnh SELECT lấy trước dùng chung thay vì mỗi
plugin một lần. Cache này chỉ tồn tại trong đúng một lời gọi repository và không bao giờ được dùng chung
giữa các lời gọi.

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

## Các tùy chọn Bypass {#bypass-options}

### Bypass toàn cục {#global-bypass}

Được áp dụng khi khởi tạo plugin, ảnh hưởng đến tất cả các bảng:

```typescript
rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'system_config'], // Exclude these tables
  bypassRoles: ['superadmin'] // These roles bypass all
})
```

### Bypass cấp bảng {#table-level-bypass}

Được áp dụng cho từng bảng trong định nghĩa schema:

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

## Xử lý lỗi {#error-handling}

### Các loại lỗi {#error-types}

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

Cũng được export: `RLSSchemaError` (định nghĩa schema không hợp lệ, mang theo `details`) và `RLSContextValidationError` (context không hợp lệ, mang theo `field`).

### RLSPolicyViolation {#rlspolicyviolation}

Được ném ra khi quyền truy cập bị từ chối hợp lệ bởi một chính sách RLS.

**Thuộc tính:**

- `operation` - Thao tác bị từ chối (read, create, update, delete)
- `table` - Bảng nơi xảy ra vi phạm
- `reason` - Lý do dễ đọc cho việc từ chối
- `policyName` - Tên của chính sách đã từ chối quyền truy cập (tùy chọn)
- `code` - Mã lỗi: `'RLS_POLICY_VIOLATION'`

**Khi nào sử dụng:**

- Người dùng không có quyền cho một thao tác
- Điều kiện chính sách đánh giá thành `false` (từ chối quyền truy cập)
- Nên trả về phản hồi HTTP 403

**Ví dụ:**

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

Được ném ra khi một điều kiện chính sách ném lỗi trong quá trình đánh giá. Điều này khác với `RLSPolicyViolation` - nó cho biết có **lỗi (bug) trong chính mã nguồn của chính sách**, chứ không phải một sự từ chối truy cập hợp lệ.

**Thuộc tính:**

- `operation` - Thao tác đang được thực hiện khi lỗi xảy ra
- `table` - Bảng nơi lỗi xảy ra
- `policyName` - Tên của chính sách đã ném lỗi (tùy chọn)
- `originalError` - Lỗi gốc được ném ra bởi chính sách (tùy chọn)
- `code` - Mã lỗi: `'RLS_POLICY_EVALUATION_ERROR'`
- `stack` - Stack trace kết hợp bao gồm cả stack của lỗi gốc

**Khi nào được ném ra:**

- Điều kiện chính sách ném ra một lỗi ngoài ý muốn
- Lỗi (bug) trong mã nguồn chính sách (ví dụ: truy cập thuộc tính `undefined`)
- Lỗi kiểu dữ liệu trong logic chính sách

**Tại sao tách biệt với RLSPolicyViolation:**

- Giúp phân biệt giữa "truy cập bị từ chối" (kỳ vọng) và "lỗi chính sách" (ngoài ý muốn)
- Giữ nguyên stack trace gốc để phục vụ gỡ lỗi
- Cho biết cần sửa mã nguồn chính sách, không phải quyền của người dùng

**Ví dụ:**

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

**Thực hành tốt nhất:**

- Ghi log các lỗi này kèm đầy đủ stack trace để gỡ lỗi
- Trả về HTTP 500 (không phải 403) vì đây là lỗi phía máy chủ
- Sửa mã nguồn chính sách để xử lý đúng các trường hợp biên
- Thêm kiểm tra null và xử lý lỗi phù hợp trong các chính sách

**Ví dụ cách sửa một chính sách:**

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

Được ném ra khi thiếu RLS context nhưng lại bắt buộc đối với một thao tác.

**Khi nào được ném ra:**

- Thao tác được thực thi bên ngoài `rlsContext.runAsync()`
- `requireContext: true` được thiết lập trong tùy chọn của plugin
- Không có context xác thực khả dụng

**Ví dụ:**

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

### Xử lý lỗi {#handling-errors}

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

### Trình xử lý vi phạm tùy chỉnh {#custom-violation-handler}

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
## Cách RLS hoạt động {#how-rls-works}

Plugin triển khai bảo mật cấp hàng ở **tầng ứng dụng** bằng cách sử dụng **@kysera/executor** để biến đổi truy vấn:

```typescript
// Original query
const posts = await postRepo.findAll()

// With RLS filter policy
// SQL: SELECT * FROM posts WHERE tenant_id = $1

// Filter is automatically added based on context
```

### Kiến trúc {#architecture}

1. **createORM** hoặc **createExecutor** tạo một executor có nhận biết plugin
2. Executor bọc Kysely bằng một Proxy để chặn các phương thức truy vấn
3. Hook `interceptQuery` của plugin RLS được gọi cho mọi thao tác truy vấn
4. Đối với truy vấn SELECT, các chính sách lọc (filter policy) sẽ thêm điều kiện WHERE
5. Đối với câu lệnh UPDATE/DELETE, các vị từ lọc được nối vào mệnh đề WHERE trong `interceptQuery` (v0.9), do đó các thao tác thay đổi dữ liệu chỉ có thể tác động đến các hàng mà ngữ cảnh được phép thấy
6. Các chính sách thay đổi dữ liệu ở cấp giá trị (`allow`/`deny`/`validate`) vẫn chỉ dành riêng cho Repository, được áp dụng trong `extendRepository`
7. **Hoạt động với cả mẫu Repository và DAL** thông qua giao diện Plugin thống nhất

### Chặn truy vấn {#query-interception}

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

**Các thao tác bị chặn:**

- `selectFrom` → Tự động lọc thông qua `interceptQuery`
- `insertInto` → Có sẵn ngữ cảnh; việc kiểm tra chính sách ở cấp giá trị chạy trong `extendRepository` (chỉ Repository)
- `updateTable` → Các vị từ lọc được nối vào WHERE trong `interceptQuery` (v0.9); các chính sách allow/validate ở cấp giá trị vẫn chỉ dành cho Repository
- `deleteFrom` → Các vị từ lọc được nối vào WHERE trong `interceptQuery` (v0.9); các chính sách allow/validate ở cấp giá trị vẫn chỉ dành cho Repository

### Thao tác thay đổi dữ liệu trong DAL {#dal-mutations}

Vì các vị từ lọc được áp dụng trong `interceptQuery`, các câu lệnh UPDATE và DELETE
được xây dựng thông qua DAL (hoặc các truy vấn executor thô) sẽ tự động
được thu hẹp phạm vi xuống các hàng mà ngữ cảnh hiện tại được phép thấy. Các chính sách ở cấp giá trị
(`allow`, `deny`, `validate`) vẫn chỉ chạy thông qua repository.

:::warning{title="INSERT qua DAL không được kiểm tra chính sách"}
Câu lệnh INSERT không có mệnh đề WHERE để RLS thu hẹp phạm vi, và việc chặn ở cấp
trình tạo truy vấn không thể thấy các giá trị được truyền vào `.values()` sau đó. Hãy định tuyến các thao tác chèn
qua repository (nơi các chính sách `allow`/`validate`/`deny` chạy), hoặc thêm
RLS gốc của cơ sở dữ liệu làm lớp bảo vệ dự phòng.
:::

### getRawDb() cho các truy vấn nội bộ {#getrawdb-for-internal-queries}

Khi triển khai các chính sách RLS cần lấy các hàng hiện có (ví dụ: để xác thực cập nhật/xóa), plugin sử dụng `getRawDb()` từ `@kysera/executor` để bỏ qua việc lọc RLS và ngăn chặn đệ quy vô hạn:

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

Điều này đảm bảo rằng các truy vấn nội bộ dùng để đánh giá chính sách sẽ không tự kích hoạt việc lọc RLS.

## Các mẫu đa khách hàng (Multi-Tenant) {#multi-tenant-patterns}

### Cột phân biệt (Discriminator Column) {#discriminator-column}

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

### Trích xuất tên miền phụ (Subdomain) {#subdomain-extraction}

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

### Đa tổ chức (Multi-Organization) {#multi-organization}

```typescript
// Pass the array directly — it compiles to an IN (...) clause;
// an empty array yields an impossible condition (no rows match)
filter('read', ctx => ({
  organization_id: ctx.auth.organizationIds ?? []
}))
```

## Sử dụng với mẫu Repository {#usage-with-repository-pattern}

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

### Các phần mở rộng Repository {#repository-extensions}

Plugin RLS thêm các phương thức sau vào repository:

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

## Sử dụng với mẫu DAL {#usage-with-dal-pattern}

Việc lọc RLS hiện đã hoạt động với mẫu DAL thông qua cơ chế chặn của executor.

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

**Lưu ý**: Mẫu DAL **chỉ hỗ trợ các chính sách lọc (filter policy)** — chúng lọc các truy vấn SELECT và đồng thời thu hẹp phạm vi hàng của các câu lệnh UPDATE/DELETE. Các chính sách xác thực (`allow`, `deny`, `validate`) chỉ hoạt động với mẫu Repository vì chúng yêu cầu chặn phương thức của repository.

## Mẫu CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

Kết hợp cả hai mẫu cho các thao tác ghi và các truy vấn đọc phức tạp:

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

## Thực hành tốt nhất {#best-practices}

### 1. Luôn thiết lập ngữ cảnh {#1-always-set-context}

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

### 2. Hạn chế sử dụng ngữ cảnh hệ thống {#2-use-system-context-sparingly}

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

### 3. Kiểm thử các chính sách {#3-test-policies}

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

### 4. Kết hợp với RLS của cơ sở dữ liệu {#4-combine-with-database-rls}

Để bảo mật tối đa, hãy kết hợp RLS ở tầng ứng dụng với RLS gốc của PostgreSQL. Bạn không cần tự viết tay SQL `CREATE POLICY` — [đường dẫn con `@kysera/rls/native`](#native-postgresql-rls-kyserarlsnative) sẽ tạo các câu lệnh từ schema của bạn và đồng bộ ngữ cảnh RLS với các giá trị `current_setting()`:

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

## Kiểu TypeScript {#typescript-types}

### Định nghĩa kiểu đầy đủ {#full-type-definitions}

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

## Trình phân giải ngữ cảnh (Context Resolvers) {#context-resolvers}

Tìm nạp trước và lưu vào bộ nhớ đệm dữ liệu bất đồng bộ trước khi đánh giá chính sách.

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

## Kiểm soát truy cập cấp trường {#field-level-access-control}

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

### Các mẫu truy cập định sẵn {#predefined-access-patterns}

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

## ReBAC (Kiểm soát truy cập dựa trên mối quan hệ) {#rebac-relationship-based-access-control}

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

### Các đường dẫn mối quan hệ định sẵn {#predefined-relationship-paths}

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

### Trình tạo chính sách (Policy Builders) {#policy-builders-1}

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

## Tổ hợp chính sách {#policy-composition}

### Các mẫu chính sách định sẵn {#predefined-policy-templates}

<!-- doc-snippet: skip -->
```typescript
function createTenantIsolationPolicy(config?: TenantIsolationConfig): ReusablePolicy
function createOwnershipPolicy(config?: OwnershipConfig): ReusablePolicy
function createSoftDeletePolicy(config?: SoftDeleteConfig): ReusablePolicy
function createStatusAccessPolicy(config: StatusAccessConfig): ReusablePolicy
function createAdminPolicy(roles: string[]): ReusablePolicy
```

### Các kiểu cấu hình {#configuration-types}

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

### Các hàm tổ hợp {#composition-functions}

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

### Trình tạo định nghĩa chính sách {#policy-definition-builders}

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

## Nhật ký kiểm toán (Audit Trail) {#audit-trail}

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

### Các bộ điều hợp tích hợp sẵn {#built-in-adapters}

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

## Kiểm thử chính sách {#policy-testing}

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

### Các kiểu kết quả {#result-types}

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

### Các hàm trợ giúp kiểm thử {#test-helpers}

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

## Kích hoạt chính sách có điều kiện {#conditional-policy-activation}

### Các hàm bọc kích hoạt (Activation Wrappers) {#activation-wrappers}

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

Mỗi hàm bọc sẽ thiết lập trường `activationCondition` của chính sách — cùng trường mà các trình tạo chính sách chấp nhận qua `options.condition`. `rlsPlugin()` đánh giá các điều kiện kích hoạt tại thời điểm thực thi ở mọi lệnh gọi nơi các chính sách được phân giải; một chính sách có điều kiện trả về `false` sẽ được coi là không tồn tại cho lệnh gọi đó (một `allow` vắng mặt dưới chế độ `defaultDeny` vẫn sẽ từ chối truy cập).

Ngữ nghĩa:

- **Chỉ đồng bộ (Sync-only)**: các điều kiện chạy bên trong quá trình biến đổi truy vấn. Các điều kiện bất đồng bộ sẽ ném ra `RLSSchemaError` khi khởi tạo plugin; một hàm không phải `async` nhưng trả về Promise sẽ ném ra `RLSSchemaError` ở lần sử dụng đầu tiên.
- **Giữ kích hoạt khi lỗi (Fail-active on error)**: một điều kiện ném ra ngoại lệ sẽ được ghi log thông qua logger của plugin và chính sách vẫn ở trạng thái **kích hoạt** (cách diễn giải nghiêm ngặt nhất — một cổng kiểm soát bị hỏng không bao giờ được nới rộng quyền truy cập).
- **Truy cập Registry**: `PolicyRegistry.getAllows/getDenies/getValidates/getFilters` chấp nhận một tham số tùy chọn ở cuối là `activation?: PolicyActivationContext`; nếu không có tham số này, không có cổng điều kiện kích hoạt nào được áp dụng.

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

Xây dựng ngữ cảnh kích hoạt cho từng lệnh gọi mà plugin sử dụng nội bộ — được xuất ra để sử dụng nâng cao/thủ công:

<!-- doc-snippet: skip -->
```typescript
function resolveActivationContext(
  options: RLSActivationOptions | undefined,
  ctx: RLSContext | null
): PolicyActivationContext
```

Cách phân giải: `environment` lấy từ `options.environment` và dự phòng về `NODE_ENV`; `features` lấy từ `options.features`; `timestamp` là thời điểm hiện tại; `auth` và `meta` lấy từ ngữ cảnh RLS (`meta` được gộp đè lên `options.meta`, trong đó ngữ cảnh sẽ thắng khi có xung đột).

## RLS gốc của PostgreSQL (`@kysera/rls/native`) {#native-postgresql-rls-kyserarlsnative}

Tạo RLS gốc của cơ sở dữ liệu từ cùng một schema, nhằm bảo vệ theo chiều sâu hoặc cho các kết nối bỏ qua executor.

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

## Xác thực tùy chọn Plugin (`@kysera/rls/schema`) {#plugin-options-validation-kyserarlsschema}

Xác thực lúc chạy (runtime) tùy chọn cho `RLSPluginOptions` (yêu cầu `zod`):

```typescript
import {
  RLSPluginOptionsSchema,
  type RLSPluginOptionsInput,
  type RLSPluginOptionsOutput
} from '@kysera/rls/schema'
```

## Danh sách xuất đầy đủ {#complete-exports}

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

Các kiểu hỗ trợ (`PolicyOptions`, `CreateRLSContextOptions`, `PolicyActivationContext`, các kiểu của resolver/audit/field-access/ReBAC, ...) được xuất lại từ gốc gói (package root) — xem `index.ts` của gói để biết toàn bộ bề mặt kiểu.

## Xem thêm {#see-also}

- [Hướng dẫn Plugin RLS](/vi/docs/plugins/rls)
- [Tài liệu tham khảo API Executor](/vi/docs/api/executor)
- [Tài liệu tham khảo API DAL](/vi/docs/api/dal)
- [Tài liệu tham khảo API Repository](/vi/docs/api/repository)
- [Tài liệu tham khảo API Plugin Audit](/vi/docs/api/audit)
