---
title: "Blog-Anwendung"
description: "Grundlegendes CRUD-Beispiel mit Kysera"
slug: "/de/docs/examples/blog-app"
locale: "de"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# Blog-Anwendung {#blog-application}

Ein grundlegendes Beispiel, das zentrale Kysera-Patterns für eine Blog-Plattform demonstriert.

## Funktionen {#features}

- Repository-Pattern mit Zod-Validierung
- Soft Delete mit Wiederherstellungsfunktion
- Paginierung (Offset- und Cursor-basiert)
- Integration von Health-Checks
- Transaktionsmanagement
- Fehlerbehandlung

## Datenbankschema {#database-schema}

Die `blog-app` verwendet TypeScript-Typen für die Schemadefinition (keine SQL-`CREATE TABLE`-Anweisungen):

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

## Datenbankverbindung {#database-connection}

Das Beispiel verwendet `@kysera/infra` und `@kysera/debug` für ein produktionsreifes Datenbank-Setup:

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

### Alternative: Mit Plugins {#alternative-with-plugins}

Für automatisches Soft-Delete-Filtern und weitere Plugin-Funktionen:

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

## Repository-Implementierung {#repository-implementation}

Dieses Beispiel demonstriert **handgeschriebene Repositories** mit expliziten Kysely-Queries. Das Beispiel zeigt manuelles Soft-Delete-Filtern, Sie können aber auch Plugins für automatisches Filtern verwenden (siehe Alternatives Pattern unten):

### User-Repository {#user-repository}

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

### Alternatives Pattern: Mit Plugins {#alternative-pattern-with-plugins}

Für automatisches Soft-Delete-Filtern mit `@kysera/executor`:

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

**Zentrale Vorteile:**

- Automatisches Filtern nach `deleted_at IS NULL` bei allen `SELECT`-Queries
- Kein Risiko, den Filter in neuen Queries zu vergessen
- Konsistentes Verhalten über alle Queries hinweg
- Weiterhin Zugriff auf die rohe Datenbank über `getRawDb(executor)` für interne Queries

## CLI-Nutzung {#cli-usage}

Die `blog-app` ist eine **CLI-Demonstration**. Diese eigenständige Variante nutzt ein Repository mit dem Soft-Delete-Plugin. Übergeben Sie die dedizierte Datenbankinstanz der CLI an `main`. Beim Beenden schließt sie diese Instanz.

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

## Gezeigte zentrale Patterns {#key-patterns-demonstrated}

1. **Handgeschriebene Repositories** – Direkte Kysely-Queries ohne Wrapper-Abstraktionen
2. **Factory-Pattern** – `createUserRepository(executor)` für einfache Dependency Injection
3. **Manuelles Soft Delete** – Explizites Filtern nach `deleted_at` in Queries
4. **Zod-Validierung** – Typsichere Ein-/Ausgabevalidierung mit `.parse()`
5. **Mapper-Funktionen** – Getrenntes Daten-Mapping von Datenbankzeilen zu Domain-Typen
6. **Umgebungsbewusste Validierung** – Datenbankergebnis-Validierung nur in der Entwicklungsumgebung
7. **Paginierung** – Integrierte Offset-Paginierung mit `paginate()` aus `@kysera/core`
8. **Health-Checks** – Produktionsreifes Monitoring mit `checkDatabaseHealth()` aus `@kysera/infra`
9. **Debug-Instrumentierung** – Query-Logging und Performance-Tracking mit `@kysera/debug`
10. **Graceful Shutdown** – Saubere Verbindungsbereinigung mit `@kysera/infra`

## Ausführen des Beispiels {#running-the-example}

Die vollständige lauffähige Anwendung befindet sich im Repository unter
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

Das Beispiel führt folgende Schritte aus:

1. Datenbankzustand prüfen
2. Benutzer erstellen
3. Benutzer anhand der E-Mail-Adresse finden
4. Benutzer aktualisieren
5. Benutzer mit Paginierung auflisten
6. Benutzer per Soft Delete löschen und wiederherstellen

## Projektstruktur {#project-structure}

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

## Was unterscheidet Kysera von traditionellen ORMs? {#whats-different-from-traditional-orms}

Kysera ist kein traditionelles ORM. Im Gegensatz zu ORMs mit Entity-Mapping, Unit of Work und Identity Map bietet Kysera:

- **Keine Magie** – Explizite Kysely-Queries statt automatisch generierter Methoden
- **Typsicher** – Vollständige TypeScript-Inferenz ohne Decorators
- **Manuelle Kontrolle** – Sie schreiben die Queries, Kysera stellt Utilities bereit
- **Leichtgewichtig** – Kein Runtime-Overhead, nur typsichere Hilfsfunktionen
- **Flexibel** – Nutzen Sie so viel oder so wenig, wie Sie benötigen
