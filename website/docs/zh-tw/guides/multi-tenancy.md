---
title: "使用 RLS 實現多租戶隔離"
description: "使用 RLS 外掛程式、每租戶獨立 Schema 範圍限定以及原生 PostgreSQL RLS 實現租戶隔離"
slug: "/zh-tw/docs/guides/multi-tenancy"
locale: "zh-tw"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# 使用 RLS 實現多租戶隔離 {#multi-tenancy-with-rls}

本指南將帶您逐步使用 Kysera 建構多租戶應用程式：選擇隔離架構、透過 `@kysera/rls` 強制執行資料列級別的隔離、透過 `@kysera/executor` 以 Schema 限定查詢範圍，以及選擇性地產生原生 PostgreSQL RLS 原則。

## 選擇架構 {#choosing-an-architecture}

**資料列級隔離（Row-based isolation）** — 所有租戶共用相同的資料表；每個屬於租戶的資料列都帶有 `tenant_id` 欄位，並由 [RLS 外掛程式](/zh-tw/docs/plugins/rls) 自動將 `WHERE tenant_id = ...` 注入查詢中。只需單一 Schema、單一遷移路徑與單一連線池。對於擁有大量小型租戶的 SaaS 服務而言，這是合適的預設選擇。

**每租戶獨立 Schema（Schema-per-tenant）** — 每個租戶都擁有各自的 PostgreSQL Schema 與結構相同的資料表；查詢會透過 `executor.withSchema('tenant_x')` 限定範圍。這能提供更強的物理隔離性，並方便針對單一租戶進行匯出或刪除，但代價是每個租戶都必須各自執行一次資料庫遷移。適合租戶數量較少、規模較大，或合規與隔離需求要求獨立命名空間的情境。

這兩種架構亦可組合使用：您可以在少數幾個共用 Schema 內部執行資料列級隔離。

## 端到端的資料列隔離 {#row-based-isolation-end-to-end}

