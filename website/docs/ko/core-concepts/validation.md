---
title: "유효성 검사"
description: "Kysera의 유효성 검사 전략"
slug: "/ko/docs/core-concepts/validation"
locale: "ko"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# 유효성 검사 {#validation}


Kysera는 타입 안전성과 성능의 균형을 맞추는 스마트 유효성 검사 전략을 사용합니다. 유효성 검사는 데이터 액세스 계층에 통합되어 있으며 실행기(executor) 기반 아키텍처와 매끄럽게 연동됩니다.

## 유효성 검사 전략 {#validation-strategy}

### 입력 유효성 검사(항상 활성화) {#input-validation-always-enabled}

모든 외부 입력은 유효성 검사 어댑터를 사용하여 검증됩니다:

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

### 출력 유효성 검사(설정 가능) {#output-validation-configurable}

데이터베이스 결과는 선택적으로 유효성을 검사할 수 있습니다:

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

## 유효성 검사 모드 {#validation-modes}

`KYSERA_VALIDATION_MODE` 환경 변수는 **독립형 유효성 검사 헬퍼**인 `getValidationMode()`, `shouldValidate()`, `createValidator().validateConditional()`을 제어합니다. 리포지토리 유효성 검사에는 영향을 주지 **않습니다**:

- 리포지토리 **입력** 유효성 검사는 `validationStrategy` 설정 옵션으로 제어됩니다(기본값은 `'strict'`, 비활성화하려면 `'none'`)
- 리포지토리 **출력** 유효성 검사는 `validateDbResults` 설정 옵션으로 제어됩니다(기본값: `NODE_ENV === 'development'`)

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

변수가 설정되지 않은 경우 모드는 `NODE_ENV`로 폴백됩니다(`NODE_ENV=development`일 때는 `development`, 그 외에는 `production`).

### getValidationMode 사용하기 {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## 스키마 정의 {#defining-schemas}

### 엔티티 스키마 {#entity-schema}

데이터베이스에 저장된 전체 엔티티를 나타냅니다:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### 생성 스키마 {#create-schema}

삽입(insert) 작업을 위한 스키마입니다(자동 생성 필드 제외):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### 수정 스키마 {#update-schema}

수정(update) 작업을 위한 스키마입니다(생성 스키마의 partial):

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

## 커스텀 검사기 {#custom-validators}

### createValidator 사용하기 {#using-createvalidator}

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

### 안전한 파싱 {#safe-parsing}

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

## API 경계에서의 유효성 검사 {#validation-at-api-boundaries}

리포지토리뿐만 아니라 항상 API 계층에서도 유효성을 검사하세요:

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

## 복잡한 유효성 검사 규칙 {#complex-validation-rules}

### 교차 필드 유효성 검사 {#cross-field-validation}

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

### 비동기 유효성 검사 {#async-validation}

비동기 정제(refinement)는 **독립형 유효성 검사 전용**입니다. 리포지토리는 동기적으로 파싱하므로 동기 `parse()`가 비동기 정제를 만나면 Zod가 예외를 발생시킵니다. 비동기 정제가 포함된 스키마를 리포지토리의 `create`/`update` 스키마로 전달하지 말고, API 경계에서 `parseAsync()`로 검증하세요:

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

### 조건부 유효성 검사 {#conditional-validation}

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

## 오류 처리 {#error-handling}

### 유효성 검사 오류 처리 {#handling-validation-errors}

Kysera는 유효성 검사 오류 처리를 위해 안전한 파싱을 사용합니다. `ValidationError`는 클래스가 아닌 인터페이스이므로 `instanceof`와 함께 사용할 수 없습니다.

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

### 유효성 검사 오류 포맷팅 {#formatting-validation-errors}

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

## 성능 고려 사항 {#performance-considerations}

### 결과 유효성 검사를 건너뛰어야 하는 경우 {#when-to-skip-result-validation}

1. **신뢰할 수 있는 내부 쿼리**: 자체 애플리케이션에서 생성된 데이터
2. **고처리량 작업**: 유효성 검사 오버헤드가 중요한 대량 읽기 작업
3. **프로덕션 환경**: `KYSERA_VALIDATION_MODE=production` 사용

### 결과 유효성 검사를 유지해야 하는 경우 {#when-to-keep-result-validation}

1. **개발 환경**: 타입 불일치를 조기에 포착
2. **외부 데이터 소스**: 마이그레이션이나 가져오기(import)를 통해 들어온 데이터
3. **스키마 변경**: 데이터베이스 마이그레이션 이후
4. **핵심 경로**: 데이터 무결성이 최우선인 경우
