---
title: "Валідація"
description: "Довідник API утиліт валідації"
slug: "/uk/docs/api/repository/validation"
locale: "uk"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Валідація {#validation}

Утиліти для валідації вхідних і вихідних даних із підтримкою кількох бібліотек валідації.

## Адаптери валідації {#validation-adapters}

Kysera підтримує кілька бібліотек валідації через адаптери:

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

:::warning{title="Без автоматичного обгортання"}
Фабрика ніколи не обгортає необроблені схеми валідаторів: елементи `schemas` мають
реалізовувати інтерфейс `ValidationSchema` (`parse` + `safeParse`), тому обгортайте
схеми Zod за допомогою `zodAdapter()` явно. Експортований хелпер `normalizeSchema()`
може обгорнути Zod-подібну схему за вас, але автоматично він ніколи не викликається.
:::

### isValidationSchema {#isvalidationschema}

Захисник типу (type guard) для інтерфейсу `ValidationSchema` — перевіряє, чи має значення
викликані методи `parse` та `safeParse`:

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

Отримує поточний режим валідації із середовища.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Змінні середовища {#environment-variables}

1. `KYSERA_VALIDATION_MODE` — задається як `'always'`, `'never'`, `'development'` або `'production'`
2. `NODE_ENV` — використовується як резервне значення, якщо `KYSERA_VALIDATION_MODE` не встановлено

### Приклад {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Визначає, чи має бути увімкнена валідація.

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

### Приклад {#example-1}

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

Створює обгортку валідації з кількома методами. Працює з будь-яким валідатором, сумісним із `ValidationSchema`.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Приклад {#example-2}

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

Безпечний розбір із необов'язковою обробкою помилок. Працює з будь-яким валідатором, сумісним із `ValidationSchema`.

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

### Приклад {#example-3}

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

## Валідація в репозиторіях {#validation-in-repositories}

### Валідація вхідних даних (увімкнена за замовчуванням) {#input-validation-on-by-default}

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

Валідацію вхідних даних **можна** вимкнути за допомогою `validationStrategy: 'none'` — тоді
вхідні дані передаються до бази даних без валідації. Залишайте значення за замовчуванням `'strict'`,
якщо дані вже не пройшли валідацію на іншій межі довіри, і ніколи не вимикайте її
для недовіреного вводу.

### Валідація вихідних даних (конфігурована) {#output-validation-configurable}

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

## Режими валідації {#validation-modes}

Змінна середовища `KYSERA_VALIDATION_MODE` (значення: `always`, `never`,
`development`, `production`; за замовчуванням звертається до `NODE_ENV`) керує **лише**
окремими хелперами `shouldValidate()` та
`createValidator().validateConditional()`, які зводять її до одного
булевого значення:

| Режим | `shouldValidate()` повертає |
| ----- | --------------------------- |
| `always` | `true` |
| `never` | `false` |
| `development` | `true`, якщо `NODE_ENV=development` |
| `production` | `false` |

Репозиторії, створені через фабрику, **ніколи не читають цю змінну**. Їхня
поведінка задається для кожного репозиторію окремо: `validationStrategy` (`'strict'` за замовчуванням \|
`'none'`) керує валідацією вхідних даних, а `validateDbResults` (за замовчуванням:
`NODE_ENV === 'development'`) керує валідацією вихідних даних за схемою
`schemas.entity`.

## Обробка помилок {#error-handling}

Адаптери повторно викидають помилку базової бібліотеки з `parse()` — для
`zodAdapter` це `ZodError`:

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

Для сценаріїв без викидання винятків `safeParse()` повертає нормалізовану структуру помилки. Обидва
типи розміщені в `@kysera/repository` (а не в `@kysera/core`, який експортує лише
`ValidationErrorCodes`), а `ValidationError` є інтерфейсом — його не можна
використовувати з `instanceof`:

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

## Найкращі практики {#best-practices}

### 1. Розділяйте схеми {#1-separate-schemas}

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

### 2. Валідуйте на межах {#2-validate-at-boundaries}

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

### 3. Налаштовуйте валідацію там, де вона застосовується {#3-configure-validation-where-it-applies}

Для репозиторіїв використовуйте параметри конкретного репозиторію — змінні середовища на них не впливають:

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

Залиште `KYSERA_VALIDATION_MODE` для коду, побудованого на окремих хелперах
(`shouldValidate()`, `createValidator().validateConditional()`):

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
