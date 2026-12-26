---
title: "マイグレーションガイド v0.8 → v0.9"
description: "Kysera v0.8 から v0.9（kysely 0.29）へのアップグレード"
slug: "/ja/docs/guides/migration-v09"
locale: "ja"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# マイグレーションガイド: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

v0.9 ではツールキットが **kysely 0.29** に移行され、クエリ演算子レイヤーが強化されるとともに、コードベース全体の監査で見つかった複数のサイレントフェイルが解消されました。ほとんどのアプリケーションはコードを変更せずにアップグレードできます。以下の破壊的変更は、もともと誤っていた、あるいは危険だった動作の修正です。

## 要件 {#requirements}

| 要件 | v0.8 | v0.9 |
| ---- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Kysera ユーザーに関連する Kysely 0.29 の主な変更点は、`$pickTables`/`$omitTables` コンパイル時ヘルパー、あらゆる箇所での制御可能なトランザクション、`AbortSignal` によるクエリキャンセル、およびマイグレーションのエクスポート先が `'kysely/migration'` へ移動した点です（Kysera は独自のランナーを提供しているため、`@kysera/migrations` ではインポートの変更は不要です）。

## 破壊的な動作修正 {#breaking-behavior-corrections}

### 1. 不正な形式の演算子値で例外を送出（`InvalidOperatorValueError`） {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

以前は、有効な演算子に不正な形式の値を渡しても、フィルターがサイレントに**破棄**されてテーブル全体が返されていました：

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

以前の動作に依存していた場合は、演算子の値を修正してください。意図したとおりにフィルタリングされていなかった可能性があります。

### 2. `$ne` / `$nin` が MongoDB の NULL セマンティクスに準拠 {#2-ne--nin-now-follow-mongodb-null-semantics}

```typescript
// Rows where age IS NULL now MATCH $ne / $nin (as in MongoDB):
await repo.find({ where: { age: { $ne: 30 } } })
// v0.8: WHERE age <> 30            (NULL rows silently dropped)
// v0.9: WHERE (age <> 30 OR age IS NULL)

// Exclude NULLs explicitly when you need SQL semantics:
await repo.find({ where: { age: { $ne: 30, $isNotNull: true } } })
// or include null in the exclusion list:
await repo.find({ where: { age: { $nin: [30, null] } } })
```

また、`$in: [x, null]` は NULL の行にも一致するようになりました。

### 3. `$ilike` のポータビリティ向上 {#3-ilike-is-portable}

`$ilike` は `LOWER(col) LIKE LOWER(pattern)` にコンパイルされ、すべてのダイアレクトで動作するようになりました（以前は PostgreSQL 固有の `ILIKE` キーワードを出力していたため、MySQL/SQLite/MSSQL でクラッシュしていました）。トライグラムインデックスのためにネイティブの `ILIKE` が必要な PostgreSQL ユーザーは、DAL または生の kysely を使用してください。

### 4. `orderBy` と動的カラム名の検証 {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` はこれまでそのまま通され、一部のダイアレクトでサイレントに並び順が狂っていましたが、今後は例外を送出します。カラムとソート方向は別々に渡してください：`paginate({ orderBy: 'name', orderDirection: 'desc' })`。

カラム名の検証は `NODE_ENV` に依存しなくなりました。識別子の形式チェックは常に実行され（軽量）、`allowedColumns` を指定した場合は厳格なホワイトリストチェックが実行されます。これにより、開発環境と本番環境で同一の動作になります。

### 5. DAL の `withTransaction` の修正：isolationLevel とスキーマスコープのネスト {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

`@kysera/dal` における 2 つのサイレントフェイルが修正されました：

- `withTransaction(db, fn, { isolationLevel })` が分離レベルを実際に適用するようになりました。Kysely のビルダーはイミュータブルですが、以前のコードは `setIsolationLevel()` が返したビルダーを破棄していたため、設定されたように見えながら、すべてのトランザクションがダイアレクトのデフォルトで実行されていました。
- トランザクション内で作成されたスキーマスコープのコンテキスト（`createContext(ctx.db.withSchema(...), ...)`）がトランザクション検出を失わなくなりました。その上でネストされた `withTransaction` を呼び出すと、2 つ目のトップレベルトランザクションを開始しようとするのではなく、正しく **セーブポイント** を開くようになります（kysely 0.29 では 2 つ目のトップレベルトランザクションは拒否され、単一接続の SQLite ではデッドロックが発生していました）。

### 6. `testWithIsolation` が kysely の `setIsolationLevel` を使用するように変更 {#6-testwithisolation-uses-kyselys-setisolationlevel}

`@kysera/testing` の `testWithIsolation` は、生の `SET TRANSACTION ISOLATION LEVEL` を発行しなくなりました（これは実行中の MySQL トランザクション内で失敗し、SQLite では構文エラーになっていました）。現在は、kysely のダイアレクト対応トランザクションビルダーに委譲されます。

## 新機能 {#new-capabilities}

### Executor がすべての派生インスタンス API をカバー（kysely 0.29 を含む） {#executor-covers-every-derived-instance-api-incl-kysely-029}

以下の操作でプラグインがサイレントに失われることがなくなりました：

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)`（以前は `execute` のみが公開されていました）
- `startTransaction()` による制御可能なトランザクション（セーブポイントから派生したものを含む）
- `connection()` コールバック
- `with(name, query)` の直接式 CTE 形式（kysely 0.29 の新機能）

ネイティブの `#private` ゲッター（`db.schema` やイントロスペクション）がプロキシ経由で動作するようになりました。以前は `executor.schema.createTable(...)` を呼び出すと `Cannot read private member` が送出されていました。

### エイリアス付きテーブル参照の安全性向上 {#aliased-table-references-are-safe}

