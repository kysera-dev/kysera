---
symbols:
  - ALL_OPERATORS
  - ARRAY_OPERATORS
  - ApplyPluginsFunction
  - ArrayOperators
  - COMPARISON_OPERATORS
  - ColumnValidationOptions
  - ComparisonOperators
  - FieldOperators
  - LOGICAL_OPERATORS
  - NULL_OPERATORS
  - NullOperators
  - PluginOrm
  - RANGE_OPERATORS
  - RangeOperator
  - RepositoriesFromFactory
  - RepositoryFactoryMap
  - STRING_OPERATORS
  - SortSpec
  - StatusTransitionOptions
  - StringOperators
  - TableOperationsOptions
  - UpsertOptions
  - ValidationError
  - ValidationIssue
  - ValidationResult
  - applyCondition
  - applyWhereClause
  - createBaseRepository
  - createTableOperations
  - extractColumns
  - getAllowedColumnsFromPkConfig
  - hasOperators
  - isLogicalOperator
  - isOperatorObject
  - isValidOperator
  - normalizeSchema
  - validateColumnNames
  - validateConditions
  - validateOperators
title: "@kysera/repository"
description: "Tài liệu tham khảo API cho gói mẫu repository"
slug: "/vi/docs/api/repository"
locale: "vi"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Triển khai mẫu repository an toàn kiểu (type-safe) với thiết kế không phụ thuộc vào thư viện xác thực. Hỗ trợ Zod, Valibot, TypeBox hoặc xác thực TypeScript thuần.

## Cài đặt {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Tổng quan {#overview}

**Dependencies:** @kysera/executor, @kysera/dal, @kysera/core
**Peer Dependencies:** kysely >=0.29.0, zod ^4.3.6 (tùy chọn)

:::tip{title="Tầng thực thi thống nhất"}
`@kysera/repository` sử dụng `@kysera/executor` ở bên dưới để quản lý plugin. Các plugin hoạt động thông qua cơ chế chặn truy vấn (`interceptQuery`) và mở rộng repository (`extendRepository`). Query interceptor áp dụng cho cả hai mẫu Repository và DAL. Phần mở rộng repository chỉ hoạt động với mẫu Repository.
:::

## Các thành phần xuất cốt lõi {#core-exports}

```typescript
// Factory functions
export { createRepositoryFactory } from './repository'
export { createRepositoriesFactory } from './helpers'
export { createSimpleRepository } from './repository'
export type { Executor, RepositoryFactoryMap, RepositoriesFromFactory } from './helpers'

// Repository manager with plugins
export { createORM, withPlugins } from './plugin'
export type { PluginOrm, ApplyPluginsFunction } from './plugin'

// Validation
export { getValidationMode, shouldValidate, createValidator, safeParse } from './validation'

// Validation adapters
export {
  zodAdapter,
  valibotAdapter,
  typeboxAdapter,
  nativeAdapter,
  customAdapter,
  normalizeSchema,
  isValidationSchema
} from './validation-adapter'
export type {
  ValidationSchema,
  ValidationError,
  ValidationIssue,
  ValidationResult
} from './validation-adapter'

// Base repository
export { createBaseRepository } from './base-repository'
export type { BaseRepository, RepositoryConfig, TableOperations } from './base-repository'

// Table operations
export { createTableOperations } from './table-operations'
export type { TableOperationsOptions } from './table-operations'

// Query operators
export {
  isOperatorObject,
  isValidOperator,
  isLogicalOperator,
  hasOperators,
  validateOperators,
  extractColumns,
  applyCondition,
  applyWhereClause,
  InvalidOperatorError,
  InvalidOperatorValueError,
  ALL_OPERATORS,
  COMPARISON_OPERATORS,
  ARRAY_OPERATORS,
  STRING_OPERATORS,
  NULL_OPERATORS,
  RANGE_OPERATORS,
  LOGICAL_OPERATORS
} from './operators'
export type {
  FindOptions,
  FindResult,
  WhereClause,
  SortSpec,
  OperatorKey,
  ComparisonOperators,
  ArrayOperators,
  StringOperators,
  NullOperators,
  RangeOperator,
  FieldOperators,
  ConditionValue
} from './operators'

// Context-aware repository
export { ContextAwareRepository } from './context-aware'

// Upsert helpers
export { upsert, upsertMany, atomicStatusTransition } from './upsert'
export type { UpsertOptions, StatusTransitionOptions } from './upsert'

// Primary key & column-safety utilities
export { extractPrimaryKey } from './primary-key-utils'
export {
  assertValidIdentifier,
  validateColumnNames,
  validateConditions,
  getAllowedColumnsFromPkConfig
} from './column-validation'
export type { ColumnValidationOptions } from './column-validation'

// Re-export executor types
export type { Plugin, QueryBuilderContext } from '@kysera/executor'
export { PluginValidationError, validatePlugins, resolvePluginOrder } from '@kysera/executor'

// Types AND runtime primary-key helpers (normalizePrimaryKeyConfig,
// isCompositeKey, getPrimaryKeyColumns, normalizePrimaryKeyInput, isValidRow)
export * from './types'
```

