---
title: "debug"
description: "Strumenti di debug e analisi delle prestazioni"
slug: "/it/docs/cli/debug"
locale: "it"
canonicalId: "cli/debug"
canonicalSha256: "099bcff09bb6c0d8"
---

# kysera debug {#kysera-debug}

Strumenti di debug e analisi delle prestazioni per query SQL e operazioni sul database.

:::warning{title="Passa le query con --query, non con -q"}
Il flag breve `-q` viene intercettato dal flag globale quiet, quindi `kysera debug profile -q "SELECT 1"` fallisce con "too many arguments". Usa sempre la forma estesa `--query` (come negli esempi seguenti).
:::

## Comandi {#commands}

| Comando           | Descrizione                                                  |
| ----------------- | ------------------------------------------------------------ |
| `sql`             | Monitoraggio e debug delle query SQL in tempo reale          |
| `profile`         | Profilazione delle query e analisi delle prestazioni         |
| `errors`          | Analisi degli errori e diagnostica                           |
| `circuit-breaker` | Stato e gestione del circuit breaker                         |
| `analyzer`        | Analizzatore dei pattern delle query                         |

## sql {#sql}

Monitoraggio e debug delle query SQL in tempo reale.

```bash
kysera debug sql [options]
```

### Opzioni {#options}

| Opzione                     | Descrizione                                             |
| --------------------------- | ------------------------------------------------------- |
| `-w, --watch`               | Modalità watch - monitora le query in tempo reale       |
| `-f, --filter <pattern>`    | Filtra le query per pattern (regex)                     |
| `-h, --highlight <keyword>` | Evidenzia parole chiave specifiche                      |
| `--show-params`             | Mostra i parametri delle query                          |
| `--show-duration`           | Mostra il tempo di esecuzione delle query               |
| `-l, --limit <n>`           | Limita il numero di query da mostrare (predefinito: 50) |
| `-c, --config <path>`       | Percorso del file di configurazione                     |

### Esempi {#examples}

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

### Output {#output}

In modalità watch, ogni query viene visualizzata con:

- Timestamp
- ID della query e stato (✓ successo / ✗ errore)
- Durata (se `--show-duration`)
- Numero di righe
- SQL con evidenziazione della sintassi
- Parametri (se `--show-params`)

Il comando fornisce anche statistiche riepilogative:

- Pattern di query più frequenti
- Query lente (>1s)
- Query fallite con relativi errori
- Tasso di successo, durata media, durata P95

## profile {#profile}

Profilazione delle query e analisi delle prestazioni con metriche statistiche.

```bash
kysera debug profile [options]
```

### Opzioni {#options-1}

| Opzione                  | Descrizione                                                |
| ------------------------ | ---------------------------------------------------------- |
| `-q, --query <sql>`      | Query SQL da profilare                                     |
| `-t, --table <name>`     | Profila le query su una tabella specifica                  |
| `-o, --operation <type>` | Tipo di operazione: select, insert, update, delete         |
| `-i, --iterations <n>`   | Numero di iterazioni (predefinito: 100)                    |
| `-w, --warmup <n>`       | Numero di esecuzioni di warmup (predefinito: 10)           |
| `--show-plan`            | Mostra il piano di esecuzione della query                  |
| `--compare <query>`      | Confronta con un'altra query                               |
| `--json`                 | Output in formato JSON                                     |
| `-c, --config <path>`    | Percorso del file di configurazione                        |

### Esempi {#examples-1}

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

### Output {#output-1}

I risultati della profilazione includono:

**Metriche delle prestazioni:**

- Durata media
- Durata minima/massima
- Percentili P50 (mediana), P95, P99
- Deviazione standard

**Distribuzione dei tempi di risposta:**

- Istogramma che mostra la distribuzione dei tempi

**Piano di esecuzione** (con `--show-plan`):

- PostgreSQL: output di EXPLAIN ANALYZE
- MySQL: output di EXPLAIN
- SQLite: output di EXPLAIN QUERY PLAN

**Analisi:**

- Valutazione delle prestazioni (Excellent/Good/Moderate/Poor)
- Valutazione della consistenza basata sulla deviazione standard

## errors {#errors}

Analisi degli errori e diagnostica.

```bash
kysera debug errors [options]
```

### Opzioni {#options-2}

| Opzione                  | Descrizione                                                            |
| ------------------------ | ---------------------------------------------------------------------- |
| `-s, --since <datetime>` | Mostra gli errori a partire da data/ora (ISO 8601)                     |
| `--until <datetime>`     | Mostra gli errori fino a data/ora (ISO 8601)                           |
| `-l, --limit <n>`        | Limita il numero di risultati (predefinito: 100)                       |
| `-p, --pattern <regex>`  | Filtra gli errori per pattern                                          |
| `-g, --group-by <field>` | Raggruppa per: error, table, operation, user (predefinito: error)      |
| `--show-queries`         | Mostra le query fallite                                                |
| `--json`                 | Output in formato JSON                                                 |
| `-c, --config <path>`    | Percorso del file di configurazione                                    |

