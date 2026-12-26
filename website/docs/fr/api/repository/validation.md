---
title: "Validation"
description: "Référence API des utilitaires de validation"
slug: "/fr/docs/api/repository/validation"
locale: "fr"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Validation {#validation}

Utilitaires de validation des entrées et des sorties avec prise en charge de plusieurs bibliothèques de validation.

## Adaptateurs de validation {#validation-adapters}

Kysera prend en charge plusieurs bibliothèques de validation via des adaptateurs :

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

:::warning{title="Pas d'encapsulation automatique"}
La factory n'encapsule jamais les schémas de validation bruts : les entrées de `schemas` doivent implémenter l'interface `ValidationSchema` (`parse` + `safeParse`), vous devez donc encapsuler explicitement les schémas Zod avec `zodAdapter()`. L'utilitaire exporté `normalizeSchema()` peut encapsuler un schéma de type Zod pour vous, mais il n'est jamais appelé automatiquement.
:::

### isValidationSchema {#isvalidationschema}

Garde de type pour l'interface `ValidationSchema` — vérifie qu'une valeur possède des méthodes `parse` et `safeParse` appelables :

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

Récupère le mode de validation actuel depuis l'environnement.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Variables d'environnement {#environment-variables}

1. `KYSERA_VALIDATION_MODE` - Définie sur `'always'`, `'never'`, `'development'` ou `'production'`
2. `NODE_ENV` - Utilisée en repli lorsque `KYSERA_VALIDATION_MODE` n'est pas définie

### Exemple {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Détermine si la validation doit être activée.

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

### Exemple {#example-1}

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

Crée un wrapper de validation doté de plusieurs méthodes. Fonctionne avec tout validateur compatible avec `ValidationSchema`.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Exemple {#example-2}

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

Analyse sécurisée avec gestion d'erreurs optionnelle. Fonctionne avec tout validateur compatible avec `ValidationSchema`.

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

### Exemple {#example-3}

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

## Validation dans les dépôts {#validation-in-repositories}

### Validation des entrées (activée par défaut) {#input-validation-on-by-default}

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

La validation des entrées **peut** être désactivée avec `validationStrategy: 'none'` — les entrées sont alors transmises à la base de données sans validation. Conservez la valeur par défaut `'strict'`, sauf si les données sont déjà validées à une autre frontière de confiance, et ne la désactivez jamais pour des entrées non fiables.

### Validation des sorties (configurable) {#output-validation-configurable}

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

## Modes de validation {#validation-modes}

La variable d'environnement `KYSERA_VALIDATION_MODE` (valeurs : `always`, `never`, `development`, `production` ; repli sur `NODE_ENV`) pilote **uniquement** les utilitaires autonomes `shouldValidate()` et `createValidator().validateConditional()`, qui la résolvent en un seul booléen :

| Mode          | `shouldValidate()` retourne      |
| ------------- | -------------------------------- |
| `always`      | `true`                           |
| `never`       | `false`                          |
| `development` | `true` si `NODE_ENV=development` |
| `production`  | `false`                          |

Les dépôts créés via la factory **ne lisent jamais cette variable**. Leur comportement est défini par dépôt : `validationStrategy` (`'strict'` par défaut \| `'none'`) contrôle la validation des entrées, et `validateDbResults` (par défaut : `NODE_ENV === 'development'`) contrôle la validation des sorties par rapport à `schemas.entity`.

## Gestion des erreurs {#error-handling}

Les adaptateurs relancent l'erreur de la bibliothèque sous-jacente depuis `parse()` — avec `zodAdapter`, il s'agit d'une `ZodError` :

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

Pour les flux ne levant pas d'exception, `safeParse()` retourne une structure d'erreur normalisée. Les deux types résident dans `@kysera/repository` (et non dans `@kysera/core`, qui n'exporte que `ValidationErrorCodes`), et `ValidationError` est une interface — elle ne peut pas être utilisée avec `instanceof` :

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

## Bonnes pratiques {#best-practices}

### 1. Séparer les schémas {#1-separate-schemas}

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

### 2. Valider aux frontières {#2-validate-at-boundaries}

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

### 3. Configurer la validation là où elle s'applique {#3-configure-validation-where-it-applies}

Pour les dépôts, utilisez les options par dépôt — les variables d'environnement n'ont aucun effet sur eux :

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

Réservez `KYSERA_VALIDATION_MODE` au code reposant sur les utilitaires autonomes (`shouldValidate()`, `createValidator().validateConditional()`) :

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
