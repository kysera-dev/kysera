---
title: "plugin"
description: "外掛管理與設定"
slug: "/zh-tw/docs/cli/plugin"
locale: "zh-tw"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

用於探索、啟用與設定 Kysera 外掛的管理與設定工具。

## 命令 {#commands}

| 命令      | 說明                   |
| --------- | ---------------------- |
| `list`    | 列出可用與已安裝的外掛 |
| `enable`  | 啟用外掛               |
| `disable` | 停用外掛               |
| `config`  | 設定外掛選項           |

## list {#list}

預設清單會檢查 `node_modules/@kysera` 下已安裝的套件與本機 `plugins/` 目錄中的項目。`--available` 會顯示內建目錄，其中的範例版本並不代表套件登錄庫上的實際版本。若同時指定兩個旗標，則以 `--installed` 為優先。

```bash
kysera plugin list [options]
```

### 選項 {#options}

| 選項                    | 說明                       |
| ----------------------- | -------------------------- |
| `--installed`           | 僅顯示已安裝的外掛         |
| `--available`           | 顯示內建外掛目錄           |
| `--enabled`             | 僅顯示已啟用的外掛         |
| `--disabled`            | 僅顯示已停用的外掛         |
| `-c, --category <type>` | 依分類篩選                 |
| `-s, --search <query>`  | 依名稱或說明搜尋外掛       |
| `--show-details`        | 顯示詳細的外掛資訊         |
| `--json`                | 以 JSON 格式輸出           |
| `--config <path>`       | 設定檔路徑                 |

### 外掛分類 {#plugin-categories}

| 分類         | 說明               |
| ------------ | ------------------ |
| `database`   | 資料庫層級外掛     |
| `schema`     | 結構描述修改外掛   |
| `query`      | 查詢增強外掛       |
| `audit`      | 稽核與記錄外掛     |
| `cache`      | 快取外掛           |
| `validation` | 驗證外掛           |

### 範例 {#examples}

```bash
# List local plugins
kysera plugin list

# List installed plugins only
kysera plugin list --installed

# Show the built-in catalog
kysera plugin list --available

# Filter by category
kysera plugin list --category audit

# Search plugins
kysera plugin list --search "soft delete"

# Show detailed information
kysera plugin list --show-details

# Show only enabled plugins
kysera plugin list --enabled
```

### 輸出 {#output}

本機清單會從套件資訊清單（manifest）擷取名稱與版本。若有提供額外中繼資料，可使用 `--show-details` 檢視。顯示的啟用狀態反映已載入的設定。請檢查應用程式的 executor 設定，以驗證執行期行為。

### 外掛狀態 {#plugin-status}

| 狀態   | 指示符號 | 說明                           |
| ------ | -------- | ------------------------------ |
| 已啟用 | ●        | 已在設定檔中啟用               |
| 已停用 | ●        | 外掛已安裝但未啟用             |
| 已安裝 | ●        | 外掛已安裝，狀態未知           |
| 可用   | ◯        | 列於內建外掛目錄中             |

## enable {#enable}

啟用已安裝的外掛。

```bash
kysera plugin enable [name] [options]
```

### 參數 {#arguments}

| 參數   | 說明                                                       |
| ------ | ---------------------------------------------------------- |
| `name` | 外掛名稱（例如 @kysera/audit）；搭配 `--all` 時為選填      |

### 選項 {#options-1}

| 選項              | 說明                     |
| ----------------- | ------------------------ |
| `--all`           | 啟用所有已安裝的外掛     |
| `-f, --force`     | 不經檢查強制啟用         |
| `--configure`     | 啟用後設定外掛           |
| `--restart`       | 顯示重新啟動提醒         |
| `--json`          | 以 JSON 格式輸出         |
| `--config <path>` | 設定檔路徑               |

### 範例 {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### 效果 {#effect}

CLI 會驗證該外掛，並將其啟用狀態儲存於所選的設定檔中。`--restart` 會印出提醒訊息。需要時請在應用程式中套用新設定並另行重新啟動。

## disable {#disable}

停用已啟用的外掛而不解除安裝。

```bash
kysera plugin disable [name] [options]
```

### 參數 {#arguments-1}

| 參數   | 說明                                                       |
| ------ | ---------------------------------------------------------- |
| `name` | 外掛名稱（例如 @kysera/audit）；搭配 `--all` 時為選填      |

