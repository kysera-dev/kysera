---
title: "配置"
description: "CLI 配置参考"
slug: "/zh/docs/cli/configuration"
locale: "zh"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# 配置 {#configuration}

Kysera CLI 配置文件参考。

## 优先级 {#precedence}

配置按以下顺序解析，靠前的来源优先级更高：

1. **命令行标志**（`--config`、`-s/--schema` 等）
2. **环境变量**（`DATABASE_URL`、`KYSERA_CONFIG`）
3. 工作目录中的 **`.env` 文件** — 会自动加载到环境变量中，但**绝不会覆盖**已经设置的变量
4. **配置文件**（`kysera.config.ts` 等）
5. **内置默认值**

以下两个环境变量享有特殊处理：

- **`DATABASE_URL`** 会覆盖配置文件中的连接配置。如果配置了 `database.dialect`，则使用该方言；否则根据 URL 自动检测（`postgres://`/`postgresql://`、`mysql://`/`mysql2://`、`sqlite://` 或 `.db`/`.sqlite` 后缀）；如果两者都无法确定方言，命令将因配置错误而失败。
- **`KYSERA_CONFIG`** 用于在未传入 `--config` 时指定要加载的配置文件路径。

## 配置文件 {#configuration-file}

CLI 会先在当前目录搜索，然后逐级向上搜索父目录，使用找到的第一个匹配文件：

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

传入 `--config <path>`（或设置 `KYSERA_CONFIG`）可以改用指定的配置文件。文件内的相对路径（`migrations.directory`、`generate.*`、`testing.*`）均相对于配置文件所在目录解析，而非当前工作目录。

在项目根目录创建 `kysera.config.ts`。使用普通的默认导出即可。为了在编辑时获得类型检查，可以使用该包提供的 `defineConfig` 辅助函数。

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` 会原样返回传入的对象。CLI 在加载该文件时会执行校验并应用默认值。`KyseraConfigInput` 描述输入配置类型，`KyseraConfig` 描述解析后的结果类型。同一个包还为种子数据函数导出了 [`SeedContext`](/zh/docs/cli/db#seed-file-structure)。导入这些辅助函数不会触发命令解析器。

## 完整配置 {#full-configuration}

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

## 数据库配置 {#database-configuration}

`connection` 接受连接 URL 字符串或配置对象。当省略该字段时，PostgreSQL 和 MySQL 会直接从 `database` 读取 `host`、`port`、`database`、`user`、`password` 和 `ssl`。如果提供了 `connection`，则会优先使用其中的端点和凭据。当通过 `DATABASE_URL` 替换端点时，MySQL 仍会保留已配置的信任设置。

### MySQL 认证 {#mysql-authentication}

在 mysql2 3.27 中，MySQL 的 SHA-2 插件可能在首次连接或服务器重启后要求完整认证。对于远程服务器，请使用 TLS。Kysera 通过 `ssl: true` 或 TLS 选项对象启用证书和主机名验证。对于私有证书颁发机构，请将 `ca` 设置为 PEM 格式的可信 CA 证书内容。

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

如果配置中的 MySQL URL 包含 `?ssl=true`，使用 `DATABASE_URL` 替换端点时仍会保留证书和主机名验证。

例如，`mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` 使用的密码是 `p@ss#word`。请分别对用户名、密码和数据库名进行百分号编码，Kysera 会对每一部分各解码一次。请勿将密钥和 CA 数据放在 URL 中。不支持的 TLS 参数、禁用证书校验以及自动获取公钥都会导致配置错误。

对于没有 TLS 的隔离服务器，请从可信的管理员或部署系统获取其 RSA 公钥，并将 PEM 文本以对象形式传入 `database.serverPublicKey` 或 `database.connection.serverPublicKey`。公钥固定仅保护密码交换过程，SQL 语句和查询结果仍以未加密方式传输。

通过 `kysera init` 新建的 MySQL 项目默认使用已验证的 TLS。其生成的 CLI 配置和应用连接池会以 PEM 内容的形式读取 `MYSQL_SSL_CA` 和 `MYSQL_SERVER_PUBLIC_KEY`。如需在不使用 TLS 的情况下使用公钥固定认证，请设置 `MYSQL_TRANSPORT=pinned`、提供 `MYSQL_SERVER_PUBLIC_KEY` 并不要设置 `MYSQL_SSL_CA`。仅提供公钥时仍会保持启用 TLS。现有项目则必须在其配置中显式引用这些环境变量。

### 连接字符串 {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

支持通过 `${VAR}` 或 `$VAR` 语法进行环境变量插值：

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### 连接对象 {#connection-object}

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

### 结构化字段（PostgreSQL/MySQL） {#structured-fields-postgresqlmysql}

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

### 带 Schema 的 PostgreSQL（多租户） {#postgresql-with-schema-multi-tenant}

适用于采用按租户划分 Schema（schema-per-tenant）模式的多租户应用：

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="覆盖 Schema"}
`--schema` CLI 选项的优先级始终高于配置文件中的设置。这使你无需修改配置即可在不同 Schema 上执行操作：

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

## 迁移配置 {#migrations-configuration}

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
`kysera migrate create` 默认写入 `./migrations`。可设置 `--dir` 或其别名 `--directory` 以选择其他位置。显式传入 `--dir` 优先级最高，此时该命令会忽略 `migrations.directory`。其他所有 migrate 命令都会遵守配置文件中的设置。
:::

## 代码生成 {#code-generation}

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

## 测试配置 {#testing-configuration}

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

## 插件配置 {#plugin-configuration}

插件配置键包括 `softDelete`、`timestamps`、`audit` 和 `rls`。

### 软删除 {#soft-delete}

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

### 时间戳 {#timestamps}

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

### 审计日志 {#audit}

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

### 行级安全性 {#row-level-security}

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

## 日志配置 {#logging-configuration}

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

## 健康检查配置 {#health-configuration}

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

## 环境变量 {#environment-variables}

对于敏感数据，请使用环境变量——可以在 TypeScript 配置中通过 `process.env` 读取，或在连接字符串中使用 `${VAR}` 插值：

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title="自动加载 .env"}
CLI 启动时会自动从当前工作目录加载 `.env` 文件（如果存在），因此连接字符串中的 `${VAR}` 插值和 TypeScript 配置中的 `process.env` 都能读取其中的值。真实环境中已设置的变量**绝不会被 `.env` 覆盖**——CI 提供的值始终优先。
:::

最快速的零配置方式通常是不在文件中设置 `connection`：

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` 会覆盖配置文件中指定的任何连接配置（参见[优先级](#precedence)）。

## 多环境配置 {#multiple-environments}

请保持本地数据库名称显式明确。在索引配置对象之前先拒绝未知的 `NODE_ENV`，并且仅在生产环境下要求提供生产主机和数据库名称。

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

## TypeScript 配置 {#typescript-configuration}

配置文件使用 TypeScript 编写，请确保你的 `tsconfig.json` 支持该用法：

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## CLI 覆盖 {#cli-overrides}

命令行选项会覆盖配置文件中的设置：

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
