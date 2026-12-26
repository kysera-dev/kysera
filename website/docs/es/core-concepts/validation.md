---
title: "Validación"
description: "Estrategias de validación en Kysera"
slug: "/es/docs/core-concepts/validation"
locale: "es"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Validación {#validation}


Kysera utiliza una estrategia de validación inteligente que equilibra la seguridad de tipos con el rendimiento. La validación está integrada en la capa de acceso a datos y funciona perfectamente con la arquitectura basada en ejecutores.

## Estrategia de validación {#validation-strategy}

### Validación de entrada (siempre activada) {#input-validation-always-enabled}

Todas las entradas externas se validan mediante adaptadores de validación:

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

### Validación de salida (configurable) {#output-validation-configurable}

Opcionalmente, se pueden validar los resultados de la base de datos:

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

## Modos de validación {#validation-modes}

La variable de entorno `KYSERA_VALIDATION_MODE` controla los **helpers de validación independientes**: `getValidationMode()`, `shouldValidate()` y `createValidator().validateConditional()`. **No** afecta a la validación de los repositorios:

- La validación de **entrada** de los repositorios se controla mediante la opción de configuración `validationStrategy` (`'strict'` de forma predeterminada, `'none'` para desactivarla)
- La validación de **salida** de los repositorios se controla mediante la opción de configuración `validateDbResults` (valor predeterminado: `NODE_ENV === 'development'`)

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

Cuando la variable no está establecida, el modo recurre a `NODE_ENV` (`development` cuando `NODE_ENV=development`, de lo contrario `production`).

### Uso de getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Definición de esquemas {#defining-schemas}

### Esquema de entidad {#entity-schema}

Representa la entidad completa tal como se almacena en la base de datos:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Esquema de creación {#create-schema}

Para operaciones de inserción (excluye los campos autogenerados):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Esquema de actualización {#update-schema}

Para operaciones de actualización (versión parcial del esquema de creación):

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

## Validadores personalizados {#custom-validators}

### Uso de createValidator {#using-createvalidator}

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

### Análisis seguro (safe parsing) {#safe-parsing}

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

## Validación en los límites de la API {#validation-at-api-boundaries}

Valida siempre en la capa de la API, no solo en los repositorios:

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

## Reglas de validación complejas {#complex-validation-rules}

### Validación entre campos {#cross-field-validation}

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

### Validación asíncrona {#async-validation}

Los refinamientos asíncronos son **únicamente para la validación independiente**: los repositorios analizan de forma síncrona, y Zod lanza una excepción si un `parse()` síncrono encuentra un refinamiento asíncrono. No pases un esquema con refinamiento asíncrono como esquema `create`/`update` de un repositorio; en su lugar, valida con `parseAsync()` en el límite de la API:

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

### Validación condicional {#conditional-validation}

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

## Manejo de errores {#error-handling}

### Manejo de errores de validación {#handling-validation-errors}

Kysera utiliza el análisis seguro para el manejo de errores de validación. `ValidationError` es una interfaz (no una clase), por lo que no puedes usar `instanceof` con ella.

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

### Formateo de errores de validación {#formatting-validation-errors}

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

## Consideraciones de rendimiento {#performance-considerations}

### Cuándo omitir la validación de resultados {#when-to-skip-result-validation}

1. **Consultas internas de confianza**: Datos de tu propia aplicación
2. **Operaciones de alto rendimiento**: Lecturas masivas donde la sobrecarga de validación importa
3. **Entornos de producción**: Usa `KYSERA_VALIDATION_MODE=production`

### Cuándo mantener la validación de resultados {#when-to-keep-result-validation}

1. **Desarrollo**: Detecta discrepancias de tipos de forma temprana
2. **Fuentes de datos externas**: Datos procedentes de migraciones o importaciones
3. **Cambios de esquema**: Después de migraciones de base de datos
4. **Rutas críticas**: Donde la integridad de los datos es primordial
