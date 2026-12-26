---
title: "repository"
description: "Repository 內省與管理"
slug: "/zh-tw/docs/cli/repository"
locale: "zh-tw"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

用於分析與驗證 Repository 類別的 Repository 內省（Introspection）與管理工具。

## 指令 {#commands}

| 指令       | 說明                                    |
| ---------- | --------------------------------------- |
| `list`     | 列出專案中的所有 Repository 類別        |
| `inspect`  | 詳細檢視單一 Repository                 |
| `validate` | 依據資料庫驗證結構定義（Schema）        |
| `methods`  | 顯示可用的 Repository 方法              |

## list {#list}

列出在專案中找到的所有 Repository 類別。

```bash
kysera repository list [options]
```

### 選項 {#options}

| 選項                     | 說明                                                |
| ------------------------ | --------------------------------------------------- |
| `-d, --directory <path>` | 要掃描的目錄（預設：`src`）                         |
| `-p, --pattern <glob>`   | 要比對的檔案模式（預設：`\**/*Repository.ts`）      |
| `--show-methods`         | 顯示 Repository 方法                                |
| `--show-schemas`         | 顯示實體結構定義（Entity Schema）                   |
| `--json`                 | 以 JSON 格式輸出                                    |
| `--config <path>`        | 設定檔路徑                                          |

### 範例 {#examples}

```bash
# List all repositories
kysera repository list

# List with method details
kysera repository list --show-methods

# List with schema information
kysera repository list --show-schemas

# Scan a different directory
kysera repository list --directory lib

# Custom file pattern
kysera repository list --pattern "**/*Repo.ts"

# Output as JSON for scripting
kysera repository list --json
```

### 輸出 {#output}

**表格檢視（預設）：**

| Repository     | 資料表 | 路徑                        | 方法數量 | 功能  |
| -------------- | ------ | --------------------------- | -------- | ----- |
| UserRepository | users  | src/repos/UserRepository.ts | 12       | V P S |

功能指標：

- `V` - 具備驗證功能（Zod/Valibot）
- `P` - 具備分頁功能
- `S` - 具備軟刪除（Soft Delete）功能

**詳細檢視（搭配 `--show-methods` 或 `--show-schemas`）：**

```
UserRepository
  Path: src/repos/UserRepository.ts
  Table: users
  Entity: UserEntity
  Stats:
    Lines: 150
    Methods: 12
    [OK] Has validation
    [OK] Has pagination
    [OK] Has soft delete

  Methods:
    * findById()
    * findByEmail()
    * create()
    * update()
    ...
```

### 摘要 {#summary}

此指令會提供包含以下項目的摘要：

- 找到的 Repository 總數
- 具備驗證功能的比例
- 具備分頁功能的比例
- 具備軟刪除功能的比例

## inspect {#inspect}

詳細檢視特定的 Repository。

```bash
kysera repository inspect [options]
```

Repository 需透過 `-f/--file` 或 `-c/--className` 指定，沒有位置引數（Positional Argument）。

### 選項 {#options-1}

| 選項                     | 說明                       |
| ------------------------ | -------------------------- |
| `-f, --file <path>`      | 要檢視的 Repository 檔案   |
| `-c, --className <name>` | Repository 類別名稱        |
| `--show-ast`             | 顯示抽象語法樹（AST）      |
| `--show-dependencies`    | 顯示相依關係圖             |
| `--show-complexity`      | 顯示複雜度指標             |
| `--show-database`        | 顯示資料庫資料表資訊       |
| `--json`                 | 以 JSON 格式輸出           |
| `--config <path>`        | 設定檔路徑                 |

### 範例 {#examples-1}

```bash
# Inspect by class name
kysera repository inspect -c UserRepository

# Inspect a specific file
kysera repository inspect -f src/repos/UserRepository.ts

# Include dependency graph and complexity metrics
kysera repository inspect -c UserRepository --show-dependencies --show-complexity

# Cross-check against the database table
kysera repository inspect -c UserRepository --show-database
```

### 輸出 {#output-1}

檢視結果會提供：

- 檔案路徑與位置
- 資料表名稱
- 實體型別（Entity Type）
- 所有方法及其簽章（Signature）
- 相依項目
- 使用的外掛（Plugin）
- 驗證結構定義詳細資訊

## validate {#validate}

依據實際資料庫結構定義（Database Schema）驗證 Repository 結構定義。

