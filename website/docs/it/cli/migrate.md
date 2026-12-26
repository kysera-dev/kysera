---
title: "migrate"
description: "Comandi per la migrazione del database"
slug: "/it/docs/cli/migrate"
locale: "it"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

Gestione delle migrazioni del database. Questo è il gruppo di comandi che userai quotidianamente: creare un file di migrazione, applicarlo, verificare lo stato del database e — quando qualcosa va storto — eseguire il rollback, adottare lo stato esistente o verificare l'integrità. È costruito direttamente sul runner [@kysera/migrations](/it/docs/api/migrations), quindi un'applicazione che usa la libreria e la CLI condividono lo stesso comportamento e la stessa tabella di tracciamento.

## Riferimento rapido {#quick-reference}

| Comando    | Descrizione                                                                        |
| ---------- | ---------------------------------------------------------------------------------- |
| `create`   | Crea un nuovo file di migrazione                                                   |
| `up`       | Esegue le migrazioni in sospeso                                                    |
| `down`     | Esegue il rollback delle migrazioni (predefinito: la più recente)                  |
| `status`   | Mostra le migrazioni eseguite rispetto a quelle in sospeso                         |
| `list`     | Elenca tutte le migrazioni                                                         |
| `baseline` | Contrassegna le migrazioni come eseguite senza eseguirle                           |
| `verify`   | Verifica che le migrazioni eseguite corrispondano ai file su disco (checksum drift) |
| `reset`    | Esegue il rollback di tutte le migrazioni (pericoloso!)                            |
| `fresh`    | Elimina tutte le tabelle e riesegue le migrazioni (pericoloso!)                    |

## Come vengono tracciate e bloccate le esecuzioni {#how-runs-are-tracked-and-locked}

- **Tabella di tracciamento** — le migrazioni eseguite vengono registrate nella tabella `migrations` (configurabile tramite `migrations.tableName`): `name` come chiave primaria, `executed_at`, più una colonna `checksum` nullable che la CLI mantiene per `verify`. La struttura è compatibile con le tabelle create direttamente da `@kysera/migrations` (la colonna checksum viene aggiunta sul posto) e con le tabelle delle versioni precedenti della CLI (le loro colonne aggiuntive continuano a essere popolate).
- **Advisory lock** — su PostgreSQL e MySQL, le esecuzioni concorrenti sono serializzate tramite un advisory lock del database (SQLite è per natura a singolo scrittore). Un secondo `kysera migrate up` attende fino a `migrations.lockTimeout` (predefinito 10s) e poi fallisce con codice di errore `MIGRATION_LOCKED` — non viene mai eseguito in modo interleavato. Disabilitabile con `migrations.lockTable: false` (non sicuro).
- **Registrazione atomica** — ogni migrazione viene eseguita all'interno di una transazione *insieme* alla scrittura nella tabella di tracciamento, quindi un arresto anomalo a metà esecuzione non può lasciare una migrazione applicata ma non registrata.
- **Letture in sola lettura** — `status`, `list`, `verify` e ogni `--dry-run` non eseguono alcuna scrittura; non creano nemmeno la tabella di tracciamento.

## File di migrazione {#migration-files}

I file risiedono in `migrations.directory` (predefinito `./migrations`) e sono nominati `YYYYMMDDHHMMSS_name.ts` — i file vengono eseguiti in ordine di nome file, e vengono rilevati tutti i file `.ts`, `.js` e `.mjs`. Ogni migrazione deve esportare sia `up` sia `down`:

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

Le migrazioni TypeScript vengono importate direttamente — nessun passaggio di build. Questo si basa sullo stripping dei tipi di Node (la CLI richiede Node >= 22.18, dove è disponibile; anche Bun funziona), quindi limita le migrazioni alla sintassi TypeScript cancellabile: le annotazioni di tipo vanno bene, enum e namespace no. Due file con lo stesso basename (ad esempio, copie `.ts` e `.js`) generano un errore.

## create {#create}

Crea un nuovo file di migrazione. Il prefisso timestamp viene generato automaticamente.

```bash
kysera migrate create add_users_table
```

**Opzioni:**

