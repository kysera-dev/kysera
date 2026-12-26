---
title: "migrate"
description: "データベースマイグレーションコマンド"
slug: "/ja/docs/cli/migrate"
locale: "ja"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

データベースのマイグレーション管理です。日々の開発で最もよく使うコマンドグループであり、マイグレーションファイルの作成、適用、データベースの状態確認、そして問題発生時のロールバック・取り込み（adopt）・検証を行います。[@kysera/migrations](/ja/docs/api/migrations) ランナー上に直接構築されているため、ライブラリを使用するアプリケーションと CLI は同じ挙動および同じ追跡テーブルを共有します。

## クイックリファレンス {#quick-reference}

| コマンド   | 説明                                                                 |
| ---------- | -------------------------------------------------------------------- |
| `create`   | 新しいマイグレーションファイルを作成する                              |
| `up`       | 未実行のマイグレーションを実行する                                    |
| `down`     | マイグレーションをロールバックする（デフォルト: 直近の 1 件）         |
| `status`   | 実行済みと未実行のマイグレーションを表示する                          |
| `list`     | すべてのマイグレーションを一覧表示する                                |
| `baseline` | マイグレーションを実行せずに実行済みとしてマークする                  |
| `verify`   | 実行済みマイグレーションとディスク上のファイルの一致を検証する（チェックサムのずれ） |
| `reset`    | すべてのマイグレーションをロールバックする（危険！）                  |
| `fresh`    | すべてのテーブルを削除してマイグレーションを再実行する（危険！）      |

## 実行の追跡とロックの仕組み {#how-runs-are-tracked-and-locked}

- **追跡テーブル** — 実行済みのマイグレーションは `migrations` テーブル（`migrations.tableName` で設定可能）に記録されます。主キーの `name`、`executed_at`、および CLI が `verify` 用に管理する NULL 許容の `checksum` カラムで構成されます。テーブル構造は `@kysera/migrations` が直接作成するテーブル（`checksum` カラムがインプレースで追加されます）や古い CLI バージョンのテーブル（追加カラムへの値の設定が維持されます）と互換性があります。
- **アドバイザリロック** — PostgreSQL および MySQL では、同時実行はデータベースのアドバイザリロックによって直列化されます（SQLite は仕様上シングルライターです）。2 つ目の `kysera migrate up` は `migrations.lockTimeout`（デフォルト 10 秒）まで待機し、その後エラーコード `MIGRATION_LOCKED` で失敗します。処理が交差して実行されることはありません。無効化するには `migrations.lockTable: false` を設定します（非推奨・安全ではありません）。
- **アトミックな記録** — 各マイグレーションは追跡テーブルへの書き込みと*同じ*トランザクション内で実行されるため、実行途中のクラッシュによって適用済みにもかかわらず未記録のマイグレーションが残ることはありません。
- **読み取り専用の参照** — `status`、`list`、`verify`、およびすべての `--dry-run` は書き込みを一切行いません。追跡テーブルの作成すら行いません。

## マイグレーションファイル {#migration-files}

ファイルは `migrations.directory`（デフォルト `./migrations`）に配置され、`YYYYMMDDHHMMSS_name.ts` という名前になります。ファイル名順に実行され、`.ts`、`.js`、`.mjs` のすべてが検出対象です。各マイグレーションは `up` と `down` の両方をエクスポートする必要があります。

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

TypeScript のマイグレーションはビルドステップなしで直接インポートされます。これは Node の型ストリッピング機能に依存しているため（CLI にはこの機能が利用可能な Node >= 22.18 が必要です。Bun でも動作します）、マイグレーションでは消去可能な TypeScript 構文（erasable TypeScript syntax）のみを使用してください。型注釈は問題ありませんが、`enum` や `namespace` は使用できません。同じベース名を持つ 2 つのファイル（たとえば `.ts` と `.js` の両方）があるとエラーになります。

## create {#create}

新しいマイグレーションファイルを作成します。タイムスタンプのプレフィックスは自動生成されます。

```bash
kysera migrate create add_users_table
```

**オプション:**