### Esempi {#examples-2}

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

Stato e gestione del circuit breaker.

```bash
kysera debug circuit-breaker [options]
```

### Opzioni {#options-3}

| Opzione                | Descrizione                                                  |
| ---------------------- | ------------------------------------------------------------ |
| `-a, --action <type>`  | Azione: status, reset, open, close (predefinito: status)     |
| `-s, --service <name>` | Nome del servizio: database, cache, api                      |
| `-w, --watch`          | Modalità watch - monitora in tempo reale                     |
| `--force`              | Conferma il ripristino senza chiedere conferma               |
| `--json`               | Output in formato JSON                                       |
| `-c, --config <path>`  | Percorso del file di configurazione                          |

### Esempi {#examples-3}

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

### Stati del Circuit Breaker {#circuit-breaker-states}

| Stato       | Descrizione                                       |
| ----------- | ------------------------------------------------- |
| `CLOSED`    | Funzionamento normale, le richieste procedono     |
| `OPEN`      | Circuito aperto, le richieste falliscono subito   |
| `HALF_OPEN` | Verifica se il servizio si è ripristinato         |

Il ripristino richiede esplicitamente `--force` in modalità non interattiva o JSON. Letture e
scritture utilizzano lo stesso database di `--config`; vengono modificati solo i servizi selezionati.
Il successo viene segnalato al completamento della persistenza. Uno stato mancante viene segnalato come
osservazione vuota, e gli errori di connessione o scrittura fanno fallire il comando anziché
generare valori predefiniti fittizi di stato sano.

`--watch` è una vista interattiva dello stato. Rilegge il database selezionato un
secondo dopo il completamento di ogni aggiornamento, in modo che le query non si sovrappongano mai e una lettura lenta o
fallita non possa essere mostrata come una nuova istantanea integra. Ctrl+C o SIGTERM
interrompe la vista dopo aver ripulito eventuali letture in corso. L'automazione JSON utilizza
singole istantanee `--json`; la combinazione di JSON o di una mutazione con `--watch` viene
rifiutata prima della connessione. Le soglie di errore e gli intervalli di ripetizione vengono rilevati
dallo stato di runtime persistito; questo comando non li configura.

## analyzer {#analyzer}

Analizzatore di query per identificare opportunità di ottimizzazione, utilizzo degli indici e informazioni sulle prestazioni.

```bash
kysera debug analyzer [options]
```

### Opzioni {#options-4}

| Opzione               | Descrizione                                                    |
| --------------------- | -------------------------------------------------------------- |
| `-q, --query <sql>`   | Query SQL da analizzare                                        |
| `-t, --table <name>`  | Analizza le query per una tabella specifica                    |
| `-e, --explain`       | Mostra il piano di esecuzione                                  |
| `-s, --suggestions`   | Mostra i suggerimenti di ottimizzazione (predefinito: true)    |
| `-i, --indexes`       | Analizza l'utilizzo degli indici                               |
| `--statistics`        | Mostra le statistiche della tabella                            |
| `--json`              | Output in formato JSON                                         |
| `-c, --config <path>` | Percorso del file di configurazione                            |

### Esempi {#examples-4}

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

### Output {#output-2}

**Analisi della query:**

- Costo stimato e righe stimate
- Raccomandazioni sugli indici
- Rilevamento di indici mancanti
- Punteggio di complessità della query

**Analisi degli indici (con `--indexes`):**

- Statistiche di utilizzo degli indici
- Indici inutilizzati
- Indici duplicati
- Indici consigliati

**Statistiche della tabella (con `--statistics`):**

- Conteggio delle righe
- Dimensione della tabella
- Dimensione degli indici
- Dimensione media delle righe

## Configurazione {#configuration}

I comandi di debug utilizzano la configurazione del database da `kysera.config.ts`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

## Requisiti {#requirements}

Alcune funzionalità di debug richiedono una configurazione aggiuntiva:

### Tabella di logging delle query {#query-logging-table}

Per `debug sql` senza modalità watch:

```sql
CREATE TABLE query_logs (
  id SERIAL PRIMARY KEY,
  query_text TEXT NOT NULL,
  duration_ms INTEGER,
  error TEXT,
  executed_at TIMESTAMP DEFAULT NOW()
);
```

### Plugin Debug di Kysera {#kysera-debug-plugin}

Per il logging automatico delle query, avvolgi il tuo database con `withDebug` da `@kysera/debug`:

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

È anche possibile fornire un `logger` personalizzato per instradare l'output attraverso il proprio sistema di logging.

## Vedi anche {#see-also}

- [Comandi Health](/it/docs/cli/health) - Monitoraggio dello stato di salute del database
- [@kysera/debug](/it/docs/api/debug) - API del plugin di debug
- [@kysera/infra](/it/docs/api/infra) - Circuit breaker e resilienza
