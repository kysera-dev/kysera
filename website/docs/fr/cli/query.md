---
title: "query"
description: "Utilitaires et outils de requêtage de base de données"
slug: "/fr/docs/cli/query"
locale: "fr"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Utilitaires de requêtage de base de données pour les requêtes basées sur les horodatages, les enregistrements supprimés logiquement et l'analyse des requêtes.

## Commandes {#commands}

| Commande       | Description                                            |
| -------------- | ------------------------------------------------------ |
| `by-timestamp` | Interroger les enregistrements par plages d'horodatage |
| `soft-deleted` | Gérer les enregistrements supprimés logiquement        |
| `analyze`      | Analyser les performances des requêtes                 |
| `explain`      | Afficher le plan d'exécution des requêtes              |

## by-timestamp {#by-timestamp}

Interroge les enregistrements par horodatage avec des plages de dates flexibles.

```bash
kysera query by-timestamp [options]
```

### Options {#options}

| Option                | Description                                                    |
| --------------------- | -------------------------------------------------------------- |
| `-t, --table <name>`  | Nom de la table à interroger (obligatoire)                     |
| `-c, --column <name>` | Nom de la colonne d'horodatage (par défaut : created_at)       |
| `--from <date>`       | Date de début (format ISO)                                     |
| `--to <date>`         | Date de fin (format ISO)                                       |
| `--last <duration>`   | N dernières heures/jours/semaines/mois (ex. : 24h, 7d, 2w, 1m) |
| `--order <dir>`       | Ordre de tri : asc ou desc (par défaut : desc)                 |
| `-l, --limit <n>`     | Limiter le nombre de résultats (par défaut : 100)              |
| `--json`              | Sortie au format JSON                                          |
| `--config <path>`     | Chemin vers le fichier de configuration                        |

### Format de durée {#duration-format}

L'option `--last` accepte les formats suivants :

- `Nh` - N dernières heures (ex. : `24h`)
- `Nd` - N derniers jours (ex. : `7d`)
- `Nw` - N dernières semaines (ex. : `2w`)
- `Nm` - N derniers mois (ex. : `1m`)

### Exemples {#examples}

```bash
# Query users created in the last 24 hours
kysera query by-timestamp --table users --last 24h

# Query orders from last 7 days
kysera query by-timestamp --table orders --last 7d

# Query with specific date range
kysera query by-timestamp --table posts \
  --from "2025-01-01" \
  --to "2025-01-31"

# Query by updated_at column
kysera query by-timestamp --table products \
  --column updated_at \
  --last 1w

# Query oldest first
kysera query by-timestamp --table logs --last 24h --order asc

# Output as JSON
kysera query by-timestamp --table events --last 1h --json
```

### Sortie {#output}

Les résultats s'affichent dans un tableau formaté montrant toutes les colonnes de la table interrogée. Les valeurs NULL apparaissent en gris et les dates sont formatées sous forme de chaînes ISO.

## soft-deleted {#soft-deleted}

Gère les enregistrements supprimés logiquement dans les tables utilisant le plugin @kysera/soft-delete.

```bash
kysera query soft-deleted [options]
```

### Options {#options-1}

| Option                | Description                                                             |
| --------------------- | ----------------------------------------------------------------------- |
| `-t, --table <name>`  | Nom de la table à interroger (obligatoire)                              |
| `-c, --column <name>` | Nom de la colonne de suppression logique (par défaut : deleted_at)      |
| `-r, --restore <id>`  | Restaurer un enregistrement supprimé logiquement par son ID             |
| `--purge`             | Supprimer définitivement tous les enregistrements supprimés logiquement |
| `--force`             | Ignorer la confirmation pour la purge                                   |
| `-l, --limit <n>`     | Limiter le nombre de résultats (par défaut : 100)                       |
| `--json`              | Sortie au format JSON                                                   |
| `--config <path>`     | Chemin vers le fichier de configuration                                 |
| `-s, --schema <name>` | Nom du schéma PostgreSQL (par défaut : public)                          |

### Exemples {#examples-1}

```bash
# List soft-deleted users
kysera query soft-deleted -t users

# List soft-deleted records with custom column
kysera query soft-deleted -t users -c deleted_at

# Restore a specific record
kysera query soft-deleted -t users --restore 123

# Purge all soft-deleted records (with confirmation)
kysera query soft-deleted -t users --purge

# Purge without confirmation
kysera query soft-deleted -t users --purge --force
```