| オプション              | 説明                                                             |
| ----------------------- | ---------------------------------------------------------------- |
| `-d, --dir <path>`      | マイグレーションディレクトリ（デフォルト: `./migrations`）       |
| `--directory <path>`    | `--dir` のエイリアス                                             |
| `-t, --template <type>` | マイグレーションテンプレート（デフォルト: `default`）            |
| `--ts` / `--no-ts`      | TypeScript（デフォルト）または JavaScript を生成する             |
| `--table <name>`        | テーブルベースのテンプレート用のテーブル名                       |
| `--columns <list>`      | カンマ区切りのカラム定義（`name:type:nullable:default`）         |
| `--json`                | `{ name, filename, path, template, timestamp }` を JSON として出力する |

:::note
`migrate create` は `--dir` または `--directory` を受け付けます。両方が指定された場合は明示的な `--dir` が優先されます。このコマンドは `migrations.directory` 設定を無視します。他のすべての migrate コマンドは設定に従います。
:::

**テンプレート:** `default`、`create-table`、`alter-table`、`add-columns`、`drop-columns`、`create-index`、`drop-index`、`add-foreign-key`、`seed-data`。`alter-table`、`add-columns`、`drop-columns`、`add-foreign-key` の各テンプレートには `--table` が必須です。`create-table` は、`--table` が省略された場合にマイグレーション名からテーブル名を導出します（`add_posts` → `posts`）。

`seed-data` では、`--table` を指定して `up` 内に行データを記述してください。生成された `down` は、該当する行のみを対象としたロールバック処理に書き換えるまで例外をスローするようになっています。マイグレーションを適用する前に、安定した識別子を記録し、隔離されたデータベースで `up` / `down` 両方向の動作を確認してください。

**例:**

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

未実行のマイグレーションを古い順に実行します。

```bash
kysera migrate up
```

**オプション:**

| オプション             | 説明                                                   |
| ---------------------- | ------------------------------------------------------ |
| `-t, --to <migration>` | 指定したマイグレーションまで（それを含む）適用する     |
| `--steps <number>`     | 実行するマイグレーションの数                           |
| `--count <number>`     | `--steps` のエイリアス                                 |
| `--dry-run`            | データベースを変更せずに実行計画を表示する             |
| `-v, --verbose`        | 詳細な出力を表示する                                   |
| `-c, --config <path>`  | 設定ファイルのパス                                     |
| `--json`               | 結果を JSON として出力する                             |
| `-s, --schema <name>`  | PostgreSQL スキーマ名（デフォルト: `public`）          |

**例:**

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

進捗は stderr にマイグレーションごとに 1 行出力されます。

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**JSON 形式** — 実際の実行では `{ executed, count, duration, dryRun: false }` を出力し、ドライランでは実行計画を出力します。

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

マイグレーションが失敗した場合、実行はその時点で停止します（各マイグレーションは独自のトランザクションで実行されるため、すでに適用済みのものは適用されたままになります）。エラーメッセージには、失敗前に適用されたマイグレーション、残りのマイグレーション、および失敗したファイルパスが正確に列挙されます。

:::note{title="up --force は廃止されました"}
古い CLI バージョンには `up --force` フラグがありましたが、再設計されたランナーでは `up` の force モードは廃止されました。失敗したマイグレーションを修正してから再実行してください。
:::

## down {#down}

マイグレーションを新しい順にロールバックします。**デフォルトでは直近の 1 件のマイグレーションのみがロールバックされます。**

```bash
kysera migrate down
```

**オプション:**

| オプション             | 説明                                                       |
| ---------------------- | ---------------------------------------------------------- |
| `--steps <number>`     | ロールバックするマイグレーションの数                       |
| `--count <number>`     | `--steps` のエイリアス                                     |
| `-t, --to <migration>` | 指定したマイグレーション*より後*のすべてをロールバックする |
| `--all`                | すべてのマイグレーションをロールバックする                 |
| `--dry-run`            | データベースを変更せずにロールバック計画を表示する         |
| `-v, --verbose`        | 詳細な出力を表示する                                       |
| `-c, --config <path>`  | 設定ファイルのパス                                         |
| `--force`              | 確認プロンプトをスキップする（`--all` で使用）             |
| `--json`               | 結果を JSON として出力する                                 |
| `-s, --schema <name>`  | PostgreSQL スキーマ名（デフォルト: `public`）              |

**例:**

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

