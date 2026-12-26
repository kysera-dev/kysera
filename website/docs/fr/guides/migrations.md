---
title: "Migrations"
description: "Stratégies de migration de base de données"
slug: "/fr/docs/guides/migrations"
locale: "fr"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Migrations {#migrations}

Bonnes pratiques pour les migrations de base de données avec Kysera.

## Contrat d'exécution et de reprise {#execution-and-recovery-contract}

La bibliothèque et la CLI partagent le même moteur d'exécution. Avec `useTransactions: true`,
le corps de la migration, la ligne d'historique et la somme de contrôle sont validés dans la même transaction.
Le verrou consultatif PostgreSQL et la migration elle-même utilisent la **même connexion**,
y compris avec un pool d'une seule connexion. L'acquisition du verrou précède l'initialisation et la lecture du plan des migrations en attente.
Les appels qui se chevauchent sur une même instance du runner sont rejetés ; des runners distincts
se coordonnent via le verrou en base de données.

Activez explicitement les transactions lors de l'utilisation de la bibliothèque (la valeur par défaut pour compatibilité
est `false`). PostgreSQL et SQLite prennent en charge les modifications de schéma transactionnelles. Le DDL de MySQL
peut effectuer des validations implicites : une option de transaction ne peut pas rendre ces instructions
sûres en cas d'annulation (rollback). Utilisez un déploiement de type expand/contract et une procédure de reprise testée.
Consultez la documentation sur le [contrat des verrous consultatifs PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
et les [validations implicites MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite ne dispose pas de verrou consultatif inter-processus ; des écritures concurrentes peuvent échouer avec une erreur
d'occupation (busy). Ni le runner ni ses adaptateurs de framework ne réessaient aveuglément les corps de migration
en échec. Les effets de bord externes, y compris l'envoi d'e-mails, ne sont pas annulés avec le SQL.

```ts
import { createMigrationRunner, createMigrationHistory } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  history: createMigrationHistory({
    checksumColumn: 'checksum',
    orderColumn: 'execution_order', // explicit opt-in for a new journal
  }),
  strictRollback: true,
  missingMigrationPolicy: 'error',
})

const report = await runner.inspect() // read-only; also works before setup
// report: executed, pending, drift, missingFiles, unknownChecksums
await runner.up()
```

`status()`, `inspect()` et les exécutions à blanc (dry run) ne créent pas de tables et n'adoptent pas de sommes de contrôle.
`down(0)` n'annule rien ; les compteurs négatifs, fractionnaires ou non finis sont rejetés.
`strictRollback` vérifie l'ensemble du plan de retour arrière avant d'exécuter la moindre fonction `down`.
`upTo` et `reset` utilisent le même cycle de vie des plugins que `up` et `down`.

Fournissez un `checksum` stable sur chaque migration pour vérifier son contenu. La CLI calcule le hachage
des fichiers de migration. La bibliothèque s'abstient délibérément de hacher `Function.toString()` :
les fermetures (closures) peuvent changer sans modifier cette chaîne, et les outils de build peuvent modifier la
chaîne sans changer le comportement. `inspect().unknownChecksums` signifie que l'intégrité
n'a pas pu être établie, et **non** que la source a été vérifiée. `adoptChecksums()`
est une décision de confiance explicite ; elle renseigne les sommes de contrôle manquantes et ne remplace jamais une
valeur enregistrée. `baseline(names)` enregistre un schéma existant vérifié sans
exécuter de DDL. Ces deux opérations acquièrent le verrou de migration et mettent à jour l'historique de façon atomique.

Un historique existant peut être réutilisé plutôt que copié dans un second journal :

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` stocke les empreintes en ligne ; `checksumTable` prend en charge une table auxiliaire héritée
`name/checksum/recorded_at`. Utilisez l'une ou l'autre. Une colonne de somme de contrôle en ligne configurée
est ajoutée lors de la configuration en écriture si elle est absente. `orderColumn` est plus strict : un journal
existant doit déjà la contenir ; le runner n'ajoute jamais silencieusement de colonne d'ordonnancement.
Sans elle, les égalités d'horodatage se rabattent sur la clé de migration. Les journaux à entiers peuvent
utiliser leur ordre de version numérique. Préservez l'identité de verrou déployée avec
`advisoryLockKey` ; les identités textuelles PostgreSQL utilisent `hashtext`, ce qui assure la compatibilité
avec les verrous applicatifs existants.

Une erreur `MigrationChecksumError` empêche une migration modifiée de s'exécuter dans un sens comme dans
l'autre. Une erreur `MigrationHookError` avec `applied: true` signifie que le SQL a été validé mais qu'un
hook post-migration a échoué. Un échec de déverrouillage constitue une erreur, et non une exécution réussie. En cas de perte de
connexion ou d'acquittement de validation incertain, reconnectez-vous et inspectez l'historique
avant d'entreprendre une action de reprise. Conservez la cause d'origine de la base de données dans les journaux
opérationnels ; ne réappliquez pas automatiquement sur la seule base d'une erreur réseau.

Le propriétaire d'un pool PostgreSQL doit également observer les événements `error` asynchrones du pool et des clients.
La seule gestion des rejets de requêtes ne couvre pas toutes les pannes de connexion.
Séparez l'envoi des diagnostics de la réussite de la migration : un échec de notification
ne peut pas transformer un changement de schéma validé en une migration non appliquée.

## Créer des migrations {#creating-migrations}

### Avec la CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Création manuelle {#manual-creation}

```typescript example
// migrations/001_create_users.ts
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Modèles de migration {#migration-patterns}

### Créer des tables {#creating-tables}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('posts')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('user_id', 'integer', col =>
      col.notNull().references('users.id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(255)', col => col.notNull())
    .addColumn('content', 'text')
    .addColumn('status', 'varchar(20)', col => col.notNull().defaultTo('draft'))
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .addColumn('updated_at', 'timestamp')
    .execute()

  // Create indexes
  await db.schema.createIndex('idx_posts_user_id').on('posts').column('user_id').execute()

  await db.schema.createIndex('idx_posts_status').on('posts').column('status').execute()
}
```

### Ajouter des colonnes {#adding-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('avatar_url', 'varchar(500)')
    .addColumn('bio', 'text')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').dropColumn('avatar_url').dropColumn('bio').execute()
}
```

### Modifier des colonnes {#modifying-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // PostgreSQL
  await sql`ALTER TABLE users ALTER COLUMN name TYPE varchar(200)`.execute(db)

  // Or using schema builder
  await db.schema
    .alterTable('users')
    .alterColumn('name', col => col.setDataType('varchar(200)'))
    .execute()
}
```

### Ajouter des index {#adding-indexes}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // Simple index
  await db.schema.createIndex('idx_users_email').on('users').column('email').execute()

  // Composite index
  await db.schema
    .createIndex('idx_posts_created_user')
    .on('posts')
    .columns(['created_at', 'user_id'])
    .execute()

  // Unique index
  await db.schema
    .createIndex('idx_users_username')
    .on('users')
    .column('username')
    .unique()
    .execute()

  // Partial index (PostgreSQL)
  await sql`
    CREATE INDEX idx_active_users ON users (id)
    WHERE status = 'active'
  `.execute(db)
}
```

### Ajouter des clés étrangères {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Exécuter des migrations {#running-migrations}

### Avec l'API {#using-api}

<!-- doc-snippet: skip -->
```typescript
import { createMigrationRunner, runMigrations } from '@kysera/migrations'
import type { Kysely } from 'kysely'

// Full control
const runner = createMigrationRunner(db, migrations)
const result = await runner.up()
const status = await runner.status()
await runner.down(1)

// One-liner
await runMigrations(db, migrations)

// With options
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true, // Wrap each migration in transaction
  logger: console // Enable logging
})
```

### Déploiements concurrents (verrou consultatif) {#concurrent-deployments-advisory-lock}

Deux instances d'application exécutant des migrations simultanément verraient toutes deux la même liste
de migrations en attente et exécuteraient chaque migration deux fois. Depuis la v0.9, le runner sérialise les
exécutions concurrentes à l'aide d'un verrou consultatif en base de données (activé par défaut) :

- **PostgreSQL** — `pg_try_advisory_lock` interrogé jusqu'à `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — aucune opération (écriture unique par conception)
- **MSSQL** — pas encore pris en charge (aucune opération)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Si le verrou ne peut pas être acquis dans les délais, `up()`/`down()` lèvent
`MigrationLockError` — un autre runner est probablement encore en train de migrer.

### Avec la CLI {#using-cli-1}

```bash
# Run all pending
kysera migrate up

# Run specific number
kysera migrate up --steps 2

# Preview
kysera migrate up --dry-run

# Rollback
kysera migrate down --steps 1

# Status
kysera migrate status
```

## Avancé {#advanced}

### Définir des migrations avec les assistants {#defining-migrations-with-helpers}

`createMigration` et `createMigrationWithMeta` construisent des objets de migration ; `defineMigrations` transforme un littéral d'objet en un tableau de migrations avec métadonnées :

```typescript standalone
import { createMigration, createMigrationWithMeta, defineMigrations } from '@kysera/migrations'

// Simple: name + up + optional down
const createUsers = createMigration(
  '001_create_users',
  async db => {
    await db.schema
      .createTable('users')
      .addColumn('id', 'serial', col => col.primaryKey())
      .execute()
  },
  async db => {
    await db.schema.dropTable('users').execute()
  }
)

// With metadata
const addPhone = createMigrationWithMeta('002_add_users_phone', {
  up: async db => {
    await db.schema.alterTable('users').addColumn('phone', 'varchar(20)').execute()
  },
  down: async db => {
    await db.schema.alterTable('users').dropColumn('phone').execute()
  },
  description: 'Add phone number to users',
  breaking: false,
  estimatedDuration: 100, // ms
  tags: ['users']
})

// Object syntax - keys become migration names
const migrations = defineMigrations({
  '001_create_users': {
    up: async db => { /* ... */ },
    down: async db => { /* ... */ },
    description: 'Create users table'
  },
  '002_add_users_phone': {
    up: async db => { /* ... */ },
    tags: ['users']
  }
})
```

### Exécutions partielles et référence de départ {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Plugins du runner {#runner-plugins}

`MigrationRunnerWithPlugins` appelle des hooks de cycle de vie (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) autour de chaque migration. Deux plugins sont fournis avec le paquet :

```typescript standalone
import type { Kysely } from 'kysely'
import { consoleLogger } from '@kysera/core'
import {
  createMigrationRunnerWithPlugins, createLoggingPlugin, createMetricsPlugin, type Migration
} from '@kysera/migrations'

async function apply<DB>(db: Kysely<DB>, migrations: Migration<DB>[]) {
  const metrics = createMetricsPlugin<DB>()
  const runner = await createMigrationRunnerWithPlugins<DB>(db, migrations, {
    plugins: [createLoggingPlugin<DB>(consoleLogger), metrics]
  })
  await runner.up()
  return metrics.getMetrics()
}
```

Les plugins personnalisés implémentent l'interface `MigrationPlugin` :

```typescript
import type { MigrationPlugin } from '@kysera/migrations'

const slackNotifier: MigrationPlugin = {
  name: 'slack-notifier',
  version: '1.0.0',
  async afterMigration(migration, operation, duration) {
    await notifySlack(`${migration.name} ${operation} completed in ${duration}ms`)
  },
  async onMigrationError(migration, operation, error) {
    await notifySlack(`${migration.name} ${operation} FAILED: ${String(error)}`)
  }
}
```

## Migrations sûres {#safe-migrations}

### Modifications non destructives {#non-destructive-changes}

Sûres à exécuter en production sans interruption de service :

<!-- doc-snippet: skip -->
```typescript
// Safe: Add nullable column
await db.schema
  .alterTable('users')
  .addColumn('phone', 'varchar(20)')  // Nullable by default
  .execute()

// Safe: Add index concurrently (PostgreSQL)
await sql`
  CREATE INDEX CONCURRENTLY idx_users_phone ON users (phone)
`.execute(db)

// Safe: Add new table
await db.schema.createTable('audit_logs')./* ... */.execute()
```

### Modifications destructives {#destructive-changes}

Nécessitent une planification minutieuse :

```typescript
// Dangerous: Drop column
await db.schema.alterTable('users').dropColumn('legacy_field').execute()

// Dangerous: Change column type
await sql`ALTER TABLE users ALTER COLUMN age TYPE bigint`.execute(db)

// Dangerous: Add NOT NULL constraint
await db.schema
  .alterTable('users')
  .alterColumn('email', col => col.setNotNull())
  .execute()
```

### Modèles sûrs pour les modifications destructives {#safe-patterns-for-destructive-changes}

<!-- doc-snippet: skip -->
```typescript example
// Step 1: Add new nullable column
export async function up(db: Kysely<any>) {
  await db.schema.alterTable('users').addColumn('email_new', 'varchar(255)').execute()
}

// Step 2: Migrate data (separate migration)
export async function up(db: Kysely<any>) {
  await db
    .updateTable('users')
    .set(eb => ({ email_new: eb.ref('email') }))
    .execute()
}

// Step 3: Make new column not null, drop old (separate migration)
export async function up(db: Kysely<any>) {
  await db.schema
    .alterTable('users')
    .alterColumn('email_new', col => col.setNotNull())
    .dropColumn('email')
    .execute()

  await sql`ALTER TABLE users RENAME COLUMN email_new TO email`.execute(db)
}
```

## Bonnes pratiques {#best-practices}

### 1. Une modification par migration {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Toujours inclure une migration de retour arrière {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Utiliser des transactions (si possible) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Tester les migrations {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  const result = await runner.up()
  expect(result.executed.length).toBeGreaterThan(0)

  const status = await runner.status()
  expect(status.pending).toHaveLength(0)

  await runner.reset()
  const statusAfterReset = await runner.status()
  expect(statusAfterReset.pending).toHaveLength(migrations.length)
})
```

### 5. Utiliser d'abord l'exécution à blanc {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Sauvegarder avant les migrations en production {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Lots de migrations atomiques {#atomic-migration-batches}

Utilisez `useTransactions: true, transactionMode: 'batch', stopOnError: true` pour valider ensemble
l'intégralité d'une opération `up`, `upTo`, `down` ou `reset`. Le runner acquiert le
verrou consultatif, démarre une transaction unique sur cette même connexion et valide toutes
les modifications de schéma et d'historique avant de libérer le verrou. Une migration en échec annule
tout le lot ; les hooks de plugin post-migration ne s'exécutent qu'après le commit. Un
échec de hook post-migration signale toujours une erreur `MigrationHookError` avec `applied: true`.

Le mode par défaut `transactionMode: 'migration'` valide chaque migration séparément.
Le mode lot (`'batch'`) refuse MySQL (validations DDL implicites) ainsi qu'une transaction gérée par l'appelant ;
il nécessite une instance racine Kysely et `stopOnError: true`. Les exécutions à blanc restent en lecture seule.
Les lots longs maintiennent les verrous plus longtemps : ne choisissez ce mode que lorsque l'atomicité
sur tout le lot fait partie du contrat de déploiement de l'application.

### Résolution de schéma PostgreSQL {#postgresql-schema-resolution}

L'adaptateur d'historique résout les noms de journaux non qualifiés via le `search_path`
de la connexion, y compris le repli vers les schémas suivants. Définissez explicitement `schema` lorsque
le journal doit résider dans un schéma fixe. L'inspection et les écritures résolvent la même
relation, afin qu'un journal de locataire (tenant) ne soit pas confondu avec un journal public.