:::note{title="Lỗi toán tử"}
`InvalidOperatorError` được ném ra đối với tên toán tử không hợp lệ (ví dụ: `$regex`),
trong khi `InvalidOperatorValueError` được ném ra khi một toán tử hợp lệ nhận giá trị
sai định dạng (`$in` không phải mảng, `$between` không phải tuple gồm hai phần tử,
toán tử chuỗi nhận giá trị không phải chuỗi, `$isNull` nhận giá trị không phải boolean).
Cả hai đều báo lỗi rõ ràng thay vì âm thầm bỏ qua bộ lọc, vốn sẽ trả về
toàn bộ bảng. Xem [Toán tử truy vấn](/vi/docs/api/repository/operators#error-handling).
:::

| Thành phần xuất | Mục đích |
| --- | --- |
| `normalizeSchema` | Chuẩn hóa mọi đối tượng giống schema thành ValidationSchema. |
| `ValidationIssue` | Chi tiết lỗi xác thực |
| `isOperatorObject` | Kiểm tra xem giá trị có phải là đối tượng toán tử (có khóa bắt đầu bằng `$`) hay không |
| `isValidOperator` | Kiểm tra xem khóa có phải là toán tử hợp lệ hay không |
| `isLogicalOperator` | Kiểm tra xem khóa có phải là toán tử logic (`$or`, `$and`) hay không |
| `hasOperators` | Kiểm tra xem mệnh đề `where` có sử dụng bất kỳ toán tử nào không (so với phép so sánh bằng đơn giản) |
| `validateOperators` | Xác thực tất cả các toán tử trong mệnh đề `where` |
| `extractColumns` | Trích xuất tên cột từ mệnh đề `where` (để xác thực) |
| `applyCondition` | Phân tích giá trị điều kiện và áp dụng vào query builder |
| `applyWhereClause` | Áp dụng mệnh đề `where` (có hỗ trợ `$or`/`$and`) vào expression builder |
| `ALL_OPERATORS` | Tất cả các toán tử hợp lệ (để xác thực) |
| `COMPARISON_OPERATORS` | Tất cả các toán tử so sánh được hỗ trợ |
| `ARRAY_OPERATORS` | Tất cả các toán tử mảng được hỗ trợ |
| `STRING_OPERATORS` | Tất cả các toán tử chuỗi được hỗ trợ |
| `NULL_OPERATORS` | Tất cả các toán tử kiểm tra null được hỗ trợ |
| `RANGE_OPERATORS` | Toán tử khoảng giá trị |
| `LOGICAL_OPERATORS` | Các toán tử logic |
| `SortSpec` | Đặc tả sắp xếp đơn lẻ |
| `ComparisonOperators` | Các toán tử so sánh cho giá trị số và giá trị có thể so sánh được |
| `ArrayOperators` | Các toán tử mảng cho truy vấn IN/NOT IN |
| `StringOperators` | Các toán tử mẫu chuỗi |
| `NullOperators` | Các toán tử kiểm tra null |
| `RangeOperator` | Toán tử khoảng giá trị cho truy vấn BETWEEN |
| `FieldOperators` | Tất cả các toán tử kết hợp cho giá trị của một trường |

## createRepositoryFactory {#createrepositoryfactory}

Tạo một repository factory có kiểu dữ liệu đầy đủ, cung cấp các phương thức để tạo từng repository riêng lẻ.

<!-- doc-snippet: skip -->
```typescript
function createRepositoryFactory<DB>(executor: Executor<DB>): {
  executor: Executor<DB>
  create<TableName extends keyof DB & string, Entity, PK = number>(
    config: RepositoryConfig<DB[TableName], Entity> & { tableName: TableName }
  ): Repository<Entity, DB, PK>
}

// Executor accepts a Kysely instance, a Transaction, or a plugin-aware
// KyseraExecutor from @kysera/executor (alias of AnyExecutor from @kysera/core)
type Executor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

### RepositoryConfig {#repositoryconfig}

```typescript
interface RepositoryConfig<Table, Entity> {
  tableName: string // factory.create() narrows this to keyof DB & string
  /**
   * PostgreSQL schema for this repository.
   * When set, all queries are scoped to this schema.
   * @example 'auth', 'admin', 'tenant_123'
   */
  schema?: string
  primaryKey?: PrimaryKeyColumn // Default: 'id'
  primaryKeyType?: PrimaryKeyTypeHint // Default: 'number'
  /**
   * Database dialect configuration.
   * Recommended for production to avoid relying on Kysely internals.
   * @deprecated Wrapper kept for backwards compatibility — see note below
   */
  dialect?: DialectConfig
  mapRow: (row: Selectable<Table>) => Entity
  schemas: {
    entity?: ValidationSchema<Entity> // Optional result validation
    create: ValidationSchema // Required input validation
    update?: ValidationSchema // Optional update validation (uses create.partial() if omitted)
  }
  validateDbResults?: boolean // Default: NODE_ENV === 'development'
  validationStrategy?: 'none' | 'strict' // Default: 'strict'
  logger?: KyseraLogger // Warnings and diagnostics. Default: silentLogger
}

// Primary key types
type PrimaryKeyColumn = string | string[] // Single: 'id', Composite: ['tenant_id', 'user_id']
type PrimaryKeyTypeHint = 'number' | 'string' | 'uuid'

// Dialect configuration
interface DialectConfig {
  dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // = Dialect from @kysera/core
}
```

:::note{title="DialectConfig đã lỗi thời"}
`DialectConfig` là lớp bao (wrapper) cũ cho union `Dialect` và được giữ lại để
đảm bảo tương thích ngược. Đối với mã nguồn mới, hãy import `Dialect` từ `@kysera/core`
khi bạn cần chính kiểu dialect đó.
:::

**Tùy chọn Schema:**

Tùy chọn `schema` bật hỗ trợ schema của PostgreSQL cho các ứng dụng đa thuê bao (multi-tenant) hoặc tách biệt theo miền (domain):

```typescript standalone
import { getTenantSchemaName } from '@kysera/dialects'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

// Resolve tenantId from the authenticated request.
function createUserRepositories(db: Kysely<Database>, tenantId: string) {
  const factory = createRepositoryFactory(db)
  const inSchema = (schema: string) => factory.create({
    tableName: 'users',
    schema,
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return { tenant: inSchema(getTenantSchemaName(tenantId)), auth: inSchema('auth') }
}
```

### Ví dụ với Zod {#example-with-zod}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1)
})

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(CreateUserSchema)
    // update automatically uses CreateUserSchema.partial()
  }
})
```

### Ví dụ với Native Adapter (Không xác thực) {#example-with-native-adapter-no-validation}

```typescript
import { createRepositoryFactory, nativeAdapter } from '@kysera/repository'

interface CreateUserInput {
  email: string
  name: string
}

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: nativeAdapter<CreateUserInput>(),
    update: nativeAdapter<Partial<CreateUserInput>>()
  },
  validateDbResults: false
})
```

## Các phương thức của Repository {#repository-methods}

Tất cả các phương thức của repository đều an toàn kiểu và tích hợp với thư viện xác thực bạn đã cấu hình (Zod, Valibot, TypeBox hoặc TypeScript thuần).

### Các thao tác trên một bản ghi {#single-record-operations}

<!-- doc-snippet: skip -->
```typescript
// Find by ID
async findById(id: PK): Promise<Entity | null>

// Create - validates input with create schema
async create(input: unknown): Promise<Entity>

// Update - validates input with update schema (or create.partial())
async update(id: PK, input: unknown): Promise<Entity>

// Delete - always a hard DELETE. The soft-delete plugin never converts this
// method; it adds separate softDelete()/restore()/hardDelete() methods instead.
async delete(id: PK): Promise<boolean>
```

**Tích hợp xác thực:**

Các phương thức `create` và `update` tự động xác thực dữ liệu đầu vào bằng các schema bạn đã cấu hình:

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  age: z.number().min(18)
})

const factory = createRepositoryFactory(db)
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: zodAdapter(CreateUserSchema)
    // update automatically uses CreateUserSchema.partial()
  }
})

// ✅ Valid input - passes validation
const user = await userRepo.create({
  email: 'alice@example.com',
  name: 'Alice',
  age: 25
})

// ❌ Invalid input - throws validation error
await userRepo.create({
  email: 'not-an-email',
  name: '',
  age: 15
})
// ValidationError: email must be valid email, name must not be empty, age must be >= 18

// Update validation (all fields optional by default)
await userRepo.update(user.id, {
  name: 'Alice Updated' // Only updating name - valid!
})
```

### Các thao tác hàng loạt {#batch-operations}

<!-- doc-snippet: skip -->
```typescript
// Find multiple
async findByIds(ids: PK[]): Promise<Entity[]>

// Bulk create
async bulkCreate(inputs: unknown[]): Promise<Entity[]>