## analyze {#analyze}

Analyse les performances des requêtes et identifie les pistes d'optimisation.

```bash
kysera query analyze [options]
```

La requête est transmise via `-q/--query` ou lue depuis un fichier avec `-f/--file` — il n'y a pas d'argument positionnel.

### Options {#options-2}

| Option                  | Description                                                         |
| ----------------------- | ------------------------------------------------------------------- |
| `-q, --query <sql>`     | Requête SQL à analyser                                              |
| `-f, --file <path>`     | Lire la requête depuis un fichier                                   |
| `--format <type>`       | Format de sortie : simple, detailed, json (par défaut : simple)     |
| `-i, --show-indexes`    | Afficher les informations d'utilisation des index                   |
| `-s, --show-statistics` | Afficher les statistiques de la table                               |
| `--suggestions`         | Afficher les suggestions d'optimisation (par défaut : true)         |
| `-b, --benchmark <n>`   | Exécuter un benchmark de la requête N fois (par défaut : 1)         |
| `--json`                | Sortie des résultats au format JSON (identique à `--format json`)   |
| `-c, --config <path>`   | Chemin vers le fichier de configuration                             |

### Exemples {#examples-2}

```bash
# Analyze a SELECT query
kysera query analyze -q "SELECT * FROM users WHERE status = 'active'"

# Analyze a query stored in a file
kysera query analyze -f ./queries/dashboard.sql

# Detailed report with index usage and statistics
kysera query analyze -q "SELECT * FROM orders" --format detailed -i -s

# Benchmark the query 10 times
kysera query analyze -q "SELECT * FROM users" -b 10

# Machine-readable output
kysera query analyze -q "SELECT * FROM users" --format json
```

### Sortie {#output-1}

L'analyse inclut :

- Détection du type de requête
- Références aux tables
- Recommandations d'utilisation des index
- Problèmes de performance potentiels
- Suggestions d'optimisation

## explain {#explain}

Affiche le plan d'exécution de la requête fourni par la base de données.

```bash
kysera query explain [options]
```

Comme pour `analyze`, la requête provient de `-q/--query` ou `-f/--file` — il n'y a pas d'argument positionnel.

### Options {#options-3}

| Option                | Description                                                        |
| --------------------- | ------------------------------------------------------------------ |
| `-q, --query <sql>`   | Requête SQL à expliquer                                            |
| `-f, --file <path>`   | Lire la requête depuis un fichier                                  |
| `-a, --analyze`       | Exécuter la requête et afficher les temps réels (EXPLAIN ANALYZE)  |
| `-v, --verbose`       | Afficher une sortie détaillée                                      |
| `--format <type>`     | Format de sortie : text, json, tree, yaml (par défaut : text)      |
| `--buffers`           | Afficher l'utilisation des tampons (PostgreSQL)                    |
| `--costs`             | Afficher les estimations de coût (par défaut : true)               |
| `--timing`            | Afficher les informations de chronométrage (par défaut : true)     |
| `--summary`           | Afficher un résumé à la fin (par défaut : true)                    |
| `--json`              | Sortie des résultats au format JSON (identique à `--format json`)  |
| `-c, --config <path>` | Chemin vers le fichier de configuration                            |
| `-s, --schema <name>` | Nom du schéma PostgreSQL (par défaut : public)                     |

### Exemples {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Plans spécifiques à chaque base de données {#database-specific-plans}

**PostgreSQL :**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL :**

```
EXPLAIN <query>
```

**SQLite :**

```
EXPLAIN QUERY PLAN <query>
```

## Cas d'utilisation {#use-cases}

### Audit de l'activité récente {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Gestion des suppressions logiques {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Diagnostic des performances {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Configuration {#configuration}

Les commandes query utilisent la configuration de base de données issue de `kysera.config.ts` :

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Voir aussi {#see-also}

- [Commandes debug](/fr/docs/cli/debug) - Débogage et profilage de requêtes
- [@kysera/soft-delete](/fr/docs/plugins/soft-delete) - Plugin de suppression logique
- [Guide de pagination](/fr/docs/guides/pagination) - Pagination par curseur et par offset
