---
title: "plugin"
description: "プラグインの管理と設定"
slug: "/ja/docs/cli/plugin"
locale: "ja"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Kysera プラグインの検出、有効化、設定を行うためのプラグイン管理・設定ツールです。

## コマンド {#commands}

| コマンド  | 説明                                 |
| --------- | ------------------------------------ |
| `list`    | 利用可能なプラグインとインストール済みプラグインの一覧を表示 |
| `enable`  | プラグインを有効化                   |
| `disable` | プラグインを無効化                   |
| `config`  | プラグイン設定を変更                 |

## list {#list}

デフォルトの `list` は、`node_modules/@kysera` 配下にインストールされているパッケージとローカルの `plugins/` エントリを検査します。`--available` を指定すると組み込みカタログが表示されますが、カタログ内のサンプルバージョンはレジストリの最新バージョンを反映したものではありません。両方のフラグが指定された場合は、`--installed` が優先されます。

```bash
kysera plugin list [options]
```

### オプション {#options}

| オプション              | 説明                                 |
| ----------------------- | ------------------------------------ |
| `--installed`           | インストール済みプラグインのみ表示   |
| `--available`           | 組み込みカタログを表示               |
| `--enabled`             | 有効なプラグインのみ表示             |
| `--disabled`            | 無効なプラグインのみ表示             |
| `-c, --category <type>` | カテゴリで絞り込み                   |
| `-s, --search <query>`  | 名前または説明でプラグインを検索     |
| `--show-details`        | プラグインの詳細情報を表示           |
| `--json`                | JSON 形式で出力                      |
| `--config <path>`       | 設定ファイルのパス                   |

### プラグインカテゴリ {#plugin-categories}

| カテゴリ     | 説明                     |
| ------------ | ------------------------ |
| `database`   | データベースレベルのプラグイン |
| `schema`     | スキーマ変更プラグイン   |
| `query`      | クエリ拡張プラグイン     |
| `audit`      | 監査・ロギングプラグイン |
| `cache`      | キャッシュプラグイン     |
| `validation` | バリデーションプラグイン |

### 使用例 {#examples}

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

### 出力 {#output}

ローカルの一覧では、パッケージマニフェストから名前とバージョンを取得します。利用可能な追加メタデータを表示するには、`--show-details` を使用してください。表示される有効状態は、読み込まれた設定を反映しています。実行時の実際の動作を確認するには、アプリケーション側の executor 設定を確認してください。

### プラグインのステータス {#plugin-status}

| ステータス | インジケーター | 説明                                       |
| ---------- | -------------- | ------------------------------------------ |
| Enabled    | ●              | 設定で有効化済み                           |
| Disabled   | ●              | インストール済みだが無効                   |
| Installed  | ●              | インストール済みだがステータス不明         |
| Available  | ◯              | 組み込みカタログに掲載                     |

## enable {#enable}

インストール済みのプラグインを有効化します。

```bash
kysera plugin enable [name] [options]
```

### 引数 {#arguments}

| 引数   | 説明                                                         |
| ------ | ------------------------------------------------------------ |
| `name` | プラグイン名（例: @kysera/audit）。`--all` 指定時は省略可能  |

### オプション {#options-1}

| オプション        | 説明                                 |
| ----------------- | ------------------------------------ |
| `--all`           | インストール済みの全プラグインを有効化 |
| `-f, --force`     | チェックをスキップして強制的に有効化 |
| `--configure`     | 有効化後にプラグインを設定           |
| `--restart`       | 再起動を促すメッセージを表示         |
| `--json`          | JSON 形式で出力                      |
| `--config <path>` | 設定ファイルのパス                   |

### 使用例 {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### 動作 {#effect}

CLI はプラグインを検証し、選択された設定ファイルに有効状態を保存します。`--restart` を指定すると再起動を促すメッセージが表示されます。必要に応じて、アプリケーション側に新しい設定を反映し、別途再起動してください。

## disable {#disable}

アンインストールせずに、有効なプラグインを無効化します。

```bash
kysera plugin disable [name] [options]
```

### 引数 {#arguments-1}

| 引数   | 説明                                                         |
| ------ | ------------------------------------------------------------ |
| `name` | プラグイン名（例: @kysera/audit）。`--all` 指定時は省略可能  |

