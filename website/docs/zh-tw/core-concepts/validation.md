---
title: "驗證"
description: "Kysera 中的驗證策略"
slug: "/zh-tw/docs/core-concepts/validation"
locale: "zh-tw"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# 驗證 {#validation}


Kysera 採用智慧驗證策略，在型別安全與效能之間取得平衡。驗證整合於資料存取層，並能與基於執行器（executor-based）的架構無縫協作。

## 驗證策略 {#validation-strategy}

### 輸入驗證（一律啟用） {#input-validation-always-enabled}

所有外部輸入都會透過驗證配接器（validation adapter）進行驗證：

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

### 輸出驗證（可設定） {#output-validation-configurable}

可選擇是否驗證資料庫回傳結果：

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

## 驗證模式 {#validation-modes}

`KYSERA_VALIDATION_MODE` 環境變數會控制**獨立驗證輔助函式**——`getValidationMode()`、`shouldValidate()` 以及 `createValidator().validateConditional()`。它**不會**影響儲存庫（repository）驗證：

- 儲存庫**輸入**驗證由 `validationStrategy` 組態選項控制（預設為 `'strict'`，設為 `'none'` 可停用）
- 儲存庫**輸出**驗證由 `validateDbResults` 組態選項控制（預設值：`NODE_ENV === 'development'`）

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

未設定該變數時，模式會退回依據 `NODE_ENV`（當 `NODE_ENV=development` 時為 `development`，否則為 `production`）。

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

## 定義結構描述 {#defining-schemas}

### 實體結構描述 {#entity-schema}

代表儲存於資料庫中的完整實體：

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### 建立結構描述 {#create-schema}

用於新增操作（排除自動產生的欄位）：

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### 更新結構描述 {#update-schema}

用於更新操作（建立結構描述的部分欄位）：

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

## 自訂驗證器 {#custom-validators}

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

## 在 API 邊界進行驗證 {#validation-at-api-boundaries}

請務必在 API 層進行驗證，而非僅在儲存庫中驗證：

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

## 複雜驗證規則 {#complex-validation-rules}

### 跨欄位驗證 {#cross-field-validation}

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

### 非同步驗證 {#async-validation}

非同步精煉（async refinement）**僅適用於獨立驗證**——儲存庫會以同步方式解析，若同步的 `parse()` 遇到非同步精煉，Zod 會擲出錯誤。請勿將包含非同步精煉的結構描述作為儲存庫的 `create`/`update` 結構描述傳入；請改在 API 邊界使用 `parseAsync()` 進行驗證：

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

### 條件式驗證 {#conditional-validation}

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

## 錯誤處理 {#error-handling}

### 處理驗證錯誤 {#handling-validation-errors}

Kysera 使用安全解析進行驗證錯誤處理。`ValidationError` 是一個介面（而非類別），因此您無法對其使用 `instanceof`。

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

### 格式化驗證錯誤 {#formatting-validation-errors}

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

## 效能考量 {#performance-considerations}

### 何時略過結果驗證 {#when-to-skip-result-validation}

1. **受信任的內部查詢**：來自您自己應用程式的資料
2. **高吞吐量操作**：驗證開銷影響顯著的大量讀取作業
3. **正式環境**：使用 `KYSERA_VALIDATION_MODE=production`

### 何時保留結果驗證 {#when-to-keep-result-validation}

1. **開發階段**：提早發現型別不符的問題
2. **外部資料來源**：來自遷移或匯入的資料
3. **結構描述變更**：執行資料庫遷移之後
4. **關鍵路徑**：資料完整性至關重要的場景
