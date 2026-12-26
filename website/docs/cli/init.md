---
title: init
description: Initialize a new Kysera project
---

# kysera init {#kysera-init}

Generate a starter with the [Kysera CLI](/docs/cli/overview#installation) using interactive prompts or command-line options. The CLI writes the [Omnitron registry URL](/docs/getting-started#prerequisites) to the new project’s `.npmrc`. It also writes `pnpm-workspace.yaml` for pnpm or `.yarnrc.yml` for Yarn. Generated settings contain no credentials and leave your user configuration intact.

The starter requires Node.js 22.18.0 or later. It pins Kysera packages to the CLI version and uses the CLI's dependency ranges for Kysely and the selected driver. The PostgreSQL and SQLite TypeScript templates include their driver types.

The generated `checkConnection()` runs `SELECT 1`, which works before the first migration. A failed query makes the basic starter exit with a nonzero status, the REST health route return HTTP 503 and the GraphQL health resolver report `unhealthy`.

## Usage {#usage}

```bash
kysera init [project-name]
```

Omit the project name for interactive setup in a terminal. In a script, pass the project name and options explicitly. `--json` is unsupported and fails before files are written.

:::caution{title="Current directory"}
A named directory must be new or empty. `kysera init .` can coexist with unrelated files. It checks planned paths before writing and refuses to overwrite existing files. A package manager configuration, lockfile or `node_modules` can cause `REGISTRY_CONFLICT`. Choose a new directory in that case.

With Git enabled, an existing `.git` or explicit Git target in the environment causes `GIT_TARGET_CONFLICT`. Initialization attempts to commit only the generated files. Use `--no-git --no-install` to review them before running either step. If the installer fails, correct the reported problem and run the selected package manager’s install command in the generated project.
:::

## Options {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## Templates {#templates}

The trees below show the TypeScript templates. All include a database module and an example environment file. PostgreSQL and MySQL projects also include `SECURITY.md`.

### basic {#basic}

Minimal setup with core packages:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Express.js REST API setup:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Apollo GraphQL server:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Monorepo directory structure:

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

For the monorepo template, `--package-manager pnpm` adds `apps/*` and `packages/*` to `pnpm-workspace.yaml`. Other pnpm templates use `.`. Add your own Turbo configuration if you want task orchestration.

## Available Plugins {#available-plugins}

The selected packages are added as dependencies and marked enabled in the CLI configuration. The starter's `database` module creates a Kysely instance. Register the plugins with [`createExecutor`](/docs/api/executor) or [`createORM`](/docs/api/repository) to enable their runtime behavior.

- `timestamps` - Automatic created_at/updated_at
- `soft-delete` - Soft delete functionality
- `audit` - Audit logging
- `rls` - Row-level security

## Examples {#examples}

### Interactive Mode {#interactive-mode}

```bash
kysera init
```

### Non-Interactive {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### JavaScript projects {#javascript-projects}

In Kysera 0.10.6, `--no-typescript` creates ESM JavaScript source files, `kysera.config.js` and `eslint.config.js`. It omits `tsconfig.json`, the TypeScript build and type-check scripts, and TypeScript-only development dependencies. Generated migrations use the `{timestamp}_{name}.js` pattern.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

The generated `migrate:create` script passes `--no-ts`. For a direct CLI invocation use `kysera migrate create create_users --no-ts`. The application runs from `src/index.js`, and `npm run dev` uses Node's watch mode.

## Generated Files {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

Migration state is tracked in the default `migrations` table; set `migrations.tableName` only if you need a different one.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

Copy the file to `.env` and set credentials for an existing database. The CLI reads `.env` in the working directory and preserves variables already set in the environment. The standalone starter reads `process.env`. For a compiled TypeScript starter, load the file explicitly when running Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