// Bulk update
async bulkUpdate(updates: Array<{ id: PK; data: unknown }>): Promise<Entity[]>

// Bulk delete
async bulkDelete(ids: PK[]): Promise<number>
```

**Hành vi của `bulkCreate`:**

- **PostgreSQL/SQLite:** Sử dụng một truy vấn `INSERT ... RETURNING` duy nhất để đạt hiệu suất cao.
- **MySQL:** Chèn từng bản ghi một bên trong một transaction tự động (MySQL không hỗ trợ `RETURNING`). Nếu bất kỳ thao tác chèn nào thất bại, toàn bộ lô sẽ được rollback.

**Hành vi của `bulkUpdate`:**

- Các bản cập nhật được xử lý **tuần tự** (lần lượt từng bản ghi, không chạy song song).
- Nếu không tìm thấy bất kỳ bản ghi nào, `NotFoundError` sẽ được ném ra ngay lập tức và các bản cập nhật còn lại bị bỏ qua.
- Để đảm bảo tính nguyên tử (atomicity), hãy bọc trong một transaction: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — callback phải sử dụng repository gắn với transaction (các lời gọi trên repo bên ngoài sẽ thoát khỏi transaction và, kể từ kysely 0.29, gây deadlock trên SQLite đơn kết nối)

### Các thao tác truy vấn {#query-operations}

<!-- doc-snippet: skip -->
```typescript
// Find all
async findAll(): Promise<Entity[]>

// Find with conditions (simple equality)
async find(options?: { where?: Record<string, unknown> }): Promise<Entity[]>

// Find with advanced operators, sorting, and column selection
async find<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<Pick<Entity, Cols>[]>

// Find one
async findOne<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<Pick<Entity, Cols> | null>

// Count
async count(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<number>

// Exists
async exists(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<boolean>

// Find with count (for pagination UI)
async findAndCount<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<{
  items: Pick<Entity, Cols>[]
  total: number
}>
```

### Nâng cao find() với các toán tử {#enhanced-find-with-operators}

Phương thức `find()` hỗ trợ các toán tử truy vấn theo phong cách MongoDB để lọc, sắp xếp và chọn cột nâng cao:

```typescript standalone
import type { FindOptions, WhereClause } from '@kysera/repository'

interface User { id: number; email: string; status: string }
const where: WhereClause<User> = { status: { $eq: 'active' } }

// Use sort for multiple columns. For a single column, use orderBy and orderDirection.
const page: FindOptions<User, 'id' | 'email'> = {
  where,
  select: ['id', 'email'],
  sort: [{ column: 'email', direction: 'asc' }, { column: 'id', direction: 'asc' }],
  limit: 20,
  offset: 0
}
```

**Các toán tử được hỗ trợ:**

| Toán tử | Mô tả | Ví dụ |
|----------|-------------|---------|
| `$eq` | Bằng | `{ status: { $eq: 'active' } }` |
| `$ne` | Không bằng | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Lớn hơn | `{ age: { $gt: 18 } }` |
| `$gte` | Lớn hơn hoặc bằng | `{ age: { $gte: 18 } }` |
| `$lt` | Nhỏ hơn | `{ price: { $lt: 100 } }` |
| `$lte` | Nhỏ hơn hoặc bằng | `{ price: { $lte: 100 } }` |
| `$in` | Giá trị nằm trong mảng | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Giá trị không nằm trong mảng | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | Mẫu SQL LIKE | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | LIKE không phân biệt hoa thường (mọi dialect) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Chứa chuỗi con | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | Bắt đầu bằng | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | Kết thúc bằng | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Giá trị nằm trong khoảng | `{ price: { $between: [10, 100] } }` |
| `$isNull` | Là NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | Không phải NULL | `{ email: { $isNotNull: true } }` |
| `$or` | Phép toán logic OR | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | Phép toán logic AND | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="Ngữ nghĩa NULL của MongoDB"}
`$ne` và `$nin` tuân theo ngữ nghĩa của MongoDB: các hàng có cột mang giá trị `NULL`
**vẫn khớp**. Kysera biên dịch chúng thành `(col <> ? OR col IS NULL)` và
`(col NOT IN (...) OR col IS NULL)` — câu lệnh SQL thuần `<>` / `NOT IN` sẽ âm thầm
loại bỏ các hàng NULL. Để loại trừ cả giá trị NULL, hãy thêm `null` vào danh sách
(`$nin: [x, null]`) hoặc kết hợp với `$isNotNull: true`. Tương ứng theo chiều ngược lại,
`$in: [x, null]` khớp với các hàng NULL, và `$ne: null` biên dịch thành `IS NOT NULL`.
:::

**Ví dụ:**

```typescript
// Simple equality (backwards compatible)
const activeUsers = await userRepo.find({ where: { status: 'active' } })

// With comparison operators
const adults = await userRepo.find({
  where: {
    age: { $gte: 18, $lte: 65 },
    status: { $in: ['active', 'verified'] }
  }
})

// With string operators
const exampleEmails = await userRepo.find({
  where: {
    email: { $like: '%@example.com' }
  }
})

// With logical operators
const relevantUsers = await userRepo.find({
  where: {
    $or: [
      { role: 'admin' },
      { role: 'moderator' },
      { $and: [{ role: 'user' }, { verified: true }] }
    ]
  }
})

// With sorting
const recentUsers = await userRepo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10
})

// With multiple sort columns
const sortedUsers = await userRepo.find({
  sort: [
    { column: 'lastName', direction: 'asc' },
    { column: 'firstName', direction: 'asc' }
  ]
})

// With column selection
const userEmails = await userRepo.find({
  where: { status: 'active' },
  select: ['id', 'email', 'name']
})
// Returns Pick<User, 'id' | 'email' | 'name'>[]

// findAndCount for pagination UI
const { items, total } = await userRepo.findAndCount({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10,
  offset: 0
})
console.log(`Showing ${items.length} of ${total} results`)
```

**Xử lý giá trị Null:**

```typescript
// Find users with no deleted_at (not soft-deleted)
const activeUsers = await userRepo.find({
  where: { deletedAt: { $isNull: true } }
})

// Find users with verified email
const verifiedUsers = await userRepo.find({
  where: { emailVerifiedAt: { $isNotNull: true } }
})

// Direct null comparison
const nullNameUsers = await userRepo.find({
  where: { middleName: null }  // Uses IS NULL
})
```

**Kết hợp các toán tử:**

```typescript
// Multiple operators on same field
const priceRange = await productRepo.find({
  where: {
    price: { $gte: 10, $lte: 100 },
    category: { $in: ['electronics', 'books'] },
    description: { $contains: 'sale' }
  }
})

// Nested logical conditions
const complexQuery = await userRepo.find({
  where: {
    status: 'active',
    $or: [
      { role: 'admin' },
      {
        $and: [
          { role: 'user' },
          { createdAt: { $gte: oneMonthAgo } }
        ]
      }
    ]
  }
})
```

### Phân trang {#pagination}

<!-- doc-snippet: skip -->
```typescript
// Offset pagination
async paginate(options: {
  limit: number
  offset?: number
  orderBy?: string
  orderDirection?: 'asc' | 'desc'
}): Promise<{
  items: Entity[]
  total: number
  limit: number
  offset: number
}>

