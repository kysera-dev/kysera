---
title: "移行ガイド v0.7 → v0.8"
description: "Kysera v0.7 から v0.8 へのアップグレード"
slug: "/ja/docs/guides/migration-v08"
locale: "ja"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# 移行ガイド: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

このガイドでは、Kysera v0.7 から v0.8 への移行について説明します。v0.8 は非推奨 API を削除し、コードベース全体で命名規則を統一する**大規模なクリーンアップリリース**です。

## 概要 {#overview}

**バージョン 0.8** は以下の点に焦点を当てた破壊的変更を含むリリースです。

- **デフォルトでセキュアな RLS** - セキュリティ向上のため、`requireContext` のデフォルト値が `true` になりました
- **非推奨 API の削除** - v0.7 時点ですべての非推奨オプションおよび型エイリアスが削除されました
- **命名の統一** - 全パッケージで `Dialect` 型を一貫して使用するように統一されました
- **よりクリーンな API サーフェス** - インポートを簡素化し、レガシーなエクスポートを削減しました

:::warning{title="破壊的変更"}
v0.8 では v0.7 の非推奨 API がすべて削除されています。まだ非推奨 API からの移行を完了していない場合は、**まず v0.7 移行ガイドを確認し**、その後このガイドに従って v0.8 へのアップグレードを完了してください。
:::

## v0.8 での変更点 {#whats-changed-in-v08}

### 1. カーソルエンコードでの暗号化モジュールの遅延読み込み {#1-cursor-encoding-now-lazy-loads-crypto}

`paginateCursor` および `paginateCursorSimple` 内のカーソルエンコード処理でカーソルセキュリティ機構を遅延読み込みするようになり、カーソルの署名・暗号化が実際に使用される場合にのみ `node:crypto` が読み込まれます。これにより、署名付きカーソルを必要としないユーザーにとってもクロスランタイム互換性（Node.js、Bun、Deno）が維持されます。

呼び出し側のコード変更は不要です。どちらのページネーション関数もすでに非同期であり、カーソルは `pagination.nextCursor` および `cursor` オプションを通じて不透明な文字列として扱われます。（`encodeCursor`/`decodeCursor` は内部ヘルパーであり、`@kysera/core` のパブリックエクスポートであったことはありません。）

### 2. カーソル暗号化機能のサブパスエクスポート化 {#2-cursor-crypto-available-as-subpath-export}

カーソルの署名および暗号化関数は、不要なユーザーが `node:crypto` を読み込まなくて済むよう、専用のサブパスエクスポートから利用できるようになりました。

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

`CursorSecurityOptions` 型は引き続きメインの `@kysera/core` エントリポイントからも再エクスポートされます。

### 3. RLS プラグイン: `requireContext` のデフォルトが `true` に変更 {#3-rls-plugin-requirecontext-now-defaults-to-true}

**影響:** これはセキュリティ上の改善です。

RLS プラグインは、セキュリティ向上のためデフォルトでコンテキストを必須とするようになりました。以前は RLS コンテキストなしのクエリがフィルタリングされずに実行されていたため、マルチテナントアプリケーションで意図しないデータ漏洩につながる可能性がありました。

**影響:** アプリケーションに RLS コンテキストなしで実行されるコードパス（バックグラウンドジョブ、システム操作など）がある場合は、次のいずれかを行う必要があります。
- `rlsContext.asSystemAsync()` でラップする（推奨）
- または、プラグインオプションで明示的に `requireContext: false` を設定する

### 4. RLS プラグイン: `skipTables` オプションの削除 {#4-rls-plugin-skiptables-option-removed}

RLS プラグインで非推奨だった `skipTables` オプションが完全に削除されました。このオプションは v0.7.x で、より説明的な `excludeTables` オプションを推奨する形で非推奨となっていました。

**影響:** 引き続き `skipTables` を使用している場合、v0.8 ではコードが動作しなくなります。

### 5. `DatabaseDialect` 型エイリアスの削除 {#5-databasedialect-type-alias-removed}

`DatabaseDialect` 型エイリアスが複数のパッケージから削除されました。
- `@kysera/dialects`
- `@kysera/testing`
- それらを再エクスポートしていたその他のパッケージ

**影響:** `Dialect` の代わりに `DatabaseDialect` をインポートしている場合、TypeScript でエラーが発生します。

### 6. よりクリーンなパッケージエクスポート {#6-cleaner-package-exports}

v0.8 ではレガシーな再エクスポートを削除し、すべてのパッケージでパブリック API サーフェスを統一しています。

**影響:** 一部の非公開または内部的なインポートが機能しなくなる場合があります。

## 破壊的変更 {#breaking-changes}

