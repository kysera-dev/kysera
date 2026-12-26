---
title: "遷移指南 v0.8 → v0.9"
description: "從 Kysera v0.8 升級至 v0.9（kysely 0.29）"
slug: "/zh-tw/docs/guides/migration-v09"
locale: "zh-tw"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# 遷移指南：v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

v0.9 將工具組升級至 **kysely 0.29**、強化查詢運算子層，並修復了全程式碼庫稽核期間發現的多個靜默失敗漏洞。大多數應用程式無需修改程式碼即可升級 —— 以下的破壞性變更皆為對原本錯誤或危險行為的修正。

## 系統需求 {#requirements}

| 需求項目 | v0.8 | v0.9 |
| ----------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

與 Kysera 使用者相關的 Kysely 0.29 重點更新：`$pickTables`/`$omitTables` 編譯期輔助函式、全面支援受控交易（controlled transactions）、透過 `AbortSignal` 取消查詢，以及遷移匯出移至 `'kysely/migration'`（Kysera 內建自己的執行器 — 使用 `@kysera/migrations` 時無需變更匯入路徑）。

## 破壞性行為修正 {#breaking-behavior-corrections}

### 1. 格式錯誤的運算子值現在會拋出例外（`InvalidOperatorValueError`） {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

過去當有效運算子搭配格式錯誤的值時，會靜默地**略過該篩選條件**並回傳整個資料表：

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

如果您過去依賴舊有行為，請修正運算子值 — 它原本就沒有按照您的預期進行篩選。

### 2. `$ne` / `$nin` 現在遵循 MongoDB NULL 語意 {#2-ne--nin-now-follow-mongodb-null-semantics}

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

`$in: [x, null]` 現在也會匹配值為 NULL 的資料列。

### 3. `$ilike` 具備跨資料庫可攜性 {#3-ilike-is-portable}

`$ilike` 現在會編譯為 `LOWER(col) LIKE LOWER(pattern)`，可在所有方言中運作（過去會產生 PostgreSQL 的 `ILIKE` 關鍵字，導致在 MySQL/SQLite/MSSQL 上崩潰）。需要使用原生 `ILIKE`（例如 trigram 索引）的 PostgreSQL 使用者，請改用 DAL 或原始 kysely。

### 4. `orderBy` 與動態欄位名稱會進行驗證 {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` 過去會直接透傳，並在某些方言上靜默產生錯誤的排序；現在則會拋出例外。請分別傳入欄位名稱與排序方向：`paginate({ orderBy: 'name', orderDirection: 'desc' })`。

欄位名稱驗證不再依賴 `NODE_ENV`：識別符格式檢查一律執行（開銷極低），而當您提供 `allowedColumns` 時則會執行嚴格的白名單檢查。開發環境與正式環境現在的行為完全一致。

### 5. DAL `withTransaction` 修正：isolationLevel 與 schema 範圍巢狀交易 {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

修正了 `@kysera/dal` 中的兩個靜默失敗問題：

- `withTransaction(db, fn, { isolationLevel })` 現在會實際套用隔離層級。Kysely 建構器是不可變的（immutable）— 舊版程式碼丟棄了 `setIsolationLevel()` 回傳的建構器，導致每筆交易表面上看起來已設定，實際上仍以方言預設層級執行。
- 在交易內部建立的 schema 範圍 context（`createContext(ctx.db.withSchema(...), ...)`）不再遺失交易偵測：在其上執行巢狀 `withTransaction` 現在會正確開啟 **savepoint**，而非嘗試開啟第二筆頂層交易（kysely 0.29 會拒絕該行為；單一連線的 SQLite 則會發生死結）。

### 6. `testWithIsolation` 使用 kysely 的 `setIsolationLevel` {#6-testwithisolation-uses-kyselys-setisolationlevel}

`@kysera/testing` 的 `testWithIsolation` 不再發出原始的 `SET TRANSACTION ISOLATION LEVEL`（該語句在作用中的 MySQL 交易內會失敗，在 SQLite 上則是語法錯誤）。現在會改為委派給 kysely 具備方言感知能力的交易建構器。

## 新增功能 {#new-capabilities}

### Executor 涵蓋所有衍生實例 API（包含 kysely 0.29） {#executor-covers-every-derived-instance-api-incl-kysely-029}

外掛在以下情境中不再靜默失效：

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)`（過去僅公開 `execute`）
- `startTransaction()` 受控交易，包含由 savepoint 衍生的交易
- `connection()` 回呼函式
- `with(name, query)` 直接運算式 CTE 形式（kysely 0.29 新增）

原生 `#private` getter（`db.schema`、內省）現在可透過 Proxy 正常運作 — `executor.schema.createTable(...)` 過去會拋出 `Cannot read private member`。

### 別名資料表參考現在安全無虞 {#aliased-table-references-are-safe}

`selectFrom('users as u')` 過去會導致軟刪除（soft-delete）崩潰（產生無效的 SQL），或更糟的是 — 在設定了 `tables:` 允許清單時靜默略過外掛篩選條件。外掛現在會接收基礎資料表名稱以及 `context.alias` / `context.tableExpression`，且內建外掛會使用該別名限定其條件。Cross-join 陣列形式也會為每個項目套用外掛。

