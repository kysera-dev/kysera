---
title: "Node.js、Bun 和 Deno"
description: "跨 JavaScript 运行时运行 Kysera——保障范围、已测试项及各运行时配置指南"
slug: "/zh/docs/guides/runtimes"
locale: "zh"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js、Bun 和 Deno {#node-js-bun-and-deno}

Kysera 支持所有三种服务端 JavaScript 运行时。本指南介绍“跨运行时”在这些包中的具体含义、哪些部分是特定于运行时的（主要是数据库驱动），以及如何在各运行时中引导和配置项目。

## 跨运行时的具体含义 {#what-cross-runtime-means-here}

- **仅支持 ESM。** 每个包都通过 `"type": "module"` 独家提供 ESM 导出——不包含 CommonJS 构建产物。
- **平台无关的构建。** 所有包都打包为纯现代 ESM，未内置特定于 Node 的垫片（shim）或 CJS 互操作代码；任何特定于运行时的内容（Node 内置模块、数据库驱动）均保持在打包产物外部。
- **Kysely 是这 13 个库的 peer dependency。** 请将其与你所用数据库的驱动一同安装。CLI 则直接声明了 Kysely 及其支持的驱动。
- **谨慎使用带 `node:` 前缀的 Node 内置模块**，Node、Bun 和 Deno 均能正确解析：
  - `node:crypto` 用于支持 `@kysera/core/cursor-crypto` 中的签名游标分页，以及 CLI 和 `@kysera/testing` 中的公钥验证。
  - `node:async_hooks` —— `@kysera/rls` 使用其中的 `AsyncLocalStorage` 进行上下文传播。三种运行时均已支持。
- **在环境确实存在差异时采用运行时检测而非假设**：环境变量读取使用 `getEnv`（见下文），而 `@kysera/infra` 的优雅关闭辅助函数会探测进程信号支持情况，若不支持则回退为发出警告并使用手动关闭（`createShutdownController`）。

这些库声明支持 **Node.js >= 22** 和 **Bun >= 1.0**。CLI 及其生成的项目要求 **Node.js >= 22.18.0**。Deno 没有与 `engines` 等价的配置；默认假设使用支持 `npm:` 说明符的近期 Deno 版本。

### 已测试与预期支持 {#tested-vs-expected-to-work}

为了明确保障范围：

- 完整的测试套件（单元测试 + 针对 PostgreSQL、MySQL 和 SQLite 的多数据库集成测试）在 **Node.js** 下运行；CI 使用 Node 22.x 和 24.x。
- **Bun** 和 **Deno** 通过同一个冒烟测试（`test/runtime-compatibility.mjs`）进行验证。该测试会在每种运行时下导入全部 13 个包，并演练对运行时敏感的特性（`node:crypto` 游标签名、`node:async_hooks` RLS 上下文）：

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- 数据库**驱动**仅在 Node 上由自动化测试套件执行。在 Bun 和 Deno 上，下文列出的驱动根据其自身的运行时支持情况预期可以正常工作，但它们不属于本仓库自动化测试矩阵的一部分。

## 环境变量：`getEnv` {#environment-variables-getenv}

来自 `@kysera/core` 的 `getEnv` 可在任意运行时中读取环境变量——在 Node.js 和 Bun 中读取 `process.env`，在 Deno 中调用 `Deno.env.get()`——并在浏览器环境或 Deno 未传入 `--allow-env` 运行时返回 `undefined`（而非抛出异常）：

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## 驱动是特定于运行时的部分 {#drivers-are-the-runtime-specific-part}

Kysera 本身与方言无关；运行时限制源自 Kysely 的方言及其底层驱动。Kysely 0.29 内置了 `PostgresDialect`（`pg`）、`MysqlDialect`（`mysql2`）、`SqliteDialect`（兼容 `better-sqlite3` 的句柄）以及 `MssqlDialect`（`tedious` + `tarn`）。

| 方言 / 驱动 | Node.js ≥ 22 | Bun ≥ 1.0 | Deno |
| ----------- | ------------ | --------- | ---- |
| `PostgresDialect` + `pg` | 本仓库已测试 | 预期可用 | 预期可通过 `npm:pg` 使用 |
| `SqliteDialect` + `better-sqlite3` | 本仓库已测试 | 预期可用（Node-API） | 不推荐（原生插件） |
| `MysqlDialect` + `mysql2` | 本仓库已测试 | 预期可用 | 此处未覆盖 |
| `MssqlDialect` + `tedious` | 支持 | 此处未覆盖 | 此处未覆盖 |

:::tip

在 Bun 上使用 SQLite 时，推荐选择 `better-sqlite3`——它是本仓库测试套件所使用的驱动，Bun 会将其作为常规 Node-API 模块加载。Bun 内置的 `bun:sqlite` 需要使用本项目既不使用也未测试的第三方 Kysely 方言；如果你决定采用，请针对你的业务负载自行验证。

:::

在 Deno 上应避免使用原生插件：请选择网络数据库（通过 `npm:pg` 使用 PostgreSQL 是最直接的路径），而不要使用 SQLite。

## 各运行时引导配置 {#per-runtime-bootstrap}

相同的 Kysera 代码可在任何地方运行；唯一的区别在于驱动导入和连接设置。

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun（通过 better-sqlite3 使用 SQLite） {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

使用 `bun run app.ts` 运行——无需构建步骤，Bun 会直接执行 TypeScript。

### Deno（通过 npm: 说明符使用 PostgreSQL） {#deno-postgresql-via-npm-specifiers}

在解析 `npm:` 导入之前，请将项目的 `.npmrc` 指向 [Omnitron 注册表](/zh/docs/getting-started#prerequisites)，并提交生成的 Deno 锁文件（lockfile）。

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

对于大型项目，可将 `npm:` 说明符移至 `deno.json` 的 `imports` 映射中，这样源文件就能使用裸导入 `kysely` / `@kysera/*`，从而在不同运行时之间保持可移植性。

关于 Deno 的两点说明：

- `getEnv` 需要 `--allow-env` 权限；未授予该权限时，它会返回 `undefined` 而不会抛出异常。
- Deno 要求内置模块导入必须带有 `node:` 前缀。Kysera 发布的构建产物已对此提供保障——构建后的处理步骤会恢复被打包器剥离的前缀——因此 `@kysera/core/cursor-crypto` 和 `@kysera/rls` 可在 Deno 下干净地加载。

## 相关文档 {#related}

- [快速开始](/zh/docs/getting-started)
- [多数据库配置](/zh/docs/guides/multi-database) — 深入了解各特定方言的连接设置
- [生产环境运维](/zh/docs/guides/production) — 健康检查、弹性容错与优雅关闭
- [故障排除](/zh/docs/guides/troubleshooting)