| Opzione                 | Descrizione                                                           |
| ----------------------- | --------------------------------------------------------------------- |
| `-d, --dir <path>`      | Directory delle migrazioni (predefinito: `./migrations`)              |
| `--directory <path>`    | Alias per `--dir`                                                     |
| `-t, --template <type>` | Template di migrazione (predefinito: `default`)                       |
| `--ts` / `--no-ts`      | Genera TypeScript (predefinito) o JavaScript                          |
| `--table <name>`        | Nome della tabella per i template basati su tabelle                   |
| `--columns <list>`      | Definizioni delle colonne separate da virgola (`name:type:nullable:default`) |
| `--json`                | Restituisce `{ name, filename, path, template, timestamp }` come JSON |

:::note
`migrate create` accetta `--dir` o `--directory`. Un `--dir` esplicito prevale quando entrambi sono impostati. Questo comando ignora l'impostazione `migrations.directory`. Tutti gli altri comandi migrate rispettano la configurazione.
:::

**Template:** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. I template `alter-table`, `add-columns`, `drop-columns` e `add-foreign-key` richiedono `--table`; `create-table` ricava il nome della tabella dal nome della migrazione (`add_posts` → `posts`) quando `--table` è omesso.

Per `seed-data`, specifica `--table` e inserisci le righe in `up`. La funzione `down` generata lancia un'eccezione finché non sostituisci la sua guardia con un rollback limitato esattamente a quelle righe. Registra identificatori stabili e testa entrambe le direzioni in un database isolato prima di applicare la migrazione.

**Esempi:**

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

Esegue le migrazioni in sospeso, dalla più vecchia alla più recente.

```bash
kysera migrate up
```

**Opzioni:**

| Opzione                | Descrizione                                                 |
| ---------------------- | ----------------------------------------------------------- |
| `-t, --to <migration>` | Esegue le migrazioni fino a una migrazione specifica (inclusa) |
| `--steps <number>`     | Numero di migrazioni da eseguire                            |
| `--count <number>`     | Alias per `--steps`                                         |
| `--dry-run`            | Mostra il piano di esecuzione senza toccare il database     |
| `-v, --verbose`        | Mostra output dettagliato                                   |
| `-c, --config <path>`  | Percorso del file di configurazione                         |
| `--json`               | Restituisce i risultati come JSON                           |
| `-s, --schema <name>`  | Nome dello schema PostgreSQL (predefinito: `public`)        |

**Esempi:**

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

L'avanzamento viene inviato a stderr, una riga per migrazione:

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**Formati JSON** — un'esecuzione reale emette `{ executed, count, duration, dryRun: false }`; un dry run emette il piano:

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

Se una migrazione fallisce, l'esecuzione si ferma lì (le migrazioni già applicate rimangono applicate — ciascuna viene eseguita nella propria transazione) e l'errore elenca esattamente quali migrazioni sono state applicate prima del fallimento e quali rimangono, oltre al percorso del file che ha causato l'errore.

:::note{title="up --force è stato rimosso"}
Le versioni precedenti della CLI avevano un flag `up --force`; il runner riscritto non prevede una modalità force per `up` — correggi la migrazione fallita e riesegui il comando.
:::

## down {#down}

Esegue il rollback delle migrazioni, dalla più recente alla più vecchia. **Per impostazione predefinita viene eseguito il rollback solo della singola migrazione più recente.**

```bash
kysera migrate down
```

**Opzioni:**

| Opzione                | Descrizione                                                       |
| ---------------------- | ----------------------------------------------------------------- |
| `--steps <number>`     | Numero di migrazioni di cui eseguire il rollback                  |
| `--count <number>`     | Alias per `--steps`                                               |
| `-t, --to <migration>` | Esegue il rollback di tutto ciò che è *successivo* alla migrazione indicata |
| `--all`                | Esegue il rollback di tutte le migrazioni                         |
| `--dry-run`            | Mostra il piano di rollback senza toccare il database             |
| `-v, --verbose`        | Mostra output dettagliato                                         |
| `-c, --config <path>`  | Percorso del file di configurazione                               |
| `--force`              | Salta la richiesta di conferma (usato da `--all`)                 |
| `--json`               | Restituisce i risultati come JSON                                 |
| `-s, --schema <name>`  | Nome dello schema PostgreSQL (predefinito: `public`)              |

**Esempi:**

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

