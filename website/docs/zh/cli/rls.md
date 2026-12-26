---
title: "rls"
description: "生成原生 PostgreSQL 行级安全策略"
slug: "/zh/docs/cli/rls"
locale: "zh"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

用于生成原生 PostgreSQL 策略的行级安全（Row-Level Security）工具。当你使用 [@kysera/rls](/zh/docs/plugins/rls) 中的 `defineRLSSchema` 定义策略时，插件可以在 ORM 层强制执行这些策略——但 PostgreSQL 也可以通过 `CREATE POLICY` 在数据库自身强制执行它们。这些命令会将你的 RLS schema 模块转换为对应的原生 SQL：`rls generate` 用于输出（或写入）原始语句，`rls migration` 则将其封装为可直接运行的 Kysely 迁移文件。

这两个命令都不会连接数据库——它们仅加载你的配置（用于确认方言为 PostgreSQL）以及你的 schema 模块。

## 快速参考 {#quick-reference}

| 命令                           | 说明                                                       |
| ------------------------------ | ---------------------------------------------------------- |
| `rls generate <schema-module>` | 从 RLS schema 模块生成原生 PostgreSQL RLS 语句             |
| `rls migration <schema-module>`| 生成用于应用这些策略的 Kysely 迁移文件                     |

:::warning{title="仅支持 PostgreSQL"}
原生 RLS 面向 PostgreSQL 的行级安全特性。若配置为任何其他方言，这两个命令都会直接前置失败（`RLS_DIALECT_ERROR`）。对于 MySQL 和 SQLite，请改用 `@kysera/rls` 提供的 ORM 层 `rlsPlugin()`。
:::

## Schema 模块 {#the-schema-module}

这两个命令均接收一个模块路径，该模块需默认导出 `defineRLSSchema(...)` 的结果（同时支持具名导出 `rlsSchema` 或 `schema` 作为回退）。只有包含原生 SQL（位于 `using` 和/或 `withCheck` 中）的策略才会生成 `CREATE POLICY` 语句——仅限 ORM 层的策略（`filter`/`validate`，或不带 SQL 的函数条件）将被跳过并附带提示信息。

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="condition 为必填项"}
`defineRLSSchema` 会校验每条策略并要求提供 `condition`（供 ORM 插件求值的规则——函数或字符串）。对于仅作为原生 SQL 存在的策略，请传入 `condition: ''` 并把 SQL 放在 `using`/`withCheck` 中。
:::

模块加载规则：

- 已编译的 `.js`/`.mjs`/`.cjs` 模块始终可以加载。
- 当运行时支持导入 TypeScript 时——Node.js >= 22.18（可擦除语法的类型剥离）或 Bun——可加载 `.ts`/`.mts` 模块。由于 CLI 本身要求 Node >= 22.18，普通带类型注解的模块可开箱即用；使用不可擦除语法（enum、namespace）的模块必须先编译。
- 模块自身的导入必须能够解析——你的项目中必须安装 `@kysera/rls`。

## rls generate {#rls-generate}

将原生 SQL 输出到标准输出（stdout），或写入文件。

```bash
kysera rls generate ./rls/schema.ts
```

### 选项 {#options}

| 选项                       | 说明                                                               |
| -------------------------- | ------------------------------------------------------------------ |
| `-o, --output <file>`      | 将 SQL 写入文件而非标准输出                                        |
| `--drop`                   | 生成 DROP/DISABLE 语句而非 CREATE/ENABLE                           |
| `--functions`              | 在开头附加 RLS 上下文辅助函数（`rls_current_user_id` 等）          |
| `-s, --schema <name>`      | PostgreSQL schema 名称（默认：`public`）                           |
| `--policy-prefix <prefix>` | 生成的策略名称前缀（默认：`rls`）                                  |
| `--no-force`               | 跳过 `FORCE ROW LEVEL SECURITY`（表所有者将绕过 RLS）              |
| `--json`                   | 以 JSON 格式输出 `{ statements: [...] }`                           |
| `-c, --config <path>`      | 配置文件路径                                                       |

### 示例 {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

除非策略自行设置了 `name`，否则策略名称遵循 `<prefix>_<table>_<type>_<index>` 格式。

对于多条命令，第一条策略保留基础名称，后续命令会附加诸如 `_update` 的后缀。全部四个不同命令会生成一条 `FOR ALL` 策略。

回滚时请使用相同的 schema 和选项。`--drop` 命令仅针对根据该 schema 生成的策略名称（包括显式指定的名称）。如果表上仍存在其他策略，行级安全将保持启用状态。

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` 会在开头附加供策略基于其构建的 `STABLE` SQL 辅助函数（`rls_current_user_id()`、`rls_current_tenant_id()`、`rls_current_roles()`、`rls_has_role()`、`rls_current_permissions()`、`rls_has_permission()`），每个函数均读取对应的 `app.*` 会话变量。该选项不能与 `--drop` 组合使用。

使用 `-o/--output` 时，系统会按需创建目标目录并将摘要输出到标准输出；全局选项 `--dry-run` 会报告将要写入的内容而不实际修改文件。

:::warning{title="默认启用 FORCE"}
生成的 SQL 包含 `FORCE ROW LEVEL SECURITY`，因此即便是表所有者也会受这些策略约束。如果你的应用以表所有者角色连接且必须绕过 RLS，请传入 `--no-force`——并充分了解这对策略强制执行的影响。
:::

## rls migration {#rls-migration}

生成 Kysely 迁移文件而非原始 SQL——将相同的语句封装在 `up()`/`down()` 中，并与你的其他迁移文件一起写入迁移目录。

```bash
kysera rls migration ./rls/schema.ts
```

### 选项 {#options-1}

| 选项                       | 说明                                                   |
| -------------------------- | ------------------------------------------------------ |
| `-d, --dir <path>`         | 迁移目录（默认：从配置中读取）                         |
| `-n, --name <name>`        | 迁移名称（默认：`rls_policies`）                       |
| `-s, --schema <name>`      | PostgreSQL schema 名称（默认：`public`）               |
| `--policy-prefix <prefix>` | 生成的策略名称前缀（默认：`rls`）                      |
| `--no-force`               | 跳过 `FORCE ROW LEVEL SECURITY`（表所有者将绕过 RLS）  |
| `--no-functions`           | 在迁移中省略 RLS 上下文辅助函数                        |
| `-c, --config <path>`      | 配置文件路径                                           |

### 示例 {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

文件命名为 `<timestamp>_<name>.ts`，与 `kysera migrate create` 的命名格式一致，因此 [`kysera migrate up`](/zh/docs/cli/migrate) 会按顺序识别并执行它。其 `up()` 会创建上下文函数（除非指定 `--no-functions`）、启用行级安全并创建策略；`down()` 则将它们全部删除。如果同名文件已存在，命令将失败而不会覆盖；全局 `--dry-run` 可在不写入文件的情况下进行预览。

请注意两者默认行为是有意区分的：`rls generate` 默认省略辅助函数（除非传入 `--functions`），而 `rls migration` 默认包含辅助函数（除非传入 `--no-functions`）——因为迁移文件应当是自包含的。

## 典型工作流 {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## 另请参阅 {#see-also}

- [@kysera/rls 插件](/zh/docs/plugins/rls) — 同一 schema 的 ORM 层强制执行，以及如何设置会话上下文
- [migrate](/zh/docs/cli/migrate) — 应用生成的迁移
- [schema](/zh/docs/cli/schema) — 多租户独立 schema 管理，另一种隔离策略
