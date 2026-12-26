---
title: "@kysera/testing"
description: "テストユーティリティ API リファレンス"
slug: "/ja/docs/api/testing"
locale: "ja"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Kysera 向けのテストユーティリティ — トランザクション分離、ファクトリ、シーディング、およびテストヘルパーを提供します。

## インストール {#installation}

開発依存関係（devDependency）としてインストールします:

```bash
npm install --save-dev @kysera/testing
```

## 概要 {#overview}

**依存関係:** @kysera/core
**ピア依存関係:** kysely >=0.29.0; オプション: @kysera/executor, better-sqlite3

:::info{title="パッケージの種類"}
これはテスト用の**ユーティリティパッケージ**です。Repository/DAL パターンには含まれず、Kysely インスタンスと直接連携するテスト用ヘルパーを提供します。
:::

## 主な機能 {#key-features}

- **トランザクションロールバックによるテスト** - 自動ロールバックによる分離された高速なテスト
- **データベースクリーンアップ戦略** - テストデータベースをクリーンにするための複数の戦略
- **テストデータファクトリ** - 妥当なデフォルト値を持つテストデータの生成
- **データベースシーディング** - 一貫したテストデータのための合成可能なシーダー
- **テストヘルパー** - アサーション、待機処理、スナップショットのためのユーティリティ

## クイックスタート {#quick-start}

```typescript
import { testInTransaction, createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

it('creates user', async () => {
  await testInTransaction(db, async trx => {
    const userData = createUser({ name: 'Alice' })
    const user = await trx.insertInto('users').values(userData).returningAll().executeTakeFirst()
    expect(user?.name).toBe('Alice')
  })
  // Database automatically rolled back - no cleanup needed!
})
```

## トランザクションテスト {#transaction-testing}

### testInTransaction() {#testintransaction}

自動的にロールバックされるトランザクション内でテストします。**最も高速なテスト手法です。**

```typescript
import { testInTransaction } from '@kysera/testing'

it('creates and queries user', async () => {
  await testInTransaction(db, async trx => {
    await trx.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()
    const user = await trx
      .selectFrom('users')
      .where('email', '=', 'test@example.com')
      .selectAll()
      .executeTakeFirst()
    expect(user?.name).toBe('Test')
  })
  // Automatically rolled back
})
```

### testWithSavepoints() {#testwithsavepoints}

ネストされたトランザクションのテストのためにセーブポイントを使用してテストします。

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

オプションの第3引数 `logger`（デフォルトは `silentLogger`）は、セーブポイントへのロールバック中に予期しないエラーが発生した際に警告を受け取ります。

### testWithIsolation() {#testwithisolation}

特定のトランザクション分離レベルを指定してテストします。

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**分離レベル:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

内部では Kysely のダイアレクト対応 `setIsolationLevel()` を使用しているため、データベースごとに適切なステートメントが発行されます（MySQL ではトランザクションを開始する*前に*レベルが設定されます。アクティブな MySQL トランザクション内で生の `SET TRANSACTION` を実行すると失敗するためです）。SQLite のドライバは分離レベルの設定を無視します（シングルライターのため）。

## データベースクリーンアップ {#database-cleanup}

### cleanDatabase() {#cleandatabase}

指定した戦略を使用してデータベースをクリーンアップします。

```typescript
import { cleanDatabase } from '@kysera/testing'

// Truncate - fast bulk cleanup
afterEach(async () => {
  await cleanDatabase(db, 'truncate', ['users', 'orders', 'order_items'])
})

// Delete - requires FK-safe order (children first)
afterEach(async () => {
  await cleanDatabase(db, 'delete', ['order_items', 'orders', 'users'])
})

// Options form - pass the dialect explicitly (recommended)
afterEach(async () => {
  await cleanDatabase(db, 'truncate', {
    dialect: 'postgres',
    tables: ['users', 'orders', 'order_items']
  })
})
```

第3引数はテーブルの配列、または `CleanupOptions` オブジェクト（`{ tables, dialect?, logger? }`）のいずれかです。`dialect` を省略した場合、`cleanDatabase` は Kysely インスタンスからダイアレクトの自動検出を試みますが、明示的に渡すことを推奨します。`'delete'` および `'truncate'` 戦略では `tables` リストが必須です。