**Formati JSON** — `{ rolledBack, count, duration, dryRun: false }` per un'esecuzione reale; un dry run ha lo stesso formato `{ dryRun: true, count, plan, table, dialect }` di `up --dry-run --json`.

:::warning{title="Semantica del rollback"}
- `down` senza opzioni esegue il rollback di esattamente **una** migrazione — e lo fa senza richiesta di conferma. Usa prima `--dry-run` se non sei sicuro di cosa ci sia in cima.
- `--to <name>` esegue il rollback di tutto ciò che è stato eseguito *dopo* `<name>`, lasciando `<name>` stesso applicato.
- `--all` è protetto: chiede conferma su un TTY e **fallisce** in CI/pipe/modalità JSON a meno che non venga fornito `--force` — le operazioni distruttive non procedono mai automaticamente.
- Se il file di una migrazione registrata è stato eliminato, `down` rifiuta l'operazione (`FILE_NOT_FOUND`) anziché saltarlo silenziosamente e lasciare schema e tracciamento non sincronizzati. Ripristina il file oppure adotta lo stato attuale con `baseline`.
:::

## status {#status}

Mostra le migrazioni eseguite rispetto a quelle in sospeso. In sola lettura.

```bash
kysera migrate status
```

**Opzioni:**

| Opzione               | Descrizione                                            |
| --------------------- | ------------------------------------------------------ |
| `--json`              | Restituisce come JSON                                  |
| `-v, --verbose`       | Mostra i dettagli di dialetto/schema/directory/tabella |
| `-c, --config <path>` | Percorso del file di configurazione                    |
| `-s, --schema <name>` | Nome dello schema PostgreSQL (predefinito: `public`)   |

L'output testuale elenca le migrazioni eseguite (con i timestamp, segnalando eventuali file scomparsi) e quelle in sospeso. Il formato JSON è stabile per i consumer CI:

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

Con `--verbose --json` viene aggiunto un oggetto `database` (dialect, schema, connection) — la stringa di connessione ha sempre le credenziali oscurate.

## list {#list}

Elenca le migrazioni, eventualmente filtrate. In sola lettura; funziona senza un database raggiungibile quando la directory delle migrazioni non esiste ancora (emette `[]`).

```bash
kysera migrate list
```

**Opzioni:**

| Opzione               | Descrizione                                          |
| --------------------- | ---------------------------------------------------- |
| `--pending`           | Mostra solo le migrazioni in sospeso                 |
| `--executed`          | Mostra solo le migrazioni eseguite                   |
| `--json`              | Restituisce come JSON                                |
| `-c, --config <path>` | Percorso del file di configurazione                  |
| `-s, --schema <name>` | Nome dello schema PostgreSQL (predefinito: `public`) |

`list --json` è un **array** piatto — una voce per migrazione:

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

Contrassegna le migrazioni come eseguite **senza eseguirle** — per adottare uno schema già esistente (creato a mano, da un altro strumento o tramite il ripristino di un database).

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**Opzioni:**

| Opzione               | Descrizione                                          |
| --------------------- | ---------------------------------------------------- |
| `--all`               | Applica il baseline a ogni migrazione in sospeso     |
| `-v, --verbose`       | Mostra output dettagliato                            |
| `-c, --config <path>` | Percorso del file di configurazione                  |
| `--json`              | Restituisce i risultati come JSON                    |
| `-s, --schema <name>` | Nome dello schema PostgreSQL (predefinito: `public`) |

I nomi già eseguiti vengono saltati (segnalati, non come errore); i nomi sconosciuti falliscono mostrando l'elenco delle migrazioni disponibili. Formato JSON: `{ marked, skipped, count, table, dialect }`.

**Flusso tipico — adozione di un database esistente:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

Confronta le migrazioni eseguite con i file su disco utilizzando i checksum SHA-256 registrati al momento dell'esecuzione. È la tua protezione contro le riscritture della cronologia: una migrazione modificata *dopo* essere stata eseguita significa che il file non descrive più ciò che il database ha applicato.

```bash
kysera migrate verify
```

**Opzioni:**

