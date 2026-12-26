---
title: plugin
description: Plugin management and configuration
---

# kysera plugin {#kysera-plugin}

Plugin management and configuration tools for discovering, enabling, and configuring Kysera plugins.

## Commands {#commands}

| Command   | Description                          |
| --------- | ------------------------------------ |
| `list`    | List available and installed plugins |
| `enable`  | Enable a plugin                      |
| `disable` | Disable a plugin                     |
| `config`  | Configure plugin settings            |

## list {#list}

The default list inspects installed packages under `node_modules/@kysera` and local `plugins/` entries. `--available` shows a built-in catalog whose example versions do not reflect the registry. If both flags are set, `--installed` takes precedence.

```bash
kysera plugin list [options]
```

### Options {#options}

| Option                  | Description                           |
| ----------------------- | ------------------------------------- |
| `--installed`           | Show only installed plugins           |
| `--available`           | Show the built-in catalog  |
| `--enabled`             | Show only enabled plugins             |
| `--disabled`            | Show only disabled plugins            |
| `-c, --category <type>` | Filter by category                    |
| `-s, --search <query>`  | Search plugins by name or description |
| `--show-details`        | Show detailed plugin information      |
| `--json`                | Output as JSON                        |
| `--config <path>`       | Path to configuration file            |

### Plugin Categories {#plugin-categories}

| Category     | Description                 |
| ------------ | --------------------------- |
| `database`   | Database-level plugins      |
| `schema`     | Schema modification plugins |
| `query`      | Query enhancement plugins   |
| `audit`      | Audit and logging plugins   |
| `cache`      | Caching plugins             |
| `validation` | Validation plugins          |

### Examples {#examples}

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

### Output {#output}

The local list derives names and versions from package manifests. Use `--show-details` to see additional metadata where available. The indicated enabled state reflects the loaded configuration. Check the application's executor setup to verify runtime behavior.

### Plugin Status {#plugin-status}

| Status    | Indicator | Description                         |
| --------- | --------- | ----------------------------------- |
| Enabled   | ●         | Enabled in configuration        |
| Disabled  | ●         | Plugin is installed but not active  |
| Installed | ●         | Plugin is installed, status unknown |
| Available | ◯         | Listed in the built-in catalog             |

## enable {#enable}

Enable an installed plugin.

```bash
kysera plugin enable [name] [options]
```

### Arguments {#arguments}

| Argument | Description                                              |
| -------- | -------------------------------------------------------- |
| `name`   | Plugin name (e.g., @kysera/audit); optional with `--all` |

### Options {#options-1}

| Option            | Description                        |
| ----------------- | ---------------------------------- |
| `--all`           | Enable all installed plugins       |
| `-f, --force`     | Force enable without checks        |
| `--configure`     | Configure plugin after enabling    |
| `--restart`       | Show a restart reminder |
| `--json`          | Output as JSON                     |
| `--config <path>` | Path to configuration file         |

### Examples {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Effect {#effect}

The CLI validates the plugin and saves its enabled state in the selected configuration. `--restart` prints a reminder. Apply the new configuration in your application and restart it separately when needed.

## disable {#disable}

Disable an enabled plugin without uninstalling.

```bash
kysera plugin disable [name] [options]
```

### Arguments {#arguments-1}

| Argument | Description                                              |
| -------- | -------------------------------------------------------- |
| `name`   | Plugin name (e.g., @kysera/audit); optional with `--all` |

### Options {#options-2}

| Option            | Description                             |
| ----------------- | --------------------------------------- |
| `--all`           | Disable all enabled plugins             |
| `-f, --force`     | Force disable without dependency checks |
| `--keep-config`   | Keep plugin configuration               |
| `--restart`       | Show a restart reminder     |
| `--json`          | Output as JSON                          |
| `--config <path>` | Path to configuration file              |

### Examples {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Effect {#effect-1}

The CLI saves `enabled: false` and leaves the package installed. Use `--keep-config` to retain settings. A running application continues using its existing plugins until it reloads the configuration.

## config {#config}

Configure plugin settings.

```bash
kysera plugin config [name] [options]
```

### Arguments {#arguments-2}

| Argument | Description                             |
| -------- | --------------------------------------- |
| `name`   | Plugin name (e.g., @kysera/soft-delete) |

### Options {#options-3}

| Option            | Description                         |
| ----------------- | ----------------------------------- |
| `-g, --get <key>` | Get a configuration value           |
| `-s, --set <key>` | Set a configuration key             |
| `--value <value>` | Value for the key given via `--set` |
| `--reset`         | Reset to default configuration      |
| `--force`         | Confirm reset without prompting     |
| `--show`          | Show current configuration          |
| `--edit`          | Edit configuration interactively    |
| `--validate`      | Validate configuration              |
| `--export <file>` | Export configuration to file        |
| `--import <file>` | Import configuration from file      |
| `--json`          | Output as JSON                      |
| `--config <path>` | Path to configuration file          |

Setting a value uses the `--set <key> --value <value>` pair — one key per invocation; run the command again for each additional key.

### Examples {#examples-3}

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

### Configuration in kysera.config.ts {#configuration-in-kyseraconfigts}

Plugin configuration is stored in the config file under the keys `softDelete`, `timestamps`, `audit`, and `rls`:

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

## Official Plugins {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Soft delete support with automatic filtering.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Automatic created_at and updated_at timestamps.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Comprehensive audit logging.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Row-Level Security for multi-tenant applications.

```bash
kysera plugin enable @kysera/rls
```

## Custom Plugins {#custom-plugins}

You can create custom plugins in a `plugins/` directory:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Custom plugins are automatically discovered by `kysera plugin list`.

## See Also {#see-also}

- [Plugins Overview](/docs/plugins/overview) - Plugin architecture
- [@kysera/soft-delete](/docs/plugins/soft-delete) - Soft delete plugin
- [@kysera/audit](/docs/plugins/audit) - Audit plugin
- [@kysera/timestamps](/docs/plugins/timestamps) - Timestamps plugin
- [Authoring Plugins](/docs/plugins/authoring-guide) - Create custom plugins

## Non-interactive use and cancellation {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all`, and `plugin config --reset`
require a positive confirmation. In CI, pipes, or `--json` mode add `--force`
explicitly. For enable/disable, `--force` also bypasses the documented plugin
checks; it is not merely a display option. Choosing a plugin and editing its
fields require an interactive terminal. Use an explicit name and `--set --value`
in automation. Cancelling any selection or edited field stops without saving
partial configuration.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
