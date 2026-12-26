# @kysera/cli

Use the Kysera CLI to inspect a database, generate TypeScript, manage migrations and diagnose local configuration. It supports PostgreSQL, MySQL and SQLite. The schema and native row-level security commands target PostgreSQL.

## Install and check the CLI

Use Node.js 22.18.0 or later. Configure the [Omnitron registry](https://github.com/kysera-dev/kysera#registry-and-installation) in your project. Installation needs no token.

```sh
pnpm add --save-dev --save-exact @kysera/cli@0.10.7
pnpm exec kysera --version
pnpm exec kysera --help
```

Run the following commands from a directory where the new project does not exist. SQLite requires no database server.

```sh
pnpm exec kysera init my-app --database sqlite --package-manager pnpm --no-git
cd my-app
pnpm exec kysera doctor
pnpm run build
pnpm start
```

The default template runs `SELECT 1`, closes the connection and exits with a nonzero status on a query failure. The `api` template reports a failed check at `GET /health` with HTTP 503. The `graphql` template returns `unhealthy` from the health resolver.

Use `--database postgres` or `--database mysql` for a server database. The CLI loads `.env` from the working directory and preserves existing environment variables. Export the same variables for the generated application. The starter pins Kysera packages to the CLI version and follows its driver and Kysely ranges. Use `--no-install` to inspect the generated project before installing dependencies. The starter writes a project-local `.npmrc` and adds `pnpm-workspace.yaml` for pnpm or `.yarnrc.yml` for Yarn. These files contain the registry URL without credentials. Run `kysera init` in a fresh directory to avoid conflicting package manager files.

For a JavaScript project, pass `--no-typescript`. The starter writes `kysera.config.js` and runs `src/index.js` directly with `npm start`. Its `migrate:create` script selects JavaScript migrations.

## Commands

| Command | Purpose |
| --- | --- |
| `init` | Generate a project |
| `doctor` | Check runtime, configuration, driver availability, connection and package versions |
| `migrate` | Create, inspect, apply and revert migrations |
| `generate` (alias `g`) | Generate database types, models, repositories, schemas or CRUD code |
| `db` | Manage databases and seed data |
| `schema`, `rls` | Work with PostgreSQL schemas and row-level security |
| `health`, `debug` | Inspect health, metrics and diagnostics |
| `audit` | Inspect audit history and restore records |
| `query`, `repository` | Analyze queries and inspect repositories |
| `test` | Manage test environments, fixtures and seed data |
| `plugin` | Inspect and manage plugins |

Run `pnpm exec kysera <command> --help` or `pnpm exec kysera <command> <subcommand> --help` to see the available options.

## Migrations and code generation

```sh
pnpm exec kysera migrate create add_users_table
# Implement the migration's up and down functions, then review the plan.
pnpm exec kysera migrate up --dry-run
pnpm exec kysera migrate up
pnpm exec kysera migrate status
# These commands expect a users table in the configured database.
pnpm exec kysera generate model users
pnpm exec kysera generate repository users --with-validation
```

## Shell completions

Run these examples from the installed `@kysera/cli` directory or `apps/cli` in the repository. They assume `kysera` is on the shell path.

### Bash

**System-wide installation:**

```bash
sudo cp scripts/completions/kysera.bash /etc/bash_completion.d/kysera
# or on macOS with Homebrew:
sudo cp scripts/completions/kysera.bash /usr/local/etc/bash_completion.d/kysera
```

**User installation:**

```bash
# Add to your ~/.bashrc or ~/.bash_profile:
source /path/to/kysera-cli/scripts/completions/kysera.bash
```

Then reload your shell:

```bash
source ~/.bashrc
```

### Zsh

**System-wide installation:**

```bash
sudo cp scripts/completions/kysera.zsh /usr/local/share/zsh/site-functions/_kysera
```

**User installation:**

```bash
# Create completions directory if it doesn't exist
mkdir -p ~/.zsh/completions

# Copy the completion file
cp scripts/completions/kysera.zsh ~/.zsh/completions/_kysera

# Add to your ~/.zshrc:
fpath=(~/.zsh/completions $fpath)
autoload -U compinit && compinit
```

Then reload your shell:

```bash
source ~/.zshrc
```

### Fish

**Installation:**

```bash
# User installation (recommended)
cp scripts/completions/kysera.fish ~/.config/fish/completions/

# System-wide installation
sudo cp scripts/completions/kysera.fish /usr/share/fish/vendor_completions.d/
```

Fish will automatically load completions - no need to reload.

## Configuration

### Configuration Files

Kysera CLI uses [cosmiconfig](https://github.com/davidtheclark/cosmiconfig) for flexible configuration loading. The CLI checks the current directory and then its parents, using this order in each directory.

1. `kysera.config.ts` (recommended for TypeScript projects)
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

You can also specify a custom config file using the `--config` flag:

```bash
pnpm exec kysera migrate status --config ./custom-config.ts
```

### TypeScript Configuration

Create `kysera.config.ts` in your project root (recommended):

```typescript
import { defineConfig } from '@kysera/cli'

export default defineConfig({
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    database: process.env.DB_NAME || 'myapp',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD,
    pool: { min: 2, max: 10 }
  },

  migrations: {
    directory: './migrations',
    tableName: 'kysera_migrations'
  }
})
```

The package root exports `defineConfig` and the `KyseraConfigInput`,
`KyseraConfig` and `SeedContext` types. Importing it leaves the command
parser idle. `defineConfig` returns its input unchanged. The CLI validates
the configuration and applies defaults when it loads the file.

### JSON Configuration

For simpler projects, you can use `kysera.config.json`:

```json
{
  "database": {
    "dialect": "postgres",
    "host": "localhost",
    "port": 5432,
    "database": "myapp"
  },
  "migrations": {
    "directory": "./migrations"
  }
}
```

## Global options

The root command accepts these options. `--dry-run` requires explicit support from the selected command:

| Option                | Description                                         | Default       |
| --------------------- | --------------------------------------------------- | ------------- |
| `--verbose`           | Enable detailed output with debug information       | `false`       |
| `--quiet`             | Suppress non-essential output                       | `false`       |
| `--dry-run`           | Preview changes without executing                   | `false`       |
| `--config <path>`     | Path to custom configuration file                   | Auto-detect   |
| `--json`              | Output results as JSON                              | `false`       |
| `--no-color`          | Disable colored output                              | `false`       |
| `--env <environment>` | Set environment (development/production/test)       | `development` |

`--dry-run` fails with `DRY_RUN_UNSUPPORTED` before a command runs if its help
has no `--dry-run` option. It never turns an unsupported write into a preview.
Interactive confirmation requires both input and output terminals. For a command that requires confirmation and supports `--force`, review the target before specifying that option in a non-interactive session. `--json` alone grants no permission. Cancelling any setup or selection prompt
stops before the corresponding write.

### Examples

```sh
pnpm exec kysera doctor --json
pnpm exec kysera health check --json
pnpm exec kysera --env test --config ./kysera.test.config.ts test fixtures --list
pnpm exec kysera --env test --config ./kysera.test.config.ts test fixtures --load users.json posts.yaml --validate
```

Use a dedicated test database. `--env test` sets `NODE_ENV`. Check the database selected by the configuration before running commands that load fixtures or remove test data.

## Documentation

- [CLI overview](https://kysera.dev/docs/cli/overview)
- [Configuration](https://kysera.dev/docs/cli/configuration)
- [Migrations](https://kysera.dev/docs/cli/migrate)
- [Plugin development](https://kysera.dev/docs/plugins/authoring-guide)

## License

MIT © Kysera Team
