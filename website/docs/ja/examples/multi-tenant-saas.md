---
title: "マルチテナント SaaS"
description: "マルチテナントアーキテクチャのパターン"
slug: "/ja/docs/examples/multi-tenant-saas"
locale: "ja"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# マルチテナント SaaS {#multi-tenant-saas}

RLS プラグインを使用して自動的なテナント分離を実現する、エンタープライズ向けマルチテナントアーキテクチャの実装例です。

> **注記**: これは `@kysera/rls` プラグインによる自動テナント分離を示す CLI デモサンプルです。以下の機能が実装されています:
>
> - ✅ 自動テナントフィルタリングのための RLS プラグイン（手動の WHERE 句は不要）
> - ✅ `rlsContext.runAsync()` による RLS コンテキスト管理
> - ✅ 自動テナント分離を備えた完全な CRUD 操作
> - ✅ クロステナント操作向けのシステムコンテキストのサポート
> - ❌ 監査ログは未実装（スキーマ定義のみ）
> - ❌ users リポジトリのみ実装済み（projects / tasks はスキーマ定義のみ）
>
> **注記**: コードベースには `TenantContext` クラスが存在しますが、実際の実装では使用されていません。代わりに、このサンプルでは `@kysera/rls` の `rlsContext` を使用しています。

## このサンプルで示す内容 {#what-this-example-demonstrates}

このサンプルでは、RLS プラグインを使用してテナント分離を実現する**本番環境対応のパターン**を示します:

- **識別子カラム（Discriminator Column）パターン** - 行レベルの分離に `tenant_id` カラムを使用
- **自動テナントフィルタリング** - `filter` によってクエリが読み取り・変更できる行を絞り込み
- **RLS コンテキスト管理** - `rlsContext.runAsync()` を使用してテナントスコープを設定
- **クロステナント保護** - テナント間の完全な分離（テストで検証済み）
- **システムコンテキストのサポート** - 管理操作やシステム操作のために RLS をバイパスする機能
- **型安全なリポジトリ** - Kysely による完全な TypeScript サポート

手動でテナントフィルタを追加し忘れるリスクを排除できるため、本番アプリケーションではこのアプローチを推奨します。

## データベーススキーマ {#database-schema}

実際の実装では次の TypeScript スキーマを使用しています（`src/db/schema.ts` を参照）:

```typescript
interface Database {
  tenants: {
    id: Generated<number>
    name: string
    slug: string // unique identifier (e.g., 'acme-corp')
    plan: 'free' | 'pro' | 'enterprise'
    max_users: number
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  users: {
    id: Generated<number>
    tenant_id: number
    email: string
    name: string
    role: 'owner' | 'admin' | 'member'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  projects: {
    id: Generated<number>
    tenant_id: number
    name: string
    description: string | null
    status: 'active' | 'archived'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  tasks: {
    id: Generated<number>
    tenant_id: number
    project_id: number
    title: string
    description: string | null
    status: 'todo' | 'in_progress' | 'done'
    assigned_to: number | null
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  audit_logs: {
    id: Generated<number>
    tenant_id: number
    table_name: string
    entity_id: string
    operation: 'INSERT' | 'UPDATE' | 'DELETE'
    old_values: string | null // Note: string, not JSONB
    new_values: string | null // Note: string, not JSONB
    user_id: number | null
    created_at: Generated<Date>
  }
}
```

**実装状況**:

- ✅ Users リポジトリ - テナント分離を含め完全に実装済み
- 📋 Projects、tasks、audit_logs - スキーマは定義済みだがリポジトリは未実装

## RLS コンテキスト管理 {#rls-context-management}

### rlsContext を使用したコンテキスト設定 {#context-setup-with-rlscontext}

実際の実装では `@kysera/rls` の RLS コンテキストを使用しています（`src/index.ts` を参照）。
ここでは `users` テーブルのみを示していますが、サンプルの完全なスキーマでは
`projects`、`tasks`、`audit_logs` にも同じテナントフィルタを適用しています:

```typescript
import { rlsContext, rlsPlugin, defineRLSSchema, filter } from '@kysera/rls'
import { createExecutor } from '@kysera/executor'

// Define RLS schema with automatic tenant filtering (excerpt: users table;
// the example also covers projects, tasks, and audit_logs)
const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId }))
    ],
    defaultDeny: false
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true,
    allowUnfilteredQueries: false
  })
])

// Usage in CLI example - wrap operations in rlsContext.runAsync():
await rlsContext.runAsync(
  {
    auth: {
      userId: 1,
      roles: ['admin'],
      tenantId: 1, // Acme Corporation
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    const userRepo = createUserRepository(executor)

    // All queries automatically filtered by tenant_id = 1
    const users = await userRepo.findAll()
    // SELECT * FROM users WHERE tenant_id = 1 (automatic!)
  }
)
```

### リクエストミドルウェア（Web アプリ向け推奨） {#request-middleware-recommended-for-web-apps}

> **注記**: 実際のサンプルは CLI アプリケーションです。以下の Express ミドルウェアは、RLS プラグインを使用する本番 Web アプリケーション向けの推奨パターンです。

