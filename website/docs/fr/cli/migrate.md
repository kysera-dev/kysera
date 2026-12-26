---
title: "migrate"
description: "Commandes de migration de base de données"
slug: "/fr/docs/cli/migrate"
locale: "fr"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

Gestion des migrations de base de données. C'est le groupe de commandes que vous utiliserez au quotidien : créer un fichier de migration, l'appliquer, vérifier l'état de la base de données et — en cas de problème — revenir en arrière, adopter un schéma existant ou vérifier l'intégrité. Il repose directement sur le moteur d'exécution [@kysera/migrations](/fr/docs/api/migrations), de sorte qu'une application utilisant la bibliothèque et la CLI partagent le même comportement et la même table de suivi.

## Référence rapide {#quick-reference}

| Commande   | Description                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------- |
| `create`   | Créer un nouveau fichier de migration                                                              |
| `up`       | Exécuter les migrations en attente                                                                 |
| `down`     | Annuler des migrations (par défaut : la plus récente)                                              |
| `status`   | Afficher les migrations exécutées par rapport à celles en attente                                  |
| `list`     | Lister toutes les migrations                                                                       |
| `baseline` | Marquer des migrations comme exécutées sans les lancer                                             |
| `verify`   | Vérifier que les migrations exécutées correspondent aux fichiers sur disque (dérive de somme de contrôle) |
| `reset`    | Annuler toutes les migrations (dangereux !)                                                        |
| `fresh`    | Supprimer toutes les tables et réexécuter les migrations (dangereux !)                             |

## Suivi et verrouillage des exécutions {#how-runs-are-tracked-and-locked}

- **Table de suivi** — les migrations exécutées sont enregistrées dans la table `migrations` (configurable via `migrations.tableName`) : `name` comme clé primaire, `executed_at`, ainsi qu'une colonne nullable `checksum` maintenue par la CLI pour `verify`. Le schéma est compatible avec les tables créées directement par `@kysera/migrations` (la colonne checksum est ajoutée sur place) et avec les tables des versions précédentes de la CLI (leurs colonnes supplémentaires continuent d'être renseignées).
- **Verrous consultatifs** — sur PostgreSQL et MySQL, les exécutions concurrentes sont sérialisées via un verrou consultatif de base de données (SQLite est mono-rédacteur par nature). Une seconde commande `kysera migrate up` attend jusqu'à `migrations.lockTimeout` (10 s par défaut), puis échoue avec le code d'erreur `MIGRATION_LOCKED` — elle ne s'exécute jamais de manière entrelacée. Désactivez-le avec `migrations.lockTable: false` (non sécurisé).
- **Journalisation atomique** — chaque migration s'exécute dans une transaction *en même temps que* son écriture dans la table de suivi, afin qu'un plantage en cours d'exécution ne puisse pas laisser une migration appliquée mais non enregistrée.
- **Lectures en lecture seule** — `status`, `list`, `verify` et chaque `--dry-run` n'effectuent aucune écriture ; ils ne créent même pas la table de suivi.

## Fichiers de migration {#migration-files}

Les fichiers résident dans `migrations.directory` (`./migrations` par défaut) et sont nommés `YYYYMMDDHHMMSS_name.ts` — ils sont exécutés dans l'ordre des noms de fichiers, et les extensions `.ts`, `.js` et `.mjs` sont toutes découvertes. Chaque migration doit exporter à la fois `up` et `down` :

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

Les migrations TypeScript sont importées directement — aucune étape de build n'est nécessaire. Cela repose sur le type stripping de Node (la CLI requiert Node >= 22.18, où cette fonctionnalité est disponible ; Bun fonctionne également), veillez donc à limiter vos migrations à une syntaxe TypeScript effaçable : les annotations de type sont acceptées, contrairement aux enums et aux namespaces. Deux fichiers portant le même nom de base (par exemple, des copies `.ts` et `.js`) constituent une erreur.

## create {#create}

Crée un nouveau fichier de migration. Le préfixe d'horodatage est généré automatiquement.

```bash
kysera migrate create add_users_table
```

**Options :**

