---
title: "迁移指南 v0.8 → v0.9"
description: "从 Kysera v0.8 升级到 v0.9（kysely 0.29）"
slug: "/zh/docs/guides/migration-v09"
locale: "zh"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# 迁移指南：v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

v0.9 将工具集迁移至 **kysely 0.29**，加固了查询操作符层，并修复了在全代码库审计期间发现的多个静默失败漏洞。大多数应用无需修改代码即可升级——下述破坏性变更均是对原本错误或危险行为的修正。

## 环境要求 {#requirements}

| 要求 | v0.8 | v0.9 |
| ---- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

与 Kysera 用户相关的 Kysely 0.29 重点更新：`$pickTables`/`$omitTables` 编译期辅助方法、全面受控事务、通过 `AbortSignal` 取消查询，以及迁移导出移至 `'kysely/migration'`（Kysera 自带运行器——使用 `@kysera/migrations` 无需更改导入路径）。

## 破坏性行为修正 {#breaking-behavior-corrections}

### 1. 格式错误的操作符值现在会抛出异常（`InvalidOperatorValueError`） {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

此前，合法操作符若传入格式错误的值，会静默**丢弃该过滤条件**并返回整张表的数据：

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

如果你此前依赖了旧行为，请修复操作符的值——它之前根本没有按你预想的方式进行过滤。

### 2. `$ne` / `$nin` 现在遵循 MongoDB NULL 语义 {#2-ne--nin-now-follow-mongodb-null-semantics}

```typescript
// Rows where age IS NULL now MATCH $ne / $nin (as in MongoDB):
await repo.find({ where: { age: { $ne: 30 } } })
// v0.8: WHERE age <> 30            (NULL rows silently dropped)
// v0.9: WHERE (age <> 30 OR age IS NULL)

// Exclude NULLs explicitly when you need SQL semantics:
await repo.find({ where: { age: { $ne: 30, $isNotNull: true } } })
// or include null in the exclusion list:
await repo.find({ where: { age: { $nin: [30, null] } } })
```

`$in: [x, null]` 现在同样会匹配 NULL 行。

### 3. `$ilike` 现在具备跨方言可移植性 {#3-ilike-is-portable}

`$ilike` 会编译为 `LOWER(col) LIKE LOWER(pattern)`，可在所有数据库方言上运行（此前它会生成 PostgreSQL 的 `ILIKE` 关键字，导致在 MySQL/SQLite/MSSQL 上崩溃）。需要使用原生 `ILIKE`（如 trigram 索引）的 PostgreSQL 用户应使用 DAL 或原生 kysely。

### 4. `orderBy` 与动态列名会经过校验 {#4-orderby-and-dynamic-column-names-are-validated}

此前 `paginate({ orderBy: 'name desc' })` 会被直接透传，并在某些方言上静默产生错误排序；现在会直接抛出异常。请将列名和排序方向分开传入：`paginate({ orderBy: 'name', orderDirection: 'desc' })`。

列名校验不再依赖 `NODE_ENV`：标识符格式检查始终运行（开销极低），当你提供 `allowedColumns` 时还会运行严格的白名单检查。开发环境与生产环境现在的行为完全一致。

### 5. DAL `withTransaction` 修复：`isolationLevel` 与 schema 作用域嵌套 {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

修复了 `@kysera/dal` 中的两处静默失败问题：

- `withTransaction(db, fn, { isolationLevel })` 现在会真正应用隔离级别。Kysely 构建器是不可变的——旧代码丢弃了 `setIsolationLevel()` 返回的构建器，导致看似配置了隔离级别，实际每个事务仍以方言默认级别运行。
- 在事务内部创建的 schema 作用域上下文（`createContext(ctx.db.withSchema(...), ...)`）不再丢失事务检测：在其上嵌套调用 `withTransaction` 现在会正确开启一个 **savepoint**，而不是尝试开启第二个顶层事务（kysely 0.29 会拒绝该操作；单连接 SQLite 则会因此死锁）。

### 6. `testWithIsolation` 使用 kysely 的 `setIsolationLevel` {#6-testwithisolation-uses-kyselys-setisolationlevel}

`@kysera/testing` 中的 `testWithIsolation` 不再发送原生的 `SET TRANSACTION ISOLATION LEVEL` 语句（该语句在活跃的 MySQL 事务中会失败，在 SQLite 上则是语法错误）。它现在会委托给 kysely 的方言感知事务构建器。

## 新增能力 {#new-capabilities}

### Executor 覆盖所有派生实例 API（含 kysely 0.29） {#executor-covers-every-derived-instance-api-incl-kysely-029}

插件不再会在以下调用中静默丢失：

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)`（此前仅暴露了 `execute`）
- `startTransaction()` 受控事务，包括从 savepoint 派生的事务
- `connection()` 回调
- `with(name, query)` 直接表达式 CTE 形式（kysely 0.29 新增）

原生 `#private` getter（如 `db.schema`、自省相关 API）现在可以正常穿透代理——此前 `executor.schema.createTable(...)` 会抛出 `Cannot read private member`。

### 带别名的表引用现在安全可靠 {#aliased-table-references-are-safe}

