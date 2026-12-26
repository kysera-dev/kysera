---
title: "audit"
description: "Registrazione di audit e tracciamento della cronologia"
slug: "/it/docs/cli/audit"
locale: "it"
canonicalId: "cli/audit"
canonicalSha256: "c83c4689b58634d8"
---

# kysera audit {#kysera-audit}

Comandi di registrazione di audit e tracciamento della cronologia per visualizzare, gestire e analizzare i log di audit.

## Comandi {#commands}

| Comando   | Descrizione                                                  |
| --------- | ------------------------------------------------------------ |
| `init`    | Genera una migrazione che crea la tabella di audit           |
| `logs`    | Interroga i log di audit con filtri                          |
| `history` | Mostra la sequenza temporale della cronologia di un'entità   |
| `restore` | Ripristina un'entità dal log di audit                        |
| `stats`   | Statistiche dei log di audit                                 |
| `cleanup` | Elimina i vecchi log di audit                                |
| `compare` | Confronta due versioni di un'entità                          |
| `diff`    | Mostra le differenze tra le versioni                         |

## init {#init}

Genera una migrazione che crea la tabella dei log di audit: l'alternativa gestita tramite schema rispetto alla creazione automatica della tabella al primo utilizzo da parte di [@kysera/audit](/it/docs/plugins/audit).

```bash
kysera audit init
```

### Opzioni {#options}

| Opzione               | Descrizione                                                               |
| --------------------- | ------------------------------------------------------------------------- |
| `--table <name>`      | Nome della tabella di audit (predefinito: dalla configurazione o `audit_logs`) |
| `--dialect-ddl`       | Genera DDL ottimizzato per il dialetto invece dello schema portabile del plugin |
| `-d, --dir <path>`    | Directory delle migrazioni (predefinito: dalla configurazione)            |
| `-c, --config <path>` | Percorso del file di configurazione                                       |

### DDL portabile vs DDL ottimizzato per il dialetto {#portable-vs-dialect-tuned-ddl}

Per impostazione predefinita, la migrazione corrisponde allo schema **portabile** creato automaticamente dal plugin: colonne `TEXT` ovunque, payload JSON salvati come testo serializzato, `changed_at` come stringa ISO-8601. Questo funziona in modo identico su PostgreSQL, MySQL e SQLite.

`--dialect-ddl` sacrifica la portabilità a favore dell'interrogabilità sul dialetto configurato:

| Dialetto   | Tipi ottimizzati                                         | Extra                                                          |
| ---------- | -------------------------------------------------------- | -------------------------------------------------------------- |
| PostgreSQL | Payload `JSONB`, `TIMESTAMPTZ`, chiave primaria `IDENTITY` | Indici su `(table_name, entity_id)` e `changed_at`             |
| MySQL      | Payload `JSON`, `DATETIME(3)`, `AUTO_INCREMENT`          | Stessi indici                                                  |
| SQLite     | Tipi portabili (TEXT è comunque nativo)                  | Stessi indici                                                  |

Il plugin scrive gli stessi valori in entrambi i casi (le stringhe JSON e i timestamp ISO vengono convertiti dal database), ma una migrazione ottimizzata per il dialetto è vincolata a quel dialetto. `--dialect-ddl` richiede `database.dialect` nella configurazione.

### Esempio {#example}

```bash
$ kysera audit init
Migration created: 20260802140538_create_audit_logs.ts
  /work/my-app/migrations/20260802140538_create_audit_logs.ts
Run 'kysera migrate up' to create the 'audit_logs' table
```

Il comando rispetta le opzioni globali `--dry-run` (riporta senza scrivere) e `--json` (emette `{ file, table, mode, dialect }`, dove `mode` è `"portable"` o `"dialect"`). Rifiuta di sovrascrivere un file di migrazione esistente con lo stesso nome.

## logs {#logs}

Interroga i log di audit con opzioni di filtro flessibili.

```bash
kysera audit logs [options]
```

### Opzioni {#options-1}

