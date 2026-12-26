---
title: "Hướng dẫn chuyển đổi v0.7 → v0.8"
description: "Hướng dẫn nâng cấp từ Kysera v0.7 lên v0.8"
slug: "/vi/docs/guides/migration-v08"
locale: "vi"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Hướng dẫn chuyển đổi: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Hướng dẫn này trình bày quá trình chuyển đổi từ Kysera v0.7 lên v0.8 — một **bản phát hành dọn dẹp lớn** nhằm loại bỏ các API đã lỗi thời (deprecated) và chuẩn hóa quy ước đặt tên trên toàn bộ codebase.

## Tổng quan {#overview}

**Phiên bản 0.8** là bản phát hành có thay đổi không tương thích ngược, tập trung vào:

- **RLS mặc định an toàn** - `requireContext` hiện mặc định là `true` để tăng cường bảo mật
- **Loại bỏ các API đã lỗi thời** - Toàn bộ các tùy chọn và type alias đã lỗi thời từ v0.7 nay đã bị xóa bỏ
- **Chuẩn hóa cách đặt tên** - Sử dụng nhất quán kiểu `Dialect` trên tất cả các package
- **Bề mặt API gọn gàng hơn** - Đơn giản hóa các import và giảm bớt các export cũ

:::warning{title="Thay đổi không tương thích ngược"}
v0.8 loại bỏ toàn bộ các API đã lỗi thời từ v0.7. Nếu bạn chưa chuyển đổi khỏi các API lỗi thời đó, **hãy xem lại hướng dẫn chuyển đổi v0.7 trước**, sau đó làm theo hướng dẫn này để hoàn tất việc nâng cấp lên v0.8.
:::

## Những thay đổi trong v0.8 {#whats-changed-in-v08}

### 1. Mã hóa cursor hiện nạp lười (lazy-load) module crypto {#1-cursor-encoding-now-lazy-loads-crypto}

Việc mã hóa cursor bên trong `paginateCursor` và `paginateCursorSimple` hiện nạp lười cơ chế bảo mật cursor, nhờ đó `node:crypto` chỉ được nạp vào khi tính năng ký/mã hóa cursor thực sự được sử dụng. Điều này duy trì khả năng tương thích đa runtime (Node.js, Bun, Deno) cho những người dùng không cần cursor có chữ ký.

Không cần thay đổi tại điểm gọi hàm: cả hai hàm phân trang vốn đã là async, và cursor vẫn là các chuỗi opaque đi qua `pagination.nextCursor` và tùy chọn `cursor`. (`encodeCursor`/`decodeCursor` là các helper nội bộ — chúng chưa từng là public export của `@kysera/core`.)

### 2. Cursor Crypto được cung cấp dưới dạng Subpath Export {#2-cursor-crypto-available-as-subpath-export}

Các hàm ký và mã hóa cursor hiện khả dụng thông qua một subpath export riêng biệt nhằm tránh kéo theo `node:crypto` đối với những người dùng không cần dùng đến:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

Kiểu `CursorSecurityOptions` vẫn được re-export từ entry point chính của `@kysera/core`.

### 3. Plugin RLS: `requireContext` hiện mặc định là `true` {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Tác động:** Đây là một cải tiến về bảo mật.

Plugin RLS hiện bắt buộc phải có context theo mặc định để tăng cường bảo mật. Trước đây, các truy vấn không có RLS context sẽ chạy mà không bị lọc, điều này có thể dẫn đến rò rỉ dữ liệu ngoài ý muốn trong các ứng dụng multi-tenant.

**Tác động:** Nếu ứng dụng của bạn có các luồng code chạy không có RLS context (ví dụ: background job, tác vụ hệ thống), bạn phải thực hiện một trong hai cách sau:
- Bọc chúng trong `rlsContext.asSystemAsync()` (khuyến nghị)
- Hoặc thiết lập rõ ràng `requireContext: false` trong tùy chọn plugin

### 4. Plugin RLS: Tùy chọn `skipTables` đã bị loại bỏ {#4-rls-plugin-skiptables-option-removed}

Tùy chọn `skipTables` đã lỗi thời trong plugin RLS nay đã bị xóa bỏ hoàn toàn. Tùy chọn này đã được đánh dấu lỗi thời từ v0.7.x để nhường chỗ cho tùy chọn `excludeTables` mang tính mô tả rõ ràng hơn.

