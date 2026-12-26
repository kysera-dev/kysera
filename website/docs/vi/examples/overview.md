---
title: "Tổng quan về các ví dụ"
description: "Các ứng dụng ví dụ sẵn sàng cho môi trường production"
slug: "/vi/docs/examples/overview"
locale: "vi"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Ví dụ {#examples}

Các ứng dụng ví dụ sẵn sàng cho môi trường production minh họa các mẫu thiết kế của Kysera.

:::info{title="Tài liệu so với Mã nguồn"}
Tài liệu này trình bày **các mẫu thiết kế được khuyến nghị cho môi trường production** sử dụng đầy đủ API của Kysera bao gồm cả các plugin. Các ứng dụng ví dụ thực tế trong `/examples/` là **các bản minh họa rút gọn** và có thể không sử dụng toàn bộ các tính năng được nêu tại đây. Hãy sử dụng tài liệu này làm hướng dẫn khi xây dựng ứng dụng production.
:::

## Các ví dụ hiện có {#available-examples}

### [Ứng dụng Blog](/vi/docs/examples/blog-app) {#blog-application}

Ví dụ nền tảng minh họa các tính năng cốt lõi của Kysera.

**Tính năng:**

- Mẫu thiết kế Repository kết hợp xác thực dữ liệu bằng Zod
- Xóa mềm (soft delete) kèm khả năng khôi phục
- Phân trang (offset và cursor)
- Tích hợp kiểm tra tình trạng hệ thống (health checks)
- Quản lý giao dịch (transaction)

**Phù hợp nhất cho:** Làm quen với các khái niệm cơ bản, ứng dụng CRUD đơn giản.

### [Ứng dụng Thương mại điện tử](/vi/docs/examples/e-commerce) {#e-commerce-application}

Các mẫu thiết kế nâng cao dành cho hệ thống thương mại điện tử ở môi trường production.

**Tính năng:**

- Các giao dịch ACID phức tạp
- Quản lý tồn kho kèm cơ chế khóa (locking)
- Các thao tác với giỏ hàng
- Vòng đời đơn hàng (máy trạng thái - state machine)
- Xác thực số lượng tồn kho

**Phù hợp nhất cho:** Hiểu về giao dịch, logic nghiệp vụ phức tạp.

### [SaaS đa khách hàng (Multi-Tenant)](/vi/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Các mẫu thiết kế kiến trúc đa khách hàng cho doanh nghiệp.

**Tính năng:**

- Cô lập dữ liệu theo tenant (cột phân biệt - discriminator column)
- Tự động lọc dữ liệu theo tenant
- Ngữ cảnh theo phạm vi yêu cầu (request-scoped context)
- Bảo vệ chống truy cập chéo giữa các tenant
- Ghi nhật ký kiểm toán riêng cho từng tenant

**Phù hợp nhất cho:** Ứng dụng SaaS, hệ thống doanh nghiệp.

## Lộ trình học tập {#learning-path}

1. **Bắt đầu với Blog App** - Học mẫu thiết kế repository, xác thực dữ liệu và CRUD cơ bản
2. **Chuyển sang E-Commerce** - Hiểu về giao dịch, máy trạng thái và cơ chế khóa
3. **Khám phá Multi-Tenant** - Làm chủ việc cô lập tenant, RLS và quản lý ngữ cảnh

## Các mẫu thiết kế phổ biến {#common-patterns}

### Repository Factory {#repository-factory}

Tất cả các ví dụ đều sử dụng mẫu thiết kế repository factory viết tay:

```typescript example
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'
import { z } from 'zod'

// Validation schemas
export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Repository factory function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number) {
      // ... implementation
    },
    async create(input: unknown) {
      const validated = CreateUserSchema.parse(input)
      // ... implementation
    }
    // ... other methods
  }
}
```

### Sử dụng giao dịch (Transaction) {#transaction-usage}

```typescript
await db.transaction().execute(async trx => {
  // Create repositories with transaction executor
  const userRepo = createUserRepository(trx)
  const postRepo = createPostRepository(trx)

  const user = await userRepo.create({
    email: 'user@example.com',
    name: 'John Doe'
  })

  await postRepo.create({
    user_id: user.id,
    title: 'My First Post',
    content: 'Hello World'
  })

  // Both succeed or both fail
})
```

### Chiến lược xác thực dữ liệu {#validation-strategy}

```typescript standalone
import { z } from 'zod'
import type { Generated, Selectable } from 'kysely'

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
type Input = z.infer<typeof CreateUserSchema>
type UsersTable = Input & { id: Generated<number>; created_at: Generated<Date> }
type User = Input & { id: number; createdAt: Date }

// Row mapper for domain types
const mapUserRow = (row: Selectable<UsersTable>): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  createdAt: row.created_at
})
```

## Chạy các ví dụ {#running-examples}

```bash
# Clone repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera

# Install dependencies
pnpm install

# Navigate to example
cd examples/blog-app

# Set up database
createdb blog_example
cp .env.example .env

# Run migrations
pnpm migrate

# Start example
pnpm dev
```
