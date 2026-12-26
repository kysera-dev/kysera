---
title: "Validación"
description: "Referencia de API de las utilidades de validación"
slug: "/es/docs/api/repository/validation"
locale: "es"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Validación {#validation}

Utilidades para la validación de entradas y salidas con soporte para múltiples bibliotecas de validación.

## Adaptadores de validación {#validation-adapters}

Kysera admite múltiples bibliotecas de validación mediante adaptadores:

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

:::warning{title="Sin envoltura automática"}
La fábrica nunca envuelve esquemas de validadores sin procesar: las entradas de `schemas` deben implementar
la interfaz `ValidationSchema` (`parse` + `safeParse`), así que envuelve los esquemas de Zod
con `zodAdapter()` de forma explícita. El helper exportado `normalizeSchema()` puede envolver
un esquema tipo Zod por ti, pero nunca se llama automáticamente.
:::

### isValidationSchema {#isvalidationschema}

Guarda de tipo para la interfaz `ValidationSchema` — comprueba que un valor tenga
los métodos invocables `parse` y `safeParse`:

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

Obtiene el modo de validación actual desde el entorno.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Variables de entorno {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - Establece `'always'`, `'never'`, `'development'` o `'production'`
2. `NODE_ENV` - Se usa como respaldo cuando `KYSERA_VALIDATION_MODE` no está definido

### Ejemplo {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Determina si la validación debe estar habilitada.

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

### Ejemplo {#example-1}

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

Crea un envoltorio de validación con múltiples métodos. Funciona con cualquier validador compatible con `ValidationSchema`.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Ejemplo {#example-2}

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

Análisis seguro con manejo opcional de errores. Funciona con cualquier validador compatible con `ValidationSchema`.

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

### Ejemplo {#example-3}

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

## Validación en repositorios {#validation-in-repositories}

### Validación de entrada (activada de forma predeterminada) {#input-validation-on-by-default}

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

La validación de entrada **puede** desactivarse con `validationStrategy: 'none'` — en ese caso, las entradas
se pasan a la base de datos sin validar. Mantén el valor predeterminado `'strict'` a menos que
los datos ya estén validados en otro límite de confianza, y nunca la desactives
para entradas no confiables.

### Validación de salida (configurable) {#output-validation-configurable}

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

## Modos de validación {#validation-modes}

La variable de entorno `KYSERA_VALIDATION_MODE` (valores: `always`, `never`,
`development`, `production`; recurre a `NODE_ENV`) controla **únicamente** los
helpers independientes `shouldValidate()` y
`createValidator().validateConditional()`, que la resuelven en un único
booleano:

| Modo          | `shouldValidate()` devuelve        |
| ------------- | ---------------------------------- |
| `always`      | `true`                             |
| `never`       | `false`                            |
| `development` | `true` si `NODE_ENV=development`   |
| `production`  | `false`                            |

Los repositorios creados a través de la fábrica **nunca leen esta variable**. Su
comportamiento se configura por repositorio: `validationStrategy` (`'strict'` por defecto \|
`'none'`) controla la validación de entrada, y `validateDbResults` (por defecto:
`NODE_ENV === 'development'`) controla la validación de salida frente a
`schemas.entity`.

## Manejo de errores {#error-handling}

Los adaptadores vuelven a lanzar el error de la biblioteca subyacente desde `parse()` — con
`zodAdapter` es un `ZodError`:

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

Para flujos que no lanzan excepciones, `safeParse()` devuelve una forma de error normalizada. Ambos
tipos viven en `@kysera/repository` (no en `@kysera/core`, que solo exporta
`ValidationErrorCodes`), y `ValidationError` es una interfaz — no puede
usarse con `instanceof`:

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

## Buenas prácticas {#best-practices}

### 1. Separa los esquemas {#1-separate-schemas}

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

### 2. Valida en los límites {#2-validate-at-boundaries}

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

### 3. Configura la validación donde corresponda {#3-configure-validation-where-it-applies}

Para los repositorios, usa opciones por repositorio — las variables de entorno no tienen
ningún efecto sobre ellos:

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

Reserva `KYSERA_VALIDATION_MODE` para código construido sobre los helpers independientes
(`shouldValidate()`, `createValidator().validateConditional()`):

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
