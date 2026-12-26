---
title: "Node.js, Bun e Deno"
description: "Eseguire Kysera su diversi runtime JavaScript: cosa è garantito, cosa è testato e configurazione per singolo runtime"
slug: "/it/docs/guides/runtimes"
locale: "it"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun e Deno {#node-js-bun-and-deno}

Kysera supporta tutti e tre i principali runtime JavaScript lato server. Questa guida spiega cosa significa concretamente "cross-runtime" per questi pacchetti, quali parti dipendono dal runtime (principalmente i driver) e come configurare l'avvio di ciascun runtime.

## Cosa significa cross-runtime in questo contesto {#what-cross-runtime-means-here}

- **Solo ESM.** Ogni pacchetto distribuisce `"type": "module"` con esportazioni esclusivamente ESM, senza build CommonJS.
- **Build indipendenti dalla piattaforma.** I pacchetti vengono impacchettati come semplice ESM moderno, senza shim specifici per Node o codice di interoperabilità CJS integrato; tutto ciò che è specifico del runtime (moduli built-in di Node, driver di database) resta esterno al bundle.
- **Kysely è una peer dependency delle 13 librerie.** Installalo insieme al driver del tuo database. La CLI dichiara direttamente Kysely e i driver supportati.
- **I moduli built-in di Node sono usati con parsimonia e con il prefisso `node:`**, che Node, Bun e Deno risolvono tutti:
  - `node:crypto` supporta la paginazione con cursore firmato in `@kysera/core/cursor-crypto` e la validazione delle chiavi pubbliche nella CLI e in `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` in `@kysera/rls` per la propagazione del contesto. Supportato da tutti e tre i runtime.
- **Rilevamento del runtime anziché supposizioni sul runtime** dove l'ambiente differisce concretamente: `getEnv` (sotto) per le variabili d'ambiente e gli helper di arresto di `@kysera/infra`, che verificano il supporto ai segnali di processo e ricadono su un avviso più arresto manuale (`createShutdownController`) quando non è disponibile.

Le librerie dichiarano **Node.js >= 22** e **Bun >= 1.0**. La CLI e i progetti che genera richiedono **Node.js >= 22.18.0**. Deno non ha un equivalente di `engines`; si presuppone l'uso di versioni recenti di Deno con supporto agli specificatori `npm:`.

### Testato vs. funzionamento atteso {#tested-vs-expected-to-work}

Per essere precisi sulle garanzie offerte:

- La suite di test completa (unit test + integrazione multi-database su PostgreSQL, MySQL e SQLite) viene eseguita sotto **Node.js**; la CI usa Node 22.x e 24.x.
- **Bun** e **Deno** vengono verificati tramite lo stesso smoke test (`test/runtime-compatibility.mjs`), che importa tutti e 13 i pacchetti in ciascun runtime ed esercita le funzionalità sensibili al runtime (firma dei cursori con `node:crypto`, contesto RLS con `node:async_hooks`):

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- I **driver** di database sono esercitati dalla suite automatizzata solo su Node. Su Bun e Deno i driver elencati sotto dovrebbero funzionare secondo il rispettivo supporto del runtime, ma non fanno parte della matrice automatizzata di questo repository.

## Variabili d'ambiente: `getEnv` {#environment-variables-getenv}

`getEnv` di `@kysera/core` legge le variabili d'ambiente su qualsiasi runtime (`process.env` su Node.js e Bun, `Deno.env.get()` su Deno) e restituisce `undefined` (invece di sollevare un'eccezione) nei browser o quando Deno viene eseguito senza `--allow-env`:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## I driver sono la parte specifica del runtime {#drivers-are-the-runtime-specific-part}

Kysera di per sé è agnostico rispetto al dialetto; i vincoli di runtime derivano dai dialetti di Kysely e dai relativi driver sottostanti. Kysely 0.29 include `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (handle compatibili con `better-sqlite3`) e `MssqlDialect` (`tedious` + `tarn`).

| Dialetto / driver                  | Node.js ≥ 22          | Bun ≥ 1.0                         | Deno                                       |
| ---------------------------------- | --------------------- | --------------------------------- | ------------------------------------------ |
| `PostgresDialect` + `pg`           | Testato in questo repo | Funzionamento atteso              | Funzionamento atteso tramite `npm:pg`      |
| `SqliteDialect` + `better-sqlite3` | Testato in questo repo | Funzionamento atteso (Node-API)   | Sconsigliato (addon nativo)                |
| `MysqlDialect` + `mysql2`          | Testato in questo repo | Funzionamento atteso              | Non trattato qui                           |
| `MssqlDialect` + `tedious`         | Supportato            | Non trattato qui                  | Non trattato qui                           |

:::tip

Su Bun, preferisci `better-sqlite3` per SQLite: è il driver utilizzato dalle suite di test di questo stesso repository e Bun lo carica come un normale modulo Node-API. Il modulo integrato `bun:sqlite` di Bun richiede un dialetto Kysely di terze parti che questo progetto non utilizza né testa; se decidi di adottarne uno, validalo personalmente sul tuo carico di lavoro.

:::

Su Deno, evita gli addon nativi: scegli un database di rete (PostgreSQL tramite `npm:pg` è la strada più diretta) invece di SQLite.

## Bootstrap per singolo runtime {#per-runtime-bootstrap}

Lo stesso codice Kysera funziona ovunque; cambiano soltanto l'import del driver e la configurazione della connessione.

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (SQLite tramite better-sqlite3) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Esegui con `bun run app.ts`: non serve alcuna fase di build, perché Bun esegue direttamente TypeScript.

### Deno (PostgreSQL tramite specificatori npm:) {#deno-postgresql-via-npm-specifiers}

Indirizza il file `.npmrc` del tuo progetto verso il [registro Omnitron](/it/docs/getting-started#prerequisites) prima di risolvere gli import `npm:`. Esegui il commit del lockfile Deno risultante.

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Per progetti più grandi, sposta gli specificatori `npm:` nella mappa `imports` di `deno.json` così che i file sorgente usino import semplici `kysely` / `@kysera/*` e restino portabili tra i runtime.

Due note su Deno:

- `getEnv` richiede `--allow-env`; senza questo flag, restituisce `undefined` invece di sollevare un'eccezione.
- Deno richiede il prefisso `node:` sugli import built-in. Le build pubblicate di Kysera lo garantiscono già — uno step di post-build ripristina i prefissi rimossi dal bundler — quindi `@kysera/core/cursor-crypto` e `@kysera/rls` si caricano senza problemi in Deno.

## Risorse correlate {#related}

- [Guida introduttiva](/it/docs/getting-started)
- [Configurazione multi-database](/it/docs/guides/multi-database) — configurazione approfondita della connessione per singolo dialetto
- [Operazioni in produzione](/it/docs/guides/production) — health check, resilienza, arresto controllato
- [Risoluzione dei problemi](/it/docs/guides/troubleshooting)
