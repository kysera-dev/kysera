---
title: "Ứng dụng Blog"
description: "Ví dụ CRUD cơ bản với Kysera"
slug: "/vi/docs/examples/blog-app"
locale: "vi"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# Ứng dụng Blog {#blog-application}

Một ví dụ nền tảng minh họa các mẫu thiết kế cốt lõi của Kysera cho một nền tảng blog.

## Tính năng {#features}

- Mẫu Repository với xác thực dữ liệu bằng Zod
- Xóa mềm (soft delete) kèm khả năng khôi phục
- Phân trang (dạng offset và cursor-based)
- Tích hợp kiểm tra tình trạng hệ thống (health checks)
- Quản lý giao dịch (transaction)
- Xử lý lỗi

## Lược đồ cơ sở dữ liệu {#database-schema}

Ứng dụng blog-app sử dụng các kiểu TypeScript để định nghĩa lược đồ (không dùng các câu lệnh SQL CREATE TABLE):

```typescript
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    published: boolean // Note: boolean, not status enum
    created_at: Generated<Date>
    updated_at: Date | null
    deleted_at: Date | null
  }
  comments: {
    id: Generated<number>
    post_id: number
    user_id: number
    content: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

## Kết nối cơ sở dữ liệu {#database-connection}

Ví dụ sử dụng `@kysera/infra` và `@kysera/debug` để thiết lập cơ sở dữ liệu sẵn sàng cho môi trường production:

```typescript example
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { gracefulShutdown, createMetricsPool } from '@kysera/infra'
import { withDebug } from '@kysera/debug'
import type { Database } from './schema.js'

// Create base pool
const basePool = new Pool({
  connectionString: process.env['DATABASE_URL'] || 'postgresql://localhost/blog_example',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})

// Wrap pool with metrics (for health checks)
export const pool = createMetricsPool(basePool)

// Create Kysely instance
const baseDb = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: basePool }),
  log: process.env['NODE_ENV'] === 'development' ? ['query', 'error'] : ['error']
})

// Add debug wrapper in development
export const db = withDebug(baseDb, {
  logQuery: process.env['NODE_ENV'] === 'development',
  logParams: false,
  slowQueryThreshold: 100,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms):`, sql)
  }
})
```

### Giải pháp thay thế: Dùng Plugin {#alternative-with-plugins}

Để tự động lọc xóa mềm và sử dụng các tính năng plugin khác:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
export const executor = await createExecutor(db, [softDeletePlugin()])

// Use executor instead of db in repositories
const userRepo = createUserRepository(executor)

// Queries automatically filter deleted records
const users = await userRepo.findAll() // WHERE deleted_at IS NULL applied automatically
```

## Triển khai Repository {#repository-implementation}

Ví dụ này minh họa các **repository tự viết (hand-rolled)** với các truy vấn Kysely tường minh. Ví dụ trình bày cách lọc xóa mềm thủ công, nhưng bạn cũng có thể dùng plugin để lọc tự động (xem Mẫu thay thế bên dưới):

### User Repository {#user-repository}

```typescript example
import type { Selectable } from 'kysely'
import { z } from 'zod'
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'

// Domain types
export type User = Selectable<UsersTable>

// Validation schemas
export const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  created_at: z.date(),
  deleted_at: z.date().nullable()
})

export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Mapper function
function mapUserRow(row: Selectable<UsersTable>): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    created_at: row.created_at,
    deleted_at: row.deleted_at
  }
}

// Repository function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('deleted_at', 'is', null) // Manual soft-delete filtering
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .where('deleted_at', 'is', null)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          deleted_at: null
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set(validated)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

### Mẫu thay thế: Dùng Plugin {#alternative-pattern-with-plugins}

Để tự động lọc xóa mềm bằng `@kysera/executor`:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Executor } from '@kysera/core'
import { z } from 'zod'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository function (no manual deleted_at filtering needed)
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        // No manual deleted_at filter needed!
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        // No manual deleted_at filter needed!
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    // Soft delete and restore still implemented manually
    // (plugin only provides filtering, not extension methods)
    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

**Lợi ích chính:**

- Tự động lọc `deleted_at IS NULL` trên mọi truy vấn SELECT
- Không lo quên điều kiện lọc trong các truy vấn mới
- Hành vi nhất quán trên tất cả các truy vấn
- Vẫn có thể truy cập db thô qua `getRawDb(executor)` cho các truy vấn nội bộ

## Cách sử dụng CLI {#cli-usage}

Ứng dụng blog-app là một **bản minh họa dạng CLI**. Biến thể chạy độc lập này sử dụng repository kèm plugin xóa mềm. Truyền instance cơ sở dữ liệu riêng của CLI vào hàm `main`. Hàm này sẽ đóng instance đó khi kết thúc.

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { paginate } from '@kysera/core'
import { checkDatabaseHealth } from '@kysera/infra'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}

