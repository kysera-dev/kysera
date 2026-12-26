---
title: "トラブルシューティング & FAQ"
description: "Kysera でよく発生する問題、解決策、およびよくある質問"
slug: "/ja/docs/guides/troubleshooting"
locale: "ja"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# トラブルシューティング & FAQ {#troubleshooting-faq}

このガイドでは、Kysera を使用する際によく直面する問題と、その解決策や回避策について説明します。

## トラブルシューティング {#troubleshooting}

### よくあるエラー {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**原因:** Microsoft SQL Server では、オフセットページネーションを使用する際に `ORDER BY` 句が必須となります。

**解決策:** ページネーションメソッドを呼び出す前に、必ず `.orderBy()` を含めてください。

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

ページネーションヘルパーを使用する場合:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### "Invalid pagination cursor" エラー {#invalid-pagination-cursor-errors}

**原因:** カーソルが別のクエリから取得されたものであるか、破損または改ざんされています。

**解決策:** カーソルが `orderBy` で指定されたカラムと一致していることを確認してください。

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**重要:** カーソルはクエリ固有のものであり、異なるクエリやカラムの並び順をまたいで再利用することはできません。

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**原因:** 依存関係が不足しています。プラグイン機能には executor パッケージが必要です。

**解決策:** executor パッケージをインストールしてください。

```bash
pnpm add @kysera/executor
```

すべてのパッケージが最新に更新されていることを確認してください。

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### プラグインがクエリをインターセプトしない {#plugin-not-intercepting-queries}

**原因:** executor ではなく生の Kysely インスタンスを使用しています。

**解決策:** プラグインを指定して executor を作成し、それを使用してください。

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Repository パターンの場合:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

DAL パターンの場合:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### 方言固有のコードにおける型エラー {#type-errors-with-dialect-specific-code}

**原因:** ブール値およびデータ型の扱いがデータベース間で異なります。

**解決策:** 方言固有の値またはユーティリティを使用してください。

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### MSSQL での接続タイムアウト {#connection-timeout-with-mssql}

**原因:** データベースが存在しない、接続文字列が誤っている、またはネットワークの問題が発生しています。

**解決策:** Tedious の設定とデータベースが存在することを確認してください。

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

データベースが存在しない場合は作成してください。

```sql
CREATE DATABASE kysera_test;
```

---

### パフォーマンスの問題 {#performance-issues}

#### 大規模データセットでの低速なオフセットページネーション {#slow-offset-pagination-on-large-datasets}

**問題:** オフセットが大きくなるにつれて、データベースがレコードをスキャンしてスキップする必要があるため、オフセットページネーションが遅くなります。

**解決策:** 大規模データセットにはカーソルベースのページネーションを使用してください。

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**ベンチマーク:** カーソルページネーションは位置に関係なくクエリ時間を約 1〜2ms に維持しますが、オフセットページネーションは大きなオフセットで 100ms 以上に悪化する場合があります。

---

#### 大規模な結果セットでのメモリ問題 {#memory-issues-with-large-result-sets}

**問題:** 数千行をメモリに読み込むと、メモリ不足エラーが発生します。

**解決策:** Kysely ネイティブのストリーミングを使用するか、ページサイズを制限してください。

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**注意:** Kysera は独立した `executeStream` ユーティリティを提供していません。大規模データセットのストリーミングには、Kysely 組み込みの `.stream()` メソッドを直接使用してください。

---

#### プラグイン使用時の低速なクエリ {#slow-queries-with-plugins}

**問題:** 複数のプラグインを連結するとクエリが遅くなります。

**解決策:** プラグインの実行順序は `priority` によって固定されています（大きい値が先に実行されます: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50）。渡す配列の順序は関係ありません。以下の方法で最適化してください。

1. プラグインでフィルタリングされるカラムにデータベースインデックスを作成する
2. `@kysera/debug` の `withDebug` を使ってプロファイリングする

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## FAQ {#faq}

### 一般的な質問 {#general-questions}

#### Q: Executor なしで Kysera を使用できますか？ {#q-can-i-use-kysera-without-the-executor}

**A:** はい、可能ですが、プラグインはクエリをインターセプトしません。コアユーティリティ（ページネーション、エラー解析、ロギング）は生の Kysely で動作します。

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

完全なプラグイン機能（論理削除、RLS、監査など）を使用するには、`createExecutor()` を使用してください。

---

#### Q: どのデータベースがサポートされていますか？ {#q-which-databases-are-supported}

**A:** Kysera は Kysely がサポートするすべてのデータベースをサポートしています。

| データベース       | テスト済み | 備考                               |
| ------------------ | ---------- | ---------------------------------- |
| PostgreSQL         | ✅         | 主な開発ターゲット                 |
| MySQL              | ✅         | 完全サポート                       |
| SQLite             | ✅         | ブール値は 1/0 を使用              |
| MSSQL (SQL Server) | ✅         | OFFSET には ORDER BY が必須        |
| PlanetScale        | ⚠️         | MySQL 互換                         |
| CockroachDB        | ⚠️         | PostgreSQL 互換                    |
| Oracle             | ❓         | 未テスト、Kysely 経由で動作するはず |

---

#### Q: データベース間で異なるブール型をどのように扱えばよいですか？ {#q-how-do-i-handle-different-boolean-types-across-databases}

