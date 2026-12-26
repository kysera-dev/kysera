---
title: "Panoramica degli esempi"
description: "Applicazioni di esempio pronte per la produzione"
slug: "/it/docs/examples/overview"
locale: "it"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Esempi {#examples}

Applicazioni di esempio pronte per la produzione che dimostrano i pattern di Kysera.

:::info{title="Documentazione vs codice sorgente"}
Questa documentazione mostra i **pattern consigliati per la produzione** utilizzando l'API completa di Kysera inclusi i plugin. Le applicazioni di esempio effettive in `/examples/` sono **dimostrazioni semplificate** che potrebbero non utilizzare tutte le funzionalità mostrate qui. Usa questa documentazione come guida per costruire applicazioni in produzione.
:::

## Esempi disponibili {#available-examples}

### [Applicazione Blog](/it/docs/examples/blog-app) {#blog-application}

Esempio fondamentale che dimostra le funzionalità principali di Kysera.

**Funzionalità:**

- Pattern repository con validazione Zod
- Soft delete con ripristino
- Paginazione (offset e cursor)
- Integrazione degli health check
- Gestione delle transazioni

**Ideale per:** Imparare le basi, applicazioni CRUD semplici.

### [Applicazione E-Commerce](/it/docs/examples/e-commerce) {#e-commerce-application}

Pattern avanzati per sistemi e-commerce in produzione.

**Funzionalità:**

- Transazioni ACID complesse
- Gestione dell'inventario con locking
- Operazioni sul carrello
- Ciclo di vita degli ordini (macchina a stati)
- Validazione delle scorte

**Ideale per:** Comprendere le transazioni, logica di business complessa.

### [SaaS Multi-Tenant](/it/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Pattern di architettura enterprise multi-tenant.

**Funzionalità:**

- Isolamento dei tenant (colonna discriminatrice)
- Filtraggio automatico dei tenant
- Contesto con scope per richiesta
- Protezione cross-tenant
- Audit logging per singolo tenant

**Ideale per:** Applicazioni SaaS, sistemi enterprise.

## Percorso di apprendimento {#learning-path}

1. **Inizia con l'app Blog** - Impara il pattern repository, la validazione, il CRUD di base
2. **Passa all'E-Commerce** - Comprendi transazioni, macchine a stati, locking
3. **Esplora il Multi-Tenant** - Padroneggia isolamento dei tenant, RLS, gestione del contesto

## Pattern comuni {#common-patterns}

### Factory del repository {#repository-factory}

Tutti gli esempi utilizzano il pattern repository factory scritto manualmente:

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

### Utilizzo delle transazioni {#transaction-usage}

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

### Strategia di validazione {#validation-strategy}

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

## Esecuzione degli esempi {#running-examples}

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
