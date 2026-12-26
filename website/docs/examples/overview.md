---
title: Examples Overview
description: Production-ready example applications
---

# Examples {#examples}

Production-ready example applications demonstrating Kysera patterns.

:::info{title="Documentation vs Source Code"}
This documentation shows **recommended production patterns** using the full Kysera API including plugins. The actual example applications in `/examples/` are **simplified demonstrations** that may not use all features shown here. Use these docs as a guide for building production applications.
:::

## Available Examples {#available-examples}

### [Blog Application](/docs/examples/blog-app) {#blog-application}

Foundational example demonstrating core Kysera features.

**Features:**

- Repository pattern with Zod validation
- Soft delete with restore
- Pagination (offset and cursor)
- Health checks integration
- Transaction management

**Best for:** Learning the basics, simple CRUD applications.

### [E-Commerce Application](/docs/examples/e-commerce) {#e-commerce-application}

Advanced patterns for production e-commerce systems.

**Features:**

- Complex ACID transactions
- Inventory management with locking
- Shopping cart operations
- Order lifecycle (state machine)
- Stock validation

**Best for:** Understanding transactions, complex business logic.

### [Multi-Tenant SaaS](/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Enterprise multi-tenant architecture patterns.

**Features:**

- Tenant isolation (discriminator column)
- Automatic tenant filtering
- Request-scoped context
- Cross-tenant protection
- Per-tenant audit logging

**Best for:** SaaS applications, enterprise systems.

## Learning Path {#learning-path}

1. **Start with Blog App** - Learn repository pattern, validation, basic CRUD
2. **Move to E-Commerce** - Understand transactions, state machines, locking
3. **Explore Multi-Tenant** - Master tenant isolation, RLS, context management

## Common Patterns {#common-patterns}

### Repository Factory {#repository-factory}

All examples use the hand-rolled repository factory pattern:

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

### Transaction Usage {#transaction-usage}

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

### Validation Strategy {#validation-strategy}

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

## Running Examples {#running-examples}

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
