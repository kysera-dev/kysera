---
title: "Panoramica della CLI"
description: "Panoramica e installazione dello strumento CLI di Kysera"
slug: "/it/docs/cli/overview"
locale: "it"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Interfaccia a riga di comando per Kysera — gestione del database, migrazioni, generazione di codice e altro ancora.

## Installazione {#installation}

Usa Node.js 22.18 o successivo per la CLI. Configura il [registro Omnitron](/it/docs/getting-started#prerequisites) nella root del progetto. Il registro fornisce anche `@xec-sh/kit` e funge da proxy per le dipendenze di terze parti. La lettura dei pacchetti non richiede autenticazione.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Avvio rapido {#quick-start}

Esegui questi comandi dal progetto configurato. Lo starter crea le proprie impostazioni del registro. Usa una nuova directory e un database di sviluppo vuoto. Per ispezionare i file prima di installare le dipendenze, aggiungi `--no-install` ed esegui `npm install` nel progetto generato subito dopo.

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## Opzioni globali {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

I flag globali sono riconosciuti **sia prima che dopo** il sottocomando — `kysera --json migrate status` e `kysera migrate status --json` si comportano in modo identico. Quando un sottocomando definisce lo stesso flag, prevale il valore passato sul sottocomando.

Il comando root registra deliberatamente `--version` e `--quiet` solo come flag lunghi, così le abbreviazioni a singola lettera come `-v` e `-q` appartengono sempre al sottocomando invocato: `kysera migrate status -v` abilita l'output dettagliato e `kysera query analyze -q "SELECT 1"` passa la query.

## Contratti della CLI {#cli-contracts}

Questi contratti valgono per ogni comando — puoi scrivere script basati su di essi in totale sicurezza:

- **stdout è per i dati, stderr è per la diagnostica.** I risultati (JSON, tabelle, SQL generato) vanno su stdout; note di avanzamento, avvisi ed errori vanno su stderr. `kysera migrate list --json > list.json` non cattura mai il rumore degli spinner.
- **JSON è un formato di output, non un consenso.** I comandi con risultati JSON li emettono su stdout; gli errori usano un documento JSON (`{ "error": { name, message, code, suggestions } }`) su stderr. La modifica interattiva non può essere eseguita in modalità JSON; `init --json` fallisce prima di scrivere perché lo scaffolding del progetto non ha un contratto di risultato JSON.
- **Codici di uscita.** `0` in caso di successo, `1` per qualsiasi errore. `--help` e `--version` escono con `0`. `kysera doctor` esce con `0` quando nessun controllo fallisce (gli avvisi sono consentiti).
- **La conferma è esplicita.** La creazione o clonazione protetta di schemi, le eliminazioni definitive (purge), il ripristino degli audit, le modifiche in blocco ai plugin, il ripristino della configurazione e le correzioni automatiche richiedono una conferma positiva. Senza entrambi gli stream TTY, o in modalità JSON, falliscono con `CONFIRMATION_REQUIRED` a meno che non venga passato `--force`. Il rifiuto e l'annullamento del prompt non diventano mai consenso.
- **Il supporto dry-run è dichiarato.** Il comando selezionato deve elencare `--dry-run` nel proprio help; in caso contrario `DRY_RUN_UNSUPPORTED` interrompe l'esecuzione prima dell'azione. Le migrazioni e i generatori audit/RLS implementano anteprime senza scritture.
- **Avvio.** L'albero dei comandi viene registrato in modo eager e le dipendenze pesanti vengono caricate in modo lazy.
- **Versione dal pacchetto.** `kysera --version` riporta la versione del pacchetto `@kysera/cli`.

## Gruppi di comandi {#command-groups}

### [init](/it/docs/cli/init) {#init}

Ometti il nome per avviare la configurazione interattiva, oppure passa un nome e le opzioni per un'esecuzione da script.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/it/docs/cli/doctor) {#doctor}

Diagnostica l'ambiente, la configurazione, il driver e lo stato di salute del database.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/it/docs/cli/migrate) {#migrate}

Gestione delle migrazioni del database, basata su `@kysera/migrations` (con lock consultivi e verifica tramite checksum).

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/it/docs/cli/generate) {#generate}

Generazione di codice dallo schema del database (alias: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/it/docs/cli/db) {#db}

Utilità per il database.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/it/docs/cli/schema) {#schema}

Gestione degli schemi PostgreSQL per architetture multi-tenant.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/it/docs/cli/health) {#health}

Monitoraggio dello stato di salute.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/it/docs/cli/test) {#test}

Gestione dell'ambiente di test.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/it/docs/cli/audit) {#audit}

Registrazione di audit e tracciamento della cronologia.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/it/docs/cli/rls) {#rls}

Row-Level Security nativa di PostgreSQL a partire da un modulo `defineRLSSchema`.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/it/docs/cli/debug) {#debug}

Strumenti di debug e analisi delle prestazioni.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/it/docs/cli/query) {#query}

Utilità per le query al database.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/it/docs/cli/repository) {#repository}

Introspezione e gestione dei repository.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/it/docs/cli/plugin) {#plugin}

Gestione e configurazione dei plugin.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Configurazione {#configuration}

Crea `kysera.config.ts` nella root del progetto. Esporta un oggetto semplice o usa [`defineConfig`](/it/docs/cli/configuration#configuration-file) per il type checking.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

Le impostazioni vengono risolte con precedenza **flag > ambiente > `.env` > file di configurazione > valori predefiniti**: un file `.env` nella directory di lavoro viene caricato automaticamente (non sovrascrive mai le variabili già impostate nell'ambiente), `DATABASE_URL` sovrascrive la connessione configurata e `KYSERA_CONFIG` indica un file di configurazione quando `--config` non è specificato. Consulta [Configurazione](/it/docs/cli/configuration) per il riferimento completo.

## Completamenti della shell {#shell-completions}

Gli script di completamento tramite Tab per bash, zsh e fish vengono generati dall'albero effettivo dei comandi (tutti i 15 comandi di primo livello e i 61 sottocomandi, incluse le opzioni per singolo sottocomando e i valori enumerati). Si trovano nel repository Kysera sotto [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — scarica il file per la tua shell:

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

Il completamento copre anche i valori enumerati delle opzioni; ad esempio, `kysera init --database <TAB>` suggerisce `postgres mysql sqlite`.

## Supporto degli ambienti {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Database**: PostgreSQL, MySQL, SQLite
