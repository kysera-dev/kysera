---
title: "@kysera/testing"
description: "Référence d'API des utilitaires de test"
slug: "/fr/docs/api/testing"
locale: "fr"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Utilitaires de test pour Kysera : isolation transactionnelle, fabriques, amorçage et assistants de test.

## Installation {#installation}

Installez-le en tant que dépendance de développement :

```bash
npm install --save-dev @kysera/testing
```

## Vue d'ensemble {#overview}

**Dépendances :** @kysera/core
**Dépendances paires :** kysely >=0.29.0 ; optionnelles : @kysera/executor, better-sqlite3

:::info{title="Type de paquet"}
Il s'agit d'un **paquet utilitaire** pour les tests. Il ne fait pas partie du modèle Repository/DAL : il fournit des assistants de test qui fonctionnent directement avec des instances Kysely.
:::

## Fonctionnalités clés {#key-features}

- **Tests avec annulation de transaction** - Rollback automatique pour des tests isolés et rapides
- **Stratégies de nettoyage de base de données** - Plusieurs stratégies pour nettoyer les bases de données de test
- **Fabriques de données de test** - Générez des données de test avec des valeurs par défaut sensées
- **Amorçage de base de données** - Seeders composables pour des données de test cohérentes
- **Assistants de test** - Utilitaires pour les assertions, l'attente et les instantanés

## Démarrage rapide {#quick-start}

```typescript
import { testInTransaction, createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

it('creates user', async () => {
  await testInTransaction(db, async trx => {
    const userData = createUser({ name: 'Alice' })
    const user = await trx.insertInto('users').values(userData).returningAll().executeTakeFirst()
    expect(user?.name).toBe('Alice')
  })
  // Database automatically rolled back - no cleanup needed!
})
```

## Tests transactionnels {#transaction-testing}

### testInTransaction() {#testintransaction}

Exécutez un test dans une transaction qui est automatiquement annulée. **Approche de test la plus rapide.**

```typescript
import { testInTransaction } from '@kysera/testing'

it('creates and queries user', async () => {
  await testInTransaction(db, async trx => {
    await trx.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()
    const user = await trx
      .selectFrom('users')
      .where('email', '=', 'test@example.com')
      .selectAll()
      .executeTakeFirst()
    expect(user?.name).toBe('Test')
  })
  // Automatically rolled back
})
```

### testWithSavepoints() {#testwithsavepoints}

Testez avec des points de sauvegarde (savepoints) pour les tests de transactions imbriquées.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

Un troisième argument facultatif `logger` (par défaut `silentLogger`) reçoit
les avertissements lorsqu'une erreur inattendue se produit lors du retour au point de sauvegarde.

### testWithIsolation() {#testwithisolation}

Testez avec un niveau d'isolation de transaction spécifique.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**Niveaux d'isolation :** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

Utilise en interne `setIsolationLevel()` de kysely adapté au dialecte — les instructions
appropriées sont émises selon la base de données (MySQL définit le niveau *avant* de démarrer
la transaction ; un `SET TRANSACTION` brut à l'intérieur d'une transaction MySQL active
échouerait). Le pilote SQLite ignore les paramètres d'isolation (mono-rédacteur).

## Nettoyage de la base de données {#database-cleanup}

### cleanDatabase() {#cleandatabase}

Nettoyez la base de données selon la stratégie spécifiée.

```typescript
import { cleanDatabase } from '@kysera/testing'

// Truncate - fast bulk cleanup
afterEach(async () => {
  await cleanDatabase(db, 'truncate', ['users', 'orders', 'order_items'])
})

// Delete - requires FK-safe order (children first)
afterEach(async () => {
  await cleanDatabase(db, 'delete', ['order_items', 'orders', 'users'])
})

// Options form - pass the dialect explicitly (recommended)
afterEach(async () => {
  await cleanDatabase(db, 'truncate', {
    dialect: 'postgres',
    tables: ['users', 'orders', 'order_items']
  })
})
```

Le troisième argument est soit la liste des tables, soit un objet `CleanupOptions`
(`{ tables, dialect?, logger? }`). Lorsque `dialect` est omis, `cleanDatabase`
tente de le détecter depuis l'instance Kysely ; le passer explicitement est
recommandé. La liste `tables` est requise pour les stratégies `'delete'` et
`'truncate'`.

