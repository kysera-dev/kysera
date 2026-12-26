---
title: "Walidacja"
description: "Strategie walidacji w Kysera"
slug: "/pl/docs/core-concepts/validation"
locale: "pl"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Walidacja {#validation}


Kysera stosuje inteligentną strategię walidacji, która równoważy bezpieczeństwo typów z wydajnością. Walidacja jest zintegrowana z warstwą dostępu do danych i bezproblemowo współpracuje z architekturą opartą na egzekutorach.

## Strategia walidacji {#validation-strategy}

### Walidacja danych wejściowych (zawsze włączona) {#input-validation-always-enabled}

Wszystkie zewnętrzne dane wejściowe są walidowane za pomocą adapterów walidacji:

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

### Walidacja danych wyjściowych (konfigurowalna) {#output-validation-configurable}

Wyniki z bazy danych mogą być opcjonalnie walidowane:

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

## Tryby walidacji {#validation-modes}

Zmienna środowiskowa `KYSERA_VALIDATION_MODE` steruje **samodzielnymi helperami walidacji** — `getValidationMode()`, `shouldValidate()` oraz `createValidator().validateConditional()`. **Nie** wpływa ona na walidację w repozytoriach:

- Walidacja **danych wejściowych** repozytorium jest kontrolowana przez opcję konfiguracyjną `validationStrategy` (domyślnie `'strict'`, wartość `'none'` ją wyłącza)
- Walidacja **danych wyjściowych** repozytorium jest kontrolowana przez opcję konfiguracyjną `validateDbResults` (domyślnie: `NODE_ENV === 'development'`)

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

Gdy zmienna nie jest ustawiona, tryb opiera się na `NODE_ENV` (`development`, gdy `NODE_ENV=development`, w przeciwnym razie `production`).

### Korzystanie z getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Definiowanie schematów {#defining-schemas}

### Schemat encji {#entity-schema}

Reprezentuje pełną encję w postaci przechowywanej w bazie danych:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Schemat tworzenia {#create-schema}

Dla operacji wstawiania (wyklucza pola generowane automatycznie):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Schemat aktualizacji {#update-schema}

Dla operacji aktualizacji (częściowy wariant schematu tworzenia):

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

## Niestandardowe walidatory {#custom-validators}

### Korzystanie z createValidator {#using-createvalidator}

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

### Bezpieczne parsowanie {#safe-parsing}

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

## Walidacja na granicach API {#validation-at-api-boundaries}

Zawsze przeprowadzaj walidację w warstwie API, a nie tylko w repozytoriach:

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

## Złożone reguły walidacji {#complex-validation-rules}

### Walidacja między polami {#cross-field-validation}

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

### Walidacja asynchroniczna {#async-validation}

Asynchroniczne reguły `refinement` służą **wyłącznie do walidacji samodzielnej** — repozytoria parsują synchronicznie, a `zod` rzuca wyjątek, jeśli synchroniczne `parse()` natrafi na asynchroniczną regułę `refinement`. Nie przekazuj schematu z asynchronicznymi regułami jako schematu `create`/`update` repozytorium; zamiast tego waliduj za pomocą `parseAsync()` na granicy API:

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

### Walidacja warunkowa {#conditional-validation}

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

## Obsługa błędów {#error-handling}

### Obsługa błędów walidacji {#handling-validation-errors}

Kysera używa bezpiecznego parsowania do obsługi błędów walidacji. `ValidationError` jest interfejsem (nie klasą), więc nie można użyć z nim operatora `instanceof`.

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

### Formatowanie błędów walidacji {#formatting-validation-errors}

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

## Kwestie wydajnościowe {#performance-considerations}

### Kiedy pominąć walidację wyników {#when-to-skip-result-validation}

1. **Zaufane zapytania wewnętrzne**: Dane pochodzące z Twojej własnej aplikacji
2. **Operacje o wysokiej przepustowości**: Masowe odczyty, w których narzut walidacji ma znaczenie
3. **Środowiska produkcyjne**: Użyj `KYSERA_VALIDATION_MODE=production`

### Kiedy zachować walidację wyników {#when-to-keep-result-validation}

1. **Środowisko deweloperskie**: Wczesne wykrywanie niezgodności typów
2. **Zewnętrzne źródła danych**: Dane z migracji lub importów
3. **Zmiany schematu**: Po migracjach bazy danych
4. **Ścieżki krytyczne**: Tam, gdzie integralność danych jest najważniejsza
