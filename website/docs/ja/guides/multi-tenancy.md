---
title: "RLS を用いたマルチテナンシー"
description: "RLS プラグインによるテナント分離、テナントごとのスキーマスコープ、ネイティブ PostgreSQL RLS"
slug: "/ja/docs/guides/multi-tenancy"
locale: "ja"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# RLS を用いたマルチテナンシー {#multi-tenancy-with-rls}

このガイドでは、Kysera を用いたマルチテナントアプリケーションの構築方法を順を追って解説します。分離アーキテクチャの選択、`@kysera/rls` による行ベースの分離の強制、`@kysera/executor` によるスキーマ単位のスコープ設定、および必要に応じてネイティブ PostgreSQL RLS ポリシーの生成を行います。

## アーキテクチャの選択 {#choosing-an-architecture}

**行ベースの分離（Row-based isolation）** — すべてのテナントが同じテーブルを共有します。テナントに属するすべての行が `tenant_id` カラムを持ち、[RLS プラグイン](/ja/docs/plugins/rls)がクエリに `WHERE tenant_id = ...` を自動的に注入します。単一のスキーマ、単一のマイグレーションパス、単一のコネクションプールで運用できるため、小規模なテナントが多数存在する SaaS のデフォルトとして最適です。

**テナントごとのスキーマ（Schema-per-tenant）** — 各テナントが同一構造のテーブルを持つ独自の PostgreSQL スキーマを保有し、クエリは `executor.withSchema('tenant_x')` でスコープ指定されます。物理的な分離性が高く、テナント単位でのエクスポートや削除が容易である一方、テナントごとにマイグレーションを実行する必要があります。テナント数が少なく規模が大きい場合や、分離要件として独立した名前空間が求められる場合に選択してください。

この 2 つは組み合わせることができます。たとえば、少数の共有スキーマの内部で行ベースの分離を運用することが可能です。

## 行ベースの分離（エンドツーエンド） {#row-based-isolation-end-to-end}

