---
title: "Node.js, Bun et Deno"
description: "Exécuter Kysera sur différents runtimes JavaScript — ce qui est garanti, ce qui est testé et la configuration par runtime"
slug: "/fr/docs/guides/runtimes"
locale: "fr"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun et Deno {#node-js-bun-and-deno}

Kysera cible les trois runtimes JavaScript côté serveur. Ce guide explique ce que signifie concrètement « multi-runtime » pour ces paquets, quelles parties sont spécifiques à chaque runtime (les pilotes, principalement) et comment amorcer chaque runtime.

## Ce que signifie ici le support multi-runtime {#what-cross-runtime-means-here}

- **ESM uniquement.** Chaque paquet fournit `"type": "module"` avec des exports ESM exclusivement — aucun build CommonJS.
- **Builds indépendants de la plateforme.** Les paquets sont compilés en ESM moderne standard sans shims spécifiques à Node ni interopérabilité CJS intégrée ; tout ce qui dépend du runtime (modules natifs Node, pilotes de base de données) reste externe au bundle.
- **Kysely est une dépendance paire (*peer dependency*) des 13 bibliothèques.** Installez-la avec le pilote adapté à votre base de données. La CLI déclare directement Kysely et ses pilotes pris en charge.
- **Les modules natifs Node sont utilisés avec parcimonie et avec le préfixe `node:`**, que Node, Bun et Deno savent tous résoudre :
  - `node:crypto` prend en charge la pagination par curseur signé dans `@kysera/core/cursor-crypto` ainsi que la validation de clé publique dans la CLI et `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` dans `@kysera/rls` pour la propagation de contexte. Pris en charge par les trois runtimes.
- **Détection du runtime plutôt que suppositions** là où l'environnement diffère réellement : `getEnv` (ci-dessous) pour les variables d'environnement, et les utilitaires d'arrêt de `@kysera/infra`, qui testent la prise en charge des signaux de processus et se replient sur un avertissement suivi d'un arrêt manuel (`createShutdownController`) en leur absence.

Les bibliothèques déclarent **Node.js >= 22** et **Bun >= 1.0**. La CLI et les projets qu'elle génère requièrent **Node.js >= 22.18.0**. Deno n'a pas d'équivalent à `engines` ; des versions récentes de Deno prenant en charge les spécificateurs `npm:` sont supposées.

### Ce qui est testé vs attendu comme fonctionnel {#tested-vs-expected-to-work}

Pour être précis sur les garanties :

- La suite de tests complète (tests unitaires + intégration multi-bases de données sur PostgreSQL, MySQL et SQLite) s'exécute sous **Node.js** ; la CI utilise Node 22.x et 24.x.
- **Bun** et **Deno** sont vérifiés par le même test de fumée (`test/runtime-compatibility.mjs`). Il importe les 13 paquets sous chaque runtime et exerce les fonctionnalités sensibles au runtime (signature de curseur via `node:crypto`, contexte RLS via `node:async_hooks`) :

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- Les **pilotes** de base de données sont testés par la suite automatisée sous Node uniquement. Sur Bun et Deno, les pilotes listés ci-dessous sont censés fonctionner selon leur propre prise en charge par ces runtimes, mais ne font pas partie de la matrice automatisée de ce dépôt.

## Variables d'environnement : `getEnv` {#environment-variables-getenv}

`getEnv` depuis `@kysera/core` lit les variables d'environnement sur n'importe quel runtime — `process.env` sous Node.js et Bun, `Deno.env.get()` sous Deno — et renvoie `undefined` (plutôt que de lever une exception) dans les navigateurs ou lorsque Deno s'exécute sans `--allow-env` :

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Les pilotes constituent la partie spécifique au runtime {#drivers-are-the-runtime-specific-part}

Kysera lui-même est indépendant du dialecte ; les contraintes liées au runtime proviennent des dialectes de Kysely et de leurs pilotes sous-jacents. Kysely 0.29 inclut `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (handles compatibles `better-sqlite3`) et `MssqlDialect` (`tedious` + `tarn`).

| Dialecte / pilote                  | Node.js ≥ 22          | Bun ≥ 1.0                          | Deno                                         |
| ---------------------------------- | --------------------- | ---------------------------------- | -------------------------------------------- |
| `PostgresDialect` + `pg`           | Testé dans ce dépôt   | Attendu comme fonctionnel          | Attendu comme fonctionnel via `npm:pg`       |
| `SqliteDialect` + `better-sqlite3` | Testé dans ce dépôt   | Attendu comme fonctionnel (Node-API) | Non recommandé (extension native)          |
| `MysqlDialect` + `mysql2`          | Testé dans ce dépôt   | Attendu comme fonctionnel          | Non couvert ici                              |
| `MssqlDialect` + `tedious`         | Pris en charge        | Non couvert ici                    | Non couvert ici                              |

:::tip

Sur Bun, privilégiez `better-sqlite3` pour SQLite — c'est le pilote utilisé par les propres suites de tests de ce dépôt, et Bun le charge comme un module Node-API standard. Le module intégré `bun:sqlite` de Bun nécessite un dialecte Kysely tiers que ce projet n'utilise ni ne teste ; si vous en adoptez un, validez-le vous-même par rapport à votre charge de travail.

:::

Sur Deno, évitez les extensions natives : choisissez une base de données réseau (PostgreSQL via `npm:pg` est la voie la plus simple) plutôt que SQLite.

## Amorçage par runtime {#per-runtime-bootstrap}

Le même code Kysera fonctionne partout ; seuls l'import du pilote et la configuration de la connexion diffèrent.

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (SQLite via better-sqlite3) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Exécutez avec `bun run app.ts` — aucune étape de build requise ; Bun exécute directement TypeScript.

### Deno (PostgreSQL via les spécificateurs npm:) {#deno-postgresql-via-npm-specifiers}

Faites pointer le fichier `.npmrc` de votre projet vers le [registre Omnitron](/fr/docs/getting-started#prerequisites) avant de résoudre les imports `npm:`. Commitez le fichier lockfile Deno obtenu.

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Pour les projets plus importants, déplacez les spécificateurs `npm:` dans la table `imports` de `deno.json` afin que les fichiers source utilisent des imports nus `kysely` / `@kysera/*` et restent portables entre runtimes.

Deux remarques concernant Deno :

- `getEnv` nécessite `--allow-env` ; sans ce drapeau, il renvoie `undefined` au lieu de lever une erreur.
- Deno exige le préfixe `node:` sur les imports de modules natifs. Les builds publiés de Kysera le garantissent déjà — une étape post-build restaure les préfixes supprimés par le bundler — de sorte que `@kysera/core/cursor-crypto` et `@kysera/rls` se chargent sans problème sous Deno.

## Voir aussi {#related}

- [Démarrage rapide](/fr/docs/getting-started)
- [Configuration multi-bases de données](/fr/docs/guides/multi-database) — configuration détaillée des connexions par dialecte
- [Exploitation en production](/fr/docs/guides/production) — vérifications d'état, résilience, arrêt
- [Dépannage](/fr/docs/guides/troubleshooting)
