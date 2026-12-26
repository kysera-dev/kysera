---
title: "init"
description: "初始化新的 Kysera 專案"
slug: "/zh-tw/docs/cli/init"
locale: "zh-tw"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

使用 [Kysera CLI](/zh-tw/docs/cli/overview#installation) 透過互動式提示或命令列選項產生起始專案。CLI 會將 [Omnitron 登錄檔 URL](/zh-tw/docs/getting-started#prerequisites) 寫入新專案的 `.npmrc`。它也會為 pnpm 寫入 `pnpm-workspace.yaml`，或為 Yarn 寫入 `.yarnrc.yml`。產生的設定不包含任何憑證，且不會更動您的使用者設定。

起始專案需要 Node.js 22.18.0 或更新版本。它會將 Kysera 套件固定為 CLI 版本，並使用 CLI 的 Kysely 及所選驅動程式的相依性版本範圍。PostgreSQL 與 SQLite 的 TypeScript 範本包含其對應的驅動程式型別定義。

產生的 `checkConnection()` 會執行 `SELECT 1`，在首次遷移前即可運作。查詢失敗時，基本起始專案會以非零狀態碼結束、REST 健康檢查路由會回傳 HTTP 503，而 GraphQL 健康檢查解析器會回報 `unhealthy`。

## 用法 {#usage}

```bash
kysera init [project-name]
```

省略專案名稱即可在終端機中進行互動式設定。在指令碼中使用時，請明確傳入專案名稱與選項。不支援 `--json`，且會在寫入任何檔案前失敗。

:::caution{title="目前目錄"}
指定名稱的目錄必須為新建目錄或空目錄。`kysera init .` 可與無關的檔案共存。它會在寫入前檢查預計產生的路徑，並拒絕覆寫現有檔案。套件管理員設定檔、lockfile 或 `node_modules` 可能會導致 `REGISTRY_CONFLICT`。在此情況下，請選擇新的目錄。

啟用 Git 時，現有的 `.git` 或環境中明確指定的 Git 目標會導致 `GIT_TARGET_CONFLICT`。初始化只會嘗試提交產生的檔案。使用 `--no-git --no-install` 可在執行這兩個步驟前先行檢視檔案。如果安裝程式失敗，請修正回報的問題，並在產生的專案中執行所選套件管理員的安裝指令。
:::

## 選項 {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## 範本 {#templates}

以下目錄樹顯示 TypeScript 範本的結構。所有範本皆包含資料庫模組與範例環境變數檔案。PostgreSQL 與 MySQL 專案還會包含 `SECURITY.md`。

### basic {#basic}

僅包含核心套件的極簡設定：

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Express.js REST API 設定：

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Apollo GraphQL 伺服器設定：

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Monorepo 目錄結構：

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

針對 monorepo 範本，`--package-manager pnpm` 會在 `pnpm-workspace.yaml` 中加入 `apps/*` 與 `packages/*`。其他 pnpm 範本則使用 `.`。若需要任務編排功能，請自行加入 Turbo 設定。

## 可用外掛 {#available-plugins}

所選套件會加入為相依項目，並在 CLI 設定中標記為已啟用。起始專案的 `database` 模組會建立一個 Kysely 實例。請透過 [`createExecutor`](/zh-tw/docs/api/executor) 或 [`createORM`](/zh-tw/docs/api/repository) 註冊外掛，以啟用其執行期行為。

- `timestamps` - 自動管理 created_at/updated_at
- `soft-delete` - 軟刪除功能
- `audit` - 稽核日誌記錄
- `rls` - 資料列層級安全性（Row-level security）

## 範例 {#examples}

### 互動模式 {#interactive-mode}

```bash
kysera init
```

### 非互動模式 {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### JavaScript 專案 {#javascript-projects}

在 Kysera 0.10.7 中，`--no-typescript` 會建立 ESM JavaScript 原始碼檔案、`kysera.config.js` 與 `eslint.config.js`。它會省略 `tsconfig.json`、TypeScript 建置與型別檢查指令碼，以及僅限 TypeScript 使用的開發相依套件。產生的遷移檔案採用 `{timestamp}_{name}.js` 命名模式。

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

產生的 `migrate:create` 指令碼會傳入 `--no-ts`。若要直接呼叫 CLI，請使用 `kysera migrate create create_users --no-ts`。應用程式從 `src/index.js` 執行，而 `npm run dev` 會使用 Node 的監看模式（watch mode）。

## 產生的檔案 {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

遷移狀態會追蹤於預設的 `migrations` 資料表中；僅當您需要不同的資料表名稱時，才需要設定 `migrations.tableName`。

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

將此檔案複製為 `.env` 並設定現有資料庫的連線憑證。CLI 會讀取工作目錄中的 `.env`，並保留環境中已設定的變數。獨立起始專案會讀取 `process.env`。若執行編譯後的 TypeScript 起始專案，請在執行 Node 時明確載入該環境檔案。

```bash
npm run build
node --env-file=.env dist/index.js
```
