---
title: "@kysera/dal"
description: "Référence de l'API de la couche d'accès aux données fonctionnelle"
slug: "/fr/docs/api/dal"
locale: "fr"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Couche d'accès aux données fonctionnelle pour Kysera — Fonctions de requête, transmission de contexte, prise en charge des plugins et utilitaires de composition.

## Installation {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Présentation {#overview}

**Dépendances :** `@kysera/core`, `@kysera/executor` (peer : kysely >=0.29.0)

`@kysera/dal` propose une approche fonctionnelle de l'accès aux bases de données comme alternative aux patterns de dépôt (repository) traditionnels. Au lieu de classes et de méthodes, vous écrivez des **fonctions de requête** composables, sûres sur le plan des types et faciles à tester.

:::info
Passez un exécuteur Kysera pour partager les intercepteurs de requêtes tels que les filtres de suppression logique (soft-delete) et les politiques RLS. L'injection d'horodatages et la journalisation d'audit sont des extensions de dépôt (repository). Les écritures directes via la DAL nécessitent leur propre gestion pour ces fonctionnalités.
:::

## Fonctionnalités clés {#key-features}

- **Fonctions de requête** - Des fonctions pures au lieu de méthodes de dépôt
- **Inférence de types** - Les types de retour sont automatiquement inférés à partir des requêtes
- **Transmission de contexte** - Contexte de base de données explicite (sans conteneurs d'injection de dépendances)
- **Prise en charge des plugins** - Interception automatique des plugins via l'intégration de `@kysera/executor`
- **Prise en charge des transactions** - Gestion de transactions de premier ordre avec propagation automatique des plugins
- **Utilitaires de composition** - Combinez des requêtes avec `compose`, `chain`, `parallel`, `conditional`, `mapResult`
- **Dépendances allégées** - Dépendances d'exécution limitées à `@kysera/core` et `@kysera/executor` uniquement (peer : Kysely)
- **Entièrement typé** - Prise en charge complète de TypeScript avec le mode strict activé

## Démarrage rapide {#quick-start}

### Utilisation de base (sans plugins) {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### Avec des plugins (via KyseraExecutor) {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## Concepts fondamentaux {#core-concepts}

### Fonctions de requête {#query-functions}

Les fonctions de requête sont les briques de base de la DAL fonctionnelle. Elles acceptent un contexte de base de données et des arguments, et retournent une Promise contenant le résultat :

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**Inférence du type de retour :** TypeScript infère automatiquement le type de retour à partir de votre requête :

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Contexte de base de données {#database-context}

`DbContext` encapsule soit une instance Kysely, soit une Transaction, soit un KyseraExecutor, en fournissant des métadonnées sur le contexte d'exécution :

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### Transactions {#transactions}

`withTransaction()` conserve la chaîne d'exécuteurs active, les métadonnées des plugins et le schéma. Un intercepteur désactivé reste désactivé. Passez le contexte du callback à chaque requête appartenant à la transaction. Lorsque vous l'associez à un dépôt (repository), utilisez la [réassociation de transaction](/fr/docs/core-concepts/transactions).

Exécutez plusieurs requêtes de manière atomique dans une transaction :

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**Propagation des plugins dans les transactions :** Lors de l'utilisation de `KyseraExecutor`, les plugins sont automatiquement propagés aux contextes de transaction :

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Utilitaires de composition {#composition-utilities}

### compose {#compose}

Composez deux requêtes séquentiellement :

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

Chaînez plusieurs transformations :

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Exécutez plusieurs requêtes simultanément :

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

Exécutez conditionnellement :

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Transformez des résultats sous forme de tableau :

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## Référence API {#api-reference}

### Gestion du contexte {#context-management}

#### createContext {#createcontext}

Créez un contexte de base de données à partir de n'importe quelle instance de base de données.

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**Paramètres :**

- `db` - Instance de base de données (Kysely, Transaction, KyseraExecutor ou KyseraTransaction)
- `options` - Objet de configuration optionnel ou booléen (booléen pour la rétrocompatibilité avec `isTransaction`)

**Retourne :** `DbContext<DB>` avec les propriétés suivantes :

- `db` - L'instance de base de données (encapsulée avec le schéma si spécifié)
- `isTransaction` - Booléen indiquant si le contexte se trouve dans une transaction
- `schema` - Le schéma PostgreSQL (si spécifié)

**Notes :**

- Prend en charge les instances Kysely brutes et KyseraExecutor compatible avec les plugins
- Lors de l'utilisation de KyseraExecutor, les plugins sont automatiquement préservés dans le contexte
- L'état de la transaction est détecté via la propriété `isTransaction` sur l'instance de base de données
- Le contexte est immuable — toute modification retourne un nouveau contexte
- Lorsque `schema` est spécifié, l'instance `db` est encapsulée avec `.withSchema(schema)`

**Intégration avec @kysera/executor :**

Lorsque vous passez un `KyseraExecutor` à `createContext()`, les intercepteurs de plugins de l'exécuteur sont automatiquement disponibles pour toutes les requêtes qui utilisent le contexte. Cela permet aux requêtes DAL de bénéficier du filtrage automatique (suppression logique, RLS) sans aucune configuration supplémentaire.

**Exemple :**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

Fonction pratique pour créer un contexte restreint à un schéma.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Paramètres :**

- `db` - Instance de base de données ou d'exécuteur (pas de transactions — utilisez `createContext` pour celles-ci)
- `schema` - Nom du schéma PostgreSQL auquel restreindre toutes les requêtes

**Retourne :** `DbContext<DB>` avec le schéma appliqué

**Notes :**

- API plus simple que `createContext` lorsque seul le schéma est nécessaire
- N'accepte pas `Transaction<DB>` ni `KyseraTransaction<DB>` (niveau supérieur uniquement)
- Appelle en interne `createContext(db, { schema })`

**Cas d'utilisation :**

1. **Applications multi-locataires (pattern schéma par locataire) :**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Séparation par domaine :**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Exécutez une fonction avec un contexte de base de données.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Crée un contexte sans transaction. Prend en charge aussi bien les instances Kysely que KyseraExecutor.

**Exemple :**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Vérifiez si le contexte se trouve dans une transaction.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Exemple :**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Normalisez n'importe quelle entrée acceptée vers un `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Retourne l'entrée telle quelle s'il s'agit déjà d'un `DbContext` (détecté via `isDbContext()`) ; sinon, l'encapsule avec `createContext()`. Il s'agit du même normalisateur que les utilitaires de composition intégrés (`compose`, `chain`, `parallel`, ...) utilisent en interne — utilisez-le lorsque vous écrivez vos propres combinateurs afin qu'ils acceptent indifféremment un contexte ou une instance de base de données brute :

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### Création de requêtes {#query-creation}

#### createQuery {#createquery}

Créez une fonction de requête typée.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Les fonctions de requête sont les briques de base de la DAL fonctionnelle. Elles reçoivent un contexte de base de données ainsi que des arguments, et retournent une Promise. Le type de résultat est automatiquement inféré à partir de la requête. Prend en charge les instances Kysely brutes et KyseraExecutor compatible avec les plugins.

**Exemple :**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

Créez une fonction de requête qui exige une transaction.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Lève une erreur si elle est appelée en dehors d'un contexte de transaction.

**Exemple :**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

Exécutez une fonction dans une transaction.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Paramètres :**

- `db` - Instance de base de données (Kysely ou KyseraExecutor) ou `DbContext` existant (passez le contexte pour préserver son schéma et activer l'imbrication par points de sauvegarde)
- `fn` - Fonction à exécuter dans le contexte de transaction
- `options` - Options de transaction optionnelles (niveau d'isolation, logger, gestion des erreurs de rollback — voir ci-dessous)

**Retourne :** `Promise<T>` - Résultat de la fonction

**Notes :**

- Si la base de données est un `KyseraExecutor`, les plugins sont automatiquement propagés au contexte de transaction à l'aide de `wrapTransaction()`
- Pour les instances Kysely simples, crée une transaction Kysely standard sans plugins
- La fonction reçoit un `DbContext<DB>` avec `isTransaction: true`
- Suit la sémantique de transaction de Kysely (commit automatique en cas de succès, rollback automatique en cas d'erreur)
- Passer un `DbContext` existant (par exemple issu de `createSchemaContext`) préserve son schéma dans le contexte de transaction

**Transactions imbriquées (points de sauvegarde / savepoints) :**

`withTransaction()` prend en charge l'imbrication. Lorsqu'elle est appelée à l'intérieur d'une transaction existante, elle n'ouvre pas de nouvelle transaction de niveau supérieur — elle crée automatiquement un point de sauvegarde à la place (`SAVEPOINT kysera_sp_N` ; `SAVE TRANSACTION` sur MSSQL). En cas de succès, le point de sauvegarde est libéré ; si la fonction imbriquée lève une exception, seul le point de sauvegarde est annulé (rollback) et la transaction externe reste intacte :

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

N'appelez **pas** `ctx.db.transaction().execute()` à l'intérieur d'une transaction pour obtenir un point de sauvegarde — cela tente d'ouvrir une transaction imbriquée de niveau supérieur, ce que Kysely 0.29 rejette. Utilisez plutôt des appels `withTransaction()` imbriqués.

**Options de transaction :**

Le paramètre `options` permet de spécifier le niveau d'isolation :

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Note :** L'option `isolationLevel` est transmise à Kysely, mais peut ne pas être prise en charge par tous les pilotes de base de données. Consultez la documentation de votre base de données et de votre pilote pour connaître les niveaux d'isolation pris en charge.

**Exemple :**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**Avec KyseraExecutor (plugins propagés) :**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### Utilitaires de composition {#composition-utilities-1}

#### compose {#compose-1}

Composez deux fonctions de requête séquentiellement. Le résultat de la première requête est transmis à la seconde.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Exemple :**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

Chaînez plusieurs opérations sur le résultat d'une requête.

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

Besoin de plus de 7 transformations ? Chaînez la requête déjà chaînée : `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Exemple :**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

Exécutez plusieurs requêtes en parallèle. Toutes les requêtes reçoivent les mêmes arguments et sont exécutées simultanément.

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**Exemple :**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

Exécutez une requête conditionnellement.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Exemple :**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

Appliquez une transformation sur les résultats d'une requête.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Exemple :**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## Types TypeScript {#typescript-types}

### DbContext {#dbcontext}

Contexte de base de données pour les fonctions de requête. Prend en charge aussi bien les instances Kysely brutes que KyseraExecutor compatible avec les plugins.

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="Créez toujours les contextes via l'API"}
`DbContext` inclut la propriété marqueur `[DB_CONTEXT_SYMBOL]: true`. Les littéraux d'objet construits manuellement comme `{ db, isTransaction: false }` ne possèdent pas ce marqueur et échouent à `isDbContext()` — les fonctions DAL les traiteront alors comme des instances de base de données brutes (perdant notamment la préservation du schéma). Créez toujours les contextes avec `createContext()`, `createSchemaContext()` ou `toContext()`.
:::

**Propriété Schema :**

Lorsque `schema` est défini, toutes les requêtes exécutées via `ctx.db` utilisent le schéma PostgreSQL spécifié au lieu du schéma par défaut (généralement 'public'). Le schéma est appliqué via la méthode `.withSchema()` de Kysely.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Signature de fonction de requête. Une fonction de requête accepte un contexte de base de données ou toute instance de base de données et des arguments, et retourne une Promise contenant le résultat.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Options pour l'exécution des transactions.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Remarque :** L'option `isolationLevel` s'applique uniquement aux transactions de premier niveau — elle est définie via `transactionBuilder.setIsolationLevel()` de Kysely avant le démarrage de la transaction. Elle est ignorée pour les appels imbriqués (points de sauvegarde), et la prise en charge varie selon le pilote ; consultez la documentation de votre base de données et de votre pilote concernant les niveaux d'isolation pris en charge.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Options de transaction étendues avec prise en charge d'un logger et gestion des erreurs de rollback.

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**Exemples :**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

Erreur levée lorsqu'une requête transactionnelle est exécutée en dehors d'un contexte de transaction.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Étend `DatabaseError` de `@kysera/core` pour une hiérarchie d'erreurs cohérente — elle porte `code: 'DB_TRANSACTION_FAILED'` et prend en charge `.toJSON()`.

**Message par défaut :** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Quand elle est levée :** Par les requêtes créées avec `createTransactionalQuery()` lorsqu'elles sont appelées en dehors d'une transaction.

**Exemple :**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### Utilitaires d'inférence de types {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

Type de résultat pour l'exécution parallèle de requêtes.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Remarque :** Ce type possède 3 paramètres de type : `DB` (schéma de base de données), `TArgs` (arguments de requête) et `T` (objet de requêtes).

### Symboles et utilitaires avancés {#advanced-symbols-and-utilities}

Pour les cas d'usage avancés (tests, détection de contexte personnalisé, débogage), DAL exporte des symboles internes :

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Symboles exportés :**

- **`DB_CONTEXT_SYMBOL`** - Symbole utilisé pour identifier les objets `DbContext`. Vérifiez si un objet est un contexte : `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - Marqueur symbole défini sur les instances de base de données pendant `withTransaction()`. Utilisé pour la détection des transactions imbriquées.
- **`SAVEPOINT_COUNTER_SYMBOL`** - Symbole reflétant le dernier identifiant de point de sauvegarde émis pour une instance de base de données. Le compteur lui-même est global au processus et monotone — les noms de points de sauvegarde (`kysera_sp_N`) sont uniques dans tout le processus, et non numérotés `1..n` par transaction. Cela garantit des noms sans collision même lorsque des instances dérivées (`withSchema()`, ré-enveloppements par l'exécuteur) sont impliquées.

**Garde de type :**

- **`isDbContext<DB>(obj)`** - Garde de type qui retourne `true` si `obj` est un objet `DbContext` valide

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="Symboles internes"}
Ces symboles sont exportés pour des cas d'usage avancés, mais sont considérés comme une API interne. Ne les utilisez que lorsque cela est nécessaire (par exemple, tests, débogage, gestion personnalisée du contexte). Les valeurs des symboles peuvent changer d'une version à l'autre.
:::

### Types d'exécuteur réexportés {#re-exported-executor-types}

Pour plus de commodité, `@kysera/dal` réexporte des types depuis `@kysera/executor` :

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**Types réexportés :**

- **`Plugin`** - Interface de plugin pour créer des plugins personnalisés
- **`KyseraExecutor<DB>`** - Type de wrapper Kysely compatible avec les plugins
- **`KyseraTransaction<DB>`** - Type de wrapper Transaction compatible avec les plugins
- **`AnyKyseraExecutor<DB>`** - Union de KyseraExecutor ou KyseraTransaction
- **`QueryBuilderContext`** - Contexte passé aux hooks `interceptQuery`
- **`ExecutorConfig`** - Configuration pour la création d'exécuteur
- **`KyseraExecutorMarker<DB>`** - Interface marqueur pour identifier les exécuteurs
- **`PluginValidationDetails`** - Détails des erreurs de validation de plugin
- **`PluginValidationErrorType`** - Type d'erreur de validation de plugin

**Classes réexportées :**

- **`PluginValidationError`** - Erreur levée lorsque la validation d'un plugin échoue

:::note{title="Fonctions d'exécuteur non réexportées"}
Les fonctions comme `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()` et `wrapTransaction()` ne sont **pas** réexportées depuis `@kysera/dal`. Importez-les directement depuis `@kysera/executor` :

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Fonctions liées au schéma (natives à DAL) :**

- **`createSchemaContext()`** - Créer un contexte limité à un schéma (voir ci-dessus)
- **`CreateContextOptions`** - Interface d'options avec la propriété `schema`

Consultez la [documentation de @kysera/executor](/fr/docs/api/executor) pour tous les détails sur les types et fonctions d'exécuteur.

### Préservation du schéma dans les transactions {#schema-preservation-in-transactions}

Lorsque vous utilisez `withTransaction()` avec un contexte doté d'un schéma, passez le **contexte lui-même** (et non `ctx.db`) et le schéma est automatiquement préservé :

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Fonctionnement :**

1. `withTransaction()` vérifie son premier argument avec `isDbContext()` — seul un véritable `DbContext` (portant le marqueur `DB_CONTEXT_SYMBOL`) expose le `schema` du parent
2. La transaction est enveloppée avec `.withSchema()` en utilisant le schéma du parent
3. Le contexte résultant a à la fois `isTransaction: true` et `schema` définis
4. Les points de sauvegarde imbriqués préservent également le schéma

:::caution{title="Passez le contexte, pas ctx.db"}
Si vous passez `ctx.db` (ou un exécuteur brut) au lieu du contexte, `isDbContext()` retourne `false` et `txCtx.schema` sera `undefined` — la garantie `txCtx.schema === 'tenant_123'` ne tient que lorsque le `DbContext` lui-même est passé à `withTransaction()`.
:::

## Intégration des plugins {#plugin-integration}

:::tip{title="Intégration avec KyseraExecutor"}
**DAL s'intègre de manière transparente avec `@kysera/executor` pour la prise en charge des plugins !** Lorsque vous passez un `KyseraExecutor` aux requêtes DAL, les plugins intercepteurs de requêtes comme `@kysera/soft-delete` et `@kysera/rls` sont automatiquement appliqués.
:::

### Fonctionnement de la prise en charge des plugins {#how-plugin-support-works}

DAL s'intègre avec `@kysera/executor` pour activer la prise en charge des plugins. L'intégration repose sur les deux mécanismes du système de plugins :

1. **`interceptQuery`** - Modifie les constructeurs de requêtes (ajoute des clauses WHERE, des filtres, des politiques) - **✅ Entièrement pris en charge dans DAL via KyseraExecutor**
2. **`extendRepository`** - Ajoute des méthodes aux dépôts (softDelete, restore, etc.) - **⚠️ Dépôt uniquement (non applicable à DAL)**

### Utiliser des plugins avec DAL {#using-plugins-with-dal}

Pour utiliser des plugins avec DAL, créez un `KyseraExecutor` avec vos plugins et passez-le à vos fonctions de requête :

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**Ce que vous obtenez avec DAL + KyseraExecutor :**

- ✅ **Intercepteurs de requêtes** (`interceptQuery`) - Filtrage automatique et politiques RLS (la journalisation d'audit repose sur `extendRepository` et n'est pas appliquée sur le chemin DAL — voir la matrice ci-dessous)
- ✅ **Propagation des plugins dans les transactions** - Les plugins fonctionnent automatiquement dans `withTransaction()`
- ✅ **Sûreté du typage** - Prise en charge TypeScript complète avec préservation du schéma de base de données
- ⚠️ **Pas d'extensions de dépôt** (`extendRepository`) - Les méthodes utilitaires comme `repo.softDelete()` ne sont pas disponibles

DAL bénéficie du filtrage automatique et des politiques, mais pas des méthodes utilitaires. C'est idéal pour les opérations riches en lectures et les requêtes complexes où vous souhaitez le comportement des plugins sans le code répétitif des dépôts.

### Matrice de compatibilité des plugins {#plugin-compatibility-matrix}

| Plugin                | Dépôt                                 | DAL avec KyseraExecutor        | DAL sans KyseraExecutor              |
| --------------------- | ------------------------------------- | ------------------------------ | ------------------------------------ |
| `@kysera/soft-delete` | Filtrage automatique + méthodes       | Filtrage automatique ✅        | Filtrage manuel requis               |
| `@kysera/timestamps`  | Horodatage automatique                | N/A (utilise extendRepository) | Horodatage manuel requis             |
| `@kysera/audit`       | Journalisation automatique + méthodes | N/A (utilise extendRepository) | Journalisation manuelle requise      |
| `@kysera/rls`         | Filtrage automatique + validation     | Filtrage automatique ✅        | Contexte disponible, filtrage manuel |

### Exemples de plugins {#plugin-examples}

#### Utilisation de base des plugins {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### Transactions avec propagation des plugins {#transactions-with-plugin-propagation}

Lorsque vous utilisez `withTransaction()` avec un `KyseraExecutor`, les plugins sont automatiquement propagés au contexte de la transaction :

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**Comment le contexte de transaction est préservé**

Le constructeur de transaction de premier niveau est créé à partir de la base de données ou du contexte fourni. Un exécuteur Kysera transmet ses intercepteurs actifs et ses métadonnées à la transaction. DAL la marque comme transactionnelle, conserve le schéma parent et la passe au callback. Reconstruire la chaîne à partir de la liste complète des plugins configurés réactiverait les intercepteurs désactivés. Une instance Kysely brute n'a aucune chaîne Kysera dont hériter.

### Modèles d'intégration manuelle (sans KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Si vous n'utilisez pas `KyseraExecutor`, vous pouvez tout de même implémenter manuellement un comportement similaire aux plugins :

#### Suppression logique dans DAL {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### Horodatages dans DAL {#timestamps-in-dal}

Utilisez `formatTimestampForDb` de `@kysera/core` pour obtenir des chaînes d'horodatage adaptées au dialecte (MySQL/MSSQL rejettent le séparateur `T` et le suffixe `Z` de la norme ISO 8601) :

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### Contexte RLS dans DAL {#rls-context-in-dal}

Le contexte RLS (`rlsContext`) est accessible dans DAL, mais vous devez appliquer les filtres manuellement :

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### Créer un middleware réutilisable {#creating-reusable-middleware}

Pour un comportement cohérent de type plugin dans toutes les requêtes DAL :

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## Quand utiliser le DAL ou le Repository {#when-to-use-dal-vs-repository}

| Scénario                                               | Repository   | DAL avec KyseraExecutor | DAL sans KyseraExecutor |
| ------------------------------------------------------ | ------------ | ----------------------- | ----------------------- |
| Opérations CRUD avec validation                        | ✅ Meilleur  | ⚠️ Validation manuelle  | ⚠️ Validation manuelle  |
| Requêtes personnalisées complexes                      | ⚠️ Limité    | ✅ Excellent            | ✅ Excellent            |
| Transactions multi-tables                              | ⚠️ Verbeux   | ✅ Meilleur             | ✅ Meilleur             |
| Architecture Vertical Slice                            | ⚠️ Peu idéal | ✅ Idéal                | ✅ Idéal                |
| Inférence de types maximale                            | ⚠️ Moyenne   | ✅ Excellente           | ✅ Excellente           |
| Tree-shaking                                           | ⚠️ Moyen     | ✅ Excellent            | ✅ Excellent            |
| Plugins d'interception de requêtes (soft-delete, RLS)  | ✅ Natif     | ✅ Natif                | ❌ Manuel               |
| Plugins d'extension de repository (audit, horodatages) | ✅ Natif     | ❌ Non pris en charge   | ❌ Non pris en charge   |
| Multi-tenant avec RLS                                  | ✅ Natif     | ✅ Natif                | ⚠️ Filtrage manuel      |
| Taille du bundle                                       | ~12 Ko       | ~7 Ko                   | ~7 Ko                   |

## Combiner DAL et Repository (patron CQRS-lite) {#combining-dal-and-repository-cqrs-lite-pattern}

Vous pouvez utiliser les deux patrons dans une même application à des fins différentes. C'est ce qu'on appelle le **patron CQRS-lite** : Repository pour les écritures (Commands), DAL pour les lectures (Queries).

### Approche 1 : KyseraExecutor partagé (recommandée) {#approach-1-shared-kyseraexecutor-recommended}

Utilisez un seul `KyseraExecutor` pour les requêtes DAL et le patron Repository. Cela garantit un comportement cohérent des plugins :

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### Approche 2 : Contexte de transaction createORM (plus simple) {#approach-2-createorm-transaction-context-simpler}

Utilisez directement le contexte de transaction du gestionnaire de repositories pour les requêtes Repository et DAL. Le contexte de transaction est un `DbContext`, que les requêtes DAL peuvent accepter :

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Contexte de plugins partagé"}
Les deux approches garantissent un comportement cohérent des plugins entre Repository et DAL :

- **Les intercepteurs de requêtes** (`interceptQuery`) sont partagés - les deux patrons bénéficient du filtrage automatique et des politiques
- **Les extensions de repository** (`extendRepository`) sont réservées au Repository - des méthodes comme `softDelete()` et `restore()`
- **Contexte de transaction** - Les plugins se propagent automatiquement aux requêtes transactionnelles dans les deux patrons
  :::

**Avantages du patron CQRS-lite :**

- ✅ **Repository pour les écritures** - Validation, méthodes d'extension (softDelete, restore, audit)
- ✅ **DAL pour les lectures complexes** - Jointures multi-tables, agrégations, requêtes personnalisées
- ✅ **Filtrage soft-delete partagé** - Comportement cohérent entre les deux patrons
- ✅ **Politiques RLS partagées** - Mêmes règles de sécurité pour les lectures et les écritures
- ✅ **Transactions cohérentes** - Les deux patrons fonctionnent ensemble de manière transparente dans la même transaction
- ✅ **Composition sûre au niveau des types** - Prise en charge complète de TypeScript entre les patrons

## Exemple complet {#complete-example}

Passez une instance Kysely existante à `createDashboard` une seule fois au démarrage. Pour chaque requête, fournissez les identifiants numériques de l'utilisateur et du tenant issus de votre couche d'authentification. Les deux requêtes utilisent la même transaction et excluent les lignes supprimées. Si l'utilisateur est introuvable ou n'appartient pas au tenant, la seconde requête ne s'exécute jamais. Appelez `close` avant de détruire le pool de base de données.

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## Voir aussi {#see-also}

- [API Executor](/fr/docs/api/executor) - Référence du système de plugins et de KyseraExecutor
- [Guide Repository vs DAL](/fr/docs/guides/dal-vs-repository) - Comparaison détaillée et guide de décision
- [API Repository](/fr/docs/api/repository) - Référence du patron Repository
- [Plugin Soft Delete](/fr/docs/plugins/soft-delete) - Documentation du plugin de suppression logique
- [Plugin RLS](/fr/docs/plugins/rls) - Documentation du plugin Row-Level Security
