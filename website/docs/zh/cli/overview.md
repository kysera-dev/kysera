---
title: "CLI 概览"
description: "Kysera CLI 工具概览与安装"
slug: "/zh/docs/cli/overview"
locale: "zh"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Kysera 的命令行工具——用于数据库管理、迁移、代码生成等。

## 安装 {#installation}

请使用 Node.js 22.18 或更高版本运行 CLI。在项目根目录中配置 [Omnitron 源](/zh/docs/getting-started#prerequisites)。该源同样提供 `@xec-sh/kit` 并代理第三方依赖。读取包无需登录。

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## 快速开始 {#quick-start}

请在已配置好的项目中运行以下命令。Starter 模板会创建自己的源设置。请使用一个新目录和空的开发数据库。如需在安装依赖前先检查生成的文件，请添加 `--no-install`，之后再在生成的项目中运行 `npm install`。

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

## 全局选项 {#global-options}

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

全局标志在子命令**之前和之后**均可识别——`kysera --json migrate status` 与 `kysera migrate status --json` 行为完全一致。当子命令自身定义了同名标志时，以子命令上指定的值为准。

根命令刻意将 `--version` 和 `--quiet` 注册为仅长格式标志，因此像 `-v` 和 `-q` 这样的单字母短标志始终归属于你调用的子命令：`kysera migrate status -v` 启用详细输出，`kysera query analyze -q "SELECT 1"` 传入查询语句。

## CLI 约定 {#cli-contracts}

以下约定适用于所有命令，你可以放心基于它们编写脚本：

- **stdout 输出数据，stderr 输出诊断信息。** 结果（JSON、表格、生成的 SQL）输出到 stdout；进度提示、警告和错误输出到 stderr。`kysera migrate list --json > list.json` 不会混入加载动画等干扰输出。
- **JSON 仅是输出格式，不代表确认授权。** 支持 JSON 结果的命令会在 stdout 上输出 JSON；错误则会在 stderr 上输出 JSON 文档（`{ "error": { name, message, code, suggestions } }`）。交互式编辑无法在 JSON 模式下运行；`init --json` 会在写入前失败，因为项目脚手架没有 JSON 结果约定。
- **退出码。** 成功返回 `0`，任何失败返回 `1`。`--help` 和 `--version` 返回 `0`。当没有检查项失败时（允许存在警告），`kysera doctor` 返回 `0`。
- **确认必须显式进行。** 受保护的 schema 创建/克隆、清理（purge）、审计恢复、批量插件变更、配置重置以及自动修复都需要明确确认。若缺少完整的 TTY 流或处于 JSON 模式，除非传入 `--force`，否则将以 `CONFIRMATION_REQUIRED` 失败。拒绝或取消提示绝不会被视为同意。
- **Dry-run 支持需显式声明。** 所选命令必须在其帮助信息中列出 `--dry-run`；否则执行前会因 `DRY_RUN_UNSUPPORTED` 终止。迁移以及审计/RLS 生成器实现了无写入的预览模式。
- **启动机制。** 命令树会立即注册，而重量级依赖则延迟加载。
- **版本号来自包本身。** `kysera --version` 报告的是 `@kysera/cli` 包的版本。

## 命令组 {#command-groups}

### [init](/zh/docs/cli/init) {#init}

省略项目名称可启动交互式配置，或传入名称与选项以脚本方式运行。

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/zh/docs/cli/doctor) {#doctor}

诊断环境、配置、驱动和数据库健康状态。

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/zh/docs/cli/migrate) {#migrate}

数据库迁移管理，基于 `@kysera/migrations` 构建（支持咨询锁和校验和验证）。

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

### [generate](/zh/docs/cli/generate) {#generate}

根据数据库 schema 生成代码（别名：`kysera g`）。

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/zh/docs/cli/db) {#db}

数据库实用工具。

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/zh/docs/cli/schema) {#schema}

面向多租户架构的 PostgreSQL schema 管理。

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/zh/docs/cli/health) {#health}

健康监控。

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/zh/docs/cli/test) {#test}

测试环境管理。

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/zh/docs/cli/audit) {#audit}

审计日志与历史记录追踪。

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/zh/docs/cli/rls) {#rls}

基于 `defineRLSSchema` 模块的原生 PostgreSQL 行级安全性（Row-Level Security）。

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/zh/docs/cli/debug) {#debug}

调试与性能分析工具。

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/zh/docs/cli/query) {#query}

数据库查询实用工具。

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/zh/docs/cli/repository) {#repository}

Repository 内省与管理。

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/zh/docs/cli/plugin) {#plugin}

插件管理与配置。

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## 配置 {#configuration}

在项目根目录创建 `kysera.config.ts`。可导出一个普通对象，或使用 [`defineConfig`](/zh/docs/cli/configuration#configuration-file) 获得类型检查支持。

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

配置项按 **命令行标志 > 环境变量 > `.env` > 配置文件 > 默认值** 的优先级解析：工作目录中的 `.env` 文件会自动加载（但绝不会覆盖环境变量中已设置的值），`DATABASE_URL` 会覆盖配置中的连接信息，而当未传入 `--config` 时，`KYSERA_CONFIG` 用于指定配置文件路径。完整参考请参阅[配置](/zh/docs/cli/configuration)。

## Shell 自动补全 {#shell-completions}

bash、zsh 和 fish 的 Tab 自动补全脚本均基于实际命令树生成（涵盖全部 15 个顶级命令和 61 个子命令，包括每个子命令的选项与枚举值）。它们位于 Kysera 仓库的 [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) 目录下——请获取对应 Shell 的文件：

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

补全同样支持枚举选项值，例如 `kysera init --database <TAB>` 会提示 `postgres mysql sqlite`。

## 环境支持 {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **数据库**：PostgreSQL、MySQL、SQLite
