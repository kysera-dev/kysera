---
title: "行レベルセキュリティ"
description: "マルチテナントアプリケーション向けの行レベルセキュリティプラグイン"
slug: "/ja/docs/plugins/rls"
locale: "ja"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# 行レベルセキュリティ（RLS）プラグイン {#row-level-security-rls-plugin}

コンテキスト伝播に AsyncLocalStorage を用いた自動クエリ変換により、マルチテナントアプリケーション向けの宣言的な認可ポリシーを実装します。

RLS プラグインは統一された `@kysera/executor` プラグインインターフェースを使用し、クエリインターセプトを通じて **Repository** パターンと **DAL** パターンの両方で動作します。

:::caution{title="v0.8.0 での破壊的変更"}
**セキュリティ：`requireContext` のデフォルト値が `true`（デフォルトでセキュア）になりました**

v0.8.0 以降、RLS プラグインはデフォルトで RLS コンテキストを必須とします。以前のバージョンからアップグレードする場合で、アプリケーションが RLS コンテキストなしのクエリ（バックグラウンドジョブやシステム操作など）を許可しているときは、プラグインを明示的に設定する必要があります。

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

**この変更により、すべてのクエリが適切な RLS コンテキストを持つことが保証され、意図しないデータ漏洩を防止できます。**

