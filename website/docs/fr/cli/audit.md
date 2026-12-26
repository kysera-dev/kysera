---
title: "audit"
description: "Journalisation d'audit et suivi de l'historique"
slug: "/fr/docs/cli/audit"
locale: "fr"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Commandes de journalisation d'audit et de suivi de l'historique pour consulter, gérer et analyser les journaux d'audit.

## Commandes {#commands}

| Commande  | Description                                              |
| --------- | -------------------------------------------------------- |
| `init`    | Générer une migration qui crée la table d'audit          |
| `logs`    | Interroger les journaux d'audit avec des filtres         |
| `history` | Afficher la chronologie de l'historique d'une entité     |
| `restore` | Restaurer une entité depuis le journal d'audit           |
| `stats`   | Statistiques des journaux d'audit                        |
| `cleanup` | Nettoyer les anciens journaux d'audit                    |
| `compare` | Comparer des versions d'une entité                       |
| `diff`    | Afficher les différences entre les versions              |

## init {#init}

Générer une migration qui crée la table des journaux d'audit — l'alternative gérée par schéma plutôt que de laisser [@kysera/audit](/fr/docs/plugins/audit) créer automatiquement la table lors de la première utilisation.

```bash
kysera audit init
```

### Options {#options}

| Option                | Description                                                          |
| --------------------- | -------------------------------------------------------------------- |
| `--table <name>`      | Nom de la table d'audit (par défaut : depuis la configuration ou `audit_logs`) |
| `--dialect-ddl`       | Émettre un DDL adapté au dialecte au lieu du schéma portable du plugin |
| `-d, --dir <path>`    | Répertoire des migrations (par défaut : depuis la configuration)     |
| `-c, --config <path>` | Chemin vers le fichier de configuration                              |

### DDL portable vs adapté au dialecte {#portable-vs-dialect-tuned-ddl}

Par défaut, la migration correspond au schéma **portable** que le plugin crée automatiquement : des colonnes `TEXT` partout, des charges utiles JSON stockées sous forme de texte sérialisé, et `changed_at` sous forme de chaîne ISO-8601. Cela fonctionne de manière identique sur PostgreSQL, MySQL et SQLite.

`--dialect-ddl` échange la portabilité contre une meilleure capacité d'interrogation sur le dialecte configuré :

| Dialecte   | Types adaptés                                           | Suppléments                                                   |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | Charges utiles `JSONB`, `TIMESTAMPTZ`, clé primaire `IDENTITY` | Index sur `(table_name, entity_id)` et `changed_at`     |
| MySQL      | Charges utiles `JSON`, `DATETIME(3)`, `AUTO_INCREMENT`  | Mêmes index                                                   |
| SQLite     | Types portables (`TEXT` est natif de toute façon)       | Mêmes index                                                   |

Le plugin écrit les mêmes valeurs dans les deux cas (les chaînes JSON et les horodatages ISO sont convertis par la base de données) — mais une migration adaptée à un dialecte est liée à ce dialecte. `--dialect-ddl` nécessite `database.dialect` dans votre configuration.

### Exemple {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

La commande respecte les options globales `--dry-run` (rapporte sans écrire) et `--json` (émet `{ file, table, mode, dialect }`, où `mode` vaut `"portable"` ou `"dialect"`). Elle refuse d'écraser un fichier de migration existant portant le même nom.

## logs {#logs}

Interroger les journaux d'audit avec des options de filtrage flexibles.

```bash
kysera audit logs [options]
```

### Options {#options-1}

