---
title: "Настройка работы с несколькими базами данных"
description: "Настройка и эксплуатация Kysera для диалектов PostgreSQL, MySQL, SQLite и SQL Server."
slug: "/ru/docs/guides/multi-database"
locale: "ru"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Настройка работы с несколькими базами данных {#multi-database-configuration}

Kysera поддерживает множество систем баз данных через систему диалектов Kysely. В этом руководстве описано, как настраивать и использовать PostgreSQL, MySQL, SQLite и MSSQL.

## Обзор {#overview}

Выбирайте диалект, драйвер и типы таблиц согласованно. Конструкторы запросов предоставляют общий API для всех диалектов. Однако каждая база данных сама определяет, какие конструкции SQL она принимает и как её драйвер представляет значения.

- **PostgreSQL** поддерживает `RETURNING`, столбцы идентификации (identity columns) и таргетированный `ON CONFLICT`.
- **MySQL** при записи через репозиторий может повторно запрашивать запись по первичному ключу. [Вспомогательные методы upsert](/ru/docs/api/repository#upsert-helpers) требуют указания цели конфликта (conflict target), которую MySQL не может выразить.
- **SQLite** обычно хранит флаги в виде целых чисел, а временные метки — в виде текста. Проверьте вашу версию SQLite на поддержку `RETURNING`.
- **SQL Server** поддерживает `OUTPUT` и требует сортировки для `OFFSET/FETCH`. Используйте конструктор запросов Kysely для операций записи, которым требуется `OUTPUT`. Репозиторий не генерирует эту конструкцию.

## Настройка подключения к базе данных {#database-connection-setup}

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

**Установка:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Параметры подключения:**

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

**Установка:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Параметры подключения:**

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

**Установка:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**База данных в памяти:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Параметры подключения:**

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

**Установка:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Особенности отдельных диалектов {#dialect-specific-considerations}

### Работа с логическими значениями {#boolean-handling}

Определения таблиц в Kysely описывают то, что возвращает драйвер. Одна лишь аннотация TypeScript не может преобразовать целое число в логическое значение. Например, PostgreSQL обычно возвращает булевы значения, тогда как SQLite и столбцы `TINYINT(1)` в MySQL часто возвращают числа. Отклоняйте неожиданные значения на границе маппинга.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Автоинкрементные столбцы {#auto-increment-columns}

Каждая база данных имеет свой синтаксис для автоинкрементных первичных ключей:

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

### Пагинация {#pagination}

MSSQL требует `ORDER BY` для пагинации с помощью `OFFSET`/`FETCH`:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

В диалекте SQL Server используйте `offset()` и `fetch()` напрямую, если вам не нужно общее количество записей. Указание `ORDER BY` по уникальному ключу гарантирует детерминированность страниц.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Ограничения внешнего ключа {#foreign-key-constraints}

**Ограничение MSSQL:** невозможно иметь несколько каскадных путей к одной и той же таблице.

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

### Поддержка JSON {#json-support}

Выбирайте выражение, соответствующее вашей базе данных. В этих примерах предполагается наличие столбца `metadata` с JSON-объектом. В конструкторе выражений Kysely передавайте JSON-пути как значения, так как обычная строка в списке аргументов функции обозначает ссылку на столбец.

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

### Работа с датой и временем {#datetime-handling}

Выбирайте представление, соответствующее вашему драйверу. Например, драйвер PostgreSQL может возвращать объект JavaScript `Date`, тогда как `better-sqlite3` ожидает поддерживаемые типы привязки SQLite, такие как текст или числа. При хранении временных меток UTC в виде текста записывайте их в едином формате ISO и явно разбирайте при чтении. Тип `timestamp` в SQL Server представляет собой версию строки. Используйте `datetime2` или `datetimeoffset` для значений времени.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Утилиты для диалектов (@kysera/dialects) {#dialect-utilities-kyseradialects}

Пакет `@kysera/dialects` объединяет специфичные для диалектов операции за единым интерфейсом адаптера, благодаря чему код для нескольких баз данных не требует ветвления по типу БД:

```bash
pnpm add @kysera/dialects
```

### Адаптеры {#adapters}

`getAdapter(dialect)` возвращает объект `DialectAdapter` со вспомогательными функциями интроспекции и форматированием с учётом диалекта:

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

Адаптеры PostgreSQL и MSSQL дополнительно поддерживают управление схемами:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### URL-адреса подключения {#connection-urls}

Разбирайте и формируйте URL-адреса подключения без строковой обработки для каждого отдельного диалекта:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Обработчики ошибок {#error-matchers}

Определяйте нарушения ограничений без запоминания кодов ошибок конкретных баз данных:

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

Функции `isForeignKeyError` и `isNotNullError` имеют такую же сигнатуру `(error, dialect)`.

### Вспомогательные функции для схем тенантов {#tenant-schema-helpers}

Для архитектур с отдельной схемой на тенанта (PostgreSQL/MSSQL):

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

Все вспомогательные функции для тенантов принимают необязательный параметр `TenantSchemaConfig` для настройки префикса `tenant_`, например `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Конфигурация на основе окружения {#environment-based-configuration}

Создайте гибкую конфигурацию базы данных, которая переключается в зависимости от окружения:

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

Выберите одну из следующих групп настроек для вашего окружения. Учётные данные передавайте локально.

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

## Пример кросс-СУБД репозитория {#cross-database-repository-example}

Этот пример использует таблицу из приведённой ниже миграции. Он полагается на значения по умолчанию в базе данных при вставке и нормализует флаг от драйвера при чтении записи. PostgreSQL использует булев параметр. MySQL и SQLite используют `1` для целочисленного флага. В случае SQL Server используйте конструктор запросов напрямую, если операции требуется `OUTPUT`.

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

## Тестирование в разных базах данных {#testing-across-databases}

### Конфигурация тестов {#test-configuration}

Используйте отдельную тестовую базу данных для каждого диалекта. Применяйте миграции до открытия тестовой транзакции. В Vitest обращайтесь к базе данных внутри теста или после завершения `beforeEach`. Чтение переменной на этапе регистрации набора тестов захватывает её значение до инициализации.

### Пример теста {#test-example}

Используйте [`testInTransaction`](/ru/docs/api/testing) для изолированных DML-операций. В этом примере предполагается, что в тестовой базе данных есть таблица `users` из приведённой ниже миграции. Вспомогательная функция откатывает тестовую транзакцию.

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

### Настройка Docker {#docker-setup}

В рабочей копии Kysera установите зависимости с зафиксированными версиями и используйте локальный движок Docker с плагином Compose. Выполните предварительный просмотр проекта без обращения к Docker, затем запустите набор тестов.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec создаёт уникальный проект Compose для каждого запуска. PostgreSQL и MySQL загружают `test/fixtures/database/postgres-init.sql` и `test/fixtures/database/mysql-init.sql` из `docker-compose.test.yml`. После того как оба сервиса пройдут проверки работоспособности (health checks), Xec считывает динамически назначенные порты на `127.0.0.1` и последовательно запускает `pnpm run test:multi-db`. Он использует тестовые настройки вместо наследования учётных данных базы данных. Недоступный движок или проваленная проверка работоспособности приводят к ошибке запуска.

Корневой псевдоним `pnpm test:docker` выполняет ту же команду Xec. Используйте `pnpm test:docker --mssql`, чтобы включить экспериментальный сервис SQL Server 2022. Для образа требуется поддержка `linux/amd64`. Xec пытается удалить проект и его тома даже после сбоя. Если очистка не удалась, используйте выведенное имя проекта для инспекции этого запуска перед удалением ресурсов.

### Матричное тестирование в CI/CD {#cicd-matrix-testing}

Конфигурация `.github/workflows/ci.yml` в Kysera самостоятельно разворачивает одноразовые сервисы. Она применяет те же фикстуры PostgreSQL и MySQL и последовательно запускает общие наборы тестов. Для SQL Server предусмотрен отдельный экспериментальный шаг.

Для CI вашего приложения выберите одного владельца тестовых баз данных. Используйте `xec test-docker` в рабочей копии Kysera для одноразового запуска Compose. Если CI-раннер уже предоставляет сервисы, настройте хосты и порты для тестов и включайте `TEST_POSTGRES=true` или `TEST_MYSQL=true` только после прохождения проверок работоспособности. Направляйте набор тестов исключительно на одноразовые базы данных. Используйте [настройки реестра проекта](/ru/docs/getting-started#prerequisites) и замороженный lock-файл. Публичная установка не требует токена.

## Особенности миграций {#migration-considerations}

При необходимости используйте систему миграций Kysera со специфичным для базы данных SQL:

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

## Лучшие практики {#best-practices}

1. **Всегда используйте ORDER BY при пагинации** — это обязательно для MSSQL и является хорошей практикой для всех баз данных

2. **Тестируйте на целевой базе данных** — хотя Kysera абстрагирует различия, всегда проверяйте работу на том типе базы данных, который используется в продакшене

3. **Проверяйте семантику столбцов** в контексте целевого драйвера и диалекта, особенно для генерируемых идентификаторов и временных полей.

4. **Преобразуйте флаги явно**, если драйверы возвращают целочисленные значения.

5. **Избегайте специфичных для конкретной БД возможностей в основной логике** — держите код, зависящий от диалекта, в миграциях

6. **Используйте переменные окружения** — сделайте выбор базы данных настраиваемым

7. **Пулинг подключений** — настраивайте подходящие размеры пула под вашу нагрузку

8. **Ограничения внешнего ключа** — учитывайте ограничения каскадного удаления в MSSQL

9. **Операции с JSON** — абстрагируйте их за функциями при использовании JSON-возможностей

10. **Часовые пояса даты/времени** — храните временные метки в UTC и преобразуйте их на уровне приложения

## Следующие шаги {#next-steps}

- [Руководство по миграциям](/ru/docs/guides/migrations) — версионирование схемы базы данных
- [Паттерн Repository](/ru/docs/api/repository) — типобезопасные репозитории
- [Паттерн DAL](/ru/docs/api/dal) — функциональный доступ к данным
- [Плагины](/ru/docs/plugins/overview) — кросс-СУБД возможности

## Ресурсы {#resources}

- [Документация по диалектам Kysely](https://kysely.dev/docs/dialects)
- [Диалект PostgreSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [Диалект MySQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [Диалект SQLite](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [Диалект MSSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