```typescript example
// Recommended pattern for Express applications
import { Request, Response, NextFunction } from 'express'
import { rlsContext } from '@kysera/rls'

export async function tenantMiddleware(req: Request, res: Response, next: NextFunction) {
  // Extract tenant from subdomain
  const subdomain = extractSubdomain(req.hostname)

  if (!subdomain) {
    return res.status(400).json({ error: 'Tenant not specified' })
  }

  // Look up tenant
  const tenant = await db
    .selectFrom('tenants')
    .where('slug', '=', subdomain)
    .selectAll()
    .executeTakeFirst()

  if (!tenant) {
    return res.status(404).json({ error: 'Tenant not found' })
  }

  // Set RLS context for this request
  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user?.id || 0,
        tenantId: tenant.id,
        roles: req.user?.roles || [],
        isSystem: false
      },
      timestamp: new Date()
    },
    next
  )
}

function extractSubdomain(hostname: string): string | null {
  // acme.app.com → acme
  const parts = hostname.split('.')
  if (parts.length >= 3) {
    return parts[0] ?? null
  }
  return null
}
```

## RLS プラグインを使用したテナントスコープのリポジトリ {#tenant-scoped-repository-with-rls-plugin}

実際の実装（`src/repositories/user.repository.ts` を参照）では、自動テナントフィルタリングのために RLS プラグインを使用しています:

```typescript example
import { rlsContext } from '@kysera/rls'
import type { Executor } from '@kysera/core'

export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      // Get tenant_id from RLS context
      const ctx = rlsContext.getContextOrNull()
      if (typeof ctx?.auth?.tenantId !== 'number') {
        throw new Error('RLS context with tenantId is required for create operations')
      }

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: ctx.auth.tenantId, // Use the verified numeric ID
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .updateTable('users')
        .set({
          ...validated,
          updated_at: new Date()
        })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async delete(id: number): Promise<void> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      await executor
        .deleteFrom('users')
        .where('id', '=', id)
        .execute()
    }
  }
}
```

**ポイント**:

- **手動のテナントフィルタリングは不要** - RLS プラグインが自動的に `WHERE tenant_id = ctx.auth.tenantId` を追加
- **引数には `Executor` のみを受け取る** - `TenantContext` やテナント ID を渡す必要がない
- **自動的なセキュリティ** - すべての SELECT、UPDATE、DELETE クエリがテナントでフィルタリングされる
- **明示的な INSERT** - INSERT 操作では `rlsContext` から取得した `tenant_id` を明示的に設定する必要がある
- **バリデーションは任意** - 環境変数に基づいて制御
- **セキュリティバグの排除** - テナントフィルタを追加し忘れるリスクがない

## 代替パターン: 手動によるテナントフィルタリング（このサンプルでは未使用） {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **重要**: `examples/multi-tenant-saas` の実際の実装では、上記のように `@kysera/rls` プラグインを使用しています。ただし、より明示的な制御を好む場合は手動フィルタリングでテナント分離を実装することもできます。このセクションでは学習目的で手動アプローチを紹介しますが、テナントフィルタを追加し忘れる可能性があるためエラーが発生しやすくなります。

### TenantContext を使用した手動フィルタリング {#manual-filtering-with-tenantcontext}

コードベースの `src/middleware/tenant-context.ts` に `TenantContext` クラスが存在しますが、実際の実装では使用されていません。手動フィルタリングに使用する場合は次のようになります:

```typescript example
import { TenantContext } from './middleware/tenant-context.js'

export function createUserRepository(executor: Executor<Database>, tenantContext: TenantContext) {
  const getTenantId = () => tenantContext.getTenantId()

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Manual filter - easy to forget!
        .executeTakeFirst()

      return row ? mapUserRow(row) : null
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: getTenantId(), // Manual injection
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set({ ...validated, updated_at: new Date() })
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Critical for security!
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    }
  }
}
```

**手動フィルタリングの欠点**:

- **エラーが発生しやすい** - `.where('tenant_id', '=', getTenantId())` を付け忘れやすい
- **冗長** - すべてのクエリにフィルタを追加する必要がある
- **セキュリティリスク** - フィルタを 1 つ忘れるだけでテナント間でデータが漏洩する可能性がある
- **監査が困難** - すべてのクエリを手動で確認する必要がある

**RLS プラグインの利点（サンプルで使用）**:

- **自動** - 設定されたテーブルに対する読み取り、更新、削除をフィルタで自動的にスコープ制限
- **より安全** - リポジトリと DAL の読み取り全体で単一のテナントポリシーを使用
- **よりクリーンなコード** - 繰り返しの WHERE 句が不要
- **システムコンテキスト** - 必要に応じて管理操作のために簡単にバイパス可能

### ORM パターンを使用する場合（現在の実装の代替） {#with-orm-pattern-alternative-to-current-implementation}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

