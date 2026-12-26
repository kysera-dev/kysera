---
title: "数据校验"
description: "校验工具函数 API 参考"
slug: "/zh/docs/api/repository/validation"
locale: "zh"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# 数据校验 {#validation}

用于输入和输出校验的工具函数，支持多种校验库。

## 校验适配器 {#validation-adapters}

Kysera 通过适配器支持多种校验库：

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

:::warning{title="不会自动包装"}
工厂函数永远不会自动包装原始校验器 Schema：`schemas` 中的各项必须实现
`ValidationSchema` 接口（`parse` + `safeParse`），因此请使用 `zodAdapter()`
显式包装 Zod Schema。导出的 `normalizeSchema()` 辅助函数可以帮你包装类 Zod
的 Schema，但它永远不会被自动调用。
:::

### isValidationSchema {#isvalidationschema}

`ValidationSchema` 接口的类型守卫——用于检查一个值是否具有可调用的 `parse` 和 `safeParse` 方法：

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

从环境变量获取当前的校验模式。

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### 环境变量 {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - 可设置为 `'always'`、`'never'`、`'development'` 或 `'production'`
2. `NODE_ENV` - 当未设置 `KYSERA_VALIDATION_MODE` 时作为回退值

### 示例 {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

判断是否应启用校验。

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

### 示例 {#example-1}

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

创建带有多种方法的校验器包装对象，适用于任何兼容 `ValidationSchema` 的校验器。

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### 示例 {#example-2}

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

带有可选错误处理的安全解析，适用于任何兼容 `ValidationSchema` 的校验器。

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

### 示例 {#example-3}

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

## Repository 中的校验 {#validation-in-repositories}

### 输入校验（默认开启） {#input-validation-on-by-default}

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

输入校验**可以**通过 `validationStrategy: 'none'` 禁用——此时输入数据将不经校验直接传给数据库。除非数据已在其他信任边界完成校验，否则请保留默认的 `'strict'`，切勿对不受信任的输入禁用校验。

### 输出校验（可配置） {#output-validation-configurable}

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

## 校验模式 {#validation-modes}

`KYSERA_VALIDATION_MODE` 环境变量（可选值：`always`、`never`、`development`、`production`；未设置时回退到 `NODE_ENV`）**仅**作用于独立辅助函数 `shouldValidate()` 和 `createValidator().validateConditional()`，它们会将其解析为单个布尔值：

| 模式          | `shouldValidate()` 返回值            |
| ------------- | ------------------------------------ |
| `always`      | `true`                               |
| `never`       | `false`                              |
| `development` | 若 `NODE_ENV=development` 则为 `true` |
| `production`  | `false`                              |

通过工厂函数创建的 Repository **永远不会读取该环境变量**。它们的行为按 Repository 单独配置：`validationStrategy`（默认为 `'strict'` \| `'none'`）控制输入校验，而 `validateDbResults`（默认为 `NODE_ENV === 'development'`）控制是否根据 `schemas.entity` 校验输出结果。

## 错误处理 {#error-handling}

适配器会从 `parse()` 中直接重新抛出底层校验库的错误——使用 `zodAdapter` 时即抛出 `ZodError`：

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

对于不抛出异常的流程，`safeParse()` 会返回统一格式的错误对象。这两个类型均位于 `@kysera/repository`（而不是仅导出 `ValidationErrorCodes` 的 `@kysera/core`），并且 `ValidationError` 是一个接口——无法用于 `instanceof` 判断：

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

## 最佳实践 {#best-practices}

### 1. 分离 Schema {#1-separate-schemas}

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

### 2. 在边界处校验 {#2-validate-at-boundaries}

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

### 3. 在生效位置配置校验 {#3-configure-validation-where-it-applies}

对于 Repository，请使用单实例配置项——环境变量对其不产生任何影响：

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

仅将 `KYSERA_VALIDATION_MODE` 用于基于独立辅助函数（`shouldValidate()`、`createValidator().validateConditional()`）构建的代码：

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
