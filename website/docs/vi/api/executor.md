---
title: "@kysera/executor"
description: "Tài liệu tham khảo API cho Lớp Thực thi Thống nhất"
slug: "/vi/docs/api/executor"
locale: "vi"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Lớp Thực thi Thống nhất cho Kysera - Trình bọc Kysely hỗ trợ plugin cho phép các plugin hoạt động liền mạch với cả hai mẫu Repository và DAL.

## Cài đặt {#installation}

```bash
npm install @kysera/executor kysely
```

## Tổng quan {#overview}

**Phụ thuộc (Dependencies):** Không có (peer: kysely >=0.29.0)

`@kysera/executor` cung cấp một hệ thống plugin thống nhất hoạt động liền mạch với cả hai mẫu Repository và DAL. Thư viện bọc các instance của Kysely với khả năng chặn (interception) của plugin trong khi vẫn duy trì đầy đủ an toàn kiểu và không gây chi phí hiệu năng khi không có plugin nào đang hoạt động.

## Tính năng chính {#key-features}

- **Hệ thống Plugin Thống nhất** - Một kiến trúc plugin duy nhất cho cả Repository và DAL
- **Không chi phí hiệu năng dư thừa** - Không ảnh hưởng hiệu năng khi không có plugin interceptor nào được đăng ký
- **An toàn kiểu (Type Safe)** - Hỗ trợ đầy đủ TypeScript và giữ nguyên các kiểu của Kysely
- **Hỗ trợ Transaction** - Plugin tự động lan truyền qua các transaction
- **Kiểm tra hợp lệ Plugin** - Phát hiện xung đột, thiếu phụ thuộc và phụ thuộc vòng
- **Đa môi trường chạy (Cross-Runtime)** - Hoạt động với Node.js, Bun và Deno

## Bắt đầu nhanh {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Các phương thức được chặn (Intercepted Methods):**

Executor chặn các phương thức Kysely sau đây để áp dụng plugin:

- `selectFrom(table)` - Các truy vấn SELECT
- `insertInto(table)` - Các truy vấn INSERT
- `updateTable(table)` - Các truy vấn UPDATE
- `deleteFrom(table)` - Các truy vấn DELETE
- `replaceInto(table)` - Các truy vấn REPLACE của MySQL
- `mergeInto(table)` - Các truy vấn SQL MERGE (Kysely 0.28+)

**Các dạng tham chiếu bảng:**

Mọi dạng chuỗi mà Kysely chấp nhận đều được hiểu — các plugin luôn nhận được tên bảng
*gốc* để danh sách cho phép (allowlist) tiếp tục khớp, cùng với bí danh (alias) để định danh cột chính xác:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → bổ sung `context.schema = 'auth'`
- `['users as u', 'posts']` (cross join) → plugin chạy một lần cho mỗi mục
- Các đối số subquery / dynamic-builder được truyền qua trực tiếp mà không bị chặn

Các plugin thêm điều kiện cột phải định danh bằng `context.alias ?? context.table`
(một khi bảng đã được đặt bí danh, SQL chỉ lộ bí danh đó làm tên tương quan).
Biểu thức thô có sẵn qua `context.tableExpression`, và
`parseTableReference(expression)` được export cho các công cụ tùy chỉnh.

**Các instance dẫn xuất (hỗ trợ Kysely 0.29):**

Các API của Kysely trả về instance dẫn xuất đều được bọc lại, nhờ đó việc chặn plugin
không bao giờ bị mất âm thầm:

- `withSchema()` — được bọc proxy lại với ngữ cảnh schema (lưu cache LRU)
- `with()` / `withRecursive()` — các callback CTE nhận được một creator có hỗ trợ plugin;
  dạng biểu thức trực tiếp của Kysely 0.29 (`with(name, query)`) được truyền qua trực tiếp
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — được bọc proxy lại
- `withPlugin()` / `withoutPlugins()` giữ lại các interceptor của Kysera. `withoutPlugins()` xóa các plugin của Kysely, bao gồm cả schema được thiết lập bởi `withSchema()`. Hãy áp dụng lại phạm vi đó trước khi thực hiện truy vấn theo schema cụ thể.
- `transaction()` — đầy đủ bề mặt builder bao gồm `setIsolationLevel()` và
  `setAccessMode()`; callback nhận được một transaction có hỗ trợ plugin
