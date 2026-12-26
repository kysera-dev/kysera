---
title: "rls"
description: "PostgreSQL ネイティブの Row-Level Security ポリシーを生成する"
slug: "/ja/docs/cli/rls"
locale: "ja"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

PostgreSQL ネイティブのポリシー向けの Row-Level Security ユーティリティです。[@kysera/rls](/ja/docs/plugins/rls) の `defineRLSSchema` でポリシーを定義すると、プラグインが ORM レイヤーでポリシーを強制できますが、PostgreSQL 自体も `CREATE POLICY` を用いてデータベース上で直接強制できます。これらのコマンドは RLS スキーマモジュールをそのネイティブ SQL に変換します。`rls generate` は生のステートメントを出力（またはファイルに書き込み）し、`rls migration` はそれらをすぐに実行できる Kysely マイグレーションとしてラップします。

どちらのコマンドもデータベースには接続しません。設定ファイル（ダイアレクトが PostgreSQL であることを確認するため）とスキーマモジュールのみを読み込みます。

## クイックリファレンス {#quick-reference}

| コマンド | 説明 |
| ------------------------------ | ------------------------------------------------------------------ |
| `rls generate <schema-module>` | RLS スキーマモジュールから PostgreSQL ネイティブの RLS ステートメントを生成する |
| `rls migration <schema-module>` | ポリシーを適用する Kysely マイグレーションファイルを生成する |

:::warning{title="PostgreSQL 専用"}
ネイティブ RLS は PostgreSQL の行セキュリティ機能を対象としています。他のダイアレクトが設定されている場合、どちらのコマンドも即座に失敗します（`RLS_DIALECT_ERROR`）。MySQL や SQLite の場合は、代わりに `@kysera/rls` の ORM レベルの `rlsPlugin()` を使用してください。
:::

## スキーマモジュール {#the-schema-module}

両方のコマンドは、`defineRLSSchema(...)` の結果をデフォルトエクスポートするモジュールへのパスを受け取ります（フォールバックとして名前付きエクスポート `rlsSchema` または `schema` も受け付けます）。`using` および/または `withCheck` にネイティブ SQL を持つポリシーのみが `CREATE POLICY` ステートメントになります。ORM 専用のポリシー（`filter`/`validate`、または SQL を持たない関数条件）は注記付きでスキップされます。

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

:::tip{title="condition は必須です"}
`defineRLSSchema` はすべてのポリシーを検証し、`condition`（ORM プラグインが評価するルール — 関数または文字列）を必須とします。ネイティブ SQL としてのみ存在するポリシーの場合は、`condition: ''` を渡し、`using`/`withCheck` に SQL を記述してください。
:::

モジュールの読み込みルール:

- コンパイル済みの `.js`/`.mjs`/`.cjs` モジュールは常に読み込まれます。
- `.ts`/`.mts` モジュールは、ランタイムが TypeScript をインポートできる場合（Node.js >= 22.18（消去可能構文の型ストリッピング）または Bun）に読み込まれます。CLI 自体が Node >= 22.18 を必要とするため、通常の型注釈付きモジュールはそのまま動作します。消去不可能な構文（enum、namespace）を使用するモジュールは事前にコンパイルする必要があります。
- モジュール自身のインポートが解決できる必要があります。プロジェクトに `@kysera/rls` がインストールされている必要があります。

## rls generate {#rls-generate}

ネイティブ SQL を標準出力に出力するか、ファイルに書き込みます。

```bash
kysera rls generate ./rls/schema.ts
```

### オプション {#options}

| オプション | 説明 |
| -------------------------- | -------------------------------------------------------------------- |
| `-o, --output <file>` | 標準出力ではなくファイルに SQL を書き込む |
| `--drop` | CREATE/ENABLE の代わりに DROP/DISABLE ステートメントを生成する |
| `--functions` | RLS コンテキストヘルパー関数（`rls_current_user_id` など）を先頭に追加する |
| `-s, --schema <name>` | PostgreSQL スキーマ名（デフォルト: `public`） |
| `--policy-prefix <prefix>` | 生成されるポリシー名のプレフィックス（デフォルト: `rls`） |
| `--no-force` | `FORCE ROW LEVEL SECURITY` をスキップする（テーブル所有者は RLS をバイパスします） |
| `--json` | `{ statements: [...] }` を JSON として出力する |
| `-c, --config <path>` | 設定ファイルへのパス |

