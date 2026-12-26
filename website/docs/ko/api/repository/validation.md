---
title: "유효성 검사"
description: "유효성 검사 유틸리티 API 레퍼런스"
slug: "/ko/docs/api/repository/validation"
locale: "ko"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# 유효성 검사 {#validation}

여러 유효성 검사 라이브러리를 지원하는 입출력 유효성 검사 유틸리티입니다.

## 유효성 검사 어댑터 {#validation-adapters}

Kysera는 어댑터를 통해 여러 유효성 검사 라이브러리를 지원합니다:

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

:::warning{title="자동 래핑 미지원"}
팩토리는 원시 유효성 검사기 스키마를 자동으로 래핑하지 않습니다. `schemas` 항목은 `ValidationSchema` 인터페이스(`parse` + `safeParse`)를 구현해야 하므로, Zod 스키마는 `zodAdapter()`로 명시적으로 래핑하세요. 내보내진 `normalizeSchema()` 헬퍼를 사용해 Zod 유사 스키마를 래핑할 수 있지만, 이 함수는 자동으로 호출되지 않습니다.
:::

### isValidationSchema {#isvalidationschema}

`ValidationSchema` 인터페이스를 위한 타입 가드로, 값이 호출 가능한 `parse`와 `safeParse`를 가지고 있는지 확인합니다:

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

환경 설정에서 현재 유효성 검사 모드를 가져옵니다.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### 환경 변수 {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - `'always'`, `'never'`, `'development'`, 또는 `'production'`으로 설정
2. `NODE_ENV` - `KYSERA_VALIDATION_MODE`가 설정되지 않았을 때 폴백으로 사용

### 예제 {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

유효성 검사를 활성화해야 하는지 판단합니다.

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

### 예제 {#example-1}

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

여러 메서드를 갖춘 유효성 검사 래퍼를 생성합니다. `ValidationSchema`와 호환되는 모든 유효성 검사기에서 동작합니다.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### 예제 {#example-2}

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

선택적 오류 처리를 지원하는 안전한 파싱 함수입니다. `ValidationSchema`와 호환되는 모든 유효성 검사기에서 동작합니다.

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

### 예제 {#example-3}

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

## 리포지토리에서의 유효성 검사 {#validation-in-repositories}

### 입력 유효성 검사 (기본 활성화) {#input-validation-on-by-default}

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

입력 유효성 검사는 `validationStrategy: 'none'`으로 비활성화**할 수 있으며**, 이 경우 입력이 검증 없이 데이터베이스로 전달됩니다. 데이터가 이미 다른 신뢰 경계에서 검증된 경우가 아니라면 기본값 `'strict'`를 유지하고, 신뢰할 수 없는 입력에 대해서는 절대 비활성화하지 마세요.

### 출력 유효성 검사 (설정 가능) {#output-validation-configurable}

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

## 유효성 검사 모드 {#validation-modes}

`KYSERA_VALIDATION_MODE` 환경 변수(값: `always`, `never`, `development`, `production`; 설정되지 않으면 `NODE_ENV`로 폴백)는 독립 실행형 헬퍼인 `shouldValidate()`와 `createValidator().validateConditional()`**에만** 적용되며, 이를 단일 불리언 값으로 해석합니다:

| 모드 | `shouldValidate()` 반환값 |
| ------------- | -------------------------------- |
| `always` | `true` |
| `never` | `false` |
| `development` | `NODE_ENV=development`인 경우 `true` |
| `production` | `false` |

팩토리를 통해 생성된 리포지토리는 **이 변수를 절대 읽지 않습니다**. 리포지토리의 동작은 각 리포지토리 단위로 설정됩니다. `validationStrategy`(기본값 `'strict'` \| `'none'`)는 입력 유효성 검사를 제어하고, `validateDbResults`(기본값: `NODE_ENV === 'development'`)는 `schemas.entity`를 기준으로 출력 유효성 검사를 제어합니다.

## 오류 처리 {#error-handling}

어댑터는 `parse()`에서 기반 라이브러리의 오류를 그대로 다시 던집니다(`zodAdapter`의 경우 `ZodError`가 됩니다):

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

예외를 던지지 않는 흐름에서는 `safeParse()`가 정규화된 오류 형태를 반환합니다. 두 타입 모두 `@kysera/repository`에 정의되어 있으며(`@kysera/core`는 `ValidationErrorCodes`만 내보냄), `ValidationError`는 인터페이스이므로 `instanceof`와 함께 사용할 수 없습니다:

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

## 모범 사례 {#best-practices}

### 1. 스키마 분리 {#1-separate-schemas}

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

### 2. 경계에서 유효성 검사 수행 {#2-validate-at-boundaries}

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

### 3. 적용 대상에 맞게 유효성 검사 설정 {#3-configure-validation-where-it-applies}

리포지토리의 경우 리포지토리별 옵션을 사용하세요. 환경 변수는 리포지토리에 영향을 주지 않습니다:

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

`KYSERA_VALIDATION_MODE`는 독립 실행형 헬퍼(`shouldValidate()`, `createValidator().validateConditional()`)를 기반으로 작성된 코드를 위해서만 사용하세요:

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
