---
title: "rls"
description: "產生原生的 PostgreSQL 資料列層級安全性（Row-Level Security）原則"
slug: "/zh-tw/docs/cli/rls"
locale: "zh-tw"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

用於原生 PostgreSQL 原則的資料列層級安全性（Row-Level Security，RLS）公用程式。當你使用來自 [@kysera/rls](/zh-tw/docs/plugins/rls) 的 `defineRLSSchema` 定義原則時，外掛可以在 ORM 層強制執行這些原則——但 PostgreSQL 本身也可以透過 `CREATE POLICY` 在資料庫層強制執行。這些指令會將你的 RLS schema 模組轉換為該原生 SQL：`rls generate` 會印出（或寫入）原始陳述式，而 `rls migration` 則會將它們包裝成可直接執行的 Kysely 遷移檔案。

這兩個指令都不會連線到資料庫——它們只會載入你的設定檔（以確認方言為 PostgreSQL）以及你的 schema 模組。

## 快速參考 {#quick-reference}

| 指令 | 說明 |
| --- | --- |
| `rls generate <schema-module>` | 從 RLS schema 模組產生原生的 PostgreSQL RLS 陳述式 |
| `rls migration <schema-module>` | 產生套用這些原則的 Kysely 遷移檔案 |

:::warning{title="僅限 PostgreSQL"}
原生 RLS 針對 PostgreSQL 的資料列安全性功能。若設定為任何其他方言，這兩個指令都會直接失敗（`RLS_DIALECT_ERROR`）。對於 MySQL 與 SQLite，請改用 `@kysera/rls` 提供的 ORM 層級 `rlsPlugin()`。
:::

## Schema 模組 {#the-schema-module}

這兩個指令都需要一個模組路徑，該模組須預設匯出（default-export）`defineRLSSchema(...)` 的結果（亦接受具名匯出 `rlsSchema` 或 `schema` 作為備援）。只有包含原生 SQL（於 `using` 及／或 `withCheck` 中）的原則會轉換為 `CREATE POLICY` 陳述式——僅限 ORM 的原則（`filter`/`validate`，或不含 SQL 的函式條件）將會被略過並顯示提示訊息。

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="condition 為必填項目"}
`defineRLSSchema` 會驗證每一個原則，且要求必須提供 `condition`（供 ORM 外掛評估的規則——可為函式或字串）。對於僅作為原生 SQL 存在的原則，請傳入 `condition: ''`，並將 SQL 寫在 `using`/`withCheck` 中。
:::

模組載入規則：

- 已編譯的 `.js`/`.mjs`/`.cjs` 模組一律可以載入。
- 當執行環境支援匯入 TypeScript 時（Node.js >= 22.18 的可抹除語法型別剝除，或 Bun），即可載入 `.ts`/`.mts` 模組。由於 CLI 本身即要求 Node >= 22.18，單純包含型別註記的模組可開箱即用；使用不可抹除語法（如 enum、namespace）的模組則必須先進行編譯。
- 模組自身的匯入必須能夠解析——你的專案中必須已安裝 `@kysera/rls`。

## rls generate {#rls-generate}

將原生 SQL 印出至 stdout，或寫入檔案。

```bash
kysera rls generate ./rls/schema.ts
```

### 選項 {#options}

| 選項 | 說明 |
| --- | --- |
| `-o, --output <file>` | 將 SQL 寫入檔案而非 stdout |
| `--drop` | 產生 DROP/DISABLE 陳述式而非 CREATE/ENABLE |
| `--functions` | 在開頭加上 RLS 上下文輔助函式（`rls_current_user_id` 等） |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |
| `--policy-prefix <prefix>` | 產生之原則名稱的前綴（預設：`rls`） |
| `--no-force` | 略過 `FORCE ROW LEVEL SECURITY`（資料表擁有者將繞過 RLS） |
| `--json` | 以 JSON 格式輸出 `{ statements: [...] }` |
| `-c, --config <path>` | 設定檔路徑 |

