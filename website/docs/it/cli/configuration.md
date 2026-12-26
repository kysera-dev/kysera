---
title: "Configurazione"
description: "Riferimento per la configurazione della CLI"
slug: "/it/docs/cli/configuration"
locale: "it"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Configurazione {#configuration}

Riferimento per il file di configurazione della CLI di Kysera.

## Precedenza {#precedence}

Le impostazioni vengono risolte in questo ordine — le fonti precedenti hanno la precedenza:

1. **Flag da riga di comando** (`--config`, `-s/--schema`, ...)
2. **Variabili d'ambiente** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **File `.env`** nella directory di lavoro — caricato automaticamente nell'ambiente, ma **non sovrascrive mai** le variabili già impostate
4. **File di configurazione** (`kysera.config.ts` e simili)
5. **Valori predefiniti integrati**

Due variabili d'ambiente ricevono un trattamento speciale:

- **`DATABASE_URL`** sovrascrive la connessione definita nel file di configurazione. Il dialetto viene letto da `database.dialect` quando configurato, altrimenti viene rilevato dall'URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` o un'estensione `.db`/`.sqlite`); se nessuno dei due fornisce un dialetto, il comando fallisce con un errore di configurazione.
- **`KYSERA_CONFIG`** indica il file di configurazione da caricare quando `--config` non è specificato.

## File di configurazione {#configuration-file}

La CLI cerca nella directory corrente e poi in ciascuna directory padre il primo file corrispondente:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Passa `--config <path>` (o imposta `KYSERA_CONFIG`) per usare invece un file specifico. I percorsi relativi all'interno del file (`migrations.directory`, `generate.*`, `testing.*`) vengono risolti rispetto alla directory del file di configurazione, non alla directory di lavoro.

Crea `kysera.config.ts` nella root del progetto. Un semplice export di default funziona già. Per avere il controllo dei tipi durante la modifica, usa l'helper `defineConfig` del pacchetto.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` restituisce l'oggetto fornito invariato. La CLI valida il file e applica i valori predefiniti durante il caricamento. `KyseraConfigInput` descrive l'input e `KyseraConfig` descrive il risultato analizzato. Lo stesso pacchetto esporta [`SeedContext`](/it/docs/cli/db#seed-file-structure) per le funzioni di seed. L'importazione di questi helper lascia inattivo il parser dei comandi.

## Configurazione completa {#full-configuration}

```typescript example
export default {
  // Database connection
  database: {
    dialect: 'postgres', // postgres | mysql | sqlite

    // Primary form: connection string or object.
    // ${VAR} and $VAR are interpolated from the environment.
    connection: '${DATABASE_URL}',

    schema: 'public', // PostgreSQL schema (default: 'public')
    pool: {
      min: 2,
      max: 10
    },
    debug: false
  },

  // Migrations
  migrations: {
    directory: './migrations',
    pattern: '{timestamp}_{name}.ts',
    tableName: 'migrations', // default: 'migrations' (same as the library runner)
    lockTable: true,
    lockTimeout: 10000
  },

  // Code generation
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas',
    migrations: './migrations',
    style: {
      quotes: 'single', // single | double
      semi: false,
      indent: 2,
      trailingComma: 'es5' // none | es5 | all
    }
  },

  // Testing
  testing: {
    seeds: './tests/seeds',
    fixtures: './tests/fixtures',
    isolation: {
      useTransactions: true,
      resetSequences: true
    }
  },

  // Plugins
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at'
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: false
    },
    rls: {
      enabled: false
    }
  },

  // Logging
  logging: {
    level: 'info', // debug | info | warn | error
    format: 'pretty', // pretty | json
    destinations: [{ type: 'console' }]
  },

  // Health checks
  health: {
    enabled: true,
    interval: 60000,
    slowQueryThreshold: 100
  }
}
```

## Configurazione del database {#database-configuration}

`connection` accetta un URL o un oggetto. Quando è assente, PostgreSQL e MySQL leggono `host`, `port`, `database`, `user`, `password` e `ssl` direttamente da `database`. Una connessione fornita ha la precedenza per endpoint e credenziali. MySQL mantiene le impostazioni di attendibilità configurate quando `DATABASE_URL` sostituisce l'endpoint.

### Autenticazione MySQL {#mysql-authentication}