**Tác động:** Nếu bạn vẫn đang dùng `skipTables`, code của bạn sẽ bị lỗi trong v0.8.

### 5. Type Alias `DatabaseDialect` đã bị loại bỏ {#5-databasedialect-type-alias-removed}

Type alias `DatabaseDialect` đã bị xóa bỏ khỏi nhiều package:
- `@kysera/dialects`
- `@kysera/testing`
- Các package khác từng re-export nó

**Tác động:** Nếu bạn đang import `DatabaseDialect` thay vì `Dialect`, TypeScript sẽ báo lỗi.

### 6. Export của Package gọn gàng hơn {#6-cleaner-package-exports}

v0.8 loại bỏ các re-export cũ và chuẩn hóa bề mặt public API trên tất cả các package.

**Tác động:** Một số import nội bộ hoặc không có trong tài liệu có thể không còn hoạt động nữa.

## Các thay đổi không tương thích ngược {#breaking-changes}

:::danger{title="Hành động bắt buộc"}
Toàn bộ các API đã lỗi thời từ v0.7 đều đã bị loại bỏ. Bạn phải cập nhật code trước khi nâng cấp lên v0.8.
:::

### 3. Plugin RLS: `requireContext` hiện mặc định là `true` {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Điểm thay đổi:**
Tùy chọn `requireContext` hiện mặc định là `true` thay vì `false`. Đây là một cải tiến bảo mật giúp ngăn ngừa rò rỉ dữ liệu ngoài ý muốn.

**Trước (v0.7.x - mặc định nới lỏng):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Sau (v0.8.0 - mặc định an toàn):**
```typescript
const postRepo = orm.createRepository(createPostRepository)

// Option 1: Always run within RLS context (recommended)
await rlsContext.runAsync(userContext, async () => {
  await postRepo.findAll() // ✅ Properly filtered
})

// Option 2: Use system context for privileged operations
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // ✅ Explicit bypass
})

// Option 3: Opt out of secure defaults (not recommended)
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,       // Restore old behavior
    allowUnfilteredQueries: true // Allow unfiltered access
  })
])
```

**Các bước chuyển đổi:**
1. Xác định các luồng code không thiết lập RLS context (background job, cron task, tác vụ hệ thống)
2. Bọc chúng trong `rlsContext.asSystemAsync()` để cấp quyền đặc biệt một cách tường minh
3. Hoặc đặt `requireContext: false` nếu bạn cần giữ hành vi cũ (không khuyến nghị)

### 4. Plugin RLS: `skipTables` đã bị loại bỏ {#4-rls-plugin-skiptables-removed}

**Điểm thay đổi:**
Tùy chọn `skipTables` không còn khả dụng trong cấu hình plugin RLS.

**Trước (v0.7.x kèm cảnh báo lỗi thời):**
<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'audit_trail']  // ❌ Removed in v0.8
  })
])
```

**Sau (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Các bước chuyển đổi:**
1. Tìm tất cả các vị trí xuất hiện của `skipTables` trong codebase của bạn
2. Đổi tên thành `excludeTables` (chức năng hoàn toàn giống nhau)
3. Không cần thay đổi nào khác - hai tùy chọn hoạt động giống hệt nhau

**Mẫu tìm kiếm:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Type Alias `DatabaseDialect` đã bị loại bỏ {#5-databasedialect-type-alias-removed-1}

**Điểm thay đổi:**
Type alias `DatabaseDialect` đã bị xóa bỏ. Hãy sử dụng `Dialect` từ `@kysera/core` thay thế.

**Trước (v0.7.x kèm thông báo lỗi thời):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Sau (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { Dialect } from '@kysera/core'  // ✅ Use this instead

// Or use the re-exported version for convenience
import { Dialect } from '@kysera/dialects'  // ✅ Re-exported from @kysera/core
import { Dialect } from '@kysera/testing'   // ✅ Re-exported from @kysera/core

function query(dialect: Dialect) {
  // ...
}
```

**Các bước chuyển đổi:**
1. Tìm tất cả các import của `DatabaseDialect`
2. Thay thế bằng `Dialect` từ cùng package đó (hiện được re-export từ `@kysera/core`)
3. Hoặc import trực tiếp từ `@kysera/core` nếu muốn

