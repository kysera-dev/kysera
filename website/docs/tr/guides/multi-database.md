---
title: "Çoklu Veritabanı Yapılandırması"
description: "Kysera'yı PostgreSQL, MySQL, SQLite ve SQL Server diyalektleri genelinde yapılandırın ve çalıştırın."
slug: "/tr/docs/guides/multi-database"
locale: "tr"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Çoklu Veritabanı Yapılandırması {#multi-database-configuration}

Kysera, Kysely'nin diyalekt sistemi aracılığıyla birden fazla veritabanı sistemini destekler. Bu rehber; PostgreSQL, MySQL, SQLite ve MSSQL ile nasıl yapılandırma yapacağınızı ve çalışacağınızı ele alır.

## Genel Bakış {#overview}

Diyalekti, sürücüyü ve tablo tiplerini birlikte seçin. Sorgu oluşturucular diyalektler arasında ortak bir API paylaşır. Hangi SQL ifadelerinin kabul edileceğini ve sürücünün değerleri nasıl temsil edeceğini ise yine her veritabanının kendisi belirler.

- **PostgreSQL**, `RETURNING`, identity sütunları ve hedeflenmiş `ON CONFLICT` ifadelerini destekler.
- **MySQL** repository yazma işlemleri, bir kaydı birincil anahtara göre yeniden getirebilir. [Upsert yardımcıları](/tr/docs/api/repository#upsert-helpers), MySQL'in ifade edemediği bir çakışma hedefi gerektirir.
- **SQLite** genellikle bayrakları (flag) tam sayı, zaman damgalarını ise metin olarak saklar. `RETURNING` desteği için SQLite sürümünüzü kontrol edin.
- **SQL Server**, `OUTPUT` ifadesini destekler ve `OFFSET/FETCH` için sıralama gerektirir. `OUTPUT` gerektiren yazma işlemlerinde Kysely sorgu oluşturucuyu kullanın; repository bu ifadeyi üretmez.

## Veritabanı Bağlantı Kurulumu {#database-connection-setup}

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

**Kurulum:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Bağlantı seçenekleri:**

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

**Kurulum:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Bağlantı seçenekleri:**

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

**Kurulum:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**Bellek içi veritabanı:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Bağlantı seçenekleri:**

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

**Kurulum:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Diyalekte Özgü Dikkat Edilecek Noktalar {#dialect-specific-considerations}

### Boolean Değerlerin İşlenmesi {#boolean-handling}

Kysely'nin tablo tanımları, sürücünün ne döndürdüğünü açıklar. Tek başına bir TypeScript tip bildirimi bir tam sayıyı boolean'a dönüştüremez. Örneğin PostgreSQL genellikle boolean döndürürken, SQLite ve MySQL `TINYINT(1)` sütunları yaygın olarak sayı döndürür. Eşleme sınırında beklenmeyen değerleri reddedin.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Otomatik Artan Sütunlar {#auto-increment-columns}

Her veritabanı, otomatik artan birincil anahtarlar için farklı sözdizimine sahiptir:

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

### Sayfalama {#pagination}

MSSQL, `OFFSET`/`FETCH` sayfalaması için `ORDER BY` gerektirir:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

SQL Server diyalektinde, toplam sayıya ihtiyacınız olmadığında doğrudan `offset()` ve `fetch()` kullanın. Benzersiz bir anahtar üzerinde `ORDER BY` kullanmak sayfaların deterministik kalmasını sağlar.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Yabancı Anahtar Kısıtlamaları {#foreign-key-constraints}

**MSSQL sınırlaması:** Aynı tabloya giden birden fazla basamaklı (cascade) yol bulunamaz.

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

### JSON Desteği {#json-support}

Veritabanınız için uygun ifadeyi seçin. Bu örnekler, içinde JSON nesnesi bulunan bir `metadata` sütunu olduğunu varsayar. Kysely'nin ifade oluşturucusunda JSON yollarını değer olarak geçirin; çünkü fonksiyon argüman listesindeki düz bir string, sütun referansı anlamına gelir.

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

### Tarih/Saat İşleme {#datetime-handling}

Sürücünüzle eşleşen bir gösterim seçin. Örneğin bir PostgreSQL sürücüsü JavaScript `Date` nesnesi döndürebilirken, `better-sqlite3` metin veya sayı gibi desteklenen SQLite bağlama tiplerini bekler. UTC zaman damgalarını metin olarak saklarken tutarlı bir ISO biçiminde yazın ve okuma sırasında açıkça ayrıştırın. SQL Server'daki `timestamp` bir satır sürümüdür; zaman değerleri için `datetime2` veya `datetimeoffset` kullanın.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Diyalekt Yardımcıları (@kysera/dialects) {#dialect-utilities-kyseradialects}

`@kysera/dialects` paketi, diyalekte özgü işlemleri birleşik bir adaptör arayüzünün arkasında toplar; böylece çoklu veritabanı kodunun veritabanına göre dallanmasına gerek kalmaz:

```bash
pnpm add @kysera/dialects
```

### Adaptörler {#adapters}

`getAdapter(dialect)`, iç gözlem (introspection) yardımcılarını ve diyalekte duyarlı biçimlendirmeyi içeren bir `DialectAdapter` döndürür:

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

PostgreSQL ve MSSQL adaptörleri ek olarak şema yönetimini de destekler:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### Bağlantı URL'leri {#connection-urls}

Diyalekte özel string işlemleri yazmadan bağlantı URL'lerini ayrıştırın ve oluşturun:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Hata Eşleştiriciler {#error-matchers}

Veritabanına özgü hata kodlarını ezberlemeden kısıtlama ihlallerini tespit edin:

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

`isForeignKeyError` ve `isNotNullError` aynı `(error, dialect)` imzasını izler.

### Kiracı Şeması Yardımcıları {#tenant-schema-helpers}

Kiracı başına şema (schema-per-tenant) mimarileri için (PostgreSQL/MSSQL):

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

Tüm kiracı yardımcıları, `tenant_` ön ekini özelleştirmek için isteğe bağlı bir `TenantSchemaConfig` kabul eder; ör. `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Ortam Tabanlı Yapılandırma {#environment-based-configuration}

Ortama göre geçiş yapan esnek bir veritabanı yapılandırması oluşturun:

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

Ortamınız için aşağıdaki gruplardan birini seçin. Kimlik bilgilerini yerel olarak sağlayın.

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

## Veritabanları Arası Repository Örneği {#cross-database-repository-example}

Bu örnek, aşağıdaki migrasyondaki tabloyu kullanır. Ekleme işlemlerinde veritabanı varsayılanlarına dayanır ve bir kayıt okunurken sürücünün bayrak değerini normalize eder. PostgreSQL boolean parametresi kullanır. MySQL ve SQLite ise tam sayı bayrağı için `1` kullanır. SQL Server için işlemin `OUTPUT` gerektirdiği durumlarda doğrudan sorgu oluşturucuyu kullanın.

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

## Veritabanları Arasında Test Etme {#testing-across-databases}

### Test Yapılandırması {#test-configuration}

Her diyalekt için ayrı bir test veritabanı kullanın. Bir test işlemi (transaction) açmadan önce migrasyonları uygulayın. Vitest içinde veritabanına bir testin içinden veya `beforeEach` tamamlandıktan sonra erişin. Paket (suite) kaydı sırasında bir değişkeni okumak, kurulumdan önceki değerini yakalar.

### Test Örneği {#test-example}

Yalıtılmış DML için [`testInTransaction`](/tr/docs/api/testing) kullanın. Bu örnek, test veritabanında aşağıdaki migrasyondan gelen `users` tablosunun bulunduğunu varsayar. Yardımcı, test işlemini geri alır (rollback).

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

### Docker Kurulumu {#docker-setup}

Kysera deposunun (checkout) kökünden kilitli çalışma alanını kurun ve Compose eklentisine sahip yerel bir Docker motoru kullanın. Docker'a bağlanmadan projeyi önizleyin, ardından test paketini çalıştırın.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec her çalıştırma için benzersiz bir Compose projesi oluşturur. PostgreSQL ve MySQL, `docker-compose.test.yml` dosyasından `test/fixtures/database/postgres-init.sql` ve `test/fixtures/database/mysql-init.sql` dosyalarını yükler. Her iki servis de sağlık kontrollerini (health check) geçtikten sonra Xec, `127.0.0.1` üzerinde dinamik olarak atanan portları okur ve `pnpm run test:multi-db` komutunu seri olarak çalıştırır. Veritabanı kimlik bilgilerini devralmak yerine test ayarlarını kullanır. Kullanılamayan bir motor veya başarısız bir sağlık kontrolü çalıştırmayı başarısız kılar.

Kök dizindeki `pnpm test:docker` takma adı da aynı Xec komutunu çalıştırır. Deneysel SQL Server 2022 servisini dahil etmek için `pnpm test:docker --mssql` kullanın. Bu imaj `linux/amd64` desteği gerektirir. Xec bir hata sonrasında bile projeyi ve birimlerini (volume) kaldırmayı dener. Temizlik başarısız olursa, herhangi bir kaynağı kaldırmadan önce ilgili çalıştırmayı incelemek için ekrana yazdırılan proje adını kullanın.

### CI/CD Matris Testi {#cicd-matrix-testing}

Kysera'nın `.github/workflows/ci.yml` dosyası kendi tek kullanımlık servislerini hazırlar. Aynı PostgreSQL ve MySQL fikstürlerini uygular ve paylaşılan test paketlerini seri olarak çalıştırır. SQL Server için ayrı bir deneysel adım vardır.

Uygulama CI'ı için test veritabanlarının tek bir sahibini belirleyin. Tek kullanımlık bir Compose çalıştırması için Kysera deposu içinde `xec test-docker` kullanın. CI çalıştırıcısı servisleri zaten sağlıyorsa, test sunucularını ve portlarını yapılandırın ve yalnızca sağlık kontrolleri geçtikten sonra `TEST_POSTGRES=true` veya `TEST_MYSQL=true` değişkenlerini etkinleştirin. Test paketini yalnızca tek kullanımlık veritabanlarına yönlendirin. [Proje kayıt defteri ayarlarını](/tr/docs/getting-started#prerequisites) ve dondurulmuş kilit dosyasını (frozen lockfile) kullanın. Herkese açık kurulum için token gerekmez.

## Migrasyonla İlgili Dikkat Edilecek Noktalar {#migration-considerations}

Gerektiğinde veritabanına özgü SQL ile Kysera'nın migrasyon sistemini kullanın:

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

## En İyi Uygulamalar {#best-practices}

1. **Sayfalamada her zaman ORDER BY kullanın** - MSSQL için zorunludur, tüm veritabanları için iyi bir uygulamadır

2. **Hedef veritabanında test edin** - Kysera farkları soyutlasa da, her zaman üretimdeki veritabanı türünüz üzerinde test yapın

3. **Sütun semantiğini kontrol edin** - Özellikle üretilen ID'ler ve zamansal alanlar için hedef sürücü ve diyalekt ile uyumluluğu doğrulayın.

4. **Bayrakları açıkça eşleyin** - Sürücüler tam sayı değerler döndürdüğünde açık dönüştürme yapın.

5. **Çekirdek mantıkta veritabanına özgü özelliklerden kaçının** - Diyalekte özgü kodu migrasyonlarda tutun

6. **Ortam değişkenlerini kullanın** - Veritabanı seçimini yapılandırılabilir hale getirin

7. **Bağlantı havuzlama (connection pooling)** - İş yükünüze uygun havuz boyutları yapılandırın

8. **Yabancı anahtar kısıtlamaları** - MSSQL'in basamaklı silme/güncelleme (cascade) sınırlamalarının farkında olun

9. **JSON işlemleri** - JSON özelliklerini kullanırken bunları fonksiyonların arkasında soyutlayın

10. **Tarih/saat dilimleri** - Zaman damgalarını UTC olarak saklayın, uygulama katmanında dönüştürün

## Sonraki Adımlar {#next-steps}

- [Migrasyonlar Rehberi](/tr/docs/guides/migrations) - Veritabanı şema sürümleme
- [Repository Deseni](/tr/docs/api/repository) - Tip güvenli repository'ler
- [DAL Deseni](/tr/docs/api/dal) - Fonksiyonel veri erişimi
- [Eklentiler](/tr/docs/plugins/overview) - Veritabanları arası özellikler

## Kaynaklar {#resources}

- [Kysely Diyalektleri Dokümantasyonu](https://kysely.dev/docs/dialects)
- [PostgreSQL Diyalekti](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [MySQL Diyalekti](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [SQLite Diyalekti](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [MSSQL Diyalekti](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
