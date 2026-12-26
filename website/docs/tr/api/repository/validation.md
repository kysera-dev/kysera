---
title: "Doğrulama"
description: "Doğrulama yardımcıları API referansı"
slug: "/tr/docs/api/repository/validation"
locale: "tr"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Doğrulama {#validation}

Birden fazla doğrulama kütüphanesi desteğiyle girdi ve çıktı doğrulama yardımcıları.

## Doğrulama Adaptörleri {#validation-adapters}

Kysera, adaptörler aracılığıyla birden fazla doğrulama kütüphanesini destekler:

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

:::warning{title="Otomatik sarmalama yapılmaz"}
Fabrika fonksiyonu ham doğrulayıcı şemalarını hiçbir zaman otomatik olarak sarmalamaz: `schemas` girdileri `ValidationSchema` arayüzünü (`parse` + `safeParse`) uygulamalıdır; bu nedenle Zod şemalarını `zodAdapter()` ile açıkça sarmalayın. Dışa aktarılan `normalizeSchema()` yardımcısı Zod benzeri bir şemayı sizin için sarmalayabilir, ancak asla otomatik olarak çağrılmaz.
:::

### isValidationSchema {#isvalidationschema}

`ValidationSchema` arayüzü için tip koruyucusu (type guard) — bir değerin çağrılabilir `parse` ve `safeParse` metotlarına sahip olup olmadığını kontrol eder:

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

Ortamdan geçerli doğrulama modunu alın.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Ortam Değişkenleri {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - `'always'`, `'never'`, `'development'` veya `'production'` olarak ayarlanır
2. `NODE_ENV` - `KYSERA_VALIDATION_MODE` ayarlanmadığında yedek (fallback) olarak kullanılır

### Örnek {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Doğrulamanın etkinleştirilip etkinleştirilmeyeceğini belirleyin.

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

### Örnek {#example-1}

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

Birden fazla metot içeren bir doğrulama sarmalayıcısı oluşturun. `ValidationSchema` ile uyumlu herhangi bir doğrulayıcı ile çalışır.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Örnek {#example-2}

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

İsteğe bağlı hata yönetimiyle güvenli ayrıştırma (parsing). `ValidationSchema` ile uyumlu herhangi bir doğrulayıcı ile çalışır.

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

### Örnek {#example-3}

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

## Repository'lerde Doğrulama {#validation-in-repositories}

### Girdi Doğrulama (Varsayılan Olarak Açık) {#input-validation-on-by-default}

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

Girdi doğrulama `validationStrategy: 'none'` ile devre dışı **bırakılabilir** — bu durumda girdiler doğrulanmadan veritabanına iletilir. Veri başka bir güven sınırında zaten doğrulanmış olmadığı sürece varsayılan `'strict'` ayarını koruyun ve güvenilmeyen girdiler için kesinlikle devre dışı bırakmayın.

### Çıktı Doğrulama (Yapılandırılabilir) {#output-validation-configurable}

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

## Doğrulama Modları {#validation-modes}

`KYSERA_VALIDATION_MODE` ortam değişkeni (değerler: `always`, `never`, `development`, `production`; yoksa `NODE_ENV` değerine düşer) **yalnızca** tek bir boolean döndüren bağımsız `shouldValidate()` ve `createValidator().validateConditional()` yardımcılarını yönetir:

| Mod           | `shouldValidate()` dönüş değeri   |
| ------------- | --------------------------------- |
| `always`      | `true`                            |
| `never`       | `false`                           |
| `development` | `NODE_ENV=development` ise `true` |
| `production`  | `false`                           |

Fabrika aracılığıyla oluşturulan repository'ler **bu değişkeni hiçbir zaman okumaz**. Davranışları repository başına ayarlanır: `validationStrategy` (varsayılan `'strict'` \| `'none'`) girdi doğrulamasını kontrol eder, `validateDbResults` (varsayılan: `NODE_ENV === 'development'`) ise `schemas.entity` şemasına karşı çıktı doğrulamasını kontrol eder.

## Hata Yönetimi {#error-handling}

Adaptörler `parse()` içerisinden altta yatan kütüphanenin hatasını yeniden fırlatır — `zodAdapter` ile bu bir `ZodError` olur:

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

Hata fırlatmayan akışlar için `safeParse()` normalize edilmiş bir hata yapısı döndürür. Her iki tip de `@kysera/repository` içinde yer alır (yalnızca `ValidationErrorCodes` dışa aktaran `@kysera/core` içinde değil) ve `ValidationError` bir arayüzdür — `instanceof` ile kullanılamaz:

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

## En İyi Uygulamalar {#best-practices}

### 1. Ayrı Şemalar Kullanın {#1-separate-schemas}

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

### 2. Sınır Noktalarında Doğrulama Yapın {#2-validate-at-boundaries}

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

### 3. Doğrulamayı Uygulandığı Yerde Yapılandırın {#3-configure-validation-where-it-applies}

Repository'ler için repository başına seçenekleri kullanın — ortam değişkenlerinin bunlar üzerinde hiçbir etkisi yoktur:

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

`KYSERA_VALIDATION_MODE` değişkenini bağımsız yardımcılar (`shouldValidate()`, `createValidator().validateConditional()`) üzerine kurulu kodlar için saklayın:

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