**JSON 形式** — 実際の実行では `{ rolledBack, count, duration, dryRun: false }` を返します。ドライランでは `up --dry-run --json` と同じ `{ dryRun: true, count, plan, table, dialect }` 形式を返します。

:::warning{title="ロールバックの仕様"}
- オプションなしの `down` は、確認プロンプトなしで正確に **1 件**のマイグレーションをロールバックします。どれが最新かわからない場合は、先に `--dry-run` を使用してください。
- `--to <name>` は `<name>` *より後*に実行されたすべてをロールバックし、`<name>` 自体は適用済みのまま残します。
- `--all` には保護機能があります。TTY 上では確認を求め、CI・パイプ・JSON モードでは `--force` を指定しない限り**失敗**します。破壊的な操作が自動的に進むことはありません。
- 記録済みのマイグレーションファイルが削除されている場合、`down` はそれを黙ってスキップしてスキーマと記録の不整合を招くのではなく、処理を拒否（`FILE_NOT_FOUND`）します。ファイルを復元するか、`baseline` で現在の状態を取り込んでください。
:::

## status {#status}

実行済みと未実行のマイグレーションを表示します。読み取り専用です。

```bash
kysera migrate status
```

**オプション:**

| オプション            | 説明                                              |
| --------------------- | ------------------------------------------------- |
| `--json`              | JSON として出力する                               |
| `-v, --verbose`       | 方言・スキーマ・ディレクトリ・テーブルの詳細を表示する |
| `-c, --config <path>` | 設定ファイルのパス                                |
| `-s, --schema <name>` | PostgreSQL スキーマ名（デフォルト: `public`）     |

テキスト出力では、実行済みマイグレーション（タイムスタンプ付き、ファイルが消失しているものには警告フラグ付き）と未実行マイグレーションが一覧表示されます。JSON 形式は CI 利用者向けに安定しています。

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

`--verbose --json` を指定すると `database` オブジェクト（dialect、schema、connection）が追加されます。接続文字列の認証情報は常にマスク（redacted）されます。

## list {#list}

マイグレーションを一覧表示します（フィルタ指定可能）。読み取り専用であり、マイグレーションディレクトリがまだ存在しない場合でも到達可能なデータベースなしで動作します（`[]` を出力します）。

```bash
kysera migrate list
```

**オプション:**

| オプション            | 説明                                          |
| --------------------- | --------------------------------------------- |
| `--pending`           | 未実行のマイグレーションのみを表示する        |
| `--executed`          | 実行済みのマイグレーションのみを表示する      |
| `--json`              | JSON として出力する                           |
| `-c, --config <path>` | 設定ファイルのパス                            |
| `-s, --schema <name>` | PostgreSQL スキーマ名（デフォルト: `public`） |

`list --json` はフラットな**配列**（マイグレーションごとに 1 エントリ）です。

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

マイグレーションを**実行せずに**実行済みとしてマークします。手動作成、別ツール、またはデータベースのリストアによってすでに存在するスキーマを取り込む際に使用します。

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**オプション:**

| オプション            | 説明                                          |
| --------------------- | --------------------------------------------- |
| `--all`               | 未実行のすべてのマイグレーションをベースライン化する |
| `-v, --verbose`       | 詳細な出力を表示する                          |
| `-c, --config <path>` | 設定ファイルのパス                            |
| `--json`              | 結果を JSON として出力する                    |
| `-s, --schema <name>` | PostgreSQL スキーマ名（デフォルト: `public`） |

すでに実行済みの名前はスキップされ（エラーにはならず報告されます）、未知の名前は利用可能なマイグレーション一覧とともにエラーになります。JSON 形式: `{ marked, skipped, count, table, dialect }`。

**典型的なフロー — 既存データベースの取り込み:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

実行時に記録された SHA-256 チェックサムを使用して、実行済みのマイグレーションとディスク上のファイルを比較します。これは履歴の書き換えに対する防御策です。実行*後*にマイグレーションが編集されると、そのファイルはデータベースに実際に適用された内容を表さなくなります。

```bash
kysera migrate verify
```

**オプション:**

