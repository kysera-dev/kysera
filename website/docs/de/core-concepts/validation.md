---
title: "Validierung"
description: "Validierungsstrategien in Kysera"
slug: "/de/docs/core-concepts/validation"
locale: "de"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Validierung {#validation}


Kysera verwendet eine intelligente Validierungsstrategie, die Typsicherheit und Performance in Einklang bringt. Die Validierung ist in die Datenzugriffsschicht integriert und arbeitet nahtlos mit der Executor-basierten Architektur zusammen.

## Validierungsstrategie {#validation-strategy}

### Eingabevalidierung (Immer aktiviert) {#input-validation-always-enabled}

Alle externen Eingaben werden über Validierungsadapter validiert:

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

### Ausgabevalidierung (Konfigurierbar) {#output-validation-configurable}

Datenbankergebnisse können optional validiert werden:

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

## Validierungsmodi {#validation-modes}

Die Umgebungsvariable `KYSERA_VALIDATION_MODE` steuert die **eigenständigen Validierungs-Helper** – `getValidationMode()`, `shouldValidate()` und `createValidator().validateConditional()`. Sie hat **keinen** Einfluss auf die Repository-Validierung:

- Die **Eingabevalidierung** im Repository wird über die Konfigurationsoption `validationStrategy` gesteuert (standardmäßig `'strict'`, `'none'` zum Deaktivieren)
- Die **Ausgabevalidierung** im Repository wird über die Konfigurationsoption `validateDbResults` gesteuert (Standardwert: `NODE_ENV === 'development'`)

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

Wenn die Variable nicht gesetzt ist, fällt der Modus auf `NODE_ENV` zurück (`development`, wenn `NODE_ENV=development`, andernfalls `production`).

### getValidationMode verwenden {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Schemas definieren {#defining-schemas}

### Entity-Schema {#entity-schema}

Repräsentiert die vollständige Entität, wie sie in der Datenbank gespeichert ist:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Create-Schema {#create-schema}

Für Insert-Operationen (schließt automatisch generierte Felder aus):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Update-Schema {#update-schema}

Für Update-Operationen (partielle Variante des Create-Schemas):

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

## Benutzerdefinierte Validatoren {#custom-validators}

### createValidator verwenden {#using-createvalidator}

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

### Sicheres Parsen {#safe-parsing}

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

## Validierung an API-Grenzen {#validation-at-api-boundaries}

Validieren Sie immer an der API-Schicht und nicht nur in Repositories:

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

## Komplexe Validierungsregeln {#complex-validation-rules}

### Feldübergreifende Validierung {#cross-field-validation}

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

### Asynchrone Validierung {#async-validation}

Asynchrone Refinements sind **nur für die eigenständige Validierung** gedacht – Repositories parsen synchron, und Zod wirft einen Fehler, wenn ein synchrones `parse()` auf ein asynchrones Refinement trifft. Übergeben Sie kein Schema mit asynchronem Refinement als `create`-/`update`-Schema an ein Repository; validieren Sie stattdessen mit `parseAsync()` an der API-Grenze:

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

### Bedingte Validierung {#conditional-validation}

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

## Fehlerbehandlung {#error-handling}

### Validierungsfehler behandeln {#handling-validation-errors}

Kysera verwendet sicheres Parsen für die Behandlung von Validierungsfehlern. `ValidationError` ist ein Interface (keine Klasse), sodass Sie `instanceof` damit nicht verwenden können.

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

### Validierungsfehler formatieren {#formatting-validation-errors}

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

## Performance-Überlegungen {#performance-considerations}

### Wann die Ergebnisvalidierung übersprungen werden sollte {#when-to-skip-result-validation}

1. **Vertrauenswürdige interne Abfragen**: Daten aus Ihrer eigenen Anwendung
2. **Operationen mit hohem Durchsatz**: Massen-Lesezugriffe, bei denen der Validierungs-Overhead ins Gewicht fällt
3. **Produktionsumgebungen**: Verwenden Sie `KYSERA_VALIDATION_MODE=production`

### Wann die Ergebnisvalidierung beibehalten werden sollte {#when-to-keep-result-validation}

1. **Entwicklung**: Typabweichungen frühzeitig erkennen
2. **Externe Datenquellen**: Daten aus Migrationen oder Importen
3. **Schema-Änderungen**: Nach Datenbankmigrationen
4. **Kritische Pfade**: Wo Datenintegrität oberste Priorität hat
