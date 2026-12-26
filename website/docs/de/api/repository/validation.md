---
title: "Validierung"
description: "API-Referenz der Validierungshilfsfunktionen"
slug: "/de/docs/api/repository/validation"
locale: "de"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Validierung {#validation}

Hilfsfunktionen für die Eingabe- und Ausgabevalidierung mit Unterstützung für mehrere Validierungsbibliotheken.

## Validierungsadapter {#validation-adapters}

Kysera unterstützt mehrere Validierungsbibliotheken über Adapter:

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

:::warning{title="Kein automatisches Wrapping"}
Die Factory verpackt rohe Validator-Schemata niemals automatisch: Einträge in `schemas` müssen
die Schnittstelle `ValidationSchema` (`parse` + `safeParse`) implementieren, verpacken Sie Zod-Schemata
also explizit mit `zodAdapter()`. Die exportierte Hilfsfunktion `normalizeSchema()` kann ein
Zod-ähnliches Schema für Sie verpacken, wird jedoch niemals automatisch aufgerufen.
:::

### isValidationSchema {#isvalidationschema}

Type Guard für die Schnittstelle `ValidationSchema` — prüft, ob ein Wert über
aufrufbares `parse` und `safeParse` verfügt:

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

Ruft den aktuellen Validierungsmodus aus der Umgebung ab.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Umgebungsvariablen {#environment-variables}

1. `KYSERA_VALIDATION_MODE` – Setzen Sie dies auf `'always'`, `'never'`, `'development'` oder `'production'`
2. `NODE_ENV` – Dient als Fallback, wenn `KYSERA_VALIDATION_MODE` nicht gesetzt ist

### Beispiel {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Bestimmt, ob die Validierung aktiviert sein soll.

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

### Beispiel {#example-1}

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

Erstellt einen Validierungs-Wrapper mit mehreren Methoden. Funktioniert mit jedem `ValidationSchema`-kompatiblen Validator.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Beispiel {#example-2}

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

Sicheres Parsen mit optionaler Fehlerbehandlung. Funktioniert mit jedem `ValidationSchema`-kompatiblen Validator.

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

### Beispiel {#example-3}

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

## Validierung in Repositories {#validation-in-repositories}

### Eingabevalidierung (standardmäßig aktiviert) {#input-validation-on-by-default}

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

Die Eingabevalidierung **kann** mit `validationStrategy: 'none'` deaktiviert werden — Eingaben
werden dann unvalidiert an die Datenbank übergeben. Behalten Sie den Standardwert `'strict'` bei, sofern
die Daten nicht bereits an einer anderen Vertrauensgrenze validiert wurden, und deaktivieren Sie sie niemals
für nicht vertrauenswürdige Eingaben.

### Ausgabevalidierung (konfigurierbar) {#output-validation-configurable}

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

## Validierungsmodi {#validation-modes}

Die Umgebungsvariable `KYSERA_VALIDATION_MODE` (Werte: `always`, `never`,
`development`, `production`; fällt zurück auf `NODE_ENV`) steuert **ausschließlich** die
eigenständigen Hilfsfunktionen `shouldValidate()` und
`createValidator().validateConditional()`, die sie zu einem einzigen
Boolean auflösen:

| Modus         | Rückgabewert von `shouldValidate()` |
| ------------- | ----------------------------------- |
| `always`      | `true`                              |
| `never`       | `false`                             |
| `development` | `true` bei `NODE_ENV=development`   |
| `production`  | `false`                             |

Repositories, die über die Factory erstellt werden, **lesen diese Variable niemals**. Ihr
Verhalten wird pro Repository festgelegt: `validationStrategy` (`'strict'` Standard \|
`'none'`) steuert die Eingabevalidierung, und `validateDbResults` (Standard:
`NODE_ENV === 'development'`) steuert die Ausgabevalidierung gegen
`schemas.entity`.

## Fehlerbehandlung {#error-handling}

Adapter werfen den Fehler der zugrunde liegenden Bibliothek aus `parse()` erneut — bei
`zodAdapter` ist das ein `ZodError`:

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

Für Abläufe ohne Exceptions gibt `safeParse()` eine normalisierte Fehlerstruktur zurück. Beide
Typen befinden sich in `@kysera/repository` (nicht in `@kysera/core`, das nur
`ValidationErrorCodes` exportiert), und `ValidationError` ist ein Interface — es kann nicht
mit `instanceof` verwendet werden:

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

## Bewährte Praktiken {#best-practices}

### 1. Schemata trennen {#1-separate-schemas}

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

### 2. An Grenzen validieren {#2-validate-at-boundaries}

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

### 3. Validierung dort konfigurieren, wo sie greift {#3-configure-validation-where-it-applies}

Verwenden Sie bei Repositories Optionen pro Repository — Umgebungsvariablen haben darauf
keinen Einfluss:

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

Reservieren Sie `KYSERA_VALIDATION_MODE` für Code, der auf den eigenständigen Hilfsfunktionen
(`shouldValidate()`, `createValidator().validateConditional()`) aufbaut:

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