// Cursor pagination
async paginateCursor<K extends keyof Entity>(options: {
  limit: number
  cursor?: { value: Entity[K]; id: PK } | null
  orderBy?: K
  orderDirection?: 'asc' | 'desc'
}): Promise<{
  items: Entity[]
  nextCursor: { value: Entity[K]; id: PK } | null
  hasMore: boolean
}>
```

### Hỗ trợ Transaction {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Tạo nhiều repository cùng lúc để hỗ trợ transaction. Hàm trợ giúp này cung cấp một mẫu gọn gàng để quản lý nhiều repository dùng chung một executor.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Ví dụ {#example}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.posts.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Alice', email: 'alice@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

## createORM {#createorm}

Tạo một vùng chứa plugin (trình quản lý repository) có hỗ trợ plugin. Dù có tên như vậy, `createORM` không phải là một ORM truyền thống - đó là một plugin container gọn nhẹ giúp quản lý các repository và cung cấp khả năng thực thi plugin thống nhất thông qua `@kysera/executor`.

<!-- doc-snippet: skip -->
```typescript
async function createORM<DB>(
  db: Kysely<DB>, // a KyseraExecutor is accepted too — it is a Kysely subtype
  plugins?: Plugin[]
): Promise<PluginOrm<DB>>

interface PluginOrm<DB> {
  /** Plugin-aware executor from @kysera/executor (declared as Kysely<DB>) */
  executor: Kysely<DB>
  /** Create a repository with plugin support */
  createRepository: <T extends object>(
    factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T
  ) => T
  /** Apply plugin interceptors to query builders */
  applyPlugins: ApplyPluginsFunction
  /** Registered plugins in resolved order */
  plugins: readonly Plugin[]
  /** Create a DAL context with plugins */
  createContext(): DbContext<DB>
  /** Execute a transaction with both Repository and DAL patterns */
  transaction<T>(fn: (ctx: DbContext<DB>) => Promise<T>): Promise<T>
}

type ApplyPluginsFunction = <QB extends AnyQueryBuilder>(
  qb: QB,
  operation: string,
  table: string,
  metadata?: Record<string, unknown>
) => QB
```

:::note{title="Kiểu khai báo so với kiểu lúc chạy"}
`PluginOrm.executor` (và executor được truyền vào các repository factory) được
khai báo là kiểu `Kysely<DB>` thông thường để mã nguồn hiện có sử dụng kiểu Kysely
có thể chấp nhận nó mà không cần ép kiểu. Lúc chạy (runtime), nó là executor
có nhận biết plugin được tạo bởi `createExecutor()` — hãy sử dụng `isKyseraExecutor()` / `getPlugins()` từ
`@kysera/executor` để kiểm tra nó.
:::

**Tham số:**

- `db` - Thực thể cơ sở dữ liệu Kysely hoặc KyseraExecutor (nếu truyền vào một executor, các plugin của nó sẽ được sử dụng)
- `plugins` - Mảng tùy chọn gồm các plugin cần áp dụng (được hợp nhất với các plugin của executor nếu truyền vào một executor)

**Giá trị trả về:** `Promise<PluginOrm<DB>>` - Plugin container chứa executor và repository factory

**createORM là gì?**

`createORM` là một **plugin container** và **trình quản lý repository**, không phải là một ORM truyền thống. Nó cung cấp:

- Khởi tạo plugin và quản lý vòng đời
- Chặn truy vấn thống nhất trên các repository
- Repository factory kèm theo các phần mở rộng plugin
- Hỗ trợ transaction cho cả hai mẫu Repository và DAL

**Cách hoạt động:**

1. Tạo một executor có nhận biết plugin bằng cách sử dụng `createExecutor(db, plugins)` từ `@kysera/executor`
2. Các plugin được xác thực, phân giải phụ thuộc và khởi tạo
3. Các query interceptor (`interceptQuery`) được áp dụng tự động thông qua hàm `applyPlugins`
4. Các phần mở rộng repository (`extendRepository`) thêm các phương thức tùy chỉnh trong quá trình `createRepository`
5. Cung cấp `createContext()` để tích hợp DAL và `transaction()` cho mẫu CQRS-lite

### Ví dụ cơ bản {#basic-example}

```typescript standalone
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const orm = await createORM<Database>(db, [rlsPlugin({ schema }), softDeletePlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      const active = await users.findAll()
      await users.softDelete(targetId)
      await users.restore(targetId)
      return active
    })
}
```

### Mẫu CQRS-lite: Repository + DAL {#cqrs-lite-pattern-repository--dal}

Kết hợp Repository (cho thao tác ghi có xác thực) và DAL (cho thao tác đọc phức tạp) trong cùng một transaction:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  user_stats: { user_id: number; visit_count: number }
  aggregates: { user_id: number; total: number }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats')
    .innerJoin('aggregates', 'aggregates.user_id', 'user_stats.user_id')
    .select(['user_stats.visit_count', 'aggregates.total'])
    .where('user_stats.user_id', '=', id)
    .executeTakeFirst()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

### Nâng cao: Mẫu Executor dùng chung {#advanced-shared-executor-pattern}

Để có mức độ kiểm soát và khả năng tái sử dụng tối đa, hãy tạo một executor trước rồi chia sẻ nó giữa các mẫu Repository và DAL:

```typescript standalone
import { createContext, createQuery, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}



async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const dal = createContext<Database>(executor)
  const getUsers = createQuery((ctx: DbContext<Database>) =>
    ctx.db.selectFrom('users').selectAll().execute()
  )
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await getUsers(dal)
    }))
}
```

**Lợi ích của executor dùng chung:**

- Nguồn chân lý duy nhất (single source of truth) cho cấu hình plugin
- Các query interceptor hoạt động nhất quán trong cả Repository và DAL
- Hiệu năng tốt hơn (plugin chỉ được khởi tạo một lần)
- Kiểm thử dễ dàng hơn (chỉ cần mock executor một lần)

## Các bộ điều hợp xác thực {#validation-adapters}

Kysera Repository hỗ trợ nhiều thư viện xác thực thông qua các bộ điều hợp (adapter). Điều này giúp loại bỏ sự phụ thuộc cứng vào một nhà cung cấp và cho phép bạn chọn thư viện xác thực ưa thích.

### Giao diện ValidationSchema {#validationschema-interface}

Tất cả các adapter đều triển khai giao diện thống nhất này:

```typescript
interface ValidationSchema<T = unknown> {
  parse(data: unknown): T // Parse and validate (throws on error)
  safeParse(data: unknown): ValidationResult<T> // Safe parse (returns result)
  partial?(): ValidationSchema<Partial<T>> // Make all fields optional (for update)
}

