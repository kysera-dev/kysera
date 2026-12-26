---
title: "バリデーション"
description: "Kysera におけるバリデーション戦略"
slug: "/ja/docs/core-concepts/validation"
locale: "ja"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# バリデーション {#validation}

Kysera は型安全性とパフォーマンスのバランスを取るスマートなバリデーション戦略を採用しています。バリデーションはデータアクセス層に統合されており、エグゼキューターベースのアーキテクチャとシームレスに連携します。

## バリデーション戦略 {#validation-strategy}

### 入力バリデーション（常に有効） {#input-validation-always-enabled}

すべての外部入力はバリデーションアダプターを使用して検証されます:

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

### 出力バリデーション（設定可能） {#output-validation-configurable}

データベースの結果はオプションで検証できます:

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

## バリデーションモード {#validation-modes}

`KYSERA_VALIDATION_MODE` 環境変数は、**スタンドアロンバリデーションヘルパー**（`getValidationMode()`、`shouldValidate()`、`createValidator().validateConditional()`）を制御します。リポジトリのバリデーションには**影響しません**:

- リポジトリの**入力**バリデーションは `validationStrategy` 設定オプションで制御されます（デフォルトは `'strict'`、無効化する場合は `'none'`）
- リポジトリの**出力**バリデーションは `validateDbResults` 設定オプションで制御されます（デフォルトは `NODE_ENV === 'development'`）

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

この変数が設定されていない場合、モードは `NODE_ENV` にフォールバックします（`NODE_ENV=development` の場合は `development`、それ以外の場合は `production`）。

### getValidationMode の使用 {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## スキーマの定義 {#defining-schemas}

### エンティティスキーマ {#entity-schema}

データベースに格納される完全なエンティティを表します:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### 作成スキーマ {#create-schema}

挿入操作用です（自動生成フィールドを除外します）:

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### 更新スキーマ {#update-schema}

更新操作用です（作成スキーマの部分型）:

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

## カスタムバリデータ {#custom-validators}

### createValidator の使用 {#using-createvalidator}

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

### 安全なパース {#safe-parsing}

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

## API 境界でのバリデーション {#validation-at-api-boundaries}

リポジトリ内だけでなく、常に API 層でバリデーションを実行してください:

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

## 複雑なバリデーションルール {#complex-validation-rules}

### クロスフィールドバリデーション {#cross-field-validation}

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

### 非同期バリデーション {#async-validation}

非同期リファインメントは**スタンドアロンバリデーション専用**です。リポジトリは同期的にパースするため、同期的な `parse()` が非同期リファインメントに到達すると Zod が例外をスローします。リポジトリの `create` / `update` スキーマとして非同期リファインメントを含むスキーマを渡さないでください。代わりに API 境界で `parseAsync()` を使って検証してください:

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

### 条件付きバリデーション {#conditional-validation}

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

## エラーハンドリング {#error-handling}

### バリデーションエラーのハンドリング {#handling-validation-errors}

Kysera はバリデーションエラーのハンドリングに安全なパースを使用します。`ValidationError` はクラスではなくインターフェースであるため、`instanceof` は使用できません。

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

### バリデーションエラーのフォーマット {#formatting-validation-errors}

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

## パフォーマンスに関する考慮事項 {#performance-considerations}

### 結果のバリデーションをスキップすべきケース {#when-to-skip-result-validation}

1. **信頼できる内部クエリ**: 自身のアプリケーションからのデータ
2. **高スループット操作**: バリデーションのオーバーヘッドが問題になる一括読み取り
3. **本番環境**: `KYSERA_VALIDATION_MODE=production` を使用

### 結果のバリデーションを維持すべきケース {#when-to-keep-result-validation}

1. **開発時**: 型の不一致を早期に検出
2. **外部データソース**: マイグレーションやインポートからのデータ
3. **スキーマ変更時**: データベースマイグレーション後
4. **クリティカルなパス**: データ整合性が最優先となる箇所