**Stratégies :**

- `'transaction'` - Aucun nettoyage (à utiliser avec `testInTransaction`)
- `'delete'` - DELETE FROM sur chaque table (vitesse moyenne, ordre respectant les clés étrangères requis)
- `'truncate'` - TRUNCATE TABLE (nettoyage en masse le plus rapide, gère automatiquement les clés étrangères)

**Fonctionnalités de sécurité :**
- **Prévention des injections SQL** - Les noms de tables sont validés par une expression régulière d'identifiant stricte (doit commencer par une lettre ou un trait de soulignement ; uniquement des lettres, chiffres et traits de soulignement) avant d'être interpolés dans les instructions `TRUNCATE` brutes
- **Mise entre guillemets des identifiants** - Les chemins truncate de MySQL et MSSQL mettent en plus le nom validé entre délimiteurs (accents graves / crochets) ; le chemin PostgreSQL l'interpole sans guillemets, la sécurité reposant donc sur la validation par expression régulière plutôt que sur l'échappement

## Fabriques de données de test {#test-data-factories}

### createFactory() {#createfactory}

Créez une fabrique de données de test générique.

```typescript standalone
import { createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

const user1 = createUser() // Use defaults
const admin = createUser({ role: 'admin' }) // Override
```

### createMany() {#createmany}

Créez plusieurs instances.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

Fabrique avec compteur de séquence intégré.

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

const createUser = createSequenceFactory(seq => ({
  id: seq,
  email: `user-${seq}@example.com`,
  name: `User ${seq}`
}))

const user1 = createUser() // { id: 1, email: 'user-1@...' }
const user2 = createUser() // { id: 2, email: 'user-2@...' }
```

## Amorçage de la base de données {#database-seeding}

### seedDatabase() {#seeddatabase}

Amorcez la base de données avec des données de test.

```typescript
import { seedDatabase } from '@kysera/testing'

beforeAll(async () => {
  await seedDatabase(db, async trx => {
    await trx
      .insertInto('users')
      .values([
        { email: 'alice@example.com', name: 'Alice' },
        { email: 'bob@example.com', name: 'Bob' }
      ])
      .execute()
  })
})
```

### composeSeeders() {#composeseeders}

Combinez plusieurs fonctions d'amorçage (seeders).

```typescript standalone
import type { Kysely } from 'kysely'
import { composeSeeders, seedDatabase, type SeedFunction } from '@kysera/testing'

interface Database {
  users: { id: number; name: string }
  posts: { id: number; user_id: number; title: string }
}

const seedUsers: SeedFunction<Database> = async trx => {
  await trx.insertInto('users').values({ id: 1, name: 'Alice' }).execute()
}
const seedPosts: SeedFunction<Database> = async trx => {
  await trx.insertInto('posts').values({ id: 2, user_id: 1, title: 'Welcome' }).execute()
}

// Call from beforeAll with an empty test database.
function seed(db: Kysely<Database>) {
  return seedDatabase(db, composeSeeders([seedUsers, seedPosts]))
}
```

## Assistants de test {#test-helpers}

### waitFor() {#waitfor}

Attendez qu'une condition devienne vraie.

```typescript
import { waitFor } from '@kysera/testing'

await waitFor(async () => {
  const user = await db
    .selectFrom('users')
    .where('email', '=', 'test@example.com')
    .executeTakeFirst()
  return user !== undefined
})

// With options
await waitFor(async () => (await getProcessedCount()) >= 10, {
  timeout: 10000,
  interval: 200,
  timeoutMessage: 'Jobs did not complete'
})
```

### snapshotTable() {#snapshottable}

Capturez un instantané de l'état d'une table pour comparaison.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

Comptez les lignes d'une table.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

Vérifiez qu'une ligne existe.

```typescript standalone
import { assertRowExists } from '@kysera/testing'
import { z } from 'zod'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

