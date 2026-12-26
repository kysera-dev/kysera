---
title: "Repository vs DAL"
description: "Choisir entre le pattern Repository et le DAL fonctionnel"
slug: "/fr/docs/guides/dal-vs-repository"
locale: "fr"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository vs DAL fonctionnel {#repository-vs-functional-dal}

Kysera propose deux approches pour l'accès aux données : le **pattern Repository** (`@kysera/repository`) et le **DAL fonctionnel** (`@kysera/dal`). Ce guide vous aide à choisir l'approche la mieux adaptée à votre projet.

## Guide de décision rapide {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## Comparaison des architectures {#architecture-comparison}

### Pattern Repository {#repository-pattern}

Le pattern Repository fournit une abstraction d'accès aux données **orientée objet** au-dessus des tables de la base de données :

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### DAL fonctionnel {#functional-dal}

Le DAL fonctionnel fournit des **fonctions de requête composables** avec inférence de types automatique :

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## Comparaison des fonctionnalités {#feature-comparison}

| Fonctionnalité                       | Repository                    | DAL fonctionnel                 |
| ------------------------------------ | ----------------------------- | ------------------------------- |
| **Paradigme**                        | Orienté objet                 | Fonctionnel                     |
| **Niveau d'abstraction**             | Élevé (méthodes du repository)| Faible (fonctions de requête)   |
| **Inférence de types**               | Génériques explicites         | Automatique à partir des requêtes |
| **Plugins d'interception de requêtes**| ✅ Natif                      | ✅ Natif (via createExecutor)   |
| **Plugins d'extension de repository**| ✅ Natif                      | ❌ Non pris en charge           |
| **Validation**                       | Intégrée (Zod, Valibot, etc.) | Manuelle                        |
| **API de transaction**               | `repo.transaction()`          | `withTransaction()`             |
| **Taille du bundle**                 | ~12 Ko                        | ~7 Ko                           |
| **Courbe d'apprentissage**           | Modérée                       | Exigeante                       |
| **Code répétitif**                   | Plus important                | Moins important                 |
| **Tree-Shaking**                     | Moyen                         | Excellent                       |
| **Tests**                            | Mocker les repositories       | Mocker les fonctions/le contexte|
| **Prise en charge des plugins**      | Complète                      | Via createExecutor              |

## Architecture en détail {#architecture-deep-dive}

Comprendre le fonctionnement des plugins avec les deux patterns nécessite d'examiner l'architecture interne.

### Architecture du système de plugins {#the-plugin-system-architecture}

Le système de plugins de Kysera repose sur deux mécanismes distincts :

1. **Intercepteurs de requêtes** (`interceptQuery`) - Modifient les query builders avant leur exécution
2. **Extensions de repository** (`extendRepository`) - Ajoutent de nouvelles méthodes aux repositories

Les deux patterns prennent en charge les **intercepteurs de requêtes** via `@kysera/executor`. Seul Repository prend en charge les **extensions de repository**.

### Modèle d'interception des plugins {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### Comment KyseraExecutor active les plugins pour le DAL {#how-kyseraexecutor-enables-dal-plugins}

La fonction `createQuery` accepte soit une instance Kysely brute, soit un `KyseraExecutor` :

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext` reconnaît un `DbContext` existant grâce à son marqueur `DB_CONTEXT_SYMBOL` et le transmet tel quel ; tout le reste (Kysely brut ou `KyseraExecutor`) est encapsulé avec `createContext`.

Lorsque vous passez un `KyseraExecutor` à une requête DAL :

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

Le `KyseraExecutor` est un **Proxy** qui intercepte les appels à `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL) et `mergeInto`, en appliquant tous les hooks `interceptQuery` des plugins avant de retourner le query builder.

### La différence technique {#the-technical-difference}

| Aspect                       | Repository                                    | DAL avec createExecutor           | DAL sans createExecutor           |
| ---------------------------- | --------------------------------------------- | --------------------------------- | --------------------------------- |
| **Construction de requêtes** | Via les méthodes du repository                | Appels directs à `ctx.db.xxx()`   | Appels directs à `ctx.db.xxx()`   |
| **Point d'interception**     | Proxy KyseraExecutor                          | Proxy KyseraExecutor              | Aucun                             |
| **Intercepteurs de requêtes**| ✅ Pris en charge                             | ✅ Pris en charge                 | ❌ Non disponible                 |
| **Extensions de repository** | ✅ Pris en charge                             | ❌ Non disponible                 | ❌ Non disponible                 |
| **Extension de méthodes**    | `extendRepository` enveloppe les méthodes CRUD| N/A - aucune méthode à envelopper | N/A - aucune méthode à envelopper |

