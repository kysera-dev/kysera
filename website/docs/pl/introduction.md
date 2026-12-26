---
title: "Wprowadzenie"
description: "Bezpieczne typowo repozytoria, zapytania funkcyjne i wtyczki dla Kysely"
slug: "/pl/docs/introduction"
locale: "pl"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Używaj repozytoriów do walidowanych zapisów oraz zapytań funkcyjnych do odczytów, współdzieląc pojedynczy executor Kysely.

## Czym jest Kysera? {#what-is-kysera}

Kysera opiera się na [Kysely](https://kysely.dev). Definiujesz typy tabel i wybierasz, których repozytoriów, zapytań oraz wtyczek chcesz używać. Kysera pozostawia śledzenie encji, leniwe ładowanie (lazy loading) i granice transakcji po stronie aplikacji.

- **Ujednolicona warstwa wykonania** (`@kysera/executor`) - fundament przechwytywania przez wtyczki we wszystkich wzorcach zapytań
- **Wzorzec repozytorium** o architekturze niezależnej od biblioteki walidacji (Zod, Valibot, TypeBox lub natywnie)
- **Funkcyjny DAL** do zapytań z wnioskowaniem typów i transakcji opartych na kontekście
- **System wtyczek** ze współdzielonymi interceptorami zapytań i rozszerzeniami specyficznymi dla repozytoriów (miękkie usuwanie, audyt, znaczniki czasu i RLS)
- **Narzędzia infrastrukturalne** (kontrole stanu, ponawianie, circuit breaker) jako pakiety opcjonalne
- **Zero zewnętrznych zależności** w pakietach podstawowych
- **Pełny TypeScript** ze wsparciem trybu strict
- **Wieloplatformowa zgodność środowisk uruchomieniowych** - Node.js >=22.0.0, Bun >=1.0.0, Deno (eksperymentalnie)

## Filozofia {#philosophy}

> "Zacznij minimalistycznie, rozwijaj w miarę potrzeb, zachowaj przejrzystość."

### Główne zasady {#core-principles}

1. **Minimalny rdzeń, wszystko opcjonalne**
   - Rdzeń zawiera tylko niezbędne narzędzia (~8KB): błędy, stronicowanie, typy, logger
   - Infrastruktura (kontrola stanu, ponawianie, zamykanie) to osobny pakiet opcjonalny
   - Wzorzec repozytorium jest opcjonalny
   - Wszystkie funkcje są opcjonalnymi wtyczkami
   - Architektura ESM przystosowana do tree-shakingu

2. **Jawność ponad niejawność**
   - Każda operacja jest możliwa do prześledzenia
   - Brak ukrytego propagowania kontekstu
   - Granice transakcji są wyraźne
   - Brak automatycznych zachowań w tle

3. **Projekt niezależny od walidacji**
   - Używaj dowolnej biblioteki walidacji: Zod, Valibot, TypeBox lub żadnej
   - Interfejs adaptera `ValidationSchema` zapewniający niezależność od biblioteki
   - Wsteczna kompatybilność z istniejącymi schematami Zod

4. **Podwójne podejście do API**
   - **Wzorzec repozytorium**: operacje CRUD z walidacją dla ustrukturyzowanego dostępu
   - **Funkcyjny DAL**: zapytania z wnioskowaniem typów i przekazywaniem kontekstu dla złożonych operacji

5. **Projekt gotowy na produkcję**
   - Kontrole stanu (health checks) przez @kysera/infra (opcjonalnie)
   - Obsługa łagodnego zamykania (graceful shutdown)
   - Logika circuit breakera i ponawiania prób
   - Kompleksowa obsługa błędów

## Przegląd pakietów {#package-overview}

### Pakiety podstawowe {#core-packages}

| Pakiet                                     | Opis                                                       | Rozmiar |
| ------------------------------------------ | ---------------------------------------------------------- | ------- |
| [@kysera/core](/pl/docs/api/core)             | Obsługa błędów, stronicowanie, typy, logger                | ~8KB    |
| [@kysera/executor](/pl/docs/api/executor)     | Ujednolicona warstwa wykonania (fundament wtyczek)         | ~9KB    |
| [@kysera/repository](/pl/docs/api/repository) | Wzorzec repozytorium z adapterami walidacji                | ~22KB   |
| [@kysera/dal](/pl/docs/api/dal)               | Funkcyjna warstwa dostępu do danych (Data Access Layer)    | ~4KB    |

### Pakiety infrastrukturalne (opcjonalne) {#infrastructure-packages-opt-in}

| Pakiet                                     | Opis                                                            | Rozmiar |
| ------------------------------------------ | --------------------------------------------------------------- | ------- |
| [@kysera/dialects](/pl/docs/api/dialects)     | Adaptery baz danych i introspekcja schematu                     | ~22KB   |
| [@kysera/infra](/pl/docs/api/infra)           | Kontrole stanu, ponawianie, circuit breaker, zamykanie          | ~12KB   |
| [@kysera/debug](/pl/docs/api/debug)           | Logowanie zapytań, profilowanie, formatowanie SQL               | ~5KB    |
| [@kysera/testing](/pl/docs/api/testing)       | Narzędzia testowe (wycofywanie transakcji, fabryki)             | ~6KB    |
| [@kysera/migrations](/pl/docs/api/migrations) | System migracji ze wsparciem uruchomienia próbnego (dry-run)    | ~14KB   |

### Wtyczki {#plugins}

| Pakiet                                           | Opis                                       | Rozmiar |
| ------------------------------------------------ | ------------------------------------------ | ------- |
| [@kysera/soft-delete](/pl/docs/plugins/soft-delete) | Wtyczka miękkiego usuwania (soft delete)   | ~4KB    |
| [@kysera/audit](/pl/docs/plugins/audit)             | Wtyczka logowania audytu                   | ~11KB   |
| [@kysera/timestamps](/pl/docs/plugins/timestamps)   | Wtyczka automatycznych znaczników czasu    | ~4KB    |
| [@kysera/rls](/pl/docs/plugins/rls)                 | Wtyczka zabezpieczeń na poziomie wiersza (RLS) | ~53KB   |

## Architektura {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## Szybki przykład {#quick-example}

### Wzorzec repozytorium z wtyczkami {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### Funkcyjny DAL z wtyczkami {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## Wymagania {#requirements}

- **Środowisko uruchomieniowe**: Node.js >=22.0.0, Bun >=1.0.0 lub Deno (eksperymentalnie)
- **TypeScript**: ^6.0.3 (zalecany dla najlepszego wnioskowania typów)
- **Kysely**: >=0.29.0 (zależność równorzędna)
- **Walidacja w repozytoriach** jest opcjonalna. Użyj Zod ^4.3.6, Valibot, TypeBox lub własnego adaptera. `@kysera/migrations` wymaga Zod ^4.3.6.
- **System modułów**: tylko ESM (bez CommonJS)

## Wspierane bazy danych {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Następne kroki {#next-steps}

- [Pierwsze kroki](/pl/docs/getting-started) - Szybki 5-minutowy przewodnik konfiguracji
- [Podstawowe pojęcia](/pl/docs/core-concepts/overview) - Zrozumienie architektury
- [Dokumentacja API](/pl/docs/api/overview) - Przegląd wszystkich pakietów
- [CLI](/pl/docs/cli/overview) - Inicjalizacja projektu i uruchamianie migracji
