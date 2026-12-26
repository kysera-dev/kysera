---
title: "迁移指南 v0.7 → v0.8"
description: "从 Kysera v0.7 升级到 v0.8"
slug: "/zh/docs/guides/migration-v08"
locale: "zh"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# 迁移指南：v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

本指南介绍如何从 Kysera v0.7 迁移至 v0.8。这是一个**重要的清理版本**，移除了所有已弃用的 API，并在整个代码库中统一了命名规范。

## 概述 {#overview}

**v0.8 版本**是一个包含破坏性变更的版本，主要聚焦于以下方面：

- **默认安全的 RLS** - `requireContext` 现默认设为 `true`，以提升安全性
- **移除已弃用的 API** - v0.7 中所有已弃用的选项和类型别名现已全部移除
- **标准化命名** - 在所有包中统一使用 `Dialect` 类型
- **更简洁的 API 表面** - 简化导入路径并减少遗留导出

:::warning{title="破坏性变更"}
v0.8 移除了 v0.7 中所有已弃用的 API。如果您尚未将代码从已弃用的 API 迁移出去，**请先查阅 v0.7 迁移指南**，然后再按照本指南完成向 v0.8 的升级。
:::

## v0.8 变更内容 {#whats-changed-in-v08}

### 1. 游标编码现改为懒加载加密模块 {#1-cursor-encoding-now-lazy-loads-crypto}

`paginateCursor` 和 `paginateCursorSimple` 内部的游标编码现改为懒加载游标安全机制，因此只有在实际使用游标签名或加密功能时才会引入 `node:crypto`。对于不需要签名游标的使用方，这保留了跨运行时兼容性（Node.js、Bun、Deno）。

调用方无需任何修改：这两个分页函数原本就是异步的，且游标依然作为不透明字符串通过 `pagination.nextCursor` 和 `cursor` 选项传递。（`encodeCursor`/`decodeCursor` 为内部辅助函数——它们从未作为 `@kysera/core` 的公共导出对外提供。）

### 2. 游标加密功能现已作为子路径导出提供 {#2-cursor-crypto-available-as-subpath-export}

游标签名和加密函数现通过专门的子路径导出提供，避免让不需要该功能的使用方引入 `node:crypto`：

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

`CursorSecurityOptions` 类型仍会从 `@kysera/core` 主入口重新导出。

### 3. RLS 插件：`requireContext` 现默认设为 `true` {#3-rls-plugin-requirecontext-now-defaults-to-true}

**影响：**这是一项安全性改进。

RLS 插件现默认强制要求上下文，以提升安全性。此前，未带 RLS 上下文的查询会以未过滤的状态执行，这可能导致多租户应用中发生意外的数据泄漏。

**影响：**如果您的应用存在未带 RLS 上下文执行的代码路径（例如后台任务、系统操作），则必须采取以下任一方式：
- 使用 `rlsContext.asSystemAsync()` 包裹这些操作（推荐）
- 或在插件选项中显式设置 `requireContext: false`

### 4. RLS 插件：移除 `skipTables` 选项 {#4-rls-plugin-skiptables-option-removed}

RLS 插件中已弃用的 `skipTables` 选项已被彻底移除。该选项在 v0.7.x 中已被弃用，并由语义更清晰的 `excludeTables` 选项替代。

**影响：**如果您仍在使用 `skipTables`，代码在 v0.8 中将无法编译或正常运行。

### 5. 移除 `DatabaseDialect` 类型别名 {#5-databasedialect-type-alias-removed}

`DatabaseDialect` 类型别名已从多个包中移除：
- `@kysera/dialects`
- `@kysera/testing`
- 其他曾重新导出该类型的包

**影响：**如果您导入的是 `DatabaseDialect` 而非 `Dialect`，TypeScript 将会报错。

### 6. 更简洁的包导出 {#6-cleaner-package-exports}

v0.8 移除了遗留的重新导出，并在所有包中统一了公共 API 表面。

**影响：**部分未文档化的导入或内部导入可能不再可用。

## 破坏性变更 {#breaking-changes}

:::danger{title="必需操作"}
v0.7 中所有已弃用的 API 均已移除。升级至 v0.8 之前，您必须先更新代码。
:::

### 3. RLS 插件：`requireContext` 现默认设为 `true` {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**变更内容：**
`requireContext` 选项现默认设为 `true` 而非 `false`。这是一项用于防止意外数据泄漏的安全性改进。

**迁移前（v0.7.x - 宽松默认行为）：**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**迁移后（v0.8.0 - 安全默认行为）：**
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