type ValidationResult<T> = { success: true; data: T } | { success: false; error: ValidationError }
```

### zodAdapter {#zodadapter}

```typescript standalone
import { z } from 'zod'
import { zodAdapter } from '@kysera/repository'

const UserSchema = z.object({
  name: z.string(),
  email: z.string().email(),
  age: z.number().min(18)
})

const schemas = {
  create: zodAdapter(UserSchema),
  update: zodAdapter(UserSchema.partial())
}
```

### valibotAdapter {#valibotadapter}

<!-- doc-snippet: skip -->
```typescript
import * as v from 'valibot'
import { valibotAdapter } from '@kysera/repository'

const UserSchema = v.object({
  name: v.string(),
  email: v.string([v.email()]),
  age: v.number([v.minValue(18)])
})

const validator = valibotAdapter(UserSchema, v)

schemas: {
  create: valibotAdapter(UserSchema, v),
}
```

### typeboxAdapter {#typeboxadapter}

<!-- doc-snippet: skip -->
```typescript
import { Type } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
import { typeboxAdapter } from '@kysera/repository'

const UserSchema = Type.Object({
  name: Type.String(),
  email: Type.String({ format: 'email' }),
  age: Type.Number({ minimum: 18 })
})

const validator = typeboxAdapter(UserSchema, Value)

schemas: {
  create: typeboxAdapter(UserSchema, Value),
}
```

### nativeAdapter {#nativeadapter}

Không xác thực lúc chạy - chỉ ép kiểu. Sử dụng khi bạn tin tưởng các nguồn dữ liệu của mình.

```typescript standalone
import { nativeAdapter } from '@kysera/repository'

interface CreateUserInput {
  name: string
  email: string
  age: number
}

const schemas = {
  create: nativeAdapter<CreateUserInput>(),
  update: nativeAdapter<Partial<CreateUserInput>>(),
}
```

### customAdapter {#customadapter}

Tự tạo validation adapter của riêng bạn từ một hàm validate đơn giản:

```typescript standalone
import { customAdapter } from '@kysera/repository'

interface CreateUserInput { email: string }

const schemas = {
  create: customAdapter<CreateUserInput>(data => {
    if (typeof data !== 'object' || !data || !('email' in data) ||
        typeof data.email !== 'string' || !data.email.includes('@')) {
      throw new Error('Invalid email')
    }
    return { email: data.email }
  })
}
```

## withPlugins {#withplugins}

Hàm trợ giúp rút gọn để tạo một repository duy nhất kèm theo các plugin. Đây là lớp bao tiện lợi xung quanh `createORM`.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Ví dụ cơ bản {#basic-example-1}

```typescript standalone
import { withPlugins } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

const createUsers = (db: Kysely<Database>) =>
  createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => ({ id: row.id, email: row.email, name: row.name }),
    schemas: { create: zodAdapter(CreateUserSchema) }
  })

async function createUserTools(db: Kysely<Database>) {
  const users = await withPlugins(createUsers, db, [softDeletePlugin()])
  type User = Pick<Database['users'], 'id' | 'name' | 'email'>
  const extended = users as typeof users & SoftDeleteMethods<User>
  return {
    archive: (id: number) => extended.softDelete(id),
    restore: (id: number) => extended.restore(id)
  }
}
```

**Khi nào nên sử dụng:**

- Thiết lập một repository đơn lẻ đơn giản với các plugin
- Bạn không cần tích hợp DAL
- Bạn muốn ít mã soạn sẵn (boilerplate) nhất

**Thay vào đó, hãy dùng `createORM()` khi:**

- Tạo nhiều repository dùng chung plugin
- Bạn cần tích hợp DAL (`createContext`, `transaction`)
- Bạn muốn hỗ trợ mẫu CQRS-lite
## ContextAwareRepository {#contextawarerepository}

Lớp cơ sở trừu tượng dành cho các repository cần xử lý transaction gọn gàng thông qua việc chuyển đổi executor.

<!-- doc-snippet: skip -->
```typescript
abstract class ContextAwareRepository<DB, Table extends string> {
  constructor(executor: Executor<DB>, tableName: Table)

  /** Create a new repository instance with a different executor (e.g., transaction) */
  withExecutor(executor: Executor<DB>): this

  /** Protected accessor for the current executor */
  protected get db(): Executor<DB>

  /** The table name this repository operates on */
  readonly tableName: Table
}
```

### Ví dụ sử dụng {#example-usage}

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await trx.insertInto('posts').values({ title: 'First post', user_id: author.id }).returningAll().executeTakeFirstOrThrow()
    return { author, post }
  })
}
```

**Lợi ích:**

- API gọn gàng: Không cần tham số `executor` ở mọi phương thức
- An toàn kiểu: `withExecutor()` trả về cùng kiểu repository với đầy đủ các phương thức
- Bảo toàn instance: Các thuộc tính và phương thức tùy chỉnh được giữ nguyên

## Các hàm hỗ trợ Upsert {#upsert-helpers}

`upsert` và `upsertMany` thực thi `INSERT ... ON CONFLICT (...) DO UPDATE` trên PostgreSQL và SQLite. Hãy dùng khóa chính hoặc ràng buộc duy nhất làm đích xung đột. Tùy chọn `returning: true` yêu cầu phiên bản cơ sở dữ liệu có hỗ trợ `RETURNING`.

Mệnh đề `ON DUPLICATE KEY UPDATE` của MySQL có thể khớp với bất kỳ unique index nào. Nó không thể biểu diễn đích xung đột tường minh mà các hàm hỗ trợ này yêu cầu. Không sử dụng cả hai hàm hỗ trợ này với MySQL hoặc SQL Server. Nếu ứng dụng MySQL của bạn chủ đích chấp nhận bất kỳ khóa duy nhất nào khớp, hãy dùng trực tiếp `onDuplicateKeyUpdate()` của Kysely.

### upsert {#upsert}

Truyền vào một instance Kysely hoặc transaction, tên bảng, một dòng dữ liệu và tập hợp các tùy chọn. Các cột đầu vào sử dụng kiểu `Insertable` của Kysely. Kết quả trả về sử dụng kiểu `Selectable`, vì vậy các cột được sinh tự động sẽ có kiểu đọc từ cơ sở dữ liệu của chúng.

```typescript
import type { Insertable, Selectable } from 'kysely'
import type { Executor, UpsertOptions } from '@kysera/repository'

declare function upsert<DB, Table extends keyof DB & string>(
  db: Executor<DB>,
  table: Table,
  data: Insertable<DB[Table]>,
  options: UpsertOptions<Insertable<DB[Table]>>
): Promise<Selectable<DB[Table]> | undefined>
```

| Tùy chọn | Hành vi |
| --- | --- |
| `conflictColumns` | Mảng tên cột bắt buộc, có thể gồm nhiều cột cho khóa phức hợp nếu cần. |
| `updateColumns` | Truyền một danh sách không rỗng để giới hạn các cột được cập nhật. Mặc định, mọi cột được truyền vào ngoại trừ các cột xung đột đều sẽ được cập nhật. |
| `returning` | Mặc định là `false`, trả về `undefined`. Truyền `true` để yêu cầu trả về dòng đã chèn hoặc cập nhật. |