| Option                  | Description                                                             |
| ----------------------- | ----------------------------------------------------------------------- |
| `-d, --dir <path>`      | Répertoire des migrations (par défaut : `./migrations`)                 |
| `--directory <path>`    | Alias pour `--dir`                                                      |
| `-t, --template <type>` | Modèle de migration (par défaut : `default`)                            |
| `--ts` / `--no-ts`      | Générer du TypeScript (par défaut) ou du JavaScript                     |
| `--table <name>`        | Nom de la table pour les modèles basés sur une table                    |
| `--columns <list>`      | Définitions de colonnes séparées par des virgules (`name:type:nullable:default`) |
| `--json`                | Afficher `{ name, filename, path, template, timestamp }` au format JSON |

:::note
`migrate create` accepte `--dir` ou `--directory`. Une option `--dir` explicite l'emporte lorsque les deux sont définies. Cette commande ignore le paramètre `migrations.directory`. Toutes les autres commandes migrate respectent la configuration.
:::

**Modèles :** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. Les modèles `alter-table`, `add-columns`, `drop-columns` et `add-foreign-key` requièrent `--table` ; `create-table` déduit le nom de la table à partir du nom de la migration (`add_posts` → `posts`) lorsque `--table` est omis.

Pour `seed-data`, spécifiez `--table` et renseignez les lignes dans `up`. La fonction `down` générée lève une erreur tant que vous n'avez pas remplacé sa garde par une annulation ciblant exactement ces lignes. Enregistrez des identifiants stables et testez les deux sens dans une base de données isolée avant d'appliquer la migration.

**Exemples :**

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

Exécute les migrations en attente, de la plus ancienne à la plus récente.

```bash
kysera migrate up
```

**Options :**

| Option                 | Description                                                       |
| ---------------------- | ----------------------------------------------------------------- |
| `-t, --to <migration>` | Migrer jusqu'à une migration spécifique (incluse)                 |
| `--steps <number>`     | Nombre de migrations à exécuter                                   |
| `--count <number>`     | Alias pour `--steps`                                              |
| `--dry-run`            | Afficher le plan d'exécution sans toucher à la base de données    |
| `-v, --verbose`        | Afficher une sortie détaillée                                     |
| `-c, --config <path>`  | Chemin vers le fichier de configuration                           |
| `--json`               | Afficher les résultats au format JSON                             |
| `-s, --schema <name>`  | Nom du schéma PostgreSQL (par défaut : `public`)                  |

**Exemples :**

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

La progression s'affiche sur stderr, à raison d'une ligne par migration :

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**Formats JSON** — une exécution réelle émet `{ executed, count, duration, dryRun: false }` ; une simulation émet le plan :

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