**Mẫu chuyển đổi TypeScript:**
```typescript
// Use TypeScript's rename feature in VS Code:
// 1. Place cursor on "DatabaseDialect"
// 2. Press F2 (Rename Symbol)
// 3. Type "Dialect"
// 4. Press Enter

// Or use find-and-replace:
// Find:    import { DatabaseDialect } from
// Replace: import { Dialect } from
```

**Mẫu tìm kiếm:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Các bước chuyển đổi {#migration-steps}

### Bước 1: Kiểm tra các API lỗi thời từ v0.7 {#step-1-review-v07-deprecations}

Trước khi nâng cấp lên v0.8, hãy đảm bảo bạn đã chuyển đổi khỏi toàn bộ các thành phần lỗi thời của v0.7:

**Kiểm tra các API đã lỗi thời:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Nếu tìm thấy bất kỳ kết quả nào, hãy làm theo các bước chuyển đổi trong phần **Các thay đổi không tương thích ngược** ở trên.

### Bước 2: Cập nhật Dependencies {#step-2-update-dependencies}

Cập nhật tất cả các package Kysera lên v0.8.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5
```

**Peer Dependencies:**
Đảm bảo các peer dependency cũng được cập nhật mới nhất:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Bước 3: Cập nhật cấu hình Plugin RLS {#step-3-update-rls-plugin-configuration}

Thay thế toàn bộ tùy chọn `skipTables` bằng `excludeTables`:

**Trước (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'migrations', 'audit_trail']  // ❌ Old option
  })
])
```

**Sau (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'migrations', 'audit_trail']  // ✅ New option
  })
])
```

**Chuyển đổi tự động:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Bước 4: Cập nhật Type Import {#step-4-update-type-imports}

Thay thế `DatabaseDialect` bằng `Dialect`:

**Trước (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'
import type { DatabaseDialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: DatabaseDialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Sau (v0.8.0):**
```typescript
import { Dialect } from '@kysera/dialects'
import type { Dialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Hoặc import trực tiếp từ @kysera/core:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Chuyển đổi tự động:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Bước 5: Chạy kiểm tra kiểu (Type Checking) {#step-5-run-type-checking}

Sau khi cập nhật các import và tùy chọn, hãy xác minh không còn lỗi kiểu nào:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Các lỗi kiểu thường gặp:**

1. **Thiếu excludeTables:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Cách sửa:** Thay thế `skipTables` bằng `excludeTables`

2. **Không nhận dạng được kiểu DatabaseDialect:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Cách sửa:** Import `Dialect` để thay thế

### Bước 6: Cập nhật các bài kiểm thử {#step-6-update-tests}

Nếu các bài kiểm thử của bạn có tham chiếu đến API đã lỗi thời, hãy cập nhật chúng:

**Trước (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { DatabaseDialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: DatabaseDialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        skipTables: ['system_logs']  // ❌ Old option
      })
    ])

    // Test code...
  })
})
```

**Sau (v0.8.0):**
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { Dialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: Dialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        excludeTables: ['system_logs']  // ✅ New option
      })
    ])

    // Test code...
  })
})
```

### Bước 7: Chạy toàn bộ bộ kiểm thử {#step-7-run-full-test-suite}