| Option                   | Description                                                      |
| ------------------------ | ---------------------------------------------------------------- |
| `-t, --table <name>`     | Filtrer par nom de table                                         |
| `-u, --user <id>`        | Filtrer par ID utilisateur                                       |
| `-a, --action <type>`    | Filtrer par action : INSERT, UPDATE, DELETE                      |
| `-l, --limit <n>`        | Limiter le nombre de résultats (par défaut : 50)                 |
| `--since <datetime>`     | Afficher les journaux depuis la date/heure (ISO 8601)            |
| `--until <datetime>`     | Afficher les journaux jusqu'à la date/heure (ISO 8601)           |
| `-e, --entity-id <id>`   | Filtrer par ID d'entité                                          |
| `--json`                 | Sortie au format JSON                                            |
| `-v, --verbose`          | Afficher les informations détaillées, y compris les modifications |
| `-c, --config <path>`    | Chemin vers le fichier de configuration                          |
| `-s, --schema <name>`    | Nom du schéma PostgreSQL (par défaut : public)                   |

### Exemples {#examples}

```bash
# View recent audit logs
kysera audit logs

# Filter by table
kysera audit logs --table users

# Filter by action type
kysera audit logs --action UPDATE

# Filter by user
kysera audit logs --user "admin-123"

# Filter by time range
kysera audit logs --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by entity
kysera audit logs --table orders --entity-id "order-456"

# Verbose output with change details
kysera audit logs --table users --verbose

# Output as JSON
kysera audit logs --json
```

### Sortie {#output}

**Vue en tableau (par défaut) :**

| ID  | Date et heure      | Table  | Action | Entité  | Utilisateur | Modifications |
| --- | ------------------ | ------ | ------ | ------- | ----------- | ------------- |
| 123 | `2025-01-15 10:00` | users  | ~      | user-1  | admin       | 3             |
| 122 | `2025-01-15 09:45` | orders | +      | order-5 | system      | -             |

Symboles d'action :

- `+` INSERT (vert)
- `~` UPDATE (jaune)
- `-` DELETE (rouge)

**Vue détaillée (avec `--verbose`) :**

```
Audit Log #123
--------------------------------------------------
  Timestamp: 2025-01-15 10:00:00
  Table: users
  Action: UPDATE
  Entity ID: user-1
  User: admin

  Changes:
      email: "old@example.com" -> "new@example.com"
      name: "Old Name" -> "New Name"
      updated_at: 2025-01-14... -> 2025-01-15...
```

## history {#history}

Afficher la chronologie complète de l'historique pour une entité spécifique.

```bash
kysera audit history <table> <id> [options]
```

### Arguments {#arguments}

| Argument | Description     |
| -------- | --------------- |
| `table`  | Nom de la table |
| `id`     | ID de l'entité  |

### Options {#options-2}