### upsertMany {#upsertmany}

Truyền vào một mảng các dòng có cùng cấu trúc. Mặc định, dòng đầu tiên sẽ quyết định các cột nào được cập nhật, ngoại trừ các cột đích xung đột. Mỗi bản cập nhật đọc giá trị từ dòng `excluded` tương ứng. Dùng `updateColumns` để chỉ định tường minh danh sách cột dùng chung.

| Tùy chọn | Kiểu trả về | Đầu vào rỗng |
| --- | --- | --- |
| `returning` bỏ qua hoặc `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Ví dụ Upsert {#upsert-examples}

Ví dụ này giả định có một ràng buộc duy nhất trên `users.email`.

```typescript
import { upsert, upsertMany } from '@kysera/repository'

const alice = await upsert(
  db,
  'users',
  { email: 'alice@example.com', name: 'Alice' },
  { conflictColumns: ['email'], updateColumns: ['name'], returning: true }
)
console.log(alice?.id)

const rows = await db.transaction().execute(trx =>
  upsertMany(
    trx,
    'users',
    [
      { email: 'alice@example.com', name: 'Alice Smith' },
      { email: 'bob@example.com', name: 'Bob Jones' }
    ],
    { conflictColumns: ['email'], updateColumns: ['name'], returning: true }
  )
)
console.log(rows.map(row => row.id))
```

### atomicStatusTransition {#atomicstatustransition}

Sử dụng một khóa duy nhất trong `where` và cung cấp trạng thái hiện tại bắt buộc cùng trạng thái đích. Câu lệnh `UPDATE` có điều kiện chỉ áp dụng cho các dòng đang ở trạng thái kỳ vọng. Một điều kiện `where` quá rộng có thể làm thay đổi nhiều dòng dù hàm hỗ trợ chỉ trả về một dòng.

Mặc định, hàm hỗ trợ này sử dụng `UPDATE ... RETURNING`. Kết quả `null` nghĩa là không có dòng nào được trả về: có thể khóa không tồn tại hoặc trạng thái đã bị thay đổi trước đó. Trong Kysera 0.10.7, `returning: false` kiểm tra số dòng bị ảnh hưởng trước. Nếu lệnh cập nhật không làm thay đổi dòng nào, hàm hỗ trợ trả về `null` mà không thực hiện truy vấn đọc. Ngược lại, nó đọc lại dòng theo cùng khóa và trạng thái đích đó. Trạng thái đích được ưu tiên hơn nếu có trường xung đột trong `additionalUpdates`. Một thay đổi khác vẫn có thể xảy ra giữa hai câu lệnh này. Hãy sử dụng transaction khi trạng thái trả về và các thao tác tiếp theo cần phải nhất quán với nhau.

```typescript
import type { Selectable } from 'kysely'
import type { Executor } from '@kysera/repository'

declare function atomicStatusTransition<DB, Table extends keyof DB & string, S>(
  db: Executor<DB>,
  table: Table,
  where: Partial<Selectable<DB[Table]>>,
  options: StatusTransitionOptions<Selectable<DB[Table]>, S>
): Promise<Selectable<DB[Table]> | null>

interface StatusTransitionOptions<T, S> {
  /** Column name containing the status (default: 'status') */
  statusColumn?: string
  /** Current status that must match for the transition to occur */
  fromStatus: S
  /** New status to set */
  toStatus: S
  /** Additional data to update along with the status */
  additionalUpdates?: Partial<T>
  /** Use UPDATE RETURNING. Set false for a separate read after a successful write. */
  returning?: boolean
}
```

Bảng dưới đây sử dụng khóa chính trên `id`. Việc thử lại cùng thao tác nhận xử lý đối với một dòng đã ở trạng thái `processing` sẽ không thể khớp điều kiện cập nhật.

```typescript standalone
import type { Kysely } from 'kysely'
import { atomicStatusTransition } from '@kysera/repository'

interface PaymentDatabase {
  payments: {
    id: number
    status: 'pending' | 'processing' | 'completed'
    started_at: Date | null
  }
}

async function claimPayment(db: Kysely<PaymentDatabase>, paymentId: number) {
  return atomicStatusTransition(db, 'payments', { id: paymentId }, {
    fromStatus: 'pending',
    toStatus: 'processing',
    additionalUpdates: { started_at: new Date() }
  })
}
```

Cơ chế này bảo vệ quá trình chuyển đổi trạng thái trong cơ sở dữ liệu. Đối với các thao tác bên ngoài như gửi thanh toán, hãy kết hợp thêm khóa idempotency hoặc mô hình transactional outbox.

## TableOperations {#tableoperations}

Giao diện cấp thấp cho các thao tác cơ sở dữ liệu. Được `createBaseRepository` sử dụng nội bộ, nhưng cũng có thể dùng trực tiếp khi tự triển khai repository tùy chỉnh.

<!-- doc-snippet: skip -->
```typescript
function createTableOperations<DB, TableName extends keyof DB & string>(
  db: Executor<DB>,
  tableName: TableName,
  pkConfig?: PrimaryKeyConfig,
  options?: TableOperationsOptions | DialectConfig
): TableOperations<DB[TableName]>

interface TableOperationsOptions {
  /** Database dialect type (optional, defaults to auto-detection) */
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql'
  /** PostgreSQL schema for queries. When set, all queries are scoped to this schema. */
  schema?: string
}

interface TableOperations<Table> {
  selectAll(): Promise<Selectable<Table>[]>
  selectById(id: PrimaryKeyInput): Promise<Selectable<Table> | undefined>
  selectByIds(ids: PrimaryKeyInput[]): Promise<Selectable<Table>[]>
  selectWhere(conditions: Record<string, unknown>): Promise<Selectable<Table>[]>
  selectOneWhere(conditions: Record<string, unknown>): Promise<Selectable<Table> | undefined>
  insert(data: unknown): Promise<Selectable<Table>>
  insertMany(data: unknown[]): Promise<Selectable<Table>[]>
  updateById(id: PrimaryKeyInput, data: unknown): Promise<Selectable<Table> | undefined>
  deleteById(id: PrimaryKeyInput): Promise<boolean>
  deleteByIds(ids: PrimaryKeyInput[]): Promise<number>
  count(conditions?: Record<string, unknown>): Promise<number>
  paginate(options: {
    limit: number
    offset: number
    orderBy: string
    orderDirection: 'asc' | 'desc'
  }): Promise<Selectable<Table>[]>
  paginateCursor(options: {
    limit: number
    cursor?: { value: unknown; id: PrimaryKeyInput } | null
    orderBy: string
    orderDirection: 'asc' | 'desc'
  }): Promise<Selectable<Table>[]>
}
```

**Hỗ trợ Schema:**

Khi `options.schema` được cung cấp, mọi truy vấn đều được tự động giới hạn phạm vi vào schema PostgreSQL đó thông qua `.withSchema()` của Kysely:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Ví dụ: Repository tùy chỉnh {#example-custom-repository}

```typescript
import { createTableOperations } from '@kysera/repository'