Xác minh tất cả các bài kiểm thử đều vượt qua với v0.8:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Bước 8: Cập nhật tài liệu (Nếu có) {#step-8-update-documentation-if-applicable}

Nếu bạn có duy trì tài liệu nội bộ hoặc ví dụ code:

1. Cập nhật mọi tham chiếu `skipTables` → `excludeTables`
2. Cập nhật mọi tham chiếu `DatabaseDialect` → `Dialect`
3. Cập nhật số phiên bản trong các ví dụ lên v0.8.x

## Ví dụ chuyển đổi hoàn chỉnh {#complete-migration-example}

Dưới đây là ví dụ đầy đủ thể hiện tất cả các thay đổi cùng lúc:

**Trước (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { DatabaseDialect } from '@kysera/dialects'  // ❌ Old type
import type { RLSSchema } from '@kysera/rls'

const dialect: DatabaseDialect = 'postgres'  // ❌ Old type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      skipTables: ['migrations', 'system_logs']  // ❌ Old option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

**Sau (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Dialect } from '@kysera/dialects'  // ✅ New type
import type { RLSSchema } from '@kysera/rls'

const dialect: Dialect = 'postgres'  // ✅ New type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      excludeTables: ['migrations', 'system_logs']  // ✅ New option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

## Tóm tắt các thay đổi không tương thích ngược {#breaking-changes-summary}

Đây là danh sách đầy đủ các thay đổi không tương thích ngược trong v0.8.0:

### @kysera/core {#kyseracore}

| Thay đổi                             | Hành vi trước đây            | Hành vi mới                                          |
| ------------------------------------ | ---------------------------- | ---------------------------------------------------- |
| Mã hóa cursor nội bộ                 | Nạp crypto ngay lập tức      | Nạp lười crypto (không đổi public API)               |
| Subpath cho cursor crypto            | Không khả dụng               | Khả dụng qua `@kysera/core/cursor-crypto`            |

### @kysera/rls {#kyserarls}

| Thay đổi                           | Hành vi trước đây         | Hành vi mới                                       |
| ---------------------------------- | ------------------------- | ------------------------------------------------- |
| Mặc định của `requireContext`      | `false` (nới lỏng)        | `true` (mặc định an toàn)                         |
| Tùy chọn `skipTables`              | Lỗi thời nhưng vẫn dùng được | **Đã loại bỏ** - dùng `excludeTables`          |

### Type Aliases {#type-aliases}

| Kiểu bị loại bỏ     | Thay thế    | Package              |
| ------------------- | ----------- | -------------------- |
| `DatabaseDialect`   | `Dialect`   | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`   | `@kysera/testing`    |

**Lưu ý:** `Dialect` được export từ `@kysera/core` và được re-export bởi `@kysera/dialects` cùng `@kysera/testing` để tiện sử dụng.

## Xử lý sự cố {#troubleshooting}

### Vấn đề: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**Thông báo lỗi đầy đủ:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Nguyên nhân:** Chạy truy vấn không có RLS context sau khi nâng cấp lên v0.8.0 (vốn mặc định `requireContext: true`).

**Giải pháp:**

```typescript
const postRepo = orm.createRepository(createPostRepository)

// Solution 1: Wrap in RLS context (for user operations)
await rlsContext.runAsync(
  { auth: { userId: user.id, tenantId: user.tenantId, roles: user.roles }, timestamp: new Date() },
  async () => {
    await postRepo.findAll()
  }
)

// Solution 2: Use system context (for background jobs)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll()
})

// Solution 3: Opt out of secure defaults (not recommended)
rlsPlugin({
  schema: rlsSchema,
  requireContext: false,
  allowUnfilteredQueries: true
})
```

### Vấn đề: "Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**Thông báo lỗi đầy đủ:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Nguyên nhân:** Đang dùng tùy chọn `skipTables` đã bị loại bỏ.

**Giải pháp:** Thay thế bằng `excludeTables`:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Vấn đề: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**Thông báo lỗi đầy đủ:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Nguyên nhân:** Đang import kiểu `DatabaseDialect` đã bị loại bỏ.

**Giải pháp:** Import `Dialect` để thay thế:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Vấn đề: Build thất bại sau khi nâng cấp {#issue-build-fails-after-upgrade}

**Nguyên nhân:** File định nghĩa kiểu cũ hoặc cache bản build cũ còn sót lại.

**Giải pháp:** Xóa cache và build lại:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```

### Vấn đề: Kiểm thử thất bại sau khi chuyển đổi {#issue-tests-fail-after-migration}

**Nguyên nhân:** Các tiện ích kiểm thử hoặc mock đang sử dụng API đã lỗi thời.

**Giải pháp:** Tìm kiếm các API lỗi thời trong các tệp kiểm thử:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Sau đó cập nhật theo các bước chuyển đổi ở trên.

### Vấn đề: Plugin của bên thứ ba không hoạt động {#issue-third-party-plugins-dont-work}

**Nguyên nhân:** Plugin của bên thứ ba có thể vẫn đang sử dụng các API đã lỗi thời.

**Giải pháp:**
1. Kiểm tra xem plugin đã có phiên bản tương thích với v0.8 chưa
2. Liên hệ tác giả plugin để cập nhật cho v0.8
3. Nếu plugin không còn được bảo trì, hãy cân nhắc fork và tự cập nhật

**Giải pháp tạm thời:**
Giữ nguyên phiên bản v0.7.x cho đến khi các plugin được cập nhật, hoặc chuyển sang sử dụng các plugin chính thức của Kysera.
## Danh sách kiểm tra chuyển đổi {#migration-checklist}

