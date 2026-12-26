---
title: "plugin"
description: "插件管理与配置"
slug: "/zh/docs/cli/plugin"
locale: "zh"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

用于发现、启用和配置 Kysera 插件的插件管理与配置工具。

## 命令 {#commands}

| 命令      | 说明                   |
| --------- | ---------------------- |
| `list`    | 列出可用和已安装的插件 |
| `enable`  | 启用插件               |
| `disable` | 禁用插件               |
| `config`  | 配置插件设置           |

## list {#list}

默认列表会检查 `node_modules/@kysera` 下的已安装包以及本地 `plugins/` 目录项。`--available` 会显示一个内置目录，其中的示例版本并不反映包注册表中的实际版本。如果同时设置了这两个标志，则 `--installed` 优先。

```bash
kysera plugin list [options]
```

### 选项 {#options}

| 选项                    | 说明                     |
| ----------------------- | ------------------------ |
| `--installed`           | 仅显示已安装的插件       |
| `--available`           | 显示内置目录             |
| `--enabled`             | 仅显示已启用的插件       |
| `--disabled`            | 仅显示已禁用的插件       |
| `-c, --category <type>` | 按类别筛选               |
| `-s, --search <query>`  | 按名称或描述搜索插件     |
| `--show-details`        | 显示插件详细信息         |
| `--json`                | 以 JSON 格式输出         |
| `--config <path>`       | 配置文件路径             |

### 插件类别 {#plugin-categories}

| 类别         | 说明             |
| ------------ | ---------------- |
| `database`   | 数据库级插件     |
| `schema`     | Schema 修改插件  |
| `query`      | 查询增强插件     |
| `audit`      | 审计与日志插件   |
| `cache`      | 缓存插件         |
| `validation` | 验证插件         |

### 示例 {#examples}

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

### 输出 {#output}

本地列表从包清单（package manifest）中获取名称和版本。使用 `--show-details` 可在可用时查看其他元数据。所指示的启用状态反映的是已加载的配置。请检查应用的执行器（executor）设置以验证运行时行为。

### 插件状态 {#plugin-status}

| 状态   | 指示符 | 说明                   |
| ------ | ------ | ---------------------- |
| 已启用 | ●      | 在配置中已启用         |
| 已禁用 | ●      | 插件已安装但未激活     |
| 已安装 | ●      | 插件已安装，状态未知   |
| 可用   | ◯      | 列在内置目录中         |

## enable {#enable}

启用已安装的插件。

```bash
kysera plugin enable [name] [options]
```

### 参数 {#arguments}

| 参数   | 说明                                                       |
| ------ | ---------------------------------------------------------- |
| `name` | 插件名称（例如 @kysera/audit）；使用 `--all` 时可选        |

### 选项 {#options-1}

| 选项              | 说明                   |
| ----------------- | ---------------------- |
| `--all`           | 启用所有已安装的插件   |
| `-f, --force`     | 不进行检查而强制启用   |
| `--configure`     | 启用后配置插件         |
| `--restart`       | 显示重启提醒           |
| `--json`          | 以 JSON 格式输出       |
| `--config <path>` | 配置文件路径           |

### 示例 {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### 效果 {#effect}

CLI 会验证该插件并将其启用状态保存在所选配置中。`--restart` 会打印一条提醒。请在你的应用中应用新配置，并在需要时单独重启应用。

## disable {#disable}

禁用已启用的插件而不卸载。

```bash
kysera plugin disable [name] [options]
```

### 参数 {#arguments-1}

| 参数   | 说明                                                       |
| ------ | ---------------------------------------------------------- |
| `name` | 插件名称（例如 @kysera/audit）；使用 `--all` 时可选        |

### 选项 {#options-2}

| 选项              | 说明                       |
| ----------------- | -------------------------- |
| `--all`           | 禁用所有已启用的插件       |
| `-f, --force`     | 不进行依赖检查而强制禁用   |
| `--keep-config`   | 保留插件配置               |
| `--restart`       | 显示重启提醒               |
| `--json`          | 以 JSON 格式输出           |
| `--config <path>` | 配置文件路径               |

### 示例 {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### 效果 {#effect-1}

CLI 会保存 `enabled: false` 并保留已安装的包。使用 `--keep-config` 可保留设置。正在运行的应用将继续使用其现有插件，直到重新加载配置。

## config {#config}

配置插件设置。

```bash
kysera plugin config [name] [options]
```

### 参数 {#arguments-2}

| 参数   | 说明                                   |
| ------ | -------------------------------------- |
| `name` | 插件名称（例如 @kysera/soft-delete）   |

### 选项 {#options-3}

| 选项              | 说明                           |
| ----------------- | ------------------------------ |
| `-g, --get <key>` | 获取配置值                     |
| `-s, --set <key>` | 设置配置键                     |
| `--value <value>` | 通过 `--set` 指定键的值        |
| `--reset`         | 重置为默认配置                 |
| `--force`         | 无需提示直接确认重置           |
| `--show`          | 显示当前配置                   |
| `--edit`          | 交互式编辑配置                 |
| `--validate`      | 验证配置                       |
| `--export <file>` | 将配置导出到文件               |
| `--import <file>` | 从文件导入配置                 |
| `--json`          | 以 JSON 格式输出               |
| `--config <path>` | 配置文件路径                   |

设置值需要使用 `--set <key> --value <value>` 配对参数——每次调用仅设置一个键；若需设置更多键，请再次运行该命令。

### 示例 {#examples-3}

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

### kysera.config.ts 中的配置 {#configuration-in-kyseraconfigts}

插件配置以 `softDelete`、`timestamps`、`audit` 和 `rls` 作为键存储在配置文件中：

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

## 官方插件 {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

支持自动过滤的软删除功能。

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

自动维护 created_at 和 updated_at 时间戳。

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

全面的审计日志记录。

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

适用于多租户应用的行级安全（Row-Level Security）。

```bash
kysera plugin enable @kysera/rls
```

## 自定义插件 {#custom-plugins}

你可以在 `plugins/` 目录中创建自定义插件：

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

自定义插件会被 `kysera plugin list` 自动发现。

## 另请参阅 {#see-also}

- [插件概述](/zh/docs/plugins/overview) - 插件架构
- [@kysera/soft-delete](/zh/docs/plugins/soft-delete) - 软删除插件
- [@kysera/audit](/zh/docs/plugins/audit) - 审计插件
- [@kysera/timestamps](/zh/docs/plugins/timestamps) - 时间戳插件
- [编写插件](/zh/docs/plugins/authoring-guide) - 创建自定义插件

## 非交互式使用与取消 {#non-interactive-use-and-cancellation}

`plugin enable --all`、`plugin disable --all` 和 `plugin config --reset`
需要明确确认。在 CI、管道或 `--json` 模式下，请显式添加 `--force`。
对于 enable/disable，`--force` 还会跳过文档中说明的插件检查；
它不仅仅是一个显示选项。选择插件和编辑其字段需要交互式终端。
在自动化脚本中请使用显式名称和 `--set --value`。
取消任何选择或正在编辑的字段都将中止操作，而不会保存部分配置。

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
