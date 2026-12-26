---
title: "Multi-Datenbank-Konfiguration"
description: "Konfigurieren und betreiben Sie Kysera über die Dialekte PostgreSQL, MySQL, SQLite und SQL Server hinweg."
slug: "/de/docs/guides/multi-database"
locale: "de"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Multi-Datenbank-Konfiguration {#multi-database-configuration}

Kysera unterstützt mehrere Datenbanksysteme über das Dialektsystem von Kysely. Dieser Leitfaden behandelt die Konfiguration und die Arbeit mit PostgreSQL, MySQL, SQLite und MSSQL.

## Überblick {#overview}

Wählen Sie Dialekt, Treiber und Tabellentypen aufeinander abgestimmt aus. Query-Builder bieten dialektübergreifend eine einheitliche API. Dennoch bestimmt jede Datenbank selbst, welche SQL-Klauseln sie akzeptiert und wie ihr Treiber Werte repräsentiert.

- **PostgreSQL** unterstützt `RETURNING`, Identity-Spalten und gezieltes `ON CONFLICT`.
- **MySQL**-Repository-Schreibvorgänge können einen Datensatz anhand des Primärschlüssels erneut abrufen. Die [Upsert-Hilfsfunktionen](/de/docs/api/repository#upsert-helpers) erfordern ein Konfliktziel, das MySQL nicht ausdrücken kann.
- **SQLite** speichert Flags üblicherweise als Ganzzahlen und Zeitstempel als Text. Prüfen Sie Ihre SQLite-Version auf `RETURNING`-Unterstützung.
- **SQL Server** unterstützt `OUTPUT` und erfordert eine Sortierung für `OFFSET/FETCH`. Verwenden Sie den Kysely-Query-Builder für Schreibvorgänge, die `OUTPUT` benötigen. Das Repository generiert diese Klausel nicht.

## Datenbankverbindung einrichten {#database-connection-setup}

### PostgreSQL {#postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

interface Database {
  users: {
    id: number
    name: string
    email: string
    is_active: boolean
    created_at: Date
  }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10
    })
  })
})
```

**Installation:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Verbindungsoptionen:**

```typescript
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'mydb',
  user: 'postgres',
  password: process.env.DB_PASSWORD,
  max: 10, // Connection pool size
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})
```

### MySQL {#mysql}

```typescript
import { Kysely, MysqlDialect } from 'kysely'
import { createPool } from 'mysql2'

const db = new Kysely<Database>({
  dialect: new MysqlDialect({
    pool: createPool({
      uri: process.env.DATABASE_URL,
      connectionLimit: 10
    })
  })
})
```

**Installation:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Verbindungsoptionen:**

```typescript
const pool = createPool({
  host: 'localhost',
  port: 3306,
  database: 'mydb',
  user: 'root',
  password: process.env.DB_PASSWORD,
  connectionLimit: 10,
  waitForConnections: true,
  queueLimit: 0
})
```

### SQLite {#sqlite}

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite('mydb.sqlite')
  })
})
```

**Installation:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**In-Memory-Datenbank:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Verbindungsoptionen:**

```typescript standalone
import SQLite from 'better-sqlite3'

const database = new SQLite('mydb.sqlite', {
  readonly: false,
  fileMustExist: false,
  timeout: 5000,
  verbose: console.log // Enable query logging
})
```

### MSSQL {#mssql}

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10
      }
    },
    tedious: {
      ...Tedious,
      connectionFactory: () =>
        new Tedious.Connection({
          server: 'localhost',
          authentication: {
            type: 'default',
            options: {
              userName: process.env.DB_USER,
              password: process.env.DB_PASSWORD
            }
          },
          options: {
            database: 'mydb',
            port: 1433
          }
        })
    }
  })
})
```

**Installation:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Dialektspezifische Besonderheiten {#dialect-specific-considerations}

### Umgang mit Booleschen Werten {#boolean-handling}

Die Tabellendefinitionen von Kysely beschreiben, was der Treiber zurückgibt. Eine TypeScript-Typannotation allein kann eine Ganzzahl nicht in einen Boolean umwandeln. Beispielsweise gibt PostgreSQL in der Regel Booleans zurück, während SQLite- und MySQL-Spalten vom Typ `TINYINT(1)` üblicherweise Zahlen zurückgeben. Lehnen Sie unerwartete Werte an der Mapping-Grenze ab.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Auto-Increment-Spalten {#auto-increment-columns}

Jede Datenbank hat eine eigene Syntax für automatisch hochzählende Primärschlüssel:

**PostgreSQL:**

```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL
);

