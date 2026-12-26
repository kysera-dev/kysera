---
title: "Kiểm tra hợp lệ (Validation)"
description: "Tài liệu tham khảo API cho các tiện ích kiểm tra hợp lệ dữ liệu."
slug: "/vi/docs/api/repository/validation"
locale: "vi"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Kiểm tra hợp lệ (Validation) {#validation}

Các tiện ích kiểm tra hợp lệ dữ liệu đầu vào và đầu ra, hỗ trợ nhiều thư viện validation khác nhau.

## Adapter kiểm tra hợp lệ {#validation-adapters}

Kysera hỗ trợ nhiều thư viện kiểm tra hợp lệ thông qua các adapter:

<!-- doc-snippet: skip -->
```typescript
import { zodAdapter, valibotAdapter, typeboxAdapter, nativeAdapter } from '@kysera/repository'

// With Zod
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: zodAdapter(CreateUserSchema),
    update: zodAdapter(UpdateUserSchema)
  }
})

// With Valibot — pass the valibot module as the second argument
import * as v from 'valibot'
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: valibotAdapter(v.object({ email: v.string(), name: v.string() }), v)
  }
})

// With TypeBox — pass the Value module as the second argument
import { Type } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: typeboxAdapter(Type.Object({ email: Type.String(), name: Type.String() }), Value)
  }
})

// Native TypeScript (no runtime validation)
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: nativeAdapter<CreateUserInput>()
  }
})
```

:::warning{title="Không tự động bọc schema"}
Factory không bao giờ tự bọc các schema thô: các mục trong `schemas` phải triển khai giao diện `ValidationSchema` (`parse` + `safeParse`), vì vậy hãy bọc các schema Zod bằng `zodAdapter()` một cách tường minh. Hàm trợ giúp `normalizeSchema()` được export sẵn có thể bọc giúp bạn một schema kiểu Zod, nhưng hàm này không bao giờ được gọi tự động.
:::

### isValidationSchema {#isvalidationschema}

Type guard cho giao diện `ValidationSchema` — kiểm tra xem một giá trị có `parse` và `safeParse` gọi được như hàm hay không:

<!-- doc-snippet: skip -->
```typescript
function isValidationSchema(value: unknown): value is ValidationSchema
```

```typescript
import { isValidationSchema, zodAdapter } from '@kysera/repository'

isValidationSchema(zodAdapter(UserSchema)) // true
isValidationSchema({ parse: () => ({}) }) // false — safeParse missing
```

## getValidationMode {#getvalidationmode}

Lấy chế độ kiểm tra hợp lệ hiện tại từ môi trường.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Biến môi trường {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - Đặt thành `'always'`, `'never'`, `'development'`, hoặc `'production'`
2. `NODE_ENV` - Được dùng làm giá trị dự phòng khi `KYSERA_VALIDATION_MODE` không được đặt

### Ví dụ {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Xác định xem có nên bật kiểm tra hợp lệ hay không.

<!-- doc-snippet: skip -->
```typescript
function shouldValidate(options?: ValidationOptions): boolean

interface ValidationOptions {
  validateDbResults?: boolean // Validate database results
  validateInputs?: boolean // Always validate inputs
  mode?: 'development' | 'production' | 'always' | 'never'
  logger?: KyseraLogger
}
```

### Ví dụ {#example-1}

```typescript standalone
import { shouldValidate } from '@kysera/repository'

if (shouldValidate({ mode: 'development' })) {
  // Validate data
}

// Always validate with 'always' mode
if (shouldValidate({ mode: 'always' })) {
  // Always validates
}
```

## createValidator {#createvalidator}

Tạo một lớp bọc kiểm tra hợp lệ với nhiều phương thức. Hoạt động với bất kỳ trình kiểm tra nào tương thích `ValidationSchema`.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Ví dụ {#example-2}

<!-- doc-snippet: skip -->
```typescript
import { createValidator, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string()
})

const userValidator = createValidator(zodAdapter(UserSchema))

// Throws on failure (uses schema.parse internally)
const user = userValidator.validate(data)

// Returns null on failure
const user = userValidator.validateSafe(data)

// Returns boolean
if (userValidator.isValid(data)) {
  // Type-safe usage
}

// Uses environment-based mode
const user = userValidator.validateConditional(data)
```

## safeParse {#safeparse}

Phân tích cú pháp an toàn kèm tùy chọn xử lý lỗi. Hoạt động với bất kỳ trình kiểm tra nào tương thích `ValidationSchema`.

<!-- doc-snippet: skip -->
```typescript
function safeParse<T>(
  schema: ValidationSchema<T>,
  data: unknown,
  options?: {
    throwOnError?: boolean
    logErrors?: boolean
    logger?: KyseraLogger
  }
): T | null
```

### Ví dụ {#example-3}

<!-- doc-snippet: skip -->
```typescript
import { safeParse, zodAdapter } from '@kysera/repository'

const schema = zodAdapter(UserSchema)

// Silent failure
const result = safeParse(schema, data)
if (result) {
  // Use validated data
}

// Log errors
const result = safeParse(schema, data, { logErrors: true })

// Throw on error
try {
  const result = safeParse(schema, data, { throwOnError: true })
} catch (error) {
  // Handle validation error
}
```

## Kiểm tra hợp lệ trong Repository {#validation-in-repositories}

### Kiểm tra hợp lệ đầu vào (mặc định bật) {#input-validation-on-by-default}

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
}

// This promise rejects before a database write.
function invalidExample(db: Kysely<Database>) {
  return createUsers(db).create({ email: 'invalid' })
}
```

Kiểm tra hợp lệ đầu vào **có thể** được tắt bằng `validationStrategy: 'none'` — khi đó dữ liệu đầu vào sẽ được truyền thẳng vào cơ sở dữ liệu mà không kiểm tra. Hãy giữ mặc định `'strict'` trừ khi dữ liệu đã được kiểm tra tại một ranh giới tin cậy khác, và không bao giờ tắt tính năng này đối với dữ liệu đầu vào chưa đáng tin cậy.

### Kiểm tra hợp lệ đầu ra (có thể cấu hình) {#output-validation-configurable}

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
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

## Các chế độ kiểm tra hợp lệ {#validation-modes}

Biến môi trường `KYSERA_VALIDATION_MODE` (các giá trị: `always`, `never`, `development`, `production`; dự phòng theo `NODE_ENV`) **chỉ** điều khiển các hàm trợ giúp độc lập `shouldValidate()` và `createValidator().validateConditional()`, quy đổi thành một giá trị boolean duy nhất:

| Chế độ        | `shouldValidate()` trả về          |
| ------------- | ---------------------------------- |
| `always`      | `true`                             |
| `never`       | `false`                            |
| `development` | `true` nếu `NODE_ENV=development`  |
| `production`  | `false`                            |

Các repository được tạo thông qua factory **không bao giờ đọc biến này**. Hành vi của chúng được thiết lập trên từng repository: `validationStrategy` (mặc định `'strict'` \| `'none'`) điều khiển kiểm tra hợp lệ đầu vào, còn `validateDbResults` (mặc định: `NODE_ENV === 'development'`) điều khiển kiểm tra hợp lệ đầu ra theo `schemas.entity`.

## Xử lý lỗi {#error-handling}

Các adapter ném lại (re-throw) lỗi gốc của thư viện bên dưới từ `parse()` — với `zodAdapter` thì đó là `ZodError`:

```typescript
try {
  await userRepo.create(invalidData)
} catch (error) {
  if (error instanceof z.ZodError) {
    // Validation failed
    console.log(error.issues)
    /*
    [
      { code: 'invalid_format', path: ['email'], message: 'Invalid email address' },
      { code: 'invalid_type', path: ['name'], message: 'Invalid input: expected string, received undefined' }
    ]
    */
  }
}
```

Đối với các luồng không ném ngoại lệ, `safeParse()` trả về một cấu trúc lỗi đã được chuẩn hóa. Cả hai kiểu đều nằm trong `@kysera/repository` (không nằm trong `@kysera/core`, vốn chỉ export `ValidationErrorCodes`), và `ValidationError` là một interface — không thể dùng với `instanceof`:

```typescript standalone
import type { ValidationError, ValidationIssue } from '@kysera/repository'

function describe(issue: ValidationIssue) {
  return { code: issue.code, location: issue.path.join('.'), message: issue.message }
}

function validationReport(error: ValidationError) {
  return {
    message: error.message,
    firstInvalidField: error.path?.join('.'),
    issues: error.issues?.map(describe) ?? []
  }
}
```

## Thực hành tốt nhất {#best-practices}

### 1. Tách biệt các schema {#1-separate-schemas}

```typescript
// Entity schema (full record)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  createdAt: z.date()
})

// Create schema (without auto-generated fields)
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1)
})

// Update schema (all optional)
const UpdateUserSchema = CreateUserSchema.partial()
```

### 2. Kiểm tra hợp lệ tại ranh giới {#2-validate-at-boundaries}

```typescript
// API endpoint
app.post('/users', async (req, res) => {
  // Validate at API boundary
  const input = CreateUserSchema.parse(req.body)

  // Repository validates again (defense in depth)
  const user = await userRepo.create(input)

  res.json(user)
})
```

### 3. Cấu hình kiểm tra hợp lệ đúng phạm vi áp dụng {#3-configure-validation-where-it-applies}

Đối với các repository, hãy dùng tùy chọn theo từng repository — biến môi trường không có tác dụng lên chúng:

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
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    },
    validateDbResults: process.env['NODE_ENV'] !== 'production'
  })
}
```

Chỉ dành `KYSERA_VALIDATION_MODE` cho mã nguồn xây dựng trên các hàm trợ giúp độc lập (`shouldValidate()`, `createValidator().validateConditional()`):

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
