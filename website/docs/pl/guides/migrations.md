---
title: "Migracje"
description: "Strategie migracji bazy danych"
slug: "/pl/docs/guides/migrations"
locale: "pl"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Migracje {#migrations}

Dobre praktyki dotyczące migracji bazy danych w Kysera.

## Kontrakt wykonania i odzyskiwania {#execution-and-recovery-contract}

Biblioteka i CLI współdzielą jeden silnik wykonawczy. Przy ustawieniu `useTransactions: true`
treść migracji, wiersz historii i suma kontrolna są zatwierdzane w tej samej transakcji.
Blokada doradcza (advisory lock) PostgreSQL oraz sama migracja korzystają z **tego samego połączenia**,
nawet przy puli o rozmiarze jeden. Pozyskanie blokady poprzedza konfigurację oraz odczyt planu oczekujących migracji.
Nakładające się wywołania w tej samej instancji runnera są odrzucane; osobne runnery
koordynują pracę poprzez blokadę bazodanową.

Włącz transakcje jawnie podczas korzystania z biblioteki (domyślna wartość zapewniająca kompatybilność
to `false`). PostgreSQL i SQLite obsługują transakcyjne zmiany schematu. Instrukcje DDL w MySQL
mogą powodować niejawne zatwierdzenie (implicit commit): opcja transakcji nie uchroni takich instrukcji przed
brakiem możliwości wycofania. Stosuj wdrożenia typu expand/contract oraz przetestowaną procedurę odzyskiwania.
Zobacz [kontrakt blokad doradczych w PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
oraz [niejawne zatwierdzenia w MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite nie posiada międzyprocesowej blokady doradczej; współbieżne operacje zapisu mogą zakończyć się błędem
zajętości (busy error). Ani runner, ani jego adaptery frameworkowe nie ponawiają ślepo nieudanych ciał
migracji. Zewnętrzne efekty uboczne, w tym wysyłanie wiadomości e-mail, nie są wycofywane razem z SQL.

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

Metody `status()`, `inspect()` oraz uruchomienia próbne (dry run) nie tworzą tabel ani nie przejmują sum kontrolnych.
`down(0)` niczego nie wycofuje; wartości ujemne, ułamkowe oraz nieskończone są odrzucane.
`strictRollback` sprawdza cały plan wycofywania przed uruchomieniem jakiejkolwiek funkcji `down`.
`upTo` i `reset` korzystają z tego samego cyklu życia wtyczek co `up` i `down`.

Podaj stabilną wartość `checksum` dla każdej migracji, aby zweryfikować jej zawartość. CLI oblicza skrót
plików migracji. Biblioteka celowo nie wylicza skrótu z `Function.toString()`:
domknięcia mogą się zmieniać bez zmiany tego ciągu znaków, a narzędzia budujące mogą zmieniać
ten ciąg bez zmiany zachowania funkcji. `inspect().unknownChecksums` oznacza, że nie udało się
ustalić integralności, a **nie**, że źródło zostało zweryfikowane. `adoptChecksums()`
to jawna decyzja o zaufaniu; uzupełnia brakujące sumy kontrolne i nigdy nie nadpisuje
zapisanej wartości. `baseline(names)` rejestruje zweryfikowany istniejący schemat bez
wykonywania DDL. Obie operacje zakładają blokadę migracji i aktualizują historię atomowo.

Istniejącą historię można wykorzystać ponownie zamiast kopiować ją do drugiego dziennika:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` przechowuje skróty bezpośrednio w tabeli historii; `checksumTable` obsługuje starszy
model z tabelą pomocniczą `name/checksum/recorded_at`. Użyj jednej z tych opcji. Skonfigurowana kolumna sumy kontrolnej
w tabeli historii jest dodawana podczas konfiguracji zapisu, jeśli nie istnieje. `orderColumn` jest bardziej restrykcyjne:
istniejący dziennik musi ją już zawierać; runner nigdy nie dodaje kolumny porządkującej po cichu.
Bez niej w przypadku identycznych znaczników czasu kolejność rozstrzyga klucz migracji. Dzienniki oparte na liczbach całkowitych
mogą wykorzystywać swój numeryczny porządek wersji. Zachowaj wdrożony identyfikator blokady dzięki
`advisoryLockKey`; identyfikatory tekstowe w PostgreSQL używają `hashtext`, co zapewnia zgodność
z istniejącymi blokadami aplikacji.

Błąd `MigrationChecksumError` zatrzymuje zmodyfikowaną migrację przed uruchomieniem w dowolnym
kierunku. Błąd `MigrationHookError` z `applied: true` oznacza, że SQL został zatwierdzony, a zawiódł
hook wykonywany po migracji. Błąd zwolnienia blokady jest błędem wykonania, a nie udanym przebiegiem. W przypadku utraconego
połączenia lub niepewnego potwierdzenia zatwierdzenia połącz się ponownie i sprawdź historię
przed podjęciem działań naprawczych. Zachowuj oryginalną przyczynę błędu bazy danych w logach operacyjnych;
nie ponawiaj automatycznie migracji wyłącznie na podstawie błędu sieciowego.

Właściciel puli PostgreSQL musi również obserwować asynchroniczne zdarzenia `error` puli i klienta.
Sama obsługa odrzuceń zapytań nie obejmuje wszystkich awarii połączenia.
Oddziel dostarczanie diagnostyki od powodzenia migracji: awaria powiadomienia nie może
zmienić zatwierdzonej zmiany schematu w migrację niezaaplikowaną.

## Tworzenie migracji {#creating-migrations}

### Używanie CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Ręczne tworzenie {#manual-creation}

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

## Wzorce migracji {#migration-patterns}

### Tworzenie tabel {#creating-tables}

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

### Dodawanie kolumn {#adding-columns}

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

### Modyfikowanie kolumn {#modifying-columns}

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

### Dodawanie indeksów {#adding-indexes}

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

### Dodawanie kluczy obcych {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Uruchamianie migracji {#running-migrations}

### Używanie API {#using-api}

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

### Równoczesne wdrożenia (blokada doradcza) {#concurrent-deployments-advisory-lock}

Dwie instancje aplikacji wykonujące migrację jednocześnie zobaczyłyby tę samą listę oczekujących
migracji i uruchomiłyby każdą z nich dwukrotnie. Od wersji v0.9 runner serializuje
równoczesne uruchomienia za pomocą bazodanowej blokady doradczej (domyślnie włączonej):

- **PostgreSQL** — `pg_try_advisory_lock` odpytywane do upłynięcia `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — brak operacji (z założenia pojedynczy zapisujący)
- **MSSQL** — jeszcze nieobsługiwane (brak operacji)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Jeśli blokady nie uda się pozyskać na czas, `up()`/`down()` rzucają
`MigrationLockError` — inny runner prawdopodobnie nadal wykonuje migrację.

### Używanie CLI {#using-cli-1}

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

## Zaawansowane {#advanced}

### Definiowanie migracji za pomocą helperów {#defining-migrations-with-helpers}

`createMigration` i `createMigrationWithMeta` budują obiekty migracji; `defineMigrations` zamienia literał obiektowy w tablicę migracji z metadanymi:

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

### Częściowe uruchomienia i tworzenie punktu bazowego {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Wtyczki runnera {#runner-plugins}

`MigrationRunnerWithPlugins` wywołuje hooki cyklu życia (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) wokół każdej migracji. Pakiet zawiera dwie wbudowane wtyczki:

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

Własne wtyczki implementują interfejs `MigrationPlugin`:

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

## Bezpieczne migracje {#safe-migrations}

### Zmiany niedestrukcyjne {#non-destructive-changes}

Bezpieczne do uruchomienia na produkcji bez przestoju:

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

### Zmiany destrukcyjne {#destructive-changes}

Wymagają starannego planowania:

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

### Bezpieczne wzorce dla zmian destrukcyjnych {#safe-patterns-for-destructive-changes}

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

## Dobre praktyki {#best-practices}

### 1. Jedna zmiana na migrację {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Zawsze dołączaj migrację wycofującą (down) {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Używaj transakcji (gdy to możliwe) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Testuj migracje {#4-test-migrations}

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

### 5. Najpierw użyj uruchomienia próbnego (dry run) {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Wykonaj kopię zapasową przed migracjami produkcyjnymi {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Atomowe partie migracji {#atomic-migration-batches}

Użyj `useTransactions: true, transactionMode: 'batch', stopOnError: true`, aby zatwierdzić
całą operację `up`, `upTo`, `down` lub `reset` jednocześnie. Runner zakłada
blokadę doradczą, rozpoczyna jedną transakcję na tym samym połączeniu i zatwierdza wszystkie
zmiany schematu oraz historii przed zwolnieniem blokady. Nieudana migracja wycofuje
całą partię; hooki wtyczek po migracji wykonują się dopiero po zatwierdzeniu. Błąd
hooka po migracji nadal zgłasza `MigrationHookError` z `applied: true`.

Domyślny tryb `transactionMode: 'migration'` zatwierdza każdą migrację osobno.
Tryb partii odrzuca MySQL (niejawne zatwierdzenia DDL) oraz transakcję zarządzaną przez wywołującego;
wymaga głównego uchwytu Kysely oraz `stopOnError: true`. Uruchomienia próbne pozostają tylko do odczytu.
Długie partie utrzymują blokady dłużej, więc wybieraj ten tryb tylko wtedy, gdy atomowość
całej partii jest częścią kontraktu wdrożeniowego aplikacji.

### Rozwiązywanie schematów w PostgreSQL {#postgresql-schema-resolution}

Adapter historii rozwiązuje niekwalifikowane nazwy dziennika za pomocą `search_path` połączenia,
włączając w to przejście do kolejnych schematów w ścieżce. Ustaw `schema` jawnie, gdy
dziennik musi znajdować się w stałym schemacie. Inspekcja i zapisy rozwiązują tę samą
relację, dzięki czemu dziennik najemcy (tenant) nie zostanie pomylony z dziennikiem publicznym.
