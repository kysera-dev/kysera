---
title: "マルチデータベース設定"
description: "PostgreSQL、MySQL、SQLite、および SQL Server 方言にわたって Kysera を設定・運用します。"
slug: "/ja/docs/guides/multi-database"
locale: "ja"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# マルチデータベース設定 {#multi-database-configuration}

Kysera は Kysely の方言（dialect）システムを通じて複数のデータベースシステムをサポートしています。このガイドでは、PostgreSQL、MySQL、SQLite、および MSSQL の設定方法と運用方法について説明します。

## 概要 {#overview}

方言、ドライバー、テーブル型をセットで選択します。クエリビルダーは方言をまたいで共通の API を提供しますが、どの SQL 句を受け入れるか、またドライバーが値をどのように表現するかは各データベースに依存します。

- **PostgreSQL** は、`RETURNING`、ID 列（identity columns）、およびターゲットを指定した `ON CONFLICT` をサポートしています。
- **MySQL** のリポジトリ書き込みでは、主キーを使ってレコードを再取得できます。[upsert ヘルパー](/ja/docs/api/repository#upsert-helpers)には、MySQL では表現できない競合ターゲットが必要です。
- **SQLite** では一般にフラグを整数として、タイムスタンプをテキストとして格納します。`RETURNING` のサポートについては、使用している SQLite のバージョンを確認してください。
- **SQL Server** は `OUTPUT` をサポートしており、`OFFSET/FETCH` には順序指定が必要です。`OUTPUT` が必要な書き込みには Kysely のクエリビルダーを使用してください。リポジトリはこの句を生成しません。

## データベース接続設定 {#database-connection-setup}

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

**インストール:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**接続オプション:**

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

**インストール:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**接続オプション:**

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

**インストール:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**インメモリデータベース:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**接続オプション:**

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

**インストール:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## 方言固有の考慮事項 {#dialect-specific-considerations}

### ブール値の扱い {#boolean-handling}

Kysely のテーブル定義はドライバーが返す値を記述するものであり、TypeScript の型注釈だけでは整数をブール値に変換できません。たとえば、PostgreSQL は一般にブール値を返しますが、SQLite や MySQL の `TINYINT(1)` 列は通常数値を返します。マッピング境界で予期しない値を拒否するようにしてください。

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### 自動インクリメント列 {#auto-increment-columns}

自動インクリメント主キーの構文はデータベースごとに異なります:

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

### ページネーション {#pagination}

MSSQL では、`OFFSET`/`FETCH` ページネーションに `ORDER BY` が必須です:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

SQL Server 方言で総件数が不要な場合は、`offset()` と `fetch()` を直接使用してください。一意キーに対して `ORDER BY` を指定することで、ページの結果が決定的になります。

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### 外部キー制約 {#foreign-key-constraints}

**MSSQL の制限:** 同じテーブルに対して複数のカスケードパスを持つことはできません。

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

### JSON サポート {#json-support}

使用するデータベースに適した式を選択してください。これらの例では、JSON オブジェクトを格納する `metadata` 列を想定しています。Kysely の式ビルダーでは、関数の引数リスト内のプレーンな文字列は列参照を表すため、JSON パスは値として渡してください。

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

### 日付/時刻の扱い {#datetime-handling}

ドライバーに合った表現を選択してください。たとえば、PostgreSQL ドライバーは JavaScript の `Date` を返すことがありますが、`better-sqlite3` はテキストや数値など、SQLite がサポートするバインド型を期待します。UTC タイムスタンプをテキストとして格納する場合は、一貫した ISO 形式で書き込み、読み取り時に明示的にパースしてください。SQL Server の `timestamp` は行バージョンです。時刻の値には `datetime2` または `datetimeoffset` を使用してください。

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## 方言ユーティリティ (@kysera/dialects) {#dialect-utilities-kyseradialects}

`@kysera/dialects` パッケージは、方言固有の操作を統一されたアダプターインターフェースの背後にまとめるため、マルチデータベース対応コードでデータベースごとの分岐を書く必要がありません:

```bash
pnpm add @kysera/dialects
```

### アダプター {#adapters}

`getAdapter(dialect)` は、イントロスペクションヘルパーや方言に応じたフォーマット機能を備えた `DialectAdapter` を返します:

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

PostgreSQL および MSSQL アダプターは、さらにスキーマ管理もサポートしています:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### 接続 URL {#connection-urls}

方言ごとの文字列処理を書かずに接続 URL をパース・構築できます:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### エラーマッチャー {#error-matchers}

データベースごとのエラーコードを暗記せずに制約違反を検出できます:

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

`isForeignKeyError` と `isNotNullError` も同じ `(error, dialect)` シグネチャに従います。

### テナントスキーマヘルパー {#tenant-schema-helpers}

テナントごとのスキーマ構成（PostgreSQL/MSSQL）向け:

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

すべてのテナントヘルパーは、`tenant_` プレフィックスをカスタマイズするためのオプションの `TenantSchemaConfig` を受け取ります（例: `getTenantSchemaName('corp', { prefix: 'org_' })`）。

## 環境ベースの設定 {#environment-based-configuration}

環境に応じて切り替わる柔軟なデータベース設定を作成します:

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

環境に合わせて次のグループのいずれかを選択し、認証情報はローカルで指定してください。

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

## クロスデータベース対応リポジトリの例 {#cross-database-repository-example}

この例では、以下のマイグレーションのテーブルを使用します。挿入時にはデータベースのデフォルト値を利用し、レコード読み取り時にドライバーのフラグを正規化します。PostgreSQL はブール値パラメーターを使用し、MySQL と SQLite は整数フラグに `1` を使用します。SQL Server の場合、操作に `OUTPUT` が必要なときはクエリビルダーを直接使用してください。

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

## データベース横断テスト {#testing-across-databases}

### テスト設定 {#test-configuration}

方言ごとに別のテスト用データベースを使用してください。テストトランザクションを開く前にマイグレーションを適用します。Vitest では、テスト内部または `beforeEach` 完了後にデータベースへアクセスしてください。スイート登録時に変数を読み取ると、セットアップ前の値がキャプチャされてしまいます。

### テスト例 {#test-example}

分離された DML テストには [`testInTransaction`](/ja/docs/api/testing) を使用します。この例では、テストデータベースに以下のマイグレーションで作成した `users` テーブルが存在することを前提としています。このヘルパーはテストトランザクションをロールバックします。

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

### Docker セットアップ {#docker-setup}

Kysera のチェックアウトディレクトリでロックされたワークスペースをインストールし、Compose プラグインを備えたローカルの Docker エンジンを使用します。Docker に接続せずにプロジェクトをプレビューしてから、スイートを実行してください。

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec は実行ごとに一意の Compose プロジェクトを作成します。PostgreSQL と MySQL は `docker-compose.test.yml` から `test/fixtures/database/postgres-init.sql` および `test/fixtures/database/mysql-init.sql` を読み込みます。両方のサービスがヘルスチェックに合格すると、Xec は `127.0.0.1` 上の動的に割り当てられたポートを読み取り、`pnpm run test:multi-db` を直列に実行します。データベース認証情報を継承する代わりにテスト設定を使用します。エンジンが利用できない場合やヘルスチェックに失敗した場合、実行は失敗します。

ルートのエイリアス `pnpm test:docker` も同じ Xec コマンドを実行します。実験的な SQL Server 2022 サービスを含める場合は `pnpm test:docker --mssql` を使用してください。このイメージには `linux/amd64` のサポートが必要です。Xec は失敗後であってもプロジェクトとそのボリュームの削除を試みます。クリーンアップに失敗した場合は、リソースを削除する前に、出力されたプロジェクト名を使ってその実行の状態を確認してください。

### CI/CD マトリックステスト {#cicd-matrix-testing}

Kysera の `.github/workflows/ci.yml` は独自の使い捨てサービスをプロビジョニングします。同じ PostgreSQL と MySQL のフィクスチャを適用し、共有スイートを直列に実行します。SQL Server には独立した実験的ステップがあります。

アプリケーションの CI では、テストデータベースの所有者を 1 つに決めてください。使い捨ての Compose 実行には Kysera チェックアウト内の `xec test-docker` を使用します。CI ランナーがすでにサービスを提供している場合は、テスト用のホストとポートを設定し、ヘルスチェックに合格した後にのみ `TEST_POSTGRES=true` または `TEST_MYSQL=true` を有効にしてください。スイートの接続先は必ず使い捨てのデータベースのみにしてください。[プロジェクトのレジストリ設定](/ja/docs/getting-started#prerequisites)と凍結されたロックファイルを使用してください。パブリックインストールにトークンは不要です。

## マイグレーションに関する考慮事項 {#migration-considerations}

必要に応じて、データベース固有の SQL を Kysera のマイグレーションシステムと併用してください:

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

## ベストプラクティス {#best-practices}

1. **ページネーションでは常に ORDER BY を使用する** - MSSQL では必須であり、すべてのデータベースにおいて良い習慣です

2. **ターゲットデータベースでテストする** - Kysera は差異を抽象化しますが、常に本番環境と同じ種類のデータベースでテストしてください

3. **列のセマンティクスを確認する** - 特に自動生成 ID や日時フィールドについて、ターゲットのドライバーと方言における挙動を確認してください

4. **フラグを明示的にマッピングする** - ドライバーが整数値を返す場合は明示的にマッピングしてください

5. **コアロジックでデータベース固有の機能を避ける** - 方言固有のコードはマイグレーション内に留めてください

6. **環境変数を使用する** - データベースの選択を設定可能にしてください

7. **コネクションプーリング** - ワークロードに合わせて適切なプールサイズを設定してください

8. **外部キー制約** - MSSQL のカスケード制限に注意してください

9. **JSON 操作** - JSON 機能を使用する場合は関数の背後に抽象化してください

10. **日付/時刻のタイムゾーン** - UTC タイムスタンプで保存し、アプリケーション層で変換してください

## 次のステップ {#next-steps}

- [マイグレーションガイド](/ja/docs/guides/migrations) - データベーススキーマのバージョニング
- [リポジトリパターン](/ja/docs/api/repository) - 型安全なリポジトリ
- [DAL パターン](/ja/docs/api/dal) - 関数型データアクセス
- [プラグイン](/ja/docs/plugins/overview) - クロスデータベース機能

## リソース {#resources}

- [Kysely Dialects Documentation](https://kysely.dev/docs/dialects)
- [PostgreSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [MySQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [SQLite Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [MSSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