### オプション {#options-2}

| オプション        | 説明                                       |
| ----------------- | ------------------------------------------ |
| `--all`           | 有効なすべてのプラグインを無効化           |
| `-f, --force`     | 依存関係チェックなしで強制的に無効化       |
| `--keep-config`   | プラグイン設定を保持                       |
| `--restart`       | 再起動を促すメッセージを表示               |
| `--json`          | JSON 形式で出力                            |
| `--config <path>` | 設定ファイルのパス                         |

### 使用例 {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### 動作 {#effect-1}

CLI は `enabled: false` を保存し、パッケージ自体はインストールされたまま残します。設定を保持したい場合は `--keep-config` を使用してください。実行中のアプリケーションは、設定を再読み込みするまで既存のプラグインを使用し続けます。

## config {#config}

プラグインの設定を行います。

```bash
kysera plugin config [name] [options]
```

### 引数 {#arguments-2}

| 引数   | 説明                                    |
| ------ | --------------------------------------- |
| `name` | プラグイン名（例: @kysera/soft-delete） |

### オプション {#options-3}

| オプション        | 説明                                       |
| ----------------- | ------------------------------------------ |
| `-g, --get <key>` | 設定値を取得                               |
| `-s, --set <key>` | 設定キーを指定                             |
| `--value <value>` | `--set` で指定したキーに設定する値         |
| `--reset`         | デフォルト設定にリセット                   |
| `--force`         | 確認プロンプトなしでリセットを実行         |
| `--show`          | 現在の設定を表示                           |
| `--edit`          | 対話形式で設定を編集                       |
| `--validate`      | 設定を検証                                 |
| `--export <file>` | 設定をファイルにエクスポート               |
| `--import <file>` | ファイルから設定をインポート               |
| `--json`          | JSON 形式で出力                            |
| `--config <path>` | 設定ファイルのパス                         |

値を設定する場合は `--set <key> --value <value>` のペアを使用します。1 回の呼び出しにつき 1 つのキーのみ指定できるため、複数のキーを設定する場合はキーごとにコマンドを再実行してください。

### 使用例 {#examples-3}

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

### kysera.config.ts での設定 {#configuration-in-kyseraconfigts}

プラグイン設定は、設定ファイル内の `softDelete`、`timestamps`、`audit`、`rls` キー配下に保存されます。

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

## 公式プラグイン {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

自動フィルタリング機能を備えた論理削除（ソフトデリート）サポートです。

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

`created_at` および `updated_at` タイムスタンプを自動で管理します。

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

包括的な監査ログ機能です。

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

マルチテナントアプリケーション向けの行レベルセキュリティ（RLS）です。

```bash
kysera plugin enable @kysera/rls
```

## カスタムプラグイン {#custom-plugins}

`plugins/` ディレクトリにカスタムプラグインを作成できます。

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

カスタムプラグインは `kysera plugin list` によって自動的に検出されます。

## 関連項目 {#see-also}

- [プラグインの概要](/ja/docs/plugins/overview) - プラグインアーキテクチャ
- [@kysera/soft-delete](/ja/docs/plugins/soft-delete) - 論理削除プラグイン
- [@kysera/audit](/ja/docs/plugins/audit) - 監査プラグイン
- [@kysera/timestamps](/ja/docs/plugins/timestamps) - タイムスタンププラグイン
- [プラグインの作成ガイド](/ja/docs/plugins/authoring-guide) - カスタムプラグインの作成方法

## 非対話型の実行とキャンセル {#non-interactive-use-and-cancellation}

`plugin enable --all`、`plugin disable --all`、および `plugin config --reset`
では承認の確認プロンプトが必要です。CI 環境、パイプ処理、または `--json` モードでは
明示的に `--force` を追加してください。`enable`/`disable` における `--force` は単なる表示オプションではなく、
ドキュメント記載のプラグインチェックもバイパスします。プラグインの選択やフィールドの編集には
対話型ターミナルが必要です。自動化スクリプトではプラグイン名と `--set --value` を明示的に指定してください。
選択やフィールド編集をキャンセルすると、部分的な設定を保存せずに終了します。

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
