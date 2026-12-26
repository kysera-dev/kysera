---
title: "Architecture"
description: "Comprendre la conception architecturale et les patterns de Kysera"
slug: "/fr/docs/core-concepts/architecture"
locale: "fr"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Architecture {#architecture}


Kysera suit une architecture modulaire en couches conçue pour la flexibilité, la sûreté du typage et l'aptitude à la production. L'architecture s'appuie sur trois couches fondamentales : **Utilitaires de base** → **Exécuteur (fondation)** → **Patterns d'accès aux données (DAL/Repository)**.

## Principes de conception {#design-principles}

### 1. Noyau minimal, tout le reste en option {#1-minimal-core-optional-everything}

Le package principal est volontairement minimaliste (~8 Ko) :

- Gestion des erreurs et codes d'erreur
- Utilitaires de pagination (par offset et par curseur)
- Définitions de types (`Executor`, `Timestamps`, etc.)
- Interface de journalisation (logger)

Les utilitaires d'infrastructure (santé, nouvelle tentative, débogage, tests) sont des packages distincts optionnels :

- `@kysera/infra` - Vérifications de santé, nouvelles tentatives, disjoncteur (circuit breaker), arrêt gracieux
- `@kysera/debug` - Journalisation des requêtes, profilage, formatage SQL
- `@kysera/testing` - Utilitaires de test (annulation de transaction, fabriques)

Tout le reste (pattern repository, plugins) est optionnel et compatible avec le tree-shaking.

### 2. Dépendances externes minimales {#2-minimal-external-dependencies}

Les packages centraux ont un minimum de dépendances à l'exécution :

- `@kysera/executor` n'a aucune dépendance à l'exécution (uniquement `kysely` en peer dependency)
- `@kysera/core` déclare `@kysera/executor` comme dépendance mais n'en importe que les types
- Tous les autres packages centraux ne dépendent que des packages internes de Kysera

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

Cela garantit :

- Une surface d'attaque minimale
- Aucune surcharge liée aux dépendances transitives
- Un contrôle total sur l'exécution du code
- Des exports compatibles avec le tree-shaking

### 3. Architecture ESM uniquement {#3-esm-only-architecture}

Kysera est exclusivement en ESM pour les environnements modernes :

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

Avantages :

- Chargement des modules plus rapide
- Meilleur tree-shaking
- Compatible Deno et Bun
- Aucune surcharge CommonJS

### 4. Mode strict TypeScript {#4-typescript-strict-mode}

Tous les packages utilisent la configuration TypeScript la plus stricte :

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## Architecture en 3 couches {#3-layer-architecture}

L'architecture moderne place **@kysera/executor** comme couche de fondation :

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

Le chemin plein correspond au flux de requête : votre application appelle une requête repository ou DAL, l'exécuteur applique les plugins enregistrés au constructeur de requêtes, et le SQL final s'exécute via Kysely sur la base de données. Détails résumés par le schéma :

- Les **plugins** s'enregistrent une seule fois auprès de l'exécuteur (`createExecutor(db, [...])`) et interceptent dès lors chaque requête, quel que soit le pattern d'accès aux données qui l'a émise.
- **@kysera/executor** pèse ~8 Ko sans aucune dépendance à l'exécution ; son type `KyseraExecutor` étend `Kysely<DB>`, ce qui lui permet de s'intégrer partout où une instance Kysely est attendue.
- Les **packages utilitaires** se placent en marge de la pile, hors du chemin des requêtes : `@kysera/core` (~8 Ko) est une dépendance à l'exécution des packages de patterns et de plugins, tandis que `@kysera/infra`, `@kysera/debug` et `@kysera/testing` sont optionnels et aucun autre package n'en dépend.

### Flux des dépendances {#dependency-flow}

Les flèches partent d'un package vers ce dont il dépend :

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

Deux liaisons méritent une précision : `@kysera/core` déclare `@kysera/executor` comme dépendance mais n'en importe que des types, si bien qu'aucun code de l'exécuteur n'est inclus dans les bundles de core. De plus, `@kysera/audit`, `@kysera/rls` et `@kysera/timestamps` déclarent en supplément `@kysera/repository` comme peer dependency pour leurs extensions de repository — `@kysera/soft-delete` n'en a pas besoin.

## Pattern de fabrique de repository {#repository-factory-pattern}

Le pattern de fabrique permet une injection de dépendances propre :

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## Architecture des plugins {#plugin-architecture}

Les plugins étendent les fonctionnalités via la couche de fondation `@kysera/executor` :

### Flux des plugins à travers l'exécuteur {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. Intercepteurs de requêtes (compatibles Repository et DAL) {#1-query-interceptors-work-with-both-repository--dal}

Modifiez les requêtes avant exécution via l'exécuteur :

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. Extensions de repository (Repository uniquement) {#2-repository-extensions-work-with-repository-only}

Ajoutez de nouvelles méthodes aux repositories :

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## Caractéristiques de performance {#performance-characteristics}

| Package            | Taille      | Surcoût                        | Dépendances           |
| ------------------ | ----------- | ------------------------------ | --------------------- |
| @kysera/core       | ~8 Ko       | Minimal                        | executor              |
| @kysera/executor   | ~8 Ko       | &lt;0.1ms (sans intercepteurs) | 0                     |
|                    |             | &lt;0.2ms (avec intercepteurs) | (kysely peer)         |
| @kysera/repository | ~22 Ko      | &lt;0.3ms par requête          | executor, dal, core   |
| @kysera/dal        | ~4 Ko       | &lt;0.2ms par requête          | executor, core        |
| @kysera/infra      | ~12 Ko      | &lt;0.2ms par requête          | core                  |
| @kysera/debug      | ~5 Ko       | &lt;0.1ms par requête          | core                  |
| @kysera/testing    | ~6 Ko       | Développement uniquement       | core                  |
| Plugins            | 4-12 Ko chacun | &lt;0.1ms par requête       | executor, core        |

### Benchmarks {#benchmarks}

- Pagination par curseur : 72K requêtes/seconde
- Plugin de débogage : 18K requêtes/seconde avec gestion de la mémoire
- Encodage de curseur : 4-5M opérations/seconde