async function main(db: Kysely<Database>, pool?: Parameters<typeof checkDatabaseHealth>[1]) {
  try {
    const health = await checkDatabaseHealth(db, pool)
    console.log('Database health:', health)
    const orm = await createORM(db, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<Awaited<ReturnType<typeof base.create>>>

    const user = await users.create({ email: 'john@example.com', name: 'John Doe' })
    const found = await db.selectFrom('users').selectAll()
      .where('email', '=', user.email).where('deleted_at', 'is', null).executeTakeFirstOrThrow()
    console.log('Updated:', await users.update(found.id, { name: 'John Updated' }))

    const query = db.selectFrom('users').selectAll().where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc').orderBy('id', 'desc')
    console.log('Page:', await paginate(query, { page: 1, limit: 10 }))

    await users.softDelete(found.id)
    console.log('After soft delete:', await users.findById(found.id)) // null
    await users.restore(found.id)
    console.log('After restore:', await users.findById(found.id))
  } finally {
    await db.destroy()
  }
}
```

## Các mẫu thiết kế chính được minh họa {#key-patterns-demonstrated}

1. **Repository tự viết (Hand-rolled repositories)** - Truy vấn Kysely trực tiếp không qua lớp trừu tượng bọc ngoài
2. **Mẫu Factory** - `createUserRepository(executor)` giúp dễ dàng tiêm phụ thuộc (dependency injection)
3. **Xóa mềm thủ công** - Lọc `deleted_at` tường minh trong các truy vấn
4. **Xác thực bằng Zod** - Xác thực đầu vào/đầu ra an toàn kiểu với `.parse()`
5. **Hàm Mapper** - Tách biệt việc ánh xạ dữ liệu từ các hàng trong cơ sở dữ liệu sang kiểu dữ liệu miền (domain types)
6. **Xác thực theo môi trường** - Chỉ xác thực kết quả từ cơ sở dữ liệu ở môi trường phát triển (development)
7. **Phân trang** - Phân trang dạng offset tích hợp sẵn với `paginate()` từ `@kysera/core`
8. **Kiểm tra tình trạng hệ thống (Health checks)** - Giám sát sẵn sàng cho production với `checkDatabaseHealth()` từ `@kysera/infra`
9. **Công cụ gỡ lỗi (Debug instrumentation)** - Ghi log truy vấn và theo dõi hiệu năng với `@kysera/debug`
10. **Tắt hệ thống an toàn (Graceful shutdown)** - Dọn dẹp kết nối đúng cách với `@kysera/infra`

## Chạy ví dụ {#running-the-example}

Ứng dụng đầy đủ có thể chạy trực tiếp nằm trong repository tại
[examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app).

```bash
# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb blog_example
export DATABASE_URL="postgresql://localhost/blog_example"

# Create tables
pnpm migrate

# Build the example
pnpm build

# Run the CLI demonstration
pnpm start
```

Ví dụ sẽ thực hiện:

1. Kiểm tra tình trạng cơ sở dữ liệu
2. Tạo một người dùng
3. Tìm người dùng theo email
4. Cập nhật thông tin người dùng
5. Liệt kê danh sách người dùng có phân trang
6. Xóa mềm và khôi phục người dùng

## Cấu trúc dự án {#project-structure}

```text
blog-app/
├── src/
│   ├── db/
│   │   ├── connection.ts    # Database connection with metrics
│   │   ├── schema.ts        # TypeScript schema definitions
│   │   ├── migrations.ts    # Migration functions
│   │   └── migrate.ts       # Migration runner
│   ├── repositories/
│   │   └── user.repository.ts  # User repository implementation
│   └── index.ts             # Main CLI runner
├── package.json
└── tsconfig.json
```

## Điểm khác biệt so với các ORM truyền thống là gì? {#whats-different-from-traditional-orms}

Kysera không phải là một ORM truyền thống. Khác với các ORM có ánh xạ thực thể (entity mapping), Unit of Work, và Identity Map, Kysera cung cấp:

- **Không có cơ chế ngầm (No magic)** - Truy vấn Kysely tường minh, không có các phương thức tự động sinh
- **An toàn kiểu (Type-safe)** - Suy luận kiểu TypeScript đầy đủ không cần decorator
- **Kiểm soát thủ công** - Bạn viết câu truy vấn, Kysera cung cấp các tiện ích hỗ trợ
- **Gọn nhẹ** - Không có chi phí phụ trội khi chạy (runtime overhead), chỉ có các hàm hỗ trợ an toàn kiểu
- **Linh hoạt** - Dùng nhiều hay ít tùy theo nhu cầu của bạn