async function createUserReader(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const users = orm.createRepository(executor =>
    createSimpleRepository(executor, 'users', row => row)
  )

  // Call from the request handler after authentication and tenant resolution.
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => users.findAll())
}
```

### DAL パターンを使用する場合 {#with-dal-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').select(['id', 'email']).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, email: string) => {
  const tenantId = rlsContext.getTenantId()
  if (typeof tenantId !== 'number') throw new Error('Missing numeric tenant')
  // A SQL filter cannot supply INSERT values. Do not accept tenant_id from the body.
  return ctx.db.insertInto('users')
    .values({ email, tenant_id: tenantId })
    .returning(['id', 'email'])
    .executeTakeFirstOrThrow()
})

async function createUserAccess(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema })])
  return {
    list(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        getUsers(executor)
      )
    },
    // Invoke only after checking the caller may add users to this tenant.
    add(userId: number, tenantId: number, email: string) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        createUser(executor, email)
      )
    }
  }
}
```

**@kysera/rls を使用する利点:**

- SQL フィルタが SELECT、UPDATE、DELETE の対象を絞り込みます。INSERT 時にはテナントを明示的に指定します。
- 一元化されたポリシー定義
- `rlsContext.asSystemAsync()` によるシステムコンテキストのサポート
- 行レベルのアクセス検証
- フィルタの付け忘れによるセキュリティバグのリスク低減

## 代替パターン: @kysera/audit プラグインの使用 {#alternative-pattern-using-kyseraaudit-plugin}

> **重要**: `examples/multi-tenant-saas` の実際のサンプルでは監査ログ機能は実装されていません。スキーマには `audit_logs` テーブル構造（old_values/new_values に JSONB ではなく `string` カラムを使用）が含まれていますが、それに対するリポジトリ実装やプラグイン設定はありません。このセクションでは、ご自身のアプリケーションで `@kysera/audit` パッケージを使用して監査ログを追加する方法を示します。

```typescript
import { auditPlugin } from '@kysera/audit'

const audit = auditPlugin({
  getUserId: () => getCurrentUserId(),
  metadata: () => ({
    tenant_id: tenantContext.getTenantId(),
    ip: getCurrentRequest().ip
  })
})

const orm = await createORM(db, [audit])

// All changes logged with tenant context
```

**注記**: アプリケーションに監査ログを実装する場合、このサンプルの audit_logs スキーマでは old_values/new_values に `string` カラムを使用している点に注意してください。保存前にデータを JSON.stringify するか、データベースが対応している場合は JSONB を使用するようにスキーマを変更する必要があります。

## 主要パターン {#key-patterns}

1. **識別子カラム** - すべてのテナントスコープのテーブルに `tenant_id` を配置
2. **自動 RLS フィルタリング** - `filter` によってクエリが読み取り・変更できる行を絞り込み
3. **RLS コンテキスト管理** - リクエスト/操作ごとに `rlsContext.runAsync()` を使用してテナントスコープを設定
4. **明示的な INSERT tenant_id** - INSERT 操作では `rlsContext.getTenantId()` から `tenant_id` を明示的に取得
5. **システムコンテキストのサポート** - 管理操作でテナントフィルタをバイパスするには RLS コンテキストで `isSystem: true` を使用
6. **テナント分離** - コンテキスト欠如、不正なテナント、および読み取り・書き込みの両パスをテスト。生の Kysely 呼び出しはアプリケーションポリシーをバイパスします。
7. **型安全性** - Kysely による完全な TypeScript サポート

## セキュリティ上の考慮事項 {#security-considerations}

```typescript
// With RLS plugin, tenant filtering is automatic and enforced
await rlsContext.runAsync(
  {
    auth: {
      userId: req.user.id,
      tenantId: req.tenant.id, // From server-side tenant resolution, NEVER from client
      roles: req.user.roles,
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    // All queries automatically filtered - no way to forget!
    await executor
      .updateTable('users')
      .set(data)
      .where('id', '=', id)
      .execute()
    // WHERE tenant_id = req.tenant.id is added automatically by RLS plugin
  }
)

// CRITICAL: Never trust client-provided tenant ID
// Always resolve tenant server-side from:
// - Subdomain (acme.app.com → tenant lookup)
// - Verified JWT token
// - Session data
// - Database lookup

// For admin/system operations that need cross-tenant access
await rlsContext.runAsync(
  {
    auth: {
      userId: adminUserId,
      tenantId: 0,
      roles: ['system'],
      isSystem: true // Bypasses RLS filters
    },
    timestamp: new Date()
  },
  async () => {
    // Can access all tenants' data
    const allUsers = await executor.selectFrom('users').selectAll().execute()
  }
)
```

## サンプルの実行 {#running-the-example}

実行可能なアプリケーション全体はリポジトリの
[examples/multi-tenant-saas](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas) にあります。

```bash
# Clone the repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera/examples/multi-tenant-saas

# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb multitenant_example
export DATABASE_URL="postgresql://localhost/multitenant_example"

# Run migrations and seed test data (2 tenants with users, projects, tasks)
pnpm migrate
pnpm seed

# Run the example
pnpm dev
```

詳細なウォークスルーについては、アプリの [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) を参照してください。
