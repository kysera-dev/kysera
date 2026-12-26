---
title: "debug"
description: "Outils de débogage et d'analyse des performances"
slug: "/fr/docs/cli/debug"
locale: "fr"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Outils de débogage et d'analyse des performances pour les requêtes SQL et les opérations sur la base de données.

:::warning{title="Passez les requêtes avec --query, et non -q"}
L'option courte `-q` est consommée par l'option globale de mode silencieux, donc `kysera debug profile -q "SELECT 1"` échoue avec « too many arguments ». Utilisez toujours la forme longue `--query` (comme dans les exemples ci-dessous).
:::

## Commandes {#commands}

| Commande          | Description                                               |
| ----------------- | --------------------------------------------------------- |
| `sql`             | Surveillance et débogage des requêtes SQL en temps réel   |
| `profile`         | Profilage des requêtes et analyse des performances        |
| `errors`          | Analyse des erreurs et diagnostics                        |
| `circuit-breaker` | État et gestion du disjoncteur (circuit breaker)          |
| `analyzer`        | Analyseur de motifs de requêtes                           |

## sql {#sql}

Surveillance et débogage des requêtes SQL en temps réel.

```bash
kysera debug sql [options]
```

### Options {#options}

| Option                      | Description                                                      |
| --------------------------- | ---------------------------------------------------------------- |
| `-w, --watch`               | Mode surveillance - surveiller les requêtes en temps réel        |
| `-f, --filter <pattern>`    | Filtrer les requêtes par motif (expression régulière)            |
| `-h, --highlight <keyword>` | Mettre en surbrillance des mots-clés spécifiques                 |
| `--show-params`             | Afficher les paramètres de requête                               |
| `--show-duration`           | Afficher le temps d'exécution des requêtes                       |
| `-l, --limit <n>`           | Limiter le nombre de requêtes à afficher (par défaut : 50)       |
| `-c, --config <path>`       | Chemin vers le fichier de configuration                          |

### Exemples {#examples}

```bash
# Watch queries in real-time
kysera debug sql --watch

# Watch with duration display
kysera debug sql --watch --show-duration

# Filter queries by pattern
kysera debug sql --watch --filter "SELECT.*users"

# Highlight specific keywords
kysera debug sql --watch --highlight "JOIN"

# Show query parameters
kysera debug sql --watch --show-params

# Analyze recent queries from logs
kysera debug sql --limit 100
```

### Sortie {#output}

En mode surveillance, chaque requête est affichée avec :

- Horodatage
- Identifiant de requête et statut (✓ succès / ✗ erreur)
- Durée (si `--show-duration`)
- Nombre de lignes
- SQL avec coloration syntaxique
- Paramètres (si `--show-params`)

La commande fournit également des statistiques récapitulatives :

- Principaux motifs de requêtes par fréquence
- Requêtes lentes (>1s)
- Requêtes échouées avec erreurs
- Taux de réussite, durée moyenne, durée P95

## profile {#profile}

Profilage des requêtes et analyse des performances avec des métriques statistiques.

```bash
kysera debug profile [options]
```

### Options {#options-1}

| Option                   | Description                                           |
| ------------------------ | ----------------------------------------------------- |
| `-q, --query <sql>`      | Requête SQL à profiler                                |
| `-t, --table <name>`     | Profiler les requêtes sur une table spécifique        |
| `-o, --operation <type>` | Type d'opération : select, insert, update, delete     |
| `-i, --iterations <n>`   | Nombre d'itérations (par défaut : 100)                |
| `-w, --warmup <n>`       | Nombre d'exécutions de préchauffage (par défaut : 10) |
| `--show-plan`            | Afficher le plan d'exécution de la requête            |
| `--compare <query>`      | Comparer avec une autre requête                       |
| `--json`                 | Sortie au format JSON                                 |
| `-c, --config <path>`    | Chemin vers le fichier de configuration                 |

### Exemples {#examples-1}