const operations = createTableOperations(db, 'users', {
  columns: 'id',
  type: 'number'
})

// Use operations directly
const users = await operations.selectAll()
const user = await operations.selectById(1)
await operations.insert({ name: 'Alice', email: 'alice@example.com' })
```

### Ví dụ: Multi-Tenant với Schema {#example-multi-tenant-with-schema}

```typescript
import { createTableOperations } from '@kysera/repository'

function createTenantOperations(tenantId: string) {
  return createTableOperations(db, 'users', { columns: 'id', type: 'number' }, {
    schema: `tenant_${tenantId}`,
    dialect: 'postgres'
  })
}

// Each tenant's operations are scoped to their schema
const tenant1Ops = createTenantOperations('acme')
const tenant2Ops = createTenantOperations('globex')

const acmeUsers = await tenant1Ops.selectAll() // FROM "tenant_acme"."users"
const globexUsers = await tenant2Ops.selectAll() // FROM "tenant_globex"."users"
```

## Giao diện BaseRepository {#baserepository-interface}

Giao diện repository cốt lõi mà mọi repository đều triển khai:

```typescript
interface BaseRepository<DB, Entity, PK = number> {
  // Single operations
  findById(id: PK): Promise<Entity | null>
  findAll(): Promise<Entity[]>
  create(input: unknown): Promise<Entity>
  update(id: PK, input: unknown): Promise<Entity>
  delete(id: PK): Promise<boolean>

  // Batch operations
  findByIds(ids: PK[]): Promise<Entity[]>
  bulkCreate(inputs: unknown[]): Promise<Entity[]>
  bulkUpdate(updates: { id: PK; data: unknown }[]): Promise<Entity[]>
  bulkDelete(ids: PK[]): Promise<number>

  // Query operations with operator support
  find<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<Cols extends keyof Entity ? Pick<Entity, Cols>[] : Entity[]>

  findOne<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<(Cols extends keyof Entity ? Pick<Entity, Cols> : Entity) | null>