`selectFrom('users as u')` 此前会导致软删除崩溃（生成无效 SQL），甚至更糟——在设置了 `tables:` 白名单时静默跳过插件过滤器。现在插件会接收到基础表名以及 `context.alias` / `context.tableExpression`，内置插件会使用该别名来限定其查询条件。交叉连接的数组形式也会逐项应用插件。

自定义插件作者请注意：请使用 `context.alias ?? context.table` 来限定列条件。

### 迁移运行器咨询锁（Advisory Lock） {#migration-runner-advisory-lock}

并发部署不再会重复执行迁移：运行器会在每次执行前后获取 PostgreSQL `pg_try_advisory_lock` 或 MySQL `GET_LOCK`（默认 `advisoryLock: true`，`lockTimeoutMs: 60000`）。请参阅[迁移指南](/zh/docs/guides/migrations#concurrent-deployments-advisory-lock)。

### `detectDialect` 能够识别真实的 SQLite/MSSQL 实例 {#detectdialect-identifies-real-sqlitemssql-instances}

检测逻辑现在基于参数占位符风格（`$1` / `?` / `@1`），这在 kysely 的各个编译器之间具有唯一性。此前真实的 SQLite 实例会被误判为 `postgres`（因为两者都使用双引号标识符），从而向 SQLite 上的插件传递错误的时间戳格式。

### MySQL 适配器修复（`@kysera/dialects`） {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` 现已兼容 MySQL 8 大写的 `information_schema` 结果键名（此前会返回包含 `undefined` 的条目）
- `getDatabaseSize` 会将驱动返回的 DECIMAL/BIGINT 字符串转换为数字（PostgreSQL 适配器亦同步修复）

## 安全加固（插件层） {#security-hardening-plugin-layer}

### RLS 现会在 DAL 路径的变更操作上强制执行过滤策略 {#rls-now-enforces-filter-policies-on-dal-path-mutations}

此前 `executor.updateTable(...)` / `executor.deleteFrom(...)`（DAL 路径）**完全没有经过 RLS 检查**——tenant-1 的上下文可能会篡改或删除 tenant-2 的数据行。现在 UPDATE 和 DELETE 语句会在 SQL 层级追加与 SELECT 相同的过滤谓词；如果缺少上下文（且 `allowUnfilteredQueries: false`），则匹配零行。

**INSERT 限制：** INSERT 没有可用于收窄范围的 WHERE 子句。值级别的策略检查（`allow`/`validate`）在 repository 包装器中运行——请通过 repository 路由插入操作，或使用数据库原生的 RLS 作为兜底防线。

### soft-delete：“包含已删除”方法不再绕过其他插件 {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` / `hardDelete()` 此前直接使用原始 Kysely 实例，静默绕过了**所有**插件——与 RLS 联用时会泄漏其他租户的数据行。它们现在改用作用域退出机制（来自 `@kysera/executor` 的 `withPluginMetadata(executor, { includeDeleted: true })`）：仅跳过软删除谓词，RLS 及其他插件仍保持强制生效。

### soft-delete 收窄 UPDATE/DELETE 范围 {#soft-delete-narrows-updatedelete}

通过 executor 执行的通用更新/删除操作现在会附带 `deleted_at IS NULL` 条件——已软删除的数据行不再能通过通用路径被静默修改或硬删除。`softDelete`/`restore`/`hardDelete` 会在内部退出该限制（`softDelete` 保持幂等性）。

### CTE 名称不再被插件拦截 {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` 此前会将 `t` 视为真实表——soft-delete 会因此生成 `t.deleted_at`（无效 SQL）。现在 CTE 主体仍会被拦截，而己注册的 CTE 名称则会被跳过。回调命名构建器形式（`with(cte => cte('name')...)`）在静态上无法得知名称，因此不会被追踪。

### ORM repository 在事务内部保留插件 {#orm-repositories-keep-plugins-inside-transactions}

在通过 `createORM` 创建的 repository 上调用 `repo.withTransaction(trx)` 此前会返回一个**未挂载插件**的 repository——没有软删除方法、没有时间戳、没有审计记录、没有 RLS 检查，且静默失效。现在它会针对经过插件包装的事务重新执行完整的插件扩展链。

## 推荐模式提醒 {#recommended-pattern-reminder}

`repo.transaction(fn)` 向回调提供的是原始 kysely `Transaction`。在回调内部直接调用**外层** repository 的方法仍会绑定到基础 executor——它们会逃逸出事务之外，并且在 kysely 0.29 严格的单连接互斥锁下会在 SQLite 上导致死锁。请务必重新绑定：

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## 打包与依赖变更 {#packaging-changes}

- `@kysera/executor` 现在是 soft-delete / timestamps / audit / rls 的**必需** peer 依赖（这四个包都会在运行时从其中导入值；未安装该包时会在导入阶段报错）。
- `RLSPluginOptionsSchema` 从 `@kysera/rls` 主入口移至 `@kysera/rls/schema`——主入口不再硬性导入 `zod`（`zod` 为可选 peer 依赖），与其他插件保持一致。
