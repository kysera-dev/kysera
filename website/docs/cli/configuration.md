---
title: Configuration
description: CLI configuration reference
---

# Configuration {#configuration}

Kysera CLI configuration file reference.

## Precedence {#precedence}

Settings resolve in this order — earlier sources win:

1. **Command-line flags** (`--config`, `-s/--schema`, ...)
2. **Environment variables** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **`.env` file** in the working directory — loaded automatically into the environment, but it **never overrides** variables that are already set
4. **Configuration file** (`kysera.config.ts` and friends)
5. **Built-in defaults**

Two environment variables get special treatment:

- **`DATABASE_URL`** overrides the connection from the config file. The dialect is taken from `database.dialect` when configured, otherwise detected from the URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` or a `.db`/`.sqlite` suffix); if neither yields a dialect, the command fails with a configuration error.
- **`KYSERA_CONFIG`** names the configuration file to load when `--config` is not given.

## Configuration File {#configuration-file}

The CLI searches the current directory and then each parent directory for the first matching file:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Pass `--config <path>` (or set `KYSERA_CONFIG`) to use a specific file instead. Relative paths inside the file (`migrations.directory`, `generate.*`, `testing.*`) resolve relative to the config file's directory, not the working directory.

Create `kysera.config.ts` in the project root. A plain default export works. For type checking while editing, use the package’s `defineConfig` helper.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` returns the supplied object unchanged. The CLI validates the file and applies defaults when loading it. `KyseraConfigInput` describes the input, and `KyseraConfig` describes the parsed result. The same package exports [`SeedContext`](/docs/cli/db#seed-file-structure) for seed functions. Importing these helpers leaves the command parser idle.

## Full Configuration {#full-configuration}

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

## Database Configuration {#database-configuration}

`connection` accepts a URL or an object. When it is absent, PostgreSQL and MySQL read `host`, `port`, `database`, `user`, `password` and `ssl` directly from `database`. A supplied connection takes precedence for the endpoint and credentials. MySQL keeps the configured trust settings when `DATABASE_URL` replaces the endpoint.

### MySQL authentication {#mysql-authentication}

With mysql2 3.27, MySQL's SHA-2 plugins can require full authentication on the first connection or after a server restart. For a remote server, use TLS. Kysera enables certificate and hostname verification with `ssl: true` or a TLS options object. Set `ca` to the contents of a trusted CA certificate in PEM format for a private certificate authority.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

If the configured MySQL URL includes `?ssl=true`, replacing the endpoint with `DATABASE_URL` preserves certificate and hostname verification.

For example, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` uses the password `p@ss#word`. Percent-encode the username, password and database name separately. Kysera decodes each once. Keep keys and CA data outside the URL. Unsupported TLS parameters, disabled certificate checks and automatic public key retrieval produce a configuration error.

For an isolated server without TLS, obtain its RSA public key from a trusted administrator or deployment system. Pass the PEM text as `database.serverPublicKey` or `database.connection.serverPublicKey` in an object. Pinning protects password exchange only. SQL statements and results remain unencrypted.

New MySQL projects created by `kysera init` use verified TLS by default. Their generated CLI configuration and application pool read `MYSQL_SSL_CA` and `MYSQL_SERVER_PUBLIC_KEY` as PEM contents. To use pinned authentication without TLS, set `MYSQL_TRANSPORT=pinned`, provide `MYSQL_SERVER_PUBLIC_KEY` and leave `MYSQL_SSL_CA` unset. Providing a key alone keeps TLS enabled. Existing projects must explicitly reference these environment variables in their own configuration.

### Connection String {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Environment variables are interpolated with `${VAR}` or `$VAR` syntax:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Connection Object {#connection-object}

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

### Structured Fields (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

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

### PostgreSQL with Schema (Multi-Tenant) {#postgresql-with-schema-multi-tenant}

For multi-tenant applications using schema-per-tenant pattern:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Schema Override"}
The `--schema` CLI option always takes precedence over the config file setting. This allows you to run operations on different schemas without modifying config:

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

## Migrations Configuration {#migrations-configuration}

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
`kysera migrate create` writes to `./migrations` by default. Set `--dir` or its alias `--directory` to choose another location. An explicit `--dir` takes precedence and this command ignores `migrations.directory`. All other migrate commands honor the config.
:::

## Code Generation {#code-generation}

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

## Testing Configuration {#testing-configuration}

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

## Plugin Configuration {#plugin-configuration}

Plugin keys are `softDelete`, `timestamps`, `audit`, and `rls`.

### Soft Delete {#soft-delete}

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

### Timestamps {#timestamps}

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

### Audit {#audit}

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

### Row-Level Security {#row-level-security}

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

## Logging Configuration {#logging-configuration}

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

## Health Configuration {#health-configuration}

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

## Environment Variables {#environment-variables}

Use environment variables for sensitive data — either via `process.env` in a TypeScript config or `${VAR}` interpolation in connection strings:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env is loaded automatically"}
On startup the CLI loads a `.env` file from the current working directory (if present), so `${VAR}` interpolation and `process.env` in a TypeScript config both see its values. Variables already set in the real environment are **never overridden** by `.env` — CI-provided values always win.
:::

The quickest zero-config setup is often no `connection` in the file at all:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` overrides whatever connection the config file specifies (see [Precedence](#precedence)).

## Multiple Environments {#multiple-environments}

Keep local database names explicit. Reject an unknown `NODE_ENV` before indexing the configuration, and require the production host and database name only in production.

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

## TypeScript Configuration {#typescript-configuration}

The config file uses TypeScript. Ensure your `tsconfig.json` supports it:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## CLI Overrides {#cli-overrides}

Command-line options override config file:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
