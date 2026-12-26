---
title: "Validazione"
description: "Strategie di validazione in Kysera"
slug: "/it/docs/core-concepts/validation"
locale: "it"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Validazione {#validation}


Kysera adotta una strategia di validazione intelligente che bilancia la sicurezza dei tipi con le prestazioni. La validazione è integrata nel livello di accesso ai dati e funziona perfettamente con l'architettura basata sugli executor.

## Strategia di validazione {#validation-strategy}

### Validazione degli input (sempre abilitata) {#input-validation-always-enabled}

Tutti gli input esterni vengono validati tramite gli adapter di validazione:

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

### Validazione degli output (configurabile) {#output-validation-configurable}

I risultati del database possono essere validati facoltativamente:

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

## Modalità di validazione {#validation-modes}

La variabile d'ambiente `KYSERA_VALIDATION_MODE` controlla gli **helper di validazione standalone** — `getValidationMode()`, `shouldValidate()` e `createValidator().validateConditional()`. **Non** influisce sulla validazione dei repository:

- La validazione degli **input** dei repository è controllata dall'opzione di configurazione `validationStrategy` (`'strict'` per impostazione predefinita, `'none'` per disabilitarla)
- La validazione degli **output** dei repository è controllata dall'opzione di configurazione `validateDbResults` (valore predefinito: `NODE_ENV === 'development'`)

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

Quando la variabile non è impostata, la modalità utilizza `NODE_ENV` come fallback (`development` quando `NODE_ENV=development`, altrimenti `production`).

### Uso di getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Definizione degli schemi {#defining-schemas}

### Schema dell'entità {#entity-schema}

Rappresenta l'entità completa così come è memorizzata nel database:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Schema di creazione {#create-schema}

Per le operazioni di inserimento (esclude i campi generati automaticamente):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Schema di aggiornamento {#update-schema}

Per le operazioni di aggiornamento (parziale rispetto allo schema di creazione):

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

## Validatori personalizzati {#custom-validators}

### Uso di createValidator {#using-createvalidator}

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

### Parsing sicuro {#safe-parsing}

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

## Validazione ai confini dell'API {#validation-at-api-boundaries}

Valida sempre al livello API, non solo nei repository:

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

## Regole di validazione complesse {#complex-validation-rules}

### Validazione cross-field {#cross-field-validation}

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

### Validazione asincrona {#async-validation}

I refinement asincroni sono destinati **esclusivamente alla validazione standalone** — i repository eseguono il parsing in modo sincrono e Zod genera un errore se una chiamata sincrona `parse()` incontra un refinement asincrono. Non passare uno schema con refinement asincroni come schema `create`/`update` di un repository; esegui invece la validazione con `parseAsync()` ai confini dell'API:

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

### Validazione condizionale {#conditional-validation}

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

## Gestione degli errori {#error-handling}

### Gestione degli errori di validazione {#handling-validation-errors}

Kysera utilizza il parsing sicuro per la gestione degli errori di validazione. `ValidationError` è un'interfaccia (non una classe), quindi non è possibile usare `instanceof` con essa.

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

### Formattazione degli errori di validazione {#formatting-validation-errors}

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

## Considerazioni sulle prestazioni {#performance-considerations}

### Quando saltare la validazione dei risultati {#when-to-skip-result-validation}

1. **Query interne attendibili**: Dati provenienti dalla propria applicazione
2. **Operazioni ad alto throughput**: Letture massive in cui il sovraccarico della validazione è rilevante
3. **Ambienti di produzione**: Usa `KYSERA_VALIDATION_MODE=production`

### Quando mantenere la validazione dei risultati {#when-to-keep-result-validation}

1. **Sviluppo**: Per rilevare tempestivamente le discrepanze di tipo
2. **Sorgenti dati esterne**: Dati provenienti da migrazioni o importazioni
3. **Modifiche allo schema**: Dopo le migrazioni del database
4. **Percorsi critici**: Dove l'integrità dei dati è fondamentale
