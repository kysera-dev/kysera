---
title: "遷移指南 v0.7 → v0.8"
description: "從 Kysera v0.7 升級至 v0.8"
slug: "/zh-tw/docs/guides/migration-v08"
locale: "zh-tw"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# 遷移指南：v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

本指南說明如何從 Kysera v0.7 遷移至 v0.8。這是一個**重大清理版本**，移除了已棄用的 API 並統一整個程式碼庫的命名慣例。

## 概覽 {#overview}

**v0.8 版本**為包含重大變更的發行版本，主要著重於以下項目：

- **預設安全的 RLS** - `requireContext` 現在預設為 `true`，以提升安全性
- **移除已棄用的 API** - 全面移除所有來自 v0.7 的已棄用選項與型別別名
- **標準化命名** - 在所有套件中統一使用 `Dialect` 型別
- **更精簡的 API 介面** - 簡化匯入方式並減少舊版匯出項目

:::warning{title="重大變更"}
v0.8 已移除所有來自 v0.7 的已棄用 API。若您尚未完成棄用 API 的遷移，請**先檢閱 v0.7 遷移指南**，再依照本指南完成升級至 v0.8。
:::

## v0.8 的變更內容 {#whats-changed-in-v08}

### 1. 游標編碼現已改為延遲載入加密模組 {#1-cursor-encoding-now-lazy-loads-crypto}

`paginateCursor` 與 `paginateCursorSimple` 內部的游標編碼機制現已改為延遲載入游標安全模組，因此僅在實際使用游標簽章或加密功能時才會載入 `node:crypto`。這能為不需要已簽章游標的使用者保留跨執行環境相容性（Node.js、Bun、Deno）。

呼叫端無需進行任何變更：這兩個分頁函式原本即為非同步函式，而游標依然是透過 `pagination.nextCursor` 與 `cursor` 選項傳遞的不透明字串。（`encodeCursor`/`decodeCursor` 為內部輔助函式，從未作為 `@kysera/core` 的公開匯出項目。）

### 2. 游標加密功能現已作為子路徑匯出 {#2-cursor-crypto-available-as-subpath-export}

游標簽章與加密函式現已透過專屬的子路徑匯出提供，以避免讓不需要該功能的使用者載入 `node:crypto`：

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

`CursorSecurityOptions` 型別仍會從主要的 `@kysera/core` 進入點重新匯出。

### 3. RLS 外掛：`requireContext` 現在預設為 `true` {#3-rls-plugin-requirecontext-now-defaults-to-true}

**影響：** 這是一項安全性改進。

RLS 外掛現在預設強制要求提供上下文，以提升安全性。在過去，沒有 RLS 上下文的查詢會在未經過濾的情況下執行，這可能導致多租戶應用程式發生意外的資料外洩。

**影響：** 若您的應用程式包含在沒有 RLS 上下文情況下執行的程式碼路徑（例如背景工作、系統操作），您必須採取以下其中一種作法：
- 使用 `rlsContext.asSystemAsync()` 包裝這些操作（建議）
- 或在外掛選項中明確設定 `requireContext: false`

### 4. RLS 外掛：移除 `skipTables` 選項 {#4-rls-plugin-skiptables-option-removed}

RLS 外掛中已棄用的 `skipTables` 選項已被徹底移除。此選項於 v0.7.x 即已標記為棄用，並由語意更明確的 `excludeTables` 選項取代。

**影響：** 若您仍在使用 `skipTables`，您的程式碼在 v0.8 中將會無法正常運作。

### 5. 移除 `DatabaseDialect` 型別別名 {#5-databasedialect-type-alias-removed}

`DatabaseDialect` 型別別名已從多個套件中移除：
- `@kysera/dialects`
- `@kysera/testing`
- 其他重新匯出該型別的套件

**影響：** 若您匯入的是 `DatabaseDialect` 而非 `Dialect`，TypeScript 將會回報錯誤。

### 6. 更精簡的套件匯出 {#6-cleaner-package-exports}

v0.8 移除了舊版的重新匯出項目，並統一所有套件的公開 API 介面。

**影響：** 部分未經文件記載或內部的匯入路徑可能不再有效。

## 重大變更 {#breaking-changes}

:::danger{title="必要操作"}
所有來自 v0.7 的已棄用 API 皆已移除。升級至 v0.8 前，您必須先更新程式碼。
:::

### 3. RLS 外掛：`requireContext` 現在預設為 `true` {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**變更內容：**
`requireContext` 選項現在預設為 `true`，而非 `false`。這是一項可防止意外資料外洩的安全性改進。

**變更前（v0.7.x - 寬鬆的預設值）：**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**變更後（v0.8.0 - 安全的預設值）：**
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