### 範例 {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

除非原則自行設定了 `name`，否則原則名稱會遵循 `<prefix>_<table>_<type>_<index>` 的格式。

對於多個指令，第一個原則會保留其基礎名稱。後續的指令會加上後綴，例如 `_update`。所有四個不同的指令會合併產生單一個 `FOR ALL` 原則。

復原（rollback）時請使用相同的 schema 與選項。`--drop` 指令只會針對從該 schema 產生的原則名稱（包含明確指定的名稱）。如果資料表上仍存在任何其他原則，資料列安全性將會保持啟用狀態。

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` 會在開頭加上可供原則建置使用的 `STABLE` SQL 輔助函式（`rls_current_user_id()`、`rls_current_tenant_id()`、`rls_current_roles()`、`rls_has_role()`、`rls_current_permissions()`、`rls_has_permission()`），每個函式都會讀取一個 `app.*` 工作階段變數。此選項不可與 `--drop` 同時使用。

搭配 `-o/--output` 使用時，若目標目錄不存在將會自動建立，並將摘要輸出至 stdout；全域 `--dry-run` 選項則會回報預計寫入的內容，而不會實際變動檔案。

:::warning{title="預設啟用 FORCE"}
產生的 SQL 包含 `FORCE ROW LEVEL SECURITY`，因此即使是資料表擁有者也會受到原則限制。如果你的應用程式是以擁有者角色連線且必須繞過 RLS，請傳入 `--no-force`——並請確實了解這對安全性強制執行所帶來的影響。
:::

## rls migration {#rls-migration}

產生 Kysely 遷移檔案而非原始 SQL——將相同的陳述式包裝在 `up()`/`down()` 中，並寫入你的遷移目錄中與其他遷移檔案並列。

```bash
kysera rls migration ./rls/schema.ts
```

### 選項 {#options-1}

| 選項 | 說明 |
| --- | --- |
| `-d, --dir <path>` | 遷移目錄（預設：從設定檔讀取） |
| `-n, --name <name>` | 遷移名稱（預設：`rls_policies`） |
| `-s, --schema <name>` | PostgreSQL schema 名稱（預設：`public`） |
| `--policy-prefix <prefix>` | 產生之原則名稱的前綴（預設：`rls`） |
| `--no-force` | 略過 `FORCE ROW LEVEL SECURITY`（資料表擁有者將繞過 RLS） |
| `--no-functions` | 從遷移檔案中省略 RLS 上下文輔助函式 |
| `-c, --config <path>` | 設定檔路徑 |

### 範例 {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

產生的檔案會命名為 `<timestamp>_<name>.ts`，與 `kysera migrate create` 的檔案命名規則一致，因此 [`kysera migrate up`](/zh-tw/docs/cli/migrate) 會依序偵測並執行它。其 `up()` 會建立上下文函式（除非指定 `--no-functions`）、啟用資料列安全性並建立原則；`down()` 則會將它們移除。若相同名稱的檔案已經存在，指令會失敗而不會覆寫；全域 `--dry-run` 選項可進行預覽而不寫入檔案。

請注意預設行為是刻意有所區別的：`rls generate` 除非傳入 `--functions`，否則會省略輔助函式；而 `rls migration` 除非傳入 `--no-functions`，否則會包含這些函式——因為遷移檔案本身應該是獨立且完整的。

## 典型工作流程 {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## 延伸閱讀 {#see-also}

- [@kysera/rls 外掛](/zh-tw/docs/plugins/rls) — 同一份 schema 的 ORM 層級強制執行，以及如何設定工作階段上下文
- [migrate](/zh-tw/docs/cli/migrate) — 套用產生的遷移檔案
- [schema](/zh-tw/docs/cli/schema) — 多租戶每租戶獨立 schema 管理，另一種隔離策略
