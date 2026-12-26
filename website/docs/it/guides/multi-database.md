---
title: "Configurazione multi-database"
description: "Configura e utilizza Kysera con i dialetti PostgreSQL, MySQL, SQLite e SQL Server."
slug: "/it/docs/guides/multi-database"
locale: "it"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Configurazione multi-database {#multi-database-configuration}

Kysera supporta più sistemi di database attraverso il sistema di dialetti di Kysely. Questa guida spiega come configurare e utilizzare PostgreSQL, MySQL, SQLite e MSSQL.

## Panoramica {#overview}

Scegli insieme il dialetto, il driver e i tipi delle tabelle. I query builder condividono la stessa API tra i vari dialetti, ma ciascun database determina comunque quali clausole SQL accetta e come il proprio driver rappresenta i valori.

- **PostgreSQL** supporta `RETURNING`, colonne identity e clausole `ON CONFLICT` mirate.
- **MySQL** consente alle scritture del repository di recuperare nuovamente un record tramite chiave primaria. Gli [helper per upsert](/it/docs/api/repository#upsert-helpers) richiedono un target di conflitto che MySQL non può esprimere.
- **SQLite** memorizza comunemente i flag come numeri interi e i timestamp come testo. Verifica la tua versione di SQLite per il supporto di `RETURNING`.
- **SQL Server** supporta `OUTPUT` e richiede un ordinamento per `OFFSET/FETCH`. Usa il query builder di Kysely per le scritture che richiedono `OUTPUT`, poiché il repository non genera questa clausola.

## Configurazione della connessione al database {#database-connection-setup}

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

**Installazione:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Opzioni di connessione:**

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

**Installazione:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Opzioni di connessione:**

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

**Installazione:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**Database in memoria:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Opzioni di connessione:**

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

**Installazione:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Considerazioni specifiche per dialetto {#dialect-specific-considerations}

### Gestione dei booleani {#boolean-handling}

Le definizioni delle tabelle in Kysely descrivono ciò che il driver restituisce. Una semplice annotazione TypeScript non può convertire un intero in un booleano. Ad esempio, PostgreSQL restituisce generalmente booleani, mentre le colonne `TINYINT(1)` di SQLite e MySQL restituiscono comunemente numeri. Rifiuta i valori imprevisti al confine di mappatura.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Colonne auto-incrementali {#auto-increment-columns}

Ogni database ha una sintassi diversa per le chiavi primarie auto-incrementali:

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

### Paginazione {#pagination}

MSSQL richiede `ORDER BY` per la paginazione con `OFFSET`/`FETCH`:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

Con il dialetto SQL Server, usa direttamente `offset()` e `fetch()` quando non ti serve il totale. Un `ORDER BY` su una chiave univoca mantiene le pagine deterministiche.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Vincoli di chiave esterna {#foreign-key-constraints}

**Limitazione di MSSQL:** non è possibile avere più percorsi di cascata verso la stessa tabella.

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

### Supporto JSON {#json-support}

Scegli l'espressione adatta al tuo database. Questi esempi presuppongono una colonna `metadata` contenente un oggetto JSON. Nell'expression builder di Kysely, passa i percorsi JSON come valori, poiché una stringa semplice nella lista degli argomenti di una funzione indica un riferimento a una colonna.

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

### Gestione di data e ora {#datetime-handling}

Scegli una rappresentazione compatibile con il tuo driver. Ad esempio, un driver PostgreSQL può restituire un oggetto JavaScript `Date`, mentre `better-sqlite3` si aspetta tipi di binding supportati da SQLite come testo o numeri. Quando memorizzi timestamp UTC come testo, scrivi un formato ISO coerente ed esegui il parsing esplicito in lettura. In SQL Server il tipo `timestamp` indica una versione di riga; usa `datetime2` o `datetimeoffset` per i valori temporali.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Utilità per dialetti (@kysera/dialects) {#dialect-utilities-kyseradialects}

Il pacchetto `@kysera/dialects` raggruppa le operazioni specifiche per dialetto dietro un'interfaccia di adapter unificata, così il codice multi-database non richiede rami condizionali per singolo database:

```bash
pnpm add @kysera/dialects
```

### Adapter {#adapters}

`getAdapter(dialect)` restituisce un `DialectAdapter` con helper di introspezione e formattazione consapevole del dialetto:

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

Gli adapter PostgreSQL e MSSQL supportano inoltre la gestione degli schemi:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### URL di connessione {#connection-urls}

Esegui il parsing e costruisci gli URL di connessione senza gestire stringhe specifiche per dialetto:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Matcher degli errori {#error-matchers}

Rileva le violazioni dei vincoli senza dover memorizzare i codici di errore specifici di ogni database:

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

`isForeignKeyError` e `isNotNullError` seguono la stessa firma `(error, dialect)`.

### Helper per gli schemi tenant {#tenant-schema-helpers}

Per architetture schema-per-tenant (PostgreSQL/MSSQL):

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

Tutti gli helper per i tenant accettano un oggetto opzionale `TenantSchemaConfig` per personalizzare il prefisso `tenant_`, ad esempio `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Configurazione basata sull'ambiente {#environment-based-configuration}

Crea una configurazione del database flessibile che si adatti in base all'ambiente:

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

Scegli uno dei seguenti gruppi per il tuo ambiente e fornisci le credenziali localmente.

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

## Esempio di repository cross-database {#cross-database-repository-example}

Questo esempio utilizza la tabella definita nella migrazione seguente. Si affida ai valori predefiniti del database per gli inserimenti e normalizza il flag del driver alla lettura di un record. PostgreSQL utilizza un parametro booleano, mentre MySQL e SQLite usano `1` per il flag intero. Per SQL Server, usa direttamente il query builder quando l'operazione richiede `OUTPUT`.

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

## Test su più database {#testing-across-databases}

### Configurazione dei test {#test-configuration}

Usa un database di test separato per ciascun dialetto e applica le migrazioni prima di aprire una transazione di test. In Vitest, accedi al database all'interno di un test o dopo il completamento di `beforeEach`. Leggere una variabile durante la registrazione della suite ne cattura il valore prima del setup.

### Esempio di test {#test-example}

Usa [`testInTransaction`](/it/docs/api/testing) per istruzioni DML isolate. Questo esempio presuppone che il database di test contenga la tabella `users` definita nella migrazione seguente. L'helper esegue il rollback della transazione di test.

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

### Configurazione Docker {#docker-setup}

Dal checkout di Kysera, installa il workspace bloccato e utilizza un engine Docker locale con il plugin Compose. Visualizza l'anteprima del progetto senza contattare Docker, poi esegui la suite.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec crea un progetto Compose univoco per ogni esecuzione. PostgreSQL e MySQL
caricano `test/fixtures/database/postgres-init.sql` e
`test/fixtures/database/mysql-init.sql` da `docker-compose.test.yml`.
Dopo che entrambi i servizi hanno superato i controlli di integrità, Xec legge le porte
assegnate dinamicamente su `127.0.0.1` ed esegue `pnpm run test:multi-db` in serie.
Utilizza le impostazioni di test invece di ereditare le credenziali del database.
Un engine non disponibile o un controllo di integrità fallito fa fallire l'esecuzione.

L'alias nella root `pnpm test:docker` esegue lo stesso comando Xec. Usa
`pnpm test:docker --mssql` per includere il servizio sperimentale SQL Server 2022.
L'immagine richiede il supporto `linux/amd64`. Xec tenta di rimuovere il
progetto e i suoi volumi anche dopo un errore. Se la pulizia non riesce, usa il
nome del progetto stampato per ispezionare quell'esecuzione prima di rimuovere qualsiasi risorsa.

### Test a matrice CI/CD {#cicd-matrix-testing}

Il file `.github/workflows/ci.yml` di Kysera esegue il provisioning dei propri
servizi usa e getta. Applica le stesse fixture di PostgreSQL e MySQL ed esegue le
suite condivise in serie. SQL Server dispone di uno step sperimentale separato.

Per la CI applicativa, scegli un unico responsabile per i database di test. Usa
`xec test-docker` nel checkout di Kysera per un'esecuzione Compose usa e getta.
Quando il runner CI fornisce già i servizi, configura gli host e le porte di test
e abilita `TEST_POSTGRES=true` o `TEST_MYSQL=true` solo dopo il superamento dei
controlli di integrità. Punta la suite esclusivamente su database usa e getta.
Usa le [impostazioni del registro di progetto](/it/docs/getting-started#prerequisites)
e il lockfile bloccato. L'installazione pubblica non richiede alcun token.

## Considerazioni sulle migrazioni {#migration-considerations}

Usa il sistema di migrazioni di Kysera con SQL specifico per database quando necessario:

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

## Best practice {#best-practices}

1. **Usa sempre ORDER BY con la paginazione** - Obbligatorio per MSSQL, buona pratica per tutti i database

2. **Esegui i test sul database di destinazione** - Anche se Kysera astrae le differenze, testa sempre sul tipo di database usato in produzione

3. **Verifica la semantica delle colonne** rispetto al driver e al dialetto di destinazione, in particolare per gli ID generati e i campi temporali.

4. **Mappa i flag in modo esplicito** quando i driver espongono valori interi.

5. **Evita funzionalità specifiche del database nella logica principale** - Mantieni il codice specifico per dialetto nelle migrazioni

6. **Usa variabili d'ambiente** - Rendi configurabile la selezione del database

7. **Connection pooling** - Configura dimensioni del pool adeguate al tuo carico di lavoro

8. **Vincoli di chiave esterna** - Tieni presenti le limitazioni di MSSQL sulle eliminazioni a cascata

9. **Operazioni JSON** - Astrai dietro funzioni quando usi funzionalità JSON

10. **Fusi orari per data/ora** - Memorizza timestamp UTC ed esegui la conversione nello strato applicativo

## Passi successivi {#next-steps}

- [Guida alle migrazioni](/it/docs/guides/migrations) - Versionamento dello schema del database
- [Pattern Repository](/it/docs/api/repository) - Repository type-safe
- [Pattern DAL](/it/docs/api/dal) - Accesso ai dati funzionale
- [Plugin](/it/docs/plugins/overview) - Funzionalità cross-database

## Risorse {#resources}

- [Kysely Dialects Documentation](https://kysely.dev/docs/dialects)
- [PostgreSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [MySQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [SQLite Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [MSSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