詳細は [v0.7 からの移行](#migration-from-v07) を参照してください。
:::


## インストール {#installation}

```bash
npm install @kysera/rls
```

`kysely` と `@kysera/executor` は**必須の**ピア依存関係です。`@kysera/repository` はオプションのピア依存関係です。Repository パターン（`createORM`）を使用する場合にインストールしてください。これにより、後述する値レベルのポリシーチェックやリポジトリ拡張が利用可能になります。`zod` はオプションであり、`@kysera/rls/schema` バリデーションサブパスを使用する場合にのみ必要です。

## 基本的な使い方 {#basic-usage}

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

### プラグインオプション {#plugin-options}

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

これらのオプションを実行時に検証するため、オプションの `@kysera/rls/schema` サブパス（`zod` が必要）では、`RLSPluginOptionsSchema` とともに `RLSPluginOptionsInput` / `RLSPluginOptionsOutput` 型がエクスポートされています。

### セキュリティ設定（v0.8.0+） {#security-configuration-v080}

RLS プラグインは、安全性と柔軟性のバランスを取るために複数のセキュリティモードを提供しています。

#### セキュアモード（デフォルト - 推奨） {#secure-mode-default---recommended}

**設定：**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**動作：**
- **コンテキストが欠落している場合は `RLSContextError` をスロー** — フィルタなしのデータベースアクセスを防止します
- すべてのクエリが適切なユーザーコンテキストを持つことを保証します
- **本番アプリケーションで推奨**

**使用場面：** マルチテナント SaaS、ユーザー向けアプリケーション、データ分離が不可欠なすべてのシステム。

#### システム操作モード {#system-operations-mode}

**設定：**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**動作：**
- コンテキストが欠落していてもフィルタなしのアクセスを許可します
- エラーはスローされません
- **注意して使用** — テナント境界を越えてデータが露出する可能性があります

**使用場面：** バックグラウンドジョブ、システムメンテナンスタスク、データマイグレーション、ユーザーコンテキストを持たない cron ジョブ。

**より良い代替手段：** 代わりにシステムコンテキストを使用します。
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### 防御的モード {#defensive-mode}

**設定：**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**動作：**
- コンテキストが欠落している場合は警告をログに記録し、**空の結果を返します** — 読み取りは空になり、UPDATE/DELETE は 0 行に一致するよう絞り込まれます
- 安全であり、エラーをスローしません
- RLS への移行期間中に有用です

**使用場面：** レガシーアプリケーションの RLS への移行、段階的なロールアウトを伴う混在コードパス。

#### セキュリティマトリックス {#security-matrix}

| requireContext | allowUnfilteredQueries | コンテキスト欠落時の動作 | ユースケース |
|----------------|------------------------|--------------------------|--------------|
| `true`（デフォルト） | N/A | **`RLSContextError` をスロー**（セキュア） | 本番アプリ（デフォルト） |
| `false` | `false`（デフォルト） | **空の結果を返す。UPDATE/DELETE は 0 行に一致**（安全） | RLS 移行、防御的運用 |
| `false` | `true` | **フィルタなしのアクセスを許可**（⚠️ 安全ではない） | バックグラウンドジョブ、マイグレーション |

:::danger{title="セキュリティ警告"}
`allowUnfilteredQueries: true` は、以下のすべてに該当する場合にのみ使用してください。
1. セキュリティ上の影響を理解している
2. 他のセキュリティ制御（ネットワーク分離など）が導入されている
3. ユーザーコンテキストなしでバックグラウンドジョブまたはシステム操作を実行している
4. 明示的なバイパスのために `rlsContext.asSystemAsync()` を使用できない

**この設定は、テナント境界を越えて機密データを露出させる可能性があります。可能な限り、代わりにシステムコンテキストを使用してください。**
:::

#### 例 {#examples}

**本番 SaaS アプリケーション：**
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

**バックグラウンドジョブ（オプション 1 - 推奨）：**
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

**バックグラウンドジョブ（オプション 2 - 安全性が低い）：**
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

### テーブルスキーマオプション {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

`policies` の各要素は `PolicyDefinition` であり、すべてのポリシータイプで共有される単一のインターフェースです（タイプ別のインターフェースはありません）。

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

これらを手書きすることはほとんどありません。後述の[ポリシービルダー](#policy-builders)がこれらを返します。

### バイパスオプションの比較 {#bypass-options-comparison}

**プラグインレベルのバイパス**（`excludeTables`、`bypassRoles`）：

- **すべてのテーブル**にグローバルに適用されます
- プラグインの初期化時に設定します
- システムテーブルやスーパー管理者ロールを除外する場合に便利です

**テーブルレベルのバイパス**（`skipFor`）：

- **特定のテーブル**にのみ適用されます
- テーブルのスキーマ定義で設定します
- テーブル固有の管理者アクセスに便利です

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

## ポリシービルダー {#policy-builders}

4 つのビルダーはいずれも、最後のオプション引数として `options?: PolicyOptions` を受け取り、`ConditionalPolicyDefinition`（有効化条件を追加で持つことができる `PolicyDefinition`）を返します。

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

条件に基づいて権限を付与します。アクセスを許可する場合は `true`、拒否する場合は `false` を返します。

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

**操作：** `'read'`、`'create'`、`'update'`、`'delete'`、`'all'`、または操作の配列。

### deny {#deny}

アクセスを明示的に拒否します。allow ポリシーよりも優先されます。アクセスを拒否する場合は `true` を返します。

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

**優先度：** deny ポリシーのデフォルト優先度は `100` です（allow ポリシーより高い値）。

### filter {#filter}

クエリに WHERE 条件を追加します。カラムと値のペアを持つオブジェクトを返します。フィルタ述語は SELECT クエリだけでなく、**UPDATE および DELETE 文の行スコープにも適用されます**。ポリシーレジストリはフィルタを収集する際に宣言された操作を無視するため、`filter('read', ...)` は UPDATE や DELETE が操作できる行も絞り込みます。

:::warning{title="同期処理のみ"}
**フィルタ条件は同期関数でなければなりません。** フィルタはクエリ構築時にクエリビルダーへ直接適用されるため、非同期のフィルタポリシーはサポートされていません。非同期処理が必要な場合は、`allow()` または `validate()` ポリシーを使用してください。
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

**操作：** `'read'` または `'all'`（`'read'` になります）のみ。

**条件値：** 通常の値は `=` 比較に、`null` は `IS NULL` にコンパイルされます。配列を直接渡すと SQL の `IN` 句になり、空配列の場合は成立しない条件が生成されるため、クエリはどの行にも一致しません。値が `undefined` の条件はどの行にも一致しません。ポリシーが意図的に広いスコープを許可する場合は、そのキーを明示的に省略してください。`{}` を返すと、そのフィルタによる制限は追加されません。

### validate {#validate}

create/update 操作の前に入力データを検証します。データが有効な場合は `true`、そうでない場合は `false` を返します。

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

**操作：** `'create'`、`'update'`、または `'all'`（create と update の両方に展開されます）。

## スキーマ定義 {#schema-definition}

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

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` はスキーマを検証して返します。テーブルキーは `DB` のテーブルに型制約されます。リストされたすべてのテーブルは `policies` を**配列**として指定する必要があり、それ以外の値（例：`public_content: {}`）を指定すると `RLSSchemaError` がスローされます。空の `policies: []` 配列だけではフルアクセスにはなりません。デフォルトの `defaultDeny: true` では、一致する allow ポリシーが存在しないため、そのテーブルへの変更操作は拒否されます。フィルタなしのフルアクセスは、スキーマからそのテーブルを省略する（または `excludeTables` を使用する）か、テーブルを明示的に記載したまま `{ policies: [], defaultDeny: false }` を指定することで表現します。これによりフィルタが適用されず、すべての変更操作が許可されます。

## コンテキスト管理 {#context-management}

RLS は Node.js の `AsyncLocalStorage` を使用して、手動でパラメーターを渡すことなく非同期処理全体にコンテキストを自動伝播させます。

### コンテキストの設定 {#setting-context}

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

### RLS コンテキスト構造 {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### 認証コンテキスト構造 {#auth-context-structure}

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

### コンテキストヘルパーメソッド {#context-helper-methods}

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

### システムコンテキスト（RLS のバイパス） {#system-context-bypass-rls}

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

**注：** `asSystem()` と `asSystemAsync()` は既存の RLS コンテキストを必要とし、存在しない場合は `RLSContextError` をスローします。

## ポリシー評価 {#policy-evaluation}

### ポリシー内で利用可能なコンテキスト {#context-available-in-policies}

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

### ポリシー評価フロー {#policy-evaluation-flow}

初期化時に、プラグインはスキーマを `PolicyRegistry`（高度な用途向けにエクスポートもされています）にコンパイルし、各テーブルのポリシーを allow、deny、filter、validate にグループ化します。その後、操作の種類に応じて異なる方法でポリシーが評価されます。

**SELECT、UPDATE、および DELETE 文の場合（`interceptQuery`）：**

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

クエリパスでは **filter** ポリシーのみが適用されます。フィルタは有効化ゲートがすでに解決された状態で `registry.getFilters(table)` から取得され、現在のコンテキストで非アクティブな条件付きフィルタは存在しないものとして扱われます。各アクティブフィルタの `getConditions(ctx)` の結果（例：`{ tenant_id: 1, status: 'active' }`）は、文の `WHERE` 句に AND 条件で結合されます。SELECT の場合はこれが読み取りのスコープを限定し、UPDATE/DELETE（v0.9+）の場合は、同じ述語によって DAL を含むあらゆる経路から呼び出し元の行スコープ外の行を操作不能にします。INSERT には絞り込むべき `WHERE` 句がないため、その値レベルのチェックは後述のリポジトリガードで実行されます。コンテキストが欠落している場合、プラグインは `RLSContextError` をスローするか（デフォルトの `requireContext: true`）、あるいは `requireContext: false` かつ `allowUnfilteredQueries` が未設定の場合に成立しない述語を追加して、文が 0 行に一致するようにします。テーブルごとの `skipFor` ロールは、プラグインレベルの `bypassRoles` と同様にトランスフォーマーをバイパスします。

**変更操作の場合（`extendRepository` 経由の create/update/delete）：**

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

deny ポリシーが最初に評価され、他のすべてに優先します — 1 つでも `true` になると `RLSPolicyViolation` がスローされます。次に validate ポリシー（create と update のみ）がすべて通過する必要があります。その後 allow ポリシーで少なくとも 1 つが一致する必要があり、`defaultDeny: true` の場合はアクティブな allow ポリシーがまったくないテーブルに対するすべての変更操作が拒否されます。有効化ゲートはチェックごとに 1 回解決され、非アクティブな allow ポリシーは存在しないものとして扱われるため、`defaultDeny` の下では引き続き拒否されます。

### ポリシータイプの概要 {#policy-type-summary}

| タイプ | 操作 | 評価箇所 | 動作 |
| ------ | ---- | -------- | ---- |
| **filter** | SELECT + UPDATE/DELETE の行スコープ | `interceptQuery` | WHERE 条件を追加 |
| **deny** | すべての変更操作 | 変更ガードの最初 | true の場合 → スロー |
| **validate** | create、update | deny の後 | すべてが true である必要あり |
| **allow** | すべての変更操作 | 最後 | 1 つ以上が true である必要あり |
## リポジトリ拡張 {#repository-extensions}

Repository パターンで RLS を使用すると、プラグインは自動的に RLS 対応メソッドでリポジトリを拡張します。

### withoutRLS {#withoutrls}

RLS をバイパスして操作を実行します（既存のコンテキストが必要です）:

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**同等:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

現在のユーザーが行に対して操作を実行できるかどうかを確認します:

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

**操作:** `'read'`、`'create'`、`'update'`、`'delete'`

**戻り値:** アクセスが許可されている場合は `true`、それ以外の場合は `false`。例外はスローされません。

### 一括ミューテーション {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` は、N 回の単一行呼び出しと同じ値ベースポリシーを適用します — 一括ミューテーションがポリシーをバイパスすることはありません:

- **bulkCreate** は入力ごとに `validate('create')` / `allow('create')` を評価します（行の取得を伴わないため、上限はありません）。
- **bulkUpdate / bulkDelete** は影響を受ける行を 1 回のバッチ化された SELECT で取得し（共有の操作単位行キャッシュを経由するため、監査プラグインが古い値のキャプチャのためにすでに取得した行は再利用されます）、行ごとに `allow`/`deny`/`validate` を評価します。どの行にも一致しない ID は、単一行呼び出しと同様にベースメソッドの未検出ハンドリングに委ねられます。
- 当該操作のポリシーが**フィルターのみ**（かつデフォルト拒否ではない）のテーブルは、行の取得を完全にスキップします — `filter()` ポリシーは `SELECT`、`UPDATE`、`DELETE` 文に対してすでに SQL で適用されているためです。

行ごとの評価は `maxBulkRowChecks`（デフォルト `1000`）で上限が設定されています。これより大きいバッチは、サイレントに劣化するのではなく `RLSPolicyEvaluationError` をスローします:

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

:::caution{title="ソフトデリートの一括メソッド"}
ソフトデリートプラグイン独自のメソッド（`softDelete`、`restore`、`softDeleteMany`、`restoreMany`、`hardDelete`、`hardDeleteMany`）は SQL レベルで `filter()` ポリシーによってスコープが絞られますが、値ベースの `allow`/`deny` ポリシーは実行されません（ソフトデリートプラグインは RLS の後にリポジトリを拡張するため、RLS はまだ存在しないメソッドをラップできません）。ソフトデリートのアクセスルールは `filter()` ポリシーとして表現するか、それらの呼び出しを `canAccess()` でガードしてください。
:::

単一行ラッパーと同様に、一括チェックも check-then-act です: チェックとミューテーションの間で同時実行のライターが行の所有権を変更する可能性がある場合（TOCTOU）は、トランザクション内で実行してください。

## マルチテナントパターン {#multi-tenant-patterns}

### 識別子カラム {#discriminator-column}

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

### サブドメイン抽出 {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## エラーハンドリング {#error-handling}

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

### エラー型 {#error-types}

すべての RLS エラーは `RLSError` を継承しており、`RLSError` 自体は `@kysera/core` の `DatabaseError` を継承しています — そのため、既存の `instanceof DatabaseError` ハンドリングで他の Kysera データベースエラーと一緒に捕捉できます。

**`RLSPolicyViolation`**

- ポリシーによってアクセスが正当に拒否されたときにスローされます
- ユーザーにその操作の権限がありません
- `operation`、`table`、`reason`、およびオプションで `policyName` を保持します（ユーザー情報は含まれません）
- 403 レスポンスを返す必要があります

**`RLSPolicyEvaluationError`**

- ポリシー条件の評価中にエラーがスローされたときに発生します
- ポリシーコード自体のバグを示します
- デバッグのために元のスタックトレースを保持します
- 500 レスポンスを返し、調査を行う必要があります

**例:**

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

- RLS コンテキストが欠落しているときにスローされます
- 操作に認証が必要ですが、コンテキストが設定されていません
- デフォルトメッセージ: `"No RLS context found. Ensure code runs within withRLSContext()"`（カスタムメッセージを渡すこともできます）
- 401 レスポンスを返す必要があります

## DAL パターンのサポート {#dal-pattern-support}

RLS フィルタリングは `@kysera/executor` のクエリインターセプトを通じて DAL パターンでも自動的に動作します。

### DAL での使用方法 {#usage-with-dal}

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

### DAL で動作する機能 {#what-works-with-dal}

| 機能                                  | DAL で動作?   | 備考                                       |
| ------------------------------------- | ------------- | ------------------------------------------ |
| `rlsContext.runAsync()`               | ✅ はい        | コンテキスト管理                           |
| `rlsContext.getContextOrNull()`       | ✅ はい        | コンテキストアクセス                       |
| `rlsContext.asSystemAsync()`          | ✅ はい        | システムバイパス                           |
| **自動 SELECT フィルタリング**        | ✅ **はい**    | `interceptQuery` 経由                      |
| **UPDATE/DELETE 行スコープフィルタリング** | ✅ **はい** | WHERE にフィルター述語を追加               |
| 値レベルのミューテーション検証        | ❌ いいえ      | Repository のみ（`extendRepository`）      |
| INSERT ポリシーチェック               | ❌ いいえ      | 絞り込む WHERE がない — Repository を使用  |
| `repo.withoutRLS()`                   | ❌ いいえ      | Repository メソッドのみ                    |
| `repo.canAccess()`                    | ❌ いいえ      | Repository メソッドのみ                    |

:::warning{title="DAL 経由の INSERT はポリシーチェックされません"}
INSERT 文には RLS が絞り込める WHERE 句がなく、ビルダーレベルのインターセプトでは後から `.values()` に渡される値を参照できません。挿入処理は（`allow`/`validate`/`deny` ポリシーが実行される）リポジトリ経由にルーティングするか、バックストップとしてデータベースネイティブの RLS を追加してください。
:::

### フィルターポリシーと検証ポリシー {#filter-vs-validation-policies}

- **フィルターポリシー** (`filter()`) は **Repository と DAL の両方**で動作します — `interceptQuery()` 経由で SELECT に適用され、**さらに v0.9 からは UPDATE/DELETE の行スコープにも適用されます**
- **検証ポリシー** (`allow()`、`deny()`、`validate()`) は **Repository のみ**で動作します — `extendRepository()` 経由で適用されます

詳細な比較については、[Repository vs DAL ガイド](/ja/docs/guides/dal-vs-repository) を参照してください。

## RLS の仕組み {#how-rls-works}

RLS プラグインは、クエリ変換に `@kysera/executor` を使用して**アプリケーション層**で行レベルセキュリティを実装します:

### アーキテクチャ {#architecture}

1. **createORM** または **createExecutor** がプラグイン対応の executor を作成します
2. executor はクエリメソッドをインターセプトする Proxy で Kysely をラップします
3. すべてのクエリ操作に対して RLS プラグインの `interceptQuery` フックが呼び出されます
4. SELECT クエリでは、フィルターポリシーが WHERE 条件を追加します
5. UPDATE/DELETE 文では、`interceptQuery`（v0.9）でフィルター述語が WHERE 句に追加されるため、ミューテーションはコンテキストが閲覧を許可されている行のみを変更できます
6. 値ベースのミューテーションポリシー（`allow`/`deny`/`validate`）は引き続き Repository 専用であり、`extendRepository` で適用されます
7. 統一された Plugin インターフェースを通じて **Repository と DAL の両方のパターンで動作します**

### クエリインターセプト {#query-interception}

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

**インターセプトされる操作:**

- `selectFrom` → `interceptQuery` による自動フィルタリング（Repository と DAL の両方で動作）
- `insertInto` → コンテキストを利用可能。値レベルのポリシーチェックは `extendRepository` で実行（Repository のみ）
- `updateTable` → `interceptQuery`（v0.9）でフィルター述語を WHERE に追加。値レベルの allow/validate ポリシーは引き続き Repository のみ
- `deleteFrom` → `interceptQuery`（v0.9）でフィルター述語を WHERE に追加。値レベルの allow/validate ポリシーは引き続き Repository のみ

### 内部クエリ向けの getRawDb() {#getrawdb-for-internal-queries}

既存の行を取得する必要がある RLS ポリシー（例: update/delete の検証など）を実装する際、プラグインは `@kysera/executor` の `getRawDb()` を使用して RLS フィルタリングをバイパスし、無限再帰を防ぎます:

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

これにより、ポリシー評価に使用される内部クエリ自体が RLS フィルタリングをトリガーしないことが保証されます。

:::tip{title="PostgreSQL ネイティブ RLS"}
データベースレベルの強制（多層防御、または executor を完全にバイパスするコードパスのカバー）を行うには、このプラグインを PostgreSQL のネイティブ RLS と組み合わせてください。`CREATE POLICY` SQL を手書きする必要はありません。[`@kysera/rls/native` サブパス](#database-native-rls-kyserarlsnative) が同じスキーマからステートメントを生成し、RLS コンテキストを `current_setting()` の値に同期します。
:::

## ベストプラクティス {#best-practices}

### 1. 常にタイムスタンプ付きでコンテキストを設定する {#1-always-set-context-with-timestamp}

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

### 2. システムコンテキストの使用は最小限にする {#2-use-system-context-sparingly}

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

### 3. コンテキストの要件を検証する {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` は `{ auth, request?, meta? }` を受け取り、認証コンテキストを検証して `timestamp` を自動的に設定します:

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

### 4. ポリシーを徹底的にテストする {#4-test-policies-thoroughly}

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

### 5. デバッグのために名前付きポリシーを使用する {#5-use-named-policies-for-debugging}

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

名前付きポリシーを使用すると、エラーメッセージや監査ログがより分かりやすくなります。

## 完全な使用例 {#complete-usage-examples}

### マルチテナント SaaS アプリケーション {#multi-tenant-saas-application}

サービスは一度だけ構築します。リクエストごとにプリンシパルを構築する前に、サーバー側で呼び出し元を認証します。検証済みの投稿 ID とタイトルのみを `rename` に渡し、作成者やテナントはリクエストペイロードに含めないようにします。HTTP 層で `RLSPolicyViolation` を forbidden レスポンスに変換します。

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

### ロールベースアクセス制御 (RBAC) {#role-based-access-control-rbac}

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

### DAL パターンでの使用 {#using-with-dal-pattern}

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

### CQRS-lite パターン (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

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
## v0.7 からの移行 {#migration-from-v07}

### 破壊的変更: `requireContext` のデフォルト値 {#breaking-change-requirecontext-default}

**変更内容:**
- v0.7.x: `requireContext` のデフォルトは `false`（許容的）
- v0.8.0+: `requireContext` のデフォルトは `true`（セキュアバイデフォルト）

**変更の理由:**
従来のデフォルトでは RLS コンテキストなしのクエリが許可されていたため、マルチテナントアプリケーションで意図しないデータ漏洩につながる可能性がありました。新しいデフォルトにより、すべてのクエリが適切なコンテキストを持つことが保証されます。

**移行戦略:**

#### 戦略 1: すべての箇所に RLS コンテキストを追加する（推奨） {#strategy-1-add-rls-context-everywhere-recommended}

常に RLS コンテキストを提供するようにアプリケーションを更新します。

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

**メリット:** 最も安全で、コンテキストが明示的になり、実行時にコンテキストの欠落を検出できる
**デメリット:** アプリケーション全体でコードの変更が必要になる

#### 戦略 2: バックグラウンドジョブにシステムコンテキストを使用する {#strategy-2-use-system-context-for-background-jobs}

セキュアなデフォルトを維持しつつ、特権操作にはシステムコンテキストを使用します。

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

**メリット:** デフォルトで安全であり、特権アクセスの意図が明確になる
**デメリット:** バックグラウンドジョブをシステムコンテキストでラップする必要がある

#### 戦略 3: セキュアなデフォルト設定を無効化する（非推奨） {#strategy-3-opt-out-of-secure-defaults-not-recommended}

`requireContext: false` を明示的に設定して、以前の動作に戻します。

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

**メリット:** コードの変更が不要
**デメリット:** 安全ではなく、データ漏洩の可能性があり、RLS の目的を損なう

**移行期間中の一時的な措置としてのみ使用し、その後は戦略 1 または戦略 2 に切り替えてください。**

### 破壊的変更: `skipTables` の削除 {#breaking-change-skiptables-removed}

**v0.8.0 での変更点:**
- 非推奨だった `skipTables` オプションが削除されました
- テーブルを除外するには、代わりに `excludeTables` を使用してください

**移行方法:**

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

**移行チェックリスト:**

1. コードベース内で `skipTables` を検索する
2. すべての箇所を `excludeTables` に置き換える
3. 除外されたテーブルが引き続き RLS をバイパスすることをテストする

### 移行のテスト {#testing-your-migration}

v0.8.0 へのアップグレード後、以下のシナリオをテストしてください。

**1. ユーザークエリにコンテキストが必要であること**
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

**2. システムコンテキストが RLS をバイパスすること**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. 除外テーブルが RLS をバイパスすること**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. ユーザーコンテキストが正しくフィルタリングすること**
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
## 高度な機能 {#advanced-features}

RLS プラグインには、複雑な認可シナリオ向けのエンタープライズグレードの機能が備わっています。以下のセクションでは主要な機能を取り上げます。すべてのヘルパー型やユーティリティについては、パッケージのインデックスエクスポートを参照してください。

### コンテキストリゾルバ {#context-resolvers}

ポリシー評価の前に非同期データ（組織メンバーシップなど）を事前取得してキャッシュします。これにより、ポリシーを同期的かつ高速に保つことができます。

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

`cacheKey` は `undefined` を返すことで特定のコンテキストに対するキャッシュを無効にできます。`cacheTtl` は秒単位で指定します（デフォルトは 300）。

### フィールドレベルのアクセス制御 {#field-level-access-control}

マスキングのサポート付きで、個々のカラムへのアクセスを制御します。

:::caution{title="スタンドアロン API"}
フィールドレベルのアクセス制御は **`rlsPlugin()` には組み込まれていません**。クエリによって
カラムが自動的にマスキングされることはありません。レジストリとプロセッサを自身で作成し、
クエリ結果に対して手動で `maskRows()` を呼び出してください。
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

フィールドごとの設定は `{ read?, write?, maskedValue?, omitWhenHidden? }` です（条件は非同期も可）。テーブルごとの設定では、未設定フィールドに対する `default: 'allow' | 'deny'` と、バイパス用のロールを指定する `skipFor` をサポートしています。

**プロセッサメソッド**（コンテキストは常に AsyncLocalStorage から取得され、パラメータとして渡すことはありません）:

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>`（またはその配列）
- `validateWrite(table, data, existingRow?)` — `data` 内のいずれかのフィールドが書き込み不可の場合、`RLSPolicyViolation` をスローします
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — 例外をスローする代わりに書き込み不可のフィールドを除外します
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

レジストリは `canReadField(table, field, ctx)` と `canWriteField(table, field, ctx)`（どちらも非同期で、`PolicyEvaluationContext` を受け取り `Promise<boolean>` を返します）に加え、`getFieldConfig`、`getTableConfig`、`getConfiguredFields`、および `clear()` を公開しています。

**定義済みパターン:**

- `ownerOnly(ownerField = 'id')` - 行の所有者のみが読み取り・書き込み可能
- `ownerOrRoles(roles, ownerField = 'id')` - 所有者または指定されたロール
- `rolesOnly(roles)` - 指定されたロールのみ
- `readOnly(readCondition?)` - 読み取り可能（オプションで条件制限可）、書き込みは常に不可
- `neverAccessible()` - 読み取りも書き込みも常に不可（結果からフィールドが省略されます）
- `maskedField(maskFn, readCondition)` - 読み取り条件を満たさない限り `maskFn(value)` を適用します
- `publicReadRestrictedWrite(writeCondition)` - 誰でも読み取り可能で、書き込みは条件で制限します

### リレーションシップベースのアクセス制御（ReBAC） {#relationship-based-access-control-rebac}

EXISTS サブクエリを使用して、リレーションシップに基づくアクセスを定義します。

:::caution{title="スタンドアロン API"}
ReBAC は **`rlsPlugin()` には組み込まれていません**。リレーションシップポリシーは
インターセプトされたクエリには適用されません。レジストリとトランスフォーマを自身で作成し、
手動で `transform()` を通してクエリを実行してください。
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

`transform(qb, table, operation = 'read')` は、一致するすべてのリレーションシップポリシーをクエリビルダーに適用します。デバッグや手動での SQL 組み立てのために、`generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` は 1 つのポリシーの EXISTS 条件に対する生の `{ sql, params }` を返します。

`allowRelation(operation, relationshipPath, endCondition, options?)` および `denyRelation(...)` は、終了条件としてプレーンオブジェクトまたは `(ctx) => Record<string, unknown>` 型の関数のいずれか（専用の終了条件型はありません）と、オプションの `{ name?, priority? }` を受け取ります。拒否ポリシーのデフォルト優先度は 100 で、`NOT EXISTS` を生成します。

### ポリシーの合成 {#policy-composition}

再利用可能なポリシーテンプレートを作成します。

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

**組み込みテンプレート**（それぞれ `policies` 配列をスキーマに組み込める `ReusablePolicy` を返します）:

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — `tenantColumn`（デフォルト `'tenant_id'`）で読み取りをフィルタリングします。`validateOnMutation: true`（デフォルト）の場合、作成時に呼び出し元のテナントが設定されていることや、更新時に変更されないことも検証します
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — 行の `ownerColumn`（デフォルト `'owner_id'`）が呼び出し元と一致する場合に `ownerOperations`（デフォルト `['read', 'update', 'delete']`）を許可します。`canDelete: false`（デフォルト `true`）を指定すると、明示的な削除拒否が追加されます
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — `filterOnRead: true`（デフォルト）の場合、`deletedColumn`（デフォルト `'deleted_at'`）が null の行のみに読み取りをフィルタリングします。`preventHardDelete: true`（デフォルト）は削除を拒否します
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — `statusColumn`（デフォルト `'status'`）について、`publicStatuses` に対するパブリック読み取りを許可し、`editableStatuses`/`deletableStatuses` 以外の更新・削除を拒否します
- `createAdminPolicy(roles: string[])` — 指定されたロールに対してすべての操作を許可します

**独自テンプレートの構築:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — 生のポリシー定義を名前付きの `ReusablePolicy` にラップします
- `defineFilterPolicy(name, filterFn, options?)`、`defineAllowPolicy(name, operation, condition, options?)`、`defineDenyPolicy(name, operation, condition?, options?)`、`defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — 1 回の呼び出しで複数のポリシータイプを定義します。`allow`/`deny` は操作をキーとする条件マップを受け取り、`validate` は `{ create?, update? }` を受け取ります

**合成と適応:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — 複数のテンプレートのポリシーを新しい名前で連結します
- `extendPolicy(base, additional: PolicyDefinition[])` — テンプレートにポリシーを追加します
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — テンプレートのポリシーを `name` で置き換えます

### 監査証跡 {#audit-trail}

バッファリングとサンプリングを用いて、すべてのポリシー判定をログに記録します。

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

### ポリシーのテスト {#policy-testing}

データベースなしでポリシーをユニットテストします。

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

### 条件付きポリシー有効化 {#conditional-policy-activation}

環境、フィーチャーフラグ、または時間によって制御される動作のために、ポリシーに有効化条件を付与します。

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

各ヘルパーは `policyFn` が返すポリシーをラップし、その `activationCondition` を設定します。これはビルダーが `options.condition` を通じて直接受け取るのと同じフィールドです。

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

有効化条件はスタンドアロン型である `PolicyActivationContext` を受け取ります（`PolicyEvaluationContext` を継承して**いません**）。

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` は強制適用時（ポリシーが解決されるすべての呼び出し）に有効化条件を評価します。条件が `false` を返したポリシーは、その呼び出しにおいて**存在しないもの**として扱われます。`defaultDeny` の下で存在しない `allow` は引き続き拒否となり、存在しない `deny`/`filter`/`validate` は単に制約を行いません。

有効化コンテキストは、呼び出しごとに以下のソースから組み立てられます:

- `environment` — プラグインの `activation.environment` オプション（未指定時は `NODE_ENV` 環境変数にフォールバック）
- `features` — プラグインの `activation.features` オプション（フィーチャーフラグには環境変数へのフォールバックはありません）
- `timestamp` — クエリまたはミューテーション実行時の現在時刻（そのため、`whenTimeRange` ゲートはコンテキストの作成時刻ではなく現在時刻に従います）
- `auth` / `meta` — アクティブな RLS コンテキスト。`meta` はプラグインの静的な `activation.meta` とコンテキストのリクエストごとの `meta` をマージします（競合時はコンテキストが優先されます）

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

:::info{title="同期専用、エラー時はフェイルアクティブ"}
有効化条件は**同期的**である必要があります（クエリ変換の内部で実行されるためです）。非同期条件はプラグインの初期化時（または `async` でない関数が Promise を返した場合は初回使用時）に `RLSSchemaError` で拒否されます。例外を**スロー**した条件はフェイルクローズとなります。つまり、破損したゲートが意図せずアクセスを広げてしまうことのないよう、ポリシーは最も制限の厳しい解釈である**アクティブ**として扱われ、エラーはプラグインロガーを通じて記録されます。非同期の入力（フラグサービスや設定ストアなど）はポリシーを定義する前に解決し、その結果をクロージャに閉じ込めてください。
:::

### データベースネイティブ RLS (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

`@kysera/rls/native` サブパスは同じスキーマから PostgreSQL ネイティブの RLS を生成するため、エグゼキュータをバイパスする接続に対してもデータベース側で分離を強制できます。

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` は `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` と `CREATE POLICY` 文を出力し、`generateDropStatements(schema, options?)` は削除用の文を生成します。`using` / `withCheck` SQL を持つ `allow`/`deny` ポリシーのみが変換され（deny は `AS RESTRICTIVE`、`role` は `TO` 句になります）、`filter`/`validate` ポリシーはアプリケーション側に留まります。オプション: `{ force?, schemaName?, policyPrefix? }`。
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` はジェネレータをラップし、完全な up/down マイグレーションスクリプトを生成します。
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — `set_config(..., true)`（トランザクションスコープ）を介して `app.user_id`、`app.tenant_id`、`app.roles`、`app.permissions`、および `app.is_system` を設定し、ネイティブポリシーが `current_setting()` でそれらを読み取れるようにします。
- `clearPostgresContext(db)` — それらの設定をリセットします。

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

## 関連項目 {#see-also}

- [プラグイン概要](/ja/docs/plugins/overview)
- [プラグイン作成ガイド](/ja/docs/plugins/authoring-guide)
- [@kysera/rls API リファレンス](/ja/docs/api/rls)
- [@kysera/executor API リファレンス](/ja/docs/api/executor)
- [@kysera/dal API リファレンス](/ja/docs/api/dal)
- [Repository と DAL の比較ガイド](/ja/docs/guides/dal-vs-repository)
