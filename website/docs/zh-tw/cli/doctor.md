---
title: "doctor"
description: "診斷環境、設定、驅動程式與資料庫健康狀態"
slug: "/zh-tw/docs/cli/doctor"
locale: "zh-tw"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

一次性環境健全度檢查。當發生異常狀況時——例如 CLI 找不到設定檔、驅動程式無法載入、遷移（migration）行為不如預期——或作為 CI pipeline 的第一步，在執行遷移前快速失敗（fail fast），都可以使用 `kysera doctor`。它會探測執行階段（runtime）、設定檔探索與驗證、資料庫驅動程式、資料庫連線能力、遷移狀態以及已安裝的 `@kysera/*` 套件版本，然後印出 pass/warn/fail 報告。

```bash
kysera doctor
```

## 選項 {#options}

| 選項 | 說明 |
| --------------------- | -------------------------- |
| `--json`              | 以 JSON 格式輸出             |
| `-c, --config <path>` | 設定檔路徑 |

## 檢查項目 {#what-gets-checked}

檢查項目以 `<section>.<name>` 命名空間區分，並分為五個區段：

| 區段 | 檢查項目 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | 比對 Node 版本與 CLI 的 `engines` 限制（`>=22.18.0`）；平台／架構（在 Bun 下執行時會回報 Bun）                     |
| `config`   | 哪個設定檔在探索中勝出（`--config` > `KYSERA_CONFIG` > 向上搜尋）；可見的環境輸入（`DATABASE_URL`、`.env`）；驗證結果   |
| `drivers`  | 所設定方言（dialect）對應的驅動程式（`pg`、`mysql2` 或 `better-sqlite3`）是否可匯入，以及解析出的版本                     |
| `database` | 連線能力與延遲（`SELECT 1`）；遷移狀態（追蹤資料表是否存在、已執行與待執行的數量）                                      |
| `versions` | CLI 本身的版本，以及在 `node_modules` 中找到的所有 `@kysera/*` 套件；當版本與 CLI 不一致時發出警告                    |

每個探測步驟都會回報檢查結果而非直接中止：在這裡，損壞的環境本來就是預期的輸入，因此失敗的探測會成為一筆 `fail` 檢查結果，其餘區段仍會繼續執行。依賴缺少先決條件（例如未設定資料庫、無法連線至資料庫）的檢查，會回報為略過的警告而非失敗。

## 結束代碼 {#exit-code}

當沒有任何檢查失敗時（允許出現警告），`kysera doctor` 會以 `0` 結束，否則以 `1` 結束。這讓它能直接作為 CI 閘道（CI gate）使用。

## 範例 {#example}

```bash
$ kysera doctor

Kysera Doctor

Runtime
  [OK] node: v24.13.0 (satisfies >=22.18.0)
  [OK] platform: darwin arm64 (node v24.13.0)

Configuration
  [OK] discovery: /work/my-app/kysera.config.ts
  [OK] env: DATABASE_URL not set; .env present; --config not given
  [OK] validation: valid (dialect: postgres)

Drivers
  [OK] pg: v8.23.1 (dialect: postgres)

Database
  [OK] connect: connected in 4ms (dialect: postgres)
  [WARN] migrations: 12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'

Versions
  [OK] cli: @kysera/cli v0.10.7
  [OK] packages: 4 package(s) at v0.10.7: core@0.10.7, dal@0.10.7, executor@0.10.7, repository@0.10.7

Summary: 9 pass, 1 warn, 0 fail
```

## JSON 輸出 {#json-output}

加上 `--json` 時，報告會是一個單一物件——`checks` 為 `{ id, status, detail }` 物件的陣列，`summary` 則彙整各項數量，其中 `summary.status` 為所有檢查中最嚴重的狀態：

```bash
kysera doctor --json
```

```json
{
  "checks": [
    { "id": "runtime.node", "status": "pass", "detail": "v24.13.0 (satisfies >=22.18.0)" },
    { "id": "config.validation", "status": "pass", "detail": "valid (dialect: postgres)" },
    { "id": "database.connect", "status": "pass", "detail": "connected in 4ms (dialect: postgres)" },
    { "id": "database.migrations", "status": "warn", "detail": "12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'" }
  ],
  "summary": { "pass": 9, "warn": 1, "fail": 0, "status": "warn" }
}
```

## CI 實戰範例 {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="警告僅供參考"}
待執行的遷移、缺少設定檔（將使用預設值）或 `@kysera/*` 版本偏移，全都會顯示為 `warn` 而非 `fail`——結束代碼仍維持 `0`。若您希望警告也能中斷建置，請改用更嚴格的 `jq -e '.summary.status == "pass"'` 判斷方式。
:::

## 延伸閱讀 {#see-also}

- [health](/zh-tw/docs/cli/health) — 在確認環境正常後進行定期健康檢查與指標監控
- [migrate](/zh-tw/docs/cli/migrate) — 處理待執行遷移的警告
- [設定](/zh-tw/docs/cli/configuration) — 瞭解設定檔探索與優先順序的運作方式