:::danger{title="必要な対応"}
v0.7 の非推奨 API はすべて削除されました。v0.8 にアップグレードする前にコードを更新する必要があります。
:::

### 3. RLS プラグイン: `requireContext` のデフォルトが `true` に変更 {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**変更内容:**
`requireContext` オプションのデフォルト値が `false` から `true` に変更されました。これは意図しないデータ漏洩を防ぐためのセキュリティ上の改善です。

**変更前（v0.7.x - 許容的なデフォルト）:**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**変更後（v0.8.0 - セキュアなデフォルト）:**
```typescript
const postRepo = orm.createRepository(createPostRepository)

// Option 1: Always run within RLS context (recommended)
await rlsContext.runAsync(userContext, async () => {
  await postRepo.findAll() // ✅ Properly filtered
})

// Option 2: Use system context for privileged operations
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // ✅ Explicit bypass
})

// Option 3: Opt out of secure defaults (not recommended)
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,       // Restore old behavior
    allowUnfilteredQueries: true // Allow unfiltered access
  })
])
```

**移行手順:**
1. RLS コンテキストを設定していないコードパス（バックグラウンドジョブ、cron タスク、システム操作）を特定する
2. 明示的な特権アクセスとして `rlsContext.asSystemAsync()` でラップする
3. または、従来の動作が必要な場合は `requireContext: false` を設定する（非推奨）

### 4. RLS プラグイン: `skipTables` の削除 {#4-rls-plugin-skiptables-removed}

**変更内容:**
RLS プラグイン設定で `skipTables` オプションが使用できなくなりました。

**変更前（v0.7.x - 非推奨警告あり）:**
<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'audit_trail']  // ❌ Removed in v0.8
  })
])
```

**変更後（v0.8.0）:**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**移行手順:**
1. コードベース内のすべての `skipTables` を検索する
2. `excludeTables` にリネームする（機能は同一です）
3. その他の変更は不要です - オプションは同じように動作します

**検索パターン:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. `DatabaseDialect` 型エイリアスの削除 {#5-databasedialect-type-alias-removed-1}

**変更内容:**
`DatabaseDialect` 型エイリアスが削除されました。代わりに `@kysera/core` の `Dialect` を使用してください。

**変更前（v0.7.x - 非推奨通知あり）:**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**変更後（v0.8.0）:**
<!-- doc-snippet: skip -->
```typescript
import { Dialect } from '@kysera/core'  // ✅ Use this instead

// Or use the re-exported version for convenience
import { Dialect } from '@kysera/dialects'  // ✅ Re-exported from @kysera/core
import { Dialect } from '@kysera/testing'   // ✅ Re-exported from @kysera/core

function query(dialect: Dialect) {
  // ...
}
```

**移行手順:**
1. `DatabaseDialect` のすべてのインポートを検索する
2. 同じパッケージの `Dialect` に置き換える（現在は `@kysera/core` から再エクスポートされています）
3. または、必要に応じて `@kysera/core` から直接インポートする

**TypeScript 移行パターン:**
```typescript
// Use TypeScript's rename feature in VS Code:
// 1. Place cursor on "DatabaseDialect"
// 2. Press F2 (Rename Symbol)
// 3. Type "Dialect"
// 4. Press Enter

// Or use find-and-replace:
// Find:    import { DatabaseDialect } from
// Replace: import { Dialect } from
```

**検索パターン:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## 移行手順 {#migration-steps}

### ステップ 1: v0.7 の非推奨項目を確認する {#step-1-review-v07-deprecations}

v0.8 にアップグレードする前に、v0.7 のすべての非推奨 API からの移行が完了していることを確認してください。

**非推奨 API の確認:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

該当箇所が見つかった場合は、上記の**破壊的変更**セクションの移行手順に従ってください。

### ステップ 2: 依存関係を更新する {#step-2-update-dependencies}

すべての Kysera パッケージを v0.8.x に更新します。

```bash
# Update all packages
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5
```

**ピア依存関係:**
ピア依存関係が最新であることを確認します。

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### ステップ 3: RLS プラグイン設定を更新する {#step-3-update-rls-plugin-configuration}

すべての `skipTables` オプションを `excludeTables` に置き換えます。

**変更前（v0.7.x）:**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'migrations', 'audit_trail']  // ❌ Old option
  })
])
```