Sử dụng danh sách kiểm tra này để đảm bảo quá trình chuyển đổi được hoàn tất:

- [ ] **Cập nhật package.json** - Toàn bộ các gói Kysera lên ^0.8.0
- [ ] **Xử lý ngữ cảnh RLS** - Đảm bảo tất cả các truy vấn chạy bên trong `rlsContext.runAsync()` hoặc sử dụng `asSystemAsync()` cho các thao tác hệ thống
- [ ] **Thay thế skipTables** - Tất cả các vị trí sử dụng được thay thế bằng `excludeTables`
- [ ] **Thay thế DatabaseDialect** - Tất cả các vị trí sử dụng được thay thế bằng `Dialect`
- [ ] **Cập nhật import** - Import `Dialect` từ đúng gói
- [ ] **Chạy kiểm tra kiểu (typecheck)** - Không có lỗi TypeScript
- [ ] **Cập nhật các bài kiểm thử** - Tất cả các tệp kiểm thử đã được chuyển đổi (kiểm tra RLSContextError trong các bài kiểm thử)
- [ ] **Chạy bộ kiểm thử** - Tất cả các bài kiểm thử đều đạt
- [ ] **Cập nhật tài liệu** - Tài liệu nội bộ đã được cập nhật (nếu có)
- [ ] **Xem lại nhật ký thay đổi (changelog)** - Kiểm tra mọi thay đổi riêng của từng gói

## Script chuyển đổi tự động {#automated-migration-script}

Sử dụng bash script này để tự động hóa phần lớn quá trình chuyển đổi:

```bash
#!/bin/bash

# kysera-v08-migrate.sh - Automated migration to v0.8.0

echo "🔄 Migrating to Kysera v0.8.0..."

# 1. Replace skipTables with excludeTables
echo "📝 Replacing skipTables with excludeTables..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +

# 2. Replace DatabaseDialect with Dialect
echo "📝 Replacing DatabaseDialect with Dialect..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +

# 3. Update package.json
echo "📦 Updating dependencies..."
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5

# 4. Clear cache and rebuild
echo "🧹 Clearing cache..."
turbo daemon clean
rm -rf node_modules/.cache

# 5. Run type checking
echo "🔍 Running type check..."
pnpm typecheck

# 6. Run tests
echo "🧪 Running tests..."
pnpm test

echo "✅ Migration complete!"
echo ""
echo "⚠️  Please review the changes and verify all tests pass."
echo "📚 See migration guide: https://kysera.dev/docs/guides/migration-v08"
```

**Cách sử dụng:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Lưu ý:** Luôn xem lại các thay đổi tự động trước khi commit!

## Các bước tiếp theo {#next-steps}

Sau khi chuyển đổi thành công sang v0.8:

1. **Xem lại nhật ký thay đổi:** [Ghi chú phát hành v0.8.0](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **Cập nhật CI/CD:** Đảm bảo các pipeline triển khai sử dụng v0.8.x
3. **Theo dõi sự cố:** Chú ý các trường hợp biên trong môi trường production
4. **Lên kế hoạch nâng cấp tiếp theo:** v0.9 đã có sẵn — xem [Hướng dẫn chuyển đổi v0.8 → v0.9](/vi/docs/guides/migration-v09)

## Nhận trợ giúp {#getting-help}

Nếu bạn gặp sự cố trong quá trình chuyển đổi:

- **Tài liệu:** Xem [Tài liệu tham khảo API](/vi/docs/api/overview)
- **GitHub Issues:** [Báo lỗi hoặc đặt câu hỏi](https://github.com/kysera-dev/kysera/issues)

## Xem thêm {#see-also}

- [Hướng dẫn chuyển đổi v0.6 → v0.7](/vi/docs/guides/migration-v07) - Hướng dẫn chuyển đổi phiên bản trước
- [Plugin RLS](/vi/docs/plugins/rls) - Tài liệu về Bảo mật cấp hàng (Row-Level Security)
- [API Dialects](/vi/docs/api/dialects) - Hỗ trợ dialect cơ sở dữ liệu
- [Hướng dẫn kiểm thử](/vi/docs/guides/testing) - Các phương pháp kiểm thử tốt nhất
- [Các phương pháp hay nhất](/vi/docs/guides/best-practices) - Các mẫu thiết kế cho môi trường production
- [Nhật ký thay đổi](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - Toàn bộ nhật ký thay đổi
