---
title: "架构"
description: "了解 Kysera 的架构设计与模式"
slug: "/zh/docs/core-concepts/architecture"
locale: "zh"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# 架构 {#architecture}


Kysera 采用模块化、分层的架构，旨在兼顾灵活性、类型安全与生产就绪性。该架构构建于三个核心层之上：**核心工具（Core Utilities）** → **执行器（基础层）** → **数据访问模式（DAL/Repository）**。

## 设计原则 {#design-principles}

### 1. 极简核心，其余皆可选 {#1-minimal-core-optional-everything}

核心包在设计上保持极简（约 8KB）：

- 错误处理与错误码
- 分页辅助函数（基于偏移量与基于游标）
- 类型定义（Executor、Timestamps 等）
- Logger 接口

基础设施工具（健康检查、重试、调试、测试）作为独立的可选包提供：

- `@kysera/infra` - 健康检查、重试、熔断器、优雅停机
- `@kysera/debug` - 查询日志记录、性能分析、SQL 格式化
- `@kysera/testing` - 测试工具（事务回滚、工厂函数）

其他所有功能（Repository 模式、插件）均是可选且支持 tree-shaking 的。

### 2. 最少外部依赖 {#2-minimal-external-dependencies}

核心包拥有极少的运行时依赖：

- `@kysera/executor` 零运行时依赖（仅将 `kysely` 作为 peer dependency）
- `@kysera/core` 将 `@kysera/executor` 列为依赖，但仅从中导入类型
- 所有其他核心包仅依赖内部 Kysera 包

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

这确保了：

- 最小化的安全攻击面
- 不会因传递依赖导致体积膨胀
- 对代码执行的完全掌控
- 支持 tree-shaking 的导出

### 3. 纯 ESM 架构 {#3-esm-only-architecture}

Kysera 面向现代运行环境，仅采用 ESM：

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

优势：

- 更快的模块加载速度
- 更高效的 tree-shaking
- 兼容 Deno 和 Bun
- 无 CommonJS 额外开销

### 4. TypeScript 严格模式 {#4-typescript-strict-mode}

所有包均采用最严格的 TypeScript 配置：

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## 三层架构 {#3-layer-architecture}

现代架构以 **@kysera/executor** 作为基础层：

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

实线路径为查询路径：应用程序调用 Repository 或 DAL 查询，executor 将已注册的插件应用到查询构建器，最终通过 Kysely 在数据库上执行 SQL。图中精简掉的细节包括：

- **插件**只需向 executor 注册一次（`createExecutor(db, [...])`），此后无论通过哪种数据访问模式发起查询，都会被拦截处理。
- **@kysera/executor** 体积约 8KB，零运行时依赖；其 `KyseraExecutor` 类型继承自 `Kysely<DB>`，因此可直接替换任何需要 Kysely 实例的位置。
- **工具包**位于调用栈旁侧，而非查询路径内部：`@kysera/core`（约 8KB）是模式包和插件包的运行时依赖，而 `@kysera/infra`、`@kysera/debug` 和 `@kysera/testing` 均为按需引入，不被其他包依赖。

### 依赖流向 {#dependency-flow}

箭头从包指向其所依赖的包：

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

有两条依赖边值得说明：`@kysera/core` 虽然将 `@kysera/executor` 列为依赖，但仅从中导入类型，因此 core 的打包产物中不会包含任何 executor 代码。此外，`@kysera/audit`、`@kysera/rls` 和 `@kysera/timestamps` 还会额外将 `@kysera/repository` 声明为 peer dependency 以支持其 Repository 扩展——而 `@kysera/soft-delete` 则不需要它。

## Repository 工厂模式 {#repository-factory-pattern}

工厂模式支持清晰的依赖注入：

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## 插件架构 {#plugin-architecture}

插件通过 `@kysera/executor` 基础层来扩展功能：

### 经由 Executor 的插件流转 {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. 查询拦截器（适用于 Repository 与 DAL） {#1-query-interceptors-work-with-both-repository--dal}

通过 executor 在查询执行前对其进行修改：

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. Repository 扩展（仅适用于 Repository） {#2-repository-extensions-work-with-repository-only}

向 Repository 添加新方法：

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## 性能特征 {#performance-characteristics}

| 包 | 体积 | 开销 | 依赖项 |
| ------------------ | ----------- | ------------------------- | ------------ |
| @kysera/core       | ~8KB        | 极低 | executor     |
| @kysera/executor   | ~8KB        | &lt;0.1ms（无拦截器） | 0            |
|                    |             | &lt;0.2ms（含拦截器） | (kysely peer)|
| @kysera/repository | ~22KB       | 每次查询 &lt;0.3ms | executor, dal, core|
| @kysera/dal        | ~4KB        | 每次查询 &lt;0.2ms | executor, core|
| @kysera/infra      | ~12KB       | 每次查询 &lt;0.2ms | core         |
| @kysera/debug      | ~5KB        | 每次查询 &lt;0.1ms | core         |
| @kysera/testing    | ~6KB        | 仅开发环境 | core         |
| 插件 | 每个 4-12KB | 每次查询 &lt;0.1ms | executor, core|

### 基准测试 {#benchmarks}

- 游标分页：72K 查询/秒
- Debug 插件：含内存管理下 18K 查询/秒
- 游标编解码：4-5M 操作/秒