**戦略:**

- `'transaction'` - クリーンアップなし（`testInTransaction` と併用）
- `'delete'` - 各テーブルから `DELETE FROM` を実行（中速、外部キー制約に対して安全な順序が必要）
- `'truncate'` - `TRUNCATE TABLE` を実行（一括クリーンアップとして最速、外部キー制約を自動的に処理）

**セキュリティ機能:**
- **SQL インジェクション防止** - 生の `TRUNCATE` ステートメントに補間する前に、厳格な識別子正規表現（先頭は英字またはアンダースコア、使用可能文字は英数字とアンダースコアのみ）でテーブル名を検証します
- **識別子のクォート** - MySQL および MSSQL の truncate パスでは、検証済みの名前をさらにクォートします（バッククォート / 角括弧）。PostgreSQL パスではクォートせずに補間するため、安全性はエスケープではなく正規表現による検証に依存します

## テストデータファクトリ {#test-data-factories}

### createFactory() {#createfactory}

汎用的なテストデータファクトリを作成します。

```typescript standalone
import { createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

const user1 = createUser() // Use defaults
const admin = createUser({ role: 'admin' }) // Override
```

### createMany() {#createmany}

複数のインスタンスを作成します。

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

シーケンスカウンタを内蔵したファクトリです。

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

const createUser = createSequenceFactory(seq => ({
  id: seq,
  email: `user-${seq}@example.com`,
  name: `User ${seq}`
}))

const user1 = createUser() // { id: 1, email: 'user-1@...' }
const user2 = createUser() // { id: 2, email: 'user-2@...' }
```

## データベースシーディング {#database-seeding}

### seedDatabase() {#seeddatabase}

テストデータをデータベースにシードします。

```typescript
import { seedDatabase } from '@kysera/testing'

beforeAll(async () => {
  await seedDatabase(db, async trx => {
    await trx
      .insertInto('users')
      .values([
        { email: 'alice@example.com', name: 'Alice' },
        { email: 'bob@example.com', name: 'Bob' }
      ])
      .execute()
  })
})
```

### composeSeeders() {#composeseeders}

複数のシード関数を合成します。

```typescript standalone
import type { Kysely } from 'kysely'
import { composeSeeders, seedDatabase, type SeedFunction } from '@kysera/testing'

interface Database {
  users: { id: number; name: string }
  posts: { id: number; user_id: number; title: string }
}

const seedUsers: SeedFunction<Database> = async trx => {
  await trx.insertInto('users').values({ id: 1, name: 'Alice' }).execute()
}
const seedPosts: SeedFunction<Database> = async trx => {
  await trx.insertInto('posts').values({ id: 2, user_id: 1, title: 'Welcome' }).execute()
}

// Call from beforeAll with an empty test database.
function seed(db: Kysely<Database>) {
  return seedDatabase(db, composeSeeders([seedUsers, seedPosts]))
}
```

## テストヘルパー {#test-helpers}

### waitFor() {#waitfor}

条件が真になるまで待機します。

```typescript
import { waitFor } from '@kysera/testing'

await waitFor(async () => {
  const user = await db
    .selectFrom('users')
    .where('email', '=', 'test@example.com')
    .executeTakeFirst()
  return user !== undefined
})

// With options
await waitFor(async () => (await getProcessedCount()) >= 10, {
  timeout: 10000,
  interval: 200,
  timeoutMessage: 'Jobs did not complete'
})
```

### snapshotTable() {#snapshottable}

比較のためにテーブルの状態をスナップショットとして取得します。

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

テーブル内の行数をカウントします。

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

行が存在することをアサートします。

```typescript standalone
import { assertRowExists } from '@kysera/testing'
import { z } from 'zod'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

