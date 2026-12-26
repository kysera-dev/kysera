---
title: "Konfiguracja wielu baz danych"
description: "Konfiguruj i uruchamiaj Kysera w dialektach PostgreSQL, MySQL, SQLite oraz SQL Server."
slug: "/pl/docs/guides/multi-database"
locale: "pl"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Konfiguracja wielu baz danych {#multi-database-configuration}

Kysera obsługuje wiele systemów baz danych dzięki systemowi dialektów Kysely. Ten przewodnik opisuje, jak konfigurować bazy PostgreSQL, MySQL, SQLite oraz MSSQL i jak z nimi pracować.

## Przegląd {#overview}

Wybierz razem dialekt, sterownik i typy tabel. Konstruktory zapytań współdzielą API między dialektami. Każda baza danych nadal decyduje, jakie klauzule SQL akceptuje oraz jak jej sterownik reprezentuje wartości.

- **PostgreSQL** obsługuje `RETURNING`, kolumny tożsamości (identity) oraz ukierunkowane `ON CONFLICT`.
- **MySQL** przy zapisach w repozytorium może ponownie pobrać rekord po kluczu głównym. [Helpery upsert](/pl/docs/api/repository#upsert-helpers) wymagają celu konfliktu, którego MySQL nie potrafi wyrazić.
- **SQLite** zazwyczaj przechowuje flagi jako liczby całkowite, a znaczniki czasu jako tekst. Sprawdź swoją wersję SQLite pod kątem obsługi `RETURNING`.
- **SQL Server** obsługuje `OUTPUT` i wymaga sortowania dla `OFFSET/FETCH`. Używaj konstruktora zapytań Kysely przy zapisach wymagających `OUTPUT`. Repozytorium nie generuje tej klauzuli.

## Konfiguracja połączenia z bazą danych {#database-connection-setup}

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

**Instalacja:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Opcje połączenia:**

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

**Instalacja:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Opcje połączenia:**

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

**Instalacja:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**Baza danych w pamięci:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Opcje połączenia:**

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

**Instalacja:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Kwestie specyficzne dla dialektów {#dialect-specific-considerations}

### Obsługa wartości logicznych {#boolean-handling}

Definicje tabel Kysely opisują to, co zwraca sterownik. Sama adnotacja TypeScript nie zamieni liczby całkowitej na wartość logiczną. Na przykład PostgreSQL zazwyczaj zwraca wartości logiczne, podczas gdy kolumny `TINYINT(1)` w SQLite i MySQL zazwyczaj zwracają liczby. Odrzucaj nieoczekiwane wartości na granicy mapowania.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Kolumny z autoinkrementacją {#auto-increment-columns}

Każda baza danych ma inną składnię automatycznie inkrementowanych kluczy głównych:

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

### Paginacja {#pagination}

MSSQL wymaga `ORDER BY` dla paginacji `OFFSET`/`FETCH`:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

W dialekcie SQL Server używaj bezpośrednio `offset()` i `fetch()`, gdy nie potrzebujesz łącznej liczby rekordów. Klauzula `ORDER BY` na unikalnym kluczu zapewnia deterministyczne strony.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Ograniczenia kluczy obcych {#foreign-key-constraints}

**Ograniczenie MSSQL:** Nie można mieć wielu ścieżek kaskadowych prowadzących do tej samej tabeli.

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

### Obsługa JSON {#json-support}

Wybierz wyrażenie odpowiednie dla swojej bazy danych. Poniższe przykłady zakładają kolumnę `metadata` z obiektem JSON. W konstruktorze wyrażeń Kysely przekazuj ścieżki JSON jako wartości, ponieważ zwykły ciąg znaków na liście argumentów funkcji oznacza odwołanie do kolumny.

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

### Obsługa daty i czasu {#datetime-handling}

Wybierz reprezentację pasującą do swojego sterownika. Na przykład sterownik PostgreSQL może zwracać obiekt JavaScript `Date`, podczas gdy `better-sqlite3` oczekuje obsługiwanych przez SQLite typów wiązań, takich jak tekst lub liczby. Podczas zapisywania znaczników czasu UTC jako tekstu stosuj spójny format ISO i parsuj go jawnie przy odczycie. Typ `timestamp` w SQL Server oznacza wersję wiersza. Dla wartości czasowych używaj `datetime2` lub `datetimeoffset`.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Narzędzia dialektów (@kysera/dialects) {#dialect-utilities-kyseradialects}

Pakiet `@kysera/dialects` grupuje operacje specyficzne dla dialektu za jednolitym interfejsem adaptera, dzięki czemu kod obsługujący wiele baz danych nie wymaga rozgałęzień dla poszczególnych silników:

```bash
pnpm add @kysera/dialects
```

### Adaptery {#adapters}

`getAdapter(dialect)` zwraca `DialectAdapter` z helperami introspekcji oraz formatowaniem uwzględniającym dialekt:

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

Adaptery PostgreSQL i MSSQL dodatkowo obsługują zarządzanie schematami:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### Adresy URL połączeń {#connection-urls}

Parsuj i buduj adresy URL połączeń bez ręcznej obsługi ciągów znaków dla każdego dialektu:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Rozpoznawanie błędów {#error-matchers}

Wykrywaj naruszenia ograniczeń bez zapamiętywania kodów błędów poszczególnych baz danych:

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

`isForeignKeyError` oraz `isNotNullError` mają tę samą sygnaturę `(error, dialect)`.

### Helpery schematów najemców {#tenant-schema-helpers}

Dla architektur ze schematem na najemcę (PostgreSQL/MSSQL):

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

Wszystkie helpery najemców przyjmują opcjonalny parametr `TenantSchemaConfig`, aby dostosować prefiks `tenant_`, np. `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Konfiguracja oparta na środowisku {#environment-based-configuration}

Utwórz elastyczną konfigurację bazy danych, która przełącza się na podstawie środowiska:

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

Wybierz jedną z poniższych grup dla swojego środowiska. Dane uwierzytelniające podaj lokalnie.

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

## Przykład repozytorium wielobazowego {#cross-database-repository-example}

Ten przykład wykorzystuje tabelę z poniższej migracji. Opiera się na domyślnych wartościach bazy danych przy wstawianiu oraz normalizuje flagę sterownika podczas odczytu rekordu. PostgreSQL używa parametru logicznego. MySQL i SQLite używają `1` dla flagi całkowitoliczbowej. W przypadku SQL Server użyj bezpośrednio konstruktora zapytań, gdy operacja wymaga `OUTPUT`.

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

## Testowanie na wielu bazach danych {#testing-across-databases}

### Konfiguracja testów {#test-configuration}

Używaj osobnej testowej bazy danych dla każdego dialektu. Zastosuj migracje przed otwarciem transakcji testowej. W Vitest uzyskuj dostęp do bazy danych wewnątrz testu lub po zakończeniu `beforeEach`. Odczyt zmiennej podczas rejestracji zestawu testów przechwytuje jej wartość przed konfiguracją.

### Przykład testu {#test-example}

Użyj [`testInTransaction`](/pl/docs/api/testing) do izolowanych operacji DML. Ten przykład zakłada, że testowa baza danych zawiera tabelę `users` z poniższej migracji. Helper wycofuje transakcję testową.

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

### Konfiguracja Dockera {#docker-setup}

W sklonowanym repozytorium Kysera zainstaluj zablokowaną przestrzeń roboczą i użyj lokalnego silnika Docker z wtyczką Compose. Wyświetl podgląd projektu bez łączenia się z Dockerem, a następnie uruchom zestaw testów.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec tworzy unikalny projekt Compose dla każdego uruchomienia. PostgreSQL i MySQL ładują `test/fixtures/database/postgres-init.sql` oraz `test/fixtures/database/mysql-init.sql` z pliku `docker-compose.test.yml`. Gdy obie usługi przejdą kontrole kondycji (health checks), Xec odczytuje dynamicznie przydzielone porty na `127.0.0.1` i uruchamia `pnpm run test:multi-db` sekwencyjnie. Używa ustawień testowych zamiast dziedziczenia poświadczeń bazy danych. Niedostępny silnik lub nieudana kontrola kondycji kończy uruchomienie błędem.

Główny alias `pnpm test:docker` wykonuje to samo polecenie Xec. Użyj `pnpm test:docker --mssql`, aby uwzględnić eksperymentalną usługę SQL Server 2022. Ten obraz wymaga obsługi `linux/amd64`. Xec próbuje usunąć projekt i jego wolumeny nawet po wystąpieniu błędu. Jeśli czyszczenie się nie powiedzie, użyj wyświetlonej nazwy projektu, aby sprawdzić to uruchomienie przed usunięciem jakichkolwiek zasobów.

### Testowanie macierzowe w CI/CD {#cicd-matrix-testing}

Plik `.github/workflows/ci.yml` w Kysera udostępnia własne jednorazowe usługi. Stosuje te same fikstury PostgreSQL i MySQL i uruchamia współdzielone zestawy testów sekwencyjnie. SQL Server ma osobny krok eksperymentalny.

W CI/CD aplikacji wybierz jednego właściciela testowych baz danych. Użyj `xec test-docker` w repozytorium Kysera do jednorazowego uruchomienia Compose. Gdy runner CI dostarcza już usługi, skonfiguruj testowe hosty i porty oraz włącz `TEST_POSTGRES=true` lub `TEST_MYSQL=true` dopiero po przejściu kontroli kondycji. Kieruj zestaw testów wyłącznie do jednorazowych baz danych. Użyj [ustawień rejestru projektu](/pl/docs/getting-started#prerequisites) oraz zamrożonego pliku blokady (frozen lockfile). Publiczna instalacja nie wymaga tokenu.

## Kwestie związane z migracjami {#migration-considerations}

W razie potrzeby używaj systemu migracji Kysera z kodem SQL specyficznym dla bazy danych:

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

## Dobre praktyki {#best-practices}

1. **Zawsze używaj ORDER BY przy paginacji** - wymagane dla MSSQL, dobra praktyka dla wszystkich baz danych

2. **Testuj na docelowej bazie danych** - mimo że Kysera abstrahuje różnice, zawsze testuj na produkcyjnym typie bazy danych

3. **Sprawdzaj semantykę kolumn** względem docelowego sterownika i dialektu, zwłaszcza generowanych identyfikatorów oraz pól czasowych.

4. **Mapuj flagi jawnie**, gdy sterowniki zwracają wartości całkowitoliczbowe.

5. **Unikaj funkcji specyficznych dla bazy danych w logice głównej** - kod zależny od dialektu trzymaj w migracjach

6. **Używaj zmiennych środowiskowych** - spraw, aby wybór bazy danych był konfigurowalny

7. **Pule połączeń** - konfiguruj odpowiednie rozmiary puli dla swojego obciążenia

8. **Ograniczenia kluczy obcych** - pamiętaj o ograniczeniach kaskadowego usuwania/aktualizacji w MSSQL

9. **Operacje JSON** - wyizoluj je za funkcjami, gdy korzystasz z możliwości JSON

10. **Strefy daty i czasu** - przechowuj znaczniki czasu w UTC, konwertuj je w warstwie aplikacji

## Następne kroki {#next-steps}

- [Przewodnik po migracjach](/pl/docs/guides/migrations) - Wersjonowanie schematu bazy danych
- [Wzorzec Repository](/pl/docs/api/repository) - Bezpieczne typowo repozytoria
- [Wzorzec DAL](/pl/docs/api/dal) - Funkcyjny dostęp do danych
- [Wtyczki](/pl/docs/plugins/overview) - Funkcje działające na wielu bazach danych

## Zasoby {#resources}

- [Dokumentacja dialektów Kysely](https://kysely.dev/docs/dialects)
- [Dialekt PostgreSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [Dialekt MySQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [Dialekt SQLite](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [Dialekt MSSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
