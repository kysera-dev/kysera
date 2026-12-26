---
title: "schema"
description: "PostgreSQL 스키마 관리 명령어"
slug: "/ko/docs/cli/schema"
locale: "ko"
canonicalId: "cli/schema"
canonicalSha256: "e6a1a754ab538686"
---

# kysera schema {#kysera-schema}

멀티테넌트 및 모듈형 데이터베이스 아키텍처를 위한 PostgreSQL 스키마 관리 명령어입니다.

:::info{title="PostgreSQL 전용"}
스키마 관리 명령어는 PostgreSQL 데이터베이스에서만 사용할 수 있습니다. SQLite는 스키마를 지원하지 않으며, MySQL은 이에 상응하는 개념으로 데이터베이스를 사용합니다.
:::

## 명령어 {#commands}

| 명령어    | 설명                                     |
| --------- | ---------------------------------------- |
| `list`    | 모든 데이터베이스 스키마 목록 조회       |
| `create`  | 새 데이터베이스 스키마 생성              |
| `drop`    | 데이터베이스 스키마 삭제                 |
| `info`    | 스키마에 대한 상세 정보 표시             |
| `clone`   | 스키마 구조를 새 스키마로 복제           |
| `compare` | 두 스키마를 비교하고 차이점 표시         |

---

### list {#list}

모든 데이터베이스 스키마 목록을 조회합니다.

```bash
kysera schema list
```

**옵션:**

```
--json               Output as JSON
--tenant             Only show tenant schemas (tenant_* pattern)
-v, --verbose        Show detailed information (tables, owner, size)
-c, --config <path>  Path to configuration file
```

**예제:**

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

**출력:**

```
Database Schemas

  [tenant] tenant_acme
  [tenant] tenant_globex
           public
           auth
           admin

Use --verbose for detailed information
```

**상세 출력:**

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

새 데이터베이스 스키마를 생성합니다.

```bash
kysera schema create <name>
```

**인자:**

- `name` - 생성할 스키마 이름 (필수)

**옵션:**

```
--tenant <id>        Create as tenant schema; overrides <name> with tenant_<id>
--if-not-exists      Do not error if schema already exists
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**예제:**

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

**테넌트 스키마 생성:**

위치 인자 `<name>`은 항상 필수입니다. `--tenant <id>`도 함께 지정하면 `--tenant`가 우선 적용되어 스키마가 `tenant_<id>`로 생성됩니다:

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

데이터베이스 스키마를 삭제합니다.

```bash
kysera schema drop <name>
```

**인자:**

- `name` - 삭제할 스키마 이름

**옵션:**

```
--cascade            Drop all objects in the schema (CASCADE)
--if-exists          Do not error if schema does not exist
--force              Skip confirmation prompt
-v, --verbose        Show detailed output
-c, --config <path>  Path to configuration file
```

**보호된 스키마:**

다음 스키마는 삭제할 수 없습니다:

- `public`
- `pg_catalog`
- `information_schema`

**예제:**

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

**확인 출력:**

```
Warning: You are about to drop schema 'tenant_old'
  Tables: 15
  Size: 2.34 MB
  CASCADE: All objects in the schema will be dropped!

