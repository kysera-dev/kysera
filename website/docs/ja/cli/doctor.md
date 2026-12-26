---
title: "doctor"
description: "環境、設定、ドライバー、データベースの健全性を診断する"
slug: "/ja/docs/cli/doctor"
locale: "ja"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

ワンショットの環境健全性チェックです。CLI が設定を見つけられない、ドライバーが読み込めない、マイグレーションの挙動がおかしいなど何か異常を感じたときや、CI パイプラインでマイグレーションを実行する前に早期失敗（fail fast）させる最初のステップとして `kysera doctor` を使用します。ランタイム、設定の検出と検証、データベースドライバー、データベース接続、マイグレーション状態、およびインストールされている `@kysera/*` パッケージのバージョンを調査し、pass/warn/fail レポートを出力します。

```bash
kysera doctor
```

## オプション {#options}

| オプション            | 説明                       |
| --------------------- | -------------------------- |
| `--json`              | JSON 形式で出力する        |
| `-c, --config <path>` | 設定ファイルへのパス       |

## チェック内容 {#what-gets-checked}

チェック項目は `<section>.<name>` の名前空間を持ち、5 つのセクションに分類されます。

| セクション | チェック項目                                                                                                                                    |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | CLI の `engines` 制約（`>=22.18.0`）に対する Node バージョン、プラットフォーム／アーキテクチャ（Bun 上で実行されている場合は Bun と報告）        |
| `config`   | 検出で優先された設定ファイル（`--config` > `KYSERA_CONFIG` > 上位ディレクトリ検索）、認識可能な環境入力（`DATABASE_URL`、`.env`）、および検証   |
| `drivers`  | 設定されたダイアレクト用のドライバー（`pg`、`mysql2`、または `better-sqlite3`）がインポート可能かどうか、および解決されたバージョン               |
| `database` | レイテンシ計測を含む接続確認（`SELECT 1`）、およびマイグレーション状態（管理テーブルの有無、実行済み数と未適用数）                               |
| `versions` | CLI 自体のバージョンと `node_modules` 内で見つかったすべての `@kysera/*` パッケージ（CLI とバージョンがずれている場合は警告）                   |

すべてのプローブは途中で中断せずチェック結果を報告します。ここでは壊れた環境が想定された入力であるため、失敗したプローブは `fail` チェックとして記録され、残りのセクションも引き続き実行されます。前提条件が欠けているチェック（データベース未設定、データベース到達不可など）は、失敗ではなくスキップされた警告として報告されます。

## 終了コード {#exit-code}

`kysera doctor` は、失敗したチェックが 1 つもなければ（警告は許容されます）`0` で終了し、それ以外の場合は `1` で終了します。そのため、CI ゲートとしてそのまま使用できます。

## 使用例 {#example}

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

## JSON 出力 {#json-output}

`--json` を指定すると、レポートは単一のオブジェクトとして出力されます。`checks` は `{ id, status, detail }` の配列、`summary` は件数を集計したオブジェクトで、`summary.status` には個別ステータスのうち最も深刻なものが設定されます。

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

## CI レシピ {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="警告は情報提供用です"}
未適用のマイグレーション、設定ファイルの欠如（デフォルト値が使用されます）、または `@kysera/*` のバージョンずれはすべて `fail` ではなく `warn` として報告され、終了コードは `0` のままになります。警告でもビルドを失敗させたい場合は、より厳格な `jq -e '.summary.status == "pass"'` 形式を使用してください。
:::

## 関連項目 {#see-also}

- [health](/ja/docs/cli/health) — 環境が正常であることを確認した後の定期的なヘルスチェックとメトリクス
- [migrate](/ja/docs/cli/migrate) — 未適用マイグレーションの警告への対処
- [設定](/ja/docs/cli/configuration) — 設定の検出と優先順位の仕組み