自訂外掛作者請注意：請使用 `context.alias ?? context.table` 來限定欄位條件。

### 遷移執行器諮詢鎖定（Advisory Lock） {#migration-runner-advisory-lock}

並行部署不再重複執行遷移：執行器會在每次執行前後取得 PostgreSQL `pg_try_advisory_lock` / MySQL `GET_LOCK`（預設 `advisoryLock: true`、`lockTimeoutMs: 60000`）。請參閱[遷移指南](/zh-tw/docs/guides/migrations#concurrent-deployments-advisory-lock)。

### `detectDialect` 可正確識別真實的 SQLite/MSSQL 實例 {#detectdialect-identifies-real-sqlitemssql-instances}

偵測機制現在以參數佔位符樣式（`$1` / `?` / `@1`）為依據，這在 kysely 的各編譯器之間毫無歧義。真實的 SQLite 實例過去會被誤判為 `postgres`（兩者皆使用雙引號識別符），進而將錯誤的時間戳記格式傳遞給 SQLite 上的外掛。

### MySQL 配接器修正（`@kysera/dialects`） {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` 可正確處理 MySQL 8 的大寫 `information_schema` 結果鍵值（過去會回傳 `undefined` 項目）
- `getDatabaseSize` 會將驅動程式回傳的 DECIMAL/BIGINT 字串轉換為數字（PostgreSQL 配接器亦同）

## 安全性強化（外掛層） {#security-hardening-plugin-layer}

### RLS 現在會在 DAL 路徑的異動操作上強制執行篩選原則 {#rls-now-enforces-filter-policies-on-dal-path-mutations}

過去 `executor.updateTable(...)` / `executor.deleteFrom(...)`（DAL 路徑）**完全沒有經過 RLS 檢查** — tenant-1 的 context 可以改寫或刪除 tenant-2 的資料列。現在 UPDATE 與 DELETE 陳述式會在 SQL 層級附加與 SELECT 相同的篩選述詞；若缺少 context（且 `allowUnfilteredQueries: false`），則會匹配零筆資料列。

**INSERT 限制：** INSERT 沒有可供限縮範圍的 WHERE 子句。值層級的原則檢查（`allow`/`validate`）會在儲存庫包裝器中執行 — 請透過儲存庫路由插入操作，或使用資料庫原生的 RLS 作為最後防線。

### soft-delete：「含已刪除資料」方法不再繞過其他外掛 {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` / `hardDelete()` 過去使用原始 Kysely 實例，靜默繞過了**所有**外掛 — 當與 RLS 併用時，這會洩漏其他租戶的資料列。現在它們改用限定範圍的退出機制（來自 `@kysera/executor` 的 `withPluginMetadata(executor, { includeDeleted: true })`）：僅略過軟刪除述詞，RLS 及其他外掛仍維持強制執行。

### soft-delete 限縮 UPDATE/DELETE 範圍 {#soft-delete-narrows-updatedelete}

透過 executor 執行的一般更新/刪除操作現在會附帶 `deleted_at IS NULL` — 已軟刪除的資料列無法再透過一般路徑被靜默修改或永久刪除。`softDelete`/`restore`/`hardDelete` 會在內部選擇退出此限制（`softDelete` 保持冪等性）。

### CTE 名稱已排除於外掛攔截之外 {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` 過去會將 `t` 視為真實資料表 — 軟刪除會輸出 `t.deleted_at`（無效的 SQL）。CTE 主體仍會被攔截；已註冊的 CTE 名稱則會被略過。回呼名稱建構器形式（`with(cte => cte('name')...)`）沒有靜態已知的名稱，因此不會被追蹤。

### ORM 儲存庫在交易內部會保留外掛 {#orm-repositories-keep-plugins-inside-transactions}

在透過 `createORM` 建立的儲存庫上呼叫 `repo.withTransaction(trx)`，過去會回傳一個**未掛載外掛**的儲存庫 — 沒有軟刪除方法、沒有時間戳記、沒有稽核紀錄、沒有 RLS 檢查，且靜默發生。現在它會針對經外掛包裝的交易重新執行完整的外掛擴充鏈。

## 建議模式提醒 {#recommended-pattern-reminder}

`repo.transaction(fn)` 會傳遞給回呼函式一個原始的 kysely `Transaction`。在回呼函式內部對**外部**儲存庫進行的呼叫仍會繫結至基礎 executor — 它們會逸出該交易，而且由於 kysely 0.29 嚴格的單一連線互斥鎖，在 SQLite 上會造成死結。請務必重新繫結：

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## 套件相依性變更 {#packaging-changes}

- `@kysera/executor` 現在是 soft-delete / timestamps / audit / rls 的**必要** peer dependency（這四個套件皆會從中匯入執行期值；未安裝時會在匯入期間失敗）。
- `RLSPluginOptionsSchema` 已從 `@kysera/rls` 主進入點移至 `@kysera/rls/schema` — 主進入點不再強制匯入 `zod`（其為選用的 peer dependency），與其他外掛保持一致。
