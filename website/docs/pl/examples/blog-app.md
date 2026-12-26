---
title: "Aplikacja blogowa"
description: "Podstawowy przykład CRUD z wykorzystaniem Kysera"
slug: "/pl/docs/examples/blog-app"
locale: "pl"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# Aplikacja blogowa {#blog-application}

Podstawowy przykład demonstrujący główne wzorce Kysera dla platformy blogowej.

## Funkcje {#features}

- Wzorzec repozytorium z walidacją Zod
- Miękkie usuwanie (soft delete) z możliwością przywracania
- Paginacja (oparta na offsecie i kursorze)
- Integracja sprawdzania stanu (health check)
- Zarządzanie transakcjami
- Obsługa błędów

## Schemat bazy danych {#database-schema}

Aplikacja blogowa używa typów TypeScript do definiowania schematu (zamiast instrukcji SQL CREATE TABLE):

```typescript
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    published: boolean // Note: boolean, not status enum
    created_at: Generated<Date>
    updated_at: Date | null
    deleted_at: Date | null
  }
  comments: {
    id: Generated<number>
    post_id: number
    user_id: number
    content: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

## Połączenie z bazą danych {#database-connection}

Przykład wykorzystuje `@kysera/infra` oraz `@kysera/debug` do produkcyjnej konfiguracji bazy danych:

```typescript example
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { gracefulShutdown, createMetricsPool } from '@kysera/infra'
import { withDebug } from '@kysera/debug'
import type { Database } from './schema.js'

// Create base pool
const basePool = new Pool({
  connectionString: process.env['DATABASE_URL'] || 'postgresql://localhost/blog_example',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})

// Wrap pool with metrics (for health checks)
export const pool = createMetricsPool(basePool)

// Create Kysely instance
const baseDb = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: basePool }),
  log: process.env['NODE_ENV'] === 'development' ? ['query', 'error'] : ['error']
})

// Add debug wrapper in development
export const db = withDebug(baseDb, {
  logQuery: process.env['NODE_ENV'] === 'development',
  logParams: false,
  slowQueryThreshold: 100,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms):`, sql)
  }
})
```

### Alternatywa: z wtyczkami {#alternative-with-plugins}

Aby uzyskać automatyczne filtrowanie miękkiego usuwania oraz inne funkcje wtyczek:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
export const executor = await createExecutor(db, [softDeletePlugin()])

// Use executor instead of db in repositories
const userRepo = createUserRepository(executor)

// Queries automatically filter deleted records
const users = await userRepo.findAll() // WHERE deleted_at IS NULL applied automatically
```

## Implementacja repozytorium {#repository-implementation}

Ten przykład demonstruje **ręcznie pisane repozytoria** z jawnymi zapytaniami Kysely. Pokazuje ręczne filtrowanie miękkiego usuwania, ale możesz też użyć wtyczek do automatycznego filtrowania (zobacz alternatywny wzorzec poniżej):

### Repozytorium użytkowników {#user-repository}

```typescript example
import type { Selectable } from 'kysely'
import { z } from 'zod'
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'

// Domain types
export type User = Selectable<UsersTable>

// Validation schemas
export const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  created_at: z.date(),
  deleted_at: z.date().nullable()
})

export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Mapper function
function mapUserRow(row: Selectable<UsersTable>): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    created_at: row.created_at,
    deleted_at: row.deleted_at
  }
}

// Repository function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('deleted_at', 'is', null) // Manual soft-delete filtering
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .where('deleted_at', 'is', null)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          deleted_at: null
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set(validated)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

### Alternatywny wzorzec: z wtyczkami {#alternative-pattern-with-plugins}

Aby uzyskać automatyczne filtrowanie miękkiego usuwania przy użyciu `@kysera/executor`:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Executor } from '@kysera/core'
import { z } from 'zod'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository function (no manual deleted_at filtering needed)
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        // No manual deleted_at filter needed!
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        // No manual deleted_at filter needed!
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    // Soft delete and restore still implemented manually
    // (plugin only provides filtering, not extension methods)
    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

**Kluczowe korzyści:**

- Automatyczne filtrowanie `deleted_at IS NULL` we wszystkich zapytaniach SELECT
- Brak ryzyka pominięcia filtra w nowych zapytaniach
- Spójne zachowanie we wszystkich zapytaniach
- Nadal możesz uzyskać dostęp do surowej bazy danych przez `getRawDb(executor)` dla zapytań wewnętrznych

## Użycie CLI {#cli-usage}

