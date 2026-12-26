---
title: "Node.js、Bun 與 Deno"
description: "在各種 JavaScript 執行時期中執行 Kysera——包含保證支援項目、測試涵蓋範圍與各執行時期的設定方式"
slug: "/zh-tw/docs/guides/runtimes"
locale: "zh-tw"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js、Bun 與 Deno {#node-js-bun-and-deno}

Kysera 支援所有三大伺服器端 JavaScript 執行時期。本指南說明「跨執行時期（cross-runtime）」對這些套件的具體意義、哪些部分屬於特定執行時期（主要是驅動程式），以及如何啟動與設定各個執行時期。

## 跨執行時期在此的具體意義 {#what-cross-runtime-means-here}

- **僅支援 ESM。** 每個套件皆附帶 `"type": "module"` 並僅提供 ESM 匯出——沒有 CommonJS 建置版本。
- **平台中立的建置。** 套件打包為純粹的現代 ESM，未內嵌任何 Node 專屬的墊片（shim）或 CJS 互通層；任何執行時期專屬的相依項目（例如 Node 內建模組、資料庫驅動程式）皆保留在打包產物外部。
- **Kysely 是這 13 個函式庫的 peer dependency。** 請將其與您的資料庫驅動程式一同安裝。CLI 則直接宣告了 Kysely 及其支援的驅動程式。
- **審慎使用 Node 內建模組並一律加上 `node:` 前綴**，Node、Bun 與 Deno 皆可解析此格式：
  - `node:crypto` 支援 `@kysera/core/cursor-crypto` 中的簽章游標分頁，以及 CLI 與 `@kysera/testing` 中的公鑰驗證。
  - `node:async_hooks` — 在 `@kysera/rls` 中使用 `AsyncLocalStorage` 進行上下文傳遞。三個執行時期皆支援此模組。
- **以執行時期偵測取代預設假設**，處理環境真正存在差異之處：例如用於讀取環境變數的 `getEnv`（見下文），以及 `@kysera/infra` 的關閉輔助函式，它會偵測程序訊號支援度，並在缺乏支援時退回發出警告並改採手動關閉（`createShutdownController`）。

這些函式庫宣告支援 **Node.js >= 22** 與 **Bun >= 1.0**。CLI 及其產生的專案需要 **Node.js >= 22.18.0**。Deno 沒有對應的 `engines` 欄位；假定使用支援 `npm:` 指定符（specifier）的近期 Deno 版本。

### 已測試與預期可運作的範圍 {#tested-vs-expected-to-work}

明確說明支援保證：

- 完整測試套件（單元測試加上針對 PostgreSQL、MySQL 與 SQLite 的多資料庫整合測試）皆在 **Node.js** 下執行；CI 使用 Node 22.x 與 24.x。
- **Bun** 與 **Deno** 則透過同一份冒煙測試（`test/runtime-compatibility.mjs`）驗證。該測試會在各執行時期中匯入全部 13 個套件，並測試對執行時期敏感的功能（`node:crypto` 游標簽章、`node:async_hooks` RLS 上下文）：

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- 資料庫**驅動程式**僅在 Node 上透過自動化測試套件進行驗證。在 Bun 與 Deno 上，下方列出的驅動程式依據各自執行時期的支援度預期應可正常運作，但不包含在本儲存庫的自動化測試矩陣中。

## 環境變數：`getEnv` {#environment-variables-getenv}

來自 `@kysera/core` 的 `getEnv` 可在任何執行時期讀取環境變數——在 Node.js 與 Bun 上讀取 `process.env`，在 Deno 上呼叫 `Deno.env.get()`——且在瀏覽器中或 Deno 未加上 `--allow-env` 執行時會回傳 `undefined`（而非拋出錯誤）：

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## 驅動程式是執行時期專屬的部分 {#drivers-are-the-runtime-specific-part}

Kysera 本身與資料庫方言無關；執行時期的限制主要來自 Kysely 的方言及其底層驅動程式。Kysely 0.29 內建 `PostgresDialect`（`pg`）、`MysqlDialect`（`mysql2`）、`SqliteDialect`（相容 `better-sqlite3` 的控制代碼）以及 `MssqlDialect`（`tedious` + `tarn`）。

| 方言 / 驅動程式 | Node.js ≥ 22 | Bun ≥ 1.0 | Deno |
| --------------------------------- | ------------------- | ------------------------------- | ------------------------------------- |
| `PostgresDialect` + `pg` | 本儲存庫已測試 | 預期可運作 | 透過 `npm:pg` 預期可運作 |
| `SqliteDialect` + `better-sqlite3`| 本儲存庫已測試 | 預期可運作（Node-API） | 不建議使用（原生擴充套件） |
| `MysqlDialect` + `mysql2` | 本儲存庫已測試 | 預期可運作 | 未涵蓋於此 |
| `MssqlDialect` + `tedious` | 支援 | 未涵蓋於此 | 未涵蓋於此 |

:::tip

在 Bun 上使用 SQLite 時，建議優先選擇 `better-sqlite3`——這是本儲存庫自身測試套件所使用的驅動程式，且 Bun 會將其作為標準 Node-API 模組載入。Bun 內建的 `bun:sqlite` 需要第三方 Kysely 方言，本專案未使用也未測試該方言；若您決定採用，請自行針對您的工作負載進行驗證。

:::

在 Deno 上請避免使用原生擴充套件（native addons）：請選擇網路型資料庫（透過 `npm:pg` 連接 PostgreSQL 是最直接的方式）來取代 SQLite。

## 各執行時期啟動設定 {#per-runtime-bootstrap}

相同的 Kysera 程式碼可在所有環境中執行；只有驅動程式的匯入與連線設定有所不同。

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun（透過 better-sqlite3 使用 SQLite） {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

使用 `bun run app.ts` 執行——無需建置步驟；Bun 會直接執行 TypeScript。

### Deno（透過 npm: 指定符使用 PostgreSQL） {#deno-postgresql-via-npm-specifiers}

在解析 `npm:` 匯入之前，請先將專案的 `.npmrc` 指向 [Omnitron registry](/zh-tw/docs/getting-started#prerequisites)。請將產生的 Deno lockfile 提交至版本控制。

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

對於較大型的專案，可將 `npm:` 指定符移至 `deno.json` 的 `imports` 對應表中，讓原始碼檔案能使用單純的 `kysely` / `@kysera/*` 匯入路徑，藉此維持跨執行時期的可攜性。

關於 Deno 的兩點注意事項：

- `getEnv` 需要 `--allow-env` 權限；若未提供該權限，它會回傳 `undefined` 而非拋出錯誤。
- Deno 要求內建模組的匯入必須帶有 `node:` 前綴。Kysera 發佈的建置產物已保證符合此規範——建置後的處理步驟會還原打包工具所移除的前綴——因此 `@kysera/core/cursor-crypto` 與 `@kysera/rls` 可在 Deno 下順利載入。

## 相關文件 {#related}

- [快速入門](/zh-tw/docs/getting-started)
- [多資料庫設定](/zh-tw/docs/guides/multi-database) — 深入說明各資料庫方言的連線設定
- [正式環境維運](/zh-tw/docs/guides/production) — 健康檢查、容錯韌性、優雅關閉
- [疑難排解](/zh-tw/docs/guides/troubleshooting)
