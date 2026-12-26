---
title: "Transactions"
description: "Gestion complète des transactions dans Kysera"
slug: "/fr/docs/core-concepts/transactions"
locale: "fr"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Transactions {#transactions}

Kysera fournit **trois patterns de transaction** pour différents cas d'utilisation, bâtis sur la couche fondamentale **@kysera/executor**. Cela garantit que les plugins fonctionnent automatiquement dans les transactions grâce à une propagation cohérente des plugins.

## Aperçu des patterns de transaction {#transaction-patterns-overview}

| Pattern | Package | Idéal pour | Savepoints | Plugins |
|---------|---------|------------|------------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Requêtes fonctionnelles, transactions imbriquées | ✅ Oui | ✅ Oui |
| **Repository ORM `transaction()`** | `@kysera/repository` | Plusieurs repositories, flux complexes | ✅ Oui (via DAL) | ✅ Oui |
| **Base Repository `transaction()`** | `@kysera/repository` | Opérations sur un seul repository | ✅ Oui (via DAL) | ✅ Oui (via DAL) |

:::tip{title="Recommandation"}
Utilisez le **Pattern 1** (DAL `withTransaction`) ou le **Pattern 2** (ORM `transaction()`) pour la majorité des cas d'utilisation. Ils offrent la prise en charge des savepoints, la propagation des plugins et une meilleure composabilité.
:::

## Pattern 1 : DAL `withTransaction` (recommandé) {#pattern-1-dal-withtransaction-recommended}

**API de transaction principale avec prise en charge des savepoints et propagation des plugins.**

### Quand l'utiliser {#use-when}

- Vous travaillez avec des requêtes DAL fonctionnelles
- Vous avez besoin de transactions imbriquées (savepoints automatiques)
- Vous avez besoin des filtres de plugins dans les transactions
- Vous exigez un maximum de flexibilité et de contrôle

### Fonctionnalités {#features}

✅ Gestion automatique des savepoints pour les appels imbriqués
✅ Interception des plugins préservée
✅ Fonctionne avec `KyseraExecutor`
✅ Contrôle du niveau d'isolation
✅ Rollback en cas d'erreur avec propagation optionnelle

### Exemple de base {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### Transactions imbriquées avec savepoints {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### Avec niveau d'isolation {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Niveaux d'isolation disponibles :**
- `read uncommitted`
- `read committed` (par défaut pour la plupart des bases de données)
- `repeatable read`
- `serializable`

## Pattern 2 : Repository ORM `transaction()` (recommandé pour le pattern Repository) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**API de transaction de haut niveau pour travailler avec plusieurs repositories.**

### Quand l'utiliser {#use-when-1}

- Vous utilisez le pattern Repository (`createORM`)
- Vous devez coordonner plusieurs repositories
- Vous souhaitez une API de repository épurée (sans passer d'exécuteur)
- Vous avez besoin des plugins avec les repositories

### Fonctionnalités {#features-1}

✅ Utilise `withTransaction` en interne (savepoints + plugins)
✅ API épurée — aucun passage d'exécuteur requis
✅ Fonctionne avec des repositories étendus par des plugins
✅ Propagation de contexte sûre vis-à-vis des types

### Exemple {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="Les repositories ne rejoignent pas automatiquement les transactions"}
Les repositories créés avec `orm.createRepository()` restent liés à l'exécuteur de base. Appeler `userRepo.create()` directement dans `orm.transaction()` s'exécuterait **en dehors** de la transaction — l'écriture ne serait pas annulée en cas de rollback. Reliez toujours le repository avec `repo.withTransaction(trx)` dans le callback ; le repository ainsi relié conserve tous les plugins.
:::

### Pattern CQRS-lite {#cqrs-lite-pattern}

Combinez Repository (écritures) et DAL (lectures complexes) dans une même transaction :

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## Pattern 3 : Base Repository `transaction()` (cas simples avec un seul repository) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**API de transaction pratique pour les opérations sur un seul repository. Délègue en interne à `withTransaction` de la couche DAL.**

### Quand l'utiliser {#use-when-2}

- Opérations sur un seul repository
- Besoin d'une API simple et épurée
- Prise en charge automatique des savepoints et des plugins souhaitée

### Fonctionnalités {#features-2}

✅ Prise en charge des savepoints (via délégation DAL)
✅ Propagation des plugins (via délégation DAL)
✅ Interface de callback simple

:::info{title="Détail d'implémentation"}
Depuis la v0.7.3, `BaseRepository.transaction()` délègue en interne à `withTransaction()` de `@kysera/dal`, offrant une prise en charge complète des savepoints et des plugins. Le callback reçoit un `Transaction<DB>` brut pour des raisons de rétrocompatibilité.
:::

### Exemple {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### Quand utiliser plutôt les patterns 1 ou 2 {#when-to-use-pattern-12-instead}

Utilisez le Pattern 1 (DAL) ou le Pattern 2 (ORM) lorsque vous avez besoin :

- De coordonner plusieurs repositories dans une même transaction
- D'accéder au `DbContext` complet avec ses métadonnées
- D'un contrôle explicite des niveaux d'isolation

## Le pattern Executor {#the-executor-pattern}

La clé de la prise en charge des transactions dans Kysera réside dans le type `Executor` :

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Cela permet aux fabriques de repositories de fonctionner aussi bien avec des instances de base de données classiques qu'avec des transactions :

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## Méthodes de transaction des repositories {#repository-transaction-methods}

### Méthode 1 : Bundles de repositories {#method-1-repository-bundles}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### Méthode 2 : Pattern ContextAwareRepository {#method-2-contextawarerepository-pattern}

L'approche la plus propre utilisant la classe abstraite `ContextAwareRepository` :

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**Avantages :**
- Aucun paramètre `executor` dans chaque méthode
- Sûreté du typage : `withExecutor()` retourne le même type
- Propriétés personnalisées préservées

## Transactions imbriquées et savepoints {#nested-transactions-and-savepoints}

### Savepoints automatiques (Patterns 1 et 2) {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### Le pattern 3 prend également en charge les savepoints {#pattern-3-also-supports-savepoints}

`transaction` délègue à `withTransaction` de la couche DAL. Liez le repository à la transaction externe avant d'imbriquer un nouvel appel. Appeler à nouveau `transaction` sur le repository d'origine ouvre une transaction indépendante. Si un appel imbriqué échoue, l'exception se propage. Interceptez une erreur récupérable dans le callback externe uniquement après la réussite du rollback du savepoint.

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### Validation des savepoints {#savepoint-validation}

- Les noms de savepoints sont générés sous la forme `kysera_sp_<N>`, où `N` provient d'un compteur monotone global au processus dans `@kysera/dal` — garanti unique à travers les niveaux d'imbrication par construction
- `@kysera/dal` vérifie que le compteur est un entier positif avant de construire le nom du savepoint, et lève une erreur descriptive dans le cas contraire
- Les erreurs de rollback sont journalisées avec tout le contexte nécessaire au débogage

### Syntaxe des savepoints spécifique au dialecte {#dialect-specific-savepoint-syntax}

Seul MSSQL utilise une syntaxe différente — PostgreSQL, MySQL et SQLite utilisent tous des instructions identiques :

**PostgreSQL / MySQL / SQLite :**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server) :**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera gère automatiquement ces différences en fonction du dialecte.

## Comportement des plugins dans les transactions {#plugin-behavior-in-transactions}

### Avec `withTransaction` ou `transaction()` de l'ORM {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### Avec `transaction()` du Base Repository {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## Échappatoire de transaction {#transaction-escape-hatch}

Il arrive que vous deviez contourner l'interception des plugins dans une transaction :

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**Quand utiliser `getRawDb()` :**
- Opérations d'administration devant accéder à toutes les données (y compris celles supprimées logiquement)
- Scripts de débogage et de migration de données
- Requêtes d'audit nécessitant une visibilité complète sur les données

## Bonnes pratiques pour les transactions {#transaction-best-practices}

### 1. Garder les transactions courtes {#1-keep-transactions-short}

Réduisez la durée des transactions pour éviter la contention de verrous :

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. Ne pas mélanger les exécuteurs {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. Gérer explicitement les rollbacks {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. Utiliser les niveaux d'isolation de manière appropriée {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Gérer explicitement les erreurs imbriquées {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. Éviter de mélanger les patterns {#6-avoid-mixing-patterns}

Choisissez un seul pattern par portée de transaction :

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## Gestion du contexte de transaction {#transaction-context-management}

Lors de l'utilisation des patterns DAL ou ORM, le contexte de transaction (`DbContext`) transporte l'exécuteur de base de données et l'état de la transaction :

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Cela vous permet de :
- Transmettre l'état de la transaction à travers les requêtes DAL fonctionnelles
- Maintenir l'interception des plugins à travers les appels imbriqués

Sa structure est fixe et en lecture seule — `DbContext` ne transporte pas de métadonnées personnalisées. Pour les options de plugin par requête, utilisez `withPluginMetadata()` de `@kysera/executor` ; pour le contexte utilisateur/locataire, utilisez le contexte RLS (`rlsContext` de `@kysera/rls`).

## Gestion des erreurs et rollbacks {#error-handling-and-rollbacks}

### Rollback automatique {#automatic-rollback}

Tous les patterns de transaction effectuent automatiquement un rollback en cas d'erreur :

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### Rollback partiel avec les savepoints {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## Considérations spécifiques aux dialectes {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Prise en charge complète de tous les niveaux d'isolation
- Excellente prise en charge des savepoints
- L'isolation `SERIALIZABLE` utilise SSI (Serializable Snapshot Isolation)
- Gère très bien une forte concurrence

### MySQL {#mysql}

- Moteur InnoDB requis pour les transactions
- `READ UNCOMMITTED` et `SERIALIZABLE` se comportent différemment par rapport à PostgreSQL
- Savepoints pris en charge avec InnoDB
- Le moteur MyISAM ne prend PAS en charge les transactions

### SQLite {#sqlite}

- Prise en charge limitée des niveaux d'isolation (uniquement `SERIALIZABLE` et `READ UNCOMMITTED`)
- Savepoints entièrement pris en charge
- Modèle à écrivain unique (lectures concurrentes, écritures exclusives)
- Envisagez le mode WAL pour une meilleure concurrence

### MSSQL (SQL Server) {#mssql-sql-server}

- Prise en charge complète des transactions avec tous les niveaux d'isolation
- Utilise `SAVE TRANSACTION` au lieu de `SAVEPOINT`
- Prend en charge l'isolation par instantané (similaire au MVCC de PostgreSQL)
- Excellente prise en charge des transactions imbriquées complexes

## Tester avec des transactions {#testing-with-transactions}

Utilisez le rollback de transaction pour des tests rapides et isolés :

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## Quand utiliser chaque pattern {#when-to-use-each-pattern}

### Utilisez DAL `withTransaction` si : {#use-dal-withtransaction-if}

✅ Vous travaillez principalement avec des requêtes fonctionnelles
✅ Vous avez besoin de contrôler des transactions imbriquées
✅ Vous exigez une flexibilité maximale
✅ Vous construisez des workflows transactionnels personnalisés

### Utilisez ORM `transaction()` si : {#use-orm-transaction-if}

✅ Vous utilisez abondamment le pattern Repository
✅ Vous coordonnez plusieurs repositories
✅ Vous souhaitez une API de haut niveau épurée
✅ Vous avez besoin des plugins avec les repositories

### Utilisez Base Repository `transaction()` si : {#use-base-repository-transaction-if}

✅ Vous effectuez une opération simple sur un seul repository
✅ Vous souhaitez une propagation automatique des plugins (délègue en interne à la couche DAL)
✅ Vous souhaitez la prise en charge des savepoints (via délégation DAL)
✅ Il s'agit d'un traitement isolé et autonome

## Guide de migration {#migration-guide}

### Du pattern Base Repository au pattern DAL {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

Ce changement apporte :
- ✅ La prise en charge des savepoints pour les appels imbriqués
- ✅ La propagation des plugins
- ✅ La cohérence avec les patterns DAL et ORM

### Considérations relatives aux changements cassants {#breaking-change-considerations}

Le changement de signature de `Transaction<DB>` vers `DbContext<DB>` est minimal :

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

Ajoutez simplement le préfixe `ctx.db.` aux références à la transaction — c'est tout !

## Ressources supplémentaires {#additional-resources}

Pour des exemples d'implémentation détaillés, consultez :
- DAL : `packages/dal/test/transaction.test.ts`
- Repository : `packages/repository/test/orm.test.ts`
- Imbriqué : `packages/testing/test/transaction.test.ts`

Pour signaler un problème ou participer aux discussions, rendez-vous sur le [dépôt GitHub de Kysera](https://github.com/kysera-dev/kysera).