? Are you sure you want to drop schema 'tenant_old'? (y/N)
```

---

### info {#info}

스키마에 대한 상세 정보를 표시합니다.

```bash
kysera schema info <name>
```

**인자:**

- `name` - 스키마 이름

**옵션:**

```
--json               Output as JSON
--indexes            Show index information
--foreign-keys       Show foreign key relationships
-v, --verbose        Show all details (indexes, foreign keys)
-c, --config <path>  Path to configuration file
```

**예제:**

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

**출력:**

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

**상세 출력 (`--verbose` 사용 시):**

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

스키마의 구조(및 선택적으로 데이터)를 새 스키마로 복제합니다.

```bash
kysera schema clone <source> <target>
```

**인자:**

- `source` - 원본 스키마 이름 (필수)
- `target` - 대상 스키마 이름 (필수)

**옵션:**

```
--include-data         Include table data in the clone
--exclude <tables...>  Tables to exclude from cloning
--tenant <id>          Overrides <target> with tenant_<id>
--force                Skip confirmation prompt
-v, --verbose          Show detailed output
-c, --config <path>    Path to configuration file
```

**예제:**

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

**확인 출력:**

```
? Clone schema 'template' to 'tenant_acme'? (y/N)
```

**성공 출력:**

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

두 스키마를 비교하고 차이점을 표시합니다.

```bash
kysera schema compare <schema1> <schema2>
```

**인자:**

- `schema1` - 첫 번째 스키마 이름
- `schema2` - 두 번째 스키마 이름

**옵션:**

```
--json               Output as JSON
-v, --verbose        Show detailed output (list all common tables)
-c, --config <path>  Path to configuration file
```

**예제:**

```bash
# Compare two schemas
kysera schema compare template tenant_acme

# Verbose output
kysera schema compare template tenant_acme --verbose

# JSON output
kysera schema compare template tenant_acme --json
```

**출력:**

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

**동일한 스키마 출력:**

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

## 멀티테넌트 워크플로 {#multi-tenant-workflow}

### 초기 설정 {#initial-setup}

1. **템플릿 스키마 생성:**

   ```bash
   # Create template schema
   kysera schema create template

   # Run migrations in template
   kysera migrate up --schema template
   ```

2. **새 테넌트 프로비저닝:**

   ```bash
   # Clone template for new tenant (target resolves to tenant_acme)
   kysera schema clone template acme --tenant acme

   # Or create and migrate separately
   kysera schema create acme --tenant acme
   kysera migrate up --schema tenant_acme
   ```

3. **테넌트 스키마 관리:**

   ```bash
   # List all tenant schemas
   kysera schema list --tenant

   # Check schema drift
   kysera schema compare template tenant_acme

   # Remove old tenant
   kysera schema drop tenant_old --cascade --force
   ```

### 스키마 마이그레이션 전략 {#schema-migration-strategy}

데이터베이스 구조를 업데이트할 때:

```bash
# 1. Update template first
kysera migrate up --schema template

# 2. Check differences with existing tenants
kysera schema compare template tenant_acme

# 3. Run migrations on each tenant
kysera migrate up --schema tenant_acme
kysera migrate up --schema tenant_globex
```

### 자동화된 테넌트 프로비저닝 {#automated-tenant-provisioning}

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

## 설정 {#configuration}

### 설정 파일의 스키마 {#schema-in-configuration-file}

`kysera.config.ts`에서 기본 스키마를 설정할 수 있습니다:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: 'public' // Default schema
  }
}
```

### 환경 기반 스키마 {#environment-based-schema}

```typescript example
export default {
  database: {
    // ...
    schema: process.env.DB_SCHEMA || 'public'
  }
}
```

---

## 관련 문서 {#related-documentation}

- [PostgreSQL 스키마 관리](/ko/docs/api/dialects#schema-management-methods) - 프로그래밍 방식 API
- [멀티테넌트 SaaS 예제](/ko/docs/examples/multi-tenant-saas) - 전체 예제 애플리케이션
- [마이그레이션 명령어](/ko/docs/cli/migrate) - `--schema`를 사용한 마이그레이션 실행
- [데이터베이스 명령어](/ko/docs/cli/db) - 스키마를 지원하는 데이터베이스 유틸리티

CI, 파이프 또는 JSON 모드에서 스키마 생성 및 복제를 실행하려면 `--force`가 필요합니다.
복제 확인 메시지에는 데이터 복사 여부와 제외되는 테이블이 포함됩니다.
기계가 읽을 수 있는 결과를 얻으려면 `--force --json`을 사용하세요. 작업을 취소하면 스키마가 생성되지 않습니다.
`--dry-run`은 이러한 명령어에서 구현되어 있지 않으며 데이터베이스에 연결하기 전에 거부됩니다.