async function checkUser(db: Kysely<Database>) {
  const row = await assertRowExists(db, 'users', { email: 'test@example.com' })
  // assertRowExists verifies presence, then validate the returned unknown row.
  return z.object({ name: z.literal('Test User') }).parse(row)
}
```

### assertRowNotExists() {#assertrownotexists}

行が存在しないことをアサートします。

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## TypeScript の型 {#typescript-types}

```typescript
type IsolationLevel = 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
type CleanupStrategy = 'truncate' | 'transaction' | 'delete'
type FactoryFunction<T> = (overrides?: Partial<T>) => T
type SeedFunction<DB> = (trx: Transaction<DB>) => Promise<void>

// Per-field defaults for createFactory: plain values or zero-arg functions
type FactoryDefaults<T extends Record<string, unknown>> = {
  [K in keyof T]: T[K] | (() => T[K])
}

// Re-exported from @kysera/core for convenience
type Dialect = 'postgres' | 'mysql' | 'sqlite' | 'mssql'

interface WaitForOptions {
  timeout?: number // Default: 5000
  interval?: number // Default: 100
  timeoutMessage?: string
}
```

## ベストプラクティス {#best-practices}

### 1. 高速化のためにトランザクションロールバックを使用する {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. ファクトリを一度だけ定義する {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. シーダーを合成する {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. 適切なクリーンアップ戦略を選択する {#4-choose-right-cleanup-strategy}

- **Transaction**: 最速（`testInTransaction` を使用）
- **Truncate**: 高速な一括クリーンアップ、外部キー制約を自動処理
- **Delete**: 中速、外部キー制約に対して安全な順序が必要

## プラグインテスト {#plugin-testing}

Kysera プラグインを単体テストおよび統合テストシナリオで検証するためのユーティリティです。

### createMockPlugin() {#createmockplugin}

プラグインの相互作用や実行順序をテストするためのモックプラグインを作成します。

```typescript
import { createMockPlugin } from '@kysera/testing'

const mockPlugin = createMockPlugin('test-plugin', {
  onIntercept: (qb, ctx) => {
    console.log(`Intercepted ${ctx.operation} on ${ctx.table}`)
    return qb // Return unmodified
  },
  priority: 100
})

const executor = await createExecutor(db, [mockPlugin, softDeletePlugin()])

// Run some queries
await executor.selectFrom('users').selectAll().execute()

// Check recorded operations
expect(mockPlugin.operations).toHaveLength(1)
expect(mockPlugin.operations[0].operation).toBe('select')
expect(mockPlugin.operations[0].table).toBe('users')

// Reset tracking
mockPlugin.reset()
```

**戻り値:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named MockPlugin interface to import
Plugin & {
  operations: RecordedOperation[]
  reset: () => void
}

interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}
```

### spyOnPlugin() {#spyonplugin}

既存のプラグインをラップし、元の動作を維持したまますべての操作を記録します。

```typescript
import { spyOnPlugin } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const spiedPlugin = spyOnPlugin(softDeletePlugin())

const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

// Verify the plugin was called
expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')

// Reset call tracking
spiedPlugin.reset()
```

**戻り値:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

指定された操作に対してプラグインが期待どおりに動作することをアサートします。

```typescript
import { assertPluginBehavior } from '@kysera/testing'
import type { QueryBuilderContext } from '@kysera/executor'

const plugin = softDeletePlugin({ deletedAtColumn: 'deleted_at' })

const result = assertPluginBehavior(
  plugin,
  { where: () => mockQb }, // Mock query builder
  { operation: 'select', table: 'users', metadata: {} } as QueryBuilderContext,
  { shouldModifyQuery: true }
)

expect(result.intercepted).toBe(true)
expect(result.modified).toBe(true)
expect(result.error).toBeUndefined()
```

**戻り値:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

高速で分離されたプラグインテスト用のインメモリ SQLite データベースを作成します。

```typescript
import { createInMemoryDatabase } from '@kysera/testing'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT,
    deleted_at TEXT
  );
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    user_id INTEGER
  )
`)

const executor = await createExecutor(db, [softDeletePlugin()])

// Run tests against in-memory database
await executor.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()

// Clean up
await db.destroy()
```

:::note{title="依存関係"}
開発依存関係（devDependency）として `better-sqlite3` が必要です:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

setup、execute、verify、teardown の各フェーズを備えた、プラグイン統合テスト用の構造化されたテストハーネスを作成します。

```typescript standalone
import { createPluginTestHarness } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated } from 'kysely'
import assert from 'node:assert/strict'