- `startTransaction()` — các transaction có kiểm soát đều hỗ trợ plugin, bao gồm
  các transaction được trả về bởi lệnh `savepoint()` / `rollbackToSavepoint()` /
  `releaseSavepoint()`
- `connection()` — callback nhận được một instance kết nối đơn có hỗ trợ plugin

Tất cả các phương thức Kysely khác được truyền qua không thay đổi (các getter `#private` gốc
như `db.schema`, `db.fn`, `db.dynamic` hoạt động chính xác qua proxy).

## Các hàm cốt lõi {#core-functions}

### createExecutor {#createexecutor}

Tạo một executor có hỗ trợ plugin với quá trình khởi tạo plugin bất đồng bộ.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Tham số:**

- `db` - Instance cơ sở dữ liệu Kysely
- `plugins` - Mảng các plugin để áp dụng (mặc định: `[]`)
- `config.enabled` - Bật/tắt việc chặn plugin lúc chạy (mặc định: `true`)

**Giá trị trả về:** `KyseraExecutor<DB>` - Trình bọc Kysely có hỗ trợ plugin

**Ví dụ:**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**Khởi tạo Plugin:**

Các plugin sẽ được:

1. Kiểm tra hợp lệ về xung đột và các phụ thuộc
2. Sắp xếp theo độ ưu tiên và phụ thuộc (sắp xếp topo)
3. Khởi tạo qua hook vòng đời `onInit` (bất đồng bộ)
4. Lưu cache để chặn truy vấn hiệu quả

**Hiệu năng:**

- **Không có plugin / không có interceptor:** Trả về một Proxy gọn nhẹ có gắn các thuộc tính đánh dấu `__kysera*` và bỏ qua hoàn toàn việc chặn truy vấn (chi phí gần như bằng 0). Các API trả về instance dẫn xuất (`transaction()`, `connection()`, `withSchema()`, `with()`) vẫn trả về các instance được bọc lại để giữ nguyên các thuộc tính đánh dấu và plugin
- **Có interceptor:** Sử dụng Proxy đã tối ưu hóa kèm cơ chế cache phương thức

### destroyExecutor {#destroyexecutor}

Hủy một executor và gọi các hook dọn dẹp cho tất cả plugin.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Tham số:**

- `executor` - Instance KyseraExecutor cần hủy

**Giá trị trả về:** `Promise<void>` - Hoàn tất khi tất cả các hook `onDestroy` của plugin đã chạy xong

**Ví dụ:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Trường hợp sử dụng:**

- Tắt ứng dụng - dọn dẹp tài nguyên của plugin (kết nối, bộ định thời, v.v.)
- Kiểm thử (Testing) - đảm bảo trạng thái sạch giữa các bài kiểm thử
- Tải lại nóng (Hot reloading) - hủy executor cũ trước khi tạo mới
- Quản lý tài nguyên - giải phóng tường minh tài nguyên của plugin

**Hành vi:**

- Gọi hook `onDestroy()` cho từng plugin theo thứ tự ngược lại (các phụ thuộc chạy sau cùng)
- Bỏ qua các plugin không có hook `onDestroy`
- Các lỗi trong hook `onDestroy` được thu thập lại — mọi hook vẫn tiếp tục chạy, sau đó một lỗi tổng hợp sẽ được ném ra vào cuối
- Gọi nhiều lần sẽ kích hoạt lại các hook `onDestroy` -- hãy đảm bảo bạn chỉ gọi một lần

### createExecutorSync {#createexecutorsync}

Phiên bản đồng bộ của `createExecutor` bỏ qua bước khởi tạo plugin bất đồng bộ.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Tham số:**

- `db` - Instance cơ sở dữ liệu Kysely
- `plugins` - Mảng các plugin để áp dụng (mặc định: `[]`)
- `config.enabled` - Bật/tắt việc chặn plugin (mặc định: `true`)

**Giá trị trả về:** `KyseraExecutor<DB>` - Trình bọc Kysely có hỗ trợ plugin

**Ví dụ:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Trường hợp sử dụng:**

- Các plugin không có hook `onInit`
- Các luồng khởi tạo yêu cầu hiệu năng cao
- Các kịch bản kiểm thử không cần bước khởi tạo

**Hạn chế:**

- Không gọi các hook `plugin.onInit()`
- Các plugin yêu cầu khởi tạo bất đồng bộ sẽ không hoạt động đúng

