---
title: "設定"
description: "Kysera CLI 設定ファイルのリファレンス"
slug: "/ja/docs/cli/configuration"
locale: "ja"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# 設定 {#configuration}

Kysera CLI 設定ファイルのリファレンスです。

## 優先順位 {#precedence}

設定は次の順序で解決され、より上位のソースが優先されます。

1. **コマンドラインフラグ** (`--config`、`-s/--schema` など)
2. **環境変数** (`DATABASE_URL`、`KYSERA_CONFIG`)
3. 作業ディレクトリの **`.env` ファイル** — 自動的に環境へ読み込まれますが、すでに設定されている環境変数を**上書きすることはありません**
4. **設定ファイル** (`kysera.config.ts` など)
5. **組み込みのデフォルト値**

次の 2 つの環境変数は特別に扱われます。

- **`DATABASE_URL`** は設定ファイルの接続設定を上書きします。ダイアレクトは設定されていれば `database.dialect` から取得され、そうでなければ URL（`postgres://`/`postgresql://`、`mysql://`/`mysql2://`、`sqlite://`、または `.db`/`.sqlite` 拡張子）から自動判定されます。どちらからも判定できない場合、コマンドは設定エラーで失敗します。
- **`KYSERA_CONFIG`** は `--config` が指定されていない場合に読み込む設定ファイルのパスを指定します。

## 設定ファイル {#configuration-file}

CLI は現在のディレクトリから親ディレクトリへと順にさかのぼり、最初に見つかったファイルを使用します。

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

特定のファイルを指定したい場合は `--config <path>` を渡すか、`KYSERA_CONFIG` を設定してください。ファイル内の相対パス（`migrations.directory`、`generate.*`、`testing.*`）は、作業ディレクトリではなく設定ファイルのあるディレクトリを基準に解決されます。

プロジェクトルートに `kysera.config.ts` を作成します。通常のデフォルトエクスポートで動作します。編集時に型チェックを行いたい場合は、パッケージの `defineConfig` ヘルパーを使用してください。

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` は渡されたオブジェクトをそのまま返します。CLI は読み込み時にファイルを検証し、デフォルト値を適用します。`KyseraConfigInput` は入力の型、`KyseraConfig` はパース結果の型を表します。同じパッケージからシード関数向けの [`SeedContext`](/ja/docs/cli/db#seed-file-structure) もエクスポートされています。これらのヘルパーをインポートしても、コマンドパーサーが起動することはありません。

## 完全な設定例 {#full-configuration}

```typescript example
export default {
  // Database connection
  database: {
    dialect: 'postgres', // postgres | mysql | sqlite

    // Primary form: connection string or object.
    // ${VAR} and $VAR are interpolated from the environment.
    connection: '${DATABASE_URL}',

    schema: 'public', // PostgreSQL schema (default: 'public')
    pool: {
      min: 2,
      max: 10
    },
    debug: false
  },

  // Migrations
  migrations: {
    directory: './migrations',
    pattern: '{timestamp}_{name}.ts',
    tableName: 'migrations', // default: 'migrations' (same as the library runner)
    lockTable: true,
    lockTimeout: 10000
  },

  // Code generation
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas',
    migrations: './migrations',
    style: {
      quotes: 'single', // single | double
      semi: false,
      indent: 2,
      trailingComma: 'es5' // none | es5 | all
    }
  },

  // Testing
  testing: {
    seeds: './tests/seeds',
    fixtures: './tests/fixtures',
    isolation: {
      useTransactions: true,
      resetSequences: true
    }
  },

  // Plugins
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at'
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: false
    },
    rls: {
      enabled: false
    }
  },

  // Logging
  logging: {
    level: 'info', // debug | info | warn | error
    format: 'pretty', // pretty | json
    destinations: [{ type: 'console' }]
  },

  // Health checks
  health: {
    enabled: true,
    interval: 60000,
    slowQueryThreshold: 100
  }
}
```

## データベース設定 {#database-configuration}

`connection` には URL またはオブジェクトを指定できます。省略した場合、PostgreSQL と MySQL は `database` から直接 `host`、`port`、`database`、`user`、`password`、`ssl` を読み込みます。`connection` が指定されている場合は、エンドポイントと認証情報についてそちらが優先されます。`DATABASE_URL` でエンドポイントを置き換えた場合でも、MySQL は設定されたトラスト設定を保持します。

### MySQL の認証 {#mysql-authentication}

mysql2 3.27 では、MySQL の SHA-2 プラグインにより、初回接続時やサーバー再起動後に完全認証（full authentication）が必要になる場合があります。リモートサーバーに接続する場合は TLS を使用してください。Kysera は `ssl: true` または TLS オプションオブジェクトを指定することで証明書とホスト名の検証を有効にします。プライベート認証局（CA）を使用する場合は、信頼された CA 証明書の PEM 形式の内容を `ca` に設定してください。

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

設定された MySQL URL に `?ssl=true` が含まれている場合、`DATABASE_URL` でエンドポイントを置き換えても証明書とホスト名の検証が維持されます。

たとえば、`mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` ではパスワードとして `p@ss#word` が使用されます。ユーザー名、パスワード、データベース名はそれぞれ個別にパーセントエンコードしてください。Kysera は各項目を 1 回だけデコードします。秘密鍵や CA データは URL の外に保持してください。未対応の TLS パラメータ、無効化された証明書チェック、および公開鍵の自動取得（automatic public key retrieval）を指定すると設定エラーになります。