| Option                | Description                                                       |
| --------------------- | ----------------------------------------------------------------- |
| `-l, --limit <n>`     | Limiter le nombre de résultats (par défaut : 20)                  |
| `--show-values`       | Afficher les valeurs modifiées                                    |
| `--json`              | Sortie au format JSON                                             |
| `--reverse`           | Afficher du plus ancien au plus récent (par défaut : plus récent d'abord) |
| `-c, --config <path>` | Chemin vers le fichier de configuration                           |
| `-s, --schema <name>` | Nom du schéma PostgreSQL (par défaut : public)                    |

### Exemples {#examples-1}

```bash
# View entity history
kysera audit history users user-123

# Show with change details
kysera audit history users user-123 --show-values

# Show more history
kysera audit history orders order-456 --limit 50

# Chronological order
kysera audit history users user-123 --reverse
```

### Sortie {#output-1}

```
Entity History: users #user-123

Current State
  {"id": "user-123", "email": "current@example.com", ...}

|- 2025-01-15 10:00:00 | UPDATE | admin
|   Audit #123
|   Changed fields:
|     email: "old@example.com" -> "current@example.com"
|
|- 2025-01-10 14:30:00 | UPDATE | system
|   Audit #120
|   Changed fields:
|     last_login: NULL -> 2025-01-10...
|
+- 2025-01-01 09:00:00 | INSERT | admin
    Audit #100
    Created with:
      id: "user-123"
      email: "original@example.com"
      ...

--------------------------------------------------
Summary:
  Total Changes: 3
  Time Span: 14 days, 1 hours
  Actions: INSERT (1), UPDATE (2)
  Top Users: admin (2), system (1)
```

## restore {#restore}

Restaurer une entité à un état antérieur depuis le journal d'audit.

```bash
kysera audit restore <audit-id> [options]
```

### Arguments {#arguments-1}

| Argument   | Description                                      |
| ---------- | ------------------------------------------------ |
| `audit-id` | ID du journal d'audit à partir duquel restaurer  |

### Options {#options-3}

| Option                | Description                                    |
| --------------------- | ---------------------------------------------- |
| `--dry-run`           | Prévisualiser la restauration sans l'exécuter  |
| `--force`             | Ignorer l'invite de confirmation               |
| `--json`              | Sortie au format JSON                          |
| `-c, --config <path>` | Chemin vers le fichier de configuration        |

### Exemples {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Sortie {#output-2}

```
Restoring from Audit Log #123

Table: users
Entity ID: user-123
Restore Point: 2025-01-15 10:00:00

Changes to apply:
  email: "current@example.com" -> "old@example.com"
  name: "Current Name" -> "Old Name"

? Proceed with restore? (y/N)
```

## stats {#stats}

Afficher les statistiques et les indicateurs des journaux d'audit.

```bash
kysera audit stats [options]
```

### Options {#options-4}

| Option                    | Description                                                |
| ------------------------- | ---------------------------------------------------------- |
| `-t, --table <name>`      | Filtrer les statistiques par nom de table                  |
| `-u, --user <id>`         | Filtrer les statistiques par ID utilisateur                |
| `-p, --period <duration>` | Période : 1h, 1d, 1w, 1m (par défaut : 1d)                 |
| `-f, --format <type>`     | Format de sortie : table, json, chart (par défaut : table) |
| `-c, --config <path>`     | Chemin vers le fichier de configuration                    |

### Exemples {#examples-3}

```bash
# Overall statistics for last day
kysera audit stats

# Statistics for last week
kysera audit stats --period 1w

# Statistics for specific table
kysera audit stats --table users

# Statistics for specific user
kysera audit stats --user "admin-123"

# Output as JSON
kysera audit stats --format json

# Statistics for last month as chart
kysera audit stats --period 1m --format chart
```

### Sortie {#output-3}

```
Audit Log Statistics
──────────────────────────────────────────────────

Time Range: 2025-01-01 to 2025-01-15

Total Entries: 15,432

By Action:
  INSERT: 5,234 (33.9%)
  UPDATE: 8,456 (54.8%)
  DELETE: 1,742 (11.3%)

By Table:
  orders:    8,234 (53.4%)
  users:     4,567 (29.6%)
  products:  2,631 (17.0%)

By User:
  system:    9,000 (58.3%)
  admin:     4,432 (28.7%)
  api-user:  2,000 (13.0%)

Peak Activity:
  Day: Monday (3,456 entries)
  Hour: 14:00-15:00 (1,234 entries)

Storage:
  Total Size: 45.2 MB
  Avg Entry Size: 2.9 KB
```

## cleanup {#cleanup}

Nettoyer les anciens journaux d'audit pour gérer l'espace de stockage.

```bash
kysera audit cleanup [options]
```

### Options {#options-5}

| Option                    | Description                                                    |
| ------------------------- | -------------------------------------------------------------- |
| `--older-than <duration>` | Supprimer les journaux plus anciens que la durée (30d, 3m, 1y) |
| `-t, --table <name>`      | Nettoyer une table spécifique uniquement                       |
| `--dry-run`               | Prévisualiser le nettoyage sans supprimer                      |
| `--force`                 | Ignorer l'invite de confirmation                               |
| `--batch-size <n>`        | Supprimer par lots (par défaut : 1000)                         |
| `-c, --config <path>`     | Chemin vers le fichier de configuration                        |

### Exemples {#examples-4}

```bash
# Preview cleanup of logs older than 90 days
kysera audit cleanup --older-than 90d --dry-run

# Clean logs older than 3 months
kysera audit cleanup --older-than 3m

# Clean specific table
kysera audit cleanup --table users --older-than 30d

# Force cleanup without confirmation
kysera audit cleanup --older-than 90d --force

# Cleanup in smaller batches
kysera audit cleanup --older-than 1y --batch-size 500
```

### Sortie {#output-4}

```
Audit Log Cleanup Preview
──────────────────────────────────────────────────

Criteria: Logs older than 90 days (before 2024-10-15)

Entries to delete:
  users:    2,345 entries
  orders:   5,678 entries
  products: 1,234 entries

  Total: 9,257 entries
  Storage freed: ~26.8 MB

? Proceed with cleanup? (y/N)
```

## compare {#compare}

Comparer deux versions d'une entité.

```bash
kysera audit compare <id1> <id2> [options]
```

### Arguments {#arguments-2}

| Argument | Description                  |
| -------- | ---------------------------- |
| `id1`    | Premier ID de journal d'audit |
| `id2`    | Second ID de journal d'audit  |

### Options {#options-6}

| Option                | Description                             |
| --------------------- | --------------------------------------- |
| `--json`              | Sortie au format JSON                   |
| `--show-values`       | Afficher les valeurs complètes des champs |
| `-c, --config <path>` | Chemin vers le fichier de configuration |

### Exemples {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Afficher les différences entre les versions d'une entité.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Arguments {#arguments-3}

| Argument | Description                                                           |
| -------- | --------------------------------------------------------------------- |
| `table`  | Nom de la table                                                       |
| `id`     | ID de l'entité                                                        |
| `from`   | ID de journal d'audit ou horodatage de départ (optionnel)             |
| `to`     | ID de journal d'audit ou horodatage de fin (optionnel, par défaut : actuel) |

### Options {#options-7}

| Option                | Description                             |
| --------------------- | --------------------------------------- |
| `--json`              | Sortie au format JSON                   |
| `-u, --unified`       | Afficher le format diff unifié          |
| `--no-color`          | Désactiver la sortie colorée            |
| `-c, --config <path>` | Chemin vers le fichier de configuration |

### Exemples {#examples-6}

```bash
# Diff from specific audit to current
kysera audit diff users user-123 100

# Diff between two versions
kysera audit diff users user-123 100 123

# Unified diff format
kysera audit diff users user-123 100 --unified

# Output as JSON
kysera audit diff users user-123 100 123 --json
```

## Prérequis {#requirements}

Les commandes de requête (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) fonctionnent avec la table dans laquelle `@kysera/audit` écrit — colonnes `operation`, `changed_by` et `changed_at`, avec des charges utiles JSON stockées sous forme de texte — sur **PostgreSQL, MySQL et SQLite** (l'existence est vérifiée via l'introspection de la base de données, et non `information_schema`). Le nom de la table suit `plugins.audit.auditTable` dans votre configuration (par défaut `audit_logs`). Si la table est manquante, une brève indication de configuration s'affichera au lieu d'une erreur.

Pour configurer la table, générez et exécutez la migration :

```bash
kysera audit init
kysera migrate up
```

:::note{title="Tables d'audit des versions de Kysera antérieures à 0.9"}
Les très anciennes tables d'audit utilisaient les colonnes `action`, `user_id` et `created_at`. Les commandes de requête utilisent désormais le schéma actuel du plugin (`operation` / `changed_by` / `changed_at`) ; sur une table héritée antérieure à la 0.9, elles échoueront avec des erreurs de colonne inconnue. Migrez ces tables en renommant les colonnes (par ex. `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, et de même `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Voir aussi {#see-also}

- [@kysera/audit](/fr/docs/plugins/audit) - Configuration du plugin d'audit
- [Commandes d'historique](/fr/docs/cli/query) - Requête par horodatage
- [Commandes de débogage](/fr/docs/cli/debug) - Analyse des erreurs
