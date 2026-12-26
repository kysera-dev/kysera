---
title: "Validasi"
description: "Strategi validasi di Kysera"
slug: "/id/docs/core-concepts/validation"
locale: "id"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Validasi {#validation}


Kysera menggunakan strategi validasi cerdas yang menyeimbangkan keamanan tipe dengan performa. Validasi terintegrasi pada lapisan akses data dan bekerja mulus dengan arsitektur berbasis eksekutor.

## Strategi Validasi {#validation-strategy}

### Validasi Input (Selalu Diaktifkan) {#input-validation-always-enabled}

Semua input eksternal divalidasi menggunakan adaptor validasi:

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

### Validasi Output (Dapat Dikonfigurasi) {#output-validation-configurable}

Hasil database dapat divalidasi secara opsional:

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

## Mode Validasi {#validation-modes}

Variabel lingkungan `KYSERA_VALIDATION_MODE` mengontrol **helper validasi mandiri** — `getValidationMode()`, `shouldValidate()`, dan `createValidator().validateConditional()`. Variabel ini **tidak** memengaruhi validasi repositori:

- Validasi **input** repositori dikontrol oleh opsi konfigurasi `validationStrategy` (default `'strict'`, `'none'` untuk menonaktifkan)
- Validasi **output** repositori dikontrol oleh opsi konfigurasi `validateDbResults` (default: `NODE_ENV === 'development'`)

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

Ketika variabel tidak diatur, mode akan kembali ke `NODE_ENV` (`development` jika `NODE_ENV=development`, selain itu `production`).

### Menggunakan getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Mendefinisikan Skema {#defining-schemas}

### Skema Entitas {#entity-schema}

Merepresentasikan entitas lengkap sebagaimana tersimpan di database:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Skema Create {#create-schema}

Untuk operasi insert (mengecualikan kolom yang dibuat otomatis):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Skema Update {#update-schema}

Untuk operasi update (parsial dari skema create):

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

## Validator Kustom {#custom-validators}

### Menggunakan createValidator {#using-createvalidator}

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

### Safe Parsing {#safe-parsing}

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

## Validasi pada Batas API {#validation-at-api-boundaries}

Selalu lakukan validasi di lapisan API, bukan hanya di repositori:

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

## Aturan Validasi Kompleks {#complex-validation-rules}

### Validasi Lintas Kolom {#cross-field-validation}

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

### Validasi Asinkron {#async-validation}

Refinement asinkron hanya untuk **validasi mandiri** — repositori melakukan parsing secara sinkron, dan `zod` akan melempar error jika `parse()` sinkron menemui refinement asinkron. Jangan berikan skema dengan refinement asinkron sebagai skema `create`/`update` repositori; validasikan dengan `parseAsync()` di batas API sebagai gantinya:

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

### Validasi Kondisional {#conditional-validation}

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

## Penanganan Error {#error-handling}

### Menangani Error Validasi {#handling-validation-errors}

Kysera menggunakan safe parsing untuk penanganan error validasi. `ValidationError` adalah antarmuka (bukan kelas), sehingga Anda tidak dapat menggunakan `instanceof` dengannya.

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

### Memformat Error Validasi {#formatting-validation-errors}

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

## Pertimbangan Performa {#performance-considerations}

### Kapan Melewati Validasi Hasil {#when-to-skip-result-validation}

1. **Kueri internal tepercaya**: Data dari aplikasi Anda sendiri
2. **Operasi throughput tinggi**: Pembacaan massal di mana overhead validasi berpengaruh
3. **Lingkungan produksi**: Gunakan `KYSERA_VALIDATION_MODE=production`

### Kapan Tetap Menggunakan Validasi Hasil {#when-to-keep-result-validation}

1. **Pengembangan**: Menangkap ketidaksesuaian tipe lebih awal
2. **Sumber data eksternal**: Data dari migrasi atau impor
3. **Perubahan skema**: Setelah migrasi database
4. **Jalur kritis**: Di mana integritas data sangat penting