TLS を使用しない隔離されたサーバーの場合は、信頼できる管理者またはデプロイシステムからサーバーの RSA 公開鍵を取得してください。その PEM テキストをオブジェクト内の `database.serverPublicKey` または `database.connection.serverPublicKey` として渡します。ピン留め（pinning）はパスワード交換のみを保護し、SQL ステートメントと結果は暗号化されません。

`kysera init` で新規作成した MySQL プロジェクトでは、デフォルトで検証済み TLS が使用されます。生成される CLI 設定とアプリケーションの接続プールは、`MYSQL_SSL_CA` と `MYSQL_SERVER_PUBLIC_KEY` を PEM コンテンツとして読み込みます。TLS なしでピン留め認証を使用するには、`MYSQL_TRANSPORT=pinned` を設定し、`MYSQL_SERVER_PUBLIC_KEY` を指定して `MYSQL_SSL_CA` を未設定のままにします。鍵を指定しただけでは TLS は有効のままとなります。既存のプロジェクトでは、独自の設定内でこれらの環境変数を明示的に参照する必要があります。

### 接続文字列 {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

環境変数は `${VAR}` または `$VAR` 構文で展開されます。

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### 接続オブジェクト {#connection-object}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: {
      host: 'localhost',
      port: 5432,
      database: 'myapp',
      user: 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      ssl: true
    }
  }
}
```

### 構造化フィールド (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: 'localhost',
    port: 5432,
    database: 'myapp',
    user: 'postgres',
    password: process.env.DB_PASSWORD,
    ssl: true,
    schema: 'public', // Default schema for operations
    pool: { min: 2, max: 10 }
  }
}
```

### スキーマを指定した PostgreSQL (マルチテナント) {#postgresql-with-schema-multi-tenant}

テナントごとにスキーマを分ける（schema-per-tenant）マルチテナントアプリケーション向けの設定です。

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="スキーマの上書き"}
`--schema` CLI オプションは、設定ファイルの値よりも常に優先されます。これにより、設定を変更せずに異なるスキーマに対して操作を実行できます。

```bash
# Run migrations on tenant schema
kysera migrate up --schema tenant_acme

# List tables in specific schema
kysera db tables --schema auth
```
:::

### MySQL {#mysql}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'mysql',
  host: 'localhost',
  port: 3306,
  database: 'myapp',
  user: 'root',
  password: 'secret'
}
```

### SQLite {#sqlite}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'sqlite',
  database: './data/app.db'
}
```

## マイグレーション設定 {#migrations-configuration}

<!-- doc-snippet: skip -->
```typescript
migrations: {
  directory: './migrations',        // Migration file location
  pattern: '{timestamp}_{name}.ts', // Filename pattern
  tableName: 'migrations',          // Tracking table (default: 'migrations')
  schema: 'public',                 // PostgreSQL schema for the tracking table
  lockTable: true,                  // Serialize concurrent runs via a database
                                    // advisory lock (postgres/mysql; sqlite is
                                    // single-writer anyway). false = unsafe
  lockTimeout: 10000,               // Max wait for the advisory lock, in ms
  templates: {
    create: './templates/migration.ts', // Optional custom templates
    table: './templates/table.ts'
  }
}
```

:::note
`kysera migrate create` はデフォルトで `./migrations` に出力します。別の場所を指定するには `--dir` またはそのエイリアス `--directory` を設定してください。明示的な `--dir` の指定が優先され、このコマンドは `migrations.directory` を無視します。それ以外のすべての migrate コマンドは設定ファイルに従います。
:::

## コード生成 {#code-generation}