Aplikacja blogowa jest **demonstracją CLI**. Ten samodzielny wariant korzysta z repozytorium z wtyczką soft-delete. Przekaż dedykowaną instancję bazy danych CLI do `main` — zamyka ona tę instancję przy zakończeniu działania.

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { paginate } from '@kysera/core'
import { checkDatabaseHealth } from '@kysera/infra'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}

async function main(db: Kysely<Database>, pool?: Parameters<typeof checkDatabaseHealth>[1]) {
  try {
    const health = await checkDatabaseHealth(db, pool)
    console.log('Database health:', health)
    const orm = await createORM(db, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<Awaited<ReturnType<typeof base.create>>>

    const user = await users.create({ email: 'john@example.com', name: 'John Doe' })
    const found = await db.selectFrom('users').selectAll()
      .where('email', '=', user.email).where('deleted_at', 'is', null).executeTakeFirstOrThrow()
    console.log('Updated:', await users.update(found.id, { name: 'John Updated' }))

    const query = db.selectFrom('users').selectAll().where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc').orderBy('id', 'desc')
    console.log('Page:', await paginate(query, { page: 1, limit: 10 }))

    await users.softDelete(found.id)
    console.log('After soft delete:', await users.findById(found.id)) // null
    await users.restore(found.id)
    console.log('After restore:', await users.findById(found.id))
  } finally {
    await db.destroy()
  }
}
```

## Demonstrowane kluczowe wzorce {#key-patterns-demonstrated}

1. **Ręcznie pisane repozytoria** — bezpośrednie zapytania Kysely bez dodatkowych abstrakcji
2. **Wzorzec fabryki** — `createUserRepository(executor)` dla łatwego wstrzykiwania zależności
3. **Ręczne miękkie usuwanie** — jawne filtrowanie `deleted_at` w zapytaniach
4. **Walidacja Zod** — bezpieczna typowo walidacja wejścia/wyjścia za pomocą `.parse()`
5. **Funkcje mapujące** — oddzielne mapowanie danych z wierszy bazy danych na typy domenowe
6. **Walidacja zależna od środowiska** — walidacja wyników z bazy danych tylko w trybie deweloperskim
7. **Paginacja** — wbudowana paginacja oparta na offsecie za pomocą `paginate()` z `@kysera/core`
8. **Sprawdzanie stanu** — produkcyjne monitorowanie za pomocą `checkDatabaseHealth()` z `@kysera/infra`
9. **Instrumentacja debugowania** — logowanie zapytań i śledzenie wydajności z `@kysera/debug`
10. **Kontrolowane zamykanie** — prawidłowe zamykanie połączeń z `@kysera/infra`

## Uruchamianie przykładu {#running-the-example}

Pełna działająca aplikacja znajduje się w repozytorium pod ścieżką
[examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app).

```bash
# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb blog_example
export DATABASE_URL="postgresql://localhost/blog_example"

# Create tables
pnpm migrate

# Build the example
pnpm build

# Run the CLI demonstration
pnpm start
```

Przykład wykona następujące kroki:

1. Sprawdzi stan bazy danych
2. Utworzy użytkownika
3. Wyszuka użytkownika po adresie e-mail
4. Zaktualizuje użytkownika
5. Wyświetli listę użytkowników z paginacją
6. Miękko usunie i przywróci użytkownika

## Struktura projektu {#project-structure}

```text
blog-app/
├── src/
│   ├── db/
│   │   ├── connection.ts    # Database connection with metrics
│   │   ├── schema.ts        # TypeScript schema definitions
│   │   ├── migrations.ts    # Migration functions
│   │   └── migrate.ts       # Migration runner
│   ├── repositories/
│   │   └── user.repository.ts  # User repository implementation
│   └── index.ts             # Main CLI runner
├── package.json
└── tsconfig.json
```

## Czym różni się od tradycyjnych ORM-ów? {#whats-different-from-traditional-orms}

Kysera nie jest tradycyjnym ORM-em. W przeciwieństwie do ORM-ów z mapowaniem encji, Unit of Work i Identity Map, Kysera zapewnia:

- **Brak magii** — jawne zapytania Kysely zamiast automatycznie generowanych metod
- **Bezpieczeństwo typów** — pełne wnioskowanie typów TypeScript bez dekoratorów
- **Ręczna kontrola** — Ty piszesz zapytania, a Kysera dostarcza narzędzia
- **Lekkość** — brak narzutu w czasie wykonania, tylko bezpieczne typowo funkcje pomocnicze
- **Elastyczność** — używaj dokładnie tyle, ile potrzebujesz