**変更後（v0.8.0）:**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'migrations', 'audit_trail']  // ✅ New option
  })
])
```

**自動移行:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### ステップ 4: 型インポートを更新する {#step-4-update-type-imports}

`DatabaseDialect` を `Dialect` に置き換えます。

**変更前（v0.7.x）:**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'
import type { DatabaseDialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: DatabaseDialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**変更後（v0.8.0）:**
```typescript
import { Dialect } from '@kysera/dialects'
import type { Dialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**または @kysera/core から直接インポートする場合:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**自動移行:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### ステップ 5: 型チェックを実行する {#step-5-run-type-checking}

インポートとオプションを更新した後、型エラーがないことを確認します。

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**よくある型エラー:**

1. **excludeTables の不足:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **修正方法:** `skipTables` を `excludeTables` に置き換えます

2. **不明な型 DatabaseDialect:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **修正方法:** 代わりに `Dialect` をインポートします

### ステップ 6: テストを更新する {#step-6-update-tests}

テストが非推奨 API を参照している場合は更新します。

**変更前（v0.7.x）:**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { DatabaseDialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: DatabaseDialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        skipTables: ['system_logs']  // ❌ Old option
      })
    ])

    // Test code...
  })
})
```

**変更後（v0.8.0）:**
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { Dialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: Dialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        excludeTables: ['system_logs']  // ✅ New option
      })
    ])

    // Test code...
  })
})
```

### ステップ 7: 全テストスイートを実行する {#step-7-run-full-test-suite}

v0.8 ですべてのテストがパスすることを確認します。

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### ステップ 8: ドキュメントを更新する（該当する場合） {#step-8-update-documentation-if-applicable}

社内のドキュメントやコード例を管理している場合は、以下を更新してください。

1. `skipTables` へのすべての参照を `excludeTables` に更新する
2. `DatabaseDialect` へのすべての参照を `Dialect` に更新する
3. コード例内のバージョン番号を v0.8.x に更新する

## 完全な移行例 {#complete-migration-example}

すべての変更点をまとめた完全な例を示します。

**変更前（v0.7.x）:**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { DatabaseDialect } from '@kysera/dialects'  // ❌ Old type
import type { RLSSchema } from '@kysera/rls'

const dialect: DatabaseDialect = 'postgres'  // ❌ Old type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      skipTables: ['migrations', 'system_logs']  // ❌ Old option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

**変更後（v0.8.0）:**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Dialect } from '@kysera/dialects'  // ✅ New type
import type { RLSSchema } from '@kysera/rls'

const dialect: Dialect = 'postgres'  // ✅ New type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      excludeTables: ['migrations', 'system_logs']  // ✅ New option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

## 破壊的変更の概要 {#breaking-changes-summary}

v0.8.0 における破壊的変更の一覧は以下のとおりです。

### @kysera/core {#kyseracore}

| 変更点                             | 以前の動作                   | 新しい動作                                          |
| ---------------------------------- | ---------------------------- | --------------------------------------------------- |
| 内部のカーソルエンコード処理       | 暗号化モジュールを即時読み込み | 暗号化モジュールを遅延読み込み（パブリック API 変更なし） |
| カーソル暗号化サブパス             | 利用不可                     | `@kysera/core/cursor-crypto` から利用可能           |

### @kysera/rls {#kyserarls}

| 変更点                           | 以前の動作                | 新しい動作                                        |
| -------------------------------- | ------------------------- | ------------------------------------------------- |
| `requireContext` デフォルト値    | `false`（許容的）         | `true`（デフォルトでセキュア）                    |
| `skipTables` オプション          | 非推奨だが利用可能        | **削除** - `excludeTables` を使用                 |

### 型エイリアス {#type-aliases}

| 削除された型        | 代替        | パッケージ           |
| ------------------- | ----------- | -------------------- |
| `DatabaseDialect`   | `Dialect`   | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`   | `@kysera/testing`    |

**注意:** `Dialect` は `@kysera/core` からエクスポートされており、利便性のために `@kysera/dialects` と `@kysera/testing` からも再エクスポートされています。

## トラブルシューティング {#troubleshooting}

### 問題: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**エラー全文:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**原因:** v0.8.0（デフォルトで `requireContext: true`）へのアップグレード後、RLS コンテキストなしでクエリを実行しています。

**解決策:**

```typescript
const postRepo = orm.createRepository(createPostRepository)

// Solution 1: Wrap in RLS context (for user operations)
await rlsContext.runAsync(
  { auth: { userId: user.id, tenantId: user.tenantId, roles: user.roles }, timestamp: new Date() },
  async () => {
    await postRepo.findAll()
  }
)

// Solution 2: Use system context (for background jobs)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll()
})

// Solution 3: Opt out of secure defaults (not recommended)
rlsPlugin({
  schema: rlsSchema,
  requireContext: false,
  allowUnfilteredQueries: true
})
```

### 問題: "Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**エラー全文:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**原因:** 削除された `skipTables` オプションを使用しています。

**解決策:** `excludeTables` に置き換えます。

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### 問題: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**エラー全文:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**原因:** 削除された `DatabaseDialect` 型をインポートしています。

**解決策:** 代わりに `Dialect` をインポートします。

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### 問題: アップグレード後にビルドが失敗する {#issue-build-fails-after-upgrade}

**原因:** 古い型定義やビルドキャッシュが残っています。

**解決策:** キャッシュをクリアして再ビルドします。

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```