### 例 {#example}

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

ポリシー独自の `name` が設定されていない限り、ポリシー名は `<prefix>_<table>_<type>_<index>` の形式になります。

複数のコマンドがある場合、最初のポリシーはベース名を維持し、後続のコマンドには `_update` などのサフィックスが追加されます。4 つの異なるコマンドすべてを指定すると、1 つの `FOR ALL` ポリシーが生成されます。

ロールバックには同じスキーマとオプションを使用します。`--drop` コマンドは、明示的な名前を含め、そのスキーマから生成されたポリシー名のみを対象とします。テーブルに他のポリシーが残っている場合、行セキュリティは有効なままになります。

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` は、ポリシーが基盤として利用できる `STABLE` SQL ヘルパー関数（`rls_current_user_id()`、`rls_current_tenant_id()`、`rls_current_roles()`、`rls_has_role()`、`rls_current_permissions()`、`rls_has_permission()`）を先頭に追加します。各関数は `app.*` セッション変数を読み取ります。このオプションは `--drop` と組み合わせることはできません。

`-o/--output` を指定すると、必要に応じて出力先ディレクトリが作成され、サマリーが標準出力に出力されます。グローバルの `--dry-run` は、ファイルに触れることなく書き込まれる内容を報告します。

:::warning{title="FORCE はデフォルトで有効です"}
生成される SQL には `FORCE ROW LEVEL SECURITY` が含まれるため、テーブル所有者であってもポリシーの対象となります。アプリケーションが所有ロールとして接続し、RLS をバイパスする必要がある場合は `--no-force` を渡してください。ただし、それが適用制御にどのような意味を持つかを十分に理解したうえで使用してください。
:::

## rls migration {#rls-migration}

生の SQL の代わりに Kysely マイグレーションファイルを生成します。同じステートメントが `up()`/`down()` にラップされ、他のマイグレーションと並んでマイグレーションディレクトリに書き込まれます。

```bash
kysera rls migration ./rls/schema.ts
```

### オプション {#options-1}

| オプション | 説明 |
| -------------------------- | ---------------------------------------------------------------- |
| `-d, --dir <path>` | マイグレーションディレクトリ（デフォルト: 設定ファイルから取得） |
| `-n, --name <name>` | マイグレーション名（デフォルト: `rls_policies`） |
| `-s, --schema <name>` | PostgreSQL スキーマ名（デフォルト: `public`） |
| `--policy-prefix <prefix>` | 生成されるポリシー名のプレフィックス（デフォルト: `rls`） |
| `--no-force` | `FORCE ROW LEVEL SECURITY` をスキップする（テーブル所有者は RLS をバイパスします） |
| `--no-functions` | マイグレーションから RLS コンテキストヘルパー関数を除外する |
| `-c, --config <path>` | 設定ファイルへのパス |

### 例 {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

ファイル名は `kysera migrate create` のファイル名と一致する `<timestamp>_<name>.ts` となるため、[`kysera migrate up`](/ja/docs/cli/migrate) が順序どおりに認識します。`up()` はコンテキスト関数を作成し（`--no-functions` を指定しない限り）、行セキュリティを有効化してポリシーを作成します。`down()` はそれらを再び削除します。同名のファイルがすでに存在する場合、上書きせずにコマンドは失敗します。グローバルの `--dry-run` は書き込まずにプレビューを表示します。

デフォルトの動作が意図的に異なる点に注意してください。`rls generate` は `--functions` を渡さない限りヘルパー関数を省略しますが、`rls migration` はマイグレーションが自己完結的であるべきであるため、`--no-functions` を渡さない限りヘルパー関数を含めます。

## 一般的なワークフロー {#typical-workflow}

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

## 関連項目 {#see-also}

- [@kysera/rls プラグイン](/ja/docs/plugins/rls) — 同じスキーマの ORM レベルでの強制、およびセッションコンテキストの設定方法
- [migrate](/ja/docs/cli/migrate) — 生成されたマイグレーションの適用
- [schema](/ja/docs/cli/schema) — もう一つの分離戦略であるマルチテナントのテナント別スキーマ管理
