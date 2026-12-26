---
title: "Guide de migration v0.8 → v0.9"
description: "Mise à niveau de Kysera v0.8 vers v0.9 (kysely 0.29)"
slug: "/fr/docs/guides/migration-v09"
locale: "fr"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Guide de migration : v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

La version v0.9 fait passer la boîte à outils à **kysely 0.29**, renforce la couche des opérateurs de requête
et corrige plusieurs failles d'échecs silencieux découvertes lors d'un audit complet de la base de code.
La plupart des applications peuvent être mises à niveau sans modifier leur code — les changements incompatibles ci-dessous
sont des corrections de comportements qui étaient déjà erronés ou dangereux.

## Prérequis {#requirements}

| Prérequis | v0.8 | v0.9 |
| ----------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Nouveautés clés de Kysely 0.29 pertinentes pour les utilisateurs de Kysera : les helpers de compilation
`$pickTables`/`$omitTables`, les transactions contrôlées partout, l'annulation de requêtes
via `AbortSignal` et le déplacement des exports de migration vers `'kysely/migration'`
(Kysera fournit son propre exécuteur — aucune modification d'import n'est nécessaire pour `@kysera/migrations`).

## Corrections de comportements incompatibles {#breaking-behavior-corrections}

### 1. Les valeurs d'opérateurs malformées lèvent désormais une erreur (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Auparavant, un opérateur valide accompagné d'une valeur malformée **ignorait silencieusement le
filtre** et retournait toute la table :

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Si vous vous appuyiez sur l'ancien comportement, corrigez la valeur de l'opérateur — il n'a jamais
filtré ce que vous pensiez.

### 2. `$ne` / `$nin` suivent désormais la sémantique NULL de MongoDB {#2-ne--nin-now-follow-mongodb-null-semantics}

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

`$in: [x, null]` correspond désormais aussi aux lignes NULL.

### 3. `$ilike` est portable {#3-ilike-is-portable}

`$ilike` se compile en `LOWER(col) LIKE LOWER(pattern)` et fonctionne sur chaque
dialecte (auparavant, il émettait le mot-clé PostgreSQL `ILIKE`, ce qui plantait sur
MySQL/SQLite/MSSQL). Les utilisateurs de PostgreSQL ayant besoin de `ILIKE` natif (index trigrammes)
doivent utiliser le DAL ou kysely brut.

### 4. `orderBy` et les noms de colonnes dynamiques sont validés {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` était auparavant transmis tel quel et provoquait silencieusement
un tri incorrect sur certains dialectes ; cela lève désormais une erreur. Passez la colonne et la direction
séparément : `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

La validation des noms de colonnes ne dépend plus de `NODE_ENV` : les vérifications de forme
d'identifiant s'exécutent toujours (peu coûteuses), et les vérifications strictes par liste blanche s'exécutent lorsque vous fournissez
`allowedColumns`. Le développement et la production se comportent désormais de manière identique.

### 5. Corrections de `withTransaction` dans le DAL : isolationLevel, imbrication avec portée de schéma {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

Deux échecs silencieux dans `@kysera/dal` sont corrigés :

- `withTransaction(db, fn, { isolationLevel })` applique désormais réellement le niveau
  d'isolation. Les constructeurs Kysely sont immuables — le code précédent ignorait le
  constructeur retourné par `setIsolationLevel()`, si bien que chaque transaction s'exécutait au
  niveau par défaut du dialecte tout en semblant configurée.
- Un contexte limité à un schéma créé à l'intérieur d'une transaction
  (`createContext(ctx.db.withSchema(...), ...)`) ne perd plus la détection de
  transaction : un appel imbriqué à `withTransaction` sur celui-ci ouvre désormais correctement un
  **point de sauvegarde (savepoint)** au lieu de tenter une seconde transaction de niveau supérieur
  (kysely 0.29 rejette cela ; SQLite à connexion unique entrait en interblocage).

### 6. `testWithIsolation` utilise `setIsolationLevel` de kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

`testWithIsolation` de `@kysera/testing` n'émet plus de commande brute
`SET TRANSACTION ISOLATION LEVEL` (qui échouait dans les transactions MySQL actives
et provoquait une erreur de syntaxe sur SQLite). Il délègue désormais au constructeur de transaction
sensible au dialecte de kysely.

## Nouvelles fonctionnalités {#new-capabilities}

### L'exécuteur couvre chaque API d'instance dérivée (y compris kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Les plugins ne sont plus silencieusement perdus sur :

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (auparavant seul `execute` était exposé)
- Les transactions contrôlées `startTransaction()`, y compris celles dérivées de points de sauvegarde
- Les callbacks `connection()`
- La forme CTE par expression directe `with(name, query)` (nouveauté de kysely 0.29)

Les accesseurs natifs `#private` (`db.schema`, introspection) fonctionnent désormais à travers le
proxy — `executor.schema.createTable(...)` levait auparavant
`Cannot read private member`.

### Les références de tables avec alias sont sûres {#aliased-table-references-are-safe}

`selectFrom('users as u')` faisait auparavant planter soft-delete (SQL invalide) ou —
pire — ignorait silencieusement les filtres des plugins lorsqu'une liste blanche `tables:` était définie.
Les plugins reçoivent désormais le nom de table de base plus `context.alias` /
`context.tableExpression`, et les plugins intégrés qualifient leurs conditions
avec l'alias. La forme en tableau pour les jointures croisées applique les plugins par entrée.