| Opzione                  | Descrizione                                            |
| ------------------------ | ------------------------------------------------------ |
| `-t, --table <name>`     | Filtra per nome della tabella                          |
| `-u, --user <id>`        | Filtra per ID utente                                   |
| `-a, --action <type>`    | Filtra per azione: INSERT, UPDATE, DELETE              |
| `-l, --limit <n>`        | Limita il numero di risultati (predefinito: 50)        |
| `--since <datetime>`     | Mostra i log a partire da data/ora (ISO 8601)          |
| `--until <datetime>`     | Mostra i log fino a data/ora (ISO 8601)                |
| `-e, --entity-id <id>`   | Filtra per ID entità                                   |
| `--json`                 | Output in formato JSON                                 |
| `-v, --verbose`          | Mostra informazioni dettagliate incluse le modifiche   |
| `-c, --config <path>`    | Percorso del file di configurazione                    |
| `-s, --schema <name>`    | Nome dello schema PostgreSQL (predefinito: public)     |

### Esempi {#examples}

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

### Output {#output}

**Vista tabella (predefinita):**

| ID  | Ora              | Tabella | Azione | Entità  | Utente | Modifiche |
| --- | ---------------- | ------- | ------ | ------- | ------ | --------- |
| 123 | `2025-01-15 10:00` | users   | ~      | user-1  | admin  | 3         |
| 122 | `2025-01-15 09:45` | orders  | +      | order-5 | system | -         |

Simboli delle azioni:

- `+` INSERT (verde)
- `~` UPDATE (giallo)
- `-` DELETE (rosso)

**Vista dettagliata (con `--verbose`):**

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

Mostra la sequenza temporale completa della cronologia per un'entità specifica.

```bash
kysera audit history <table> <id> [options]
```

### Argomenti {#arguments}

| Argomento | Descrizione        |
| --------- | ------------------ |
| `table`   | Nome della tabella |
| `id`      | ID dell'entità     |

### Opzioni {#options-2}

| Opzione               | Descrizione                                                  |
| --------------------- | ------------------------------------------------------------ |
| `-l, --limit <n>`     | Limita il numero di risultati (predefinito: 20)              |
| `--show-values`       | Mostra i valori modificati                                   |
| `--json`              | Output in formato JSON                                       |
| `--reverse`           | Mostra prima i più vecchi (predefinito: prima i più recenti) |
| `-c, --config <path>` | Percorso del file di configurazione                          |
| `-s, --schema <name>` | Nome dello schema PostgreSQL (predefinito: public)           |

### Esempi {#examples-1}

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

### Output {#output-1}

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

Ripristina un'entità a uno stato precedente dal log di audit.

```bash
kysera audit restore <audit-id> [options]
```

### Argomenti {#arguments-1}

| Argomento  | Descrizione                            |
| ---------- | -------------------------------------- |
| `audit-id` | ID del log di audit da cui ripristinare |

### Opzioni {#options-3}

| Opzione               | Descrizione                               |
| --------------------- | ----------------------------------------- |
| `--dry-run`           | Anteprima del ripristino senza eseguire   |
| `--force`             | Salta la richiesta di conferma            |
| `--json`              | Output in formato JSON                    |
| `-c, --config <path>` | Percorso del file di configurazione       |

### Esempi {#examples-2}

```bash
# Preview restore
kysera audit restore 123 --dry-run

# Restore with confirmation
kysera audit restore 123

# Force restore without confirmation
kysera audit restore 123 --force
```

### Output {#output-2}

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

Mostra statistiche e analisi sui log di audit.

```bash
kysera audit stats [options]
```

### Opzioni {#options-4}

| Opzione                   | Descrizione                                                 |
| ------------------------- | ----------------------------------------------------------- |
| `-t, --table <name>`      | Filtra le statistiche per nome della tabella                |
| `-u, --user <id>`         | Filtra le statistiche per ID utente                         |
| `-p, --period <duration>` | Intervallo temporale: 1h, 1d, 1w, 1m (predefinito: 1d)      |
| `-f, --format <type>`     | Formato di output: table, json, chart (predefinito: table)  |
| `-c, --config <path>`     | Percorso del file di configurazione                         |

### Esempi {#examples-3}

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

### Output {#output-3}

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

Pulisce i vecchi log di audit per gestire lo spazio di archiviazione.

