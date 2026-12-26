---
title: "Introduction"
description: "Repositories typés, requêtes fonctionnelles et plugins pour Kysely"
slug: "/fr/docs/introduction"
locale: "fr"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Utilisez des repositories pour les écritures validées et des requêtes fonctionnelles pour les lectures, en partageant un unique exécuteur Kysely.

## Qu'est-ce que Kysera ? {#what-is-kysera}

Kysera s'appuie sur [Kysely](https://kysely.dev). Vous définissez les types de tables et choisissez quels repositories, requêtes et plugins utiliser. Kysera laisse le suivi des entités, le chargement paresseux (lazy loading) et les frontières de transaction à la charge de l'application.

- **Couche d'exécution unifiée** (`@kysera/executor`) — Base d'interception par plugins pour tous les styles de requêtes
- **Pattern Repository** indépendant de la bibliothèque de validation (Zod, Valibot, TypeBox ou native)
- **DAL fonctionnelle** pour des requêtes à inférence de types et des transactions basées sur le contexte
- **Système de plugins** avec intercepteurs de requêtes partagés et extensions dédiées aux repositories pour la suppression logique (soft delete), l'audit, les horodatages et la RLS
- **Utilitaires d'infrastructure** (contrôles de santé, nouvelles tentatives, disjoncteur) sous forme de paquets optionnels
- **Zéro dépendance externe** dans les paquets principaux
- **TypeScript complet** avec prise en charge du mode strict
- **Compatibilité multi-environnements** — Node.js >=22.0.0, Bun >=1.0.0, Deno (expérimental)

## Philosophie {#philosophy}

> « Commencez léger, évoluez selon vos besoins, restez transparent. »

### Principes fondamentaux {#core-principles}

1. **Noyau minimal, tout le reste optionnel**
   - Le noyau ne contient que les utilitaires essentiels (~8 Ko) : erreurs, pagination, types, journalisation
   - L'infrastructure (santé, nouvelles tentatives, arrêt) est un paquet optionnel distinct
   - Le pattern Repository est optionnel
   - Toutes les fonctionnalités sont des plugins optionnels
   - Architecture ESM compatible avec le tree-shaking

2. **L'explicite plutôt que l'implicite**
   - Chaque opération est traçable
   - Aucune propagation de contexte cachée
   - Les frontières de transaction sont explicites
   - Aucun comportement automatique caché

3. **Conception indépendante de la validation**
   - Utilisez n'importe quelle bibliothèque de validation : Zod, Valibot, TypeBox ou aucune
   - Interface d'adaptateur ValidationSchema pour rester indépendant des bibliothèques
   - Rétrocompatible avec les schémas Zod existants

4. **Approche à double API**
   - **Pattern Repository** : opérations CRUD avec validation pour un accès structuré
   - **DAL fonctionnelle** : requêtes à inférence de types avec passage de contexte pour les opérations complexes

5. **Conception pensée pour la production**
   - Contrôles de santé via @kysera/infra (optionnel)
   - Prise en charge de l'arrêt gracieux
   - Disjoncteur et logique de nouvelle tentative
   - Gestion complète des erreurs

## Aperçu des paquets {#package-overview}

### Paquets principaux {#core-packages}

| Paquet                                        | Description                                          | Taille |
| --------------------------------------------- | ---------------------------------------------------- | ------ |
| [@kysera/core](/fr/docs/api/core)             | Gestion des erreurs, pagination, types, journalisation | ~8 Ko  |
| [@kysera/executor](/fr/docs/api/executor)     | Couche d'exécution unifiée (base des plugins)        | ~9 Ko  |
| [@kysera/repository](/fr/docs/api/repository) | Pattern Repository avec adaptateurs de validation    | ~22 Ko |
| [@kysera/dal](/fr/docs/api/dal)               | Couche d'accès aux données fonctionnelle             | ~4 Ko  |

### Paquets d'infrastructure (optionnels) {#infrastructure-packages-opt-in}

| Paquet                                        | Description                                                       | Taille |
| --------------------------------------------- | ----------------------------------------------------------------- | ------ |
| [@kysera/dialects](/fr/docs/api/dialects)     | Adaptateurs de base de données et introspection de schéma         | ~22 Ko |
| [@kysera/infra](/fr/docs/api/infra)           | Contrôles de santé, nouvelles tentatives, disjoncteur, arrêt      | ~12 Ko |
| [@kysera/debug](/fr/docs/api/debug)           | Journalisation des requêtes, profilage, formatage SQL             | ~5 Ko  |
| [@kysera/testing](/fr/docs/api/testing)       | Utilitaires de test (annulation de transaction, fabriques)        | ~6 Ko  |
| [@kysera/migrations](/fr/docs/api/migrations) | Système de migrations avec prise en charge de l'exécution à blanc | ~14 Ko |

### Plugins {#plugins}

| Paquet                                             | Description                              | Taille |
| -------------------------------------------------- | ---------------------------------------- | ------ |
| [@kysera/soft-delete](/fr/docs/plugins/soft-delete) | Plugin de suppression logique            | ~4 Ko  |
| [@kysera/audit](/fr/docs/plugins/audit)            | Plugin de journalisation d'audit         | ~11 Ko |
| [@kysera/timestamps](/fr/docs/plugins/timestamps)  | Plugin d'horodatage automatique          | ~4 Ko  |
| [@kysera/rls](/fr/docs/plugins/rls)                | Plugin de sécurité au niveau des lignes  | ~53 Ko |

## Architecture {#architecture}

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

## Exemple rapide {#quick-example}

### Pattern Repository avec plugins {#repository-pattern-with-plugins}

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

### DAL fonctionnelle avec plugins {#functional-dal-with-plugins}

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

## Prérequis {#requirements}

- **Environnement d'exécution** : Node.js >=22.0.0, Bun >=1.0.0 ou Deno (expérimental)
- **TypeScript** : ^6.0.3 (recommandé pour une meilleure inférence de types)
- **Kysely** : >=0.29.0 (dépendance paire)
- La **validation des repositories** est optionnelle. Utilisez Zod ^4.3.6, Valibot, TypeBox ou un adaptateur personnalisé. `@kysera/migrations` requiert Zod ^4.3.6.
- **Système de modules** : ESM uniquement (pas de CommonJS)

## Bases de données prises en charge {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Étapes suivantes {#next-steps}

- [Démarrage rapide](/fr/docs/getting-started) - Guide de configuration rapide en 5 minutes
- [Concepts de base](/fr/docs/core-concepts/overview) - Comprendre l'architecture
- [Référence de l'API](/fr/docs/api/overview) - Parcourir tous les paquets
- [CLI](/fr/docs/cli/overview) - Initialiser un projet et exécuter des migrations