interface Database {
  posts: {
    id: Generated<number>
    title: string
    deleted_at: string | null
    created_at: string | null
    updated_at: string | null
  }
}

const harness = createPluginTestHarness<Database>({
  plugins: [softDeletePlugin(), timestampsPlugin({ setUpdatedAtOnInsert: true })],
  schema: `CREATE TABLE posts (
    id INTEGER PRIMARY KEY, title TEXT, deleted_at TEXT, created_at TEXT, updated_at TEXT
  )`,
  seedData: async executor => {
    await executor.insertInto('posts').values({ title: 'Seed Post' }).execute()
  }
})

try {
  await harness.setup()
  const post = await harness.execute(async executor => {
    // Timestamps are added by repository extensions, not by raw insertInto().
    const orm = await createORM<Database>(executor, [])
    const posts = orm.createRepository(db => createSimpleRepository(db, 'posts', row => row))
    return posts.create({ title: 'Test Post' })
  })
  harness.verify(post, row => {
    assert.equal(row.title, 'Test Post')
    assert.ok(row.created_at)
    assert.ok(row.updated_at)
  })
} finally {
  await harness.teardown()
}
```

**ハーネスメソッド:**

| メソッド | 説明 |
|--------|-------------|
| `setup()` | データベースを作成し、スキーマを適用し、`seedData` を実行します |
| `execute(fn)` | エグゼキュータを使用してテスト関数を実行します |
| `verify(result, assertions)` | 結果に対してアサーションを実行します |
| `getDb()` | 生の Kysely インスタンスを返します |
| `teardown()` | データベースを破棄し、リソースをクリーンアップします |

### createTestExecutor() {#createtestexecutor}

ハーネスのワンショットな代替手段です。既存のテストデータベース（例: `createInMemoryDatabase` で作成したもの）をプラグイン対応のエグゼキュータでラップします。`debug: true` を指定すると、低優先度のレコーダープラグインが末尾に追加され、返される `operations` 配列にインターセプトされたすべての操作が記録されます。

```typescript
import { createInMemoryDatabase, createTestExecutor } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, deleted_at TEXT)
`)

const { executor, operations, cleanup } = await createTestExecutor({
  db,
  plugins: [softDeletePlugin()],
  debug: true
})

// Queries through `executor` are intercepted by the plugins;
// queries through `db` bypass them
const users = await executor.selectFrom('users').selectAll().execute()
expect(operations[0]?.operation).toBe('select')

await cleanup() // destroys the underlying database
```

<!-- doc-snippet: skip -->
```typescript
function createTestExecutor<DB>(
  options: CreateTestExecutorOptions<DB>
): Promise<TestExecutorResult<DB>>
```

オプションのピア依存関係 `@kysera/executor` が必要です（内部では `createExecutor` 経由でエグゼキュータが作成されます）。

### プラグインテストの型 {#plugin-testing-types}

```typescript
interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}

interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}

interface PluginAssertionOptions {
  expectedOperation?: QueryBuilderContext['operation']
  expectedTable?: string
  shouldModifyQuery?: boolean
}

// Mock executor context for unit-testing plugin hooks without a database
interface MockOperationContext {
  operation: QueryBuilderContext['operation']
  table: string
  executor: Kysely<unknown> | Transaction<unknown>
}

// Options for createTestExecutor()
interface CreateTestExecutorOptions<DB> {
  db: Kysely<DB> // database to wrap (e.g. from createInMemoryDatabase)
  plugins: Plugin[] // plugins to apply to the executor
  debug?: boolean // record intercepted operations on the result's `operations`
}

// Result of createTestExecutor()
interface TestExecutorResult<DB> {
  executor: KyseraExecutor<DB> // plugin-aware executor
  db: Kysely<DB> // the underlying database (bypasses plugins)
  operations: RecordedOperation[] // empty unless debug: true
  cleanup: () => Promise<void> // destroys the underlying database
}
```
