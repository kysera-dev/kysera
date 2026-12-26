---
title: "init"
description: "Inizializza un nuovo progetto Kysera"
slug: "/it/docs/cli/init"
locale: "it"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Genera un progetto starter con la [CLI di Kysera](/it/docs/cli/overview#installation) utilizzando i prompt interattivi o le opzioni da riga di comando. La CLI scrive l'[URL del registry Omnitron](/it/docs/getting-started#prerequisites) nel file `.npmrc` del nuovo progetto. Scrive inoltre `pnpm-workspace.yaml` per pnpm o `.yarnrc.yml` per Yarn. Le impostazioni generate non contengono credenziali e lasciano intatta la configurazione utente.

Lo starter richiede Node.js 22.18.0 o versioni successive. Fissa i pacchetti Kysera alla versione della CLI e usa gli intervalli di dipendenze della CLI per Kysely e per il driver selezionato. I template TypeScript per PostgreSQL e SQLite includono i rispettivi tipi del driver.

La funzione generata `checkConnection()` esegue `SELECT 1`, che funziona anche prima della prima migrazione. Una query non riuscita fa uscire lo starter di base con un codice di stato diverso da zero, fa restituire HTTP 503 alla route di health REST e fa segnalare `unhealthy` al resolver di health GraphQL.

## Utilizzo {#usage}

```bash
kysera init [project-name]
```

Ometti il nome del progetto per la configurazione interattiva nel terminale. In uno script, passa esplicitamente il nome del progetto e le opzioni. `--json` non è supportato e fallisce prima che vengano scritti i file.

:::caution{title="Directory corrente"}
Una directory specificata per nome deve essere nuova o vuota. `kysera init .` può coesistere con file non correlati. Verifica i percorsi pianificati prima di scrivere e rifiuta di sovrascrivere file esistenti. Una configurazione del package manager, un lockfile o `node_modules` può causare `REGISTRY_CONFLICT`. In tal caso scegli una nuova directory.

Con Git abilitato, un file `.git` esistente o un target Git esplicito nell'ambiente causa `GIT_TARGET_CONFLICT`. L'inizializzazione tenta di effettuare il commit solo dei file generati. Usa `--no-git --no-install` per esaminarli prima di eseguire uno dei due passaggi. Se l'installer fallisce, correggi il problema segnalato ed esegui il comando di installazione del package manager selezionato nel progetto generato.
:::

## Opzioni {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## Template {#templates}

Gli alberi delle directory seguenti mostrano i template TypeScript. Tutti includono un modulo database e un file di ambiente di esempio. I progetti PostgreSQL e MySQL includono inoltre `SECURITY.md`.

### basic {#basic}

Configurazione minimale con i pacchetti core:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Configurazione API REST con Express.js:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Configurazione server GraphQL con Apollo:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Struttura di directory per monorepo:

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

Per il template monorepo, `--package-manager pnpm` aggiunge `apps/*` e `packages/*` a `pnpm-workspace.yaml`. Gli altri template pnpm usano `.`. Aggiungi la tua configurazione di Turbo se desideri l'orchestrazione dei task.

## Plugin disponibili {#available-plugins}

I pacchetti selezionati vengono aggiunti come dipendenze e contrassegnati come abilitati nella configurazione della CLI. Il modulo `database` dello starter crea un'istanza di Kysely. Registra i plugin con [`createExecutor`](/it/docs/api/executor) o [`createORM`](/it/docs/api/repository) per abilitarne il comportamento a runtime.

- `timestamps` - Gestione automatica di created_at/updated_at
- `soft-delete` - Funzionalità di eliminazione logica (soft delete)
- `audit` - Registrazione dei log di audit
- `rls` - Sicurezza a livello di riga (Row-level security)

## Esempi {#examples}

### Modalità interattiva {#interactive-mode}

```bash
kysera init
```

### Modalità non interattiva {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### Progetti JavaScript {#javascript-projects}

In Kysera 0.10.7, `--no-typescript` crea file sorgente JavaScript ESM, `kysera.config.js` ed `eslint.config.js`. Omette `tsconfig.json`, gli script di build e type-check TypeScript e le dipendenze di sviluppo solo per TypeScript. Le migrazioni generate usano il pattern `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

Lo script `migrate:create` generato passa `--no-ts`. Per un'invocazione diretta dalla CLI usa `kysera migrate create create_users --no-ts`. L'applicazione viene eseguita da `src/index.js` e `npm run dev` usa la modalità watch di Node.

## File generati {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

Lo stato delle migrazioni è tracciato nella tabella predefinita `migrations`; imposta `migrations.tableName` solo se te ne serve una diversa.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

Copia il file in `.env` e imposta le credenziali per un database esistente. La CLI legge `.env` nella directory di lavoro e preserva le variabili già impostate nell'ambiente. Lo starter standalone legge `process.env`. Per uno starter TypeScript compilato, carica il file esplicitamente quando esegui Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