Con mysql2 3.27, i plugin SHA-2 di MySQL possono richiedere l'autenticazione completa alla prima connessione o dopo un riavvio del server. Per un server remoto, usa TLS. Kysera abilita la verifica del certificato e del nome host con `ssl: true` o un oggetto di opzioni TLS. Imposta `ca` sul contenuto di un certificato CA attendibile in formato PEM per una certification authority privata.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Se l'URL MySQL configurato include `?ssl=true`, la sostituzione dell'endpoint con `DATABASE_URL` preserva la verifica del certificato e del nome host.

Ad esempio, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` usa la password `p@ss#word`. Applica il percent-encoding separatamente a nome utente, password e nome del database. Kysera decodifica ciascuno una sola volta. Mantieni chiavi e dati della CA fuori dall'URL. Parametri TLS non supportati, controlli dei certificati disabilitati e recupero automatico della chiave pubblica producono un errore di configurazione.

Per un server isolato senza TLS, ottieni la sua chiave pubblica RSA da un amministratore attendibile o dal sistema di deployment. Passa il testo PEM come `database.serverPublicKey` o `database.connection.serverPublicKey` in un oggetto. Il pinning protegge solo lo scambio della password. Le istruzioni SQL e i risultati rimangono non crittografati.

I nuovi progetti MySQL creati con `kysera init` usano TLS verificato per impostazione predefinita. La configurazione CLI e il pool applicativo generati leggono `MYSQL_SSL_CA` e `MYSQL_SERVER_PUBLIC_KEY` come contenuti PEM. Per usare l'autenticazione con pinning senza TLS, imposta `MYSQL_TRANSPORT=pinned`, fornisci `MYSQL_SERVER_PUBLIC_KEY` e lascia `MYSQL_SSL_CA` non impostata. Fornire solo una chiave mantiene TLS abilitato. I progetti esistenti devono fare riferimento esplicitamente a queste variabili d'ambiente nella propria configurazione.

### Stringa di connessione {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Le variabili d'ambiente vengono interpolate con la sintassi `${VAR}` o `$VAR`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Oggetto di connessione {#connection-object}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: {
      host: 'localhost',
      port: 5432,
      database: 'myapp',
      user: 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      ssl: true
    }
  }
}
```

### Campi strutturati (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: 'localhost',
    port: 5432,
    database: 'myapp',
    user: 'postgres',
    password: process.env.DB_PASSWORD,
    ssl: true,
    schema: 'public', // Default schema for operations
    pool: { min: 2, max: 10 }
  }
}
```

### PostgreSQL con schema (Multi-Tenant) {#postgresql-with-schema-multi-tenant}

Per applicazioni multi-tenant che adottano il pattern schema-per-tenant:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Sovrascrittura dello schema"}
L'opzione `--schema` della CLI ha sempre la precedenza sull'impostazione del file di configurazione. Questo ti permette di eseguire operazioni su schemi diversi senza modificare la configurazione:

```bash
# Run migrations on tenant schema
kysera migrate up --schema tenant_acme

# List tables in specific schema
kysera db tables --schema auth
```
:::

### MySQL {#mysql}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'mysql',
  host: 'localhost',
  port: 3306,
  database: 'myapp',
  user: 'root',
  password: 'secret'
}
```

### SQLite {#sqlite}

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'sqlite',
  database: './data/app.db'
}
```

## Configurazione delle migrazioni {#migrations-configuration}

<!-- doc-snippet: skip -->
```typescript
migrations: {
  directory: './migrations',        // Migration file location
  pattern: '{timestamp}_{name}.ts', // Filename pattern
  tableName: 'migrations',          // Tracking table (default: 'migrations')
  schema: 'public',                 // PostgreSQL schema for the tracking table
  lockTable: true,                  // Serialize concurrent runs via a database
                                    // advisory lock (postgres/mysql; sqlite is
                                    // single-writer anyway). false = unsafe
  lockTimeout: 10000,               // Max wait for the advisory lock, in ms
  templates: {
    create: './templates/migration.ts', // Optional custom templates
    table: './templates/table.ts'
  }
}
```

:::note
`kysera migrate create` scrive in `./migrations` per impostazione predefinita. Imposta `--dir` o il suo alias `--directory` per scegliere un'altra posizione. Un `--dir` esplicito ha la precedenza e questo comando ignora `migrations.directory`. Tutti gli altri comandi di migrazione rispettano la configurazione.
:::

## Generazione del codice {#code-generation}

