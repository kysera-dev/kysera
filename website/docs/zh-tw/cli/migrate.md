---
title: "migrate"
description: "資料庫遷移指令"
slug: "/zh-tw/docs/cli/migrate"
locale: "zh-tw"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

資料庫遷移（migration）管理。這是你日常開發最常使用的指令群組：建立遷移檔案、套用遷移、檢查資料庫目前狀態，並在發生問題時執行回滾、納管（baseline）或驗證。它直接建構於 [@kysera/migrations](/zh-tw/docs/api/migrations) 執行器之上，因此使用函式庫的應用程式與 CLI 會共用相同的行為與相同的追蹤資料表。

## 快速參考 {#quick-reference}

| 指令 | 說明 |
| ---- | ---- |
| `create` | 建立新的遷移檔案 |
| `up` | 執行待處理的遷移 |
| `down` | 回滾遷移（預設：最近一次的遷移） |
| `status` | 顯示已執行與待處理的遷移 |
| `list` | 列出所有遷移 |
| `baseline` | 將遷移標記為已執行而不實際執行 |
| `verify` | 驗證已執行的遷移是否與磁碟上的檔案相符（checksum 飄移檢查） |
| `reset` | 回滾所有遷移（危險！） |
| `fresh` | 刪除所有資料表並重新執行遷移（危險！） |

## 執行追蹤與鎖定機制 {#how-runs-are-tracked-and-locked}

- **追蹤資料表** — 已執行的遷移會記錄在 `migrations` 資料表中（可透過 `migrations.tableName` 設定）：以 `name` 為主鍵、包含 `executed_at`，以及 CLI 為 `verify` 維護的可空 `checksum` 欄位。此資料表結構相容於直接使用 `@kysera/migrations` 建立的資料表（會就地新增 checksum 欄位），也相容於舊版 CLI 建立的資料表（其額外欄位會繼續寫入資料）。
- **諮詢鎖（Advisory locks）** — 在 PostgreSQL 與 MySQL 上，並行執行會透過資料庫諮詢鎖進行序列化（SQLite 本質上即為單一寫入者）。第二個 `kysera migrate up` 最多會等待 `migrations.lockTimeout`（預設為 10 秒），逾時則以錯誤碼 `MIGRATION_LOCKED` 失敗——絕不會交錯執行。可透過 `migrations.lockTable: false` 停用（不安全）。
- **原子性記錄** — 每次遷移都會與其追蹤資料表的寫入操作在同一個交易（transaction）中執行，因此執行中途崩潰不會留下已套用但未記錄的遷移。
- **唯讀操作** — `status`、`list`、`verify` 以及所有的 `--dry-run` 都不會執行任何寫入操作；它們甚至不會建立追蹤資料表。

## 遷移檔案 {#migration-files}

檔案位於 `migrations.directory`（預設為 `./migrations`），命名格式為 `YYYYMMDDHHMMSS_name.ts`——檔案會依檔名順序執行，且 `.ts`、`.js` 與 `.mjs` 檔案皆會被自動探索。每個遷移檔案都必須匯出 `up` 與 `down`：

```typescript title="migrations/20260802140146_create_users.ts" example
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

TypeScript 遷移檔案會被直接匯入，無需建置步驟。這仰賴 Node 的型別剝離（type stripping）功能（CLI 需要 Node >= 22.18，該版本已支援此功能；Bun 亦可使用），因此請保持遷移檔案僅使用可擦除的（erasable）TypeScript 語法：型別註記可以，enum 與 namespace 則不行。兩個具有相同基礎檔名（例如同時存在 `.ts` 與 `.js` 複本）的檔案會視為錯誤。

## create {#create}

建立新的遷移檔案。時間戳記前綴會自動為你產生。

```bash
kysera migrate create add_users_table
```

**選項：**

| 選項 | 說明 |
| ---- | ---- |
| `-d, --dir <path>` | 遷移目錄（預設：`./migrations`） |
| `--directory <path>` | `--dir` 的別名 |
| `-t, --template <type>` | 遷移範本（預設：`default`） |
| `--ts` / `--no-ts` | 產生 TypeScript（預設）或 JavaScript |
| `--table <name>` | 用於資料表相關範本的資料表名稱 |
| `--columns <list>` | 以逗號分隔的欄位定義（`name:type:nullable:default`） |
| `--json` | 以 JSON 格式輸出 `{ name, filename, path, template, timestamp }` |

:::note
`migrate create` 接受 `--dir` 或 `--directory`。當兩者同時指定時，明確設定的 `--dir` 會優先採用。此指令會忽略 `migrations.directory` 設定；所有其他 migrate 指令則會遵循該設定。
:::

**範本：** `default`、`create-table`、`alter-table`、`add-columns`、`drop-columns`、`create-index`、`drop-index`、`add-foreign-key`、`seed-data`。其中 `alter-table`、`add-columns`、`drop-columns` 與 `add-foreign-key` 範本必須指定 `--table`；若未指定 `--table`，`create-table` 會從遷移名稱推導資料表名稱（`add_posts` → `posts`）。

針對 `seed-data`，請指定 `--table` 並在 `up` 中填入資料列。產生的 `down` 預設會拋出錯誤，直到你將其保護檢查替換為精確針對這些資料列的回滾邏輯。在套用遷移之前，請先記錄穩定的識別碼並在隔離的資料庫中測試雙向執行。

**範例：**

```bash
# Empty up/down skeleton
kysera migrate create add_users_table