| オプション | 説明 |
| --------------------- | ----------------------------------------------------------------- |
| `--update`            | チェックサムが記録されていない実行済みレコードに現在のファイルチェックサムを保存する |
| `-v, --verbose`       | 詳細な出力を表示する |
| `-c, --config <path>` | 設定ファイルへのパス |
| `--json`              | 結果を JSON 形式で出力する |
| `-s, --schema <name>` | PostgreSQL のスキーマ名（デフォルト: `public`） |

検出結果は 3 種類あります:

| 種類 | 意味 | チェックが失敗するか |
| ------------------ | --------------------------------------------------------------- | --------------- |
| `modified`         | ファイルの内容が実行時に記録されたチェックサムと異なる | はい |
| `missing_file`     | 実行済みマイグレーションのファイルが存在しない | はい |
| `unknown_checksum` | チェックサム導入以前のレコード（古い CLI、またはライブラリによって書き込まれたもの） | いいえ（警告のみ） |

差分（ドリフト）が検出されると、コマンドは終了コード `1` とエラーコード `MIGRATION_DRIFT` で終了します。チェックサムを持たないレコードには、`--update` を使って現在のファイルハッシュを設定できます（既存の不一致チェックサムが上書きされることはありません）。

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

**すべて**のマイグレーションをロールバックします。必要に応じて、その後に再実行やシードの再投入も行えます。

```bash
kysera migrate reset --force
```

**オプション:**

| オプション | 説明 |
| --------------------- | ----------------------------------------- |
| `--force`             | 確認プロンプトをスキップする |
| `--run`               | リセット後にマイグレーションを再実行する |
| `--seed`              | リセット後にシードを実行する |
| `-c, --config <path>` | 設定ファイルへのパス |
| `-v, --verbose`       | 詳細な出力を表示する |
| `--json`              | 結果を JSON 形式で出力する |
| `-s, --schema <name>` | PostgreSQL のスキーマ名（デフォルト: `public`） |

## fresh {#fresh}

スキーマ内の**すべてのテーブル**（マイグレーションで作成されたものだけでなく）を削除してから、すべてのマイグレーションを最初から実行します。

```bash
kysera migrate fresh --force
```

**オプション:**

| オプション | 説明 |
| --------------------- | ----------------------------------------- |
| `--seed`              | マイグレーション後にシードを実行する |
| `--force`             | 確認プロンプトをスキップする |
| `-c, --config <path>` | 設定ファイルへのパス |
| `-v, --verbose`       | 詳細な出力を表示する |
| `--json`              | 結果を JSON 形式で出力する |
| `-s, --schema <name>` | PostgreSQL のスキーマ名（デフォルト: `public`） |

:::danger{title="reset と fresh はデータを破壊します"}
`reset` はすべての `down()` を逆順で実行します。`fresh` はマイグレーションで作成されたものではないテーブルを含め、対象スキーマ内のすべてのテーブルを削除します（PostgreSQL では CASCADE）。どちらも TTY 上では確認プロンプトを表示し、ヘッドレス環境では **`--force` がない場合は失敗します**。事前にバックアップを取得してください（`kysera db dump -o backup.sql`）。
:::

## CI レシピ {#ci-recipes}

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

PostgreSQL/MySQL では同時実行されるデプロイジョブも安全です。アドバイザリーロックにより 2 番目のランナーは待機し、`migrations.lockTimeout` 経過後も最初のランナーが実行中の場合は `MIGRATION_LOCKED` で失敗します（`--json` モードでは stderr の `error.code` にも出力されます）。

## マルチテナントスキーマ {#multi-tenant-schemas}

すべてのサブコマンドは `-s, --schema <name>` を受け取り、`public` 以外の PostgreSQL スキーマに対して操作を行えます（各スキーマに独自の追跡テーブルが作成されます）。優先順位は `--schema` フラグ > `migrations.schema` > `database.schema` > `public` です。テナントスキーマのプロビジョニングについては [schema](/ja/docs/cli/schema) を参照してください。

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## 関連項目 {#see-also}

- [@kysera/migrations](/ja/docs/api/migrations) — CLI の基盤となっているライブラリランナー
- [db](/ja/docs/cli/db) — 破壊的操作の前後に行うダンプ/リストア
- [doctor](/ja/docs/cli/doctor) — マイグレーション状態のチェック機能を含む
- [設定](/ja/docs/cli/configuration) — `migrations.*` の設定項目