<!-- doc-snippet: skip -->
```typescript
generate: {
  repositories: './src/repositories', // Repository output directory
  models: './src/models',             // Model output directory
  schemas: './src/schemas',           // Zod schema output directory
  migrations: './migrations',         // Generated migration directory
  style: {
    quotes: 'single',
    semi: false,
    indent: 2,
    trailingComma: 'es5'
  },
  templates: {
    repository: './templates/repository.ts', // Optional custom templates
    model: './templates/model.ts',
    schema: './templates/schema.ts'
  }
}
```

## テスト設定 {#testing-configuration}

<!-- doc-snippet: skip -->
```typescript
testing: {
  database: '${TEST_DATABASE_URL}', // Optional dedicated test database
  seeds: './tests/seeds',
  fixtures: './tests/fixtures',
  isolation: {
    useTransactions: true,            // Wrap tests in rolled-back transactions
    truncateTables: ['users', 'posts'], // Tables to truncate between tests
    resetSequences: true              // Reset auto-increment sequences
  }
}
```

## プラグイン設定 {#plugin-configuration}

プラグインのキーは `softDelete`、`timestamps`、`audit`、`rls` です。

### ソフトデリート (Soft Delete) {#soft-delete}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  softDelete: {
    enabled: true,
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']      // Only these tables
  }
}
```

### タイムスタンプ {#timestamps}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  timestamps: {
    enabled: true,
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at',
    dateFormat: 'iso'               // iso | unix | date
  }
}
```

### 監査ログ (Audit) {#audit}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  audit: {
    enabled: true,
    auditTable: 'audit_logs',
    excludeTables: ['audit_logs', 'sessions']
  }
}
```

### 行レベルセキュリティ (Row-Level Security) {#row-level-security}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  rls: {
    enabled: true,
    bypassRoles: ['admin'],
    requireContext: true,
    defaultDeny: true
  }
}
```

## ロギング設定 {#logging-configuration}

<!-- doc-snippet: skip -->
```typescript
logging: {
  level: 'info',    // debug | info | warn | error
  format: 'pretty', // pretty | json
  destinations: [
    { type: 'console' },
    { type: 'file', path: './logs/kysera.log' }
  ],
  queries: {
    enabled: false,
    slowQueryThreshold: 100, // ms
    includeParams: false
  }
}
```

## ヘルスチェック設定 {#health-configuration}

<!-- doc-snippet: skip -->
```typescript
health: {
  enabled: true,
  interval: 60000,          // Check interval in ms
  slowQueryThreshold: 100,  // ms
  collectMetrics: true,
  metricsRetention: 3600000 // ms
}
```

## 環境変数 {#environment-variables}

機密データには、TypeScript 設定ファイル内の `process.env` または接続文字列内の `${VAR}` 展開のいずれかを使用して環境変数を利用してください。

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env は自動的に読み込まれます"}
起動時に CLI はカレントディレクトリの `.env` ファイル（存在する場合）を読み込むため、`${VAR}` 展開と TypeScript 設定ファイル内の `process.env` の両方でその値を参照できます。実際の環境にすでに設定されている変数が `.env` によって**上書きされることはありません**。CI で設定された値が常に優先されます。
:::

設定ゼロで最も手軽に始める方法は、ファイル内に `connection` を一切書かない構成です。

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` は設定ファイルに指定された接続設定を上書きします（[優先順位](#precedence)を参照）。

## 複数環境への対応 {#multiple-environments}

ローカル用のデータベース名は明示的に指定してください。設定を参照する前に未知の `NODE_ENV` を拒否し、本番用のホスト名とデータベース名は本番環境でのみ必須とします。

```typescript example standalone
import { defineConfig } from '@kysera/cli'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error('Missing ' + name)
  return value
}

const env = process.env['NODE_ENV'] ?? 'development'
if (env !== 'development' && env !== 'test' && env !== 'production') {
  throw new Error('Unsupported NODE_ENV: ' + env)
}

const local = {
  development: { host: 'localhost', database: 'myapp_dev' },
  test: { host: 'localhost', database: 'myapp_test' }
}

export default defineConfig({
  database: {
    dialect: 'postgres',
    ...(env === 'production'
      ? { host: required('DB_HOST'), database: required('DB_NAME') }
      : local[env]),
    user: required('DB_USER'),
    password: required('DB_PASSWORD')
  }
})
```

## TypeScript の設定 {#typescript-configuration}

設定ファイルは TypeScript を使用します。`tsconfig.json` がそれをサポートしていることを確認してください。

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## CLI オプションによる上書き {#cli-overrides}

コマンドラインオプションは設定ファイルの設定を上書きします。

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