**A:** 方言固有の値を使用するか、抽象化ユーティリティを作成してください。

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### Q: 複数のプラグインを同時に使用できますか？ {#q-can-i-use-multiple-plugins-together}

**A:** はい、`createExecutor()` に配列を渡してください。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

`timestampsPlugin` と `auditPlugin` は `extendRepository` を通じてのみ機能する点に注意してください。executor 直接のクエリや DAL クエリでは何も行いません。自動タイムスタンプや監査ログを有効にするには、`createORM()` と `orm.createRepository()` で作成したリポジトリを使用してください。

配列の順序は関係ありません。実行順序は各プラグインの `priority` から解決されます（RLS 1000 → soft-delete 500 → timestamps 100 → audit 50）。

---

#### Q: 複数のデータベースに対してテストを実行するにはどうすればよいですか？ {#q-how-do-i-run-tests-against-multiple-databases}

ローカルの Docker エンジンおよび Compose が動作する状態で、Kysera チェックアウトのルートディレクトリで以下のコマンドを実行してください。プレビューでは Docker に接続せずに手順のみが表示されます。

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

`test:docker` スクリプトは `xec test-docker` を呼び出します。使い捨ての PostgreSQL と MySQL プロジェクトを起動し、準備完了を待機して、シリアル化されたテストスイートを実行した後にクリーンアップします。`--mssql` オプションを指定すると実験的な SQL Server が追加されます。詳細は [Docker セットアップ](/ja/docs/guides/multi-database#docker-setup) を参照してください。

既存の専用テストサービスを使用する場合は、まずそれらのホストとポートを設定してください。PostgreSQL を選択し、他のネットワークサービスの検出を無効にするには、`TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db` を使用します。フラグが未設定の場合、ローカルポートのプローブがトリガーされることがあります。

個別のアプリケーションスイートでは、各サービスに対して明示的なオプトインフラグを使用してください。

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### Q: 最大ページサイズはいくつですか？ {#q-whats-the-maximum-page-size}

**A:** 最大値は **1 ページあたり 10,000 件** です。それより大きい制限値は内部で丸められます。この上限はモジュールプライベートであるため、インポートや設定変更はできません。

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**この制限がある理由:**

- 意図しないメモリ問題の防止
- 高負荷なクエリからのデータベース保護
- 大規模データセットにおけるカーソルページネーションの推奨

**上書きする場合（非推奨）:**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Repository と DAL に関する質問 {#repository--dal-questions}

#### Q: Repository と DAL のどちらを使用すべきですか？ {#q-should-i-use-repository-or-dal}

**A:** 両方を併用してください（CQRS-lite パターン）。

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Repository を使うべき場面:**
- CRUD 操作
- Zod バリデーションが必要な場合
- 型安全なミューテーション
- 単一エンティティの操作

**DAL を使うべき場面:**
- 複雑な結合（JOIN）
- 集計処理
- カスタムクエリ
- 読み取り専用の操作

---

#### Q: Repository と DAL の間でプラグインを共有するにはどうすればよいですか？ {#q-how-do-i-share-plugins-between-repository-and-dal}

**A:** executor を使用することでプラグインを共有できます。

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### Q: 特定のクエリでプラグインを無効にできますか？ {#q-can-i-disable-plugins-for-specific-queries}

**A:** はい。生の Kysely インスタンスを使用してすべてのプラグインをバイパスするか、クエリごとのメタデータを使用して単一プラグインの動作をオプトアウトできます。

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

あるいは、クエリごとのプラグインメタデータを使用することもできます。soft-delete は `includeDeleted` が設定されている場合、フィルターをスキップします。

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### プラグインに関する質問 {#plugin-questions}

#### Q: カスタムプラグインを作成するにはどうすればよいですか？ {#q-how-do-i-create-custom-plugins}

**A:** `@kysera/executor` の `Plugin` インターフェースを実装してください。

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Kysera のプラグインは、クエリ AST ではなく **クエリビルダー**（`interceptQuery`）をインターセプトします。`transformQuery` フックは Kysely 自身の `KyselyPlugin` API に属するものです。AST レベルの変換が必要な場合は、Kysely プラグインを作成して `db.withPlugin()` でアタッチしてください。

実装例については、既存のプラグインを参照してください。
- `@kysera/soft-delete` - シンプルな WHERE 句の注入
- `@kysera/rls` - テナントベースのフィルタリング
- `@kysera/audit` - リポジトリ拡張メソッド（監査ログ記録 + 復元）

---

#### Q: プラグインはトランザクション内で動作しますか？ {#q-do-plugins-work-with-transactions}

**A:** はい、プラグインはトランザクション内でも保持されます。

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Repository の場合:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## その他のリソース {#additional-resources}

- [コアコンセプト](/ja/docs/core-concepts/overview)
- [ページネーションガイド](/ja/docs/guides/pagination)
- [エラーハンドリングガイド](/ja/docs/core-concepts/error-handling)
- [プラグイン開発](/ja/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**問題が解決しない場合は？** 以下の情報を添えて [GitHub で Issue を作成](https://github.com/kysera-dev/kysera/issues/new) してください。
- Kysera のバージョン（`@kysera/core`、`@kysera/executor` など）
- データベースの種類とバージョン
- 最小限の再現コード
- エラーメッセージとスタックトレース
