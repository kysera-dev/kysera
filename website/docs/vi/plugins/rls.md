---
title: "Bảo mật cấp hàng (Row-Level Security)"
description: "Plugin bảo mật cấp hàng cho các ứng dụng đa người thuê (multi-tenant)"
slug: "/vi/docs/plugins/rls"
locale: "vi"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Plugin Bảo mật cấp hàng (RLS) {#row-level-security-rls-plugin}

Triển khai các chính sách phân quyền dạng khai báo cho ứng dụng đa người thuê (multi-tenant) với cơ chế tự động chuyển đổi truy vấn, sử dụng AsyncLocalStorage để truyền ngữ cảnh.

Plugin RLS sử dụng giao diện Plugin thống nhất của `@kysera/executor` và hoạt động với cả hai mẫu **Repository** và **DAL** thông qua việc chặn và xử lý truy vấn.

:::caution{title="Thay đổi không tương thích trong v0.8.0"}
**BẢO MẬT: `requireContext` hiện mặc định là `true` (bảo mật theo mặc định)**

Bắt đầu từ v0.8.0, plugin RLS yêu cầu ngữ cảnh RLS theo mặc định. Nếu bạn đang nâng cấp từ phiên bản trước đó và ứng dụng của bạn cho phép các truy vấn không có ngữ cảnh RLS (ví dụ: tác vụ nền, thao tác hệ thống), bạn cần cấu hình plugin một cách tường minh:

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

**Thay đổi này ngăn chặn việc rò rỉ dữ liệu ngoài ý muốn bằng cách đảm bảo mọi truy vấn đều có ngữ cảnh RLS phù hợp.**

Xem [Di chuyển từ v0.7](#migration-from-v07) để biết thêm chi tiết.
:::


## Cài đặt {#installation}

```bash
npm install @kysera/rls
```

`kysely` và `@kysera/executor` là các peer dependency **bắt buộc**. `@kysera/repository` là peer dependency tùy chọn — hãy cài đặt khi bạn sử dụng mẫu Repository (`createORM`), giúp mở khóa các bước kiểm tra chính sách ở cấp độ giá trị và phần mở rộng repository được mô tả bên dưới. `zod` là tùy chọn và chỉ cần thiết cho subpath xác thực `@kysera/rls/schema`.

## Sử dụng cơ bản {#basic-usage}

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

## Cấu hình {#configuration}

### Tùy chọn Plugin {#plugin-options}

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

Để xác thực các tùy chọn này tại thời điểm chạy, subpath tùy chọn `@kysera/rls/schema` (yêu cầu `zod`) export `RLSPluginOptionsSchema` cùng với các kiểu `RLSPluginOptionsInput` / `RLSPluginOptionsOutput` tương ứng.

### Cấu hình bảo mật (v0.8.0+) {#security-configuration-v080}

Plugin RLS cung cấp nhiều chế độ bảo mật nhằm cân bằng giữa tính an toàn và sự linh hoạt:

#### Chế độ bảo mật (Mặc định - Khuyên dùng) {#secure-mode-default---recommended}

**Cấu hình:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Hành vi:**
- **Thiếu ngữ cảnh sẽ ném lỗi `RLSContextError`** - ngăn chặn truy cập cơ sở dữ liệu chưa được lọc
- Đảm bảo mọi truy vấn đều có ngữ cảnh người dùng phù hợp
- **Khuyên dùng cho các ứng dụng production**

**Khi nào nên dùng:** SaaS đa người thuê (multi-tenant), các ứng dụng hướng tới người dùng cuối, bất kỳ hệ thống nào có yêu cầu nghiêm ngặt về cô lập dữ liệu.

#### Chế độ thao tác hệ thống {#system-operations-mode}

**Cấu hình:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Hành vi:**
- Thiếu ngữ cảnh vẫn cho phép truy cập không lọc
- Không ném lỗi
- **Sử dụng cẩn trọng** - có thể làm lộ dữ liệu vượt qua ranh giới giữa các tenant

**Khi nào nên dùng:** Tác vụ nền (background job), tác vụ bảo trì hệ thống, di chuyển dữ liệu (data migration), cron job không có ngữ cảnh người dùng.

**Giải pháp thay thế tốt hơn:** Thay vào đó, hãy sử dụng ngữ cảnh hệ thống:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Chế độ phòng vệ {#defensive-mode}

**Cấu hình:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Hành vi:**
- Thiếu ngữ cảnh sẽ ghi log cảnh báo và **trả về kết quả rỗng** — các thao tác đọc trả về rỗng, còn UPDATE/DELETE bị thu hẹp để khớp với 0 hàng
- An toàn nhưng không ném lỗi
- Hữu ích trong quá trình chuyển đổi sang RLS

**Khi nào nên dùng:** Chuyển đổi các ứng dụng cũ sang RLS, các luồng mã nguồn hỗn hợp được triển khai dần dần.

#### Ma trận bảo mật {#security-matrix}

| requireContext | allowUnfilteredQueries | Hành vi khi thiếu ngữ cảnh                      | Trường hợp sử dụng                    |
|----------------|------------------------|-----------------------------------------------|-----------------------------|
| `true` (mặc định) | Không áp dụng                  | **Ném lỗi `RLSContextError`** (an toàn)         | Ứng dụng production (mặc định)   |
| `false`        | `false` (mặc định)    | **Trả về kết quả rỗng; UPDATE/DELETE khớp 0 hàng** (an toàn) | Chuyển đổi sang RLS, phòng vệ    |
| `false`        | `true`               | **Cho phép truy cập không lọc** (⚠️ không an toàn)      | Tác vụ nền, di chuyển dữ liệu |

:::danger{title="Cảnh báo bảo mật"}
Chỉ sử dụng `allowUnfilteredQueries: true` nếu bạn:
1. Hiểu rõ các hệ lụy về mặt bảo mật
2. Đã thiết lập các biện pháp kiểm soát bảo mật khác (ví dụ: cô lập mạng)
3. Đang chạy các tác vụ nền hoặc thao tác hệ thống không có ngữ cảnh người dùng
4. Không thể sử dụng `rlsContext.asSystemAsync()` để bỏ qua một cách tường minh

**Thiết lập này có thể làm lộ dữ liệu nhạy cảm vượt qua ranh giới giữa các tenant. Hãy sử dụng ngữ cảnh hệ thống thay thế bất cứ khi nào có thể.**
:::

#### Ví dụ {#examples}

**Ứng dụng SaaS Production:**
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

**Tác vụ nền (Cách 1 - Khuyên dùng):**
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

**Tác vụ nền (Cách 2 - Kém an toàn hơn):**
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

### Tùy chọn Schema bảng {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Mỗi phần tử trong `policies` là một `PolicyDefinition` — một giao diện duy nhất được dùng chung cho tất cả các loại chính sách (không có giao diện riêng cho từng loại):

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

Bạn hiếm khi cần viết thủ công các đối tượng này — các [trình tạo chính sách](#policy-builders) bên dưới sẽ trả về chúng.

### So sánh các tùy chọn bỏ qua (Bypass) {#bypass-options-comparison}

**Bỏ qua ở cấp plugin** (`excludeTables`, `bypassRoles`):

- Áp dụng cho **tất cả các bảng** trên toàn cục
- Thiết lập tại thời điểm khởi tạo plugin
- Hữu ích để loại trừ các bảng hệ thống hoặc các vai trò super-admin

**Bỏ qua ở cấp bảng** (`skipFor`):

- Chỉ áp dụng cho **bảng cụ thể**
- Thiết lập trong định nghĩa schema của bảng
- Hữu ích cho quyền truy cập quản trị theo từng bảng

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

## Trình tạo chính sách {#policy-builders}

Cả bốn trình tạo đều nhận một tham số cuối tùy chọn `options?: PolicyOptions` và trả về một `ConditionalPolicyDefinition` (một `PolicyDefinition` có thể mang thêm điều kiện kích hoạt):

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Cấp quyền dựa trên điều kiện. Trả về `true` để cho phép truy cập, `false` để từ chối.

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

**Các thao tác:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'`, hoặc một mảng các thao tác.

### deny {#deny}

Từ chối quyền truy cập một cách tường minh. Được ưu tiên cao hơn các chính sách allow. Trả về `true` để từ chối truy cập.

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

**Độ ưu tiên:** Các chính sách deny mặc định có độ ưu tiên là `100` (cao hơn các chính sách allow).

### filter {#filter}

Thêm điều kiện WHERE vào các truy vấn. Trả về một đối tượng gồm các cặp cột-giá trị. Các vị từ lọc được áp dụng cho truy vấn SELECT **và cho phạm vi hàng của các câu lệnh UPDATE và DELETE** — policy registry bỏ qua thao tác được khai báo khi thu thập bộ lọc, do đó một `filter('read', ...)` cũng sẽ thu hẹp các hàng mà UPDATE hoặc DELETE có thể tác động.

:::warning{title="Chỉ hỗ trợ đồng bộ"}
**Các điều kiện lọc phải là hàm đồng bộ.** Các chính sách lọc bất đồng bộ không được hỗ trợ vì bộ lọc được áp dụng trực tiếp vào query builder tại thời điểm xây dựng truy vấn. Hãy sử dụng chính sách `allow()` hoặc `validate()` nếu bạn cần xử lý bất đồng bộ.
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

**Các thao tác:** Chỉ `'read'` hoặc `'all'` (sẽ chuyển thành `'read'`).

**Giá trị điều kiện:** các giá trị thông thường được biên dịch thành phép so sánh `=` và `null` thành `IS NULL`. Truyền trực tiếp một mảng để tạo mệnh đề SQL `IN` — một mảng rỗng tạo ra điều kiện bất khả thi, khiến truy vấn không khớp với hàng nào. Một điều kiện có giá trị `undefined` sẽ không khớp với hàng nào. Hãy bỏ qua một khóa một cách tường minh khi chính sách cố ý cho phép phạm vi rộng hơn. Trả về `{}` sẽ không thêm ràng buộc nào từ bộ lọc đó.

### validate {#validate}

Xác thực dữ liệu đầu vào trước các thao tác create/update. Trả về `true` nếu dữ liệu hợp lệ, ngược lại trả về `false`.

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

**Các thao tác:** `'create'`, `'update'`, hoặc `'all'` (mở rộng thành cả create và update).

## Định nghĩa Schema {#schema-definition}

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

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` xác thực schema và trả về nó; các khóa bảng bị ràng buộc kiểu với các bảng của `DB`. Mọi bảng được liệt kê đều phải cung cấp `policies` dưới dạng một **mảng** — bất kỳ giá trị nào khác (ví dụ: `public_content: {}`) đều ném lỗi `RLSSchemaError`. Một mảng rỗng `policies: []` đơn thuần cũng không đồng nghĩa với quyền truy cập đầy đủ: với mặc định `defaultDeny: true`, các thao tác ghi (mutation) trên bảng đó sẽ bị từ chối vì không có chính sách allow nào có thể khớp. Quyền truy cập đầy đủ, không lọc được thể hiện bằng cách bỏ qua bảng khỏi schema (hoặc thông qua `excludeTables`), hoặc — để giữ bảng được liệt kê một cách tường minh — `{ policies: [], defaultDeny: false }`, thiết lập này không áp dụng bộ lọc nào và cho phép mọi thao tác ghi.

## Quản lý ngữ cảnh {#context-management}

RLS sử dụng `AsyncLocalStorage` của Node.js để tự động truyền ngữ cảnh qua các thao tác bất đồng bộ mà không cần truyền tham số thủ công.

### Thiết lập ngữ cảnh {#setting-context}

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

### Cấu trúc ngữ cảnh RLS {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Cấu trúc ngữ cảnh xác thực {#auth-context-structure}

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

### Các phương thức trợ giúp ngữ cảnh {#context-helper-methods}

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

### Ngữ cảnh hệ thống (Bỏ qua RLS) {#system-context-bypass-rls}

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

**Lưu ý:** `asSystem()` và `asSystemAsync()` yêu cầu phải có sẵn một ngữ cảnh RLS và sẽ ném lỗi `RLSContextError` nếu không tồn tại ngữ cảnh nào.

## Đánh giá chính sách {#policy-evaluation}

### Ngữ cảnh khả dụng trong chính sách {#context-available-in-policies}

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

### Luồng đánh giá chính sách {#policy-evaluation-flow}

Khi khởi tạo, plugin biên dịch schema thành một `PolicyRegistry` (cũng được export cho mục đích sử dụng nâng cao), giúp nhóm các chính sách của từng bảng thành allow, deny, filter và validate. Sau đó, các chính sách được đánh giá khác nhau tùy thuộc vào loại thao tác:

**Đối với các câu lệnh SELECT, UPDATE và DELETE (`interceptQuery`):**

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

Luồng truy vấn chỉ áp dụng các chính sách **filter**. Các bộ lọc được lấy từ `registry.getFilters(table)` với các điều kiện kích hoạt đã được phân giải — một bộ lọc có điều kiện đang không hoạt động đối với ngữ cảnh hiện tại được coi như không tồn tại. Kết quả `getConditions(ctx)` của mỗi bộ lọc đang hoạt động (ví dụ: `{ tenant_id: 1, status: 'active' }`) được kết hợp bằng AND vào mệnh đề `WHERE` của câu lệnh: đối với SELECT, điều này giới hạn phạm vi đọc, và đối với UPDATE/DELETE (v0.9+), chính các vị từ đó khiến các hàng nằm ngoài phạm vi hàng của người gọi không thể bị tác động qua bất kỳ đường dẫn nào, bao gồm cả DAL. INSERT không có mệnh đề `WHERE` để thu hẹp — các bước kiểm tra ở cấp độ giá trị của nó chạy trong guard của repository bên dưới. Khi thiếu ngữ cảnh, plugin ném lỗi `RLSContextError` (mặc định `requireContext: true`) hoặc, với `requireContext: false` và không có `allowUnfilteredQueries`, nối thêm một vị từ bất khả thi để câu lệnh khớp với 0 hàng. Các vai trò `skipFor` ở cấp bảng bỏ qua trình chuyển đổi tương tự như `bypassRoles` ở cấp plugin.

**Đối với các thao tác ghi (create/update/delete thông qua `extendRepository`):**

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

Các chính sách deny được đánh giá đầu tiên và ghi đè mọi thứ khác — chỉ cần một giá trị `true` sẽ ném lỗi `RLSPolicyViolation`. Các chính sách validate (chỉ dành cho create và update) phải đều vượt qua. Sau đó, các chính sách allow cần ít nhất một chính sách khớp, và `defaultDeny: true` sẽ từ chối mọi thao tác ghi trên bảng nếu hoàn toàn không có chính sách allow nào đang hoạt động. Các điều kiện kích hoạt được phân giải một lần cho mỗi lần kiểm tra, và một chính sách allow không hoạt động được tính như không tồn tại — điều này dưới `defaultDeny` vẫn sẽ bị từ chối.

### Tóm tắt các loại chính sách {#policy-type-summary}

| Loại         | Thao tác     | Đánh giá              | Hành vi              |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter**   | SELECT + phạm vi hàng UPDATE/DELETE | `interceptQuery`        | Thêm điều kiện WHERE |
| **deny**     | Mọi thao tác ghi  | Đầu tiên trong mutation guard | Nếu true → ném lỗi       |
| **validate** | create, update | Sau deny              | Tất cả phải là true      |
| **allow**    | Mọi thao tác ghi  | Cuối cùng                    | ≥1 phải là true       |
## Mở rộng Repository {#repository-extensions}

Khi sử dụng RLS với mẫu Repository, plugin sẽ tự động mở rộng các repository bằng các phương thức nhận biết RLS.

### withoutRLS {#withoutrls}

Thực thi các thao tác bỏ qua RLS (yêu cầu phải có context hiện tại):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Tương đương với:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Kiểm tra xem người dùng hiện tại có thể thực hiện thao tác trên một hàng hay không:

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

**Các thao tác:** `'read'`, `'create'`, `'update'`, `'delete'`

**Giá trị trả về:** `true` nếu quyền truy cập được phép, `false` nếu ngược lại. Không bao giờ ném lỗi.

### Thao tác ghi hàng loạt {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` thực thi cùng các chính sách dựa trên giá trị
như N lệnh gọi đơn hàng — thao tác ghi hàng loạt không bao giờ bỏ qua chính sách:

- **bulkCreate** đánh giá `validate('create')` / `allow('create')` cho từng đầu vào
  (không cần truy xuất hàng, nên không bị giới hạn số lượng).
- **bulkUpdate / bulkDelete** truy xuất các hàng bị ảnh hưởng trong MỘT câu lệnh SELECT theo lô
  (thông qua bộ nhớ đệm hàng dùng chung cho mỗi thao tác, nhờ đó các hàng mà plugin kiểm toán
  đã truy xuất để ghi lại giá trị cũ sẽ được tái sử dụng) và đánh giá
  `allow`/`deny`/`validate` trên từng hàng. Các id không khớp với hàng nào sẽ được chuyển cho
  phần xử lý không tìm thấy của phương thức cơ sở, giống hệt các lệnh gọi đơn hàng.
- Các bảng có chính sách cho thao tác thuộc loại **chỉ dùng bộ lọc** (và không phải
  mặc định từ chối) sẽ bỏ qua hoàn toàn bước truy xuất — các chính sách `filter()` đã được
  thực thi sẵn trong SQL cho các câu lệnh `SELECT`, `UPDATE` và `DELETE`.

Quá trình đánh giá trên từng hàng được giới hạn bởi `maxBulkRowChecks` (mặc định `1000`). Một
lô lớn hơn sẽ ném ra `RLSPolicyEvaluationError` thay vì âm thầm giảm cấp:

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

:::caution{title="Các phương thức xóa mềm hàng loạt"}
Các phương thức riêng của plugin xóa mềm (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) được giới hạn phạm vi
bởi các chính sách `filter()` ở cấp độ SQL, nhưng các chính sách `allow`/`deny` dựa trên giá trị
KHÔNG chạy đối với chúng (plugin xóa mềm mở rộng repository sau RLS,
nên RLS không thể bọc các phương thức chưa tồn tại). Hãy biểu diễn
các quy tắc truy cập xóa mềm dưới dạng chính sách `filter()`, hoặc kiểm soát các lệnh gọi đó bằng
`canAccess()`.
:::

Tương tự các hàm bọc đơn hàng, kiểm tra hàng loạt hoạt động theo cơ chế kiểm tra-rồi-thực thi: hãy chạy chúng bên trong
một giao dịch khi các tiến trình ghi đồng thời có thể làm thay đổi quyền sở hữu hàng giữa bước
kiểm tra và bước ghi dữ liệu (TOCTOU).

## Các mẫu Multi-Tenant {#multi-tenant-patterns}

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

### Trích xuất Subdomain {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Xử lý lỗi {#error-handling}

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

### Các loại lỗi {#error-types}

Mọi lỗi RLS đều kế thừa `RLSError`, lớp này kế thừa `DatabaseError` từ `@kysera/core` — vì vậy logic xử lý `instanceof DatabaseError` hiện có sẽ bắt được chúng cùng với các lỗi cơ sở dữ liệu Kysera khác.

**`RLSPolicyViolation`**

- Được ném ra khi quyền truy cập bị từ chối hợp lệ bởi một chính sách
- Người dùng không có quyền thực hiện thao tác
- Mang theo `operation`, `table`, `reason`, và tùy chọn `policyName` (không chứa thông tin người dùng)
- Nên trả về mã phản hồi 403

**`RLSPolicyEvaluationError`**

- Được ném ra khi một điều kiện chính sách ném lỗi trong quá trình đánh giá
- Cho thấy lỗi nằm ngay trong mã nguồn của chính sách
- Giữ nguyên stack trace gốc để phục vụ gỡ lỗi
- Nên trả về mã phản hồi 500 và cần được điều tra

**Ví dụ:**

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

- Được ném ra khi thiếu RLS context
- Thao tác yêu cầu xác thực nhưng chưa thiết lập context nào
- Thông báo mặc định: `"No RLS context found. Ensure code runs within withRLSContext()"` (có thể truyền thông báo tùy chỉnh)
- Nên trả về mã phản hồi 401

## Hỗ trợ mẫu DAL {#dal-pattern-support}

Cơ chế lọc RLS hoạt động tự động với mẫu DAL thông qua việc chặn và biến đổi truy vấn của `@kysera/executor`.

### Sử dụng với DAL {#usage-with-dal}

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

### Những gì hoạt động với DAL {#what-works-with-dal}

| Tính năng                             | Hoạt động trong DAL? | Ghi chú                                         |
| ------------------------------------- | -------------------- | ----------------------------------------------- |
| `rlsContext.runAsync()`               | ✅ Có                | Quản lý context                                 |
| `rlsContext.getContextOrNull()`       | ✅ Có                | Truy cập context                                |
| `rlsContext.asSystemAsync()`          | ✅ Có                | Bỏ qua quyền hệ thống                           |
| **Lọc SELECT tự động**                | ✅ **Có**            | Thông qua `interceptQuery`                      |
| **Lọc phạm vi hàng UPDATE/DELETE**    | ✅ **Có**            | Vị từ lọc được nối thêm vào WHERE               |
| Xác thực ghi dữ liệu cấp giá trị      | ❌ Không             | Chỉ dành cho Repository (`extendRepository`)    |
| Kiểm tra chính sách INSERT            | ❌ Không             | Không có WHERE để thu hẹp — hãy dùng Repository |
| `repo.withoutRLS()`                   | ❌ Không             | Chỉ là phương thức của Repository               |
| `repo.canAccess()`                    | ❌ Không             | Chỉ là phương thức của Repository               |

:::warning{title="INSERT qua DAL không được kiểm tra chính sách"}
Câu lệnh INSERT không có mệnh đề WHERE để RLS thu hẹp phạm vi, và cơ chế chặn ở cấp độ
query builder không thể nhìn thấy các giá trị được truyền sau đó vào `.values()`. Hãy điều hướng các thao tác chèn
qua repository (nơi các chính sách `allow`/`validate`/`deny` chạy), hoặc thêm
RLS gốc của cơ sở dữ liệu làm lớp bảo vệ dự phòng.
:::

### Chính sách Filter so với Validation {#filter-vs-validation-policies}

- **Chính sách bộ lọc** (`filter()`) hoạt động trong **cả Repository và DAL** — được áp dụng thông qua `interceptQuery()`
  cho SELECT **và, kể từ v0.9, cho phạm vi hàng của UPDATE/DELETE**
- **Chính sách xác thực** (`allow()`, `deny()`, `validate()`) chỉ hoạt động trong **Repository** — được áp dụng thông qua `extendRepository()`

Để so sánh toàn diện, xem [Hướng dẫn Repository và DAL](/vi/docs/guides/dal-vs-repository).

## Cách thức hoạt động của RLS {#how-rls-works}

Plugin RLS triển khai bảo mật cấp hàng ở **tầng ứng dụng** bằng cách sử dụng `@kysera/executor` để biến đổi truy vấn:

### Kiến trúc {#architecture}

1. **createORM** hoặc **createExecutor** tạo ra một executor nhận biết plugin
2. Executor bọc Kysely bằng một Proxy để chặn các phương thức truy vấn
3. Hook `interceptQuery` của plugin RLS được gọi cho mọi thao tác truy vấn
4. Đối với truy vấn SELECT, các chính sách bộ lọc sẽ thêm các điều kiện WHERE
5. Đối với các câu lệnh UPDATE/DELETE, các vị từ lọc được nối vào mệnh đề WHERE trong `interceptQuery` (v0.9), nhờ đó các thao tác ghi chỉ có thể chạm tới những hàng mà context được phép nhìn thấy
6. Các chính sách ghi dữ liệu cấp giá trị (`allow`/`deny`/`validate`) vẫn chỉ áp dụng cho Repository, được gắn trong `extendRepository`
7. **Hoạt động với cả mẫu Repository và DAL** thông qua giao diện Plugin thống nhất

### Chặn và biến đổi truy vấn {#query-interception}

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

**Các thao tác được chặn:**

- `selectFrom` → Lọc tự động qua `interceptQuery` (hoạt động ở cả Repository và DAL)
- `insertInto` → Có sẵn context; các kiểm tra chính sách cấp giá trị chạy trong `extendRepository` (chỉ Repository)
- `updateTable` → Các vị từ lọc được nối vào WHERE trong `interceptQuery` (v0.9); các chính sách allow/validate cấp giá trị vẫn chỉ áp dụng cho Repository
- `deleteFrom` → Các vị từ lọc được nối vào WHERE trong `interceptQuery` (v0.9); các chính sách allow/validate cấp giá trị vẫn chỉ áp dụng cho Repository

### getRawDb() cho các truy vấn nội bộ {#getrawdb-for-internal-queries}

Khi triển khai các chính sách RLS cần truy xuất các hàng hiện có (ví dụ: để xác thực thao tác cập nhật/xóa), plugin sử dụng `getRawDb()` từ `@kysera/executor` để bỏ qua bộ lọc RLS và ngăn ngừa đệ quy vô hạn:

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

Điều này đảm bảo rằng các truy vấn nội bộ dùng để đánh giá chính sách sẽ không tự kích hoạt bộ lọc RLS.

:::tip{title="RLS gốc của PostgreSQL"}
Để thực thi ở cấp độ cơ sở dữ liệu — bảo vệ theo chiều sâu, hoặc bao phủ các luồng mã bỏ qua hoàn toàn executor — hãy kết hợp plugin này với RLS gốc của PostgreSQL. Bạn không cần tự viết tay SQL `CREATE POLICY`: [đường dẫn con `@kysera/rls/native`](#database-native-rls-kyserarlsnative) tạo các câu lệnh từ cùng một schema và đồng bộ RLS context sang các giá trị `current_setting()`.
:::

## Thực hành tốt nhất {#best-practices}

### 1. Luôn thiết lập Context kèm Timestamp {#1-always-set-context-with-timestamp}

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

### 2. Hạn chế sử dụng System Context {#2-use-system-context-sparingly}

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

### 3. Xác thực các yêu cầu của Context {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` nhận `{ auth, request?, meta? }`, xác thực auth context và tự động thiết lập `timestamp` cho bạn:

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

### 4. Kiểm thử kỹ lưỡng các chính sách {#4-test-policies-thoroughly}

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

### 5. Sử dụng chính sách có tên để gỡ lỗi {#5-use-named-policies-for-debugging}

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

Các chính sách được đặt tên cung cấp thông báo lỗi và nhật ký kiểm toán rõ ràng hơn.

## Ví dụ sử dụng hoàn chỉnh {#complete-usage-examples}

### Ứng dụng SaaS Multi-Tenant {#multi-tenant-saas-application}

Khởi tạo service một lần. Xác thực người gọi trên máy chủ trước khi tạo principal cho từng yêu cầu. Chỉ truyền ID bài viết và tiêu đề đã được xác thực vào `rename`, tách thông tin tác giả và tenant khỏi payload của yêu cầu. Chuyển đổi `RLSPolicyViolation` thành phản hồi forbidden (403) ở tầng HTTP.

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

### Kiểm soát truy cập dựa trên vai trò (RBAC) {#role-based-access-control-rbac}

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

### Sử dụng với mẫu DAL {#using-with-dal-pattern}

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

### Mẫu CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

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
## Chuyển đổi từ v0.7 {#migration-from-v07}

### Thay đổi không tương thích: Giá trị mặc định của `requireContext` {#breaking-change-requirecontext-default}

**Những gì đã thay đổi:**
- v0.7.x: `requireContext` mặc định là `false` (không bắt buộc)
- v0.8.0+: `requireContext` mặc định là `true` (bảo mật theo mặc định)

**Lý do thay đổi:**
Giá trị mặc định trước đây cho phép thực hiện truy vấn mà không cần RLS context, điều này có thể dẫn đến rò rỉ dữ liệu ngoài ý muốn trong các ứng dụng multi-tenant. Giá trị mặc định mới đảm bảo mọi truy vấn đều có context phù hợp.

**Các chiến lược chuyển đổi:**

#### Chiến lược 1: Thêm RLS context ở mọi nơi (Khuyến nghị) {#strategy-1-add-rls-context-everywhere-recommended}

Cập nhật ứng dụng của bạn để luôn cung cấp RLS context:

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

**Ưu điểm:** Bảo mật nhất, context rõ ràng, phát hiện thiếu context ngay tại runtime
**Nhược điểm:** Yêu cầu chỉnh sửa mã nguồn trên toàn bộ ứng dụng

#### Chiến lược 2: Sử dụng system context cho các tác vụ nền {#strategy-2-use-system-context-for-background-jobs}

Giữ nguyên cấu hình mặc định bảo mật nhưng sử dụng system context cho các thao tác đặc quyền:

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

**Ưu điểm:** Bảo mật theo mặc định, thể hiện rõ chủ đích đối với quyền truy cập đặc quyền
**Nhược điểm:** Yêu cầu bọc các tác vụ nền trong system context

#### Chiến lược 3: Tắt mặc định bảo mật (Không khuyến nghị) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Khôi phục hành vi cũ bằng cách đặt tường minh `requireContext: false`:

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

**Ưu điểm:** Không cần chỉnh sửa mã nguồn
**Nhược điểm:** Không an toàn, có thể làm rò rỉ dữ liệu, làm mất đi mục đích của RLS

**Chỉ sử dụng cách này như một biện pháp tạm thời trong quá trình chuyển đổi, sau đó hãy chuyển sang Chiến lược 1 hoặc 2.**

### Thay đổi không tương thích: Loại bỏ `skipTables` {#breaking-change-skiptables-removed}

**Những gì đã thay đổi trong v0.8.0:**
- Tùy chọn `skipTables` đã lỗi thời đã bị loại bỏ
- Thay vào đó hãy sử dụng `excludeTables` để loại trừ bảng

**Chuyển đổi:**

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

**Danh sách kiểm tra chuyển đổi:**

1. Tìm kiếm `skipTables` trong codebase của bạn
2. Thay thế tất cả các vị trí đó bằng `excludeTables`
3. Kiểm thử để đảm bảo các bảng được loại trừ vẫn bỏ qua RLS

### Kiểm thử quá trình chuyển đổi {#testing-your-migration}

Sau khi nâng cấp lên v0.8.0, hãy kiểm thử các kịch bản sau:

**1. Truy vấn của người dùng yêu cầu phải có context**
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

**2. System context bỏ qua RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Các bảng được loại trừ bỏ qua RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. User context lọc dữ liệu chính xác**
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
## Tính năng nâng cao {#advanced-features}

Plugin RLS bao gồm các tính năng cấp doanh nghiệp cho những kịch bản phân quyền phức tạp. Các mục dưới đây trình bày phần API chính; hãy xem phần export tại index của package để biết đầy đủ các kiểu dữ liệu và tiện ích hỗ trợ.

### Trình phân giải ngữ cảnh (Context Resolvers) {#context-resolvers}

Tìm nạp trước và lưu cache dữ liệu bất đồng bộ (như tư cách thành viên tổ chức) trước khi đánh giá chính sách. Điều này giúp các chính sách luôn đồng bộ và nhanh chóng.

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

`cacheKey` có thể trả về `undefined` để tắt việc lưu cache cho một ngữ cảnh cụ thể; `cacheTtl` tính bằng giây (mặc định 300).

### Kiểm soát truy cập cấp trường (Field-Level Access Control) {#field-level-access-control}

Kiểm soát quyền truy cập vào từng cột riêng lẻ với hỗ trợ che dữ liệu (masking).

:::caution{title="API độc lập"}
Kiểm soát truy cập cấp trường **không được tích hợp sẵn vào `rlsPlugin()`** — các truy vấn không
tự động che cột. Hãy tự tạo registry và processor rồi gọi
`maskRows()` thủ công trên kết quả truy vấn.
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

Cấu hình cho từng trường là `{ read?, write?, maskedValue?, omitWhenHidden? }` (các điều kiện có thể là bất đồng bộ); cấu hình cho từng bảng hỗ trợ `default: 'allow' | 'deny'` đối với các trường chưa được cấu hình và `skipFor` cho các vai trò được bỏ qua kiểm tra.

**Các phương thức của processor** (ngữ cảnh luôn được lấy từ AsyncLocalStorage, không bao giờ truyền dưới dạng tham số):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (hoặc một mảng các phần tử đó)
- `validateWrite(table, data, existingRow?)` — ném ra `RLSPolicyViolation` nếu bất kỳ trường nào trong `data` không được phép ghi
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — loại bỏ các trường không được phép ghi thay vì ném lỗi
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

Registry cung cấp `canReadField(table, field, ctx)` và `canWriteField(table, field, ctx)` — cả hai đều bất đồng bộ, nhận một `PolicyEvaluationContext` và trả về `Promise<boolean>` — cùng với `getFieldConfig`, `getTableConfig`, `getConfiguredFields` và `clear()`.

**Các mẫu định nghĩa sẵn:**

- `ownerOnly(ownerField = 'id')` - Chỉ chủ sở hữu hàng mới có thể đọc/ghi
- `ownerOrRoles(roles, ownerField = 'id')` - Chủ sở hữu hoặc các vai trò được liệt kê
- `rolesOnly(roles)` - Chỉ các vai trò được chỉ định
- `readOnly(readCondition?)` - Có thể đọc (tùy chọn giới hạn bởi điều kiện), không bao giờ được ghi
- `neverAccessible()` - Không bao giờ được đọc hoặc ghi (trường bị lược bỏ khỏi kết quả)
- `maskedField(maskFn, readCondition)` - Áp dụng `maskFn(value)` trừ khi điều kiện đọc được thỏa mãn
- `publicReadRestrictedWrite(writeCondition)` - Ai cũng có thể đọc, điều kiện kiểm soát quyền ghi

### Kiểm soát truy cập dựa trên mối quan hệ (ReBAC) {#relationship-based-access-control-rebac}

Định nghĩa quyền truy cập dựa trên các mối quan hệ bằng cách sử dụng truy vấn con EXISTS.

:::caution{title="API độc lập"}
ReBAC **không được tích hợp sẵn vào `rlsPlugin()`** — các chính sách quan hệ không được
áp dụng cho các truy vấn bị chặn bắt. Hãy tự tạo registry và transformer
rồi chạy truy vấn qua `transform()` một cách thủ công.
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

`transform(qb, table, operation = 'read')` áp dụng mọi chính sách quan hệ phù hợp vào query builder. Để gỡ lỗi hoặc ghép SQL thủ công, `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` trả về `{ sql, params }` thô cho điều kiện EXISTS của một chính sách.

`allowRelation(operation, relationshipPath, endCondition, options?)` và `denyRelation(...)` nhận điều kiện đầu cuối dưới dạng một plain object hoặc một hàm `(ctx) => Record<string, unknown>` — không có kiểu dữ liệu riêng cho điều kiện đầu cuối — cùng với tùy chọn `{ name?, priority? }`. Các chính sách từ chối có độ ưu tiên mặc định là 100 và tạo ra `NOT EXISTS`.

### Kết hợp chính sách (Policy Composition) {#policy-composition}

Tạo các mẫu chính sách có thể tái sử dụng.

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

**Các mẫu dựng sẵn** (mỗi mẫu trả về một `ReusablePolicy` với mảng `policies` để gắn vào schema):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — lọc thao tác đọc theo `tenantColumn` (mặc định `'tenant_id'`); khi `validateOnMutation: true` (mặc định) cũng xác thực rằng thao tác tạo thiết lập đúng tenant của người gọi và thao tác cập nhật không thay đổi nó
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — cho phép `ownerOperations` (mặc định `['read', 'update', 'delete']`) khi `ownerColumn` của hàng (mặc định `'owner_id'`) khớp với người gọi; `canDelete: false` (mặc định `true`) thêm một quy tắc từ chối xóa tường minh
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — khi `filterOnRead: true` (mặc định) lọc các thao tác đọc chỉ lấy các hàng có `deletedColumn` (mặc định `'deleted_at'`) là null; `preventHardDelete: true` (mặc định) từ chối các thao tác xóa
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — cho phép đọc công khai đối với `publicStatuses` và từ chối cập nhật/xóa ngoài `editableStatuses`/`deletableStatuses` trên `statusColumn` (mặc định `'status'`)
- `createAdminPolicy(roles: string[])` — cho phép mọi thao tác đối với các vai trò được chỉ định

**Tự xây dựng các mẫu của riêng bạn:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — bọc các định nghĩa chính sách thô thành một `ReusablePolicy` có tên
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — kết hợp nhiều loại chính sách trong một lần gọi; `allow`/`deny` nhận map điều kiện theo khóa thao tác và `validate` nhận `{ create?, update? }`

**Kết hợp và điều chỉnh:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — nối các chính sách từ nhiều mẫu thành một tên mới
- `extendPolicy(base, additional: PolicyDefinition[])` — nối thêm các chính sách vào một mẫu
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — thay thế các chính sách của một mẫu theo `name` của chúng

### Nhật ký kiểm toán (Audit Trail) {#audit-trail}

Ghi log toàn bộ quyết định của chính sách với cơ chế đệm (buffering) và lấy mẫu (sampling).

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

### Kiểm thử chính sách (Policy Testing) {#policy-testing}

Kiểm thử đơn vị (unit test) các chính sách mà không cần cơ sở dữ liệu.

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

### Kích hoạt chính sách có điều kiện {#conditional-policy-activation}

Gắn các điều kiện kích hoạt vào chính sách cho hành vi giới hạn theo môi trường, feature flag hoặc thời gian.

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

Mỗi helper bọc chính sách được trả về bởi `policyFn` và thiết lập `activationCondition` của nó — chính là trường mà các builder nhận trực tiếp thông qua `options.condition`:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Các điều kiện kích hoạt nhận vào một `PolicyActivationContext`, là một kiểu độc lập (nó **không** kế thừa `PolicyEvaluationContext`):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` đánh giá các điều kiện kích hoạt tại thời điểm thực thi, trên mọi lần gọi mà chính sách được phân giải. Một chính sách có điều kiện trả về `false` sẽ được coi là **vắng mặt** trong lần gọi đó: một quy tắc `allow` vắng mặt dưới chế độ `defaultDeny` vẫn sẽ từ chối truy cập, trong khi một quy tắc `deny`/`filter`/`validate` vắng mặt đơn giản là không áp đặt ràng buộc.

Ngữ cảnh kích hoạt được tổng hợp cho mỗi lần gọi từ các nguồn sau:

- `environment` — tùy chọn `activation.environment` của plugin, dự phòng bằng biến môi trường `NODE_ENV`
- `features` — tùy chọn `activation.features` của plugin (các feature flag không có biến môi trường dự phòng)
- `timestamp` — thời điểm hiện tại lúc thực hiện truy vấn/biến đổi dữ liệu (vì vậy các cổng `whenTimeRange` bám theo đồng hồ thực tế, không phải thời điểm tạo ngữ cảnh)
- `auth` / `meta` — ngữ cảnh RLS đang hoạt động; `meta` hợp nhất `activation.meta` tĩnh của plugin với `meta` theo từng yêu cầu của ngữ cảnh (ngữ cảnh được ưu tiên khi có xung đột)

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

:::info{title="Chỉ hỗ trợ đồng bộ, kích hoạt mặc định khi gặp lỗi"}
Các điều kiện kích hoạt phải là **đồng bộ** — chúng chạy bên trong quá trình biến đổi truy vấn. Các điều kiện bất đồng bộ sẽ bị từ chối với lỗi `RLSSchemaError` khi khởi tạo plugin (hoặc ở lần sử dụng đầu tiên, nếu một hàm không có từ khóa `async` lại trả về một Promise). Một điều kiện bị **ném lỗi** sẽ xử lý an toàn theo hướng đóng (fail-closed): chính sách được coi là **đang kích hoạt** — cách diễn giải chặt chẽ nhất, để một điều kiện bị hỏng không bao giờ âm thầm nới lỏng quyền truy cập — và lỗi được ghi nhận thông qua logger của plugin. Hãy phân giải các đầu vào bất đồng bộ (dịch vụ flag, kho cấu hình) trước khi định nghĩa chính sách và đóng gói kết quả thông qua closure.
:::

### RLS gốc của cơ sở dữ liệu (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

Subpath `@kysera/rls/native` tạo ra RLS gốc của PostgreSQL từ cùng một schema, nhờ đó cơ sở dữ liệu thực thi cô lập dữ liệu ngay cả đối với những kết nối đi vòng qua executor:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` phát sinh các câu lệnh `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` cùng với `CREATE POLICY`; `generateDropStatements(schema, options?)` tạo mã dọn dẹp (teardown). Chỉ các chính sách `allow`/`deny` có mang SQL `using` / `withCheck` mới được chuyển dịch (deny trở thành `AS RESTRICTIVE`, `role` trở thành mệnh đề `TO`) — các chính sách `filter`/`validate` vẫn nằm ở phía ứng dụng. Tùy chọn: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` bọc trình tạo thành một script migration up/down hoàn chỉnh.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — thiết lập `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` và `app.is_system` thông qua `set_config(..., true)` (phạm vi giao dịch), để các chính sách gốc có thể đọc chúng bằng `current_setting()`.
- `clearPostgresContext(db)` — đặt lại các thiết lập đó.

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

## Xem thêm {#see-also}

- [Tổng quan về Plugin](/vi/docs/plugins/overview)
- [Hướng dẫn viết Plugin](/vi/docs/plugins/authoring-guide)
- [Tài liệu tham khảo API @kysera/rls](/vi/docs/api/rls)
- [Tài liệu tham khảo API @kysera/executor](/vi/docs/api/executor)
- [Tài liệu tham khảo API @kysera/dal](/vi/docs/api/dal)
- [Hướng dẫn so sánh Repository và DAL](/vi/docs/guides/dal-vs-repository)