-- Or with BIGSERIAL for larger IDs
CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL
);
```

**MySQL:**

```sql
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL
);
```

**SQLite:**

```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
);
```

**MSSQL:**

```sql
CREATE TABLE users (
  id INT IDENTITY(1,1) PRIMARY KEY,
  name NVARCHAR(255) NOT NULL
);
```

### Paginierung {#pagination}

MSSQL erfordert `ORDER BY` für die Paginierung mit `OFFSET`/`FETCH`:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

Verwenden Sie beim SQL Server-Dialekt `offset()` und `fetch()` direkt, wenn Sie keine Gesamtzahl benötigen. Ein `ORDER BY` auf einem eindeutigen Schlüssel sorgt für deterministische Seiten.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Fremdschlüssel-Constraints {#foreign-key-constraints}

**MSSQL-Einschränkung:** Es dürfen nicht mehrere Kaskadierungspfade auf dieselbe Tabelle verweisen.

```sql
-- ❌ ERROR on MSSQL: Multiple cascade paths
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

-- ✅ SOLUTION: Use NO ACTION for one of the constraints
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE NO ACTION
);
```

### JSON-Unterstützung {#json-support}

Wählen Sie den passenden Ausdruck für Ihre Datenbank. Diese Beispiele gehen von einer `metadata`-Spalte mit einem JSON-Objekt aus. Übergeben Sie im Expression-Builder von Kysely JSON-Pfade als Werte, da ein einfacher String in der Argumentliste einer Funktion als Spaltenreferenz interpretiert wird.

```sql
-- PostgreSQL
SELECT metadata ->> 'age' AS age FROM users;

-- MySQL
SELECT JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.age')) AS age FROM users;

-- SQLite with JSON support
SELECT json_extract(metadata, '$.age') AS age FROM users;

-- SQL Server
SELECT JSON_VALUE(metadata, '$.age') AS age FROM users;
```

### Datums- und Zeitverarbeitung {#datetime-handling}

Wählen Sie eine Repräsentation, die zu Ihrem Treiber passt. Beispielsweise kann ein PostgreSQL-Treiber ein JavaScript-`Date` zurückgeben, während `better-sqlite3` unterstützte SQLite-Binding-Typen wie Text oder Zahlen erwartet. Wenn Sie UTC-Zeitstempel als Text speichern, schreiben Sie ein einheitliches ISO-Format und parsen Sie es beim Lesen explizit. Der Typ `timestamp` von SQL Server ist eine Zeilenversion. Verwenden Sie `datetime2` oder `datetimeoffset` für Zeitwerte.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Dialekt-Hilfsfunktionen (@kysera/dialects) {#dialect-utilities-kyseradialects}

Das Paket `@kysera/dialects` bündelt dialektspezifische Operationen hinter einer einheitlichen Adapter-Schnittstelle, sodass datenbankübergreifender Code keine Fallunterscheidungen pro Datenbank benötigt:

```bash
pnpm add @kysera/dialects
```

### Adapter {#adapters}

`getAdapter(dialect)` gibt einen `DialectAdapter` mit Introspektions-Hilfsfunktionen und dialektbewusster Formatierung zurück:

```typescript
import { getAdapter, createDialectAdapter } from '@kysera/dialects'

const adapter = getAdapter('postgres')

const exists = await adapter.tableExists(db, 'users')
const tables = await adapter.getTables(db, { schema: 'admin' })
adapter.escapeIdentifier('user-data') // Dialect-correct quoting
adapter.isUniqueConstraintError(error) // Dialect pre-bound

// Adapter with a custom default schema
const authAdapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
```

Der PostgreSQL- und der MSSQL-Adapter unterstützen zusätzlich das Schema-Management:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### Verbindungs-URLs {#connection-urls}

Verbindungs-URLs ohne dialektspezifische String-Verarbeitung parsen und erstellen:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Fehler-Matcher {#error-matchers}

Constraint-Verletzungen erkennen, ohne datenbankspezifische Fehlercodes auswendig lernen zu müssen:

```typescript
import { isUniqueConstraintError, errorMatchers, createErrorMatcher } from '@kysera/dialects'

