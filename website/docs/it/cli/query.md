---
title: "query"
description: "Utilità e strumenti per le query sul database"
slug: "/it/docs/cli/query"
locale: "it"
canonicalId: "cli/query"
canonicalSha256: "11a9634594461de0"
---

# kysera query {#kysera-query}

Utilità di query sul database per query basate su timestamp, record eliminati con soft delete e analisi delle query.

## Comandi {#commands}

| Comando        | Descrizione                                    |
| -------------- | ---------------------------------------------- |
| `by-timestamp` | Esegue query sui record per intervalli di timestamp |
| `soft-deleted` | Gestisce i record eliminati con soft delete    |
| `analyze`      | Analizza le prestazioni della query            |
| `explain`      | Mostra il piano di esecuzione della query      |

## by-timestamp {#by-timestamp}

Esegue query sui record per timestamp con intervalli di date flessibili.

```bash
kysera query by-timestamp [options]
```

### Opzioni {#options}

| Opzione               | Descrizione                                               |
| --------------------- | --------------------------------------------------------- |
| `-t, --table <name>`  | Nome della tabella su cui eseguire la query (obbligatorio) |
| `-c, --column <name>` | Nome della colonna timestamp (predefinito: created_at)    |
| `--from <date>`       | Data di inizio (formato ISO)                              |
| `--to <date>`         | Data di fine (formato ISO)                                |
| `--last <duration>`   | Ultime N ore/giorni/settimane/mesi (es. 24h, 7d, 2w, 1m)  |
| `--order <dir>`       | Ordinamento: asc o desc (predefinito: desc)               |
| `-l, --limit <n>`     | Limita i risultati (predefinito: 100)                     |
| `--json`              | Output in formato JSON                                    |
| `--config <path>`     | Percorso del file di configurazione                       |

### Formato della durata {#duration-format}

L'opzione `--last` accetta questi formati:

- `Nh` - Ultime N ore (es. `24h`)
- `Nd` - Ultimi N giorni (es. `7d`)
- `Nw` - Ultime N settimane (es. `2w`)
- `Nm` - Ultimi N mesi (es. `1m`)

### Esempi {#examples}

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

### Output {#output}

I risultati vengono mostrati in una tabella formattata con tutte le colonne della tabella interrogata. I valori NULL sono mostrati in grigio e le date sono formattate come stringhe ISO.

## soft-deleted {#soft-deleted}

Gestisce i record eliminati con soft delete nelle tabelle che utilizzano il plugin @kysera/soft-delete.

```bash
kysera query soft-deleted [options]
```

### Opzioni {#options-1}

| Opzione               | Descrizione                                               |
| --------------------- | --------------------------------------------------------- |
| `-t, --table <name>`  | Nome della tabella su cui eseguire la query (obbligatorio) |
| `-c, --column <name>` | Nome della colonna soft delete (predefinito: deleted_at)  |
| `-r, --restore <id>`  | Ripristina per ID un record eliminato con soft delete     |
| `--purge`             | Elimina definitivamente tutti i record eliminati con soft delete |
| `--force`             | Salta la conferma per l'eliminazione definitiva (`purge`) |
| `-l, --limit <n>`     | Limita i risultati (predefinito: 100)                     |
| `--json`              | Output in formato JSON                                    |
| `--config <path>`     | Percorso del file di configurazione                       |
| `-s, --schema <name>` | Nome dello schema PostgreSQL (predefinito: public)        |

### Esempi {#examples-1}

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

Analizza le prestazioni delle query e individua opportunità di ottimizzazione.

```bash
kysera query analyze [options]
```

La query viene passata tramite `-q/--query` oppure letta da un file con `-f/--file` — non è previsto alcun argomento posizionale.

### Opzioni {#options-2}

