---
title: "バリデーション"
description: "バリデーションユーティリティの API リファレンス"
slug: "/ja/docs/api/repository/validation"
locale: "ja"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# バリデーション {#validation}

複数のバリデーションライブラリに対応した、入力および出力バリデーション用のユーティリティです。

## バリデーションアダプター {#validation-adapters}

Kysera はアダプターを通じて複数のバリデーションライブラリをサポートしています:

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

:::warning{title="自動ラップは行われません"}
ファクトリは生のバリデータースキーマを自動でラップしません。`schemas` の各エントリは `ValidationSchema` インターフェース（`parse` + `safeParse`）を実装している必要があるため、Zod スキーマは `zodAdapter()` で明示的にラップしてください。エクスポートされている `normalizeSchema()` ヘルパーを使えば Zod ライクなスキーマをラップできますが、これが自動的に呼び出されることはありません。
:::

### isValidationSchema {#isvalidationschema}

`ValidationSchema` インターフェースの型ガードです。値が呼び出し可能な `parse` と `safeParse` を持っているかを確認します:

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

環境から現在のバリデーションモードを取得します。

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### 環境変数 {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - `'always'`、`'never'`、`'development'`、または `'production'` を設定します
2. `NODE_ENV` - `KYSERA_VALIDATION_MODE` が設定されていない場合のフォールバックとして使用されます

### 例 {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

バリデーションを有効にすべきかどうかを判定します。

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

### 例 {#example-1}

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

複数のメソッドを持つバリデーションラッパーを作成します。`ValidationSchema` 互換の任意のバリデーターで動作します。

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### 例 {#example-2}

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

オプションのエラーハンドリングを備えた安全なパースを行います。`ValidationSchema` 互換の任意のバリデーターで動作します。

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

### 例 {#example-3}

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

## リポジトリにおけるバリデーション {#validation-in-repositories}

### 入力バリデーション（デフォルトで有効） {#input-validation-on-by-default}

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

入力バリデーションは `validationStrategy: 'none'` で無効に**できます** — その場合、入力はバリデーションされないままデータベースに渡されます。別の信頼境界でデータがすでに検証されている場合を除き、デフォルトの `'strict'` のままにし、信頼できない入力に対しては決して無効にしないでください。

### 出力バリデーション（設定可能） {#output-validation-configurable}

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

## バリデーションモード {#validation-modes}

環境変数 `KYSERA_VALIDATION_MODE`（値: `always`、`never`、`development`、`production`。未設定時は `NODE_ENV` にフォールバック）は、スタンドアロンヘルパーである `shouldValidate()` と `createValidator().validateConditional()` **のみ**を制御し、これらを単一のブール値に解決します:

| モード | `shouldValidate()` の戻り値 |
| ------------- | -------------------------------- |
| `always`      | `true`                           |
| `never`       | `false`                          |
| `development` | `NODE_ENV=development` の場合 `true` |
| `production`  | `false`                          |

ファクトリ経由で作成されたリポジトリは**この変数を決して読み取りません**。リポジトリの動作はリポジトリごとに設定されます。`validationStrategy`（デフォルト `'strict'` \| `'none'`）が入力バリデーションを制御し、`validateDbResults`（デフォルト: `NODE_ENV === 'development'`）が `schemas.entity` に対する出力バリデーションを制御します。

## エラーハンドリング {#error-handling}

アダプターは `parse()` から基盤ライブラリのエラーをそのまま再スローします — `zodAdapter` の場合は `ZodError` になります:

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

例外をスローしないフロー向けに、`safeParse()` は正規化されたエラー形式を返します。どちらの型も `@kysera/repository` に存在し（`@kysera/core` は `ValidationErrorCodes` のみをエクスポートします）、`ValidationError` はインターフェースであるため `instanceof` では使用できません:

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

## ベストプラクティス {#best-practices}

### 1. スキーマを分離する {#1-separate-schemas}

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

### 2. 境界でバリデーションする {#2-validate-at-boundaries}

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

### 3. 適用される箇所でバリデーションを設定する {#3-configure-validation-where-it-applies}

リポジトリでは、リポジトリごとのオプションを使用してください — 環境変数はリポジトリに影響しません:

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

`KYSERA_VALIDATION_MODE` は、スタンドアロンヘルパー（`shouldValidate()`、`createValidator().validateConditional()`）上に構築されたコード専用にしてください:

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
