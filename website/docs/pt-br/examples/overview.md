---
title: "Visão Geral dos Exemplos"
description: "Aplicações de exemplo prontas para produção"
slug: "/pt-br/docs/examples/overview"
locale: "pt-br"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Exemplos {#examples}

Aplicações de exemplo prontas para produção demonstrando os padrões do Kysera.

:::info{title="Documentação vs Código-Fonte"}
Esta documentação apresenta **padrões recomendados para produção** usando a API completa do Kysera, incluindo plugins. As aplicações de exemplo reais em /examples/ são **demonstrações simplificadas** que podem não usar todos os recursos mostrados aqui. Use estes documentos como guia para construir aplicações em produção.
:::

## Exemplos Disponíveis {#available-examples}

### [Aplicação de Blog](/pt-br/docs/examples/blog-app) {#blog-application}

Exemplo fundamental demonstrando os recursos principais do Kysera.

**Recursos:**

- Padrão Repository com validação Zod
- Soft delete com restauração
- Paginação (por offset e por cursor)
- Integração de health checks
- Gerenciamento de transações

**Ideal para:** Aprender o básico, aplicações CRUD simples.

### [Aplicação de E-Commerce](/pt-br/docs/examples/e-commerce) {#e-commerce-application}

Padrões avançados para sistemas de e-commerce em produção.

**Recursos:**

- Transações ACID complexas
- Gerenciamento de estoque com bloqueio (locking)
- Operações de carrinho de compras
- Ciclo de vida de pedidos (máquina de estados)
- Validação de estoque

**Ideal para:** Entender transações, lógica de negócio complexa.

### [SaaS Multi-Tenant](/pt-br/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Padrões corporativos de arquitetura multi-tenant.

**Recursos:**

- Isolamento de tenant (coluna discriminadora)
- Filtragem automática de tenant
- Contexto com escopo de requisição
- Proteção entre tenants (cross-tenant)
- Log de auditoria por tenant

**Ideal para:** Aplicações SaaS, sistemas corporativos.

## Trilha de Aprendizado {#learning-path}

1. **Comece pelo App de Blog** - Aprenda o padrão repository, validação e CRUD básico
2. **Avance para o E-Commerce** - Entenda transações, máquinas de estado e bloqueio (locking)
3. **Explore o Multi-Tenant** - Domine isolamento de tenant, RLS e gerenciamento de contexto

## Padrões Comuns {#common-patterns}

### Factory de Repositório {#repository-factory}

Todos os exemplos usam o padrão de factory de repositório escrito manualmente:

```typescript example
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'
import { z } from 'zod'

// Validation schemas
export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Repository factory function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number) {
      // ... implementation
    },
    async create(input: unknown) {
      const validated = CreateUserSchema.parse(input)
      // ... implementation
    }
    // ... other methods
  }
}
```

### Uso de Transações {#transaction-usage}

```typescript
await db.transaction().execute(async trx => {
  // Create repositories with transaction executor
  const userRepo = createUserRepository(trx)
  const postRepo = createPostRepository(trx)

  const user = await userRepo.create({
    email: 'user@example.com',
    name: 'John Doe'
  })

  await postRepo.create({
    user_id: user.id,
    title: 'My First Post',
    content: 'Hello World'
  })

  // Both succeed or both fail
})
```

### Estratégia de Validação {#validation-strategy}

```typescript standalone
import { z } from 'zod'
import type { Generated, Selectable } from 'kysely'

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
type Input = z.infer<typeof CreateUserSchema>
type UsersTable = Input & { id: Generated<number>; created_at: Generated<Date> }
type User = Input & { id: number; createdAt: Date }

// Row mapper for domain types
const mapUserRow = (row: Selectable<UsersTable>): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  createdAt: row.created_at
})
```

## Executando os Exemplos {#running-examples}

```bash
# Clone repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera

# Install dependencies
pnpm install

# Navigate to example
cd examples/blog-app

# Set up database
createdb blog_example
cp .env.example .env

# Run migrations
pnpm migrate

# Start example
pnpm dev
```