```bash
# Profile a specific query
kysera debug profile --query "SELECT * FROM users WHERE status = 'active'"

# Profile table operations
kysera debug profile --table users --operation select

# Profile with execution plan
kysera debug profile --query "SELECT * FROM orders" --show-plan

# Compare two queries
kysera debug profile \
  --query "SELECT * FROM users WHERE id = 1" \
  --compare "SELECT * FROM users WHERE email = 'test@example.com'"

# Custom iterations
kysera debug profile --query "SELECT 1" --iterations 1000 --warmup 50
```

### Sortie {#output-1}

Les résultats du profilage incluent :

**Métriques de performance :**

- Durée moyenne
- Durée minimale/maximale
- Percentiles P50 (médiane), P95, P99
- Écart type

**Distribution des temps de réponse :**

- Histogramme montrant la distribution des temps

**Plan d'exécution** (avec `--show-plan`) :

- PostgreSQL : sortie EXPLAIN ANALYZE
- MySQL : sortie EXPLAIN
- SQLite : sortie EXPLAIN QUERY PLAN

**Analyse :**

- Évaluation des performances (Excellent/Bon/Moyen/Faible)
- Évaluation de la cohérence basée sur l'écart type

## errors {#errors}

Analyse des erreurs et diagnostics.

```bash
kysera debug errors [options]
```

### Options {#options-2}

| Option                   | Description                                                           |
| ------------------------ | --------------------------------------------------------------------- |
| `-s, --since <datetime>` | Afficher les erreurs depuis la date/heure (ISO 8601)                  |
| `--until <datetime>`     | Afficher les erreurs jusqu'à la date/heure (ISO 8601)                 |
| `-l, --limit <n>`        | Limiter le nombre de résultats (par défaut : 100)                     |
| `-p, --pattern <regex>`  | Filtrer les erreurs par motif                                         |
| `-g, --group-by <field>` | Regrouper par : error, table, operation, user (par défaut : error)    |
| `--show-queries`         | Afficher les requêtes en échec                                        |
| `--json`                 | Sortie au format JSON                                                 |
| `-c, --config <path>`    | Chemin vers le fichier de configuration                                 |

### Exemples {#examples-2}

```bash
# Show recent errors
kysera debug errors

# Show errors in a time window
kysera debug errors --since "2025-01-01T00:00:00" --until "2025-01-31T23:59:59"

# Filter by pattern and show the failing queries
kysera debug errors --pattern "unique" --show-queries

# Group errors by table
kysera debug errors --group-by table
```

## circuit-breaker {#circuit-breaker}

État et gestion du disjoncteur (circuit breaker).

```bash
kysera debug circuit-breaker [options]
```

### Options {#options-3}

| Option                 | Description                                                        |
| ---------------------- | ------------------------------------------------------------------ |
| `-a, --action <type>`  | Action : status, reset, open, close (par défaut : status)          |
| `-s, --service <name>` | Nom du service : database, cache, api                              |
| `-w, --watch`          | Mode surveillance - surveiller en temps réel                       |
| `--force`              | Confirmer la réinitialisation sans demande de confirmation         |
| `--json`               | Sortie au format JSON                                              |
| `-c, --config <path>`  | Chemin vers le fichier de configuration                            |

### Exemples {#examples-3}

```bash
# Check circuit breaker status
kysera debug circuit-breaker --action status

# Check specific service
kysera debug circuit-breaker --service database

# Reset circuit breaker
kysera debug circuit-breaker --action reset

# Manually open circuit breaker
kysera debug circuit-breaker --action open --service database

# Close circuit breaker
kysera debug circuit-breaker --action close --service database

# Watch mode - real-time monitoring
kysera debug circuit-breaker --watch

# Configure threshold and timeout
kysera debug circuit-breaker --threshold 10 --timeout 60000
```

### États du disjoncteur {#circuit-breaker-states}

| État        | Description                                                             |
| ----------- | ----------------------------------------------------------------------- |
| `CLOSED`    | Fonctionnement normal, les requêtes passent                             |
| `OPEN`      | Le circuit est ouvert, les requêtes échouent immédiatement (fail fast)  |
| `HALF_OPEN` | Test pour vérifier si le service est rétabli                            |

La réinitialisation nécessite explicitement `--force` en mode non interactif ou JSON. Les lectures et
écritures utilisent la même base de données `--config` ; seuls les services sélectionnés sont modifiés.
Le succès est signalé une fois la persistance terminée. Un état manquant est signalé comme
une observation vide, et les erreurs de connexion ou d'écriture font échouer la commande plutôt
que de fabriquer des valeurs saines par défaut.

