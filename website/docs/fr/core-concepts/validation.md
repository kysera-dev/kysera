---
title: "Validation"
description: "Stratégies de validation dans Kysera"
slug: "/fr/docs/core-concepts/validation"
locale: "fr"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Validation {#validation}


Kysera utilise une stratégie de validation intelligente qui concilie sécurité des types et performance. La validation est intégrée à la couche d'accès aux données et fonctionne de manière fluide avec l'architecture basée sur les exécuteurs.

## Stratégie de validation {#validation-strategy}

### Validation des entrées (toujours activée) {#input-validation-always-enabled}

Toutes les entrées externes sont validées à l'aide d'adaptateurs de validation :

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

### Validation des sorties (configurable) {#output-validation-configurable}

Les résultats de la base de données peuvent être validés en option :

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

## Modes de validation {#validation-modes}

La variable d'environnement `KYSERA_VALIDATION_MODE` contrôle les **assistants de validation autonomes** — `getValidationMode()`, `shouldValidate()` et `createValidator().validateConditional()`. Elle n'affecte **pas** la validation des dépôts (repositories) :

- La validation des **entrées** d'un dépôt est contrôlée par l'option de configuration `validationStrategy` (`'strict'` par défaut, `'none'` pour désactiver)
- La validation des **sorties** d'un dépôt est contrôlée par l'option de configuration `validateDbResults` (par défaut : `NODE_ENV === 'development'`)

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

Lorsque la variable n'est pas définie, le mode se rabat sur `NODE_ENV` (`development` lorsque `NODE_ENV=development`, sinon `production`).

### Utiliser getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Définir des schémas {#defining-schemas}

### Schéma d'entité {#entity-schema}

Représente l'entité complète telle qu'elle est stockée dans la base de données :

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Schéma de création {#create-schema}

Pour les opérations d'insertion (exclut les champs générés automatiquement) :

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Schéma de mise à jour {#update-schema}

Pour les opérations de mise à jour (version partielle du schéma de création) :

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

## Validateurs personnalisés {#custom-validators}

### Utiliser createValidator {#using-createvalidator}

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

### Analyse sécurisée (safe parsing) {#safe-parsing}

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

## Validation aux frontières de l'API {#validation-at-api-boundaries}

Validez toujours au niveau de la couche API, et pas uniquement dans les dépôts :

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

## Règles de validation complexes {#complex-validation-rules}

### Validation croisée entre champs {#cross-field-validation}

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

### Validation asynchrone {#async-validation}

Les raffinements asynchrones sont destinés **uniquement à la validation autonome** — les dépôts analysent de manière synchrone, et Zod lève une exception si un `parse()` synchrone rencontre un raffinement asynchrone. Ne passez pas de schéma avec raffinement asynchrone comme schéma `create`/`update` d'un dépôt ; validez plutôt avec `parseAsync()` à la frontière de l'API :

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

### Validation conditionnelle {#conditional-validation}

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

## Gestion des erreurs {#error-handling}

### Gérer les erreurs de validation {#handling-validation-errors}

Kysera utilise l'analyse sécurisée (safe parsing) pour gérer les erreurs de validation. `ValidationError` est une interface (et non une classe), vous ne pouvez donc pas utiliser `instanceof` avec elle.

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

### Formater les erreurs de validation {#formatting-validation-errors}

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

## Considérations de performance {#performance-considerations}

### Quand ignorer la validation des résultats {#when-to-skip-result-validation}

1. **Requêtes internes de confiance** : Données provenant de votre propre application
2. **Opérations à haut débit** : Lectures en masse où le surcoût de validation compte
3. **Environnements de production** : Utilisez `KYSERA_VALIDATION_MODE=production`

### Quand conserver la validation des résultats {#when-to-keep-result-validation}

1. **Développement** : Détecter rapidement les incohérences de types
2. **Sources de données externes** : Données issues de migrations ou d'imports
3. **Modifications de schéma** : Après des migrations de base de données
4. **Chemins critiques** : Là où l'intégrité des données est primordiale
