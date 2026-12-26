---
title: "Multi-Tenancy với RLS"
description: "Cô lập tenant với plugin RLS, phân tách theo schema cho từng tenant và RLS gốc của PostgreSQL"
slug: "/vi/docs/guides/multi-tenancy"
locale: "vi"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Multi-Tenancy với RLS {#multi-tenancy-with-rls}

Hướng dẫn này trình bày chi tiết cách xây dựng ứng dụng multi-tenant với Kysera: lựa chọn kiến trúc cô lập dữ liệu, thực thi cô lập theo hàng với `@kysera/rls`, phân phạm vi theo schema với `@kysera/executor`, và tùy chọn tạo các chính sách RLS gốc của PostgreSQL.

## Lựa chọn kiến trúc {#choosing-an-architecture}

**Cô lập theo hàng (Row-based isolation)** — tất cả các tenant dùng chung một bộ bảng; mỗi hàng thuộc sở hữu của tenant đều mang cột `tenant_id`, và [plugin RLS](/vi/docs/plugins/rls) tự động chèn `WHERE tenant_id = ...` vào các truy vấn. Một schema duy nhất, một lộ trình migration duy nhất, một connection pool duy nhất. Đây là lựa chọn mặc định phù hợp cho các hệ thống SaaS có nhiều tenant quy mô nhỏ.

**Schema riêng cho từng tenant (Schema-per-tenant)** — mỗi tenant có một schema PostgreSQL riêng với các bảng giống hệt nhau; các truy vấn được giới hạn phạm vi bằng `executor.withSchema('tenant_x')`. Cách này mang lại sự tách biệt vật lý mạnh mẽ hơn và dễ dàng export/drop dữ liệu theo từng tenant, đổi lại phải chạy migration một lần cho mỗi tenant. Hãy chọn mô hình này khi có ít tenant nhưng quy mô lớn, hoặc khi yêu cầu cô lập đòi hỏi các namespace tách biệt.

Hai mô hình này có thể kết hợp với nhau: bạn có thể chạy cô lập theo hàng bên trong một vài schema dùng chung.

## Cô lập theo hàng, từ đầu đến cuối {#row-based-isolation-end-to-end}

Các ví dụ dưới đây sử dụng schema sau:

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

### 1. Định nghĩa chính sách {#1-define-policies}

`defineRLSSchema` kiểm tra tính hợp lệ và trả về một bảng ánh xạ chính sách cho từng bảng. Các chính sách được tạo bằng các hàm builder:

- `filter(operation, condition, options?)` — thêm điều kiện WHERE; `operation` là `'read'` hoặc `'all'`. Hàm `condition` **bắt buộc phải đồng bộ** và trả về một object gồm các cặp cột/giá trị.
- `allow(operation | operations[], condition, options?)` — cấp quyền truy cập khi điều kiện đúng (được đánh giá trên hàng bị ảnh hưởng đối với thao tác update/delete).
- `deny(operation, condition?, options?)` — chặn quyền truy cập khi điều kiện đúng; chạy trước các quy tắc `allow` (độ ưu tiên mặc định là 100). Nếu không có điều kiện, luôn từ chối truy cập.
- `validate('create' | 'update' | 'all', condition, options?)` — kiểm tra dữ liệu thay đổi (mutation) trước khi thực thi.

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

Các thao tác thay đổi dữ liệu trên repository mặc định bật `defaultDeny: true`. Một validator có thể từ chối thao tác ghi, nhưng vẫn cần có một quy tắc `allow` khớp để cho phép ghi. Việc thiếu `tenantId` tuyệt đối không được làm mất điều kiện lọc theo tenant. Mảng rỗng ở ví dụ trên sẽ không khớp với bất kỳ hàng nào.

### 2. Tạo Executor {#2-create-the-executor}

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

Các tùy chọn hữu ích của `rlsPlugin` (tất cả đều tùy chọn ngoại trừ `schema`): `tables` / `excludeTables` để giới hạn những bảng nào plugin sẽ can thiệp, `bypassRoles` cho các vai trò được bỏ qua RLS trên **tất cả** các bảng, `auditDecisions: true` để ghi log mọi quyết định chính sách, callback `onViolation`, và `primaryKeyColumn` (mặc định `'id'`) cho việc tra cứu hàng mà các lớp bảo vệ mutation thực hiện.

### 3. Thiết lập ngữ cảnh theo phạm vi request {#3-establish-request-scoped-context}

Plugin đọc danh tính tenant từ một ngữ cảnh dựa trên `AsyncLocalStorage`. Hãy bọc mỗi request trong `rlsContext.run` / `rlsContext.runAsync` để mọi truy vấn bên trong handler — thông qua Repository, DAL, hoặc trực tiếp qua executor — đều được lọc tự động mà không cần truyền thủ công tenant ID đi khắp nơi:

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

`createRLSContext` kiểm tra rằng `userId` phải tồn tại và `roles` là một mảng. Object auth cũng chấp nhận các trường `organizationIds`, `permissions`, `attributes` và `isSystem`.

### 4. Chính sách được thực thi ở đâu (0.9) {#4-what-is-enforced-where-09}

Từ phiên bản v0.9, các chính sách `filter` được thực thi ở **cấp độ SQL cho cả UPDATE và DELETE cũng như SELECT** — một thao tác thay đổi dữ liệu được gọi qua bất kỳ đường nào (Repository, DAL, raw executor) đều không thể chạm tới các hàng nằm ngoài phạm vi bộ lọc của người gọi, vì cùng các điều kiện vị từ đó được nối thêm vào mệnh đề WHERE của câu lệnh.

INSERT không có mệnh đề WHERE để thu hẹp phạm vi, nên các kiểm tra ở cấp độ giá trị (chính sách `validate` và `allow`) chạy trong các wrapper phương thức của repository (`create` / `update` / `delete` trên các repository được tạo qua `createORM`). Nếu bạn insert trực tiếp qua DAL hoặc executor, hãy điều hướng các thao tác tạo mới qua repository — hoặc kết hợp với [RLS gốc của PostgreSQL](#native-postgresql-rls) — để duy trì việc thực thi kiểm tra ở cấp độ giá trị.

Các repository được mở rộng bởi plugin cũng có thêm hai hàm tiện ích:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Tác vụ hệ thống {#5-system-jobs}

Có hai trường hợp tách biệt:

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

`isSystem: true` bỏ qua mọi chính sách; nó gắn liền với ngữ cảnh và hiển thị trong audit log, khác với lối thoát dùng raw connection.

### 6. Kiểm thử chính sách không cần cơ sở dữ liệu {#6-test-policies-without-a-database}

Các tiện ích kiểm thử được export từ điểm vào chính của `@kysera/rls`:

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

`PolicyTester` cũng cung cấp `testPolicy(table, policyName, context)`, `listPolicies(table)` và `getTables()`.

## Schema riêng cho từng tenant {#schema-per-tenant}

Để cô lập dựa trên schema, hãy giới hạn phạm vi truy vấn bằng `withSchema` — instance trả về vẫn giữ nguyên toàn bộ khả năng chặn và xử lý của plugin — và sử dụng `schemaPlugin` tích hợp sẵn từ `@kysera/executor` để kiểm tra tính hợp lệ và đặt schema mặc định một cách tập trung:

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

Lưu ý:

- `schemaPlugin` chạy ở tầng CONTEXT (độ ưu tiên 1100, trước các plugin bảo mật), và cũng chấp nhận hàm `resolveSchema(context)` để định tuyến động cùng với hook bất đồng bộ `validateSchema` được kiểm tra khi khởi tạo. Các plugin khác có thể đọc kết quả thông qua `getResolvedSchema(context)`.
- Các proxy của `withSchema` được lưu đệm trên mỗi executor trong một bộ nhớ đệm LRU giới hạn tối đa **100 schema**; vượt quá ngưỡng đó, proxy ít được dùng gần đây nhất sẽ được dựng lại theo nhu cầu. Việc gọi `withSchema` trên mỗi request rất nhẹ và ít tốn kém.
- Migration phải được chạy một lần cho mỗi schema của tenant — hãy tính đến chi phí này trong pipeline triển khai của bạn.

## RLS gốc của PostgreSQL {#native-postgresql-rls}

Để phòng thủ theo chiều sâu trên PostgreSQL, bạn có thể thực thi các chính sách ngay trong chính cơ sở dữ liệu, sao cho ngay cả các kết nối đi vòng qua ứng dụng (`psql`, công cụ BI) cũng bị ràng buộc. Subpath `@kysera/rls/native` tạo ra các câu lệnh DDL từ cùng một object schema.

Việc sinh mã gốc chỉ hỗ trợ các chính sách `allow` / `deny` có chứa SQL thô trong `using` / `withCheck` — các trường này chỉ tồn tại trên các object literal chính sách thuần (các hàm builder không thiết lập chúng). Các chính sách `filter` và `validate` chỉ dành cho ORM và sẽ bị bỏ qua:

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

Khi chạy thực tế (runtime), hãy ánh xạ ngữ cảnh ứng dụng vào các thiết lập session của PostgreSQL. `syncContextToPostgres` sử dụng `set_config(..., true)`, có **phạm vi theo transaction** — hãy gọi nó bên trong transaction chạy các truy vấn được bảo vệ. PostgreSQL sẽ tự động xóa các thiết lập cục bộ này khi commit hoặc rollback.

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

## Các bẫy thường gặp {#pitfalls}

:::warning

- **Không bao giờ dùng `getRawDb` trong mã nguồn phục vụ tenant.** Nó trả về instance Kysely chưa được bọc và bỏ qua *tất cả* các plugin, bao gồm cả RLS. Nó chỉ tồn tại phục vụ cho nội bộ plugin. Nếu bạn cần tắt hành vi của một plugin cụ thể (ví dụ: bao gồm cả các hàng đã xóa mềm), hãy dùng `withPluginMetadata(executor, {...})` — cách này vẫn giữ tất cả các plugin khác hoạt động.
- **`withPluginMetadata` không thể vô hiệu hóa RLS.** Kênh metadata có thể được truy cập bởi bất kỳ bên gọi nào mà không cần xác thực, vì vậy `@kysera/rls` chủ ý bỏ qua nó. Các cơ chế bỏ qua được phép đều gắn liền với ngữ cảnh và có thể kiểm toán được: `ctx.auth.isSystem`, `bypassRoles` ở cấp plugin, `skipFor` ở cấp bảng, hoặc `repo.withoutRLS()`.
- **`requireContext` mặc định là `true`.** Một truy vấn không có ngữ cảnh sẽ ném ra `RLSContextError` — đó là thiết lập mặc định an toàn; đừng tắt nó đi chỉ để làm im lặng lỗi trong các job, thay vào đó hãy cấp cho job một system context. Nếu bạn đặt `requireContext: false` trong khi vẫn giữ `allowUnfilteredQueries: false`, các câu lệnh SELECT/UPDATE/DELETE không có ngữ cảnh sẽ nhận một điều kiện vị từ bất khả thi và không khớp với hàng nào.
- **Các điều kiện `filter` phải đồng bộ.** Hãy lấy mọi dữ liệu bất đồng bộ (ví dụ: tra cứu tenant) *trước khi* tạo ngữ cảnh, và đọc dữ liệu đó từ `ctx.auth` bên trong hàm lọc.

:::

## Tài liệu liên quan {#related}

- [Plugin RLS](/vi/docs/plugins/rls) — tài liệu đầy đủ về plugin
- [Tài liệu tham khảo API @kysera/rls](/vi/docs/api/rls)
- [Ví dụ SaaS Multi-Tenant](/vi/docs/examples/multi-tenant-saas)
- [Cấu hình đa cơ sở dữ liệu](/vi/docs/guides/multi-database)
