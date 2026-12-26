---
title: "Validação"
description: "Estratégias de validação no Kysera"
slug: "/pt-br/docs/core-concepts/validation"
locale: "pt-br"
canonicalId: "core-concepts/validation"
canonicalSha256: "9acbe994eb548f46"
---

# Validação {#validation}


O Kysera usa uma estratégia de validação inteligente que equilibra segurança de tipos e desempenho. A validação é integrada na camada de acesso a dados e funciona perfeitamente com a arquitetura baseada em executores.

## Estratégia de validação {#validation-strategy}

### Validação de entrada (sempre habilitada) {#input-validation-always-enabled}

Todas as entradas externas são validadas usando adaptadores de validação:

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

### Validação de saída (configurável) {#output-validation-configurable}

Os resultados do banco de dados podem ser validados opcionalmente:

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

## Modos de validação {#validation-modes}

A variável de ambiente `KYSERA_VALIDATION_MODE` controla os **helpers de validação autônomos** — `getValidationMode()`, `shouldValidate()` e `createValidator().validateConditional()`. Ela **não** afeta a validação de repositórios:

- A validação de **entrada** do repositório é controlada pela opção de configuração `validationStrategy` (`'strict'` por padrão, `'none'` para desabilitar)
- A validação de **saída** do repositório é controlada pela opção de configuração `validateDbResults` (padrão: `NODE_ENV === 'development'`)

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

Quando a variável não está definida, o modo recorre a `NODE_ENV` (`development` quando `NODE_ENV=development`; caso contrário, `production`).

### Usando getValidationMode {#using-getvalidationmode}

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// Get current mode
const mode = getValidationMode() // 'always' | 'never' | 'development' | 'production'

// Check if validation should run
if (shouldValidate({ mode: 'development' })) {
  // Validate data
}
```

## Definindo schemas {#defining-schemas}

### Schema de entidade {#entity-schema}

Representa a entidade completa conforme armazenada no banco de dados:

```typescript
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  created_at: z.date(),
  updated_at: z.date().nullable()
})
```

### Schema de criação {#create-schema}

Para operações de inserção (exclui campos gerados automaticamente):

```typescript
const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  role: z.enum(['user', 'admin']).default('user')
})
```

### Schema de atualização {#update-schema}

Para operações de atualização (parcial do schema de criação):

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

### Usando createValidator {#using-createvalidator}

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

### Parsing seguro {#safe-parsing}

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

## Validação nas fronteiras da API {#validation-at-api-boundaries}

Valide sempre na camada de API, não apenas nos repositórios:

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

## Regras de validação complexas {#complex-validation-rules}

### Validação entre campos {#cross-field-validation}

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

### Validação assíncrona {#async-validation}

Refinamentos assíncronos são **apenas para validação autônoma** — repositórios executam parsing de forma síncrona, e o Zod lança um erro se um `parse()` síncrono encontrar um refinamento assíncrono. Não passe um schema com refinamento assíncrono como schema `create`/`update` de um repositório; em vez disso, valide com `parseAsync()` na fronteira da API:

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

### Validação condicional {#conditional-validation}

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

## Tratamento de erros {#error-handling}

### Tratando erros de validação {#handling-validation-errors}

O Kysera usa parsing seguro para tratamento de erros de validação. O `ValidationError` é uma interface (não uma classe), portanto você não pode usar `instanceof` com ele.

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

### Formatando erros de validação {#formatting-validation-errors}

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

## Considerações de desempenho {#performance-considerations}

### Quando ignorar a validação de resultados {#when-to-skip-result-validation}

1. **Consultas internas confiáveis**: Dados da sua própria aplicação
2. **Operações de alto throughput**: Leituras em massa onde a sobrecarga da validação faz diferença
3. **Ambientes de produção**: Use `KYSERA_VALIDATION_MODE=production`

### Quando manter a validação de resultados {#when-to-keep-result-validation}

1. **Desenvolvimento**: Detectar incompatibilidades de tipos cedo
2. **Fontes de dados externas**: Dados provenientes de migrações ou importações
3. **Alterações de schema**: Após migrações de banco de dados
4. **Caminhos críticos**: Onde a integridade dos dados é fundamental