### 問題: 移行後にテストが失敗する {#issue-tests-fail-after-migration}

**原因:** テストユーティリティやモックが非推奨 API を使用しています。

**解決策:** テストファイル内の非推奨 API を検索します。

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

その後、上記の移行手順に従って更新してください。

### 問題: サードパーティプラグインが動作しない {#issue-third-party-plugins-dont-work}

**原因:** サードパーティプラグインがまだ非推奨 API を使用している可能性があります。

**解決策:**
1. プラグインに v0.8 対応バージョンがあるか確認する
2. プラグインの作成者に v0.8 への対応を連絡する
3. プラグインがメンテナンスされていない場合は、フォークして更新することを検討する

**一時的な回避策:**
プラグインが更新されるまで v0.7.x に留まるか、Kysera 公式プラグインに移行してください。
## 移行チェックリスト {#migration-checklist}

完全な移行を確認するために、以下のチェックリストを使用してください。

- [ ] **package.json の更新** - すべての Kysera パッケージを ^0.8.0 に更新
- [ ] **RLS コンテキストの処理** - すべてのクエリが `rlsContext.runAsync()` 内で実行されるようにするか、システム操作に `asSystemAsync()` を使用
- [ ] **skipTables の置換** - すべての箇所を `excludeTables` に置換
- [ ] **DatabaseDialect の置換** - すべての箇所を `Dialect` に置換
- [ ] **インポートの更新** - 正しいパッケージから `Dialect` をインポート
- [ ] **型チェックの実行** - TypeScript のエラーがないことを確認
- [ ] **テストの更新** - すべてのテストファイルを移行（テスト内の RLSContextError を確認）
- [ ] **テストスイートの実行** - すべてのテストがパスすることを確認
- [ ] **ドキュメントの更新** - 内部ドキュメントを更新（該当する場合）
- [ ] **変更履歴の確認** - パッケージ固有の変更がないか確認

## 自動移行スクリプト {#automated-migration-script}

移行作業の大部分を自動化するには、以下の bash スクリプトを使用します。

```bash
#!/bin/bash

# kysera-v08-migrate.sh - Automated migration to v0.8.0

echo "🔄 Migrating to Kysera v0.8.0..."

# 1. Replace skipTables with excludeTables
echo "📝 Replacing skipTables with excludeTables..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +

# 2. Replace DatabaseDialect with Dialect
echo "📝 Replacing DatabaseDialect with Dialect..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +

# 3. Update package.json
echo "📦 Updating dependencies..."
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5

# 4. Clear cache and rebuild
echo "🧹 Clearing cache..."
turbo daemon clean
rm -rf node_modules/.cache

# 5. Run type checking
echo "🔍 Running type check..."
pnpm typecheck

# 6. Run tests
echo "🧪 Running tests..."
pnpm test

echo "✅ Migration complete!"
echo ""
echo "⚠️  Please review the changes and verify all tests pass."
echo "📚 See migration guide: https://kysera.dev/docs/guides/migration-v08"
```

**使い方:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**注意:** コミットする前に、自動変更の内容を必ず確認してください！

## 次のステップ {#next-steps}

v0.8 への移行が完了したら、次のステップに進みます。

1. **変更履歴の確認:** [v0.8.0 リリースノート](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **CI/CD の更新:** デプロイパイプラインが v0.8.x を使用していることを確認
3. **問題の監視:** 本番環境でエッジケースが発生しないか監視
4. **次のアップグレードの計画:** v0.9 が利用可能です — [移行ガイド v0.8 → v0.9](/ja/docs/guides/migration-v09) を参照

## ヘルプ {#getting-help}

移行中に問題が発生した場合は、以下を参照してください。

- **ドキュメント:** [API リファレンス](/ja/docs/api/overview) を確認
- **GitHub Issues:** [バグを報告する、または質問する](https://github.com/kysera-dev/kysera/issues)

## 関連項目 {#see-also}

- [移行ガイド v0.6 → v0.7](/ja/docs/guides/migration-v07) - 前回の移行ガイド
- [RLS プラグイン](/ja/docs/plugins/rls) - 行レベルセキュリティ（Row-Level Security）のドキュメント
- [Dialects API](/ja/docs/api/dialects) - データベース方言（Dialect）のサポート
- [テストガイド](/ja/docs/guides/testing) - テストのベストプラクティス
- [ベストプラクティス](/ja/docs/guides/best-practices) - 本番環境でのパターン
- [変更履歴](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - 完全な変更履歴