async function checkUser(db: Kysely<Database>) {
  const row = await assertRowExists(db, 'users', { email: 'test@example.com' })
  // assertRowExists verifies presence, then validate the returned unknown row.
  return z.object({ name: z.literal('Test User') }).parse(row)
}
```

### assertRowNotExists() {#assertrownotexists}

Vérifiez qu'aucune ligne n'existe.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## Types TypeScript {#typescript-types}

```typescript
type IsolationLevel = 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
type CleanupStrategy = 'truncate' | 'transaction' | 'delete'
type FactoryFunction<T> = (overrides?: Partial<T>) => T
type SeedFunction<DB> = (trx: Transaction<DB>) => Promise<void>

// Per-field defaults for createFactory: plain values or zero-arg functions
type FactoryDefaults<T extends Record<string, unknown>> = {
  [K in keyof T]: T[K] | (() => T[K])
}

// Re-exported from @kysera/core for convenience
type Dialect = 'postgres' | 'mysql' | 'sqlite' | 'mssql'

interface WaitForOptions {
  timeout?: number // Default: 5000
  interval?: number // Default: 100
  timeoutMessage?: string
}
```

## Bonnes pratiques {#best-practices}

### 1. Utiliser l'annulation de transaction pour la rapidité {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. Définir les fabriques une seule fois {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. Composer les seeders {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. Choisir la bonne stratégie de nettoyage {#4-choose-right-cleanup-strategy}

- **Transaction** : La plus rapide (à utiliser avec `testInTransaction`)
- **Truncate** : Nettoyage en masse rapide, gère automatiquement les clés étrangères
- **Delete** : Vitesse moyenne, nécessite un ordre respectant les clés étrangères

## Tests de plugins {#plugin-testing}

Utilitaires pour tester les plugins Kysera en isolation et dans des scénarios d'intégration.

### createMockPlugin() {#createmockplugin}

Crée un plugin simulé (mock) pour tester les interactions entre plugins et l'ordre d'exécution.

```typescript
import { createMockPlugin } from '@kysera/testing'

const mockPlugin = createMockPlugin('test-plugin', {
  onIntercept: (qb, ctx) => {
    console.log(`Intercepted ${ctx.operation} on ${ctx.table}`)
    return qb // Return unmodified
  },
  priority: 100
})

const executor = await createExecutor(db, [mockPlugin, softDeletePlugin()])

// Run some queries
await executor.selectFrom('users').selectAll().execute()

// Check recorded operations
expect(mockPlugin.operations).toHaveLength(1)
expect(mockPlugin.operations[0].operation).toBe('select')
expect(mockPlugin.operations[0].table).toBe('users')

// Reset tracking
mockPlugin.reset()
```

**Valeur de retour :**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named MockPlugin interface to import
Plugin & {
  operations: RecordedOperation[]
  reset: () => void
}

interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}
```

### spyOnPlugin() {#spyonplugin}

Enveloppe un plugin existant pour enregistrer toutes les opérations tout en préservant le comportement d'origine.

```typescript
import { spyOnPlugin } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const spiedPlugin = spyOnPlugin(softDeletePlugin())

const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

// Verify the plugin was called
expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')

// Reset call tracking
spiedPlugin.reset()
```

**Valeur de retour :**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

Vérifie qu'un plugin se comporte comme prévu pour une opération donnée.

```typescript
import { assertPluginBehavior } from '@kysera/testing'
import type { QueryBuilderContext } from '@kysera/executor'

const plugin = softDeletePlugin({ deletedAtColumn: 'deleted_at' })

const result = assertPluginBehavior(
  plugin,
  { where: () => mockQb }, // Mock query builder
  { operation: 'select', table: 'users', metadata: {} } as QueryBuilderContext,
  { shouldModifyQuery: true }
)

expect(result.intercepted).toBe(true)
expect(result.modified).toBe(true)
expect(result.error).toBeUndefined()
```

**Valeur de retour :**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

Crée une base de données SQLite en mémoire pour des tests de plugins rapides et isolés.

```typescript
import { createInMemoryDatabase } from '@kysera/testing'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT,
    deleted_at TEXT
  );
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    user_id INTEGER
  )
`)

const executor = await createExecutor(db, [softDeletePlugin()])

// Run tests against in-memory database
await executor.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()

