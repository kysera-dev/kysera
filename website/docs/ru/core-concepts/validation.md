---
title: "Валидация"
description: "Стратегии валидации в Kysera"
slug: "/ru/docs/core-concepts/validation"
locale: "ru"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Валидация {#validation}


Kysera использует продуманную стратегию валидации, которая сочетает типобезопасность и производительность. Валидация встроена в уровень доступа к данным и органично работает с архитектурой на основе исполнителей.

## Стратегия валидации {#validation-strategy}

### Валидация входных данных (всегда включена) {#input-validation-always-enabled}

Все внешние входные данные проверяются с помощью адаптеров валидации:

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

### Валидация выходных данных (настраиваемая) {#output-validation-configurable}

Результаты запросов к базе данных могут проверяться опционально:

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

## Режимы валидации {#validation-modes}

Переменная окружения `KYSERA_VALIDATION_MODE` управляет **автономными вспомогательными функциями валидации** — `getValidationMode()`, `shouldValidate()` и `createValidator().validateConditional()`. Она **не** влияет на валидацию в репозиториях:

- Валидация **входных данных** репозитория управляется параметром конфигурации `validationStrategy` (`'strict'` по умолчанию, `'none'` для отключения)
- Валидация **выходных данных** репозитория управляется параметром конфигурации `validateDbResults` (по умолчанию: `NODE_ENV === 'development'`)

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

Если переменная не задана, режим определяется по `NODE_ENV` (`development`, когда `NODE_ENV=development`, и `production` во всех остальных случаях).

### Использование getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Определение схем {#defining-schemas}

### Схема сущности {#entity-schema}

Описывает полную сущность в том виде, в котором она хранится в базе данных:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Схема создания {#create-schema}

Для операций вставки (исключает автоматически генерируемые поля):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Схема обновления {#update-schema}

Для операций обновления (частичный вариант схемы создания):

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

## Пользовательские валидаторы {#custom-validators}

### Использование createValidator {#using-createvalidator}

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

### Безопасный разбор {#safe-parsing}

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

## Валидация на границах API {#validation-at-api-boundaries}

Всегда выполняйте валидацию на уровне API, а не только в репозиториях:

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

## Сложные правила валидации {#complex-validation-rules}

### Кросс-полевая валидация {#cross-field-validation}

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

### Асинхронная валидация {#async-validation}

Асинхронные проверки предназначены **только для автономной валидации** — репозитории выполняют разбор синхронно, и Zod выбрасывает исключение, если синхронный `parse()` встречает асинхронную проверку. Не передавайте схему с асинхронной проверкой в качестве схемы `create`/`update` репозитория; вместо этого используйте `parseAsync()` на границе API:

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

### Условная валидация {#conditional-validation}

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

## Обработка ошибок {#error-handling}

### Обработка ошибок валидации {#handling-validation-errors}

Kysera использует безопасный разбор для обработки ошибок валидации. `ValidationError` является интерфейсом (а не классом), поэтому вы не можете использовать с ним `instanceof`.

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

### Форматирование ошибок валидации {#formatting-validation-errors}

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

## Вопросы производительности {#performance-considerations}

### Когда стоит пропускать валидацию результатов {#when-to-skip-result-validation}

1. **Доверенные внутренние запросы**: данные из вашего собственного приложения
2. **Высоконагруженные операции**: массовые чтения, где накладные расходы на валидацию ощутимы
3. **Production-окружение**: используйте `KYSERA_VALIDATION_MODE=production`

### Когда стоит сохранять валидацию результатов {#when-to-keep-result-validation}

1. **Разработка**: раннее выявление несоответствия типов
2. **Внешние источники данных**: данные из миграций или импорта
3. **Изменения схемы**: после миграций базы данных
4. **Критически важные сценарии**: где целостность данных имеет первостепенное значение
