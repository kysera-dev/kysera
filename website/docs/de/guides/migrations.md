---
title: "Migrationen"
description: "Strategien für Datenbankmigrationen"
slug: "/de/docs/guides/migrations"
locale: "de"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Migrationen {#migrations}

Best Practices für Datenbankmigrationen mit Kysera.

## Ausführungs- und Wiederherstellungsvertrag {#execution-and-recovery-contract}

Die Bibliothek und die CLI nutzen dieselbe Ausführungs-Engine. Mit `useTransactions: true`
werden der Migrationsrumpf, der Verlaufseintrag und die Prüfsumme in derselben Transaktion
festgeschrieben. PostgreSQL-Advisory-Locking und die Migration selbst verwenden **dieselbe Verbindung**,
auch bei einem Pool der Größe eins. Das Erwerben der Sperre erfolgt vor der Einrichtung und dem Auslesen
ausstehender Pläne. Sich überschneidende Aufrufe auf derselben Runner-Instanz werden abgelehnt;
getrennte Runner koordinieren sich über die Datenbanksperre.

Aktivieren Sie Transaktionen bei Verwendung der Bibliothek explizit (der Kompatibilitätsstandard
ist `false`). PostgreSQL und SQLite unterstützen transaktionale Schemaänderungen. MySQL-DDL
kann implizit committen: Eine Transaktionsoption kann diese Anweisungen nicht rollback-sicher
machen. Verwenden Sie ein Expand/Contract-Rollout und ein getestetes Wiederherstellungsverfahren.
Siehe den [PostgreSQL-Advisory-Lock-Vertrag](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
und [implizite Commits in MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite besitzt keinen prozessübergreifenden Advisory Lock; konkurrierende Schreibzugriffe können
mit einem Busy-Fehler fehlschlagen. Weder der Runner noch seine Framework-Adapter wiederholen
fehlgeschlagene Migrationsrümpfe blind. Externe Nebeneffekte, einschließlich des Versendens von E-Mails,
werden mit SQL nicht zurückgerollt.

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

`status()`, `inspect()` und Dry-Runs erstellen keine Tabellen und übernehmen keine Prüfsummen.
`down(0)` macht nichts rückgängig; negative, gebrochene und nicht-endliche Anzahlen werden abgelehnt.
`strictRollback` prüft den gesamten Rollback-Plan, bevor eine `down`-Funktion ausgeführt wird.
`upTo` und `reset` verwenden denselben Plugin-Lebenszyklus wie `up` und `down`.

Geben Sie für jede Migration eine stabile `checksum` an, um deren Inhalt zu verifizieren. Die CLI
hasht Migrationsdateien. Die Bibliothek hasht `Function.toString()` bewusst nicht: Closures
können sich ändern, ohne diesen String zu verändern, und Build-Tools können den String verändern,
ohne das Verhalten zu beeinflussen. `inspect().unknownChecksums` bedeutet, dass die Integrität
nicht festgestellt werden konnte, **nicht**, dass die Quelle verifiziert wurde. `adoptChecksums()`
ist eine explizite Vertrauensentscheidung; es füllt fehlende Prüfsummen aus und ersetzt niemals einen
gespeicherten Wert. `baseline(names)` erfasst ein geprüftes bestehendes Schema, ohne DDL auszuführen.
Beide Operationen erwerben die Migrationssperre und aktualisieren den Verlauf atomar.

Ein bestehender Verlauf kann wiederverwendet werden, anstatt in ein zweites Verzeichnis kopiert zu werden:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` speichert Digests inline; `checksumTable` unterstützt eine Legacy-Begleittabelle
`name/checksum/recorded_at`. Verwenden Sie eine der beiden Optionen. Eine konfigurierte Inline-Prüfsummenspalte
wird bei der Schreibeinrichtung hinzugefügt, falls sie fehlt. `orderColumn` ist strenger: Ein bestehendes
Journal muss sie bereits enthalten; der Runner fügt niemals stillschweigend eine Sortierspalte hinzu.
Ohne sie fällt der Runner bei gleichen Zeitstempeln auf den Migrationsschlüssel zurück. Ganzzahlige
Journale können ihre numerische Versionsreihenfolge verwenden. Bewahren Sie Ihre bereitgestellte
Sperrenidentität mit `advisoryLockKey`; PostgreSQL-Textidentitäten verwenden `hashtext`, was
Kompatibilität mit bestehenden Anwendungssperren ermöglicht.

Ein `MigrationChecksumError` verhindert, dass eine geänderte Migration in eine der beiden Richtungen
ausgeführt wird. Ein `MigrationHookError` mit `applied: true` bedeutet, dass SQL festgeschrieben wurde
und ein After-Hook fehlgeschlagen ist. Ein Fehler beim Aufheben der Sperre ist ein Fehler, kein
erfolgreicher Durchlauf. Bei einer unterbrochenen Verbindung oder einer unsicheren Commit-Bestätigung
verbinden Sie sich erneut und prüfen Sie den Verlauf, bevor Sie Wiederherstellungsmaßnahmen ergreifen.
Behalten Sie die ursprüngliche Datenbankursache in den Betriebsprotokollen; wenden Sie Migrationen nicht
automatisch allein aufgrund eines Netzwerkfehlers erneut an.

Der Eigentümer eines PostgreSQL-Pools muss außerdem asynchrone Pool-/Client-`error`-Ereignisse
beobachten. Die Behandlung abgelehnter Abfragen allein deckt nicht alle Verbindungsfehler ab.
Trennen Sie die Zustellung von Diagnosen vom Erfolg der Migration: Eine fehlgeschlagene Benachrichtigung
kann eine festgeschriebene Schemaänderung nicht in eine nicht angewendete Migration verwandeln.

## Migrationen erstellen {#creating-migrations}

### Über die CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Manuelle Erstellung {#manual-creation}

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

## Migrationsmuster {#migration-patterns}

### Tabellen erstellen {#creating-tables}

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

### Spalten hinzufügen {#adding-columns}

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

### Spalten ändern {#modifying-columns}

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

### Indizes hinzufügen {#adding-indexes}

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

### Fremdschlüssel hinzufügen {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Migrationen ausführen {#running-migrations}

### Über die API {#using-api}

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

### Parallele Deployments (Advisory Lock) {#concurrent-deployments-advisory-lock}

Zwei Anwendungsinstanzen, die gleichzeitig migrieren, würden beide dieselbe Liste ausstehender
Migrationen sehen und jede Migration doppelt ausführen. Seit v0.9 serialisiert der Runner
gleichzeitige Läufe mit einem Datenbank-Advisory-Lock (standardmäßig aktiviert):

- **PostgreSQL** — `pg_try_advisory_lock` wird bis `lockTimeoutMs` abgefragt
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — No-op (bauartbedingt Single-Writer)
- **MSSQL** — noch nicht unterstützt (No-op)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Kann die Sperre nicht rechtzeitig erworben werden, werfen `up()`/`down()` einen
`MigrationLockError` — wahrscheinlich migriert noch ein anderer Runner.

### Über die CLI {#using-cli-1}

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

## Erweitert {#advanced}

### Migrationen mit Hilfsfunktionen definieren {#defining-migrations-with-helpers}

`createMigration` und `createMigrationWithMeta` erstellen Migrationsobjekte; `defineMigrations` wandelt ein Objektliteral in ein Array von Migrationen mit Metadaten um:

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

### Teilausführungen und Baselining {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Runner-Plugins {#runner-plugins}

`MigrationRunnerWithPlugins` ruft Lebenszyklus-Hooks (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) rund um jede Migration auf. Zwei Plugins werden mit dem Paket ausgeliefert:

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

Benutzerdefinierte Plugins implementieren das `MigrationPlugin`-Interface:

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

## Sichere Migrationen {#safe-migrations}

### Nicht-destruktive Änderungen {#non-destructive-changes}

Sicher im Produktivbetrieb ohne Ausfallzeit ausführbar:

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

### Destruktive Änderungen {#destructive-changes}

Erfordern sorgfältige Planung:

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

### Sichere Muster für destruktive Änderungen {#safe-patterns-for-destructive-changes}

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

## Best Practices {#best-practices}

### 1. Eine Änderung pro Migration {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Immer eine Down-Migration einbeziehen {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Transaktionen verwenden (wenn möglich) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Migrationen testen {#4-test-migrations}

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

### 5. Zuerst Dry-Run verwenden {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Backup vor Produktionsmigrationen erstellen {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Atomare Migrations-Batches {#atomic-migration-batches}

Verwenden Sie `useTransactions: true, transactionMode: 'batch', stopOnError: true`, um
eine gesamte `up`-, `upTo`-, `down`- oder `reset`-Operation gemeinsam festzuschreiben. Der Runner
erwirbt den Advisory Lock, startet eine Transaktion auf derselben Verbindung und committet alle
Schema- und Verlaufsänderungen, bevor er die Sperre freigibt. Eine fehlgeschlagene Migration rollt
den gesamten Batch zurück; After-Migration-Plugin-Hooks laufen erst nach dem Commit. Ein Fehler
in einem After-Hook meldet weiterhin `MigrationHookError` mit `applied: true`.

Der Standardwert `transactionMode: 'migration'` schreibt jede Migration separat fest.
Der Batch-Modus lehnt MySQL (implizite DDL-Commits) sowie eine vom Aufrufer verwaltete Transaktion ab;
er erfordert ein Root-Kysely-Handle und `stopOnError: true`. Dry-Runs bleiben schreibgeschützt.
Lange Batches halten Sperren länger, wählen Sie diesen Modus also nur, wenn Batch-Atomizität
Teil des Deployment-Vertrags Ihrer Anwendung ist.

### PostgreSQL-Schemaauflösung {#postgresql-schema-resolution}

Der Verlaufsadapter löst nicht qualifizierte Journalnamen über den `search_path` der Verbindung auf,
einschließlich des Fallbacks auf nachfolgende Schemata. Setzen Sie `schema` explizit, wenn
das Journal in einem festen Schema liegen muss. Inspektion und Schreibvorgänge lösen dieselbe
Relation auf, sodass ein Mandanten-Journal nicht mit einem öffentlichen Journal verwechselt wird.