`selectFrom('users as u')` は以前、論理削除でクラッシュ（不正な SQL）するか、さらに悪いことに、`tables:` 許可リストが設定されている場合にプラグインフィルターをサイレントにスキップしていました。現在、プラグインはベーステーブル名に加えて `context.alias` / `context.tableExpression` を受け取り、組み込みプラグインは条件をエイリアスで修飾します。クロスジョインの配列形式では、各エントリに対してプラグインが適用されます。

カスタムプラグインの作成者は、`context.alias ?? context.table` でカラム条件を修飾してください。

### マイグレーションランナーのアドバイザリロック {#migration-runner-advisory-lock}

並行デプロイによってマイグレーションが二重実行されることがなくなりました。ランナーは各実行の前後で PostgreSQL の `pg_try_advisory_lock` / MySQL の `GET_LOCK` を取得します（デフォルトで `advisoryLock: true`、`lockTimeoutMs: 60000`）。詳細は[マイグレーションガイド](/ja/docs/guides/migrations#concurrent-deployments-advisory-lock)を参照してください。

### `detectDialect` が実際の SQLite/MSSQL インスタンスを識別 {#detectdialect-identifies-real-sqlitemssql-instances}

検出はパラメータプレースホルダーの形式（`$1` / `?` / `@1`）をキーにするようになり、kysely のコンパイラ間で曖昧さがなくなりました。以前は実際の SQLite インスタンスが `postgres` として報告されており（どちらも識別子をダブルクォートで囲むため）、SQLite 上のプラグインに誤ったタイムスタンプ形式が渡されていました。

### MySQL アダプターの修正（`@kysera/dialects`） {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` が MySQL 8 の大文字の `information_schema` 結果キーを処理するようになりました（以前は `undefined` エントリを返していました）
- `getDatabaseSize` がドライバーの返す DECIMAL/BIGINT 文字列を数値に変換するようになりました（PostgreSQL アダプターも同様）

## セキュリティ強化（プラグインレイヤー） {#security-hardening-plugin-layer}

### RLS が DAL パスの変更操作にもフィルターポリシーを強制 {#rls-now-enforces-filter-policies-on-dal-path-mutations}

以前は `executor.updateTable(...)` / `executor.deleteFrom(...)`（DAL パス）に対して **RLS チェックが一切行われておらず**、テナント 1 のコンテキストからテナント 2 の行を書き換えたり削除したりできていました。現在、UPDATE 文と DELETE 文にも SELECT と同じフィルター述語が SQL レベルで付与されます。コンテキストが欠落している場合（かつ `allowUnfilteredQueries: false` の場合）は、一致する行が 0 件になります。

**INSERT の制限事項：** INSERT には絞り込みを行う WHERE 句がありません。値レベルのポリシーチェック（`allow`/`validate`）はリポジトリラッパーで実行されるため、INSERT はリポジトリ経由で実行するか、セーフティネットとしてデータベースネイティブの RLS を併用してください。

### soft-delete：「with deleted」系メソッドが他のプラグインをバイパスしないように変更 {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` / `hardDelete()` は生の Kysely インスタンスを使用していたため、**すべての**プラグインをサイレントにバイパスしていました。RLS と組み合わせると、これにより他テナントの行が漏洩する恐れがありました。現在はスコープ付きのオプトアウト（`@kysera/executor` の `withPluginMetadata(executor, { includeDeleted: true })`）を使用しており、論理削除の述語のみがスキップされ、RLS などは引き続き強制されます。

### soft-delete による UPDATE/DELETE の絞り込み {#soft-delete-narrows-updatedelete}

executor 経由の汎用的な更新・削除には `deleted_at IS NULL` が付与されるようになり、論理削除済みの行が汎用パスからサイレントに変更されたり物理削除されたりすることがなくなりました。`softDelete`/`restore`/`hardDelete` は内部的にオプトアウトします（`softDelete` は引き続きべき等です）。

### CTE 名をプラグインのインターセプト対象から除外 {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` は以前、`t` を実テーブルとして扱っていたため、soft-delete が `t.deleted_at` を出力して不正な SQL になっていました。CTE 本体へのインターセプトは引き続き行われますが、登録された CTE 名はスキップされます。コールバックの名前ビルダー形式（`with(cte => cte('name')...)`）は静的に名前が判明しないため追跡されません。

### トランザクション内でも ORM リポジトリがプラグインを保持 {#orm-repositories-keep-plugins-inside-transactions}

`createORM` で作成したリポジトリに対して `repo.withTransaction(trx)` を呼び出すと、以前は**プラグインが適用されていない**リポジトリが返され、論理削除メソッド、タイムスタンプ、監査行、RLS チェックがすべてサイレントに無効化されていました。現在は、プラグインでラップされたトランザクションに対してプラグイン拡張チェーン全体が再実行されます。

## 推奨パターンのリマインダー {#recommended-pattern-reminder}

`repo.transaction(fn)` はコールバックに生の kysely `Transaction` を渡します。コールバック内で**外側**のリポジトリを呼び出すと、ベース executor にバインドされたままになりトランザクションから外れてしまいます。また、kysely 0.29 の厳格な単一接続ミューテックスにより SQLite ではデッドロックが発生します。必ず以下のように再バインドしてください：

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## パッケージングの変更 {#packaging-changes}

- `@kysera/executor` は soft-delete / timestamps / audit / rls の**必須** peer 依存関係になりました（これら 4 つはすべて同パッケージからランタイム値をインポートしており、これがないインストールではインポート時に失敗していました）。
- `RLSPluginOptionsSchema` は `@kysera/rls` のメインエントリから `@kysera/rls/schema` へ移動しました。メインエントリでは（オプショナルな peer 依存関係である）`zod` をハードインポートしなくなり、他のプラグインと仕様が統一されました。
