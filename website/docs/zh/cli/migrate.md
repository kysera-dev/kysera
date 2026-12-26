---
title: "migrate"
description: "数据库迁移命令"
slug: "/zh/docs/cli/migrate"
locale: "zh"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

数据库迁移管理。这是你日常最常用的命令组：创建迁移文件、执行迁移、检查数据库当前状态，以及在出现问题时进行回滚、纳管或校验。它直接基于 [@kysera/migrations](/zh/docs/api/migrations) 运行器构建，因此使用该库的应用与 CLI 共享一致的行为和同一张追踪表。

## 快速参考 {#quick-reference}

| 命令       | 说明                                                     |
| ---------- | -------------------------------------------------------- |
| `create`   | 创建新的迁移文件                                         |
| `up`       | 执行待处理的迁移                                         |
| `down`     | 回滚迁移（默认：最近一次迁移）                           |
| `status`   | 显示已执行与待处理的迁移                                 |
| `list`     | 列出所有迁移                                             |
| `baseline` | 将迁移标记为已执行但不实际运行                           |
| `verify`   | 校验已执行的迁移与磁盘上的文件是否一致（校验和漂移）     |
| `reset`    | 回滚所有迁移（危险操作！）                               |
| `fresh`    | 删除所有表并重新执行迁移（危险操作！）                   |

## 迁移追踪与锁机制 {#how-runs-are-tracked-and-locked}

- **追踪表** — 已执行的迁移记录在 `migrations` 表中（可通过 `migrations.tableName` 配置）：`name` 作为主键，`executed_at`，以及 CLI 为 `verify` 维护的可空 `checksum` 列。该表结构兼容直接使用 `@kysera/migrations` 创建的表（会原地添加校验和列），也兼容旧版 CLI 创建的表（其额外列会继续被填充）。
- **咨询锁** — 在 PostgreSQL 和 MySQL 上，并发执行会通过数据库咨询锁进行串行化（SQLite 本身是单写者）。第二个 `kysera migrate up` 最多等待 `migrations.lockTimeout`（默认 10 秒），超时后以错误码 `MIGRATION_LOCKED` 失败——绝不会交错运行。可通过 `migrations.lockTable: false` 禁用（不安全）。
- **原子化记录** — 每次迁移都在事务中*连同*追踪表写入一起执行，因此执行中途崩溃不会留下已应用但未记录的迁移。
- **只读操作** — `status`、`list`、`verify` 以及所有 `--dry-run` 均不执行任何写入；它们甚至不会创建追踪表。

## 迁移文件 {#migration-files}

文件位于 `migrations.directory`（默认 `./migrations`）下，命名为 `YYYYMMDDHHMMSS_name.ts`——迁移会按文件名顺序执行，且 `.ts`、`.js` 和 `.mjs` 都会被自动发现。每个迁移文件都必须同时导出 `up` 和 `down`：

```typescript title="migrations/20260802140146_create_users.ts" example
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

TypeScript 迁移文件会直接导入，无需构建步骤。这依赖 Node.js 的类型擦除能力（CLI 要求 Node >= 22.18，该版本已提供此支持；Bun 同样适用），因此请将迁移代码保持在可擦除的 TypeScript 语法范围内：类型注解可以使用，但枚举（enum）和命名空间（namespace）不可用。如果存在同名的两个文件（例如同时有 `.ts` 和 `.js` 副本），则会报错。

## create {#create}

创建一个新的迁移文件。时间戳前缀会自动为你生成。

```bash
kysera migrate create add_users_table
```

**选项：**

| 选项                    | 说明                                                       |
| ----------------------- | ---------------------------------------------------------- |
| `-d, --dir <path>`      | 迁移目录（默认：`./migrations`）                           |
| `--directory <path>`    | `--dir` 的别名                                             |
| `-t, --template <type>` | 迁移模板（默认：`default`）                                |
| `--ts` / `--no-ts`      | 生成 TypeScript（默认）或 JavaScript                       |
| `--table <name>`        | 基于表的模板所用的表名                                     |
| `--columns <list>`      | 逗号分隔的列定义（`name:type:nullable:default`）           |
| `--json`                | 以 JSON 格式输出 `{ name, filename, path, template, timestamp }` |

:::note
`migrate create` 接受 `--dir` 或 `--directory`。同时指定两者时，显式传入的 `--dir` 优先生效。此命令会忽略 `migrations.directory` 配置，而其他所有 migrate 命令都会遵循该配置。
:::

**模板：** `default`、`create-table`、`alter-table`、`add-columns`、`drop-columns`、`create-index`、`drop-index`、`add-foreign-key`、`seed-data`。`alter-table`、`add-columns`、`drop-columns` 和 `add-foreign-key` 模板需要 `--table`；省略 `--table` 时，`create-table` 会根据迁移名称推导表名（`add_posts` → `posts`）。

对于 `seed-data`，请指定 `--table` 并在 `up` 中填入数据行。生成的 `down` 会默认抛出异常，直到你将其保护逻辑替换为精确针对这些数据行的回滚逻辑。请记录稳定的标识符，并在应用迁移前于隔离数据库中测试正反两个方向。

**示例：**

```bash
# Empty up/down skeleton
kysera migrate create add_users_table