**迁移步骤：**
1. 识别未设置 RLS 上下文的代码路径（后台任务、定时任务、系统操作）
2. 使用 `rlsContext.asSystemAsync()` 将其包裹，以显式授予特权访问
3. 如果确实需要保留旧行为，可设置 `requireContext: false`（不推荐）

### 4. RLS 插件：移除 `skipTables` {#4-rls-plugin-skiptables-removed}

**变更内容：**
RLS 插件配置中不再提供 `skipTables` 选项。

**迁移前（v0.7.x，带弃用警告）：**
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

**迁移后（v0.8.0）：**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**迁移步骤：**
1. 在代码库中查找所有 `skipTables` 的使用位置
2. 将其重命名为 `excludeTables`（功能完全一致）
3. 无需其他改动——两个选项的工作方式完全相同

**搜索模式：**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. 移除 `DatabaseDialect` 类型别名 {#5-databasedialect-type-alias-removed-1}

**变更内容：**
`DatabaseDialect` 类型别名已被移除。请改用来自 `@kysera/core` 的 `Dialect`。

**迁移前（v0.7.x，带弃用提示）：**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**迁移后（v0.8.0）：**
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

**迁移步骤：**
1. 查找所有 `DatabaseDialect` 的导入
2. 将其替换为同一个包中的 `Dialect`（现从 `@kysera/core` 重新导出）
3. 如有需要，也可直接从 `@kysera/core` 导入

**TypeScript 迁移模式：**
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

**搜索模式：**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## 迁移步骤 {#migration-steps}

### 第 1 步：检查 v0.7 中的已弃用项 {#step-1-review-v07-deprecations}

升级至 v0.8 之前，请确保您已从 v0.7 中所有已弃用的 API 完成迁移：

**检查已弃用的 API：**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

如果找到任何匹配项，请按照上文**破坏性变更**一节中的迁移步骤进行处理。

### 第 2 步：更新依赖 {#step-2-update-dependencies}

将所有 Kysera 包更新至 v0.8.x：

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

**Peer 依赖：**
确保 peer 依赖均为最新版本：

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### 第 3 步：更新 RLS 插件配置 {#step-3-update-rls-plugin-configuration}

将所有 `skipTables` 选项替换为 `excludeTables`：

**迁移前（v0.7.x）：**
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

**迁移后（v0.8.0）：**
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

**自动迁移：**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### 第 4 步：更新类型导入 {#step-4-update-type-imports}

将 `DatabaseDialect` 替换为 `Dialect`：

**迁移前（v0.7.x）：**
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

**迁移后（v0.8.0）：**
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

**或直接从 @kysera/core 导入：**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**自动迁移：**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### 第 5 步：运行类型检查 {#step-5-run-type-checking}

更新导入和选项后，验证是否存在类型错误：

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**常见类型错误：**

1. **缺少 excludeTables：**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **修复方式：**将 `skipTables` 替换为 `excludeTables`

2. **未知类型 DatabaseDialect：**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **修复方式：**改为导入 `Dialect`

### 第 6 步：更新测试 {#step-6-update-tests}

如果您的测试中引用了已弃用的 API，请予以更新：

**迁移前（v0.7.x）：**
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

**迁移后（v0.8.0）：**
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

### 第 7 步：运行完整测试套件 {#step-7-run-full-test-suite}

验证所有测试在 v0.8 下均可顺利通过：

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### 第 8 步：更新文档（如适用） {#step-8-update-documentation-if-applicable}

如果您维护内部文档或代码示例：

1. 将所有 `skipTables` 引用更新为 `excludeTables`
2. 将所有 `DatabaseDialect` 引用更新为 `Dialect`
3. 将示例中的版本号更新为 v0.8.x

## 完整迁移示例 {#complete-migration-example}

以下完整示例汇总展示了上述所有变更：

**迁移前（v0.7.x）：**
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

**迁移后（v0.8.0）：**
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

## 破坏性变更汇总 {#breaking-changes-summary}

以下是 v0.8.0 中所有破坏性变更的完整列表：

### @kysera/core {#kyseracore}

| 变更项 | 此前行为 | 新行为 |
| ------ | -------- | ------ |
| 内部游标编码 | 预先加载加密模块 | 懒加载加密模块（公共 API 无变化） |
| 游标加密子路径 | 不可用 | 可通过 `@kysera/core/cursor-crypto` 使用 |

### @kysera/rls {#kyserarls}

| 变更项 | 此前行为 | 新行为 |
| ------ | -------- | ------ |
| `requireContext` 默认值 | `false`（宽松模式） | `true`（默认安全模式） |
| `skipTables` 选项 | 已弃用但仍可用 | **已移除** - 请改用 `excludeTables` |

### 类型别名 {#type-aliases}

| 已移除的类型 | 替代类型 | 所属包 |
| ------------ | -------- | ------ |
| `DatabaseDialect` | `Dialect` | `@kysera/dialects` |
| `DatabaseDialect` | `Dialect` | `@kysera/testing` |

**注意：**`Dialect` 从 `@kysera/core` 导出，并由 `@kysera/dialects` 和 `@kysera/testing` 重新导出以方便使用。

## 故障排除 {#troubleshooting}

### 问题："RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**完整错误：**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**原因：**升级至 v0.8.0（默认 `requireContext: true`）后，在没有 RLS 上下文的情况下执行了查询。

**解决方案：**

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

### 问题："Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**完整错误：**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**原因：**使用了已移除的 `skipTables` 选项。

**解决方案：**替换为 `excludeTables`：

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### 问题："Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**完整错误：**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**原因：**导入了已移除的 `DatabaseDialect` 类型。

**解决方案：**改为导入 `Dialect`：

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### 问题：升级后构建失败 {#issue-build-fails-after-upgrade}

**原因：**类型定义过时或存在旧的构建缓存。

**解决方案：**清除缓存并重新构建：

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

### 问题：迁移后测试失败 {#issue-tests-fail-after-migration}

**原因：**测试工具或 Mock 使用了已弃用的 API。

**解决方案：**在测试文件中搜索已弃用的 API：

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

然后按照上文的迁移步骤进行更新。

### 问题：第三方插件无法正常工作 {#issue-third-party-plugins-dont-work}

**原因：**第三方插件可能仍在使用已弃用的 API。

**解决方案：**
1. 检查该插件是否有兼容 v0.8 的版本
2. 联系插件作者，请求其适配 v0.8
3. 如果插件已不再维护，可考虑 Fork 后自行更新

**临时变通方案：**
在插件完成更新前暂留于 v0.7.x，或迁移至官方 Kysera 插件。
## 迁移检查清单 {#migration-checklist}

使用此检查清单确保完成全部迁移：

- [ ] **更新 package.json** - 将所有 Kysera 包升级至 ^0.8.0
- [ ] **处理 RLS 上下文** - 确保所有查询都在 `rlsContext.runAsync()` 内运行，或对系统操作使用 `asSystemAsync()`
- [ ] **替换 skipTables** - 将所有出现的项替换为 `excludeTables`
- [ ] **替换 DatabaseDialect** - 将所有出现的项替换为 `Dialect`
- [ ] **更新导入** - 从正确的包中导入 `Dialect`
- [ ] **运行类型检查** - 无 TypeScript 错误
- [ ] **更新测试** - 迁移所有测试文件（检查测试中的 RLSContextError）
- [ ] **运行测试套件** - 所有测试通过
- [ ] **更新文档** - 更新内部文档（如适用）
- [ ] **查看更新日志** - 检查是否有特定包的变更

## 自动化迁移脚本 {#automated-migration-script}

使用此 bash 脚本自动完成大部分迁移工作：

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

**用法：**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**注意：** 在提交前请务必检查自动化修改的内容！

## 下一步 {#next-steps}

成功迁移到 v0.8 后：

1. **查看更新日志：**[v0.8.0 发布说明](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **更新 CI/CD：**确保部署流水线使用 v0.8.x
3. **监控问题：**留意生产环境中的边界情况
4. **规划下一次升级：**v0.9 现已发布——请参阅[迁移指南 v0.8 → v0.9](/zh/docs/guides/migration-v09)

## 获取帮助 {#getting-help}

如果在迁移过程中遇到问题：

- **文档：**查阅 [API 参考](/zh/docs/api/overview)
- **GitHub Issues：**[报告 Bug 或提问](https://github.com/kysera-dev/kysera/issues)

## 另请参阅 {#see-also}

- [迁移指南 v0.6 → v0.7](/zh/docs/guides/migration-v07) - 上一版本迁移指南
- [RLS 插件](/zh/docs/plugins/rls) - 行级安全性文档
- [Dialects API](/zh/docs/api/dialects) - 数据库方言支持
- [测试指南](/zh/docs/guides/testing) - 测试最佳实践
- [最佳实践](/zh/docs/guides/best-practices) - 生产环境模式
- [更新日志](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - 完整更新日志
