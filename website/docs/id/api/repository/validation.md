---
title: "Validasi"
description: "Referensi API utilitas validasi"
slug: "/id/docs/api/repository/validation"
locale: "id"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Validasi {#validation}

Utilitas untuk validasi input dan output dengan dukungan untuk berbagai pustaka validasi.

## Adapter Validasi {#validation-adapters}

Kysera mendukung berbagai pustaka validasi melalui adapter:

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

:::warning{title="Tanpa pembungkusan otomatis"}
Factory tidak pernah membungkus skema validator mentah secara otomatis: entri `schemas` harus mengimplementasikan antarmuka `ValidationSchema` (`parse` + `safeParse`), jadi bungkus skema Zod dengan `zodAdapter()` secara eksplisit. Helper `normalizeSchema()` yang diekspor dapat membungkus skema mirip Zod untuk Anda, tetapi tidak pernah dipanggil secara otomatis.
:::

### isValidationSchema {#isvalidationschema}

Type guard untuk antarmuka `ValidationSchema` — memeriksa apakah suatu nilai memiliki `parse` dan `safeParse` yang dapat dipanggil:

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

Mendapatkan mode validasi saat ini dari lingkungan.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Variabel Lingkungan {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - Diatur ke `'always'`, `'never'`, `'development'`, atau `'production'`
2. `NODE_ENV` - Digunakan sebagai fallback ketika `KYSERA_VALIDATION_MODE` tidak diatur

### Contoh {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Menentukan apakah validasi harus diaktifkan.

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

### Contoh {#example-1}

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

Membuat pembungkus validasi dengan beberapa metode. Bekerja dengan validator apa pun yang kompatibel dengan `ValidationSchema`.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Contoh {#example-2}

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

Penguraian yang aman dengan penanganan error opsional. Bekerja dengan validator apa pun yang kompatibel dengan `ValidationSchema`.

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

### Contoh {#example-3}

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

## Validasi di Repository {#validation-in-repositories}

### Validasi Input (Aktif Secara Default) {#input-validation-on-by-default}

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

Validasi input **dapat** dinonaktifkan dengan `validationStrategy: 'none'` — input kemudian diteruskan ke database tanpa divalidasi. Pertahankan default `'strict'` kecuali data sudah divalidasi pada batas kepercayaan lain, dan jangan pernah menonaktifkannya untuk input yang tidak tepercaya.

### Validasi Output (Dapat Dikonfigurasi) {#output-validation-configurable}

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

## Mode Validasi {#validation-modes}

Variabel lingkungan `KYSERA_VALIDATION_MODE` (nilai: `always`, `never`, `development`, `production`; fallback ke `NODE_ENV`) **hanya** mengendalikan helper mandiri `shouldValidate()` dan `createValidator().validateConditional()`, yang menyelesaikannya menjadi satu nilai boolean:

| Mode          | Nilai kembalian `shouldValidate()` |
| ------------- | ---------------------------------- |
| `always`      | `true`                             |
| `never`       | `false`                            |
| `development` | `true` jika `NODE_ENV=development` |
| `production`  | `false`                            |

Repository yang dibuat melalui factory **tidak pernah membaca variabel ini**. Perilakunya diatur per repository: `validationStrategy` (default `'strict'` \| `'none'`) mengontrol validasi input, dan `validateDbResults` (default: `NODE_ENV === 'development'`) mengontrol validasi output terhadap `schemas.entity`.

## Penanganan Error {#error-handling}

Adapter melempar ulang error dari pustaka yang mendasarinya dari `parse()` — dengan `zodAdapter`, error tersebut adalah `ZodError`:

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

Untuk alur tanpa pelemparan error, `safeParse()` mengembalikan bentuk error yang dinormalisasi. Kedua tipe berada di `@kysera/repository` (bukan `@kysera/core`, yang hanya mengekspor `ValidationErrorCodes`), dan `ValidationError` adalah sebuah antarmuka — tidak dapat digunakan dengan `instanceof`:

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

## Praktik Terbaik {#best-practices}

### 1. Pisahkan Skema {#1-separate-schemas}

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

### 2. Validasi di Batas Sistem {#2-validate-at-boundaries}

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

### 3. Konfigurasikan Validasi di Tempat yang Berlaku {#3-configure-validation-where-it-applies}

Untuk repository, gunakan opsi per-repository — variabel lingkungan tidak berpengaruh padanya:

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

Cadangkan `KYSERA_VALIDATION_MODE` untuk kode yang dibangun di atas helper mandiri (`shouldValidate()`, `createValidator().validateConditional()`):

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