| Opzione               | Descrizione                                                               |
| --------------------- | ------------------------------------------------------------------------- |
| `--update`            | Salva i checksum attuali dei file per i record eseguiti che ne sono privi |
| `-v, --verbose`       | Mostra l'output dettagliato                                               |
| `-c, --config <path>` | Percorso del file di configurazione                                       |
| `--json`              | Restituisce i risultati in formato JSON                                   |
| `-s, --schema <name>` | Nome dello schema PostgreSQL (predefinito: `public`)                      |

Tre tipi di esiti:

| Tipo               | Significato                                                                        | Fa fallire il controllo |
| ------------------ | ---------------------------------------------------------------------------------- | ----------------------- |
| `modified`         | Il contenuto del file differisce dal checksum registrato all'esecuzione            | Sì                      |
| `missing_file`     | Il file di una migrazione eseguita non è più presente                              | Sì                      |
| `unknown_checksum` | Il record è precedente ai checksum (CLI più vecchia o scritto dalla libreria)      | No (solo avviso)        |

In caso di divergenza, il comando termina con stato `1` e codice di errore `MIGRATION_DRIFT`. I record privi di checksum possono adottare gli hash attuali dei file tramite `--update` (i checksum esistenti non corrispondenti non vengono mai sovrascritti).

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

Esegue il rollback di **tutte** le migrazioni. Opzionalmente le riesegue ed esegue nuovamente i seed al termine.

```bash
kysera migrate reset --force
```

**Opzioni:**

| Opzione               | Descrizione                                          |
| --------------------- | ---------------------------------------------------- |
| `--force`             | Salta la richiesta di conferma                       |
| `--run`               | Riesegue le migrazioni dopo il reset                 |
| `--seed`              | Esegue i seed dopo il reset                          |
| `-c, --config <path>` | Percorso del file di configurazione                  |
| `-v, --verbose`       | Mostra l'output dettagliato                          |
| `--json`              | Restituisce i risultati in formato JSON              |
| `-s, --schema <name>` | Nome dello schema PostgreSQL (predefinito: `public`) |

## fresh {#fresh}

Elimina **tutte le tabelle** nello schema (non solo quelle create dalle migrazioni), quindi esegue ogni migrazione da zero.

```bash
kysera migrate fresh --force
```

**Opzioni:**

| Opzione               | Descrizione                                          |
| --------------------- | ---------------------------------------------------- |
| `--seed`              | Esegue i seed dopo la migrazione                     |
| `--force`             | Salta la richiesta di conferma                       |
| `-c, --config <path>` | Percorso del file di configurazione                  |
| `-v, --verbose`       | Mostra l'output dettagliato                          |
| `--json`              | Restituisce i risultati in formato JSON              |
| `-s, --schema <name>` | Nome dello schema PostgreSQL (predefinito: `public`) |

:::danger{title="reset e fresh distruggono i dati"}
`reset` esegue ogni `down()` in ordine inverso; `fresh` elimina tutte le tabelle nello schema di destinazione (CASCADE su PostgreSQL), incluse quelle non create da alcuna migrazione. Entrambi richiedono conferma su un TTY e **falliscono senza `--force`** in modalità headless. Esegui prima un backup (`kysera db dump -o backup.sql`).
:::

## Ricette CI {#ci-recipes}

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

I job di deploy simultanei sono sicuri su PostgreSQL/MySQL: l'advisory lock fa attendere il secondo runner, che poi fallisce con `MIGRATION_LOCKED` (presente anche come `error.code` in modalità `--json` su stderr) se il primo è ancora in esecuzione allo scadere di `migrations.lockTimeout`.

## Schemi multi-tenant {#multi-tenant-schemas}

Ogni sottocomando accetta `-s, --schema <name>` per operare su uno schema PostgreSQL diverso da `public` — ogni schema ottiene la propria tabella di tracciamento. Precedenza: flag `--schema` > `migrations.schema` > `database.schema` > `public`. Consulta [schema](/it/docs/cli/schema) per il provisioning degli schemi tenant.

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## Vedi anche {#see-also}

- [@kysera/migrations](/it/docs/api/migrations) — il runner della libreria su cui si basa la CLI
- [db](/it/docs/cli/db) — dump e ripristino prima/dopo operazioni distruttive
- [doctor](/it/docs/cli/doctor) — include un controllo dello stato delle migrazioni
- [Configurazione](/it/docs/cli/configuration) — impostazioni `migrations.*`
