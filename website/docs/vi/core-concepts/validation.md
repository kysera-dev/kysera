---
title: "Xác thực dữ liệu"
description: "Các chiến lược xác thực dữ liệu trong Kysera"
slug: "/vi/docs/core-concepts/validation"
locale: "vi"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Xác thực dữ liệu {#validation}


Kysera sử dụng chiến lược xác thực dữ liệu thông minh nhằm cân bằng giữa tính an toàn kiểu (type safety) và hiệu năng. Quá trình xác thực được tích hợp ngay ở tầng truy cập dữ liệu và hoạt động mượt mà với kiến trúc dựa trên executor.

## Chiến lược xác thực {#validation-strategy}

### Xác thực đầu vào (Luôn bật) {#input-validation-always-enabled}

Mọi dữ liệu đầu vào từ bên ngoài đều được xác thực bằng các adapter xác thực:

```typescript
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

const factory = createRepositoryFactory(db)
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: zodAdapter(CreateUserSchema), // Always validated
    update: zodAdapter(CreateUserSchema.partial()) // Always validated
  }
})

// Input is validated before database operation
await userRepo.create({
  email: 'invalid-email', // Throws validation error
  name: 'John'
})
```

### Xác thực đầu ra (Có thể cấu hình) {#output-validation-configurable}

Kết quả trả về từ cơ sở dữ liệu có thể được xác thực tùy chọn:

```typescript standalone
import { z } from 'zod'
import type { Kysely } from 'kysely'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'

const create = z.object({ email: z.email(), name: z.string() })
const entity = create.extend({ id: z.number(), created_at: z.date(), updated_at: z.date().nullable() })
interface Database { users: z.infer<typeof entity> }

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { entity: zodAdapter(entity), create: zodAdapter(create) }
  })
}
```

## Các chế độ xác thực {#validation-modes}

Biến môi trường `KYSERA_VALIDATION_MODE` điều khiển **các hàm hỗ trợ xác thực độc lập** — `getValidationMode()`, `shouldValidate()` và `createValidator().validateConditional()`. Biến này **không** ảnh hưởng đến quá trình xác thực của repository:

- Việc xác thực **đầu vào** của repository được điều khiển bởi tùy chọn cấu hình `validationStrategy` (mặc định là `'strict'`, đặt `'none'` để tắt)
- Việc xác thực **đầu ra** của repository được điều khiển bởi tùy chọn cấu hình `validateDbResults` (mặc định: `NODE_ENV === 'development'`)

```bash
# Always validate, in every environment
KYSERA_VALIDATION_MODE=always

# Never validate
KYSERA_VALIDATION_MODE=never

# Validate only when NODE_ENV=development
KYSERA_VALIDATION_MODE=development

# Never validate (production preset)
KYSERA_VALIDATION_MODE=production
```

Khi biến này không được thiết lập, chế độ sẽ quay về sử dụng `NODE_ENV` (`development` khi `NODE_ENV=development`, ngược lại là `production`).

### Sử dụng getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Định nghĩa Schema {#defining-schemas}

### Entity Schema {#entity-schema}

Đại diện cho toàn bộ thực thể như được lưu trữ trong cơ sở dữ liệu:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Create Schema {#create-schema}

Dùng cho các thao tác thêm mới (loại trừ các trường tự động sinh):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Update Schema {#update-schema}

Dùng cho các thao tác cập nhật (dạng partial của create schema):

<!-- doc-snippet: skip -->
```typescript
const UpdateUserSchema = CreateUserSchema.partial()

// Or with specific requirements
const UpdateUserSchema = z.object({
  email: z.string().email().optional(),
  name: z.string().min(1).max(100).optional()
  // role cannot be updated
})
```

## Trình xác thực tùy chỉnh {#custom-validators}

### Sử dụng createValidator {#using-createvalidator}

<!-- doc-snippet: skip -->
```typescript
import { createValidator } from '@kysera/repository'
import { zodAdapter } from '@kysera/repository'

const userValidator = createValidator(zodAdapter(UserSchema), {
  mode: 'development'
})

// Different validation methods
const user = userValidator.validate(data) // Throws on error
const user = userValidator.validateSafe(data) // Returns null on error
const isValid = userValidator.isValid(data) // Returns boolean
const user = userValidator.validateConditional(data) // Validates based on mode
```

### Phân tích cú pháp an toàn (Safe Parsing) {#safe-parsing}

```typescript
import { safeParse } from '@kysera/repository'
import { zodAdapter } from '@kysera/repository'

const result = safeParse(zodAdapter(UserSchema), data, {
  throwOnError: false,
  logErrors: true
})

if (result) {
  // Use validated data
}
```

## Xác thực tại ranh giới API {#validation-at-api-boundaries}

Luôn xác thực ở tầng API, không chỉ riêng trong các repository:

```typescript
// Good: Validate at API boundary
app.post('/users', async (req, res) => {
  // Validate request body first
  const input = CreateUserSchema.parse(req.body)

  // Repository receives validated data
  const user = await userRepo.create(input)
  res.json(user)
})

// Bad: Relying only on repository validation
app.post('/users', async (req, res) => {
  try {
    const user = await userRepo.create(req.body) // Unvalidated!
    res.json(user)
  } catch (error) {
    res.status(500).json({ error: String(error) }) // Leaks internal errors
  }
})
```

## Các quy tắc xác thực phức tạp {#complex-validation-rules}

### Xác thực chéo giữa các trường {#cross-field-validation}

```typescript
const CreateOrderSchema = z
  .object({
    items: z
      .array(
        z.object({
          productId: z.number(),
          quantity: z.number().min(1)
        })
      )
      .min(1),
    shippingAddress: z.object({
      street: z.string(),
      city: z.string(),
      country: z.string()
    }),
    paymentMethod: z.enum(['card', 'bank_transfer'])
  })
  .refine(data => data.items.reduce((sum, item) => sum + item.quantity, 0) <= 100, {
    message: 'Maximum 100 items per order'
  })
```

### Xác thực bất đồng bộ {#async-validation}

Các refinement bất đồng bộ chỉ dành cho **xác thực độc lập** — các repository phân tích cú pháp đồng bộ và Zod sẽ ném lỗi nếu hàm `parse()` đồng bộ gặp phải một refinement bất đồng bộ. Không truyền schema có refinement bất đồng bộ làm schema `create`/`update` của repository; thay vào đó, hãy xác thực bằng `parseAsync()` tại ranh giới API:

```typescript
const CheckedEmailSchema = z
  .object({
    email: z.string().email(),
    name: z.string().min(1)
  })
  .refine(
    async data => {
      const existing = await userRepo.findByEmail(data.email)
      return !existing
    },
    { message: 'Email already exists' }
  )

// Standalone async validation with parseAsync()
const input = await CheckedEmailSchema.parseAsync(req.body)
const user = await userRepo.create(input)
```

### Xác thực có điều kiện {#conditional-validation}

```typescript
const PaymentSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('card'),
    cardNumber: z.string().length(16),
    expiryDate: z.string()
  }),
  z.object({
    type: z.literal('bank_transfer'),
    accountNumber: z.string(),
    routingNumber: z.string()
  })
])
```

## Xử lý lỗi {#error-handling}

### Xử lý các lỗi xác thực {#handling-validation-errors}

Kysera sử dụng phân tích cú pháp an toàn (safe parsing) để xử lý lỗi xác thực. `ValidationError` là một interface (không phải class), vì vậy bạn không thể dùng `instanceof` với nó.

```typescript
import { createValidator, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1)
})

// Method 1: Use safe validation (recommended)
const validator = createValidator(zodAdapter(CreateUserSchema))
const user = validator.validateSafe(userData)

if (!user) {
  // Validation failed - return 400 Bad Request
} else {
  await userRepo.create(user)
}

// Method 2: Use schema's safeParse directly
const parseResult = zodAdapter(CreateUserSchema).safeParse(userData)

if (!parseResult.success) {
  console.log(parseResult.error) // ValidationError interface
} else {
  await userRepo.create(parseResult.data)
}

// Method 3: Let validation errors throw (from underlying library)
try {
  await userRepo.create(invalidData)
} catch (error) {
  // This will be a ZodError (or error from your validation library)
  // Not a Kysera ValidationError class
  if (error instanceof z.ZodError) {
    console.log(error.issues)
  }
}
```

### Định dạng lỗi xác thực {#formatting-validation-errors}

```typescript
import type { ValidationError } from '@kysera/repository'

const formatValidationError = (error: ValidationError) => {
  return {
    message: error.message,
    errors: error.issues?.map(issue => ({
      field: issue.path.join('.'),
      message: issue.message,
      code: issue.code
    })) || []
  }
}

// Usage with the adapter's safeParse (validateSafe returns `T | null`,
// which carries no error details)
const result = zodAdapter(CreateUserSchema).safeParse(userData)
if (!result.success) {
  const formatted = formatValidationError(result.error)
  res.status(400).json(formatted)
}
```

## Cân nhắc về hiệu năng {#performance-considerations}

### Khi nào nên bỏ qua xác thực kết quả {#when-to-skip-result-validation}

1. **Các truy vấn nội bộ đáng tin cậy**: Dữ liệu từ chính ứng dụng của bạn
2. **Các thao tác thông lượng cao**: Đọc hàng loạt nơi chi phí xác thực ảnh hưởng đáng kể
3. **Môi trường production**: Sử dụng `KYSERA_VALIDATION_MODE=production`

### Khi nào nên giữ xác thực kết quả {#when-to-keep-result-validation}

1. **Môi trường phát triển**: Phát hiện sớm sự không khớp kiểu dữ liệu
2. **Nguồn dữ liệu bên ngoài**: Dữ liệu từ quá trình migration hoặc import
3. **Thay đổi schema**: Sau khi chạy migration cơ sở dữ liệu
4. **Luồng nghiệp vụ quan trọng**: Nơi tính toàn vẹn dữ liệu được đặt lên hàng đầu