# Create-table skeleton with columns
kysera migrate create create_posts --template create-table --table posts \
  --columns "title:varchar(255),body:text:nullable,views:integer::0"

# JavaScript migration
kysera migrate create add_flags --no-ts
```

## up {#up}

執行待處理的遷移，從最舊的開始。

```bash
kysera migrate up
```

**選項：**

| 選項 | 說明 |
| ---- | ---- |
| `-t, --to <migration>` | 遷移至指定的遷移為止（含該遷移） |
| `--steps <number>` | 要執行的遷移數量 |
| `--count <number>` | `--steps` 的別名 |
| `--dry-run` | 顯示執行計畫而不更動資料庫 |
| `-v, --verbose` | 顯示詳細輸出 |
| `-c, --config <path>` | 設定檔路徑 |
| `--json` | 以 JSON 格式輸出結果 |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |

**範例：**

```bash
# Run everything pending
kysera migrate up

# Only the next two
kysera migrate up --steps 2

# Everything up to and including a target
kysera migrate up --to 20260802140146_add_posts

# See the plan first
kysera migrate up --dry-run
```

執行進度會輸出至 stderr，每次遷移佔一行：

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**JSON 格式** — 實際執行會輸出 `{ executed, count, duration, dryRun: false }`；試執行（dry run）則輸出執行計畫：

```bash
$ kysera migrate up --dry-run --json
{
  "dryRun": true,
  "count": 2,
  "plan": [
    { "name": "20260802140146_add_posts", "path": "/work/my-app/migrations/20260802140146_add_posts.ts" },
    { "name": "20260802140146_add_users", "path": "/work/my-app/migrations/20260802140146_add_users.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

如果某個遷移失敗，執行會在該處停止（已套用的遷移會維持已套用狀態——每個遷移都在各自獨立的交易中執行），且錯誤訊息會明確列出失敗前已套用的遷移、剩餘未執行的遷移，以及失敗的檔案路徑。

:::note{title="up --force 已移除"}
舊版 CLI 曾有 `up --force` 旗標；重建後的執行器不再提供 `up` 的強制模式——請修正失敗的遷移後再重新執行。
:::

## down {#down}

回滾遷移，從最新的開始。**預設情況下，只會回滾最近一次的單一遷移。**

```bash
kysera migrate down
```

**選項：**

| 選項 | 說明 |
| ---- | ---- |
| `--steps <number>` | 要回滾的遷移數量 |
| `--count <number>` | `--steps` 的別名 |
| `-t, --to <migration>` | 回滾指定遷移*之後*的所有遷移 |
| `--all` | 回滾所有遷移 |
| `--dry-run` | 顯示回滾計畫而不更動資料庫 |
| `-v, --verbose` | 顯示詳細輸出 |
| `-c, --config <path>` | 設定檔路徑 |
| `--force` | 略過確認提示（搭配 `--all` 使用） |
| `--json` | 以 JSON 格式輸出結果 |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |

**範例：**

```bash
# Rollback the most recent migration (no prompt)
kysera migrate down

# Rollback the last three
kysera migrate down --steps 3

# Rollback everything applied after a target (the target itself stays)
kysera migrate down --to 20260802140146_add_posts

# Rollback everything — prompts in a terminal, requires --force headless
kysera migrate down --all --force

# Preview
kysera migrate down --dry-run
```

**JSON 格式** — 實際執行會輸出 `{ rolledBack, count, duration, dryRun: false }`；試執行則輸出與 `up --dry-run --json` 相同的 `{ dryRun: true, count, plan, table, dialect }` 格式。

:::warning{title="回滾語意"}
- 不帶選項執行 `down` 會精確回滾**一個**遷移——且不會出現確認提示。若你不確定最上層是哪個遷移，請先使用 `--dry-run`。
- `--to <name>` 會回滾在 `<name>` *之後*執行的所有遷移，並保留 `<name>` 本身處於已套用狀態。
- `--all` 受到保護機制限制：在 TTY 中會要求確認，而在 CI、管線或 JSON 模式下若未提供 `--force` 則會直接**失敗**——破壞性操作絕不會自動繼續。
- 若已記錄的遷移檔案已被刪除，`down` 會拒絕執行（`FILE_NOT_FOUND`），而不會靜默跳過並導致 schema 與記錄不同步。請還原該檔案，或使用 `baseline` 納管目前狀態。
:::

## status {#status}

顯示已執行與待處理的遷移。此為唯讀操作。

```bash
kysera migrate status
```

**選項：**

| 選項 | 說明 |
| ---- | ---- |
| `--json` | 以 JSON 格式輸出 |
| `-v, --verbose` | 顯示 dialect、schema、目錄與資料表詳細資訊 |
| `-c, --config <path>` | 設定檔路徑 |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |

文字輸出會列出已執行的遷移（包含時間戳記，並標記任何檔案已遺失的項目）以及待處理的遷移。JSON 格式在 CI 使用場景中保持穩定：

```bash
$ kysera migrate status --json
{
  "total": 2,
  "executed": [
    {
      "name": "20260802140146_add_posts",
      "executedAt": "2026-08-02T08:01:47.000Z",
      "checksum": "818423de0f33a778218558a64d0524c3e95193aa..."
    }
  ],
  "pending": [
    { "name": "20260802150000_add_comments", "path": "/work/my-app/migrations/20260802150000_add_comments.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

加上 `--verbose --json` 時會額外包含 `database` 物件（dialect、schema、connection）——連線字串一律會遮罩敏感憑證。

## list {#list}

列出遷移，可選擇性進行篩選。此為唯讀操作；當遷移目錄尚未建立時，即使沒有可連線的資料庫也能執行（輸出 `[]`）。

```bash
kysera migrate list
```

**選項：**

| 選項 | 說明 |
| ---- | ---- |
| `--pending` | 僅顯示待處理的遷移 |
| `--executed` | 僅顯示已執行的遷移 |
| `--json` | 以 JSON 格式輸出 |
| `-c, --config <path>` | 設定檔路徑 |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |

`list --json` 會輸出一個扁平**陣列**——每個遷移對應一個項目：

```bash
$ kysera migrate list --json
[
  {
    "name": "20260802140146_add_posts",
    "timestamp": "20260802140146",
    "status": "executed",
    "executedAt": "2026-08-02T08:01:47.000Z",
    "path": "/work/my-app/migrations/20260802140146_add_posts.ts"
  }
]
```

## baseline {#baseline}

將遷移標記為已執行**而不實際執行它們**——用於納管已經存在的 schema（例如手動建立、由其他工具建立，或透過資料庫還原建立的 schema）。

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**選項：**

| 選項 | 說明 |
| ---- | ---- |
| `--all` | 將所有待處理的遷移設為基準（baseline） |
| `-v, --verbose` | 顯示詳細輸出 |
| `-c, --config <path>` | 設定檔路徑 |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |

已執行的名稱會被跳過（會回報但不會視為錯誤）；未知的名稱則會失敗並列出可用的遷移。JSON 格式：`{ marked, skipped, count, table, dialect }`。

**典型流程——納管現有資料庫：**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

使用執行時記錄的 SHA-256 校驗碼，將已執行的遷移與磁碟上的檔案進行比對。這是防止歷史紀錄遭到改寫的防護機制：如果某個遷移檔案在執行*之後*被編輯過，代表該檔案已不再如實反映資料庫經歷過的變更。

```bash
kysera migrate verify
```

**選項：**

| 選項 | 說明 |
| --------------------- | ----------------------------------------------------------------- |
| `--update` | 為尚未記錄校驗碼的已執行紀錄儲存目前的檔案校驗碼 |
| `-v, --verbose` | 顯示詳細輸出 |
| `-c, --config <path>` | 設定檔路徑 |
| `--json` | 以 JSON 格式輸出結果 |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |

偵測結果分為三種類型：

| 類型 | 意義 | 是否導致檢查失敗 |
| ------------------ | --------------------------------------------------------------- | --------------- |
| `modified` | 檔案內容與執行時記錄的校驗碼不一致 | 是 |
| `missing_file` | 已執行遷移對應的檔案已遺失 | 是 |
| `unknown_checksum` | 紀錄建立於引入校驗碼之前（舊版 CLI，或由函式庫寫入） | 否（僅顯示警告） |

發生偏移（drift）時，命令會以結束代碼 `1` 及錯誤代碼 `MIGRATION_DRIFT` 結束。沒有校驗碼的紀錄可透過 `--update` 採用目前的檔案雜湊值（既有的不符校驗碼絕不會被覆寫）。

```bash
$ kysera migrate verify --json
{
  "ok": true,
  "checked": 2,
  "pending": 0,
  "adopted": [],
  "issues": [],
  "table": "migrations",
  "dialect": "postgres"
}
```

## reset {#reset}

回滾**所有**遷移。可選擇在之後重新執行遷移與填入種子資料。

```bash
kysera migrate reset --force
```

**選項：**

| 選項 | 說明 |
| --------------------- | ----------------------------------------- |
| `--force` | 略過確認提示 |
| `--run` | 重設後重新執行遷移 |
| `--seed` | 重設後執行種子資料腳本 |
| `-c, --config <path>` | 設定檔路徑 |
| `-v, --verbose` | 顯示詳細輸出 |
| `--json` | 以 JSON 格式輸出結果 |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |

## fresh {#fresh}

捨棄 schema 中的**所有資料表**（不僅限於遷移建立的資料表），然後從頭執行所有遷移。

```bash
kysera migrate fresh --force
```

**選項：**

| 選項 | 說明 |
| --------------------- | ----------------------------------------- |
| `--seed` | 遷移後執行種子資料腳本 |
| `--force` | 略過確認提示 |
| `-c, --config <path>` | 設定檔路徑 |
| `-v, --verbose` | 顯示詳細輸出 |
| `--json` | 以 JSON 格式輸出結果 |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |

:::danger{title="reset 與 fresh 會銷毀資料"}
`reset` 會依反向順序執行每個 `down()`；`fresh` 會捨棄目標 schema 中的所有資料表（在 PostgreSQL 上為 CASCADE），包含非遷移所建立的資料表。兩者在 TTY 環境下都會要求確認，而在無頭（headless）模式下**若未加上 `--force` 則會失敗**。請先進行備份（`kysera db dump -o backup.sql`）。
:::

## CI 實用範例 {#ci-recipes}

```bash
# Fail the pipeline when migrations are pending
test "$(kysera migrate status --json | jq '.pending | length')" -eq 0

# Detect migration-history tampering
kysera migrate verify        # exits 1 on drift

# Review what a deploy would do
kysera migrate up --dry-run --json | jq -r '.plan[].name'

# Apply, with machine-readable result
kysera migrate up --json
```

在 PostgreSQL/MySQL 上並行執行部署工作是安全的：諮詢鎖（advisory lock）會讓第二個執行器等待，若第一個執行器在超過 `migrations.lockTimeout` 後仍未完成，則會以 `MIGRATION_LOCKED` 失敗（在 `--json` 模式下也會作為 stderr 中的 `error.code` 出現）。

## 多租戶 Schema {#multi-tenant-schemas}

每個子命令都接受 `-s, --schema <name>`，以在 `public` 以外的 PostgreSQL schema 上運作——每個 schema 都會擁有獨立的追蹤資料表。優先順序：`--schema` 旗標 > `migrations.schema` > `database.schema` > `public`。請參閱 [schema](/zh-tw/docs/cli/schema) 以了解如何佈建租戶 schema。

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## 延伸閱讀 {#see-also}

- [@kysera/migrations](/zh-tw/docs/api/migrations) — CLI 底層所建構的函式庫執行器
- [db](/zh-tw/docs/cli/db) — 在破壞性操作前後進行傾印與還原
- [doctor](/zh-tw/docs/cli/doctor) — 包含遷移狀態檢查
- [設定](/zh-tw/docs/cli/configuration) — `migrations.*` 設定項目
