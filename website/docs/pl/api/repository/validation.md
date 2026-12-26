---
title: "Walidacja"
description: "Dokumentacja API narzędzi do walidacji"
slug: "/pl/docs/api/repository/validation"
locale: "pl"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Walidacja {#validation}

Narzędzia do walidacji danych wejściowych i wyjściowych z obsługą wielu bibliotek walidacyjnych.

## Adaptery walidacji {#validation-adapters}

Kysera obsługuje wiele bibliotek walidacyjnych za pomocą adapterów:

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

:::warning{title="Brak automatycznego opakowywania"}
Fabryka nigdy nie opakowuje surowych schematów walidatora: wpisy `schemas` muszą
implementować interfejs `ValidationSchema` (`parse` + `safeParse`), więc jawnie
opakuj schematy Zod za pomocą `zodAdapter()`. Eksportowany helper `normalizeSchema()`
może opakować schemat podobny do Zod za Ciebie, ale nigdy nie jest wywoływany automatycznie.
:::

### isValidationSchema {#isvalidationschema}

Strażnik typu dla interfejsu `ValidationSchema` — sprawdza, czy wartość ma
wywoływalne metody `parse` i `safeParse`:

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

Pobiera bieżący tryb walidacji ze środowiska.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Zmienne środowiskowe {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - ustawiona na `'always'`, `'never'`, `'development'` lub `'production'`
2. `NODE_ENV` - używana jako wartość rezerwowa, gdy `KYSERA_VALIDATION_MODE` nie jest ustawiona

### Przykład {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Określa, czy walidacja powinna być włączona.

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

### Przykład {#example-1}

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

Tworzy wrapper walidacji z wieloma metodami. Działa z dowolnym walidatorem zgodnym z `ValidationSchema`.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Przykład {#example-2}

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

Bezpieczne parsowanie z opcjonalną obsługą błędów. Działa z dowolnym walidatorem zgodnym z `ValidationSchema`.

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

### Przykład {#example-3}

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

## Walidacja w repozytoriach {#validation-in-repositories}

### Walidacja danych wejściowych (domyślnie włączona) {#input-validation-on-by-default}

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

Walidację danych wejściowych **można** wyłączyć za pomocą `validationStrategy: 'none'` — dane
wejściowe są wtedy przekazywane do bazy danych bez walidacji. Zachowaj domyślną
wartość `'strict'`, chyba że dane zostały już zwalidowane na innej granicy zaufania,
i nigdy nie wyłączaj jej dla niezaufanych danych wejściowych.

### Walidacja danych wyjściowych (konfigurowalna) {#output-validation-configurable}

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

## Tryby walidacji {#validation-modes}

Zmienna środowiskowa `KYSERA_VALIDATION_MODE` (wartości: `always`, `never`,
`development`, `production`; w razie braku spada do `NODE_ENV`) steruje **wyłącznie**
samodzielnymi helperami `shouldValidate()` oraz
`createValidator().validateConditional()`, rozwiązując tryb do pojedynczej
wartości logicznej:

| Tryb          | `shouldValidate()` zwraca           |
| ------------- | ----------------------------------- |
| `always`      | `true`                              |
| `never`       | `false`                             |
| `development` | `true`, jeśli `NODE_ENV=development` |
| `production`  | `false`                             |

Repozytoria tworzone przez fabrykę **nigdy nie odczytują tej zmiennej**. Ich
zachowanie jest ustawiane per repozytorium: `validationStrategy` (domyślnie `'strict'` \|
`'none'`) steruje walidacją danych wejściowych, a `validateDbResults` (domyślnie:
`NODE_ENV === 'development'`) steruje walidacją danych wyjściowych względem
`schemas.entity`.

## Obsługa błędów {#error-handling}

Adaptery ponownie rzucają błąd bazowej biblioteki z metody `parse()` — w przypadku
`zodAdapter` jest to `ZodError`:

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

W przepływach bez rzucania wyjątków `safeParse()` zwraca znormalizowany kształt błędu.
Oba typy znajdują się w `@kysera/repository` (nie w `@kysera/core`, które eksportuje tylko
`ValidationErrorCodes`), a `ValidationError` jest interfejsem — nie można go używać
z operatorem `instanceof`:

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

## Dobre praktyki {#best-practices}

### 1. Oddzielne schematy {#1-separate-schemas}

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

### 2. Walidacja na granicach systemu {#2-validate-at-boundaries}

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

### 3. Konfiguracja walidacji tam, gdzie ma zastosowanie {#3-configure-validation-where-it-applies}

W przypadku repozytoriów używaj opcji per repozytorium — zmienne środowiskowe nie mają
na nie żadnego wpływu:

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

Zarezerwuj `KYSERA_VALIDATION_MODE` dla kodu opartego na samodzielnych helperach
(`shouldValidate()`, `createValidator().validateConditional()`):

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