Si une migration échoue, l'exécution s'arrête là (les migrations déjà appliquées le restent — chacune s'exécute dans sa propre transaction) et l'erreur indique exactement quelles migrations ont été appliquées avant l'échec, lesquelles restent à appliquer, ainsi que le chemin du fichier en échec.

:::note{title="up --force a disparu"}
Les anciennes versions de la CLI proposaient un indicateur `up --force` ; le moteur reconstruit ne dispose d'aucun mode forcé pour `up` — corrigez la migration en échec et relancez l'exécution.
:::

## down {#down}

Annule des migrations, de la plus récente à la plus ancienne. **Par défaut, seule la migration la plus récemment appliquée est annulée.**

```bash
kysera migrate down
```

**Options :**

| Option                 | Description                                                       |
| ---------------------- | ----------------------------------------------------------------- |
| `--steps <number>`     | Nombre de migrations à annuler                                    |
| `--count <number>`     | Alias pour `--steps`                                              |
| `-t, --to <migration>` | Annuler tout ce qui se trouve *après* la migration indiquée       |
| `--all`                | Annuler toutes les migrations                                     |
| `--dry-run`            | Afficher le plan d'annulation sans toucher à la base de données   |
| `-v, --verbose`        | Afficher une sortie détaillée                                     |
| `-c, --config <path>`  | Chemin vers le fichier de configuration                           |
| `--force`              | Ignorer la demande de confirmation (utilisé par `--all`)          |
| `--json`               | Afficher les résultats au format JSON                             |
| `-s, --schema <name>`  | Nom du schéma PostgreSQL (par défaut : `public`)                  |

**Exemples :**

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

**Formats JSON** — `{ rolledBack, count, duration, dryRun: false }` pour une exécution réelle ; une simulation a le même format `{ dryRun: true, count, plan, table, dialect }` que `up --dry-run --json`.

:::warning{title="Sémantique d'annulation"}
- `down` sans option annule exactement **une** migration — et le fait sans demande de confirmation. Utilisez d'abord `--dry-run` si vous n'êtes pas sûr de la dernière migration appliquée.
- `--to <name>` annule tout ce qui a été exécuté *après* `<name>`, en laissant `<name>` appliquée.
- `--all` est protégé : il demande une confirmation sur un TTY et **échoue** en CI/tubes/mode JSON à moins que `--force` ne soit fourni — les opérations destructrices ne s'exécutent jamais automatiquement.
- Si le fichier d'une migration enregistrée a été supprimé, `down` refuse de continuer (`FILE_NOT_FOUND`) plutôt que de l'ignorer silencieusement et de désynchroniser le schéma et le suivi. Restaurez le fichier ou adoptez l'état actuel avec `baseline`.
:::

## status {#status}

Affiche les migrations exécutées par rapport à celles en attente. En lecture seule.

```bash
kysera migrate status
```

**Options :**

| Option                | Description                                                        |
| --------------------- | ------------------------------------------------------------------ |
| `--json`              | Afficher au format JSON                                            |
| `-v, --verbose`       | Afficher les détails du dialecte, du schéma, du répertoire et de la table |
| `-c, --config <path>` | Chemin vers le fichier de configuration                            |
| `-s, --schema <name>` | Nom du schéma PostgreSQL (par défaut : `public`)                   |

La sortie texte liste les migrations exécutées (avec leurs horodatages, en signalant celles dont le fichier a disparu) et celles en attente. Le format JSON est stable pour les consommateurs en CI :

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

Avec `--verbose --json`, un objet `database` est ajouté (dialecte, schéma, connexion) — les identifiants dans la chaîne de connexion sont toujours masqués.

## list {#list}

Liste les migrations, éventuellement filtrées. En lecture seule ; fonctionne sans base de données accessible lorsque le répertoire des migrations n'existe pas encore (émet `[]`).

```bash
kysera migrate list
```

**Options :**

| Option                | Description                                       |
| --------------------- | ------------------------------------------------- |
| `--pending`           | Afficher uniquement les migrations en attente     |
| `--executed`          | Afficher uniquement les migrations exécutées      |
| `--json`              | Afficher au format JSON                           |
| `-c, --config <path>` | Chemin vers le fichier de configuration           |
| `-s, --schema <name>` | Nom du schéma PostgreSQL (par défaut : `public`)  |

`list --json` renvoie un **tableau** plat — une entrée par migration :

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

Marque des migrations comme exécutées **sans les exécuter** — pour adopter un schéma qui existe déjà (créé manuellement, par un autre outil ou par une restauration de base de données).

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**Options :**

| Option                | Description                                       |
| --------------------- | ------------------------------------------------- |
| `--all`               | Appliquer `baseline` à toutes les migrations en attente |
| `-v, --verbose`       | Afficher une sortie détaillée                     |
| `-c, --config <path>` | Chemin vers le fichier de configuration           |
| `--json`              | Afficher les résultats au format JSON             |
| `-s, --schema <name>` | Nom du schéma PostgreSQL (par défaut : `public`)  |

Les noms déjà exécutés sont ignorés (signalés sans générer d'erreur) ; les noms inconnus échouent en affichant la liste des migrations disponibles. Format JSON : `{ marked, skipped, count, table, dialect }`.

**Flux typique — adopter une base de données existante :**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

Compare les migrations exécutées avec les fichiers sur le disque à l'aide des sommes de contrôle SHA-256 enregistrées au moment de l'exécution. C'est votre garde-fou contre les réécritures d'historique : une migration modifiée *après* son exécution signifie que le fichier ne décrit plus ce que la base de données a réellement subi.

```bash
kysera migrate verify
```

**Options :**

| Option                | Description                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `--update`            | Enregistrer les sommes de contrôle actuelles des fichiers pour les enregistrements exécutés qui n'en ont pas      |
| `-v, --verbose`       | Afficher une sortie détaillée                                                                                     |
| `-c, --config <path>` | Chemin vers le fichier de configuration                                                                           |
| `--json`              | Afficher les résultats au format JSON                                                                             |
| `-s, --schema <name>` | Nom du schéma PostgreSQL (par défaut : `public`)                                                                  |

Trois types de résultats :

| Type               | Signification                                                                                             | Fait échouer la vérification |
| ------------------ | --------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `modified`         | Le contenu du fichier diffère de la somme de contrôle enregistrée à l'exécution                           | Oui                          |
| `missing_file`     | Le fichier d'une migration exécutée est manquant                                                          | Oui                          |
| `unknown_checksum` | L'enregistrement est antérieur aux sommes de contrôle (ancienne version de la CLI, ou écrit par la bibliothèque) | Non (avertissement uniquement) |

En cas de dérive, la commande se termine avec le code de sortie `1` et le code d'erreur `MIGRATION_DRIFT`. Les enregistrements sans somme de contrôle peuvent adopter les empreintes actuelles des fichiers via `--update` (les sommes de contrôle existantes qui ne correspondent pas ne sont jamais écrasées).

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

Annule **toutes** les migrations. Permet éventuellement de les réexécuter et de relancer les seeds par la suite.

```bash
kysera migrate reset --force
```

**Options :**

| Option                | Description                                      |
| --------------------- | ------------------------------------------------ |
| `--force`             | Ignorer l'invite de confirmation                 |
| `--run`               | Réexécuter les migrations après la réinitialisation |
| `--seed`              | Exécuter les seeds après la réinitialisation     |
| `-c, --config <path>` | Chemin vers le fichier de configuration          |
| `-v, --verbose`       | Afficher une sortie détaillée                    |
| `--json`              | Afficher les résultats au format JSON            |
| `-s, --schema <name>` | Nom du schéma PostgreSQL (par défaut : `public`) |

## fresh {#fresh}

Supprime **toutes les tables** du schéma (pas uniquement celles issues des migrations), puis exécute chaque migration depuis zéro.

```bash
kysera migrate fresh --force
```

**Options :**

| Option                | Description                                      |
| --------------------- | ------------------------------------------------ |
| `--seed`              | Exécuter les seeds après la migration            |
| `--force`             | Ignorer l'invite de confirmation                 |
| `-c, --config <path>` | Chemin vers le fichier de configuration          |
| `-v, --verbose`       | Afficher une sortie détaillée                    |
| `--json`              | Afficher les résultats au format JSON            |
| `-s, --schema <name>` | Nom du schéma PostgreSQL (par défaut : `public`) |

:::danger{title="reset et fresh détruisent les données"}
`reset` exécute chaque `down()` dans l'ordre inverse ; `fresh` supprime toutes les tables du schéma cible (CASCADE sur PostgreSQL), y compris celles qu'aucune migration n'a créées. Les deux commandes demandent une confirmation sur un TTY et **échouent sans `--force`** en mode non interactif. Effectuez d'abord une sauvegarde (`kysera db dump -o backup.sql`).
:::

## Recettes CI {#ci-recipes}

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

Les tâches de déploiement concurrentes sont sûres sur PostgreSQL/MySQL : le verrou consultatif met le second exécuteur en attente, puis le fait échouer avec `MIGRATION_LOCKED` (également présent sous `error.code` en mode `--json` sur stderr) si le premier est toujours en cours après `migrations.lockTimeout`.

## Schémas multi-tenant {#multi-tenant-schemas}

Chaque sous-commande accepte `-s, --schema <name>` pour agir sur un schéma PostgreSQL autre que `public` — chaque schéma dispose de sa propre table de suivi. Ordre de priorité : option `--schema` > `migrations.schema` > `database.schema` > `public`. Consultez [schema](/fr/docs/cli/schema) pour provisionner des schémas par tenant.

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## Voir aussi {#see-also}

- [@kysera/migrations](/fr/docs/api/migrations) — l'exécuteur de la bibliothèque sur lequel repose la CLI
- [db](/fr/docs/cli/db) — sauvegarde/restauration autour des opérations destructrices
- [doctor](/fr/docs/cli/doctor) — inclut une vérification de l'état des migrations
- [Configuration](/fr/docs/cli/configuration) — paramètres `migrations.*`
