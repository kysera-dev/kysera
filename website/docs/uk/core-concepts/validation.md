---
title: "Валідація"
description: "Стратегії валідації в Kysera"
slug: "/uk/docs/core-concepts/validation"
locale: "uk"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Валідація {#validation}


Kysera використовує розумну стратегію валідації, яка збалансовує типобезпечність і продуктивність. Валідація інтегрована на рівні доступу до даних і бездоганно працює з архітектурою на основі виконавців (executor-based architecture).

## Стратегія валідації {#validation-strategy}

### Валідація вхідних даних (завжди увімкнена) {#input-validation-always-enabled}

Усі зовнішні вхідні дані валідуються за допомогою адаптерів валідації:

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

### Валідація вихідних даних (налаштовується) {#output-validation-configurable}

Результати бази даних можна валідувати опціонально:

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

## Режими валідації {#validation-modes}

Змінна середовища `KYSERA_VALIDATION_MODE` керує **автономними допоміжними функціями валідації** — `getValidationMode()`, `shouldValidate()` та `createValidator().validateConditional()`. Вона **не** впливає на валідацію в репозиторіях:

- Валідація **вхідних даних** репозиторію керується опцією конфігурації `validationStrategy` (`'strict'` за замовчуванням, `'none'` для вимкнення)
- Валідація **вихідних даних** репозиторію керується опцією конфігурації `validateDbResults` (за замовчуванням: `NODE_ENV === 'development'`)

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

Якщо змінну не встановлено, режим визначається за `NODE_ENV` (`development`, якщо `NODE_ENV=development`, інакше `production`).

### Використання getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Визначення схем {#defining-schemas}

### Схема сутності {#entity-schema}

Представляє повну сутність у тому вигляді, в якому вона зберігається в базі даних:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Схема створення {#create-schema}

Для операцій вставки (виключає автоматично згенеровані поля):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Схема оновлення {#update-schema}

Для операцій оновлення (частковий варіант схеми створення):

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

## Власні валідатори {#custom-validators}

### Використання createValidator {#using-createvalidator}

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

### Безпечний розбір (Safe Parsing) {#safe-parsing}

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

## Валідація на межах API {#validation-at-api-boundaries}

Завжди виконуйте валідацію на рівні API, а не лише в репозиторіях:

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

## Складні правила валідації {#complex-validation-rules}

### Перехресна валідація полів {#cross-field-validation}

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

### Асинхронна валідація {#async-validation}

Асинхронні уточнення (refinements) призначені **лише для автономної валідації** — репозиторії виконують розбір синхронно, і Zod викидає помилку, якщо синхронний `parse()` натрапляє на асинхронне уточнення. Не передавайте схему з асинхронними уточненнями як схему `create`/`update` репозиторію; натомість виконуйте валідацію через `parseAsync()` на межі API:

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

### Умовна валідація {#conditional-validation}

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

## Обробка помилок {#error-handling}

### Обробка помилок валідації {#handling-validation-errors}

Kysera використовує безпечний розбір (safe parsing) для обробки помилок валідації. `ValidationError` є інтерфейсом (а не класом), тому ви не можете використовувати з ним `instanceof`.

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

### Форматування помилок валідації {#formatting-validation-errors}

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

## Питання продуктивності {#performance-considerations}

### Коли варто пропускати валідацію результатів {#when-to-skip-result-validation}

1. **Довірені внутрішні запити**: дані з вашого власного застосунку
2. **Високонавантажені операції**: масове читання, де накладні витрати на валідацію мають значення
3. **Production-середовища**: використовуйте `KYSERA_VALIDATION_MODE=production`

### Коли варто залишати валідацію результатів {#when-to-keep-result-validation}

1. **Розробка**: раннє виявлення невідповідностей типів
2. **Зовнішні джерела даних**: дані з міграцій або імпорту
3. **Зміни схеми**: після міграцій бази даних
4. **Критичні шляхи**: де цілісність даних є найвищим пріоритетом