| Opzione                  | Descrizione                                                     |
| ------------------------ | --------------------------------------------------------------- |
| `-q, --query <sql>`      | Query SQL da analizzare                                         |
| `-f, --file <path>`      | Legge la query da file                                          |
| `--format <type>`        | Formato di output: simple, detailed, json (predefinito: simple) |
| `-i, --show-indexes`     | Mostra le informazioni sull'utilizzo degli indici               |
| `-s, --show-statistics`  | Mostra le statistiche della tabella                             |
| `--suggestions`          | Mostra i suggerimenti di ottimizzazione (predefinito: true)     |
| `-b, --benchmark <n>`    | Esegue il benchmark della query N volte (predefinito: 1)        |
| `--json`                 | Output dei risultati in JSON (equivalente a `--format json`)    |
| `-c, --config <path>`    | Percorso del file di configurazione                             |

### Esempi {#examples-2}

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

### Output {#output-1}

L'analisi include:

- Rilevamento del tipo di query
- Riferimenti alle tabelle
- Raccomandazioni sull'uso degli indici
- Potenziali problemi di prestazioni
- Suggerimenti di ottimizzazione

## explain {#explain}

Mostra il piano di esecuzione della query restituito dal database.

```bash
kysera query explain [options]
```

Come per `analyze`, la query proviene da `-q/--query` o `-f/--file` — non è previsto alcun argomento posizionale.

### Opzioni {#options-3}

| Opzione               | Descrizione                                                   |
| --------------------- | ------------------------------------------------------------- |
| `-q, --query <sql>`   | Query SQL di cui mostrare il piano                            |
| `-f, --file <path>`   | Legge la query da file                                        |
| `-a, --analyze`       | Esegue la query e mostra i tempi effettivi (EXPLAIN ANALYZE)  |
| `-v, --verbose`       | Mostra output dettagliato                                     |
| `--format <type>`     | Formato di output: text, json, tree, yaml (predefinito: text) |
| `--buffers`           | Mostra l'uso dei buffer (PostgreSQL)                          |
| `--costs`             | Mostra le stime dei costi (predefinito: true)                 |
| `--timing`            | Mostra le informazioni sui tempi (predefinito: true)          |
| `--summary`           | Mostra il riepilogo alla fine (predefinito: true)             |
| `--json`              | Output dei risultati in JSON (equivalente a `--format json`)  |
| `-c, --config <path>` | Percorso del file di configurazione                           |
| `-s, --schema <name>` | Nome dello schema PostgreSQL (predefinito: public)            |

### Esempi {#examples-3}

```bash
# Basic execution plan
kysera query explain --query "SELECT * FROM users WHERE id = 1"

# With analyze (runs the query)
kysera query explain --query "SELECT * FROM orders WHERE user_id = 5" --analyze

# Tree format with buffer usage
kysera query explain --query "SELECT * FROM products" --format tree --buffers
```

### Piani specifici per database {#database-specific-plans}

**PostgreSQL:**

```
EXPLAIN [ANALYZE] <query>
```

**MySQL:**

```
EXPLAIN <query>
```

**SQLite:**

```
EXPLAIN QUERY PLAN <query>
```

## Casi d'uso {#use-cases}

### Audit dell'attività recente {#auditing-recent-activity}

```bash
# Find all changes in the last hour
kysera query by-timestamp --table audit_logs --last 1h

# Find records modified today
kysera query by-timestamp --table users --column updated_at --last 24h
```

### Gestione dei soft delete {#managing-soft-deletes}

```bash
# Review soft-deleted records
kysera query soft-deleted -t orders

# Restore a specific record
kysera query soft-deleted -t orders --restore 123

# Permanently delete all soft-deleted records
kysera query soft-deleted -t orders --purge --force
```

### Risoluzione dei problemi di prestazioni {#performance-troubleshooting}

```bash
# Check if a slow query uses indexes
kysera query explain --query "SELECT * FROM orders WHERE status = 'pending'" --analyze

# Analyze query patterns
kysera query analyze --query "SELECT * FROM users WHERE email LIKE '%@gmail.com'"
```

## Configurazione {#configuration}

I comandi `query` utilizzano la configurazione del database definita in `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Vedi anche {#see-also}

- [Comandi Debug](/it/docs/cli/debug) - Debug e profilazione delle query
- [@kysera/soft-delete](/it/docs/plugins/soft-delete) - Plugin per il soft delete
- [Guida alla paginazione](/it/docs/guides/pagination) - Paginazione a cursore e a offset
