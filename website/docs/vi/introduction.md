---
title: "Giới thiệu"
description: "Repository an toàn kiểu dữ liệu, truy vấn hàm và plugin cho Kysely"
slug: "/vi/docs/introduction"
locale: "vi"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Sử dụng repository cho các thao tác ghi có kiểm tra tính hợp lệ và truy vấn hàm cho các thao tác đọc, cùng chia sẻ một Kysely executor duy nhất.

## Kysera là gì? {#what-is-kysera}

Kysera được xây dựng trên nền tảng [Kysely](https://kysely.dev). Bạn định nghĩa các kiểu bảng và chọn những repository, truy vấn và plugin muốn sử dụng. Kysera giao quyền theo dõi thực thể (entity tracking), tải lười (lazy loading) và ranh giới transaction lại cho ứng dụng.

- **Lớp thực thi hợp nhất (Unified Execution Layer)** (`@kysera/executor`) - Nền tảng cho việc chặn xử lý (interception) bằng plugin trên mọi mẫu truy vấn
- **Mô hình Repository** với thiết kế độc lập thư viện kiểm tra dữ liệu (Zod, Valibot, TypeBox, hoặc thuần túy)
- **DAL hàm (Functional DAL)** cho các truy vấn suy luận kiểu và transaction truyền theo ngữ cảnh
- **Hệ thống Plugin** với bộ chặn truy vấn dùng chung và các phần mở rộng riêng cho repository như xóa mềm (soft delete), nhật ký kiểm toán (audit), dấu thời gian (timestamps) và RLS
- **Tiện ích hạ tầng** (kiểm tra sức khỏe, thử lại, ngắt mạch) dưới dạng các gói tùy chọn cài thêm
- **Không phụ thuộc bên ngoài** trong các gói cốt lõi
- **Hỗ trợ TypeScript đầy đủ** với chế độ strict mode
- **Tương thích đa runtime** - Node.js >=22.0.0, Bun >=1.0.0, Deno (thử nghiệm)

## Triết lý thiết kế {#philosophy}

> "Bắt đầu tối giản, mở rộng khi cần, giữ sự minh bạch."

### Nguyên tắc cốt lõi {#core-principles}

1. **Cốt lõi tối giản, mọi thứ đều tùy chọn**
   - Phần cốt lõi chỉ chứa các tiện ích thiết yếu (~8KB): lỗi, phân trang, kiểu dữ liệu, logger
   - Hạ tầng (health, retry, shutdown) là một gói tùy chọn tách biệt
   - Mô hình Repository là tùy chọn
   - Tất cả tính năng đều là plugin tùy chọn
   - Kiến trúc ESM hỗ trợ tree-shaking

2. **Tường minh hơn ngầm định**
   - Mọi thao tác đều có thể truy vết
   - Không truyền ngữ cảnh ẩn
   - Ranh giới transaction rõ ràng
   - Không có hành vi tự động ngầm

3. **Thiết kế độc lập với thư viện validation**
   - Dùng bất kỳ thư viện kiểm tra dữ liệu nào: Zod, Valibot, TypeBox, hoặc không dùng
   - Interface adapter `ValidationSchema` giúp độc lập khỏi thư viện cụ thể
   - Tương thích ngược với các schema Zod hiện có

4. **Cách tiếp cận API kép**
   - **Mô hình Repository**: Các thao tác CRUD có kiểm tra dữ liệu cho nhu cầu truy cập có cấu trúc
   - **DAL hàm**: Các truy vấn suy luận kiểu kèm truyền ngữ cảnh cho các thao tác phức tạp

5. **Thiết kế ưu tiên môi trường Production**
   - Kiểm tra sức khỏe qua `@kysera/infra` (tùy chọn)
   - Hỗ trợ tắt ứng dụng êm đẹp (graceful shutdown)
   - Logic ngắt mạch (circuit breaker) và thử lại (retry)
   - Xử lý lỗi toàn diện

## Tổng quan các gói {#package-overview}

### Các gói cốt lõi {#core-packages}

| Gói | Mô tả | Kích thước |
| --- | --- | --- |
| [@kysera/core](/vi/docs/api/core) | Xử lý lỗi, phân trang, kiểu dữ liệu, logger | ~8KB |
| [@kysera/executor](/vi/docs/api/executor) | Lớp thực thi hợp nhất (nền tảng plugin) | ~9KB |
| [@kysera/repository](/vi/docs/api/repository) | Mô hình Repository với các adapter validation | ~22KB |
| [@kysera/dal](/vi/docs/api/dal) | Lớp truy cập dữ liệu dạng hàm (Functional DAL) | ~4KB |

### Các gói hạ tầng (Tùy chọn) {#infrastructure-packages-opt-in}

| Gói | Mô tả | Kích thước |
| --- | --- | --- |
| [@kysera/dialects](/vi/docs/api/dialects) | Adapter cơ sở dữ liệu và nội quan schema | ~22KB |
| [@kysera/infra](/vi/docs/api/infra) | Kiểm tra sức khỏe, thử lại, ngắt mạch, tắt êm đẹp | ~12KB |
| [@kysera/debug](/vi/docs/api/debug) | Ghi nhật ký truy vấn, đo hiệu năng, định dạng SQL | ~5KB |
| [@kysera/testing](/vi/docs/api/testing) | Tiện ích kiểm thử (rollback transaction, factory) | ~6KB |
| [@kysera/migrations](/vi/docs/api/migrations) | Hệ thống migration hỗ trợ chạy thử (dry-run) | ~14KB |

### Các plugin {#plugins}

| Gói | Mô tả | Kích thước |
| --- | --- | --- |
| [@kysera/soft-delete](/vi/docs/plugins/soft-delete) | Plugin xóa mềm (soft delete) | ~4KB |
| [@kysera/audit](/vi/docs/plugins/audit) | Plugin ghi nhật ký kiểm toán | ~11KB |
| [@kysera/timestamps](/vi/docs/plugins/timestamps) | Plugin tự động cập nhật dấu thời gian | ~4KB |
| [@kysera/rls](/vi/docs/plugins/rls) | Plugin bảo mật cấp dòng (Row-level security) | ~53KB |

## Kiến trúc {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## Ví dụ nhanh {#quick-example}

### Mô hình Repository với Plugin {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### DAL hàm với Plugin {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## Yêu cầu hệ thống {#requirements}

- **Runtime**: Node.js >=22.0.0, Bun >=1.0.0, hoặc Deno (thử nghiệm)
- **TypeScript**: ^6.0.3 (khuyến nghị để suy luận kiểu tốt nhất)
- **Kysely**: >=0.29.0 (peer dependency)
- **Kiểm tra dữ liệu ở Repository** là tùy chọn. Có thể dùng Zod ^4.3.6, Valibot, TypeBox, hoặc một adapter tùy chỉnh. `@kysera/migrations` yêu cầu Zod ^4.3.6.
- **Hệ thống Module**: Chỉ hỗ trợ ESM (không hỗ trợ CommonJS)

## Cơ sở dữ liệu được hỗ trợ {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Bước tiếp theo {#next-steps}

- [Bắt đầu nhanh](/vi/docs/getting-started) - Hướng dẫn thiết lập nhanh trong 5 phút
- [Khái niệm cốt lõi](/vi/docs/core-concepts/overview) - Hiểu rõ kiến trúc hệ thống
- [Tài liệu API](/vi/docs/api/overview) - Duyệt qua toàn bộ các gói
- [CLI](/vi/docs/cli/overview) - Khởi tạo dự án và chạy migration
