---
title: "Doğrulama"
description: "Kysera'da doğrulama stratejileri"
slug: "/tr/docs/core-concepts/validation"
locale: "tr"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Doğrulama {#validation}


Kysera, tip güvenliğini performansla dengeleyen akıllı bir doğrulama stratejisi kullanır. Doğrulama, veri erişim katmanına entegre edilmiştir ve executor tabanlı mimariyle sorunsuz çalışır.

## Doğrulama Stratejisi {#validation-strategy}

### Girdi Doğrulama (Her Zaman Etkin) {#input-validation-always-enabled}

Tüm harici girdiler doğrulama adaptörleri kullanılarak doğrulanır:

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

### Çıktı Doğrulama (Yapılandırılabilir) {#output-validation-configurable}

Veritabanı sonuçları isteğe bağlı olarak doğrulanabilir:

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

## Doğrulama Modları {#validation-modes}

`KYSERA_VALIDATION_MODE` ortam değişkeni **tek başına çalışan doğrulama yardımcılarını** (`getValidationMode()`, `shouldValidate()` ve `createValidator().validateConditional()`) kontrol eder. Repository doğrulamasını **etkilemez**:

- Repository **girdi** doğrulaması `validationStrategy` yapılandırma seçeneği ile kontrol edilir (varsayılan olarak `'strict'`, devre dışı bırakmak için `'none'`)
- Repository **çıktı** doğrulaması `validateDbResults` yapılandırma seçeneği ile kontrol edilir (varsayılan: `NODE_ENV === 'development'`)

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

Değişken ayarlanmadığında, mod `NODE_ENV` değerine geri döner (`NODE_ENV=development` olduğunda `development`, aksi halde `production`).

### getValidationMode Kullanımı {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Şemaları Tanımlama {#defining-schemas}

### Varlık Şeması {#entity-schema}

Veritabanında saklandığı şekliyle tam varlığı (entity) temsil eder:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Oluşturma Şeması {#create-schema}

Ekleme işlemleri için (otomatik oluşturulan alanları hariç tutar):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Güncelleme Şeması {#update-schema}

Güncelleme işlemleri için (oluşturma şemasının kısmi hali):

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

## Özel Doğrulayıcılar {#custom-validators}

### createValidator Kullanımı {#using-createvalidator}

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

### Güvenli Ayrıştırma {#safe-parsing}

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

## API Sınırlarında Doğrulama {#validation-at-api-boundaries}

Yalnızca repository'lerde değil, her zaman API katmanında da doğrulayın:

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

## Karmaşık Doğrulama Kuralları {#complex-validation-rules}

### Alanlar Arası Doğrulama {#cross-field-validation}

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

### Asenkron Doğrulama {#async-validation}

Asenkron iyileştirmeler (refinements) **yalnızca tek başına doğrulama içindir** — repository'ler senkron olarak ayrıştırır ve senkron bir `parse()` çağrısı asenkron bir iyileştirmeyle karşılaşırsa Zod hata fırlatır. Asenkron iyileştirmeli bir şemayı repository `create`/`update` şeması olarak geçmeyin; bunun yerine API sınırında `parseAsync()` ile doğrulayın:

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

### Koşullu Doğrulama {#conditional-validation}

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

## Hata Yönetimi {#error-handling}

### Doğrulama Hatalarını Yönetme {#handling-validation-errors}

Kysera, doğrulama hatalarını yönetmek için güvenli ayrıştırma (safe parsing) kullanır. `ValidationError` bir arayüzdür (sınıf değildir), bu nedenle onunla `instanceof` kullanamazsınız.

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

### Doğrulama Hatalarını Biçimlendirme {#formatting-validation-errors}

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

## Performans Değerlendirmeleri {#performance-considerations}

### Sonuç Doğrulamasının Ne Zaman Atlanacağı {#when-to-skip-result-validation}

1. **Güvenilir dahili sorgular**: Kendi uygulamanızdan gelen veriler
2. **Yüksek hacimli işlemler**: Doğrulama ek yükünün önemli olduğu toplu okumalar
3. **Üretim ortamları**: `KYSERA_VALIDATION_MODE=production` kullanın

### Sonuç Doğrulamasının Ne Zaman Korunacağı {#when-to-keep-result-validation}

1. **Geliştirme**: Tip uyumsuzluklarını erken yakalamak için
2. **Harici veri kaynakları**: Taşıma (migration) veya içe aktarma işlemlerinden gelen veriler
3. **Şema değişiklikleri**: Veritabanı migration'larından sonra
4. **Kritik yollar**: Veri bütünlüğünün en yüksek öneme sahip olduğu yerler