`--watch` est une vue interactive de l'état. Elle relit la base de données sélectionnée une
seconde après chaque actualisation terminée, de sorte que les requêtes ne se chevauchent jamais et qu'une lecture lente ou
échouée ne puisse pas être affichée comme un instantané sain et récent. Ctrl+C ou SIGTERM
arrête la vue une fois toute lecture en cours nettoyée. L'automatisation JSON utilise
des instantanés `--json` individuels ; combiner JSON ou une mutation avec `--watch` est
rejeté avant la connexion. Les seuils d'erreur et les intervalles de nouvelle tentative sont observés
à partir de l'état d'exécution persisté ; cette commande ne les configure pas.

## analyzer {#analyzer}

Analyseur de requêtes permettant d'identifier les opportunités d'optimisation, l'utilisation des index et les indicateurs de performance.

```bash
kysera debug analyzer [options]
```

### Options {#options-4}

| Option                | Description                                                       |
| --------------------- | ----------------------------------------------------------------- |
| `-q, --query <sql>`   | Requête SQL à analyser                                            |
| `-t, --table <name>`  | Analyser les requêtes pour une table spécifique                   |
| `-e, --explain`       | Afficher le plan d'exécution                                      |
| `-s, --suggestions`   | Afficher les suggestions d'optimisation (par défaut : true)       |
| `-i, --indexes`       | Analyser l'utilisation des index                                  |
| `--statistics`        | Afficher les statistiques des tables                              |
| `--json`              | Sortie au format JSON                                             |
| `-c, --config <path>` | Chemin vers le fichier de configuration                             |

### Exemples {#examples-4}

```bash
# Analyze a specific query
kysera debug analyzer --query "SELECT * FROM users WHERE email = 'test@example.com'"

# Analyze with execution plan
kysera debug analyzer --query "SELECT * FROM orders" --explain

# Analyze table indexes
kysera debug analyzer --table users --indexes

# Show table statistics
kysera debug analyzer --table orders --statistics

# Get optimization suggestions
kysera debug analyzer --query "SELECT * FROM users" --suggestions

# Full analysis with all features
kysera debug analyzer --table users --indexes --statistics --suggestions

# Output as JSON
kysera debug analyzer --table users --json
```

### Sortie {#output-2}

**Analyse de requête :**

- Coût estimé et nombre de lignes
- Recommandations d'index
- Détection des index manquants
- Score de complexité de la requête

**Analyse des index (avec `--indexes`) :**

- Statistiques d'utilisation des index
- Index inutilisés
- Index en double
- Index recommandés

**Statistiques des tables (avec `--statistics`) :**

- Nombre de lignes
- Taille de la table
- Taille des index
- Taille moyenne d'une ligne

## Configuration {#configuration}

Les commandes de débogage utilisent la configuration de base de données de `kysera.config.ts` :

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Prérequis {#requirements}

Certaines fonctionnalités de débogage nécessitent une configuration supplémentaire :

### Table de journalisation des requêtes {#query-logging-table}

Pour `debug sql` sans le mode surveillance :

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Plugin de débogage Kysera {#kysera-debug-plugin}

Pour la journalisation automatique des requêtes, enveloppez votre base de données avec `withDebug` de `@kysera/debug` :

```typescript
import { withDebug } from '@kysera/debug'

const db = withDebug(baseDb, {
  logQuery: true, // Log every query (default: true)
  logParams: false, // Include bound parameters
  slowQueryThreshold: 1000, // ms; slower queries are flagged
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms): ${sql}`)
  },
  maxMetrics: 1000 // Metrics buffer size
})
```

Un `logger` personnalisé peut également être fourni pour acheminer la sortie via votre propre système de journalisation.

## Voir aussi {#see-also}

- [Commandes de santé](/fr/docs/cli/health) - Surveillance de l'état de la base de données
- [@kysera/debug](/fr/docs/api/debug) - API du plugin de débogage
- [@kysera/infra](/fr/docs/api/infra) - Disjoncteur et résilience