### 選項 {#options-2}

| 選項              | 說明                         |
| ----------------- | ---------------------------- |
| `--all`           | 停用所有已啟用的外掛         |
| `-f, --force`     | 不檢查相依性並強制停用       |
| `--keep-config`   | 保留外掛設定                 |
| `--restart`       | 顯示重新啟動提醒             |
| `--json`          | 以 JSON 格式輸出             |
| `--config <path>` | 設定檔路徑                   |

### 範例 {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### 效果 {#effect-1}

CLI 會儲存 `enabled: false` 並保留已安裝的套件。使用 `--keep-config` 可保留設定。執行中的應用程式在重新載入設定前，會繼續使用現有的外掛。

## config {#config}

設定外掛選項。

```bash
kysera plugin config [name] [options]
```

### 參數 {#arguments-2}

| 參數   | 說明                                      |
| ------ | ----------------------------------------- |
| `name` | 外掛名稱（例如 @kysera/soft-delete）      |

### 選項 {#options-3}

| 選項              | 說明                                 |
| ----------------- | ------------------------------------ |
| `-g, --get <key>` | 取得設定值                           |
| `-s, --set <key>` | 設定鍵名                             |
| `--value <value>` | 搭配 `--set` 指定的鍵所對應的值      |
| `--reset`         | 重設為預設設定                       |
| `--force`         | 不提示確認直接重設                   |
| `--show`          | 顯示目前設定                         |
| `--edit`          | 互動式編輯設定                       |
| `--validate`      | 驗證設定                             |
| `--export <file>` | 將設定匯出至檔案                     |
| `--import <file>` | 從檔案匯入設定                       |
| `--json`          | 以 JSON 格式輸出                     |
| `--config <path>` | 設定檔路徑                           |

設定值時需成對使用 `--set <key> --value <value>` — 每次呼叫僅能設定一個鍵；若要設定更多鍵，請再次執行命令。

### 範例 {#examples-3}

```bash
# Show current configuration
kysera plugin config @kysera/soft-delete --show

# Set a configuration value (one key per invocation)
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at

# Get a specific value
kysera plugin config @kysera/soft-delete --get deletedAtColumn

# Edit interactively
kysera plugin config @kysera/audit --edit

# Reset to defaults
kysera plugin config @kysera/soft-delete --reset
```

### kysera.config.ts 中的設定 {#configuration-in-kyseraconfigts}

外掛設定會儲存於設定檔中的 `softDelete`、`timestamps`、`audit` 與 `rls` 鍵下：

```typescript example
export default {
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at',
      includeDeleted: false
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: true,
      auditTable: 'audit_logs'
    }
  }
}
```

## 官方外掛 {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

支援自動篩選的軟刪除功能。

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

自動維護 `created_at` 與 `updated_at` 時間戳記。

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

完整的稽核記錄功能。

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

適用於多租戶應用程式的資料列層級安全性（Row-Level Security）。

```bash
kysera plugin enable @kysera/rls
```

## 自訂外掛 {#custom-plugins}

你可以在 `plugins/` 目錄中建立自訂外掛：

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

`kysera plugin list` 會自動探索自訂外掛。

## 延伸閱讀 {#see-also}

- [外掛概觀](/zh-tw/docs/plugins/overview) - 外掛架構
- [@kysera/soft-delete](/zh-tw/docs/plugins/soft-delete) - 軟刪除外掛
- [@kysera/audit](/zh-tw/docs/plugins/audit) - 稽核外掛
- [@kysera/timestamps](/zh-tw/docs/plugins/timestamps) - 時間戳記外掛
- [編寫外掛](/zh-tw/docs/plugins/authoring-guide) - 建立自訂外掛

## 非互動式使用與取消操作 {#non-interactive-use-and-cancellation}

`plugin enable --all`、`plugin disable --all` 與 `plugin config --reset`
需要明確確認。在 CI、管線（pipe）或 `--json` 模式中，請明確加上 `--force`。
在 `enable`／`disable` 中，`--force` 也會略過文件所載的外掛檢查；它不僅是顯示選項。選擇外掛及編輯其欄位需要互動式終端機。在自動化流程中請使用明確名稱與 `--set --value`。若取消任何選取或欄位編輯，操作將立即中止且不會儲存部分設定。

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
