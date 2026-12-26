---
title: "schema コマンド"
description: "PostgreSQL スキーマ管理コマンド"
slug: "/ja/docs/cli/schema"
locale: "ja"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

マルチテナントおよびモジュラーデータベースアーキテクチャ向けの PostgreSQL スキーマ管理コマンドです。

:::info{title="PostgreSQL のみ"}
スキーマ管理コマンドは PostgreSQL データベースでのみ利用できます。SQLite はスキーマをサポートしておらず、MySQL では同等の概念としてデータベースを使用します。
:::

## コマンド {#commands}

| コマンド  | 説明                                       |
| --------- | ------------------------------------------ |
| `list`    | すべてのデータベーススキーマを一覧表示     |
| `create`  | 新しいデータベーススキーマを作成           |
| `drop`    | データベーススキーマを削除                 |
| `info`    | スキーマの詳細情報を表示                   |
| `clone`   | スキーマ構造を新しいスキーマにクローン     |
| `compare` | 2 つのスキーマを比較して差分を表示         |

---

### list {#list}

すべてのデータベーススキーマを一覧表示します。

```bash
kysera schema list
```

**オプション:**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**例:**

```bash
# List all schemas
kysera schema list

# Show detailed information
kysera schema list --verbose

# Only tenant schemas
kysera schema list --tenant

# JSON output
kysera schema list --json
```

**出力:**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**詳細出力:**

```
Database Schemas

name           tables  owner      size      tenant
─────────────────────────────────────────────────────
public         12      postgres   4.25 MB   -
auth           5       postgres   1.12 MB   -
tenant_acme    15      app_user   2.34 MB   acme
tenant_globex  15      app_user   1.87 MB   globex
```

---

### create {#create}

新しいデータベーススキーマを作成します。

```bash
kysera schema create <name>
```

**引数:**

- `name` - 作成するスキーマ名（必須）

**オプション:**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**例:**

```bash
# Create a schema
kysera schema create auth

# Create without confirmation
kysera schema create auth --force

# Create tenant schema (--tenant overrides <name>, resolving to tenant_<id>)
kysera schema create acme --tenant acme
# Creates schema: tenant_acme

# Create if not exists
kysera schema create auth --if-not-exists
```

**テナントスキーマの作成:**

位置引数 `<name>` は常に必須です。`--tenant <id>` も指定された場合は `--tenant` が優先され、スキーマは `tenant_<id>` として作成されます:

```bash
kysera schema create 123 --tenant 123
# Output:
# Schema 'tenant_123' created successfully
#
# Tenant schema created with naming convention:
#   Schema: tenant_123
#   Tenant ID: 123
#
# Next steps:
#   1. Run migrations in the new schema:
#      kysera migrate up --schema tenant_123
#   2. Or clone from a template schema:
#      kysera schema clone template tenant_123
```

---

### drop {#drop}

データベーススキーマを削除します。

```bash
kysera schema drop <name>
```

**引数:**

- `name` - 削除するスキーマ名

**オプション:**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**保護されたスキーマ:**

以下のスキーマは削除できません:

- `public`
- `pg_catalog`
- `information_schema`

**例:**

```bash
# Drop a schema (requires confirmation)
kysera schema drop old_tenant

# Drop with CASCADE (drops all contained objects)
kysera schema drop old_tenant --cascade

# Drop without confirmation
kysera schema drop old_tenant --cascade --force

# Drop if exists (no error if not found)
kysera schema drop old_tenant --if-exists
```

**確認出力:**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

スキーマの詳細情報を表示します。

```bash
kysera schema info <name>
```

**引数:**

- `name` - スキーマ名

**オプション:**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**例:**

```bash
# Basic info
kysera schema info public

# With indexes
kysera schema info public --indexes

# With foreign keys
kysera schema info public --foreign-keys

# Full details
kysera schema info public --verbose

# JSON output
kysera schema info public --json
```

**出力:**

```
Schema: public
──────────────────────────────────────────────────

General Information:
  Owner: postgres
  Tables: 12
  Size: 4.25 MB

Tables:
  - users
  - posts
  - comments
  - categories
  - tags
  - post_tags

Commands:
  Clone: kysera schema clone public <target>
  Drop: kysera schema drop public --cascade
  Compare: kysera schema compare public <other>
```

**詳細出力（--verbose 指定時）:**

```
Schema: tenant_acme
──────────────────────────────────────────────────

General Information:
  Owner: app_user
  Tables: 15
  Size: 2.34 MB

Tenant Information:
  Tenant ID: acme
  Schema Pattern: tenant_<id>

Tables:
  - users
  - posts
  - comments
  ...

Indexes:
table       index              type    unique  primary  columns
────────────────────────────────────────────────────────────────
users       users_pkey         btree   Yes     Yes      id
users       users_email_idx    btree   Yes     No       email
posts       posts_pkey         btree   Yes     Yes      id
posts       posts_user_id_idx  btree   No      No       user_id

Foreign Keys:
constraint          table    column    references                 onDelete  onUpdate
──────────────────────────────────────────────────────────────────────────────────────
posts_user_id_fkey  posts    user_id   public.users.id            CASCADE   CASCADE
comments_post_fkey  comments post_id   public.posts.id            CASCADE   CASCADE
```