<!-- doc-snippet: skip -->
```typescript
generate: {
  repositories: './src/repositories', // Repository output directory
  models: './src/models',             // Model output directory
  schemas: './src/schemas',           // Zod schema output directory
  migrations: './migrations',         // Generated migration directory
  style: {
    quotes: 'single',
    semi: false,
    indent: 2,
    trailingComma: 'es5'
  },
  templates: {
    repository: './templates/repository.ts', // Optional custom templates
    model: './templates/model.ts',
    schema: './templates/schema.ts'
  }
}
```

## Configurazione dei test {#testing-configuration}

<!-- doc-snippet: skip -->
```typescript
testing: {
  database: '${TEST_DATABASE_URL}', // Optional dedicated test database
  seeds: './tests/seeds',
  fixtures: './tests/fixtures',
  isolation: {
    useTransactions: true,            // Wrap tests in rolled-back transactions
    truncateTables: ['users', 'posts'], // Tables to truncate between tests
    resetSequences: true              // Reset auto-increment sequences
  }
}
```

## Configurazione dei plugin {#plugin-configuration}

Le chiavi dei plugin sono `softDelete`, `timestamps`, `audit` e `rls`.

### Soft Delete {#soft-delete}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  softDelete: {
    enabled: true,
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']      // Only these tables
  }
}
```

### Timestamps {#timestamps}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  timestamps: {
    enabled: true,
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at',
    dateFormat: 'iso'               // iso | unix | date
  }
}
```

### Audit {#audit}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  audit: {
    enabled: true,
    auditTable: 'audit_logs',
    excludeTables: ['audit_logs', 'sessions']
  }
}
```

### Row-Level Security {#row-level-security}

<!-- doc-snippet: skip -->
```typescript
plugins: {
  rls: {
    enabled: true,
    bypassRoles: ['admin'],
    requireContext: true,
    defaultDeny: true
  }
}
```

## Configurazione del logging {#logging-configuration}

<!-- doc-snippet: skip -->
```typescript
logging: {
  level: 'info',    // debug | info | warn | error
  format: 'pretty', // pretty | json
  destinations: [
    { type: 'console' },
    { type: 'file', path: './logs/kysera.log' }
  ],
  queries: {
    enabled: false,
    slowQueryThreshold: 100, // ms
    includeParams: false
  }
}
```

## Configurazione di Health {#health-configuration}

<!-- doc-snippet: skip -->
```typescript
health: {
  enabled: true,
  interval: 60000,          // Check interval in ms
  slowQueryThreshold: 100,  // ms
  collectMetrics: true,
  metricsRetention: 3600000 // ms
}
```

## Variabili d'ambiente {#environment-variables}

Usa le variabili d'ambiente per i dati sensibili — tramite `process.env` in una configurazione TypeScript oppure tramite interpolazione `${VAR}` nelle stringhe di connessione:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env viene caricato automaticamente"}
All'avvio la CLI carica un file `.env` dalla directory di lavoro corrente (se presente), così sia l'interpolazione `${VAR}` sia `process.env` in una configurazione TypeScript ne vedono i valori. Le variabili già impostate nell'ambiente reale non vengono **mai sovrascritte** da `.env` — i valori forniti dalla CI vincono sempre.
:::

La configurazione zero-config più rapida consiste spesso nel non inserire affatto `connection` nel file:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` sovrascrive qualsiasi connessione specificata nel file di configurazione (vedi [Precedenza](#precedence)).

## Ambienti multipli {#multiple-environments}

Mantieni espliciti i nomi dei database locali. Rifiuta un `NODE_ENV` sconosciuto prima di indicizzare la configurazione e richiedi l'host e il nome del database di produzione solo in produzione.

```typescript example standalone
import { defineConfig } from '@kysera/cli'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error('Missing ' + name)
  return value
}

const env = process.env['NODE_ENV'] ?? 'development'
if (env !== 'development' && env !== 'test' && env !== 'production') {
  throw new Error('Unsupported NODE_ENV: ' + env)
}

const local = {
  development: { host: 'localhost', database: 'myapp_dev' },
  test: { host: 'localhost', database: 'myapp_test' }
}

export default defineConfig({
  database: {
    dialect: 'postgres',
    ...(env === 'production'
      ? { host: required('DB_HOST'), database: required('DB_NAME') }
      : local[env]),
    user: required('DB_USER'),
    password: required('DB_PASSWORD')
  }
})
```

## Configurazione TypeScript {#typescript-configuration}

Il file di configurazione usa TypeScript. Assicurati che il tuo `tsconfig.json` lo supporti:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## Sovrascritture da CLI {#cli-overrides}

Le opzioni da riga di comando sovrascrivono il file di configurazione:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