```bash
kysera repository validate [options]
```

### 選項 {#options-2}

| 選項                     | 說明                                           |
| ------------------------ | ---------------------------------------------- |
| `-d, --directory <path>` | 要掃描的目錄（預設：`src`）                    |
| `-p, --pattern <glob>`   | 要比對的檔案模式（預設：`\**/*Repository.ts`） |
| `--fix`                  | 嘗試修正問題                                   |
| `--force`                | 不經提示直接確認自動修正                       |
| `--strict`               | 嚴格驗證（出現警告時即判定失敗）               |
| `--show-details`         | 顯示詳細的驗證結果                             |
| `--json`                 | 以 JSON 格式輸出                               |
| `--config <path>`        | 設定檔路徑                                     |

### 範例 {#examples-2}

```bash
# Validate all repositories
kysera repository validate

# Strict validation with details
kysera repository validate --strict --show-details

# Validate a different directory
kysera repository validate -d lib

# Attempt automatic fixes
kysera repository validate --fix
```

### 驗證檢查項目 {#validation-checks}

驗證器會檢查以下項目：

| 檢查項目   | 說明                                        |
| ---------- | ------------------------------------------- |
| 欄位存在性 | 結構定義屬性是否符合資料庫欄位              |
| 型別相容性 | TypeScript 型別是否符合 SQL 型別            |
| 可空欄位   | 選用屬性是否符合 NULL 約束條件              |
| 主鍵       | ID 欄位是否符合主鍵定義                     |
| 外鍵       | 參照是否符合外鍵約束條件                    |

### 輸出 {#output-2}

```
Validating repositories against database schema...

UserRepository → users
  [OK] All 8 columns match

OrderRepository → orders
  [WARN] Column 'shipping_address' is nullable in DB but required in schema
  [ERR] Column 'legacy_id' exists in DB but not in schema

ProductRepository → products
  [OK] All 12 columns match

Summary:
  Validated: 3 repositories
  Passed: 2
  Warnings: 1
  Errors: 1
```

## methods {#methods}

顯示所有 Repository 的可用方法。

```bash
kysera repository methods [options]
```

### 選項 {#options-3}

| 選項                      | 說明                                                              |
| ------------------------- | ----------------------------------------------------------------- |
| `-r, --repository <name>` | Repository 類別名稱                                               |
| `-f, --file <path>`       | Repository 檔案路徑                                               |
| `-g, --group-by <type>`   | 分組依據：`visibility`、`type`、`category`（預設：`visibility`）  |
| `--filter <pattern>`      | 依名稱模式篩選方法                                                |
| `--show-signatures`       | 顯示完整方法簽章                                                  |
| `--show-examples`         | 顯示使用範例                                                      |
| `--show-complexity`       | 顯示複雜度指標                                                    |
| `--markdown`              | 輸出為 Markdown 文件                                              |
| `--json`                  | 以 JSON 格式輸出                                                  |
| `--config <path>`         | 設定檔路徑                                                        |

### 範例 {#examples-3}

```bash
# List all methods
kysera repository methods

# Show full signatures
kysera repository methods --show-signatures

# Filter by pattern
kysera repository methods --filter "find*"

# Group by method type
kysera repository methods --group-by type

# Methods of a single repository, as markdown docs
kysera repository methods -r UserRepository --markdown
```

### 輸出 {#output-3}

**預設檢視：**

```
Repository Methods

UserRepository:
  • findById
  • findByEmail
  • findActive
  • create
  • update
  • delete
  • softDelete

OrderRepository:
  • findById
  • findByUser
  • findByStatus
  • create
  • updateStatus
  ...
```

**顯示簽章：**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## 使用情境 {#use-cases}

### 程式碼審查 {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### 資料庫同步 {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### 文件產生 {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### 新人上手 {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## 設定 {#configuration}

Repository 指令會使用 `-p/--pattern` glob（預設：`**/*Repository.ts`）掃描由 `-d/--directory` 指定的目錄（預設：`src`）。產生程式碼的輸出位置來自 `kysera.config.ts` 中的 `generate` 區段：

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## 延伸閱讀 {#see-also}

- [Generate 指令](/zh-tw/docs/cli/generate) - 產生 Repository 程式碼
- [@kysera/repository](/zh-tw/docs/api/repository) - Repository API
- [Repository 模式](/zh-tw/docs/core-concepts/repository-pattern) - Repository 核心概念
