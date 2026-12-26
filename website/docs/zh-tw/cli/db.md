---
title: "db"
description: "資料庫公用工具指令"
slug: "/zh-tw/docs/cli/db"
locale: "zh-tw"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

資料庫管理公用工具。

## 指令 {#commands}

| 指令      | 說明                          |
| ------------ | ------------------------------------ |
| `seed`       | 執行資料庫 seeder                 |
| `reset`      | 卸除所有資料表並重新執行遷移 |
| `tables`     | 列出資料庫資料表                 |
| `dump`       | 匯出資料庫結構描述與資料 |
| `restore`    | 從傾印檔還原資料庫      |
| `introspect` | 分析資料庫結構描述         |
| `console`    | 互動式資料庫主控台    |

### seed {#seed}

執行資料庫 seeder。

```bash
kysera db seed
```

**選項：**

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

**範例：**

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

使用 `--fresh` 時，CLI 會在進入 seed 交易**之前**清空資料表。`--transaction` 僅涵蓋 seed 函式。請僅在可拋棄的資料庫上使用 `--fresh`。即使指定單一 `--file`，也不會將清理範圍限制在該檔案的目標資料表。

### reset {#reset}

重設資料庫：**卸除每一個資料表**（CASCADE），然後重新執行所有遷移。

```bash
kysera db reset
```

:::danger{title="破壞性操作"}
這並非 truncate 操作 — 所有資料表及其資料都會被卸除，並從遷移重新建置結構描述。無法排除特定資料表。請先進行備份（`kysera db dump -o backup.sql`）。
:::

**選項：**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

列出資料庫資料表。

```bash
kysera db tables
```

**選項：**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**輸出：**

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

匯出資料庫結構描述與資料。

```bash
kysera db dump
```

**選項：**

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

**範例：**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

從傾印檔還原資料庫。

```bash
kysera db restore <file>
```

**選項：**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**範例：**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

內省分析資料庫結構描述並產生 TypeScript 型別。

```bash
kysera db introspect [table]
```

**選項：**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**範例：**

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

互動式資料庫主控台（REPL）。

```bash
kysera db console
```

**選項：**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

破壞性陳述式（DROP、DELETE、TRUNCATE 等）在執行前會提示確認 — `--force` 會略過提示，這正是您在腳本中透過 `-e` 傳入陳述式時所需要的。

**主控台指令：**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**範例：**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## Seed 檔案結構 {#seed-file-structure}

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

執行器會提供帶有 `dryRun`、`verbose`、`factory` 與 `logger` 的 `SeedContext`。CLI 的 dry run 會列出選取的檔案，而不會執行其 seed 函式。此範例也會防範傳入 `dryRun: true` 的直接呼叫。

## 最佳實踐 {#best-practices}

### 1. 為 Seed 使用交易 {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. 排序 Seed 檔案 {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. 在重設前先備份 {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
