---
title: "架構"
description: "了解 Kysera 的架構設計與模式"
slug: "/zh-tw/docs/core-concepts/architecture"
locale: "zh-tw"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# 架構 {#architecture}


Kysera 採用模組化、分層式的架構設計，旨在兼顧彈性、型別安全與生產環境就緒度。此架構建構於三個核心層級之上：**核心工具（Core Utilities）** → **Executor（基礎層）** → **資料存取模式（DAL／Repository）**。

## 設計原則 {#design-principles}

### 1. 極簡核心，其餘皆為選配 {#1-minimal-core-optional-everything}

核心套件特意維持極簡設計（約 8KB）：

- 錯誤處理與錯誤代碼
- 分頁輔助工具（位移分頁與游標分頁）
- 型別定義（Executor、Timestamps 等）
- 日誌記錄器介面

基礎架構工具（健康檢查、重試、除錯、測試）皆為獨立的選用套件：

- `@kysera/infra` - 健康檢查、重試、斷路器、優雅關閉
- `@kysera/debug` - 查詢日誌、效能剖析、SQL 格式化
- `@kysera/testing` - 測試工具（交易回滾、工廠函式）

其餘所有功能（Repository 模式、外掛）皆為選用且支援 Tree-shaking。

### 2. 最少外部相依性 {#2-minimal-external-dependencies}

核心套件僅有極少的執行時期相依性：

- `@kysera/executor` 零執行時期相依性（僅將 `kysely` 列為 peer dependency）
- `@kysera/core` 將 `@kysera/executor` 列為相依套件，但僅從中匯入型別
- 所有其他核心套件僅相依於內部的 Kysera 套件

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

這可確保：

- 最小的安全性攻擊面
- 沒有間接相依套件造成的體積膨脹
- 對程式碼執行的完全掌控
- 支援 Tree-shaking 的匯出方式

### 3. 純 ESM 架構 {#3-esm-only-architecture}

Kysera 針對現代化執行環境採用純 ESM 設計：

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

優勢：

- 更快的模組載入速度
- 更佳的 Tree-shaking 效果
- 相容於 Deno 與 Bun
- 沒有 CommonJS 的額外負擔

### 4. TypeScript 嚴格模式 {#4-typescript-strict-mode}

所有套件皆採用最嚴格的 TypeScript 設定：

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

## 三層架構 {#3-layer-architecture}

現代架構以 **@kysera/executor** 作為基礎層：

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

實線路徑即為查詢路徑：您的應用程式呼叫 Repository 或 DAL 查詢，executor 會將已註冊的外掛套用至查詢建構器，最終透過 Kysely 對資料庫執行 SQL。圖表中濃縮的細節如下：

- **外掛**只需在 executor 中註冊一次（`createExecutor(db, [...])`），此後不論是由哪一種資料存取模式發出的查詢，外掛都會加以攔截。
- **@kysera/executor** 約 8KB 且零執行時期相依性；其 `KyseraExecutor` 型別擴充自 `Kysely<DB>`，因此可直接替換使用於任何預期傳入 Kysely 實例的地方。
- **工具套件**位於技術堆疊旁側，而非查詢路徑內部：`@kysera/core`（約 8KB）是模式與外掛套件的執行時期相依套件，而 `@kysera/infra`、`@kysera/debug` 與 `@kysera/testing` 則為選用套件，不被其他任何套件相依。

### 相依性流向 {#dependency-flow}

箭頭由套件指向其所相依的對象：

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

有兩條關聯值得特別說明：`@kysera/core` 雖將 `@kysera/executor` 列為相依套件，但僅匯入其型別，因此不會有任何 executor 程式碼被打包進 core 中。此外，`@kysera/audit`、`@kysera/rls` 與 `@kysera/timestamps` 額外將 `@kysera/repository` 宣告為 peer dependency 以支援其 Repository 擴充功能——`@kysera/soft-delete` 則不需要它。

## Repository 工廠模式 {#repository-factory-pattern}

工廠模式讓相依性注入變得清晰簡潔：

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

## 外掛架構 {#plugin-architecture}

外掛透過 `@kysera/executor` 基礎層來擴充功能：

### 透過 Executor 執行的外掛流程 {#plugin-flow-through-executor}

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

### 1. 查詢攔截器（同時適用於 Repository 與 DAL） {#1-query-interceptors-work-with-both-repository--dal}

透過 executor 在執行前修改查詢：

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

### 2. Repository 擴充（僅適用於 Repository） {#2-repository-extensions-work-with-repository-only}

為 Repository 新增方法：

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

## 效能特性 {#performance-characteristics}

| 套件 | 大小 | 額外開銷 | 相依性 |
| ------------------ | ----------- | ------------------------- | ------------ |
| @kysera/core       | ~8KB        | 極低                      | executor     |
| @kysera/executor   | ~8KB        | &lt;0.1ms（無攔截器）      | 0            |
|                    |             | &lt;0.2ms（含攔截器）      | (kysely peer)|
| @kysera/repository | ~22KB       | 每次查詢 &lt;0.3ms         | executor, dal, core|
| @kysera/dal        | ~4KB        | 每次查詢 &lt;0.2ms         | executor, core|
| @kysera/infra      | ~12KB       | 每次查詢 &lt;0.2ms         | core         |
| @kysera/debug      | ~5KB        | 每次查詢 &lt;0.1ms         | core         |
| @kysera/testing    | ~6KB        | 僅開發環境                 | core         |
| Plugins            | 各 4-12KB   | 每次查詢 &lt;0.1ms         | executor, core|

### 基準測試 {#benchmarks}

- 游標分頁：每秒 72K 次查詢
- 除錯外掛：每秒 18K 次查詢（含記憶體管理）
- 游標編碼：每秒 4-5M 次操作