## Système de plugins {#plugin-system}

### Architecture des plugins {#plugin-architecture}

Les plugins Kysera disposent de deux mécanismes d'intégration :

1. **Intercepteurs de requêtes** (`interceptQuery`) - Fonctionnent à la fois avec Repository et avec le DAL (via `KyseraExecutor`)
2. **Extensions de repository** (`extendRepository`) - Fonctionnent uniquement avec le pattern Repository

### Fonctionnement des plugins {#how-plugins-work}

Les plugins sont définis avec l'interface suivante :

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### Comportement des plugins selon le pattern {#plugin-behavior-by-pattern}

| Plugin                  | Repository                                                         | DAL avec KyseraExecutor                 | DAL sans KyseraExecutor         |
| ----------------------- | ------------------------------------------------------------------ | --------------------------------------- | ------------------------------- |
| **@kysera/soft-delete** | Filtre automatiquement `deleted_at IS NULL` + méthodes d'extension | Filtre automatiquement `deleted_at IS NULL` | Filtrage manuel requis      |
| **@kysera/timestamps**  | Définit automatiquement `created_at`/`updated_at`                  | N/A (utilise `extendRepository`)        | Définition manuelle requise     |
| **@kysera/audit**       | Journalise automatiquement toutes les modifications + méthodes d'extension | N/A (utilise `extendRepository`)  | Journalisation manuelle requise |
| **@kysera/rls**         | Filtre automatiquement par tenant, valide l'accès                  | Filtre automatiquement par tenant       | Contexte disponible, filtres manuels |

