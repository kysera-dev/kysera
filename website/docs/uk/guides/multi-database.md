---
title: "Налаштування кількох баз даних"
description: "Налаштування та робота з Kysera для діалектів PostgreSQL, MySQL, SQLite та SQL Server."
slug: "/uk/docs/guides/multi-database"
locale: "uk"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Налаштування кількох баз даних {#multi-database-configuration}

Kysera підтримує роботу з кількома системами керування базами даних через систему діалектів Kysely. У цьому посібнику описано, як налаштувати та використовувати PostgreSQL, MySQL, SQLite та MSSQL.

## Огляд {#overview}

Обирайте діалект, драйвер і типи таблиць узгоджено. Конструктори запитів мають спільний API для всіх діалектів, проте кожна база даних сама визначає, які SQL-конструкції вона приймає та як її драйвер представляє значення.

- **PostgreSQL** підтримує `RETURNING`, стовпці ідентичності (`identity columns`) і таргетований `ON CONFLICT`.
- Записи через репозиторій у **MySQL** можуть повторно отримувати запис за первинним ключем. [Хелпери upsert](/uk/docs/api/repository#upsert-helpers) вимагають ціль конфлікту, яку MySQL не може виразити.
- **SQLite** зазвичай зберігає прапорці як цілі числа, а мітки часу — як текст. Перевірте свою версію SQLite щодо підтримки `RETURNING`.
- **SQL Server** підтримує `OUTPUT` і вимагає сортування для `OFFSET/FETCH`. Використовуйте конструктор запитів Kysely для операцій запису, де потрібен `OUTPUT`. Репозиторій не генерує цю конструкцію.

## Налаштування підключення до бази даних {#database-connection-setup}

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

**Встановлення:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Параметри підключення:**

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

**Встановлення:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Параметри підключення:**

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

**Встановлення:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**База даних у пам'яті:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Параметри підключення:**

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

**Встановлення:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Особливості окремих діалектів {#dialect-specific-considerations}

### Робота з булевими значеннями {#boolean-handling}

Визначення таблиць у Kysely описують те, що повертає драйвер. Сама по собі анотація TypeScript не може перетворити ціле число на булеве значення. Наприклад, PostgreSQL зазвичай повертає булеві значення, тоді як стовпці `TINYINT(1)` у SQLite та MySQL часто повертають числа. Відхиляйте неочікувані значення на межі мапінгу.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Стовпці з автоінкрементом {#auto-increment-columns}

Кожна база даних має власний синтаксис для первинних ключів з автоінкрементом:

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

### Пагінація {#pagination}

MSSQL вимагає `ORDER BY` для пагінації через `OFFSET`/`FETCH`:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

У діалекті SQL Server використовуйте `offset()` і `fetch()` безпосередньо, коли загальна кількість записів не потрібна. `ORDER BY` за унікальним ключем забезпечує детермінований порядок сторінок.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Обмеження зовнішніх ключів {#foreign-key-constraints}

**Обмеження MSSQL:** неможливо мати кілька каскадних шляхів до тієї самої таблиці.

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

### Підтримка JSON {#json-support}

Обирайте вираз відповідно до вашої бази даних. Ці приклади припускають наявність стовпця `metadata` із JSON-об'єктом. У конструкторі виразів Kysely передавайте JSON-шляхи як значення, оскільки звичайний рядок у списку аргументів функції означає посилання на стовпець.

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

### Робота з датою та часом {#datetime-handling}

Обирайте представлення, яке відповідає вашому драйверу. Наприклад, драйвер PostgreSQL може повертати JavaScript-об'єкт `Date`, тоді як `better-sqlite3` очікує підтримувані типи прив'язки SQLite, такі як текст або числа. Зберігаючи UTC-мітки часу у вигляді тексту, записуйте їх у послідовному форматі ISO та явно парсіть під час читання. Тип `timestamp` у SQL Server — це версія рядка; для значень часу використовуйте `datetime2` або `datetimeoffset`.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Утиліти діалектів (@kysera/dialects) {#dialect-utilities-kyseradialects}

Пакет `@kysera/dialects` об'єднує операції, специфічні для окремих діалектів, за єдиним інтерфейсом адаптера, тож багатодіалектний код не потребує окремих розгалужень під кожну базу даних:

```bash
pnpm add @kysera/dialects
```

### Адаптери {#adapters}

`getAdapter(dialect)` повертає `DialectAdapter` із хелперами інтроспекції та форматуванням, що враховує діалект:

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

Адаптери PostgreSQL та MSSQL додатково підтримують керування схемами:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### URL-адреси підключення {#connection-urls}

Розбирайте та формуйте URL-адреси підключення без ручної обробки рядків для кожного діалекту:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Зіставлення помилок {#error-matchers}

Виявляйте порушення обмежень без запам'ятовування кодів помилок кожної бази даних:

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

`isForeignKeyError` і `isNotNullError` мають таку саму сигнатуру `(error, dialect)`.

### Хелпери схем орендарів {#tenant-schema-helpers}

Для архітектур зі схемою на кожного орендаря (PostgreSQL/MSSQL):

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

Усі хелпери орендарів приймають необов'язковий параметр `TenantSchemaConfig` для налаштування префікса `tenant_`, наприклад `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Конфігурація на основі середовища {#environment-based-configuration}

Створіть гнучку конфігурацію бази даних, яка перемикається залежно від середовища:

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

Оберіть одну з наведених нижче груп для вашого середовища. Облікові дані задавайте локально.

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

## Приклад крос-платформного репозиторію {#cross-database-repository-example}

Цей приклад використовує таблицю з наведеної нижче міграції. Він покладається на значення бази даних за замовчуванням для операцій вставки та нормалізує прапорець драйвера під час читання запису. PostgreSQL використовує булевий параметр. MySQL і SQLite використовують `1` для цілочисельного прапорця. Для SQL Server використовуйте конструктор запитів безпосередньо, коли операції потрібен `OUTPUT`.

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

## Тестування на різних базах даних {#testing-across-databases}

### Налаштування тестів {#test-configuration}

Використовуйте окрему тестову базу даних для кожного діалекту. Застосуйте міграції перед відкриттям тестової транзакції. У Vitest звертайтеся до бази даних усередині тесту або після завершення `beforeEach`. Читання змінної під час реєстрації набору тестів захопить її значення ще до виконання налаштування.

### Приклад тесту {#test-example}

Використовуйте [`testInTransaction`](/uk/docs/api/testing) для ізольованих DML-операцій. Цей приклад припускає, що тестова база даних містить таблицю `users` із наведеної нижче міграції. Хелпер відкочує тестову транзакцію.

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

### Налаштування Docker {#docker-setup}

У клонованому репозиторії Kysera встановіть залежності робочого простору з lock-файлу та використовуйте локальний рушій Docker із плагіном Compose. Перегляньте проєкт без звернення до Docker, а потім запустіть набір тестів.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec створює унікальний проєкт Compose для кожного запуску. PostgreSQL і MySQL
завантажують `test/fixtures/database/postgres-init.sql` та
`test/fixtures/database/mysql-init.sql` із `docker-compose.test.yml`.
Після того як обидва сервіси пройдуть перевірку стану (health checks), Xec зчитує динамічно
призначені порти на `127.0.0.1` і послідовно запускає `pnpm run test:multi-db`.
Він використовує тестові налаштування замість успадкування облікових даних бази даних.
Недоступний рушій або провалена перевірка стану призведуть до помилки запуску.

Кореневий псевдонім `pnpm test:docker` запускає ту саму команду Xec. Використовуйте
`pnpm test:docker --mssql`, щоб увімкнути експериментальний сервіс SQL Server 2022.
Образ вимагає підтримки `linux/amd64`. Xec намагається видалити
проєкт і його томи навіть після збою. Якщо очищення не вдалося, скористайтеся
виведеним іменем проєкту, щоб перевірити цей запуск перед видаленням будь-яких ресурсів.

### Матричне тестування в CI/CD {#cicd-matrix-testing}

Файл `.github/workflows/ci.yml` у Kysera розгортає власні одноразові
сервіси. Він застосовує ті самі фікстури PostgreSQL і MySQL і послідовно запускає
спільні набори тестів. Для SQL Server передбачено окремий експериментальний крок.

Для CI вашого застосунку визначте одного власника тестових баз даних. Використовуйте
`xec test-docker` у робочій копії Kysera для одноразового запуску через Compose.
Якщо CI-раннер уже надає сервіси, налаштуйте тестові хости
та порти й увімкніть `TEST_POSTGRES=true` або `TEST_MYSQL=true` лише після
проходження перевірок стану. Спрямовуйте набір тестів виключно на одноразові бази даних.
Використовуйте [налаштування реєстру проєкту](/uk/docs/getting-started#prerequisites)
та зафіксований lock-файл. Публічне встановлення не потребує токена.

## Міркування щодо міграцій {#migration-considerations}

За потреби використовуйте систему міграцій Kysera із SQL, специфічним для конкретної бази даних:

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

## Найкращі практики {#best-practices}

1. **Завжди використовуйте ORDER BY для пагінації** — обов'язково для MSSQL і корисна практика для всіх баз даних

2. **Тестуйте на цільовій базі даних** — хоча Kysera абстрагує відмінності, завжди перевіряйте роботу на тому типі БД, який використовується у продакшені

3. **Перевіряйте семантику стовпців** відповідно до цільового драйвера та діалекту, особливо для згенерованих ID і часових полів.

4. **Явно мапте прапорці**, коли драйвери повертають цілочисельні значення.

5. **Уникайте функцій конкретної БД у базовій логіці** — тримайте код, специфічний для діалекту, у міграціях

6. **Використовуйте змінні середовища** — робіть вибір бази даних конфігурованим

7. **Пулінг з'єднань** — налаштовуйте відповідний розмір пулу під ваше навантаження

8. **Обмеження зовнішніх ключів** — враховуйте обмеження каскадування в MSSQL

9. **Операції з JSON** — абстрагуйте JSON-функціональність за окремими функціями

10. **Часові пояси та дати** — зберігайте мітки часу в UTC, а конвертуйте на рівні застосунку

## Наступні кроки {#next-steps}

- [Посібник з міграцій](/uk/docs/guides/migrations) — версіонування схеми бази даних
- [Патерн репозиторію](/uk/docs/api/repository) — типобезпечні репозиторії
- [Патерн DAL](/uk/docs/api/dal) — функціональний доступ до даних
- [Плагіни](/uk/docs/plugins/overview) — крос-платформні можливості

## Ресурси {#resources}

- [Документація діалектів Kysely](https://kysely.dev/docs/dialects)
- [Діалект PostgreSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [Діалект MySQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [Діалект SQLite](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [Діалект MSSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