### isKyseraExecutor {#iskyseraexecutor}

Type guard để kiểm tra xem một giá trị có phải là `KyseraExecutor` hay không.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Tham số:**

- `value` - Instance Kysely hoặc KyseraExecutor cần kiểm tra

**Giá trị trả về:** `true` nếu giá trị là KyseraExecutor, `false` nếu ngược lại

**Ví dụ:**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

Lấy danh sách các plugin từ một KyseraExecutor.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Tham số:**

- `executor` - Instance KyseraExecutor

**Giá trị trả về:** Mảng các plugin theo thứ tự thực thi

**Ví dụ:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Lấy instance Kysely gốc từ một executor, bỏ qua các interceptor của plugin.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Tham số:**

- `executor` - Instance Kysely hoặc KyseraExecutor

**Giá trị trả về:** Instance Kysely gốc không có sự chặn của plugin

**Ví dụ:**

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Trường hợp sử dụng:**

- Các truy vấn nội bộ của plugin không nên kích hoạt lại interceptor
- Tránh lọc hai lần (ví dụ: plugin soft-delete kiểm tra các bản ghi của chính nó)
- Các thao tác quản trị cần toàn quyền truy cập cơ sở dữ liệu
- Các truy vấn đòi hỏi hiệu năng cao cần tránh chi phí từ plugin

**An toàn:**

Hãy sử dụng cẩn trọng - việc bỏ qua plugin có thể làm lộ các bản ghi đã bị xóa, vi phạm các chính sách RLS, v.v.
**Ưu tiên dùng `withPluginMetadata` khi bạn chỉ cần bỏ qua hành vi của MỘT plugin** — `getRawDb` vô hiệu hóa tất cả plugin cùng lúc.

### withPluginMetadata {#withpluginmetadata}

Tạo ra một executor mới có ngữ cảnh plugin bắt đầu với metadata được cung cấp —
lựa chọn thay thế an toàn và có phạm vi cho `getRawDb`.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Tham số:**

- `executor` - Instance Kysely hoặc KyseraExecutor (trả về nguyên trạng nếu không phải KyseraExecutor)
- `metadata` - Metadata cơ sở được gộp vào mọi `QueryBuilderContext.metadata`

**Ví dụ:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Trường hợp sử dụng:**

- Các truy vấn nội bộ của plugin chỉ cần bỏ qua điều kiện của riêng plugin đó
  (`findAllWithDeleted`/`restore`/`hardDelete` của soft-delete sử dụng chính cơ chế này)
- Truyền các cờ *hành vi* theo từng lần gọi mà plugin đọc từ `context.metadata`