---

### clone {#clone}

スキーマの構造（およびオプションでデータ）を新しいスキーマにクローンします。

```bash
kysera schema clone <source> <target>
```

**引数:**

- `source` - コピー元スキーマ名（必須）
- `target` - コピー先スキーマ名（必須）

**オプション:**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**例:**

```bash
# Clone structure only
kysera schema clone template new_tenant

# Clone with data
kysera schema clone template new_tenant --include-data

# Clone as tenant schema (--tenant overrides <target>, resolving to tenant_<id>)
kysera schema clone template acme --tenant acme
# Creates: tenant_acme

# Exclude certain tables
kysera schema clone template new_tenant --exclude logs sessions

# Without confirmation
kysera schema clone template new_tenant --force
```

**確認出力:**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**成功時の出力:**

```
Schema 'template' cloned to 'tenant_acme' successfully

Clone Summary:
  Tables cloned: 15
  Size: 48 KB

Tenant schema created:
  Schema: tenant_acme
  Tenant ID: acme

Next steps:
  View schema: kysera schema info tenant_acme
  Run queries: kysera query --schema tenant_acme
```

---

### compare {#compare}

2 つのスキーマを比較して差分を表示します。

```bash
kysera schema compare <schema1> <schema2>
```

**引数:**

- `schema1` - 1 つ目のスキーマ名
- `schema2` - 2 つ目のスキーマ名

**オプション:**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**例:**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**出力:**

```
Schema Comparison
============================================================

Schema Overview:

  template                       tenant_acme
  ------------------------------ ------------------------------
  Tables: 15                     Tables: 16
  Size: 1.24 MB                  Size: 2.34 MB

Tables only in 'template' (1):
  - archived_users

Tables only in 'tenant_acme' (2):
  + custom_settings
  + tenant_config

Common tables (14):
  users, posts, comments, categories, tags ... and 9 more

------------------------------------------------------------

Summary:
  Total tables in 'template': 15
  Total tables in 'tenant_acme': 16
  Common tables: 14
  Unique to 'template': 1
  Unique to 'tenant_acme': 2

Hints:
  To sync missing tables, run migrations on 'tenant_acme'
```

**同一スキーマ時の出力:**

```
Schema Comparison
============================================================

Schema Overview:

  template                       tenant_new
  ------------------------------ ------------------------------
  Tables: 15                     Tables: 15
  Size: 1.24 MB                  Size: 48 KB

Schemas have identical table structures

------------------------------------------------------------

Summary:
  Total tables in 'template': 15
  Total tables in 'tenant_new': 15
  Common tables: 15
  Unique to 'template': 0
  Unique to 'tenant_new': 0
```

---

## マルチテナントワークフロー {#multi-tenant-workflow}

### 初期セットアップ {#initial-setup}

1. **テンプレートスキーマを作成します:**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **新しいテナントをプロビジョニングします:**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **テナントスキーマを管理します:**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### スキーママイグレーション戦略 {#schema-migration-strategy}

データベース構造を更新する場合:

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### 自動テナントプロビジョニング {#automated-tenant-provisioning}

```bash
#!/bin/bash
TENANT_ID=$1

# Create tenant schema from template (target resolves to tenant_$TENANT_ID)
kysera schema clone template "tenant_$TENANT_ID" --tenant "$TENANT_ID" --force

# Verify schema
kysera schema info "tenant_$TENANT_ID"

echo "Tenant $TENANT_ID provisioned successfully"
```

---

## 設定 {#configuration}

### 設定ファイルでのスキーマ指定 {#schema-in-configuration-file}

`kysera.config.ts` でデフォルトスキーマを設定できます:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### 環境ベースのスキーマ {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## 関連ドキュメント {#related-documentation}

- [PostgreSQL スキーマ管理](/ja/docs/api/dialects#schema-management-methods) - プログラマティック API
- [マルチテナント SaaS サンプル](/ja/docs/examples/multi-tenant-saas) - 完全なサンプルアプリケーション
- [マイグレーションコマンド](/ja/docs/cli/migrate) - `--schema` を指定したマイグレーション実行
- [データベースコマンド](/ja/docs/cli/db) - スキーマサポート付きのデータベースユーティリティ

スキーマの作成とクローンでは、CI、パイプ、または JSON モードで `--force` が必要です。クローン確認には、データがコピーされるかどうか、および除外されるテーブルが含まれます。機械可読な結果を取得するには `--force --json` を使用してください。キャンセルされた場合はスキーマは作成されません。`--dry-run` はこれらのコマンドでは実装されておらず、データベースに接続する前に拒否されます。
