---
title: "Application de blog"
description: "Exemple CRUD de base avec Kysera"
slug: "/fr/docs/examples/blog-app"
locale: "fr"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# Application de blog {#blog-application}

Un exemple fondamental illustrant les modèles de base de Kysera pour une plateforme de blog.

## Fonctionnalités {#features}

- Modèle Repository avec validation Zod
- Suppression logique (soft delete) avec possibilité de restauration
- Pagination (par offset et par curseur)
- Intégration des vérifications de santé
- Gestion des transactions
- Gestion des erreurs

## Schéma de base de données {#database-schema}

L'application blog-app utilise des types TypeScript pour la définition du schéma (et non des instructions SQL CREATE TABLE) :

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

## Connexion à la base de données {#database-connection}

L'exemple utilise `@kysera/infra` et `@kysera/debug` pour une configuration de base de données prête pour la production :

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

### Alternative : avec les plugins {#alternative-with-plugins}

Pour le filtrage automatique des suppressions logiques et d'autres fonctionnalités de plugins :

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

## Implémentation du Repository {#repository-implementation}

Cet exemple illustre des **repositories écrits à la main** avec des requêtes Kysely explicites. L'exemple montre un filtrage manuel des suppressions logiques, mais vous pouvez également utiliser des plugins pour un filtrage automatique (voir le modèle alternatif ci-dessous) :

### Repository utilisateur {#user-repository}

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

### Modèle alternatif : avec les plugins {#alternative-pattern-with-plugins}

Pour le filtrage automatique des suppressions logiques à l'aide de `@kysera/executor` :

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

**Avantages clés :**

- Filtrage automatique `deleted_at IS NULL` sur toutes les requêtes SELECT
- Aucun risque d'oublier le filtre dans de nouvelles requêtes
- Comportement cohérent sur l'ensemble des requêtes
- Toujours possible d'accéder à la base de données brute via `getRawDb(executor)` pour les requêtes internes

## Utilisation en CLI {#cli-usage}

L'application blog-app est une **démonstration CLI**. Cette variante autonome utilise un repository doté du plugin de suppression logique. Passez l'instance de base de données dédiée du CLI à `main`. Elle ferme cette instance lorsqu'elle se termine.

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

## Modèles clés démontrés {#key-patterns-demonstrated}

1. **Repositories écrits à la main** - Requêtes Kysely directes sans abstractions enveloppantes
2. **Modèle fabrique (Factory)** - `createUserRepository(executor)` pour une injection de dépendances simple
3. **Suppression logique manuelle** - Filtrage explicite sur `deleted_at` dans les requêtes
4. **Validation Zod** - Validation d'entrée/sortie sûre vis-à-vis des types avec `.parse()`
5. **Fonctions de mappage** - Séparation du mappage des données entre les lignes de base de données et les types du domaine
6. **Validation sensible à l'environnement** - Validation des résultats de base de données uniquement en développement
7. **Pagination** - Pagination par offset intégrée avec `paginate()` de `@kysera/core`
8. **Vérifications de santé** - Surveillance prête pour la production avec `checkDatabaseHealth()` de `@kysera/infra`
9. **Instrumentation de débogage** - Journalisation des requêtes et suivi des performances avec `@kysera/debug`
10. **Arrêt gracieux** - Nettoyage propre des connexions avec `@kysera/infra`

## Exécution de l'exemple {#running-the-example}

L'application complète et exécutable se trouve dans le dépôt à l'emplacement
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

L'exemple va :

1. Vérifier l'état de santé de la base de données
2. Créer un utilisateur
3. Rechercher un utilisateur par e-mail
4. Mettre à jour l'utilisateur
5. Lister les utilisateurs avec pagination
6. Supprimer logiquement puis restaurer l'utilisateur

## Structure du projet {#project-structure}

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

## Quelle différence avec les ORM traditionnels ? {#whats-different-from-traditional-orms}

Kysera n'est pas un ORM traditionnel. Contrairement aux ORM avec mappage d'entités, Unit of Work et Identity Map, Kysera propose :

- **Aucune magie** - Des requêtes Kysely explicites, pas de méthodes générées automatiquement
- **Sûreté des types** - Inférence TypeScript complète sans décorateurs
- **Contrôle manuel** - Vous écrivez les requêtes, Kysera fournit les utilitaires
- **Légèreté** - Aucun surcoût à l'exécution, uniquement des utilitaires typés
- **Flexibilité** - Utilisez-en autant ou aussi peu que vous le souhaitez
