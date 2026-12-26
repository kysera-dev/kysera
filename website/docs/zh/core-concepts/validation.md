---
title: "验证"
description: "Kysera 中的数据验证策略与实践"
slug: "/zh/docs/core-concepts/validation"
locale: "zh"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# 验证 {#validation}


Kysera 采用智能验证策略，在类型安全与性能之间取得平衡。验证集成在数据访问层，并与基于执行器（executor）的架构无缝协作。

## 验证策略 {#validation-strategy}

### 输入验证（始终启用） {#input-validation-always-enabled}

所有外部输入都会通过验证适配器进行验证：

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

### 输出验证（可配置） {#output-validation-configurable}

数据库查询结果可以按需进行验证：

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

## 验证模式 {#validation-modes}

`KYSERA_VALIDATION_MODE` 环境变量用于控制**独立验证辅助函数**——`getValidationMode()`、`shouldValidate()` 和 `createValidator().validateConditional()`。它**不会**影响仓储（repository）的验证行为：

- 仓储**输入**验证由 `validationStrategy` 配置项控制（默认为 `'strict'`，设为 `'none'` 可禁用）
- 仓储**输出**验证由 `validateDbResults` 配置项控制（默认值：`NODE_ENV === 'development'`）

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

未设置该环境变量时，模式会回退到 `NODE_ENV`（当 `NODE_ENV=development` 时为 `development`，否则为 `production`）。

### 使用 getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## 定义 Schema {#defining-schemas}

### 实体 Schema {#entity-schema}

表示数据库中存储的完整实体：

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### 创建 Schema {#create-schema}

用于插入操作（排除自动生成的字段）：

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### 更新 Schema {#update-schema}

用于更新操作（创建 schema 的部分字段可选版本）：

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

## 自定义验证器 {#custom-validators}

### 使用 createValidator {#using-createvalidator}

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

### 安全解析 {#safe-parsing}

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

## 在 API 边界进行验证 {#validation-at-api-boundaries}

请始终在 API 层进行验证，而不仅仅依赖仓储层：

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

## 复杂验证规则 {#complex-validation-rules}

### 跨字段验证 {#cross-field-validation}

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

### 异步验证 {#async-validation}

异步校验规则（async refinement）**仅用于独立验证**——仓储采用同步解析，如果同步的 `parse()` 遇到异步校验规则，Zod 会抛出异常。请勿将带有异步校验规则的 schema 作为仓储的 `create`/`update` schema 传入；应改为在 API 边界处使用 `parseAsync()` 进行验证：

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

### 条件验证 {#conditional-validation}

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

## 错误处理 {#error-handling}

### 处理验证错误 {#handling-validation-errors}

Kysera 使用安全解析来处理验证错误。`ValidationError` 是一个接口（而非类），因此不能对它使用 `instanceof`。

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

### 格式化验证错误 {#formatting-validation-errors}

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

## 性能考量 {#performance-considerations}

### 何时跳过结果验证 {#when-to-skip-result-validation}

1. **受信任的内部查询**：来自你自身应用程序的数据
2. **高吞吐量操作**：验证开销会影响性能的大批量读取
3. **生产环境**：使用 `KYSERA_VALIDATION_MODE=production`

### 何时保留结果验证 {#when-to-keep-result-validation}

1. **开发环境**：尽早捕获类型不匹配问题
2. **外部数据源**：来自数据迁移或导入的数据
3. **Schema 变更后**：执行数据库迁移之后
4. **关键路径**：数据完整性至关重要的场景