# Create-table skeleton with columns
kysera migrate create create_posts --template create-table --table posts \
  --columns "title:varchar(255),body:text:nullable,views:integer::0"

# JavaScript migration
kysera migrate create add_flags --no-ts
```

## up {#up}

按从旧到新的顺序执行待处理的迁移。

```bash
kysera migrate up
```

**选项：**

| 选项                   | 说明                                    |
| ---------------------- | --------------------------------------- |
| `-t, --to <migration>` | 向上迁移至指定迁移（包含该迁移）        |
| `--steps <number>`     | 要执行的迁移数量                        |
| `--count <number>`     | `--steps` 的别名                        |
| `--dry-run`            | 显示执行计划而不修改数据库              |
| `-v, --verbose`        | 显示详细输出                            |
| `-c, --config <path>`  | 配置文件路径                            |
| `--json`               | 以 JSON 格式输出结果                    |
| `-s, --schema <name>`  | PostgreSQL schema 名称（默认：`public`） |

**示例：**

```bash
# Run everything pending
kysera migrate up

# Only the next two
kysera migrate up --steps 2

# Everything up to and including a target
kysera migrate up --to 20260802140146_add_posts

# See the plan first
kysera migrate up --dry-run
```

进度信息会输出到 stderr，每个迁移占一行：

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**JSON 输出格式** — 实际执行会输出 `{ executed, count, duration, dryRun: false }`；空运行（dry run）会输出执行计划：

```bash
$ kysera migrate up --dry-run --json
{
  "dryRun": true,
  "count": 2,
  "plan": [
    { "name": "20260802140146_add_posts", "path": "/work/my-app/migrations/20260802140146_add_posts.ts" },
    { "name": "20260802140146_add_users", "path": "/work/my-app/migrations/20260802140146_add_users.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

如果某个迁移失败，执行会立即停止（已应用的迁移会保持已应用状态——每个迁移都在各自的事务中运行），错误信息会准确列出失败前已应用的迁移、仍待执行的迁移，以及失败的文件路径。

:::note{title="up --force 已移除"}
旧版 CLI 中曾有 `up --force` 标志；重构后的运行器不再为 `up` 提供强制模式——请修复失败的迁移后重新执行。
:::

## down {#down}

按从新到旧的顺序回滚迁移。**默认仅回滚最近一次迁移。**

```bash
kysera migrate down
```

**选项：**

| 选项                   | 说明                                    |
| ---------------------- | --------------------------------------- |
| `--steps <number>`     | 要回滚的迁移数量                        |
| `--count <number>`     | `--steps` 的别名                        |
| `-t, --to <migration>` | 回滚指定迁移*之后*的所有迁移            |
| `--all`                | 回滚所有迁移                            |
| `--dry-run`            | 显示回滚计划而不修改数据库              |
| `-v, --verbose`        | 显示详细输出                            |
| `-c, --config <path>`  | 配置文件路径                            |
| `--force`              | 跳过确认提示（供 `--all` 使用）         |
| `--json`               | 以 JSON 格式输出结果                    |
| `-s, --schema <name>`  | PostgreSQL schema 名称（默认：`public`） |

**示例：**

```bash
# Rollback the most recent migration (no prompt)
kysera migrate down

# Rollback the last three
kysera migrate down --steps 3

# Rollback everything applied after a target (the target itself stays)
kysera migrate down --to 20260802140146_add_posts

# Rollback everything — prompts in a terminal, requires --force headless
kysera migrate down --all --force

# Preview
kysera migrate down --dry-run
```

**JSON 输出格式** — 实际执行输出 `{ rolledBack, count, duration, dryRun: false }`；空运行（dry run）的输出结构与 `up --dry-run --json` 相同，均为 `{ dryRun: true, count, plan, table, dialect }`。

:::warning{title="回滚语义"}
- 不带任何选项的 `down` 会精确回滚**一个**迁移——且不会弹出确认提示。如果你不确定最顶部是哪个迁移，请先使用 `--dry-run`。
- `--to <name>` 会回滚在 `<name>` *之后*执行的所有迁移，使 `<name>` 本身保持已应用状态。
- `--all` 受安全保护：在 TTY 终端下会提示确认，在 CI/管道/JSON 模式下若未提供 `--force` 则会直接**失败**——破坏性操作绝不会自动继续。
- 如果已记录迁移的文件已被删除，`down` 会拒绝执行（`FILE_NOT_FOUND`），而不会静默跳过并导致 schema 与追踪记录不同步。请恢复该文件，或使用 `baseline` 纳管当前状态。
:::

## status {#status}

显示已执行与待处理的迁移。只读操作。

```bash
kysera migrate status
```

**选项：**

| 选项                  | 说明                                    |
| --------------------- | --------------------------------------- |
| `--json`              | 以 JSON 格式输出                        |
| `-v, --verbose`       | 显示方言/schema/目录/表详细信息         |
| `-c, --config <path>` | 配置文件路径                            |
| `-s, --schema <name>` | PostgreSQL schema 名称（默认：`public`） |

文本输出会列出已执行的迁移（附带时间戳，并标记文件已丢失的迁移）以及待处理的迁移。JSON 输出结构稳定，适合 CI 消费：

```bash
$ kysera migrate status --json
{
  "total": 2,
  "executed": [
    {
      "name": "20260802140146_add_posts",
      "executedAt": "2026-08-02T08:01:47.000Z",
      "checksum": "818423de0f33a778218558a64d0524c3e95193aa..."
    }
  ],
  "pending": [
    { "name": "20260802150000_add_comments", "path": "/work/my-app/migrations/20260802150000_add_comments.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

使用 `--verbose --json` 时会附加一个 `database` 对象（包含 dialect、schema、connection）——连接字符串中的凭据始终会被脱敏。

## list {#list}

列出迁移，支持按状态过滤。只读操作；即使迁移目录尚不存在，也能在无可达数据库的情况下运行（输出 `[]`）。

```bash
kysera migrate list
```

**选项：**

| 选项                  | 说明                                    |
| --------------------- | --------------------------------------- |
| `--pending`           | 仅显示待处理的迁移                      |
| `--executed`          | 仅显示已执行的迁移                      |
| `--json`              | 以 JSON 格式输出                        |
| `-c, --config <path>` | 配置文件路径                            |
| `-s, --schema <name>` | PostgreSQL schema 名称（默认：`public`） |

`list --json` 返回一个扁平**数组**——每个迁移对应一个条目：

```bash
$ kysera migrate list --json
[
  {
    "name": "20260802140146_add_posts",
    "timestamp": "20260802140146",
    "status": "executed",
    "executedAt": "2026-08-02T08:01:47.000Z",
    "path": "/work/my-app/migrations/20260802140146_add_posts.ts"
  }
]
```

## baseline {#baseline}

将迁移标记为已执行**但不实际运行它们**——用于纳管已经存在的 schema（通过手动创建、其他工具创建或数据库恢复而来）。

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**选项：**

| 选项                  | 说明                                    |
| --------------------- | --------------------------------------- |
| `--all`               | 为所有待处理的迁移建立基线              |
| `-v, --verbose`       | 显示详细输出                            |
| `-c, --config <path>` | 配置文件路径                            |
| `--json`              | 以 JSON 格式输出结果                    |
| `-s, --schema <name>` | PostgreSQL schema 名称（默认：`public`） |

已执行的迁移名称会被跳过（仅报告，不作为错误）；未知的名称会导致失败，并列出可用的迁移。JSON 输出格式：`{ marked, skipped, count, table, dialect }`。

**典型流程——纳管现有数据库：**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

使用执行时记录的 SHA-256 校验和，将已执行的迁移与磁盘上的文件进行比对。这可以防止迁移历史被篡改：如果迁移在执行*之后*被修改过，就意味着文件不再反映数据库实际经历的变更。

```bash
kysera migrate verify
```

**选项：**

| 选项 | 说明 |
| --------------------- | --------------------------------------------------------------- |
| `--update` | 为尚无校验和的已执行记录存储当前文件的校验和 |
| `-v, --verbose` | 显示详细输出 |
| `-c, --config <path>` | 配置文件路径 |
| `--json` | 以 JSON 格式输出结果 |
| `-s, --schema <name>` | PostgreSQL schema 名称（默认：`public`） |

存在三种检查结果：

| 类型 | 含义 | 是否导致检查失败 |
| ------------------ | ------------------------------------------------------------ | --------------- |
| `modified` | 文件内容与执行时记录的校验和不一致 | 是 |
| `missing_file` | 已执行的迁移对应的文件已不存在 | 是 |
| `unknown_checksum` | 记录早于校验和功能引入时间（旧版 CLI 或由库直接写入） | 否（仅警告） |

发现偏移时，该命令会以退出码 `1` 退出，并返回错误码 `MIGRATION_DRIFT`。尚无校验和的记录可通过 `--update` 采纳当前文件的哈希值（已存在的不匹配校验和绝不会被覆盖）。

```bash
$ kysera migrate verify --json
{
  "ok": true,
  "checked": 2,
  "pending": 0,
  "adopted": [],
  "issues": [],
  "table": "migrations",
  "dialect": "postgres"
}
```

## reset {#reset}

回滚**所有**迁移。还可在回滚后按需重新运行迁移并填充种子数据。

```bash
kysera migrate reset --force
```

**选项：**

| 选项 | 说明 |
| --------------------- | ----------------------------------------- |
| `--force` | 跳过确认提示 |
| `--run` | 重置后重新运行迁移 |
| `--seed` | 重置后运行种子数据填充 |
| `-c, --config <path>` | 配置文件路径 |
| `-v, --verbose` | 显示详细输出 |
| `--json` | 以 JSON 格式输出结果 |
| `-s, --schema <name>` | PostgreSQL schema 名称（默认：`public`） |

## fresh {#fresh}

删除 schema 中的**所有表**（不仅限于通过迁移创建的表），然后从头运行所有迁移。

```bash
kysera migrate fresh --force
```

**选项：**

| 选项 | 说明 |
| --------------------- | ----------------------------------------- |
| `--seed` | 迁移完成后运行种子数据填充 |
| `--force` | 跳过确认提示 |
| `-c, --config <path>` | 配置文件路径 |
| `-v, --verbose` | 显示详细输出 |
| `--json` | 以 JSON 格式输出结果 |
| `-s, --schema <name>` | PostgreSQL schema 名称（默认：`public`） |

:::danger{title="reset 和 fresh 会销毁数据"}
`reset` 会按逆序执行每一个 `down()`；`fresh` 会删除目标 schema 中的所有表（在 PostgreSQL 上为 CASCADE），包括并非由迁移创建的表。两者在 TTY 环境下都会提示确认，而在无头（headless）模式下**若未指定 `--force` 则会失败**。操作前请先做好备份（`kysera db dump -o backup.sql`）。
:::

## CI 实践方案 {#ci-recipes}

```bash
# Fail the pipeline when migrations are pending
test "$(kysera migrate status --json | jq '.pending | length')" -eq 0

# Detect migration-history tampering
kysera migrate verify        # exits 1 on drift

# Review what a deploy would do
kysera migrate up --dry-run --json | jq -r '.plan[].name'

# Apply, with machine-readable result
kysera migrate up --json
```

在 PostgreSQL/MySQL 上并发执行部署任务是安全的：咨询锁（advisory lock）会让第二个运行器等待，如果第一个运行器在 `migrations.lockTimeout` 之后仍未完成，第二个运行器就会以 `MIGRATION_LOCKED` 错误失败（在 `--json` 模式下也会作为 `error.code` 输出到 stderr）。

## 多租户 Schema {#multi-tenant-schemas}

每个子命令都支持通过 `-s, --schema <name>` 参数在 `public` 之外的 PostgreSQL schema 上执行操作——每个 schema 都会拥有独立的迁移追踪表。优先级顺序为：`--schema` 参数 > `migrations.schema` > `database.schema` > `public`。关于如何初始化租户 schema，请参阅 [schema](/zh/docs/cli/schema)。

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## 另请参阅 {#see-also}

- [@kysera/migrations](/zh/docs/api/migrations) — CLI 所基于的库级迁移运行器
- [db](/zh/docs/cli/db) — 在破坏性操作前后进行转储与恢复
- [doctor](/zh/docs/cli/doctor) — 包含迁移状态检查
- [配置](/zh/docs/cli/configuration) — `migrations.*` 相关配置
