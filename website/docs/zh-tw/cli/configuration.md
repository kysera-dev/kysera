---
title: "設定"
description: "CLI 設定參考手冊"
slug: "/zh-tw/docs/cli/configuration"
locale: "zh-tw"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# 設定 {#configuration}

Kysera CLI 設定檔參考手冊。

## 優先順序 {#precedence}

設定會依照以下順序解析，較早的來源優先權較高：

1. **命令列旗標**（`--config`、`-s/--schema` 等）
2. **環境變數**（`DATABASE_URL`、`KYSERA_CONFIG`）
3. 工作目錄中的 **`.env` 檔案** — 會自動載入至環境中，但**永遠不會覆寫**已設定的變數
4. **設定檔**（`kysera.config.ts` 及相關檔案）
5. **內建預設值**

有兩個環境變數會獲得特殊處理：

- **`DATABASE_URL`** 會覆寫設定檔中的連線設定。若有設定 `database.dialect`，則使用該方言；否則會從 URL 自動偵測（`postgres://`/`postgresql://`、`mysql://`/`mysql2://`、`sqlite://` 或 `.db`/`.sqlite` 副檔名）；若兩者皆無法判斷方言，指令將會失敗並回傳設定錯誤。
- **`KYSERA_CONFIG`** 用於在未指定 `--config` 時，指定要載入的設定檔名稱。

## 設定檔 {#configuration-file}

CLI 會先搜尋目前目錄，接著依序向上層目錄搜尋第一個符合的檔案：

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

您可以傳入 `--config <path>`（或設定 `KYSERA_CONFIG`）來改用指定的檔案。檔案內的相對路徑（`migrations.directory`、`generate.*`、`testing.*`）是相對於設定檔所在的目錄進行解析，而非目前的工作目錄。

在專案根目錄建立 `kysera.config.ts`。使用普通的預設匯出（default export）即可運作。若要在編輯時獲得型別檢查，請使用套件提供的 `defineConfig` 輔助函式。

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` 會原封不動地回傳傳入的物件。CLI 在載入該檔案時會進行驗證並套用預設值。`KyseraConfigInput` 描述輸入型別，而 `KyseraConfig` 則描述解析後的結果。同一個套件也為種子資料（seed）函式匯出了 [`SeedContext`](/zh-tw/docs/cli/db#seed-file-structure)。匯入這些輔助函式不會啟動指令解析器。

## 完整設定 {#full-configuration}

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

## 資料庫設定 {#database-configuration}

`connection` 可接受 URL 或物件。當未提供 `connection` 時，PostgreSQL 與 MySQL 會直接從 `database` 讀取 `host`、`port`、`database`、`user`、`password` 與 `ssl`。若已提供連線設定，則端點（endpoint）與憑證（credentials）會以該連線設定為準。當 `DATABASE_URL` 取代端點時，MySQL 仍會保留原本設定的信任設定。

### MySQL 驗證 {#mysql-authentication}

在 mysql2 3.27 中，MySQL 的 SHA-2 外掛可能會在首次連線或伺服器重新啟動後要求完整驗證。對於遠端伺服器，請使用 TLS。Kysera 會透過 `ssl: true` 或 TLS 選項物件來啟用憑證與主機名稱驗證。針對私有憑證授權單位，請將 `ca` 設為受信任 CA 憑證的 PEM 格式內容。

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

如果設定的 MySQL URL 包含 `?ssl=true`，使用 `DATABASE_URL` 取代端點時仍會保留憑證與主機名稱驗證。

例如，`mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` 使用的密碼為 `p@ss#word`。請分別對使用者名稱、密碼與資料庫名稱進行百分比編碼（percent-encode），Kysera 會各別解碼一次。請勿將金鑰與 CA 資料放入 URL 中。不支援的 TLS 參數、停用憑證檢查以及自動擷取公開金鑰皆會導致設定錯誤。

針對未啟用 TLS 的隔離伺服器，請從受信任的管理員或部署系統取得其 RSA 公開金鑰，並以物件形式將 PEM 文字傳入 `database.serverPublicKey` 或 `database.connection.serverPublicKey`。金鑰固定（pinning）僅保護密碼交換過程；SQL 陳述式與查詢結果仍保持未加密狀態。

由 `kysera init` 建立的新 MySQL 專案預設會使用已驗證的 TLS。其產生的 CLI 設定與應用程式連線池會將 `MYSQL_SSL_CA` 與 `MYSQL_SERVER_PUBLIC_KEY` 讀取為 PEM 內容。若要在不使用 TLS 的情況下使用固定驗證，請設定 `MYSQL_TRANSPORT=pinned`、提供 `MYSQL_SERVER_PUBLIC_KEY`，並將 `MYSQL_SSL_CA` 保持未設定。僅提供金鑰時仍會保持啟用 TLS。既有專案必須在其自身的設定中明確參照這些環境變數。

### 連線字串 {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

環境變數可使用 `${VAR}` 或 `$VAR` 語法進行內插（interpolation）：

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### 連線物件 {#connection-object}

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

### 結構化欄位 (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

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

### 搭配 Schema 的 PostgreSQL（多租戶） {#postgresql-with-schema-multi-tenant}

適用於採用「每個租戶一個 Schema」（schema-per-tenant）模式的多租戶應用程式：

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="覆寫 Schema"}
`--schema` CLI 選項的優先權永遠高於設定檔中的設定。這讓您無須修改設定檔即可針對不同的 Schema 執行操作：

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

## 遷移設定 {#migrations-configuration}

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
`kysera migrate create` 預設會寫入 `./migrations`。請設定 `--dir` 或其別名 `--directory` 來選擇其他位置。明確指定的 `--dir` 優先權較高，且此指令會忽略 `migrations.directory`。所有其他 migrate 指令則會遵循設定檔中的設定。
:::

## 程式碼產生 {#code-generation}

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

## 測試設定 {#testing-configuration}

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

## 外掛設定 {#plugin-configuration}

外掛鍵值包含 `softDelete`、`timestamps`、`audit` 與 `rls`。

### 軟刪除 {#soft-delete}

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

### 時間戳記 {#timestamps}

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

### 稽核 {#audit}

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

### 資料列層級安全性 {#row-level-security}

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

## 日誌設定 {#logging-configuration}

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

## 健康檢查設定 {#health-configuration}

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

## 環境變數 {#environment-variables}

請針對機敏資料使用環境變數 —— 您可以在 TypeScript 設定中使用 `process.env`，或在連線字串中使用 `${VAR}` 內插語法：

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title="自動載入 .env"}
啟動時，CLI 會從目前的工作目錄載入 `.env` 檔案（若存在），因此連線字串中的 `${VAR}` 內插與 TypeScript 設定中的 `process.env` 都能取得其值。真實環境中已設定的變數**永遠不會**被 `.env` 覆寫 —— CI 提供的值永遠優先。
:::

最快速的零設定做法通常是在設定檔中完全不寫 `connection`：

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` 會覆寫設定檔中所指定的任何連線設定（請參閱[優先順序](#precedence)）。

## 多環境設定 {#multiple-environments}

請明確指定本機資料庫名稱。在索引設定前先拒絕未知的 `NODE_ENV`，並僅在正式環境（production）中要求設定正式環境主機與資料庫名稱。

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

## TypeScript 設定 {#typescript-configuration}

設定檔使用 TypeScript 撰寫，請確保您的 `tsconfig.json` 支援它：

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## CLI 覆寫 {#cli-overrides}

命令列選項會覆寫設定檔：

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