以下の例では次のスキーマを使用します:

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. ポリシーの定義 {#1-define-policies}

`defineRLSSchema` はポリシー定義を検証し、テーブルごとのポリシーマップを返します。ポリシーは以下のビルダー関数で作成します:

- `filter(operation, condition, options?)` — WHERE 条件を追加します。`operation` は `'read'` または `'all'` です。`condition` は**同期関数でなければならず**、カラム名と値のペアからなるオブジェクトを返す必要があります。
- `allow(operation | operations[], condition, options?)` — 条件が true の場合にアクセスを許可します（update/delete の場合は対象行に対して評価されます）。
- `deny(operation, condition?, options?)` — 条件が true の場合にアクセスを拒否します。allow より先に評価されます（デフォルトの優先度は 100）。条件を省略した場合は常に拒否します。
- `validate('create' | 'update' | 'all', condition, options?)` — 実行前にミューテーションデータを検証します。

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

Repository のミューテーションはデフォルトで `defaultDeny: true` になっています。バリデーターは書き込みを拒否できますが、書き込みを成功させるには一致する `allow` ポリシーも引き続き必要です。また、`tenantId` が欠落している場合でも、テナント条件が取り除かれることがあってはなりません。上記の空配列はどの行にも一致しません。

### 2. Executor の作成 {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

`rlsPlugin` の便利なオプション（`schema` 以外はすべて任意）には、プラグインが対象とするテーブルを絞り込む `tables` / `excludeTables`、**すべての**テーブルで RLS をスキップするロールを指定する `bypassRoles`、すべてのポリシー判定をログ記録する `auditDecisions: true`、`onViolation` コールバック、およびミューテーションガードが行ルックアップに使用する `primaryKeyColumn`（デフォルトは `'id'`）があります。

### 3. リクエストスコープのコンテキストの確立 {#3-establish-request-scoped-context}

プラグインは `AsyncLocalStorage` を基盤としたコンテキストからテナント ID を読み取ります。各リクエストを `rlsContext.run` / `rlsContext.runAsync` でラップすることで、ハンドラー内のすべてのクエリ（Repository、DAL、または executor を直接経由するものを含む）が、テナント ID を引き回すことなくフィルタリングされます:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext` は、`userId` が存在することと `roles` が配列であることを検証します。auth オブジェクトでは、`organizationIds`、`permissions`、`attributes`、`isSystem` も受け付けます。

### 4. どこで何が強制されるか（0.9） {#4-what-is-enforced-where-09}

v0.9 以降、filter ポリシーは **SELECT だけでなく UPDATE および DELETE に対しても SQL レベルで**強制されます。同じ述語がステートメントの WHERE 句に付加されるため、どの経路（Repository、DAL、生 executor）から発行されたミューテーションであっても、呼び出し元のフィルタースコープ外の行に触れることはできません。

INSERT には絞り込みに使える WHERE 句がないため、値レベルのチェック（`validate` および `allow` ポリシー）は Repository メソッドのラッパー（`createORM` で作成された Repository の `create` / `update` / `delete`）内で実行されます。DAL や executor を通じて直接 INSERT を行う場合は、値レベルの強制を維持するために、作成処理を Repository 経由にするか、[ネイティブ PostgreSQL RLS](#native-postgresql-rls) で裏打ちしてください。

プラグインによって拡張された Repository には、次の 2 つのヘルパーも追加されます:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. システムジョブ {#5-system-jobs}

次の 2 つの異なるケースがあります:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true` はすべてのポリシーをバイパスします。生のコネクションを使う抜け道とは異なり、コンテキストに紐づいており監査ログにも記録されます。

### 6. データベースなしでのポリシーのテスト {#6-test-policies-without-a-database}

テスト用ユーティリティは `@kysera/rls` のメインエントリーポイントからエクスポートされています:

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester` には、`testPolicy(table, policyName, context)`、`listPolicies(table)`、`getTables()` も用意されています。

## テナントごとのスキーマ {#schema-per-tenant}

スキーマベースの分離では、`withSchema` でクエリをスコープ指定し（返されるインスタンスはプラグインによるインターセプトをそのまま維持します）、`@kysera/executor` の組み込み `schemaPlugin` を使ってスキーマの検証とデフォルト設定を一元管理します:

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

注意点:

- `schemaPlugin` は CONTEXT ティア（優先度 1100、セキュリティプラグインより前）で実行され、動的ルーティング用の `resolveSchema(context)` 関数や、初期化時にチェックされる非同期の `validateSchema` フックも受け付けます。他のプラグインは `getResolvedSchema(context)` でその結果を参照できます。
- `withSchema` プロキシは executor ごとに最大 **100 スキーマ**の LRU キャッシュに保持されます。それを超えると、最も長い間使われていないプロキシがオンデマンドで再構築されます。リクエストごとに `withSchema` を呼び出しても低コストです。
- マイグレーションはテナントスキーマごとに 1 回ずつ実行する必要があるため、デプロイパイプラインにその処理を組み込んでください。

## ネイティブ PostgreSQL RLS {#native-postgresql-rls}

PostgreSQL 上での多層防御として、データベース自体でポリシーを強制できます。これにより、アプリケーションを経由しない接続（psql、BI ツールなど）にも制約を課すことができます。`@kysera/rls/native` サブパスは、同じスキーマオブジェクトから DDL を生成します。

ネイティブ生成の対象となるのは、`using` / `withCheck` に生の SQL を含む `allow` / `deny` ポリシーのみです（これらのフィールドはプレーンなポリシーオブジェクトリテラルに存在し、ビルダー関数では設定されません）。`filter` および `validate` ポリシーは ORM 専用であり、スキップされます:

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

実行時には、アプリケーションのコンテキストを PostgreSQL のセッション設定にミラーリングします。`syncContextToPostgres` は**トランザクションスコープ**である `set_config(..., true)` を使用するため、保護対象のクエリを実行するトランザクション内で呼び出してください。PostgreSQL はコミットまたはロールバック時にこれらのローカル設定をクリアします。

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## 落とし穴 {#pitfalls}

:::warning

- **テナント向けのコードで `getRawDb` を絶対に使用しないでください。** ラップされていない Kysely インスタンスを返し、RLS を含む*あらゆる*プラグインをバイパスします。これはプラグイン内部処理用に用意されています。特定のプラグインの挙動だけをオプトアウトしたい場合（例: 論理削除済みの行を含める）は、`withPluginMetadata(executor, {...})` を使用してください。他のすべてのプラグインは有効なまま維持されます。
- **`withPluginMetadata` で RLS を無効化することはできません。** メタデータチャネルは認証なしでどの呼び出し元からも到達可能であるため、`@kysera/rls` は意図的にこれを無視します。許可されたバイパスはコンテキストに紐づき、監査可能です: `ctx.auth.isSystem`、プラグインレベルの `bypassRoles`、テーブルレベルの `skipFor`、または `repo.withoutRLS()` です。
- **`requireContext` のデフォルトは `true` です。** コンテキストのないクエリは `RLSContextError` をスローします。これは安全なデフォルト設定であるため、ジョブ内のエラーを黙らせるためにオフにせず、代わりにジョブへシステムコンテキストを与えてください。`allowUnfilteredQueries: false` を維持したまま `requireContext: false` を設定した場合、コンテキストなしの SELECT/UPDATE/DELETE ステートメントには常に偽となる述語が付与され、1 行も一致しなくなります。
- **フィルター条件は同期関数です。** 非同期処理（テナントのルックアップなど）はコンテキストを構築する*前に*取得しておき、フィルター内では `ctx.auth` から読み取ってください。

:::

## 関連項目 {#related}

- [RLS プラグイン](/ja/docs/plugins/rls) — プラグインの完全なドキュメント
- [@kysera/rls API リファレンス](/ja/docs/api/rls)
- [マルチテナント SaaS の例](/ja/docs/examples/multi-tenant-saas)
- [マルチデータベース構成](/ja/docs/guides/multi-database)