  count(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<number>

  exists(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<boolean>

  findAndCount<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<{
    items: Cols extends keyof Entity ? Pick<Entity, Cols>[] : Entity[]
    total: number
  }>

  // Pagination (option/result shapes are inline — see the Pagination section)
  paginate(options: {
    limit: number
    offset?: number
    orderBy?: string
    orderDirection?: 'asc' | 'desc'
  }): Promise<{ items: Entity[]; total: number; limit: number; offset: number }>
  paginateCursor<K extends keyof Entity>(options: {
    limit: number
    cursor?: { value: Entity[K]; id: PK } | null
    orderBy?: K
    orderDirection?: 'asc' | 'desc'
  }): Promise<{
    items: Entity[]
    nextCursor: { value: Entity[K]; id: PK } | null
    hasMore: boolean
  }>

  // Transaction
  transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>
}
```

## Tích hợp Plugin {#plugin-integration}

### Các loại Plugin {#plugin-types}

Các plugin có thể cung cấp hai loại chức năng:

1. **Bộ chặn truy vấn (Query Interceptors)** (`interceptQuery`) - Sửa đổi truy vấn trước khi thực thi
   - Ví dụ: lọc xóa mềm, chính sách RLS
   - Hoạt động với cả mẫu Repository và DAL
   - Được áp dụng tự động bởi executor có hỗ trợ plugin

2. **Phần mở rộng Repository (Repository Extensions)** (`extendRepository`) - Thêm các phương thức vào repository
   - Ví dụ: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Chỉ hoạt động với mẫu Repository
   - Được `createORM` áp dụng trong quá trình tạo repository

### Luồng thực thi Plugin {#plugin-execution-flow}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  // The plugin adds a method and filters ordinary queries.
  await users.softDelete(userId)
  return users.findAll() // SELECT ... FROM users WHERE deleted_at IS NULL
}
```

### Làm việc với Executor {#working-with-executor}

Bạn có thể truy cập executor bên dưới từ trình quản lý repository:

```typescript standalone
import { createORM } from '@kysera/repository'
import { isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function inspectExecutor(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const executor = orm.executor
  if (!isKyseraExecutor<Database>(executor)) throw new Error('Expected a Kysera executor')
  return {
    plugins: getPlugins<Database>(executor).map(p => p.name),
    wrapsOriginal: getRawDb<Database>(executor) === db
  }
}
```

### Lan truyền Plugin qua Transaction {#transaction-plugin-propagation}

Các plugin tự động được lan truyền xuyên suốt các transaction:

```typescript
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema }),
  softDeletePlugin()
])

await orm.transaction(async (ctx) => {
  // Keep the transaction and its active interceptors.
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)

  // All queries inherit plugins from executor
  const users = await userRepo.findAll()  // RLS + soft-delete applied
  await userRepo.create({ email: 'new@example.com', name: 'New User' })
})
```

## Các kiểu khóa chính {#primary-key-types}

Kysera Repository hỗ trợ nhiều cấu hình khóa chính khác nhau:

<!-- doc-snippet: skip -->
```typescript
// Single column with auto-increment (default)
{
  primaryKey: 'id',
  primaryKeyType: 'number'
}

// UUID primary key
{
  primaryKey: 'uuid',
  primaryKeyType: 'uuid'
}

// Custom column name
{
  primaryKey: 'user_id',
  primaryKeyType: 'number'
}

// String-based ID
{
  primaryKey: 'slug',
  primaryKeyType: 'string'
}

// Composite primary key
{
  primaryKey: ['tenant_id', 'user_id'],
  primaryKeyType: 'number'
}
```

### Làm việc với khóa phức hợp {#working-with-composite-keys}

```typescript standalone
import type { Kysely } from 'kysely'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'

const keySchema = z.object({ tenant_id: z.number().int(), user_id: z.number().int() })
type Key = z.infer<typeof keySchema>
interface Database { tenant_users: Key }

async function removeMember(db: Kysely<Database>, key: Key, peers: Key[]) {
  const members = createRepositoryFactory(db).create<'tenant_users', Key, Key>({
    tableName: 'tenant_users',
    primaryKey: ['tenant_id', 'user_id'],
    mapRow: row => row,
    schemas: { create: zodAdapter(keySchema) }
  })
  const previous = await members.findById(key)
  if (previous) await members.delete(key)
  return members.findByIds(peers)
}
```

### extractPrimaryKey {#extractprimarykey}

Trích xuất giá trị khóa chính từ một dòng hoặc entity — trả về giá trị vô hướng cho khóa một cột, và đối tượng cho khóa phức hợp:

```typescript
import { extractPrimaryKey } from '@kysera/repository'

extractPrimaryKey({ id: 1, name: 'Alice' }, { columns: 'id', type: 'number' })
// 1

extractPrimaryKey(
  { tenant_id: 1, user_id: 42, role: 'admin' },
  { columns: ['tenant_id', 'user_id'], type: 'number' }
)
// { tenant_id: 1, user_id: 42 }
```

## An toàn cột động {#dynamic-column-safety}

Các phương thức repository nhận tên cột động (điều kiện `find`, chuỗi `orderBy`, `selectWhere`, …) đều xác thực chúng trước khi đưa vào câu SQL. Lớp bảo vệ này được export để bạn dùng trong mã truy vấn tùy chỉnh:

```typescript
import {
  assertValidIdentifier,
  validateColumnNames,
  validateConditions,
  getAllowedColumnsFromPkConfig
} from '@kysera/repository'
import type { ColumnValidationOptions } from '@kysera/repository'

// Reject anything that is not a plain SQL identifier
assertValidIdentifier('created_at', 'orderBy column') // OK
assertValidIdentifier('name desc', 'orderBy column') // throws

// Strict whitelist check for condition keys
validateColumnNames({ name: 'Alice' }, new Set(['id', 'name', 'email'])) // OK
validateColumnNames({ evil: '1' }, new Set(['id', 'name'])) // throws

// Combined helper used by table operations:
// - with options.allowedColumns: strict whitelist membership
// - without: identifier-shape check on every key
validateConditions(conditions, pkConfig, {
  allowedColumns: new Set(['id', 'name', 'email'])
})

// Derive a minimal whitelist from a PrimaryKeyConfig
const allowed = getAllowedColumnsFromPkConfig({
  columns: ['tenant_id', 'user_id'],
  type: 'number'
})
// Set { 'tenant_id', 'user_id' }
```

`ColumnValidationOptions` có dạng `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }` — tính năng xác thực được bật mặc định và đủ nhẹ để duy trì bật trong môi trường production. Các giá trị `orderBy` động không phải là định danh thuần túy (ví dụ `'name desc'`) sẽ ném lỗi thay vì được gửi tới cơ sở dữ liệu, điều này cũng giúp bắt sớm lỗi trên SQLite nơi giá trị đó có thể bị hiểu nhầm là một chuỗi hằng.

## Mẫu CQRS-lite {#cqrs-lite-pattern}

Sử dụng `orm.createContext()` và `orm.transaction()` để kết hợp mẫu Repository (ghi dữ liệu có xác thực) và DAL (đọc dữ liệu phức tạp):

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries for complex reads
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .innerJoin('posts', 'posts.user_id', 'users.id')
    .innerJoin('comments', 'comments.post_id', 'posts.id')
    .select([
      'users.id',
      'users.name',
      eb => eb.fn.count('posts.id').as('post_count'),
      eb => eb.fn.count('comments.id').as('comment_count')
    ])
    .where('users.id', '=', userId)
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirst()
)

// Mix patterns in transaction
const result = await orm.transaction(async ctx => {
  // Bind the write to the same transaction as the DAL read.
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({
    email: 'test@example.com',
    name: 'Test User'
  })

  // DAL for complex reads (same transaction, same plugins)
  const stats = await getDashboardStats(ctx, user.id)

  return { user, stats }
})
```

**Lợi ích:**

- Repository cho thao tác CRUD kèm xác thực và an toàn kiểu
- DAL cho các truy vấn phức tạp với toàn bộ sự linh hoạt của Kysely
- Dùng chung plugin cho cả hai mẫu (xóa mềm, RLS, v.v.)
- Một transaction duy nhất đảm bảo tính nhất quán

## Kiểm soát xác thực {#validation-control}

Việc xác thực của repository được kiểm soát **trên từng repository** thông qua các tùy chọn cấu hình — các biến môi trường không bao giờ làm thay đổi hành vi của các repository được tạo từ factory:

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  const factory = createRepositoryFactory(db)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      entity: zodAdapter(UserSchema),
      create: zodAdapter(CreateUserSchema)
    },
    validationStrategy: 'strict',
    validateDbResults: true
  })
}
```

- **Xác thực đầu vào** (`create`, `update` và các biến thể hàng loạt) chạy qua `schemas.create` / `schemas.update` trừ khi `validationStrategy: 'none'` được thiết lập.
- **Xác thực đầu ra** phân tích lại các dòng đã ánh xạ bằng `schemas.entity`, chỉ khi `validateDbResults` là `true`. Giá trị mặc định của nó được suy ra từ `NODE_ENV` tại thời điểm tạo repository (`'development'` → bật, mọi giá trị khác → tắt).

Biến môi trường `KYSERA_VALIDATION_MODE` **chỉ** ảnh hưởng đến các hàm hỗ trợ độc lập `shouldValidate()` và `createValidator().validateConditional()` — nó không bao giờ được các repository tạo từ factory tham chiếu tới:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Hỗ trợ cơ sở dữ liệu {#database-support}

| Tính năng        | PostgreSQL   | MySQL                       | SQLite       |
| -------------- | ------------ | --------------------------- | ------------ |
| RETURNING      | Hỗ trợ gốc   | Giả lập (chèn + đọc lại)    | Hỗ trợ gốc   |
| Chèn hàng loạt | Một truy vấn | Từng dòng trong transaction | Một truy vấn |
| Khóa phức hợp  | ✓            | ✓                           | ✓            |
| UUID           | ✓            | ✓                           | ✓            |
| Phân trang     | LIMIT/OFFSET | LIMIT/OFFSET                | LIMIT/OFFSET |

**Lưu ý:**

- Đối với các thao tác chèn và cập nhật thông thường của repository trên MySQL, Kysera sẽ đọc lại bản ghi theo khóa chính (dùng `insertId` cho các khóa tự tăng). Hành vi này không áp dụng cho [các hàm hỗ trợ upsert](#upsert-helpers) hoặc `atomicStatusTransition`.
- Thao tác chèn hàng loạt trên MySQL chạy từng dòng bên trong một transaction tự động và sẽ rollback toàn bộ nếu có lỗi — xem [hành vi `bulkCreate`](#batch-operations).
- `'mssql'` được chấp nhận như một giá trị `DialectConfig`, nhưng các thao tác repository không có nhánh xử lý riêng cho MSSQL (đặc biệt là không xử lý mệnh đề OUTPUT).
- `paginate()` và `paginateCursor()` luôn sinh mệnh đề `ORDER BY`, mặc định `orderBy` theo cột khóa chính đầu tiên nếu không được truyền vào. `find({ limit, offset })` không tự thêm sắp xếp mặc định — hãy truyền `orderBy` hoặc `sort` để kết quả phân trang có thứ tự xác định.
- Các giá trị boolean được trả về đúng như driver cung cấp (ví dụ `1`/`0` trên MySQL và SQLite) — Kysera không thực hiện chuẩn hóa; hãy tự chuyển đổi trong `mapRow` nếu entity của bạn sử dụng kiểu `boolean`.
- Tất cả các cơ sở dữ liệu đều hỗ trợ khóa chính phức hợp.

Xem [Factory](/vi/docs/api/repository/factory), [Validation](/vi/docs/api/repository/validation) và [Types](/vi/docs/api/repository/types) để biết thêm chi tiết.