try {
  await db.insertInto('users').values({ email: 'taken@example.com' }).execute()
} catch (error) {
  // Standalone helpers take the dialect explicitly
  if (isUniqueConstraintError(error, 'mysql')) {
    // Handle duplicate email
  }

  // Or use the pre-built matcher table
  if (errorMatchers.postgres.uniqueConstraint(error)) {
    // Handle duplicate email
  }
}

// Custom matcher: codes for PostgreSQL/MySQL, numbers for MSSQL, message patterns everywhere
const isDeadlock = createErrorMatcher({ codes: ['40P01'], messages: ['deadlock'] })
```

`isForeignKeyError` und `isNotNullError` folgen derselben `(error, dialect)`-Signatur.

### Tenant-Schema-Hilfsfunktionen {#tenant-schema-helpers}

Für Schema-per-Tenant-Architekturen (PostgreSQL/MSSQL):

```typescript
import {
  getTenantSchemaName,
  parseTenantSchemaName,
  isTenantSchema,
  filterTenantSchemas,
  extractTenantIds
} from '@kysera/dialects'

getTenantSchemaName('acme') // 'tenant_acme'
parseTenantSchemaName('tenant_acme') // 'acme'
isTenantSchema('tenant_acme') // true

const allSchemas = await pg.getSchemas(db)
const tenantSchemas = filterTenantSchemas(allSchemas) // Only tenant_* schemas
const tenantIds = extractTenantIds(allSchemas) // Tenant IDs without prefix
```

Alle Tenant-Hilfsfunktionen akzeptieren ein optionales `TenantSchemaConfig`, um das Präfix `tenant_` anzupassen, z. B. `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Umgebungsbasierte Konfiguration {#environment-based-configuration}

Erstellen Sie eine flexible Datenbankkonfiguration, die abhängig von der Umgebung umschaltet:

```typescript example standalone
// db.ts
import { Kysely, PostgresDialect, MysqlDialect, SqliteDialect, MssqlDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createPool } from 'mysql2'
import SQLite from 'better-sqlite3'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

export interface Database {
  users: {
    id: Generated<number>
    name: string
    email: string
    is_active: Generated<boolean | 0 | 1>
    created_at: Generated<Date | string>
    deleted_at: Date | string | null
  }
}

function createDialect() {
  const dbType = process.env.DATABASE_TYPE || 'sqlite'

  switch (dbType) {
    case 'postgres':
      return new PostgresDialect({
        pool: new Pool({
          connectionString: process.env.DATABASE_URL,
          max: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mysql':
      return new MysqlDialect({
        pool: createPool({
          uri: process.env.DATABASE_URL,
          connectionLimit: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mssql':
      return new MssqlDialect({
        tarn: {
          ...Tarn,
          options: {
            min: 0,
            max: Number(process.env.DB_POOL_MAX) || 10
          }
        },
        tedious: {
          ...Tedious,
          connectionFactory: () => new Tedious.Connection({
            server: process.env.DB_HOST || 'localhost',
            authentication: {
              type: 'default',
              options: {
                userName: process.env.DB_USER || 'sa',
                password: process.env.DB_PASSWORD || ''
              }
            },
            options: {
              database: process.env.DB_NAME || 'mydb',
              port: Number(process.env.DB_PORT) || 1433
            }
          })
        }
      })

    case 'sqlite':
      return new SqliteDialect({
        database: new SQLite(process.env.DATABASE_URL || 'mydb.sqlite')
      })
    default:
      throw new Error('Unknown DATABASE_TYPE: ' + dbType)
  }
}

export const db = new Kysely<Database>({
  dialect: createDialect()
})
```

Wählen Sie eine der folgenden Gruppen für Ihre Umgebung. Stellen Sie Zugangsdaten lokal bereit.

```bash
# PostgreSQL
DATABASE_TYPE=postgres
DATABASE_URL=postgresql://user:password@localhost:5432/mydb
DB_POOL_MAX=10

# MySQL
DATABASE_TYPE=mysql
DATABASE_URL=mysql://user:password@localhost:3306/mydb
DB_POOL_MAX=10

# SQLite
DATABASE_TYPE=sqlite
DATABASE_URL=mydb.sqlite

# MSSQL
DATABASE_TYPE=mssql
DB_HOST=localhost
DB_PORT=1433
DB_USER=sa
DB_PASSWORD=
DB_NAME=mydb
DB_POOL_MAX=10
```

## Datenbankübergreifendes Repository-Beispiel {#cross-database-repository-example}

Dieses Beispiel verwendet die Tabelle aus der untenstehenden Migration. Es nutzt Datenbank-Standardwerte für Inserts und normalisiert das Flag des Treibers beim Lesen eines Datensatzes. PostgreSQL verwendet einen booleschen Parameter. MySQL und SQLite verwenden `1` für das Ganzzahl-Flag. Verwenden Sie bei SQL Server direkt den Query-Builder, wenn die Operation `OUTPUT` benötigt.

```typescript
import { detectDialect } from '@kysera/core'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { z } from 'zod'
import { db } from './db'

const storedFlag = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Boolean)
const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
const userRepo = orm.createRepository(executor => {
  const factory = createRepositoryFactory(executor)
  return factory.create({
    tableName: 'users',
    mapRow: row => ({ ...row, is_active: storedFlag.parse(row.is_active) }),
    schemas: {
      create: zodAdapter(z.object({ name: z.string(), email: z.email() }))
    }
  })
})

const active = detectDialect(db) === 'postgres' ? true : 1
const users = await userRepo.find({ where: { is_active: active }, orderBy: 'id' })
```

## Datenbankübergreifendes Testen {#testing-across-databases}

### Testkonfiguration {#test-configuration}

Verwenden Sie pro Dialekt eine separate Testdatenbank. Wenden Sie die Migrationen an, bevor Sie eine Test-Transaktion öffnen. Greifen Sie in Vitest innerhalb eines Tests oder nach Abschluss von `beforeEach` auf die Datenbank zu. Das Lesen einer Variable während der Suite-Registrierung erfasst ihren Wert noch vor dem Setup.

### Testbeispiel {#test-example}

Verwenden Sie [`testInTransaction`](/de/docs/api/testing) für isoliertes DML. Dieses Beispiel setzt voraus, dass die Testdatenbank die Tabelle `users` aus der untenstehenden Migration enthält. Die Hilfsfunktion rollt die Test-Transaktion zurück.

```typescript
import { testInTransaction } from '@kysera/testing'
import { expect, test } from 'vitest'

test('inserts and reads a user', async () => {
  await testInTransaction(db, async trx => {
    const email = 'alice@example.com'
    await trx.insertInto('users').values({ email, name: 'Alice' }).execute()
    const row = await trx.selectFrom('users')
      .select(['id', 'name']).where('email', '=', email).executeTakeFirstOrThrow()
    expect(row.id).toBeGreaterThan(0)
    expect(row.name).toBe('Alice')
  })
})
```

### Docker-Setup {#docker-setup}

Installieren Sie im Kysera-Checkout den gesperrten Workspace und verwenden Sie eine lokale
Docker-Engine mit dem Compose-Plugin. Prüfen Sie das Projekt in der Vorschau ohne
Verbindung zu Docker und führen Sie anschließend die Suite aus.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec erstellt für jeden Lauf ein eigenes Compose-Projekt. PostgreSQL und MySQL
laden `test/fixtures/database/postgres-init.sql` und
`test/fixtures/database/mysql-init.sql` aus `docker-compose.test.yml`.
Nachdem beide Dienste ihre Health-Checks bestanden haben, liest Xec die dynamisch
zugewiesenen Ports auf `127.0.0.1` aus und führt `pnpm run test:multi-db` seriell aus.
Dabei werden die Testeinstellungen verwendet, anstatt Datenbankzugangsdaten zu übernehmen.
Eine nicht verfügbare Engine oder ein fehlgeschlagener Health-Check lässt den Lauf fehlschlagen.

Der Root-Alias `pnpm test:docker` führt denselben Xec-Befehl aus. Verwenden Sie
`pnpm test:docker --mssql`, um den experimentellen Dienst für SQL Server 2022 einzubeziehen.
Das Image erfordert `linux/amd64`-Unterstützung. Xec versucht, das Projekt
und seine Volumes auch nach einem Fehler zu entfernen. Falls das Aufräumen fehlschlägt, nutzen Sie
den ausgegebenen Projektnamen, um diesen Lauf zu untersuchen, bevor Sie Ressourcen entfernen.

### CI/CD-Matrix-Tests {#cicd-matrix-testing}

Die Datei `.github/workflows/ci.yml` von Kysera stellt eigene temporäre
Dienste bereit. Sie wendet dieselben PostgreSQL- und MySQL-Fixtures an und führt die
gemeinsamen Suiten seriell aus. SQL Server verfügt über einen separaten experimentellen Schritt.

Wählen Sie für die Anwendungs-CI genau einen Verantwortlichen für die Testdatenbanken. Nutzen Sie
`xec test-docker` im Kysera-Checkout für einen temporären Compose-Lauf.
Wenn der CI-Runner bereits Dienste bereitstellt, konfigurieren Sie die Test-Hosts
und -Ports und aktivieren Sie `TEST_POSTGRES=true` oder `TEST_MYSQL=true` erst, nachdem
die Health-Checks bestanden wurden. Richten Sie die Suite ausschließlich auf temporäre Datenbanken.
Verwenden Sie die [Registry-Einstellungen des Projekts](/de/docs/getting-started#prerequisites)
und ein eingefrorenes Lockfile. Für die öffentliche Installation ist kein Token erforderlich.

## Hinweise zu Migrationen {#migration-considerations}

Verwenden Sie bei Bedarf das Migrationssystem von Kysera mit datenbankspezifischem SQL:

```typescript example
import { Kysely, sql } from 'kysely'
import { detectDialect } from '@kysera/core'

export async function up(db: Kysely<any>): Promise<void> {
  const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

  // Common structure
  await db.schema
    .createTable('users')
    .addColumn('id', 'integer', col => {
      // Dialect-specific auto-increment
      if (dialect === 'postgres') {
        return col.generatedAlwaysAsIdentity().primaryKey()
      } else if (dialect === 'mysql') {
        return col.autoIncrement().primaryKey()
      } else if (dialect === 'mssql') {
        return col.identity().primaryKey()
      } else {
        // SQLite
        return col.autoIncrement().primaryKey()
      }
    })
    .addColumn('name', 'varchar(255)', col => col.notNull())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('is_active', dialect === 'postgres' ? 'boolean' : 'integer', col =>
      col.notNull().defaultTo(dialect === 'postgres' ? true : 1)
    )
    .addColumn('created_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp', col =>
      col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`)
    )
    .addColumn('deleted_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Bewährte Praktiken {#best-practices}

1. **Verwenden Sie bei Paginierung immer ORDER BY** – Erforderlich für MSSQL, gute Praxis für alle Datenbanken

2. **Auf der Zieldatenbank testen** – Obwohl Kysera Unterschiede abstrahiert, sollten Sie immer gegen Ihren produktiven Datenbanktyp testen

3. **Spaltensemantik prüfen** – Gleicht mit Zieltreiber und -dialekt ab, insbesondere bei generierten IDs und Zeitfeldern.

4. **Flags explizit abbilden**, wenn Treiber Ganzzahlwerte liefern.

5. **Datenbankspezifische Features in der Kernlogik vermeiden** – Halten Sie dialektspezifischen Code in Migrationen

6. **Umgebungsvariablen verwenden** – Machen Sie die Datenbankauswahl konfigurierbar

7. **Connection-Pooling** – Konfigurieren Sie passende Pool-Größen für Ihre Arbeitslast

8. **Fremdschlüssel-Constraints** – Berücksichtigen Sie die Kaskadierungseinschränkungen von MSSQL

9. **JSON-Operationen** – Abstrahieren Sie JSON-Funktionen hinter Hilfsfunktionen

10. **Datums-/Zeitzonen** – Speichern Sie UTC-Zeitstempel und konvertieren Sie diese in der Anwendungsschicht

## Nächste Schritte {#next-steps}

- [Migrations-Leitfaden](/de/docs/guides/migrations) – Versionierung von Datenbankschemata
- [Repository-Pattern](/de/docs/api/repository) – Typsichere Repositories
- [DAL-Pattern](/de/docs/api/dal) – Funktionaler Datenzugriff
- [Plugins](/de/docs/plugins/overview) – Datenbankübergreifende Funktionen

## Ressourcen {#resources}

- [Kysely-Dialekte-Dokumentation](https://kysely.dev/docs/dialects)
- [PostgreSQL-Dialekt](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [MySQL-Dialekt](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [SQLite-Dialekt](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [MSSQL-Dialekt](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