**Point clé :** Les plugins qui n'utilisent que `interceptQuery` (comme le filtrage soft-delete et le filtrage RLS) fonctionnent avec le DAL lorsqu'on utilise `KyseraExecutor`. Les plugins qui reposent sur `extendRepository` (comme la méthode `restoreFromAudit()` d'audit ou la gestion automatique des timestamps) ne fonctionnent qu'avec Repository.

### Exemple : Soft Delete {#example-soft-delete}

**Repository (filtrage automatique + méthodes d'extension) :**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**DAL avec createExecutor (filtrage automatique uniquement) :**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**DAL sans createExecutor (filtrage manuel) :**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## Compatibilité RLS (Row-Level Security) {#rls-row-level-security-compatibility}

### Repository avec RLS {#repository-with-rls}

RLS fonctionne de manière transparente avec Repository (filtrage automatique + validation) :

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### DAL avec RLS (via createExecutor) {#dal-with-rls-via-createexecutor}

Le filtrage RLS fonctionne automatiquement avec `createExecutor` :

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### DAL sans createExecutor (filtrage manuel) {#dal-without-createexecutor-manual-filtering}

Sans `createExecutor`, le contexte RLS est disponible mais le filtrage est manuel :

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### Prise en charge des fonctionnalités RLS {#rls-feature-support}

| Fonctionnalité RLS                    | Repository | DAL avec createExecutor      | DAL sans createExecutor |
| ------------------------------------- | ---------- | ---------------------------- | ----------------------- |
| `rlsContext.runAsync()`               | ✅ Oui     | ✅ Oui                       | ✅ Oui                  |
| `rlsContext.getContextOrNull()`       | ✅ Oui     | ✅ Oui                       | ✅ Oui                  |
| `rlsContext.asSystemAsync()`          | ✅ Oui     | ✅ Oui                       | ✅ Oui                  |
| Filtrage SELECT automatique           | ✅ Oui     | ✅ Oui                       | ❌ Non                  |
| Validation automatique des mutations  | ✅ Oui     | ❌ Non (méthode d'extension) | ❌ Non                  |
| `repo.withoutRLS()`                   | ✅ Oui     | ❌ Non (méthode d'extension) | ❌ Non                  |
| `repo.canAccess()`                    | ✅ Oui     | ❌ Non (méthode d'extension) | ❌ Non                  |

## Gestion des transactions {#transaction-handling}

Les deux patterns prennent en charge les transactions, mais avec des API différentes :

### Transactions avec Repository {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### Transactions avec le DAL {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## Combiner les deux patterns (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Vous pouvez utiliser les deux patterns dans la même application avec le pattern **CQRS-lite** via `orm.transaction()` :

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Pattern CQRS-lite"}
La méthode `orm.transaction()` crée un `DbContext` qui fonctionne à la fois avec les patterns Repository et DAL. Les deux partagent les mêmes intercepteurs de plugins, garantissant un comportement cohérent. Repository bénéficie en plus des méthodes d'extension des plugins.
:::

:::warning{title="Les repositories ne rejoignent pas automatiquement les transactions"}
Les repositories créés avec `orm.createRepository()` restent liés à l'exécuteur de base. Appeler `userRepo.create()` directement à l'intérieur de `orm.transaction()` s'exécuterait **en dehors** de la transaction — l'écriture ne serait pas annulée avec elle. Rattachez toujours avec `repo.withTransaction(trx)` à l'intérieur du callback ; le repository rattaché conserve tous ses plugins.
:::

## Quand utiliser chaque pattern {#when-to-use-each-pattern}

### Utilisez Repository quand : {#use-repository-when}

- Vous avez besoin de **méthodes d'extension de repository** (`restoreFromAudit()`, timestamps automatiques du repository)
- Vous avez besoin d'une **validation automatique** (Zod, Valibot, etc.) sur toutes les opérations
- Votre équipe préfère les **patterns orientés objet**
- Vous voulez une **API cohérente** sur toutes les tables
- Vous construisez une **architecture en couches traditionnelle**
- Vous avez besoin à la fois d'intercepteurs de requêtes ET de méthodes d'extension provenant de plugins

### Utilisez le DAL avec createExecutor quand : {#use-dal-with-createexecutor-when}

- Vous avez besoin de **plugins d'interception de requêtes** (filtrage soft-delete, filtrage RLS)
- Vous avez besoin de **requêtes complexes et personnalisées** au-delà du CRUD
- Vous préférez les patterns de **programmation fonctionnelle**
- Vous voulez une **inférence de types maximale** à partir des requêtes
- La **taille du bundle** est critique (7 Ko contre 12 Ko pour repository)
- Vous utilisez une **Vertical Slice Architecture**
- Vous voulez que les requêtes soient **colocalisées** avec le code de la fonctionnalité
- Vous n'avez pas besoin de méthodes d'extension de repository

### Utilisez le DAL sans createExecutor quand : {#use-dal-without-createexecutor-when}

- Vous n'avez besoin d'aucun plugin
- Vous voulez un **surcoût minimal** et un accès direct à Kysely
- Vous construisez des opérations CRUD simples
- Les fonctionnalités des plugins peuvent être implémentées manuellement si nécessaire

### Utilisez les deux quand : {#use-both-when}

- Repository pour les **opérations d'écriture** avec prise en charge complète des plugins (création, mise à jour, suppression)
- Le DAL pour les **opérations de lecture complexes** (rapports, analytique, agrégations)
- Vous voulez partager des plugins via `createExecutor` entre les deux patterns
- Différentes équipes ont des préférences différentes
- Vous migrez progressivement d'un pattern à l'autre

## Guide de migration {#migration-guide}

### De Repository vers le DAL {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### Du DAL vers Repository {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## Bonnes pratiques {#best-practices}

### Pour Repository {#for-repository}

1. **Gardez des repositories légers** - uniquement l'accès aux données, sans logique métier
2. **Utilisez le pattern factory** pour l'injection de dépendances
3. **Définissez des schémas clairs** pour les opérations de création et de mise à jour
4. **N'ordonnez pas les plugins manuellement** - l'ordre d'exécution provient de la `priority` du plugin (RLS 1000 → suppression logique 500 → horodatage 100 → audit 50), et non de l'ordre dans le tableau

### Pour la DAL {#for-dal}

1. **Créez des fonctions de requête réutilisables** pour les opérations courantes
2. **Utilisez les utilitaires de composition** (`compose`, `parallel`, `chain`)
3. **Créez des helpers middleware** pour les préoccupations transversales
4. **Utilisez `createTransactionalQuery`** pour les opérations nécessitant des transactions

### Pour les deux {#for-both}

1. **Choisissez un pattern principal** pour éviter toute confusion
2. **Documentez votre choix** dans le README du projet
3. **Restez cohérent** au sein de chaque module ou fonctionnalité
4. **Testez rigoureusement** - les deux patterns reposent sur des approches de test différentes

## Voir aussi {#see-also}

- [API Repository](/fr/docs/api/repository) - Référence du pattern Repository
- [API DAL](/fr/docs/api/dal) - Référence de la DAL fonctionnelle
- [Présentation des plugins](/fr/docs/plugins/overview) - Architecture du système de plugins
- [Plugin RLS](/fr/docs/plugins/rls) - Sécurité au niveau des lignes
- [Bonnes pratiques](/fr/docs/guides/best-practices) - Patterns de production
