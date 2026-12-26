---
title: "db"
description: "データベースユーティリティコマンド"
slug: "/ja/docs/cli/db"
locale: "ja"
canonicalId: "cli/db"
canonicalSha256: "a700c3d6b9f4ae23"
---

# kysera db {#kysera-db}

データベース管理ユーティリティ。

## コマンド {#commands}

| コマンド     | 説明                                                   |
| ------------ | ------------------------------------------------------ |
| `seed`       | データベースシーダーを実行                             |
| `reset`      | すべてのテーブルを削除し、マイグレーションを再実行     |
| `tables`     | データベースのテーブル一覧を表示                       |
| `dump`       | データベースのスキーマとデータをエクスポート           |
| `restore`    | ダンプからデータベースを復元                           |
| `introspect` | データベーススキーマを解析                             |
| `console`    | インタラクティブなデータベースコンソール               |

### seed {#seed}

データベースシーダーを実行します。

```bash
kysera db seed
```

**オプション:**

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

**使用例:**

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

`--fresh` を指定すると、CLI はシードトランザクションに入る**前**にテーブルをクリアします。`--transaction` はシード関数のみを対象とします。`--fresh` は使い捨てのデータベースでのみ使用してください。単一の `--file` を指定しても、クリーンアップの対象はそのファイルの対象テーブルに限定されません。

### reset {#reset}

データベースをリセットします: **すべてのテーブルを削除**（CASCADE）し、すべてのマイグレーションを再実行します。

```bash
kysera db reset
```

:::danger{title="破壊的操作"}
これは truncate ではありません — すべてのテーブルとそのデータが削除され、マイグレーションからスキーマが再構築されます。特定のテーブルを除外する方法はありません。先にバックアップを取得してください（`kysera db dump -o backup.sql`）。
:::

**オプション:**

```
--force                   Skip confirmation prompt
--seed                    Run seeds after reset
-c, --config <path>       Path to configuration file
-v, --verbose             Show detailed output
-s, --schema <name>       PostgreSQL schema name (default: public)
```

### tables {#tables}

データベースのテーブル一覧を表示します。

```bash
kysera db tables
```

**オプション:**

```
--json                    Output as JSON
-v, --verbose             Show column details
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**出力:**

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

データベースのスキーマとデータをエクスポートします。

```bash
kysera db dump
```

**オプション:**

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

**使用例:**

```bash
# Full dump
kysera db dump -o backup.sql

# Schema only
kysera db dump --schema-only -o schema.sql

# Data only as JSON
kysera db dump --data-only --format json -o data.json
```

### restore {#restore}

ダンプからデータベースを復元します。

```bash
kysera db restore <file>
```

**オプション:**

```
--force                   Skip confirmation prompt
-c, --config <path>       Path to configuration file
```

**使用例:**

```bash
# Restore from SQL dump
kysera db restore backup.sql

# Restore from JSON dump
kysera db restore data.json

# Restore without confirmation
kysera db restore backup.sql --force
```

### introspect {#introspect}

データベーススキーマをイントロスペクションし、TypeScript 型を生成します。

```bash
kysera db introspect [table]
```

**オプション:**

```
--json                    Output as JSON
--detailed                Show detailed information with TypeScript types
-c, --config <path>       Path to configuration file
-s, --schema <name>       PostgreSQL schema name (default: public)
```

**使用例:**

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

インタラクティブなデータベースコンソール（REPL）。

```bash
kysera db console
```

**オプション:**

```
-e, --execute <sql>       Execute SQL query and exit
--force                   Skip confirmation for destructive queries
-c, --config <path>       Path to configuration file
```

破壊的なステートメント（DROP、DELETE、TRUNCATE など）は実行前に確認プロンプトを表示します — `--force` はこのプロンプトをスキップするため、スクリプト内で `-e` 経由でステートメントをパイプする場合に必要です。

**コンソールコマンド:**

```
.help, .h                 Show help
.exit, .quit, .q          Exit the console
.tables, .t               List all tables
.describe, .d <table>     Describe table structure
.indexes, .i <table>      Show table indexes
.count, .c <table>        Count rows in table
.clear, .cls              Clear the screen
```

**使用例:**

```bash
# Open interactive console
kysera db console

# Execute single query
kysera db console -e "SELECT * FROM users LIMIT 5"
```

## シードファイルの構造 {#seed-file-structure}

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

ランナーは `dryRun`、`verbose`、`factory`、`logger` を含む `SeedContext` を渡します。CLI のドライランでは、シード関数を実行せずに選択されたファイルのみを一覧表示します。この例では、`dryRun: true` を渡す直接呼び出しもガードしています。

## ベストプラクティス {#best-practices}

### 1. シードにトランザクションを使用する {#1-use-transactions-for-seeds}

```bash
kysera db seed --transaction
```

### 2. シードファイルの順序付け {#2-order-seed-files}

```text
seeds/
├── 01_users.ts
├── 02_posts.ts
└── 03_comments.ts
```

### 3. リセット前にバックアップを取る {#3-backup-before-reset}

```bash
kysera db dump -o backup.sql
kysera db reset --force
```