Auteurs de plugins personnalisés : qualifiez les conditions de colonnes avec
`context.alias ?? context.table`.

### Verrou consultatif de l'exécuteur de migrations {#migration-runner-advisory-lock}

Les déploiements concurrents n'exécutent plus les migrations en double : l'exécuteur prend un verrou
PostgreSQL `pg_try_advisory_lock` / MySQL `GET_LOCK` autour de chaque exécution
(`advisoryLock: true` par défaut, `lockTimeoutMs: 60000`). Consultez le
[guide des migrations](/fr/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` identifie les véritables instances SQLite/MSSQL {#detectdialect-identifies-real-sqlitemssql-instances}

La détection s'appuie désormais sur le style de paramètre de substitution (`$1` / `?` / `@1`), ce qui
est sans ambiguïté entre les compilateurs de kysely. Les véritables instances SQLite étaient
auparavant signalées comme `postgres` (les deux utilisent des guillemets doubles pour les identifiants), ce qui fournissait
de mauvais formats d'horodatage aux plugins sur SQLite.

### Corrections de l'adaptateur MySQL (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` gèrent les clés de résultat en majuscules de
  `information_schema` sous MySQL 8 (retournaient auparavant des entrées `undefined`)
- `getDatabaseSize` convertit en nombres les chaînes DECIMAL/BIGINT retournées par les pilotes
  (également pour l'adaptateur PostgreSQL)

## Renforcement de la sécurité (couche plugins) {#security-hardening-plugin-layer}

### RLS applique désormais les politiques de filtrage aux mutations via le DAL {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Auparavant, `executor.updateTable(...)` / `executor.deleteFrom(...)` (le chemin
DAL) ne recevaient **aucune vérification RLS** — un contexte tenant-1 pouvait réécrire ou
supprimer les lignes de tenant-2. Les instructions UPDATE et DELETE reçoivent désormais les mêmes prédicats de filtrage
que SELECT, ajoutés au niveau SQL ; en l'absence de contexte (et avec
`allowUnfilteredQueries: false`), elles ne correspondent à aucune ligne.

**Limitation INSERT :** un INSERT n'a pas de clause WHERE à restreindre. Les vérifications de politique
au niveau des valeurs (`allow`/`validate`) s'exécutent dans les wrappers de dépôt — faites passer
les insertions par les dépôts ou utilisez la RLS native de la base de données comme filet de sécurité.

### soft-delete : les méthodes « with deleted » ne contournent plus les autres plugins {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` /
`hardDelete()` utilisaient l'instance Kysely brute, contournant silencieusement **tous**
les plugins — combiné avec RLS, cela exposait les lignes d'autres locataires. Elles utilisent désormais une
désactivation ciblée (`withPluginMetadata(executor, { includeDeleted: true })` de
`@kysera/executor`) : seul le prédicat soft-delete est ignoré, RLS et les autres plugins
restent appliqués.

### soft-delete restreint UPDATE/DELETE {#soft-delete-narrows-updatedelete}

Les mises à jour et suppressions génériques passant par l'exécuteur incluent désormais
`deleted_at IS NULL` — les lignes supprimées logiquement ne peuvent plus être modifiées silencieusement
ou supprimées définitivement via le chemin générique. `softDelete`/`restore`/`hardDelete`
se désengagent en interne (`softDelete` reste idempotent).

### Les noms de CTE sont exclus de l'interception des plugins {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` traitait auparavant `t` comme une table réelle —
soft-delete émettait `t.deleted_at` (SQL invalide). Les corps de CTE sont toujours
interceptés ; les noms de CTE enregistrés sont ignorés. La forme de constructeur de nom par callback
(`with(cte => cte('name')...)`) n'a pas de nom connu statiquement et n'est pas
suivie.

### Les dépôts ORM conservent les plugins dans les transactions {#orm-repositories-keep-plugins-inside-transactions}

`repo.withTransaction(trx)` sur un dépôt créé via `createORM` retournait
auparavant un dépôt **sans plugins** — aucune méthode soft-delete, aucun horodatage,
aucune ligne d'audit, aucune vérification RLS, le tout silencieusement. Il réexécute désormais toute la chaîne
d'extension des plugins sur une transaction encapsulée par les plugins.

## Rappel du modèle recommandé {#recommended-pattern-reminder}

`repo.transaction(fn)` fournit au callback une `Transaction` kysely brute. Les appels sur
le dépôt **externe** à l'intérieur du callback restent liés à l'exécuteur de base —
ils échappent à la transaction et, depuis le mutex strict à connexion unique de kysely 0.29,
ils provoquent un interblocage sur SQLite. Reliez toujours l'instance :

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Changements de packaging {#packaging-changes}

- `@kysera/executor` est désormais une dépendance peer **requise** de soft-delete / timestamps /
  audit / rls (tous quatre importent des valeurs d'exécution depuis ce paquet ; les installations sans lui
  échouaient à l'importation).
- `RLSPluginOptionsSchema` a été déplacé du point d'entrée principal `@kysera/rls` vers
  `@kysera/rls/schema` — le point d'entrée principal n'importe plus `zod` en dur
  (qui est une dépendance peer optionnelle), à l'instar des autres plugins.
