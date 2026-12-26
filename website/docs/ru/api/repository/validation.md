---
title: "Валидация"
description: "Справочник API утилит валидации"
slug: "/ru/docs/api/repository/validation"
locale: "ru"
canonicalId: "api/repository/validation"
canonicalSha256: "a7e5654e89bf1286"
---

# Валидация {#validation}

Утилиты для валидации входных и выходных данных с поддержкой нескольких библиотек валидации.

## Адаптеры валидации {#validation-adapters}

Kysera поддерживает несколько библиотек валидации через адаптеры:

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

:::warning{title="Без автоматического оборачивания"}
Фабрика никогда не оборачивает сырые схемы валидаторов автоматически: записи в `schemas` должны реализовывать интерфейс `ValidationSchema` (`parse` + `safeParse`), поэтому явно оборачивайте схемы Zod с помощью `zodAdapter()`. Экспортируемая вспомогательная функция `normalizeSchema()` может обернуть Zod-подобную схему за вас, но она никогда не вызывается автоматически.
:::

### isValidationSchema {#isvalidationschema}

Защитник типа (type guard) для интерфейса `ValidationSchema` — проверяет, что у значения есть вызываемые методы `parse` и `safeParse`:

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

Получает текущий режим валидации из окружения.

<!-- doc-snippet: skip -->
```typescript
function getValidationMode(): ValidationMode

type ValidationMode = 'always' | 'never' | 'development' | 'production'
```

### Переменные окружения {#environment-variables}

1. `KYSERA_VALIDATION_MODE` — задаётся как `'always'`, `'never'`, `'development'` или `'production'`
2. `NODE_ENV` — используется как запасной вариант, если `KYSERA_VALIDATION_MODE` не задана

### Пример {#example}

```typescript standalone
import { getValidationMode } from '@kysera/repository'

const mode = getValidationMode()
// Returns: 'always' | 'never' | 'development' | 'production'
```

## shouldValidate {#shouldvalidate}

Определяет, должна ли быть включена валидация.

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

### Пример {#example-1}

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

Создаёт обёртку валидации с несколькими методами. Работает с любым валидатором, совместимым с `ValidationSchema`.

<!-- doc-snippet: skip -->
```typescript
function createValidator<T>(schema: ValidationSchema<T>, options?: ValidationOptions): {
  validate(data: unknown): T          // Throws on error
  validateSafe(data: unknown): T | null // Returns null on error
  isValid(data: unknown): boolean      // Returns boolean
  validateConditional(data: unknown): T // Uses mode setting
}
```

### Пример {#example-2}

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

Безопасный разбор с опциональной обработкой ошибок. Работает с любым валидатором, совместимым с `ValidationSchema`.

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

### Пример {#example-3}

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

## Валидация в репозиториях {#validation-in-repositories}

### Валидация входных данных (включена по умолчанию) {#input-validation-on-by-default}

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

Валидацию входных данных **можно** отключить с помощью `validationStrategy: 'none'` — в этом случае входные данные передаются в базу данных без валидации. Оставляйте значение по умолчанию `'strict'`, если только данные не были предварительно провалидированы на другой границе доверия, и никогда не отключайте её для недоверенных входных данных.

### Валидация выходных данных (настраиваемая) {#output-validation-configurable}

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

## Режимы валидации {#validation-modes}

Переменная окружения `KYSERA_VALIDATION_MODE` (значения: `always`, `never`, `development`, `production`; при отсутствии используется `NODE_ENV`) управляет **только** самостоятельными вспомогательными функциями `shouldValidate()` и `createValidator().validateConditional()`, преобразуя её в одно булево значение:

| Режим | `shouldValidate()` возвращает |
| ------------- | -------------------------------- |
| `always` | `true` |
| `never` | `false` |
| `development` | `true`, если `NODE_ENV=development` |
| `production` | `false` |

Репозитории, созданные через фабрику, **никогда не читают эту переменную**. Их поведение задаётся отдельно для каждого репозитория: `validationStrategy` (`'strict'` по умолчанию \| `'none'`) управляет валидацией входных данных, а `validateDbResults` (по умолчанию: `NODE_ENV === 'development'`) управляет валидацией выходных данных по схеме `schemas.entity`.

## Обработка ошибок {#error-handling}

Адаптеры повторно выбрасывают ошибку базовой библиотеки из `parse()` — для `zodAdapter` это `ZodError`:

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

Для сценариев без выбрасывания исключений `safeParse()` возвращает нормализованную структуру ошибки. Оба типа находятся в `@kysera/repository` (а не в `@kysera/core`, который экспортирует только `ValidationErrorCodes`), и `ValidationError` является интерфейсом — его нельзя использовать с `instanceof`:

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

## Лучшие практики {#best-practices}

### 1. Разделяйте схемы {#1-separate-schemas}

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

### 2. Выполняйте валидацию на границах {#2-validate-at-boundaries}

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

### 3. Настраивайте валидацию там, где она применяется {#3-configure-validation-where-it-applies}

Для репозиториев используйте параметры на уровне репозитория — переменные окружения на них не влияют:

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

Оставьте `KYSERA_VALIDATION_MODE` для кода, построенного на самостоятельных вспомогательных функциях (`shouldValidate()`, `createValidator().validateConditional()`):

```bash
# .env.development — validateConditional() always parses
KYSERA_VALIDATION_MODE=always

# .env.production — validateConditional() skips parsing
KYSERA_VALIDATION_MODE=production
```