以下範例使用此 Schema：

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. 定義原則 {#1-define-policies}

`defineRLSSchema` 會驗證並傳回每個資料表的原則對應表。原則是透過以下建構函式建立的：

- `filter(operation, condition, options?)` — 新增 WHERE 條件；`operation` 為 `'read'` 或 `'all'`。該條件函式**必須是同步的**，並傳回一個包含欄位／值配對的物件。
- `allow(operation | operations[], condition, options?)` — 當條件為 true 時授予存取權（針對 update/delete 會依據受影響的資料列進行評估）。
- `deny(operation, condition?, options?)` — 當條件為 true 時封鎖存取；優先於 allow 執行（預設優先順序為 100）。若未提供條件，則一律拒絕存取。
- `validate('create' | 'update' | 'all', condition, options?)` — 在執行前檢查異動資料。

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

Repository 異動操作預設為 `defaultDeny: true`。驗證器可以拒絕寫入，但仍需要有相符的 `allow` 原則才會放行。缺少 `tenantId` 絕不能導致租戶條件被移除。上方的空陣列不會符合任何資料列。

### 2. 建立執行器 {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

實用的 `rlsPlugin` 選項（除 `schema` 外皆為選填）：使用 `tables` / `excludeTables` 限定外掛程式套用的資料表範圍、`bypassRoles` 指定可略過**所有**資料表 RLS 的角色、`auditDecisions: true` 記錄每一筆原則決策、`onViolation` 回呼函式，以及 `primaryKeyColumn`（預設為 `'id'`）供異動防護查詢資料列時使用。

### 3. 建立請求範圍的上下文 {#3-establish-request-scoped-context}

此外掛程式會從基於 `AsyncLocalStorage` 的上下文中讀取租戶身分。將每個請求包裝在 `rlsContext.run` / `rlsContext.runAsync` 中，這樣處理常式內部的每一個查詢——無論是透過 Repository、DAL 或直接使用執行器——都會自動套用篩選，而無需四處傳遞租戶 ID：

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext` 會驗證 `userId` 是否存在且 `roles` 為陣列。`auth` 物件同時也接受 `organizationIds`、`permissions`、`attributes` 與 `isSystem`。

### 4. 各處執行的規則範圍 (0.9) {#4-what-is-enforced-where-09}

自 v0.9 起，篩選原則（filter policies）已在 **SQL 層級同時對 UPDATE、DELETE 以及 SELECT 強制執行** — 透過任何路徑（Repository、DAL、原生執行器）發出的異動操作，都無法觸及呼叫端篩選範圍以外的資料列，因為相同的述詞（predicate）會附加至陳述式的 WHERE 子句中。

INSERT 沒有可供限縮範圍的 WHERE 子句，因此值層級的檢查（`validate` 與 `allow` 原則）會在 Repository 方法包裝函式（透過 `createORM` 建立的 Repository 上的 `create` / `update` / `delete`）中執行。如果您直接透過 DAL 或執行器進行新增，請將建立操作導向 Repository —— 或是以[原生 PostgreSQL RLS](#native-postgresql-rls) 作為後盾 —— 以維持值層級的強制檢查。

由此外掛程式擴充的 Repository 也會獲得兩個輔助方法：

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. 系統作業 {#5-system-jobs}

兩種不同的情境：

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true` 會略過所有原則；它受限於上下文且會顯示在稽核日誌中，與直接透過未受保護連線繞過的做法截然不同。

### 6. 不需資料庫即可測試原則 {#6-test-policies-without-a-database}

測試公用程式由 `@kysera/rls` 主進入點匯出：

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester` 也提供 `testPolicy(table, policyName, context)`、`listPolicies(table)` 與 `getTables()`。

## 每租戶獨立 Schema {#schema-per-tenant}

對於基於 Schema 的隔離，請使用 `withSchema` 限定查詢範圍 —— 傳回的執行個體仍保有完整的外掛程式攔截機制 —— 並使用 `@kysera/executor` 內建的 `schemaPlugin` 來集中驗證與設定預設 Schema：

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

注意事項：

- `schemaPlugin` 在 CONTEXT 層級（優先順序 1100，早於安全性外掛程式）執行，並支援傳入 `resolveSchema(context)` 函式以進行動態路由，以及在初始化時檢查的非同步 `validateSchema` 掛鉤。其他外掛程式可透過 `getResolvedSchema(context)` 讀取解析結果。
- `withSchema` 代理物件會在每個執行器中以**上限為 100 個 Schema** 的 LRU 快取進行快取；超出上限時，最久未使用的代理物件會在需要時重新建立。因此每個請求呼叫 `withSchema` 的成本極低。
- 資料庫遷移必須針對每個租戶 Schema 各執行一次 —— 請在您的部署管線中預先規劃這部分的執行時間與流程。

## 原生 PostgreSQL RLS {#native-postgresql-rls}

為了在 PostgreSQL 上實現縱深防禦（defense in depth），您可以在資料庫層級本身強制執行原則，這樣即使是繞過應用程式的連線（如 `psql`、BI 工具）也會受到限制。`@kysera/rls/native` 子路徑可從相同的 Schema 物件產生 DDL。

原生 DDL 產生僅涵蓋在 `using` / `withCheck` 中帶有原始 SQL 的 `allow` / `deny` 原則 —— 這些欄位僅存在於純物件字面值原則中（建構函式不會設定這些欄位）。`filter` 與 `validate` 原則僅限於 ORM 層級，產生時會被略過：

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

在執行階段，請將應用程式上下文鏡像同步到 PostgreSQL 工作階段設定中。`syncContextToPostgres` 使用的是**交易範圍（transaction-scoped）**的 `set_config(..., true)` —— 請在執行受保護查詢的交易內部呼叫它。PostgreSQL 會在提交或回滾時清除這些區域設定。

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## 常見陷阱 {#pitfalls}

:::warning

- **切勿在面向租戶的程式碼中使用 `getRawDb`。** 它會傳回未經包裝的 Kysely 執行個體並略過*所有*外掛程式，包括 RLS。它僅供外掛程式內部實作使用。如果您需要停用單一外掛程式的行為（例如包含已軟刪除的資料列），請改用 `withPluginMetadata(executor, {...})` —— 它會讓其他所有外掛程式保持啟用。
- **`withPluginMetadata` 無法停用 RLS。** 中繼資料通道可由任何未經身分驗證的呼叫端存取，因此 `@kysera/rls` 刻意忽略它。合法的略過機制必須受限於上下文且可稽核：`ctx.auth.isSystem`、外掛程式層級的 `bypassRoles`、資料表層級的 `skipFor`，或 `repo.withoutRLS()`。
- **`requireContext` 預設為 `true`。** 沒有上下文的查詢會擲出 `RLSContextError` —— 這是安全的預設行為；請勿為了讓背景作業不再報錯而關閉此設定，而應為該作業提供系統上下文。若您確實將 `requireContext: false` 設為停用同時保留 `allowUnfilteredQueries: false`，缺乏上下文的 SELECT/UPDATE/DELETE 陳述式將會套用一個不可能成立的述詞，導致完全不會符合任何資料列。
- **篩選條件是同步的。** 請在建立上下文*之前*取得任何非同步資料（例如查詢租戶資訊），然後在篩選器內直接從 `ctx.auth` 讀取。

:::

## 相關資源 {#related}

- [RLS 外掛程式](/zh-tw/docs/plugins/rls) — 完整外掛程式文件
- [@kysera/rls API 參考](/zh-tw/docs/api/rls)
- [多租戶 SaaS 範例](/zh-tw/docs/examples/multi-tenant-saas)
- [多資料庫設定](/zh-tw/docs/guides/multi-database)