**遷移步驟：**
1. 找出未設定 RLS 上下文的程式碼路徑（背景工作、排程任務、系統操作）
2. 使用 `rlsContext.asSystemAsync()` 包裝這些操作，以取得明確的特權存取權限
3. 若您仍需要舊有行為，亦可設定 `requireContext: false`（不建議）

### 4. RLS 外掛：移除 `skipTables` {#4-rls-plugin-skiptables-removed}

**變更內容：**
RLS 外掛設定中已不再提供 `skipTables` 選項。

**變更前（v0.7.x 含棄用警告）：**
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

**變更後（v0.8.0）：**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**遷移步驟：**
1. 在您的程式碼庫中搜尋所有使用到 `skipTables` 的位置
2. 將其重新命名為 `excludeTables`（兩者功能完全相同）
3. 無需其他修改——此選項的運作方式完全一致

**搜尋模式：**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. 移除 `DatabaseDialect` 型別別名 {#5-databasedialect-type-alias-removed-1}

**變更內容：**
`DatabaseDialect` 型別別名已被移除。請改用來自 `@kysera/core` 的 `Dialect`。

**變更前（v0.7.x 含棄用通知）：**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**變更後（v0.8.0）：**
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

**遷移步驟：**
1. 找出所有匯入 `DatabaseDialect` 的位置
2. 替換為從同一套件匯入的 `Dialect`（現已從 `@kysera/core` 重新匯出）
3. 如有偏好，亦可直接從 `@kysera/core` 匯入

**TypeScript 遷移模式：**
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

**搜尋模式：**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## 遷移步驟 {#migration-steps}

### 步驟 1：檢視 v0.7 的棄用項目 {#step-1-review-v07-deprecations}

在升級至 v0.8 之前，請確認您已完成所有 v0.7 棄用項目的遷移：

**檢查是否有已棄用的 API：**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

若發現任何使用位置，請依照上方**重大變更**章節的遷移步驟進行調整。

### 步驟 2：更新相依套件 {#step-2-update-dependencies}

將所有 Kysera 套件更新至 v0.8.x：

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

**同級相依套件（Peer Dependencies）：**
確認同級相依套件已更新至最新版本：

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### 步驟 3：更新 RLS 外掛設定 {#step-3-update-rls-plugin-configuration}

將所有 `skipTables` 選項替換為 `excludeTables`：

**變更前（v0.7.x）：**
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

**變更後（v0.8.0）：**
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

**自動化遷移：**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### 步驟 4：更新型別匯入 {#step-4-update-type-imports}

將 `DatabaseDialect` 替換為 `Dialect`：

**變更前（v0.7.x）：**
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

**變更後（v0.8.0）：**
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

**或直接從 @kysera/core 匯入：**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**自動化遷移：**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### 步驟 5：執行型別檢查 {#step-5-run-type-checking}

更新匯入與選項後，請驗證是否沒有任何型別錯誤：

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**常見型別錯誤：**

1. **缺少 excludeTables：**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **修正方式：** 將 `skipTables` 替換為 `excludeTables`

2. **未知型別 DatabaseDialect：**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **修正方式：** 改為匯入 `Dialect`

### 步驟 6：更新測試 {#step-6-update-tests}

若您的測試中有參照到已棄用的 API，請一併更新：

**變更前（v0.7.x）：**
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

**變更後（v0.8.0）：**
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

### 步驟 7：執行完整測試套件 {#step-7-run-full-test-suite}

驗證所有測試皆能在 v0.8 下通過：

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### 步驟 8：更新文件（若適用） {#step-8-update-documentation-if-applicable}

若您有維護內部文件或程式碼範例：

1. 將所有參照到的 `skipTables` 更新為 `excludeTables`
2. 將所有參照到的 `DatabaseDialect` 更新為 `Dialect`
3. 將範例中的版本號碼更新為 v0.8.x

## 完整遷移範例 {#complete-migration-example}

以下為彙整所有變更的完整範例：

**變更前（v0.7.x）：**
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

**變更後（v0.8.0）：**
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

## 重大變更摘要 {#breaking-changes-summary}

以下為 v0.8.0 中所有重大變更的完整清單：

### @kysera/core {#kyseracore}

| 變更項目 | 先前行為 | 新版行為 |
| ---------------------------------- | ---------------------------- | --------------------------------------------------- |
| 內部游標編碼 | 預先載入加密模組 | 延遲載入加密模組（公開 API 無變更） |
| 游標加密子路徑 | 未提供 | 可透過 `@kysera/core/cursor-crypto` 使用 |

### @kysera/rls {#kyserarls}

| 變更項目 | 先前行為 | 新版行為 |
| -------------------------------- | ------------------------- | ------------------------------------------------- |
| `requireContext` 預設值 | `false`（寬鬆） | `true`（預設安全） |
| `skipTables` 選項 | 已棄用但仍可用 | **已移除** - 請改用 `excludeTables` |

### 型別別名 {#type-aliases}

| 已移除型別 | 替代型別 | 套件 |
| ------------------- | ----------- | -------------------- |
| `DatabaseDialect` | `Dialect` | `@kysera/dialects` |
| `DatabaseDialect` | `Dialect` | `@kysera/testing` |

**注意：** `Dialect` 由 `@kysera/core` 匯出，並為方便使用而由 `@kysera/dialects` 與 `@kysera/testing` 重新匯出。

## 疑難排解 {#troubleshooting}

### 問題：「RLSContextError: RLS context required」 {#issue-rlscontexterror-rls-context-required}

**完整錯誤訊息：**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**原因：** 升級至 v0.8.0（預設 `requireContext: true`）後，在沒有 RLS 上下文的情況下執行查詢。

**解決方案：**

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

### 問題：「Property 'skipTables' does not exist」 {#issue-property-skiptables-does-not-exist}

**完整錯誤訊息：**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**原因：** 使用了已被移除的 `skipTables` 選項。

**解決方案：** 替換為 `excludeTables`：

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### 問題：「Cannot find name 'DatabaseDialect'」 {#issue-cannot-find-name-databasedialect}

**完整錯誤訊息：**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**原因：** 匯入了已被移除的 `DatabaseDialect` 型別。

**解決方案：** 改為匯入 `Dialect`：

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### 問題：升級後建置失敗 {#issue-build-fails-after-upgrade}

**原因：** 過時的型別定義或建置快取。

**解決方案：** 清除快取並重新建置：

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

### 問題：遷移後測試失敗 {#issue-tests-fail-after-migration}

**原因：** 測試工具或模擬（mock）程式碼仍在使用已棄用的 API。

**解決方案：** 在測試檔案中搜尋已棄用的 API：

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

接著依照上述的遷移步驟進行更新。

### 問題：第三方外掛無法運作 {#issue-third-party-plugins-dont-work}

**原因：** 第三方外掛可能仍在使用已棄用的 API。

**解決方案：**
1. 檢查該外掛是否已有相容於 v0.8 的版本
2. 聯繫外掛作者以更新支援 v0.8
3. 若該外掛已停止維護，請考慮建立分支（fork）並自行更新

**暫時替代方案：**
維持在 v0.7.x 直到外掛更新，或遷移至官方的 Kysera 外掛。
## 遷移檢查清單 {#migration-checklist}

使用這份檢查清單以確保完成所有遷移項目：

- [ ] **更新 package.json** - 將所有 Kysera 套件更新至 ^0.8.0
- [ ] **處理 RLS 上下文** - 確保所有查詢都在 `rlsContext.runAsync()` 內執行，或針對系統操作使用 `asSystemAsync()`
- [ ] **取代 skipTables** - 將所有使用處取代為 `excludeTables`
- [ ] **取代 DatabaseDialect** - 將所有使用處取代為 `Dialect`
- [ ] **更新匯入** - 從正確的套件匯入 `Dialect`
- [ ] **執行型別檢查** - 沒有 TypeScript 錯誤
- [ ] **更新測試** - 完成所有測試檔案的遷移（檢查測試中是否出現 RLSContextError）
- [ ] **執行測試套件** - 所有測試皆通過
- [ ] **更新文件** - 更新內部文件（如適用）
- [ ] **檢閱變更日誌** - 確認是否有任何特定套件的變更

## 自動化遷移腳本 {#automated-migration-script}

使用此 bash 腳本可自動化處理大部分的遷移作業：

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

**使用方式：**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**注意：** 在提交變更前，請務必檢閱自動化修改的內容！

## 後續步驟 {#next-steps}

成功遷移至 v0.8 後：

1. **檢閱變更日誌：** [v0.8.0 版本說明](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **更新 CI/CD：** 確保部署管線使用 v0.8.x
3. **監控問題：** 留意正式環境中的邊緣情況
4. **規劃下一次升級：** v0.9 已推出 — 請參閱[遷移指南 v0.8 → v0.9](/zh-tw/docs/guides/migration-v09)

## 取得協助 {#getting-help}

如果您在遷移過程中遇到問題：

- **文件：** 查閱 [API 參考](/zh-tw/docs/api/overview)
- **GitHub Issues：** [回報錯誤或提出問題](https://github.com/kysera-dev/kysera/issues)

## 另請參閱 {#see-also}

- [遷移指南 v0.6 → v0.7](/zh-tw/docs/guides/migration-v07) - 先前的遷移指南
- [RLS 外掛](/zh-tw/docs/plugins/rls) - 資料列層級安全性（Row-Level Security）文件
- [Dialects API](/zh-tw/docs/api/dialects) - 資料庫方言支援
- [測試指南](/zh-tw/docs/guides/testing) - 測試最佳實踐
- [最佳實踐](/zh-tw/docs/guides/best-practices) - 正式環境模式
- [變更日誌](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - 完整變更日誌
