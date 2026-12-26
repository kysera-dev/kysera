---
title: CLI Overview
description: Kysera CLI tool overview and installation
---

# Kysera CLI {#kysera-cli}

Command-line interface for Kysera - database management, migrations, code generation, and more.

## Installation {#installation}

Use Node.js 22.18 or later for the CLI. Configure the [Omnitron registry](/docs/getting-started#prerequisites) in the project root. The registry also supplies `@xec-sh/kit` and proxies third-party dependencies. Reading packages requires no login.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.4
npm exec -- kysera --version
npm exec -- kysera --help
```

## Quick Start {#quick-start}

Run these commands from the configured project. The starter creates its own registry settings. Use a new directory and an empty development database. To inspect the files before installing dependencies, add `--no-install` and run `npm install` in the generated project afterwards.

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## Global Options {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

Global flags are recognized **both before and after** the subcommand — `kysera --json migrate status` and `kysera migrate status --json` behave identically. When a subcommand defines the same flag itself, the value given on the subcommand wins.

The root command deliberately registers `--version` and `--quiet` as long-only flags, so single-letter shorts like `-v` and `-q` always belong to the subcommand you invoke: `kysera migrate status -v` enables verbose output, and `kysera query analyze -q "SELECT 1"` passes the query.

## CLI Contracts {#cli-contracts}

These hold across every command — build scripts against them with confidence:

- **stdout is data, stderr is diagnostics.** Results (JSON, tables, generated SQL) go to stdout; progress notes, warnings, and errors go to stderr. `kysera migrate list --json > list.json` never captures spinner noise.
- **JSON is an output format, not consent.** Commands with JSON results emit them on stdout; errors use a JSON document (`{ "error": { name, message, code, suggestions } }`) on stderr. Interactive editing cannot run in JSON mode; `init --json` fails before writing because project scaffolding has no JSON result contract.
- **Exit codes.** `0` on success, `1` on any failure. `--help` and `--version` exit `0`. `kysera doctor` exits `0` when no check fails (warnings allowed).
- **Confirmation is explicit.** Guarded schema creation/cloning, purges, audit restoration, bulk plugin changes, configuration resets and automatic fixes require a positive confirmation. Without both TTY streams, or in JSON mode, they fail with `CONFIRMATION_REQUIRED` unless `--force` is passed. Decline and prompt cancellation never become consent.
- **Dry-run support is declared.** The selected command must list `--dry-run` in its help; otherwise `DRY_RUN_UNSUPPORTED` stops execution before its action. Migrations and the audit/RLS generators implement previews without writes.
- **Startup.** The command tree is registered eagerly and heavy dependencies load lazily.
- **Version from the package.** `kysera --version` reports the `@kysera/cli` package version.

## Command Groups {#command-groups}

### [init](/docs/cli/init) {#init}

Omit the name to start interactive setup, or pass a name and options for a scripted run.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/docs/cli/doctor) {#doctor}

Diagnose environment, configuration, driver, and database health.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/docs/cli/migrate) {#migrate}

Database migration management, built on `@kysera/migrations` (advisory-locked, checksum-verified).

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/docs/cli/generate) {#generate}

Code generation from database schema (alias: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/docs/cli/db) {#db}

Database utilities.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/docs/cli/schema) {#schema}

PostgreSQL schema management for multi-tenant architectures.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/docs/cli/health) {#health}

Health monitoring.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/docs/cli/test) {#test}

Test environment management.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/docs/cli/audit) {#audit}

Audit logging and history tracking.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/docs/cli/rls) {#rls}

Native PostgreSQL Row-Level Security from a `defineRLSSchema` module.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/docs/cli/debug) {#debug}

Debug and performance analysis tools.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/docs/cli/query) {#query}

Database query utilities.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/docs/cli/repository) {#repository}

Repository introspection and management.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/docs/cli/plugin) {#plugin}

Plugin management and configuration.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Configuration {#configuration}

Create `kysera.config.ts` in your project root. Export a plain object or use [`defineConfig`](/docs/cli/configuration#configuration-file) for type checking.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

Settings resolve with the precedence **flags > environment > `.env` > config file > defaults**: a `.env` file in the working directory is loaded automatically (it never overrides variables already set in the environment), `DATABASE_URL` overrides the configured connection, and `KYSERA_CONFIG` names a config file when `--config` isn't given. See [Configuration](/docs/cli/configuration) for the full reference.

## Shell Completions {#shell-completions}

Tab-completion scripts for bash, zsh, and fish are generated from the actual command tree (all 15 top-level commands and 61 subcommands, including per-subcommand options and enum values). They live in the Kysera repository under [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — grab the file for your shell:

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

Completion covers enumerated option values too, e.g. `kysera init --database <TAB>` offers `postgres mysql sqlite`.

## Environment Support {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Database**: PostgreSQL, MySQL, SQLite