// Clean up
await db.destroy()
```

:::note{title="Dépendance"}
Nécessite `better-sqlite3` comme dépendance de développement :
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

Crée un banc de test structuré pour les tests d'intégration de plugins avec les phases de configuration, exécution, vérification et nettoyage.

```typescript standalone
import { createPluginTestHarness } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated } from 'kysely'
import assert from 'node:assert/strict'

interface Database {
  posts: {
    id: Generated<number>
    title: string
    deleted_at: string | null
    created_at: string | null
    updated_at: string | null
  }
}

const harness = createPluginTestHarness<Database>({
  plugins: [softDeletePlugin(), timestampsPlugin({ setUpdatedAtOnInsert: true })],
  schema: `CREATE TABLE posts (
    id INTEGER PRIMARY KEY, title TEXT, deleted_at TEXT, created_at TEXT, updated_at TEXT
  )`,
  seedData: async executor => {
    await executor.insertInto('posts').values({ title: 'Seed Post' }).execute()
  }
})

try {
  await harness.setup()
  const post = await harness.execute(async executor => {
    // Timestamps are added by repository extensions, not by raw insertInto().
    const orm = await createORM<Database>(executor, [])
    const posts = orm.createRepository(db => createSimpleRepository(db, 'posts', row => row))
    return posts.create({ title: 'Test Post' })
  })
  harness.verify(post, row => {
    assert.equal(row.title, 'Test Post')
    assert.ok(row.created_at)
    assert.ok(row.updated_at)
  })
} finally {
  await harness.teardown()
}
```

**Méthodes du banc de test :**

| Méthode | Description |
|--------|-------------|
| `setup()` | Crée la base de données, applique le schéma, exécute `seedData` |
| `execute(fn)` | Exécute la fonction de test avec l'exécuteur |
| `verify(result, assertions)` | Exécute les assertions sur le résultat |
| `getDb()` | Retourne l'instance Kysely brute |
| `teardown()` | Détruit la base de données, libère les ressources |

### createTestExecutor() {#createtestexecutor}

Alternative en une passe au banc de test : enveloppe une base de données de test existante (par exemple issue de `createInMemoryDatabase`) dans un exécuteur compatible avec les plugins. Avec `debug: true`, un plugin enregistreur de faible priorité est ajouté et capture chaque opération interceptée dans le tableau `operations` retourné.

```typescript
import { createInMemoryDatabase, createTestExecutor } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, deleted_at TEXT)
`)

const { executor, operations, cleanup } = await createTestExecutor({
  db,
  plugins: [softDeletePlugin()],
  debug: true
})

// Queries through `executor` are intercepted by the plugins;
// queries through `db` bypass them
const users = await executor.selectFrom('users').selectAll().execute()
expect(operations[0]?.operation).toBe('select')

await cleanup() // destroys the underlying database
```

<!-- doc-snippet: skip -->
```typescript
function createTestExecutor<DB>(
  options: CreateTestExecutorOptions<DB>
): Promise<TestExecutorResult<DB>>
```

Nécessite la dépendance paire optionnelle `@kysera/executor` (l'exécuteur est créé via `createExecutor` en interne).

### Types pour les tests de plugins {#plugin-testing-types}

```typescript
interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}

interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}

interface PluginAssertionOptions {
  expectedOperation?: QueryBuilderContext['operation']
  expectedTable?: string
  shouldModifyQuery?: boolean
}

// Mock executor context for unit-testing plugin hooks without a database
interface MockOperationContext {
  operation: QueryBuilderContext['operation']
  table: string
  executor: Kysely<unknown> | Transaction<unknown>
}

// Options for createTestExecutor()
interface CreateTestExecutorOptions<DB> {
  db: Kysely<DB> // database to wrap (e.g. from createInMemoryDatabase)
  plugins: Plugin[] // plugins to apply to the executor
  debug?: boolean // record intercepted operations on the result's `operations`
}

// Result of createTestExecutor()
interface TestExecutorResult<DB> {
  executor: KyseraExecutor<DB> // plugin-aware executor
  db: Kysely<DB> // the underlying database (bypasses plugins)
  operations: RecordedOperation[] // empty unless debug: true
  cleanup: () => Promise<void> // destroys the underlying database
}
```
