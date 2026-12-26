---
title: "驗證"
description: "驗證工具程式 API 參考文件"
slug: "/zh-tw/docs/api/repository/validation"
locale: "zh-tw"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# 驗證 {#validation}

提供支援多種驗證函式庫的輸入與輸出驗證工具。

## 驗證配接器 {#validation-adapters}

Kysera 透過配接器（adapters）支援多種驗證函式庫：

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

:::warning{title="不會自動包裝"}
工廠函式永遠不會自動包裝原始驗證器結構描述：`schemas` 的項目必須實作 `ValidationSchema` 介面（`parse` + `safeParse`），因此請明確使用 `zodAdapter()` 來包裝 Zod 結構描述。匯出的 `normalizeSchema()` 輔助函式可協助您包裝類 Zod 結構描述，但系統絕不會自動呼叫它。
:::

### isValidationSchema {#isvalidationschema}

`ValidationSchema` 介面的型別守衛（type guard）— 用於檢查值是否具備可呼叫的 `parse` 與 `safeParse` 方法：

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

從環境取得目前的驗證模式。

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### 環境變數 {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - 設為 `'always'`、`'never'`、`'development'` 或 `'production'`
2. `NODE_ENV` - 當未設定 `KYSERA_VALIDATION_MODE` 時作為備援（fallback）使用

### 範例 {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

判斷是否應啟用驗證。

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

### 範例 {#example-1}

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

建立具備多種方法的驗證包裝器，可搭配任何相容於 `ValidationSchema` 的驗證器使用。

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### 範例 {#example-2}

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

具備可選錯誤處理的安全解析工具，可搭配任何相容於 `ValidationSchema` 的驗證器使用。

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

### 範例 {#example-3}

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

## Repository 中的驗證 {#validation-in-repositories}

### 輸入驗證（預設開啟） {#input-validation-on-by-default}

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

輸入驗證**可以**透過 `validationStrategy: 'none'` 停用 — 停用後，輸入資料將未經驗證直接傳遞至資料庫。除非資料已在其他信任邊界（trust boundary）完成驗證，否則請保留預設值 `'strict'`，且絕不可對未受信任的輸入停用驗證。

### 輸出驗證（可設定） {#output-validation-configurable}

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

## 驗證模式 {#validation-modes}

`KYSERA_VALIDATION_MODE` 環境變數（可用值：`always`、`never`、`development`、`production`；未設定時備援至 `NODE_ENV`）**僅**控制獨立輔助函式 `shouldValidate()` 與 `createValidator().validateConditional()`，將其解析為單一布林值：

| 模式 | `shouldValidate()` 回傳值 |
| ---- | ------------------------- |
| `always` | `true` |
| `never` | `false` |
| `development` | 若 `NODE_ENV=development` 則為 `true` |
| `production` | `false` |

透過工廠函式建立的 repository **永遠不會讀取此變數**。其行為由每個 repository 個別設定：`validationStrategy`（預設 `'strict'` \| `'none'`）控制輸入驗證，而 `validateDbResults`（預設為 `NODE_ENV === 'development'`）則控制是否依據 `schemas.entity` 進行輸出驗證。

## 錯誤處理 {#error-handling}

配接器會在 `parse()` 中重新拋出底層函式庫的錯誤 — 使用 `zodAdapter` 時即為 `ZodError`：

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

針對不拋出例外的流程，`safeParse()` 會回傳正規化後的錯誤結構。這兩個型別皆位於 `@kysera/repository`（而非僅匯出 `ValidationErrorCodes` 的 `@kysera/core`），且 `ValidationError` 為介面（interface）— 無法搭配 `instanceof` 使用：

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

## 最佳實務 {#best-practices}

### 1. 分離結構描述 {#1-separate-schemas}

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

### 2. 在邊界進行驗證 {#2-validate-at-boundaries}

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

### 3. 在適用之處設定驗證選項 {#3-configure-validation-where-it-applies}

對於 repository，請使用個別 repository 的選項 — 環境變數對其不具任何影響：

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

將 `KYSERA_VALIDATION_MODE` 保留給基於獨立輔助函式（`shouldValidate()`、`createValidator().validateConditional()`）建構的程式碼使用：

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
