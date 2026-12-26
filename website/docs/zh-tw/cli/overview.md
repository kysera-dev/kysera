---
title: "CLI 概覽"
description: "Kysera CLI 工具概覽與安裝"
slug: "/zh-tw/docs/cli/overview"
locale: "zh-tw"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Kysera 的命令列介面 —— 提供資料庫管理、遷移、程式碼產生等功能。

## 安裝 {#installation}

請使用 Node.js 22.18 或更新版本來執行 CLI。在專案根目錄設定 [Omnitron 登錄檔](/zh-tw/docs/getting-started#prerequisites)。該登錄檔亦提供 `@xec-sh/kit` 並代理第三方相依套件。讀取套件無需登入。

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## 快速開始 {#quick-start}

請在已設定的專案中執行這些指令。Starter 範本會自行建立登錄檔設定。請使用新目錄與空的開發資料庫。若想在安裝相依套件前先檢視檔案，請加上 `--no-install`，之後再於產生的專案中執行 `npm install`。

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## 全域選項 {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

全域旗標在子指令**之前與之後**皆可被辨識 —— `kysera --json migrate status` 與 `kysera migrate status --json` 的行為完全相同。當子指令本身也定義了相同的旗標時，則以子指令上指定的值為準。

根指令刻意將 `--version` 與 `--quiet` 註冊為僅限長格式的旗標，因此像 `-v` 與 `-q` 這類單字母短旗標永遠屬於您所呼叫的子指令：`kysera migrate status -v` 會啟用詳細輸出，而 `kysera query analyze -q "SELECT 1"` 則會傳入查詢字串。

## CLI 規範 {#cli-contracts}

以下規範適用於所有指令 —— 您可以放心地依此撰寫腳本：

- **stdout 用於資料，stderr 用於診斷訊息。** 結果（JSON、表格、產生的 SQL）會輸出至 stdout；進度提示、警告與錯誤則會輸出至 stderr。執行 `kysera migrate list --json > list.json` 時絕不會夾雜旋轉載入圖示的雜訊。
- **JSON 是輸出格式，而非授權確認。** 具有 JSON 結果的指令會在 stdout 上輸出結果；錯誤則會在 stderr 上輸出 JSON 文件（`{ "error": { name, message, code, suggestions } }`）。互動式編輯無法在 JSON 模式下執行；`init --json` 會在寫入前失敗，因為專案鷹架建立並沒有 JSON 結果規範。
- **結束代碼。** 成功時為 `0`，任何失敗則為 `1`。`--help` 與 `--version` 會以 `0` 結束。當沒有任何檢查失敗時（允許警告），`kysera doctor` 會以 `0` 結束。
- **必須明確確認。** 受保護的 schema 建立/複製、資料清除、稽核還原、批次外掛程式變更、設定重設與自動修復均需要明確的同意確認。若缺少雙向 TTY 串流或在 JSON 模式下，除非傳入 `--force`，否則會因 `CONFIRMATION_REQUIRED` 而失敗。拒絕或取消提示絕不會被視為同意。
- **模擬執行（dry-run）支援需明確宣告。** 所選指令必須在其說明中列出 `--dry-run`；否則執行前將會以 `DRY_RUN_UNSUPPORTED` 中止。遷移工具以及稽核/RLS 產生器均實作了無寫入預覽功能。
- **啟動機制。** 指令樹會即時註冊，而較重的相依套件則會延遲載入。
- **版本來自套件。** `kysera --version` 會回報 `@kysera/cli` 套件的版本。

## 指令群組 {#command-groups}

### [init](/zh-tw/docs/cli/init) {#init}

省略專案名稱即可啟動互動式設定，或傳入名稱與選項以腳本模式執行。

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/zh-tw/docs/cli/doctor) {#doctor}

診斷環境、設定、驅動程式與資料庫健康狀況。

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/zh-tw/docs/cli/migrate) {#migrate}

資料庫遷移管理，建構於 `@kysera/migrations` 之上（具備諮詢鎖定與總和檢查碼驗證）。

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/zh-tw/docs/cli/generate) {#generate}

從資料庫結構產生程式碼（別名：`kysera g`）。

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/zh-tw/docs/cli/db) {#db}

資料庫公用工具。

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/zh-tw/docs/cli/schema) {#schema}

適用於多租戶架構的 PostgreSQL schema 管理。

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/zh-tw/docs/cli/health) {#health}

健康狀況監控。

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/zh-tw/docs/cli/test) {#test}

測試環境管理。

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/zh-tw/docs/cli/audit) {#audit}

稽核日誌與歷史記錄追蹤。

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/zh-tw/docs/cli/rls) {#rls}

從 `defineRLSSchema` 模組產生原生 PostgreSQL 資料列層級安全性（Row-Level Security）。

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/zh-tw/docs/cli/debug) {#debug}

除錯與效能分析工具。

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/zh-tw/docs/cli/query) {#query}

資料庫查詢公用工具。

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/zh-tw/docs/cli/repository) {#repository}

Repository 內省與管理。

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/zh-tw/docs/cli/plugin) {#plugin}

外掛程式管理與設定。

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## 設定 {#configuration}

在專案根目錄建立 `kysera.config.ts`。匯出純物件，或使用 [`defineConfig`](/zh-tw/docs/cli/configuration#configuration-file) 進行型別檢查。

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

設定解析優先順序為 **旗標 > 環境變數 > `.env` > 設定檔 > 預設值**：系統會自動載入工作目錄中的 `.env` 檔案（但絕不會覆寫環境中已設定的變數），`DATABASE_URL` 會覆寫設定的連線，而當未指定 `--config` 時，則由 `KYSERA_CONFIG` 指定設定檔。完整參考請參閱[設定](/zh-tw/docs/cli/configuration)。

## Shell 自動補全 {#shell-completions}

bash、zsh 與 fish 的 Tab 自動補全腳本是直接從實際指令樹產生的（包含所有 15 個頂層指令與 61 個子指令，以及各子指令選項與列舉值）。這些檔案位於 Kysera 儲存庫的 [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) 下 —— 請擷取對應您 shell 的檔案：

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

自動補全亦涵蓋列舉選項值，例如 `kysera init --database <TAB>` 會提供 `postgres mysql sqlite`。

## 環境支援 {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **資料庫**：PostgreSQL、MySQL、SQLite
