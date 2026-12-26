---
title: "Beispiele – Übersicht"
description: "Produktionsreife Beispielanwendungen"
slug: "/de/docs/examples/overview"
locale: "de"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Beispiele {#examples}

Produktionsreife Beispielanwendungen zur Demonstration von Kysera-Mustern.

:::info{title="Dokumentation vs. Quellcode"}
Diese Dokumentation zeigt **empfohlene Produktionsmuster** unter Verwendung der vollständigen Kysera-API einschließlich Plugins. Die tatsächlichen Beispielanwendungen in `/examples/` sind **vereinfachte Demonstrationen**, die möglicherweise nicht alle hier gezeigten Funktionen nutzen. Verwenden Sie diese Dokumentation als Leitfaden für die Entwicklung produktiver Anwendungen.
:::

## Verfügbare Beispiele {#available-examples}

### [Blog-Anwendung](/de/docs/examples/blog-app) {#blog-application}

Grundlegendes Beispiel zur Demonstration zentraler Kysera-Funktionen.

**Funktionen:**

- Repository-Muster mit Zod-Validierung
- Soft-Delete mit Wiederherstellung
- Paginierung (Offset und Cursor)
- Integration von Health-Checks
- Transaktionsverwaltung

**Ideal für:** Das Erlernen der Grundlagen sowie einfache CRUD-Anwendungen.

### [E-Commerce-Anwendung](/de/docs/examples/e-commerce) {#e-commerce-application}

Erweiterte Muster für produktive E-Commerce-Systeme.

**Funktionen:**

- Komplexe ACID-Transaktionen
- Bestandsverwaltung mit Sperrmechanismen (Locking)
- Warenkorb-Operationen
- Bestell-Lebenszyklus (State Machine)
- Lagerbestandsvalidierung

**Ideal für:** Das Verständnis von Transaktionen und komplexer Geschäftslogik.

### [Mandantenfähige SaaS-Anwendung](/de/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Architekturmuster für mandantenfähige Unternehmensanwendungen (Multi-Tenant).

**Funktionen:**

- Mandantenisolation (Diskriminatorspalte)
- Automatische Mandantenfilterung
- Request-bezogener Kontext
- Schutz vor mandantenübergreifendem Zugriff
- Mandantenspezifisches Audit-Logging

**Ideal für:** SaaS-Anwendungen und Unternehmenssysteme.

## Lernpfad {#learning-path}

1. **Mit der Blog-App beginnen** – Repository-Muster, Validierung und grundlegendes CRUD erlernen
2. **Zu E-Commerce übergehen** – Transaktionen, State Machines und Locking verstehen
3. **Multi-Tenant erkunden** – Mandantenisolation, RLS und Kontextverwaltung meistern

## Gängige Muster {#common-patterns}

### Repository-Factory {#repository-factory}

Alle Beispiele verwenden das manuell implementierte Repository-Factory-Muster:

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

### Verwendung von Transaktionen {#transaction-usage}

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

### Validierungsstrategie {#validation-strategy}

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

## Beispiele ausführen {#running-examples}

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