```bash
kysera audit cleanup [options]
```

### Opzioni {#options-5}

| Opzione                   | Descrizione                                                |
| ------------------------- | ---------------------------------------------------------- |
| `--older-than <duration>` | Elimina i log più vecchi della durata indicata (30d, 3m, 1y) |
| `-t, --table <name>`      | Pulisce solo una tabella specifica                         |
| `--dry-run`               | Anteprima della pulizia senza eliminare                    |
| `--force`                 | Salta la richiesta di conferma                             |
| `--batch-size <n>`        | Elimina in batch (predefinito: 1000)                       |
| `-c, --config <path>`     | Percorso del file di configurazione                        |

### Esempi {#examples-4}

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

### Output {#output-4}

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

Confronta due versioni di un'entità.

```bash
kysera audit compare <id1> <id2> [options]
```

### Argomenti {#arguments-2}

| Argomento | Descrizione               |
| --------- | ------------------------- |
| `id1`     | Primo ID del log di audit |
| `id2`     | Secondo ID del log di audit |

### Opzioni {#options-6}

| Opzione               | Descrizione                         |
| --------------------- | ----------------------------------- |
| `--json`              | Output in formato JSON              |
| `--show-values`       | Mostra i valori completi dei campi  |
| `-c, --config <path>` | Percorso del file di configurazione |

### Esempi {#examples-5}

```bash
# Compare two audit entries
kysera audit compare 100 123

# Compare with full values
kysera audit compare 100 123 --show-values

# Output as JSON
kysera audit compare 100 123 --json
```

## diff {#diff}

Mostra le differenze tra le versioni di un'entità.

```bash
kysera audit diff <table> <id> [from] [to] [options]
```

### Argomenti {#arguments-3}

| Argomento | Descrizione                                                       |
| --------- | ----------------------------------------------------------------- |
| `table`   | Nome della tabella                                                |
| `id`      | ID dell'entità                                                    |
| `from`    | ID del log di audit o timestamp iniziale (opzionale)              |
| `to`      | ID del log di audit o timestamp finale (opzionale, predefinito: attuale) |

### Opzioni {#options-7}

| Opzione               | Descrizione                         |
| --------------------- | ----------------------------------- |
| `--json`              | Output in formato JSON              |
| `-u, --unified`       | Mostra il formato diff unificato    |
| `--no-color`          | Disabilita l'output a colori        |
| `-c, --config <path>` | Percorso del file di configurazione |

### Esempi {#examples-6}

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

## Requisiti {#requirements}

I comandi di interrogazione (`logs`, `history`, `restore`, `stats`, `cleanup`, `compare`, `diff`) operano sulla tabella scritta da `@kysera/audit` — colonne `operation`, `changed_by` e `changed_at`, con payload JSON salvati come testo — su **PostgreSQL, MySQL e SQLite** (l'esistenza viene verificata tramite introspezione del database, non tramite `information_schema`). Il nome della tabella segue `plugins.audit.auditTable` dalla configurazione (predefinito `audit_logs`). Se la tabella manca, verrà mostrato un breve suggerimento di configurazione anziché un errore.

Per configurare la tabella, genera ed esegui la migrazione:

```bash
kysera audit init
kysera migrate up
```

:::note{title="Tabelle di audit delle versioni di Kysera precedenti alla 0.9"}
Le tabelle di audit molto datate utilizzavano le colonne `action`, `user_id` e `created_at`. I comandi di interrogazione ora utilizzano lo schema attuale del plugin (`operation` / `changed_by` / `changed_at`); su una tabella legacy precedente alla 0.9 falliranno con errori di colonna sconosciuta. Migra tali tabelle rinominando le colonne (ad es. `ALTER TABLE audit_logs RENAME COLUMN action TO operation`, e analogamente `user_id` → `changed_by`, `created_at` → `changed_at`).
:::

## Vedi anche {#see-also}

- [@kysera/audit](/it/docs/plugins/audit) - Configurazione del plugin di audit
- [Comandi di cronologia](/it/docs/cli/query) - Interrogazione per timestamp
- [Comandi di debug](/it/docs/cli/debug) - Analisi degli errori
