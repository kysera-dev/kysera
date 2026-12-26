---
title: "Kysera のリリース"
description: "タグ付き Kysera バッチを準備し、CI を必須として Xec 経由でレジストリと GitHub Release を検証する手順。"
slug: "/ja/docs/guides/releasing"
locale: "ja"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Kysera のリリース {#releasing-kysera}

Kysera は各ライブラリと `@kysera/cli` をまとめて公開します。1つのバージョン、1つのコミット、1組のアーカイブによってリリースが一意に特定されます。Xec がレジストリと GitHub の両方を確認するまで、これらのアーカイブを保持してください。

## 前提条件 {#private-registry-release}

完全な Git 履歴を持つクリーンな `main` のチェックアウト、Node.js 22.18 以降、`package.json` で固定されたバージョンの pnpm、npm、および `tar` を用意して作業してください。`origin` が Kysera リポジトリを指しており、ブランチとタグをプッシュできることを確認します。ワークフロー実行の読み取りとリリースの作成権限で `gh` を認証しておきます。

`VERSION` には `v` プレフィックスを付けない `MAJOR.MINOR.PATCH` 形式の安定版バージョンを設定します。CI 外での公開にはローカルの Omnitron コントローラーを使用してください。[パッケージのインストール](/ja/docs/getting-started#prerequisites)とレジストリの検証には公開アクセスを使用します。

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

13個のライブラリすべてと CLI のインベントリを確認してください。`--yes` を使用する前に、各 `--dry-run` を確認します。プレビューではローカルの計画のみがチェックされます。変更は行われず、リモートタグ、CI、レジストリの内容、GitHub Release を確認することはできません。

## リモート Git 変更を伴うリリース {#release-with-remote-git-changes}

**1. ローカルで準備する。** 開始前に、対象の変更とリリースノートをコミットしておきます。Xec はバージョン変更をコミットし、クリーンなスナップショットであることを検証したうえで、アーカイブが検証に合格した後にローカルのリリース タグを作成します。

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

`.release-artifacts/<version>/<commit>/` 内のコミット、`v$VERSION` タグ、および `release.json` を確認してください。そのディレクトリをアーカイブとともにバックアップします。チェックアウトはクリーンな状態かつリリース コミット上に保ってください。

**2. レビュー済みのコミットとタグをプッシュする。** `main` に留まったまま実行します。Xec はブランチと選択したタグを `origin` にアトミックにプッシュします。このステップでは、パッケージの公開も GitHub Release の作成も行われません。

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

その正確なコミットに対する `main` 上の `.github/workflows/ci.yml` の最新の `push` 実行が成功するまで待機してください。プルリクエストのチェック、タグビルド、または別のコミットでの成功ではこの要件を満たせません。

**3. 両方の公開先に公開して検証する。** 元のチェックアウトと保存しておいたアーカイブを使用します。

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

最終的な JSON で、レビュー済みのバージョンとコミット、期待されるパッケージ数、`registry` と `github` を含む `sources`、および GitHub Release の URL を確認してください。タグのプッシュが成功しただけでは、リリースは完了していません。

## リリースの境界 {#release-boundaries}

- **準備（Preparation）。** 共有の `workspaceRelease` コマンドは、公開パッケージのバージョンを更新し、該当する変更履歴（changelog）エントリを確定します。ワークスペースの固定されたロックファイルと、コミットの分離されたコピーを使用します。Kysera の `xec run release:check` は `pnpm -r --include-workspace-root rebuild --pending` を実行し、Turbo でビルドし、ロックされたバージョンを監査し、README のサンプルをチェックし、最大2つの並列 Turbo タスクでパッケージのテストを実行します。
  監査では OSV に問い合わせます。`--prepare` にオプションの `--offline` フラグを指定すると、pnpm のインストールをローカル ストアに制限できます。
- **CLI の受け入れ検証（CLI acceptance）。** Xec はパックされたファイルを検査します。分離されたコンシューマー環境で候補となる CLI を展開し、`--version` を付けて実行ファイルを起動し、パブリック API をインポートして、パッケージ化された型定義に対して設定およびシードの型をチェックします。チェックに失敗するとローカル タグの作成がブロックされます。
- **公開（Publication）。** Xec はローカル、リモート、および GitHub のタグ オブジェクトを比較し、リポジトリと既存のリリースの有無を確認したうえで、成功した CI を要求します。不足しているアップロードにのみパブリッシャー セッションが必要になります。Xec は、バッチ全体について新しく公開ダウンロードしたファイルのメタデータ、配信チャネル、および SHA-512 を検証します。より新しい `latest` は保持されます。
- **GitHub。** レジストリの検証後、Xec は未作成のリリースを作成し、それを読み戻してタグ、URL、公開状態、リリースの種類、およびノートを確認します。既存の下書き（draft）や異なる本文がある場合は確認が必要となり、Xec はそのまま手を触れずに残します。

GitHub のリリースノートにはパッケージ一覧とコミット履歴が含まれます。検証済みの公開済み祖先コミット以降の変更のみを記載するには、両方の公開コマンドにその完全な小文字のコミット ID を指定して `--notes-from` を追加してください。すべての再試行および GitHub リカバリで同じベースを使用してください。

最新の安定版 GitHub Release は、別の Pages デプロイをリクエストします。`main` 上の **Deploy Documentation** 実行内にある **verify** ジョブを確認し、その Pages URL を開いてください。再試行する場合やドキュメントの変更を含める場合は、[Web サイト公開ガイド](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish)に従ってください。

CLI イメージをビルドするには、安定版リリースタグ `v$VERSION` 上で `cli-image.yml` を手動でディスパッチします。これにより、公開されたリリースと CLI マニフェストが確認された後、別の GitHub Release を作成することなく `ghcr.io/kysera-dev/cli:$VERSION` がプッシュされます。

## 部分的なリリースのリカバリ {#recover-a-partial-release}

まず、どのステップまで完了しているかを確認してください。`release.json`、元の正確なアーカイブ、およびすべての `publication.jsonl` レシートを保持してください。公開済みのタグを移動したり、公開済みのバージョンを置き換えたりしないでください。

| 最後に確認された結果 | 次のアクション |
| --- | --- |
| タグ付け前に準備が失敗した | ローカル コミットと最初に失敗したチェックを確認します。原因を修正し、準備を再度確認してください。 |
| プッシュの結果が不明 | ブランチとタグを `origin` と比較します。必要に応じて同じコミットに対して `--push` を再実行してください。 |
| CI が保留中または失敗した | 正確なコミットに対する `push` 実行が成功するまで待ちます。ソースの変更がある場合は新しい候補を作成する必要があります。 |
| アップロードまたは GitHub リクエストのレスポンスが失われた | 同じ `--ship --managed-registry` 操作を繰り返します。`--resume --managed-registry` でも同じパスが選択されます。 |
| 保存したアーカイブが存在しない、またはダイジェストが異なる | バックアップから元のバッチを復元します。公開されたバイト列と競合する場合は停止して調査し、その後新しいバージョンを選択してください。 |

アップロードの可視性は個別に管理されます。再試行時に Xec は既存のパッケージと記録されたアップロードを確認してから、不足分のみを送信します。レジストリがアップロードのインデックス処理をまだ行っている場合は、レシートを保持して後で検証を再試行してください。

**GitHub のみのリカバリ。** リモート タグが存在し、パッケージ一式がすでにすべて公開されている場合に使用します。まずローカルの計画を確認してください。

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

確定コマンドは不足している GitHub Release を作成できます。アップロード、パブリッシャー セッションの要求、タグの移動、または新しい CI 実行の要求を行わずに、公開されたバッチを匿名で再チェックします。不足しているパッケージがあるとリカバリはブロックされます。不完全なアップロードを完了するには、通常の公開パスを使用してください。

より新しいツールから古いリリースをリカバリするには、GitHub のみの両方のコマンドに `--workspace /path/to/clean-tagged-checkout` を追加します。履歴チェックアウトには元のタグ、コミット、および保存されたバッチが含まれている必要があります。このオプションは `--github-only` にのみ適用されます。

## ツーリングの検証 {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

ローカル チェックはプロジェクト コマンドと README のサンプルを対象とします。テスト グループではワークスペース全体のテストスイートも実行されます。独立した統合テスト環境については、[複数データベースでのテスト](/ja/docs/guides/multi-database#testing-across-databases)を参照してください。
