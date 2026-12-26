---
title: "Migrazioni"
description: "Strategie di migrazione del database"
slug: "/it/docs/guides/migrations"
locale: "it"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Migrazioni {#migrations}

Best practice per le migrazioni del database con Kysera.

## Contratto di esecuzione e ripristino {#execution-and-recovery-contract}

La libreria e la CLI condividono lo stesso motore di esecuzione. Con `useTransactions: true`,
il corpo della migrazione, la riga nello storico e il checksum vengono confermati nella stessa transazione.
L'advisory lock di PostgreSQL e la migrazione stessa utilizzano la **stessa connessione**,
anche con un pool di dimensione uno. L'acquisizione del lock precede il setup e la lettura del piano delle migrazioni in sospeso.
Le chiamate sovrapposte sulla stessa istanza del runner vengono rifiutate; runner distinti
si coordinano tramite il lock del database.

Abilita esplicitamente le transazioni quando usi la libreria (il valore predefinito per compatibilità
è `false`). PostgreSQL e SQLite supportano le modifiche transazionali allo schema. Le istruzioni DDL
di MySQL possono eseguire un commit implicito: un'opzione di transazione non può rendere tali istruzioni
sicure rispetto al rollback. Usa un rollout expand/contract e una procedura di ripristino testata.
Consulta il [contratto degli advisory lock di PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
e i [commit impliciti di MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite non dispone di un advisory lock tra processi; scritture concorrenti possono fallire con un errore
di risorsa occupata (`busy`). Né il runner né i suoi adapter per framework ritentano ciecamente corpi di
migrazione falliti. Gli effetti collaterali esterni, incluso l'invio di email, non vengono annullati con il rollback SQL.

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

`status()`, `inspect()` e le esecuzioni in modalità dry run non creano tabelle né adottano checksum.
`down(0)` non annulla nulla; conteggi negativi, frazionari e non finiti vengono rifiutati.
`strictRollback` verifica l'intero piano di rollback prima di eseguire qualsiasi funzione `down`.
`upTo` e `reset` utilizzano lo stesso ciclo di vita dei plugin di `up` e `down`.

Fornisci un `checksum` stabile su ogni migrazione per verificarne il contenuto. La CLI calcola l'hash
dei file di migrazione. La libreria evita deliberatamente di calcolare l'hash di `Function.toString()`:
le closure possono cambiare senza modificare tale stringa e gli strumenti di build possono modificare la
stringa senza cambiarne il comportamento. `inspect().unknownChecksums` indica che non è stato possibile
stabilire l'integrità, **non** che il sorgente sia stato verificato. `adoptChecksums()`
rappresenta una decisione esplicita di fiducia: compila i checksum mancanti e non sostituisce mai un
valore già registrato. `baseline(names)` registra uno schema esistente revisionato senza
eseguire DDL. Entrambe le operazioni acquisiscono il lock di migrazione e aggiornano lo storico in modo atomico.

Lo storico esistente può essere riutilizzato invece di essere copiato in un secondo registro:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` memorizza i digest inline; `checksumTable` supporta una tabella sidecar legacy
`name/checksum/recorded_at`. Usa una delle due opzioni. Una colonna checksum inline configurata
viene aggiunta durante la configurazione in scrittura se assente. `orderColumn` è più rigorosa: un registro
esistente deve già contenerla; il runner non aggiunge mai silenziosamente una colonna di ordinamento.
Senza di essa, in caso di parità di timestamp si ricorre alla chiave della migrazione. I registri basati su numeri interi possono
usare il loro ordine numerico della versione. Preserva l'identità del lock già distribuita con
`advisoryLockKey`; le identità testuali di PostgreSQL usano `hashtext`, garantendo la compatibilità
con i lock applicativi esistenti.

Un `MigrationChecksumError` impedisce a una migrazione modificata di essere eseguita in entrambe le
direzioni. Un `MigrationHookError` con `applied: true` significa che il codice SQL è stato confermato, ma un
hook successivo è fallito. Il fallimento dello sblocco è un errore, non un'esecuzione riuscita. In caso di
connessione persa o conferma di commit incerta, riconnettiti e ispeziona lo storico
prima di intraprendere azioni di ripristino. Conserva la causa originale del database nei log
operativi; non riapplicare automaticamente basandoti esclusivamente su un errore di rete.

Chi gestisce un pool PostgreSQL deve inoltre osservare gli eventi asincroni `error` del pool e del client.
La sola gestione del rifiuto delle query non copre tutti i guasti di connessione.
Mantieni l'invio della diagnostica separato dal successo della migrazione: un errore di notifica
non può trasformare una modifica dello schema già confermata in una migrazione non applicata.

## Creazione delle migrazioni {#creating-migrations}

### Tramite CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Creazione manuale {#manual-creation}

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

## Pattern di migrazione {#migration-patterns}

### Creazione di tabelle {#creating-tables}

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

### Aggiunta di colonne {#adding-columns}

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

### Modifica di colonne {#modifying-columns}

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

### Aggiunta di indici {#adding-indexes}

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

### Aggiunta di chiavi esterne {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Esecuzione delle migrazioni {#running-migrations}

### Tramite API {#using-api}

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

### Distribuzioni concorrenti (Advisory Lock) {#concurrent-deployments-advisory-lock}

Due istanze dell'applicazione che eseguono le migrazioni contemporaneamente vedrebbero entrambe la stessa lista
di migrazioni in sospeso ed eseguirebbero ogni migrazione due volte. Dalla v0.9 il runner serializza le
esecuzioni concorrenti tramite un advisory lock del database (abilitato per impostazione predefinita):

- **PostgreSQL** — `pg_try_advisory_lock` interrogato in polling fino a `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — no-op (singolo writer per progettazione)
- **MSSQL** — non ancora supportato (no-op)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Se non è possibile acquisire il lock in tempo, `up()`/`down()` lanciano
`MigrationLockError` — probabilmente un altro runner sta ancora eseguendo una migrazione.

### Tramite CLI {#using-cli-1}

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

## Funzionalità avanzate {#advanced}

### Definizione delle migrazioni con gli helper {#defining-migrations-with-helpers}

`createMigration` e `createMigrationWithMeta` costruiscono oggetti migrazione; `defineMigrations` trasforma un object literal in un array di migrazioni con metadati:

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

### Esecuzioni parziali e baselining {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Plugin del runner {#runner-plugins}

`MigrationRunnerWithPlugins` invoca gli hook del ciclo di vita (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) attorno a ogni migrazione. Il pacchetto include due plugin pronti all'uso:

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

I plugin personalizzati implementano l'interfaccia `MigrationPlugin`:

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

## Migrazioni sicure {#safe-migrations}

### Modifiche non distruttive {#non-destructive-changes}

Sicure da eseguire in produzione senza downtime:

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

### Modifiche distruttive {#destructive-changes}

Richiedono un'attenta pianificazione:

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

### Pattern sicuri per modifiche distruttive {#safe-patterns-for-destructive-changes}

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

## Best practice {#best-practices}

### 1. Una modifica per migrazione {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Includi sempre la migrazione Down {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Usa le transazioni (quando possibile) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Testa le migrazioni {#4-test-migrations}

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

### 5. Usa prima il Dry Run {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Esegui il backup prima delle migrazioni in produzione {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Batch di migrazioni atomici {#atomic-migration-batches}

Usa `useTransactions: true, transactionMode: 'batch', stopOnError: true` per eseguire il commit di
un'intera operazione `up`, `upTo`, `down` o `reset` in modo unitario. Il runner acquisisce
l'advisory lock, avvia una singola transazione su quella stessa connessione e conferma tutte le modifiche
allo schema e allo storico prima di rilasciare il lock. Una migrazione fallita esegue il rollback
dell'intero batch; gli hook dei plugin post-migrazione vengono eseguiti solo dopo il commit. Il fallimento
di un hook successivo segnala comunque un `MigrationHookError` con `applied: true`.

L'impostazione predefinita `transactionMode: 'migration'` conferma ogni migrazione separatamente.
La modalità batch rifiuta MySQL (per i commit DDL impliciti) e le transazioni gestite dal chiamante;
richiede un handle Kysely radice e `stopOnError: true`. Le esecuzioni in dry run restano di sola lettura.
Batch lunghi mantengono i lock più a lungo, quindi scegli questa modalità solo quando
l'atomicità dell'intero batch fa parte del contratto di distribuzione dell'applicazione.

### Risoluzione degli schema in PostgreSQL {#postgresql-schema-resolution}

L'adapter dello storico risolve i nomi di registro non qualificati attraverso il `search_path`
della connessione, incluso il fallback sugli schema successivi. Imposta `schema` esplicitamente quando
il registro deve risiedere in uno schema fisso. L'ispezione e le scritture risolvono la stessa
relazione, evitando così che il registro di un tenant venga confuso con un registro pubblico.
