---
title: "Przegląd przykładów"
description: "Gotowe do produkcji przykładowe aplikacje"
slug: "/pl/docs/examples/overview"
locale: "pl"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Przykłady {#examples}

Gotowe do produkcji przykładowe aplikacje prezentujące wzorce Kysera.

:::info{title="Dokumentacja a kod źródłowy"}
Niniejsza dokumentacja przedstawia **zalecane wzorce produkcyjne** wykorzystujące pełne API Kysera, w tym wtyczki. Faktyczne przykładowe aplikacje w katalogu `/examples/` są **uproszczonymi demonstracjami**, które mogą nie korzystać ze wszystkich opisanych tutaj funkcji. Traktuj tę dokumentację jako przewodnik przy budowaniu aplikacji produkcyjnych.
:::

## Dostępne przykłady {#available-examples}

### [Aplikacja blogowa](/pl/docs/examples/blog-app) {#blog-application}

Podstawowy przykład prezentujący kluczowe funkcje Kysera.

**Funkcje:**

- Wzorzec repozytorium z walidacją Zod
- Miękkie usuwanie (soft delete) z przywracaniem
- Paginacja (offsetowa i kursorowa)
- Integracja z kontrolami stanu (health checks)
- Zarządzanie transakcjami

**Najlepszy do:** Nauki podstaw, prostych aplikacji CRUD.

### [Aplikacja e-commerce](/pl/docs/examples/e-commerce) {#e-commerce-application}

Zaawansowane wzorce dla produkcyjnych systemów e-commerce.

**Funkcje:**

- Złożone transakcje ACID
- Zarządzanie stanami magazynowymi z blokowaniem
- Operacje na koszyku zakupowym
- Cykl życia zamówienia (maszyna stanów)
- Walidacja stanów magazynowych

**Najlepszy do:** Zrozumienia transakcji i złożonej logiki biznesowej.

### [Multi-Tenant SaaS](/pl/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Wzorce architektury multi-tenant klasy korporacyjnej.

**Funkcje:**

- Izolacja najemców (kolumna dyskryminatora)
- Automatyczne filtrowanie według najemcy
- Kontekst powiązany z zakresem żądania
- Ochrona między najemcami (cross-tenant)
- Logowanie audytu dla każdego najemcy

**Najlepszy do:** Aplikacji SaaS, systemów klasy enterprise.

## Ścieżka nauki {#learning-path}

1. **Zacznij od aplikacji blogowej** – poznaj wzorzec repozytorium, walidację i podstawowy CRUD
2. **Przejdź do e-commerce** – zrozum transakcje, maszyny stanów i blokowanie
3. **Poznaj Multi-Tenant** – opanuj izolację najemców, RLS i zarządzanie kontekstem

## Popularne wzorce {#common-patterns}

### Fabryka repozytorium {#repository-factory}

Wszystkie przykłady korzystają z ręcznie tworzonego wzorca fabryki repozytorium:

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

### Użycie transakcji {#transaction-usage}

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

### Strategia walidacji {#validation-strategy}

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

## Uruchamianie przykładów {#running-examples}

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
