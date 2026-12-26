---
title: "init 命令"
description: "初始化一个新的 Kysera 项目"
slug: "/zh/docs/cli/init"
locale: "zh"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

使用 [Kysera CLI](/zh/docs/cli/overview#installation) 通过交互式提示或命令行选项生成项目模板。CLI 会将 [Omnitron registry 地址](/zh/docs/getting-started#prerequisites) 写入新项目的 `.npmrc` 中。对于 pnpm，它还会写入 `pnpm-workspace.yaml`；对于 Yarn，则会写入 `.yarnrc.yml`。生成的配置不包含任何凭据，且不会改动你的用户级配置。

生成的起始模板需要 Node.js 22.18.0 或更高版本。它会将 Kysera 包的版本锁定为当前 CLI 版本，并使用 CLI 预设的 Kysely 及所选驱动的依赖版本范围。PostgreSQL 和 SQLite 的 TypeScript 模板已包含对应的驱动类型定义。

生成的 `checkConnection()` 会执行 `SELECT 1`，这在首次迁移之前即可正常工作。查询失败时，基础模板会以非零状态码退出，REST 健康检查路由会返回 HTTP 503，GraphQL 健康检查解析器则会报告 `unhealthy`。

## 用法 {#usage}

```bash
kysera init [project-name]
```

在终端中省略项目名称即可进入交互式配置。在脚本中使用时，请显式传入项目名称和选项。暂不支持 `--json`，传入该选项会在写入任何文件前直接失败。

:::caution{title="当前目录"}
指定的目录名必须是新建目录或空目录。`kysera init .` 可以与无关文件共存；它会在写入前检查计划创建的路径，并拒绝覆盖现有文件。若目录中已存在包管理器配置、lockfile 或 `node_modules`，可能会触发 `REGISTRY_CONFLICT`。遇到这种情况，请改用新目录。

在启用 Git 的情况下，如果环境中已存在 `.git` 或显式的 Git 目标，则会触发 `GIT_TARGET_CONFLICT`。初始化过程会尝试仅提交生成的文件。使用 `--no-git --no-install` 可在执行上述两步之前先检查生成的文件。如果依赖安装器执行失败，请根据报错修复问题，然后进入生成的项目目录手动运行所选包管理器的安装命令。
:::

## 选项 {#options}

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

## 模板 {#templates}

以下目录树展示了各 TypeScript 模板的结构。所有模板均包含数据库模块和环境变量示例文件。PostgreSQL 和 MySQL 项目还会额外包含 `SECURITY.md`。

### basic {#basic}

仅包含核心包的最小化配置：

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

Express.js REST API 模板：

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

Apollo GraphQL 服务端模板：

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

Monorepo 目录结构：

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

对于 monorepo 模板，使用 `--package-manager pnpm` 会向 `pnpm-workspace.yaml` 添加 `apps/*` 和 `packages/*`。其他 pnpm 模板则使用 `.`。如需任务编排，请自行添加 Turbo 配置。

## 可用插件 {#available-plugins}

所选插件包会被添加为项目依赖，并在 CLI 配置中标记为已启用。起始模板中的 `database` 模块负责创建 Kysely 实例。请通过 [`createExecutor`](/zh/docs/api/executor) 或 [`createORM`](/zh/docs/api/repository) 注册这些插件，以启用其运行时行为。

- `timestamps` - 自动维护 created_at/updated_at
- `soft-delete` - 软删除功能
- `audit` - 审计日志记录
- `rls` - 行级安全（Row-level security）

## 示例 {#examples}

### 交互式模式 {#interactive-mode}

```bash
kysera init
```

### 非交互式模式 {#non-interactive}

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

### JavaScript 项目 {#javascript-projects}

在 Kysera 0.10.7 中，`--no-typescript` 会创建 ESM JavaScript 源文件、`kysera.config.js` 和 `eslint.config.js`。它会省略 `tsconfig.json`、TypeScript 构建与类型检查脚本，以及仅限 TypeScript 的开发依赖。生成的迁移文件采用 `{timestamp}_{name}.js` 命名模式。

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

生成的 `migrate:create` 脚本会自动传入 `--no-ts`。如果直接调用 CLI，请使用 `kysera migrate create create_users --no-ts`。应用入口为 `src/index.js`，`npm run dev` 会使用 Node 的监听模式运行。

## 生成的文件 {#generated-files}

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

迁移状态默认记录在 `migrations` 表中；仅当你需要使用其他表名时再设置 `migrations.tableName`。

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

将此文件复制为 `.env`，并填写现有数据库的连接凭据。CLI 会读取工作目录中的 `.env`，同时保留环境中已设置的变量。独立运行起始模板时会读取 `process.env`。对于编译后的 TypeScript 起始模板，在运行 Node 时请显式加载该文件。

```bash
npm run build
node --env-file=.env dist/index.js
```
