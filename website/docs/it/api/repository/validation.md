---
title: "Validazione"
description: "Riferimento API delle utilità di validazione"
slug: "/it/docs/api/repository/validation"
locale: "it"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Validazione {#validation}

Utilità per la validazione di input e output con supporto per più librerie di validazione.

## Adapter di validazione {#validation-adapters}

Kysera supporta più librerie di validazione tramite adapter:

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

:::warning{title="Nessun wrapping automatico"}
La factory non esegue mai il wrapping automatico degli schemi di validazione grezzi: le voci di `schemas` devono implementare
l'interfaccia `ValidationSchema` (`parse` + `safeParse`), quindi avvolgi esplicitamente gli schemi Zod
con `zodAdapter()`. L'helper esportato `normalizeSchema()` può eseguire il wrapping di uno schema
simile a Zod per te, ma non viene mai chiamato automaticamente.
:::

### isValidationSchema {#isvalidationschema}

Type guard per l'interfaccia `ValidationSchema` — verifica che un valore disponga dei metodi
chiamabili `parse` e `safeParse`:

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

Ottiene la modalità di validazione corrente dall'ambiente.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Variabili d'ambiente {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - Impostata su `'always'`, `'never'`, `'development'` o `'production'`
2. `NODE_ENV` - Usata come fallback quando `KYSERA_VALIDATION_MODE` non è impostata

### Esempio {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Determina se la validazione deve essere abilitata.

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

### Esempio {#example-1}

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

Crea un wrapper di validazione con più metodi. Funziona con qualsiasi validatore compatibile con `ValidationSchema`.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Esempio {#example-2}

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

Parsing sicuro con gestione opzionale degli errori. Funziona con qualsiasi validatore compatibile con `ValidationSchema`.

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

### Esempio {#example-3}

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

## Validazione nei repository {#validation-in-repositories}

### Validazione dell'input (attiva per impostazione predefinita) {#input-validation-on-by-default}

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

La validazione dell'input **può** essere disabilitata con `validationStrategy: 'none'` — gli input
vengono quindi passati al database senza validazione. Mantieni il valore predefinito `'strict'` a meno che
i dati non siano già validati presso un altro confine di attendibilità, e non disabilitarla mai
per input non attendibili.

### Validazione dell'output (configurabile) {#output-validation-configurable}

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

## Modalità di validazione {#validation-modes}

La variabile d'ambiente `KYSERA_VALIDATION_MODE` (valori: `always`, `never`,
`development`, `production`; utilizza `NODE_ENV` come fallback) controlla **solo** gli
helper autonomi `shouldValidate()` e
`createValidator().validateConditional()`, risolvendola in un singolo
valore booleano:

| Modalità      | `shouldValidate()` restituisce   |
| ------------- | -------------------------------- |
| `always`      | `true`                           |
| `never`       | `false`                          |
| `development` | `true` se `NODE_ENV=development` |
| `production`  | `false`                          |

I repository creati tramite la factory **non leggono mai questa variabile**. Il loro
comportamento viene configurato per singolo repository: `validationStrategy` (`'strict'` predefinito \|
`'none'`) controlla la validazione dell'input, mentre `validateDbResults` (predefinito:
`NODE_ENV === 'development'`) controlla la validazione dell'output rispetto a
`schemas.entity`.

## Gestione degli errori {#error-handling}

Gli adapter rilanciano l'errore della libreria sottostante da `parse()` — con
`zodAdapter` si tratta di un `ZodError`:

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

Per flussi che non lanciano eccezioni, `safeParse()` restituisce una struttura di errore normalizzata. Entrambi
i tipi risiedono in `@kysera/repository` (non in `@kysera/core`, che esporta solo
`ValidationErrorCodes`), e `ValidationError` è un'interfaccia — non può essere
usata con `instanceof`:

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

## Best practice {#best-practices}

### 1. Separare gli schemi {#1-separate-schemas}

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

### 2. Validare ai confini {#2-validate-at-boundaries}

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

### 3. Configurare la validazione dove si applica {#3-configure-validation-where-it-applies}

Per i repository, usa le opzioni per singolo repository — le variabili d'ambiente non hanno
alcun effetto su di essi:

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

Riserva `KYSERA_VALIDATION_MODE` al codice basato sugli helper autonomi
(`shouldValidate()`, `createValidator().validateConditional()`):

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