:::danger{title="Hợp đồng bảo mật cho tác giả plugin"}
Kênh này có thể được truy cập bởi bất kỳ bên gọi nào nắm giữ executor, **mà không cần bất kỳ
ngữ cảnh xác thực nào**. Các plugin có thể tôn trọng các tùy chọn bỏ qua hành vi tại đây
(hiển thị các dòng đã xóa mềm, mức độ chi tiết), nhưng **tuyệt đối không** được tôn trọng
việc bỏ qua bảo mật. `@kysera/rls` cố ý bỏ qua hoàn toàn kênh này —
các cơ chế bỏ qua duy nhất của nó gắn với ngữ cảnh và có thể kiểm toán được (`ctx.auth.isSystem`,
`bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Bọc một transaction với các plugin từ một executor.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Tham số:**

- `trx` - Instance transaction của Kysely
- `plugins` - Mảng các plugin để áp dụng

**Giá trị trả về:** `KyseraTransaction<DB>` - Transaction có hỗ trợ plugin

**Ví dụ:**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**Lưu ý:** Thường không cần dùng đến - `executor.transaction()` tự động bọc các transaction.

### applyPlugins {#applyplugins}

Áp dụng thủ công các plugin vào một query builder.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Tham số:**

- `qb` - Instance query builder
- `plugins` - Mảng các plugin để áp dụng
- `context` - Ngữ cảnh truy vấn (operation, table, metadata)

**Giá trị trả về:** Query builder đã được chỉnh sửa

**Ví dụ:**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**Trường hợp sử dụng:**

- Xây dựng truy vấn động nơi cơ chế chặn tự động không hoạt động
- Các mẫu query builder tùy chỉnh
- Kiểm thử hành vi của plugin một cách cô lập

### validatePlugins {#validateplugins}

Kiểm tra hợp lệ các plugin về xung đột, phụ thuộc và phụ thuộc vòng.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Tham số:**

- `plugins` - Mảng các plugin cần kiểm tra hợp lệ

**Ném lỗi:** `PluginValidationError` nếu kiểm tra thất bại

**Ví dụ:**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**Các kiểm tra hợp lệ:**

1. **Tên trùng lặp** - Mỗi plugin phải có một tên duy nhất
2. **Thiếu phụ thuộc** - Tất cả các phụ thuộc đều phải được đăng ký
3. **Xung đột** - Các plugin xung đột không thể được nạp cùng nhau
4. **Phụ thuộc vòng** - Đồ thị phụ thuộc phải không có chu trình (acyclic)

**Các loại lỗi:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Xác định thứ tự thực thi plugin bằng sắp xếp topo kèm theo độ ưu tiên.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Tham số:**

- `plugins` - Mảng các plugin cần sắp xếp

**Giá trị trả về:** Mảng các plugin đã được sắp xếp theo thứ tự thực thi

**Ví dụ:**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**Thuật toán sắp xếp:**

1. **Sắp xếp Topo** - Các plugin có phụ thuộc sẽ chạy sau các phụ thuộc của chúng
2. **Độ ưu tiên** - Trong cùng một cấp, plugin có độ ưu tiên cao hơn chạy trước (mặc định: 0)
3. **Phá vỡ thế hòa (Tie-Breaking)** - Sắp xếp theo thứ tự bảng chữ cái của tên để đảm bảo tính ổn định

**Hướng dẫn về Độ ưu tiên:**

- **1100**: Các plugin schema/ngữ cảnh - thiết lập ngữ cảnh trước khi bất cứ thứ gì khác chạy
- **1000**: Các plugin bảo mật (RLS) - phải lọc dữ liệu trước khi các plugin khác nhìn thấy
- **500**: Các plugin bộ lọc (soft-delete) - kiểm soát khả năng hiển thị dòng dữ liệu
- **100**: Các plugin biến đổi (timestamps) - chỉnh sửa giá trị
- **50**: Các plugin kiểm toán (Audit) - ghi nhận trạng thái cuối cùng
- **0**: Các plugin tiêu chuẩn (mặc định)

### parseTableReference {#parsetablereference}

Phân tích một chuỗi biểu thức bảng theo đúng cách Kysely thực hiện. Hữu ích cho các plugin
và công cụ tùy chỉnh cần phân giải tên bảng gốc từ các biểu thức.

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**Ví dụ:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Phản chiếu đúng ngữ pháp của chính Kysely (`parseAliasedTable`), dấu phân tách bí danh là
chuỗi **chữ thường** nguyên văn `' as '` — `'users AS u'` sẽ không bị tách — và
dấu phân tách schema là `.`.
## Các kiểu {#types}

### Plugin {#plugin}

Giao diện plugin dùng để mở rộng chức năng của Kysera.

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**Bọc lỗi trong interceptQuery:**

Nếu `interceptQuery` của một plugin ném ra lỗi, executor sẽ bọc lỗi đó trong một `Error` chung kèm theo thông tin ngữ cảnh; lỗi gốc được giữ lại dưới dạng `error.cause`:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Điều này áp dụng cho cả việc chặn tự động (thông qua proxy) lẫn các lời gọi `applyPlugins()` thủ công. Do việc bọc lỗi này, các phép kiểm tra `instanceof` đối với lớp lỗi riêng của plugin phải được thực hiện trên `error.cause`, chứ không phải trên chính lỗi bị bắt. (Các lỗi được ném ra từ `onInit` được bọc theo cách khác — trong một `PluginValidationError` thuộc loại `INITIALIZATION_FAILED`.)

**Các hook của Plugin:**

| Hook               | Thời điểm được gọi                              | Trường hợp sử dụng                        |
| ------------------ | ----------------------------------------------- | ----------------------------------------- |
| `onInit`           | Một lần trong `createExecutor`                  | Thiết lập, xác thực, kiểm tra lược đồ     |
| `onDestroy`        | Trong quá trình dọn dẹp (thủ công hoặc tắt máy) | Đóng kết nối, giải phóng tài nguyên       |
| `interceptQuery`   | Trước khi thực thi truy vấn                     | Thêm mệnh đề WHERE, chỉnh sửa truy vấn    |
| `extendRepository` | Khi tạo Repository (chỉ dùng cho mẫu Repository) | Thêm các phương thức tùy chỉnh            |

**Ví dụ:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

Ngữ cảnh được truyền vào các hook `interceptQuery`.

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Ngữ cảnh Schema:**

Khi `executor.withSchema()` được sử dụng, thuộc tính `schema` sẽ chứa tên schema hiện tại. Điều này cho phép các plugin điều chỉnh hành vi của chúng dựa trên ngữ cảnh schema:

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**Ví dụ:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Sử dụng Metadata:**

Đối tượng `metadata` phục vụ hai mục đích: các plugin có thể ghi các giá trị để những plugin khác trong chuỗi đọc lại, và mã ứng dụng có thể gán giá trị ban đầu cho nó qua `withPluginMetadata(executor, {...})` để bỏ qua (opt-out) hành vi của một plugin cụ thể (ví dụ: `{ includeDeleted: true }` đối với xóa mềm).

:::note{title="Cam kết bảo mật"}
Kênh metadata có thể được truy cập bởi bất kỳ bên gọi nào nắm giữ executor, mà không cần bất kỳ ngữ cảnh xác thực nào. Các plugin có thể tôn trọng các tùy chọn bỏ qua mang tính *hành vi* từ kênh này (khả năng hiển thị hàng, mức độ chi tiết, ...) nhưng KHÔNG được phép cho phép bỏ qua bảo mật — `@kysera/rls` cố tình bỏ qua hoàn toàn kênh này.
:::

Các plugin có thể sử dụng `context.metadata` để giao tiếp với nhau:

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

Kiểu wrapper Kysely có hỗ trợ plugin.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Các thuộc tính:**

- `__kysera` - Dấu đánh dấu kiểu (luôn là `true`)
- `__plugins` - Các plugin đã đăng ký theo thứ tự thực thi
- `__rawDb` - Instance Kysely thô bỏ qua các bộ chặn (interceptor)
- `__schema` - Ngữ cảnh schema hiện tại (khi `withSchema()` được sử dụng)

**Ví dụ:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

Kiểu wrapper Transaction có hỗ trợ plugin.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Các transaction được tạo từ `KyseraExecutor` sẽ tự động kế thừa các plugin:

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

Cấu hình để khởi tạo executor.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Ví dụ:**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

Lỗi được ném ra khi quá trình xác thực plugin thất bại.

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**Ví dụ:**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

Giao diện cơ sở cho các đối tượng dạng repository có thể được mở rộng bởi plugin.

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

Giao diện này đại diện cho hợp đồng tối thiểu mà một đối tượng dạng repository phải đáp ứng để được các plugin mở rộng. Nó được thiết kế để hoạt động với cả mẫu `@kysera/repository` và các triển khai repository tùy chỉnh.

### isRepositoryLike {#isrepositorylike}

Type guard dùng để kiểm tra xem một đối tượng có phải là đối tượng dạng repository hay không.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Tham số:**

- `obj` - Đối tượng cần kiểm tra

**Giá trị trả về:** `true` nếu đối tượng có dạng repository, ngược lại là `false`

**Ví dụ:**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## Các phương thức được chặn {#intercepted-methods}

Executor chặn các phương thức Kysely sau để áp dụng plugin:

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

Việc ánh xạ từ phương thức sang thao tác được xử lý nội bộ:

| Phương thức   | Thao tác    |
| ------------- | ----------- |
| `selectFrom`  | `'select'`  |
| `insertInto`  | `'insert'`  |
| `updateTable` | `'update'`  |
| `deleteFrom`  | `'delete'`  |
| `replaceInto` | `'replace'` |
| `mergeInto`   | `'merge'`   |

**Chặn phương thức:**

| Phương thức Kysely   | Loại thao tác | Áp dụng Plugin |
| -------------------- | ------------- | -------------- |
| `selectFrom(table)`  | `'select'`    | ✅ Có          |
| `insertInto(table)`  | `'insert'`    | ✅ Có          |
| `updateTable(table)` | `'update'`    | ✅ Có          |
| `deleteFrom(table)`  | `'delete'`    | ✅ Có          |
| `replaceInto(table)` | `'replace'`   | ✅ Có          |
| `mergeInto(table)`   | `'merge'`     | ✅ Có          |
| Các phương thức không liệt kê ở trên | N/A | ❌ Đi thẳng qua (gắn với đối tượng đích) |

**Điều này có nghĩa là:**

- Chỉ các phương thức bắt đầu bằng bảng mới kích hoạt việc chặn plugin
- Các phương thức dựng truy vấn (`.where()`, `.select()`, `.join()`, v.v.) đi thẳng qua mà không bị thay đổi
- Các phương thức thực thi (`.execute()`, `.executeTakeFirst()`) đi thẳng qua mà không bị thay đổi
- Các phương thức lược đồ (`.schema`, `.introspection`) đi thẳng qua mà không bị thay đổi
- Các phương thức tạo instance dẫn xuất (`withSchema()`, `transaction()`, `with()`, ...) được bọc lại để việc chặn không bao giờ bị mất một cách âm thầm — xem danh sách các instance dẫn xuất trong [Bắt đầu nhanh](#quick-start)

**Ví dụ:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## Giới hạn {#limitations}

Mặc dù executor cung cấp các khả năng plugin mạnh mẽ, vẫn có một số giới hạn bạn cần lưu ý:

### 1. Chuỗi template SQL {#1-sql-template-strings-sql}

Các chuỗi template SQL thô bỏ qua hoàn toàn việc chặn của plugin:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**Cách khắc phục:** Sử dụng các phương thức query builder của Kysely thay vì SQL thô khi cần dùng plugin.

### 2. CTE (Common Table Expressions) {#2-ctes-common-table-expressions}

Các CTE sử dụng `.with()` và `.withRecursive()` **có** được chặn. Executor bọc hàm callback sao cho các truy vấn bên trong phần định nghĩa CTE đi qua proxy của plugin, và kết quả của `.with()` cũng được bọc lại:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. Xây dựng truy vấn động {#3-dynamic-query-building}

Các truy vấn được xây dựng bên ngoài ngữ cảnh executor sẽ không được plugin chặn:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**Cách khắc phục:** Luôn bắt đầu truy vấn từ executor, không dùng instance cơ sở dữ liệu thô.

### 4. Truy vấn con {#4-subqueries}

Các truy vấn con được tạo bằng `.selectFrom()` bên trong biểu thức không kích hoạt việc chặn:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**Cách khắc phục:** Sử dụng join thay cho truy vấn con, hoặc áp dụng bộ lọc của plugin theo cách thủ công.

### 5. Kiểm tra lược đồ {#5-schema-introspection}

Các phương thức kiểm tra lược đồ của Kysely bỏ qua các plugin:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Lưu ý:** Đây là hành vi dự kiến — việc kiểm tra lược đồ chỉ làm việc với siêu dữ liệu (metadata) và không nên bị lọc.

## Các mẫu sử dụng {#usage-patterns}

### Với mẫu Repository {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### Với mẫu DAL {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### Lan truyền Transaction {#transaction-propagation}

Các plugin tự động lan truyền qua các transaction:

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### Bỏ qua Plugin {#bypassing-plugins}

Sử dụng `getRawDb` để bỏ qua các bộ chặn plugin:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

### Ví dụ Plugin tùy chỉnh {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## Kiến trúc {#architecture}

### Cách hoạt động {#how-it-works}

Executor sử dụng các chiến lược khác nhau dựa trên cấu hình plugin:

**1. Đường dẫn chỉ gắn dấu (Marker-Only Path)** (không có plugin, hoặc không có plugin nào có `interceptQuery`):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

Instance không bao giờ bị biến đổi bằng `Object.assign` — Kysely dựa vào các trường `#private`, và việc thay đổi trực tiếp instance của bên gọi sẽ làm rò rỉ các dấu đánh dấu lên đó. `__plugins` luôn phản ánh đúng các plugin bạn đã truyền vào (chúng vẫn có thể cung cấp `extendRepository` hoặc các lifecycle hook ngay cả khi không có bộ chặn).

Ngay cả trên đường dẫn này, không phải mọi thứ đều được chuyển tiếp thô: các API tạo instance dẫn xuất (`transaction()`, `connection()`, `withSchema()`, `with()`, ...) vẫn trả về các instance được bọc lại để các dấu đánh dấu và plugin được giữ nguyên sau khi dẫn xuất. Các phương thức truy vấn thông thường được gắn vào instance Kysely nền bên dưới và đi thẳng qua.

**2. Đường dẫn Proxy (Proxy Path)** (có bộ chặn):

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### Các phương thức được chặn {#intercepted-methods-1}

Các phương thức này kích hoạt việc chặn plugin:

| Phương thức          | Thao tác    | Ngữ cảnh                       |
| -------------------- | ----------- | ------------------------------ |
| `selectFrom(table)`  | `'select'`  | Query builder cho SELECT       |
| `insertInto(table)`  | `'insert'`  | Query builder cho INSERT       |
| `updateTable(table)` | `'update'`  | Query builder cho UPDATE       |
| `deleteFrom(table)`  | `'delete'`  | Query builder cho DELETE       |
| `replaceInto(table)` | `'replace'` | Query builder cho REPLACE      |
| `mergeInto(table)`   | `'merge'`   | Query builder cho MERGE        |

Các phương thức không được liệt kê ở trên đi thẳng qua mà không bị chặn (gắn với đối tượng đích); các phương thức tạo instance dẫn xuất (`withSchema()`, `transaction()`, `with()`, ...) trả về các instance được bọc lại để các plugin không bao giờ bị mất một cách âm thầm.

:::note{title="Chặn truy vấn bên trong Common Table Expressions"}
Trong `with()` và `withRecursive()`, callback nhận được một trình tạo truy vấn có hỗ trợ plugin. Một thao tác đọc bảng vật lý như `qb.selectFrom('users')` bên trong callback đó sẽ chạy các bộ chặn truy vấn. Một thao tác đọc tiếp theo không chỉ định schema đối với tên CTE sẽ bỏ qua chúng, nhờ vậy executor không bao giờ thêm bộ lọc dư thừa vào kết quả CTE.

Một bảng vật lý có chỉ định schema hoặc một đích ghi vẫn được chặn ngay cả khi có một CTE trùng tên. Một biểu thức được dựng sẵn truyền trực tiếp vào `with()` sẽ giữ nguyên các quy tắc của builder đã tạo ra nó. Hãy khởi tạo nó thông qua executor để áp dụng các bộ lọc của Kysera.
:::

### Vòng đời Plugin {#plugin-lifecycle}

1. **Xác thực (Validation)** - `validatePlugins()` kiểm tra xung đột, phần phụ thuộc, và phần phụ thuộc vòng tròn
2. **Sắp xếp thứ tự (Ordering)** - `resolvePluginOrder()` thực hiện sắp xếp topo (topological sort) theo độ ưu tiên
3. **Khởi tạo (Initialization)** - Hàm `onInit()` của từng plugin được gọi theo thứ tự (bất đồng bộ)
4. **Lọc (Filtering)** - Chỉ các plugin có `interceptQuery` mới được lưu vào cache dưới dạng bộ chặn
5. **Thực thi (Execution)** - Các bộ chặn được áp dụng trên mỗi lần gọi phương thức bị chặn

### Xử lý Transaction {#transaction-handling}

Các transaction tự động kế thừa plugin:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

Việc bọc thủ công cũng được hỗ trợ thông qua `wrapTransaction(trx, plugins)`.

Lưu ý rằng các builder cho transaction và kết nối đã được bọc chỉ tương thích về mặt cấu trúc (structurally compatible) với các builder của Kysely chứ **không** phải là `instanceof` của chúng; khi một thư viện bắt buộc phải là lớp gốc, `__rawDb` là lối thoát dự phòng. Các kiểu của chúng được xuất dưới tên `WrappedTransactionBuilder<DB>` (từ `executor.transaction()`, với `setAccessMode` / `setIsolationLevel` / `execute`) và `WrappedControlledTransactionBuilder<DB>` (từ `executor.startTransaction()`) để sử dụng trong chữ ký kiểu của riêng bạn.

## Hiệu năng {#performance}

### Đường dẫn nhanh với chi phí gần như bằng không {#zero-overhead-fast-paths}

Executor sử dụng nhiều chiến lược tối ưu hóa:

1. **Không có plugin / không có bộ chặn:** Trả về một Proxy chỉ gắn dấu (chi phí phụ trội gần như bằng không)
2. **Có bộ chặn:** Sử dụng Proxy đã tối ưu hóa với:
   - Lưu cache phương thức (tránh các lời gọi `.bind()` lặp đi lặp lại)
   - Tra cứu dựa trên Set (O(1) thay vì O(n))
   - Các phương thức bị chặn được lưu cache
   - Wrapper transaction được lưu cache

### Kiểm chuẩn hiệu năng {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Plugin Schema {#schema-plugin}

Gói executor tích hợp sẵn Plugin Schema để quản lý schema thống nhất trên tất cả các truy vấn.

### schemaPlugin {#schemaplugin}

Tạo một plugin quản lý schema với khả năng kiểm tra hợp lệ và phân giải schema.

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### Ví dụ sử dụng {#usage-examples}

**Cách dùng cơ bản với schema mặc định:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Chỉ kiểm tra hợp lệ và metadata — không viết lại truy vấn"}
`schemaPlugin` **không** viết lại truy vấn sang schema khác. Phương thức `interceptQuery` của nó chỉ kiểm tra tính hợp lệ của schema (dựa trên `allowedSchemas`) và ghi nhận schema đã phân giải vào `context.metadata.__resolvedSchema` cho các plugin phía sau sử dụng. Để thực sự định tuyến truy vấn tới một schema, hãy dùng `executor.withSchema('...')` — như trong ví dụ multi-tenant bên dưới.
:::

**Với danh sách trắng các schema được phép:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**Multi-tenant với danh sách trắng schema:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**Phân giải schema động (metadata theo từng truy vấn):**

Dùng `resolveSchema` để tính toán *schema đã phân giải* cho từng truy vấn — phục vụ việc kiểm tra hợp lệ và để các plugin phía sau sử dụng. Tùy chọn này không làm thay đổi schema mà SQL thực thi trên đó:

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

Giá trị đã phân giải được kiểm tra dựa trên `allowedSchemas` (ném lỗi hoặc quay về giá trị dự phòng tùy theo `strictValidation`) và được lưu vào `context.metadata.__resolvedSchema`, nơi các plugin bảo mật hoặc lọc dữ liệu có thể đọc thông qua `getResolvedSchema()`. Để thực sự định tuyến schema, hãy kết hợp với `executor.withSchema()`.

**Với kiểm tra hợp lệ schema:**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

Hàm tiện ích dùng để lấy schema đã phân giải từ metadata của ngữ cảnh truy vấn.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Được các plugin khác sử dụng để truy cập schema đã phân giải:

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

Lỗi được ném ra khi kiểm tra hợp lệ schema thất bại.

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**Ví dụ:**

Khi được ném ra từ `interceptQuery`, executor sẽ bọc lỗi trong một `Error` chung với lỗi gốc nằm ở `error.cause` (xem [Đóng gói lỗi trong interceptQuery](#plugin)) — vì vậy hãy kiểm tra `error.cause`:

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

Trong quá trình chạy `createExecutor()` (tức là được ném ra từ `onInit`, ví dụ như `defaultSchema` không hợp lệ), lỗi sẽ xuất hiện dưới dạng `PluginValidationError` thuộc loại `INITIALIZATION_FAILED`.

### Chi tiết Plugin {#plugin-details}

- **Tên:** `@kysera/schema`
- **Phiên bản:** `1.0.0`
- **Độ ưu tiên:** `1100` (tầng CONTEXT — cố ý đặt cao hơn tầng SECURITY/RLS ở mức 1000)

Độ ưu tiên thuộc tầng CONTEXT đảm bảo ngữ cảnh schema được phân giải trước khi các plugin bảo mật như RLS (độ ưu tiên 1000) và các plugin lọc như soft-delete (độ ưu tiên 500) xử lý truy vấn, nhờ đó chúng có thể đọc được `metadata.__resolvedSchema`.

## Xem thêm {#see-also}

- [API Repository](/vi/docs/api/repository) - Tài liệu tham khảo mẫu Repository
- [API DAL](/vi/docs/api/dal) - Tài liệu tham khảo tầng Data Access Layer dạng hàm
- [Tổng quan về Plugin](/vi/docs/plugins/overview) - Tổng quan về hệ thống plugin
- [Hướng dẫn viết Plugin](/vi/docs/plugins/authoring-guide) - Tạo plugin tùy chỉnh
- [Plugin Soft Delete](/vi/docs/api/soft-delete) - Chức năng xóa mềm (soft delete)
- [Plugin RLS](/vi/docs/api/rls) - Bảo mật cấp hàng (Row-Level Security)
