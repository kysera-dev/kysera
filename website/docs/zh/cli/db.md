---
title: "db"
description: "数据库实用命令"
slug: "/zh/docs/cli/db"
locale: "zh"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

数据库管理工具。

## 命令 {#commands}

| 命令 | 说明 |
| --- | --- |
| `seed` | 运行数据库 Seeder |
| `reset` | 删除所有表并重新运行迁移 |
| `tables` | 列出数据库表 |
| `dump` | 导出数据库表结构和数据 |
| `restore` | 从导出文件恢复数据库 |
| `introspect` | 分析数据库表结构 |
| `console` | 交互式数据库控制台 |

### seed {#seed}

运行数据库 Seeder。

```bash
kysera db seed
```

**选项：**

```
-f, --file <path>         Specific seed file to run
-d, --directory <path>    Seed directory (default: ./seeds)
--fresh                   Clear tables before seeding (destructive)
--dry-run                 Show what would execute
--transaction             Run in single transaction
-v, --verbose             Detailed output
--json                    Output results as JSON
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**示例：**

```bash
# Run all seeds
kysera db seed

# Run specific seed file
kysera db seed --file seeds/users.ts

# Preview the destructive reset on a disposable database
kysera db seed --fresh --dry-run

# Preview
kysera db seed --dry-run
```

使用 `--fresh` 时，CLI 会在进入 seed 事务**之前**清空表。`--transaction` 仅覆盖 seed 函数本身。请仅在可丢弃的数据库上使用 `--fresh`。即使指定了单个 `--file`，也不会将清理范围限制为该文件的目标表。

### reset {#reset}

重置数据库：**删除每张表**（CASCADE），然后重新运行所有迁移。

```bash
kysera db reset
```

:::danger{title="破坏性操作"}
这不是 truncate 操作 —— 所有表及其数据都将被删除，然后根据迁移重建表结构。无法排除特定表。请先进行备份（`kysera db dump -o backup.sql`）。
:::

**选项：**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

列出数据库表。

```bash
kysera db tables
```

**选项：**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**输出：**

```
Database Tables
===============

users (4 columns)
  id          serial       PRIMARY KEY
  email       varchar(255) NOT NULL UNIQUE
  name        varchar(100) NOT NULL
  created_at  timestamp    NOT NULL

posts (5 columns)
  id          serial       PRIMARY KEY
  user_id     integer      REFERENCES users(id)
  title       varchar(255) NOT NULL
  content     text
  created_at  timestamp    NOT NULL

Total: 2 tables
```

### dump {#dump}

导出数据库表结构和数据。

```bash
kysera db dump
```

**选项：**

```
-o, --output <file>       Output file path
-t, --tables <list>       Comma-separated table names
--data-only               Export data only (no schema)
--schema-only             Export schema only (no data)
-f, --format <type>       Format: sql, json (default: sql)
--json                    Output dump summary as JSON
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**示例：**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

从导出文件恢复数据库。

```bash
kysera db restore <file>
```

**选项：**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**示例：**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

内省数据库表结构并生成 TypeScript 类型。

```bash
kysera db introspect [table]
```

**选项：**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**示例：**

```bash
# List all tables with summary
kysera db introspect

# Introspect specific table
kysera db introspect users

# Show detailed information with TypeScript types
kysera db introspect users --detailed

# Output as JSON
kysera db introspect --json

# Introspect in specific schema
kysera db introspect --schema tenant_acme
```

### console {#console}

交互式数据库控制台（REPL）。

```bash
kysera db console
```

**选项：**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

破坏性语句（DROP、DELETE、TRUNCATE 等）在执行前会提示确认 —— `--force` 会跳过该提示，在脚本中通过 `-e` 管道传入语句时需要此选项。

**控制台命令：**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**示例：**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Seed 文件结构 {#seed-file-structure}

```typescript example standalone
// seeds/users.ts
import type { Kysely } from 'kysely'
import type { SeedContext } from '@kysera/cli'

interface SeedDatabase {
  users: { email: string; name: string }
}

export async function seed(db: Kysely<SeedDatabase>, context?: SeedContext): Promise<void> {
  if (context?.dryRun) return
  await db
    .insertInto('users')
    .values([
      { email: 'admin@example.com', name: 'Admin' },
      { email: 'user@example.com', name: 'User' }
    ])
    .execute()
}
```

运行器会向 `SeedContext` 提供 `dryRun`、`verbose`、`factory` 和 `logger`。CLI 的 dry run 会列出所选文件而不会执行它们的 seed 函数。此示例还对直接传入 `dryRun: true` 的调用进行了防护。

## 最佳实践 {#best-practices}

### 1. 为 Seed 使用事务 {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. 排序 Seed 文件 {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. 重置前先备份 {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
