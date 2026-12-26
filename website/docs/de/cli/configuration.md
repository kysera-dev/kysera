---
title: "Konfiguration"
description: "Referenz für die CLI-Konfiguration"
slug: "/de/docs/cli/configuration"
locale: "de"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Konfiguration {#configuration}

Referenz für die Kysera-CLI-Konfigurationsdatei.

## Rangfolge {#precedence}

Einstellungen werden in folgender Reihenfolge aufgelöst — frühere Quellen haben Vorrang:

1. **Befehlszeilen-Flags** (`--config`, `-s/--schema`, ...)
2. **Umgebungsvariablen** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **`.env`-Datei** im Arbeitsverzeichnis — wird automatisch in die Umgebung geladen, **überschreibt jedoch niemals** bereits gesetzte Variablen
4. **Konfigurationsdatei** (`kysera.config.ts` und zugehörige Dateien)
5. **Integrierte Standardwerte**

Zwei Umgebungsvariablen werden gesondert behandelt:

- **`DATABASE_URL`** überschreibt die Verbindung aus der Konfigurationsdatei. Der Dialekt wird aus `database.dialect` übernommen, sofern konfiguriert, und andernfalls aus der URL abgeleitet (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` oder die Endung `.db`/`.sqlite`); liefert keine der beiden Quellen einen Dialekt, schlägt der Befehl mit einem Konfigurationsfehler fehl.
- **`KYSERA_CONFIG`** gibt die zu ladende Konfigurationsdatei an, wenn `--config` nicht übergeben wird.

## Konfigurationsdatei {#configuration-file}

Die CLI durchsucht das aktuelle Verzeichnis und anschließend jedes übergeordnete Verzeichnis nach der ersten passenden Datei:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Übergeben Sie `--config <path>` (oder setzen Sie `KYSERA_CONFIG`), um stattdessen eine bestimmte Datei zu verwenden. Relative Pfade innerhalb der Datei (`migrations.directory`, `generate.*`, `testing.*`) werden relativ zum Verzeichnis der Konfigurationsdatei aufgelöst, nicht relativ zum Arbeitsverzeichnis.

Erstellen Sie `kysera.config.ts` im Projektstammverzeichnis. Ein einfacher Default-Export funktioniert. Für die Typprüfung während der Bearbeitung nutzen Sie den `defineConfig`-Helfer des Pakets.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` gibt das übergebene Objekt unverändert zurück. Die CLI validiert die Datei und wendet beim Laden Standardwerte an. `KyseraConfigInput` beschreibt die Eingabe und `KyseraConfig` beschreibt das geparste Ergebnis. Dasselbe Paket exportiert [`SeedContext`](/de/docs/cli/db#seed-file-structure) für Seed-Funktionen. Der Import dieser Helfer lässt den Befehls-Parser unberührt.

## Vollständige Konfiguration {#full-configuration}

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

## Datenbankkonfiguration {#database-configuration}

`connection` akzeptiert eine URL oder ein Objekt. Fehlt es, lesen PostgreSQL und MySQL `host`, `port`, `database`, `user`, `password` und `ssl` direkt aus `database`. Eine angegebene Verbindung hat Vorrang für Endpunkt und Zugangsdaten. MySQL behält die konfigurierten Vertrauenseinstellungen bei, wenn `DATABASE_URL` den Endpunkt ersetzt.

### MySQL-Authentifizierung {#mysql-authentication}

Mit mysql2 3.27 können die SHA-2-Plugins von MySQL bei der ersten Verbindung oder nach einem Server-Neustart eine vollständige Authentifizierung erfordern. Verwenden Sie für einen Remote-Server TLS. Kysera aktiviert die Zertifikats- und Hostnamen-Überprüfung über `ssl: true` oder ein TLS-Optionsobjekt. Setzen Sie `ca` für eine private Zertifizierungsstelle auf den Inhalt eines vertrauenswürdigen CA-Zertifikats im PEM-Format.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Enthält die konfigurierte MySQL-URL `?ssl=true`, bleibt die Zertifikats- und Hostnamen-Überprüfung beim Ersetzen des Endpunkts durch `DATABASE_URL` erhalten.

Beispielsweise verwendet `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` das Passwort `p@ss#word`. Kodieren Sie Benutzername, Passwort und Datenbankname jeweils separat per Prozentkodierung. Kysera dekodiert jeden Wert einmal. Halten Sie Schlüssel und CA-Daten außerhalb der URL. Nicht unterstützte TLS-Parameter, deaktivierte Zertifikatsprüfungen und automatischer Abruf öffentlicher Schlüssel führen zu einem Konfigurationsfehler.

Für einen isolierten Server ohne TLS beziehen Sie dessen öffentlichen RSA-Schlüssel von einem vertrauenswürdigen Administrator oder Bereitstellungssystem. Übergeben Sie den PEM-Text als `database.serverPublicKey` oder `database.connection.serverPublicKey` in einem Objekt. Pinning schützt nur den Passwortaustausch. SQL-Anweisungen und Ergebnisse bleiben unverschlüsselt.

Neue von `kysera init` erstellte MySQL-Projekte verwenden standardmäßig verifiziertes TLS. Ihre generierte CLI-Konfiguration und ihr Anwendungs-Pool lesen `MYSQL_SSL_CA` und `MYSQL_SERVER_PUBLIC_KEY` als PEM-Inhalte. Um gepinnte Authentifizierung ohne TLS zu verwenden, setzen Sie `MYSQL_TRANSPORT=pinned`, geben `MYSQL_SERVER_PUBLIC_KEY` an und lassen `MYSQL_SSL_CA` ungesetzt. Die alleinige Angabe eines Schlüssels belässt TLS aktiviert. Bestehende Projekte müssen diese Umgebungsvariablen explizit in ihrer eigenen Konfiguration referenzieren.

### Verbindungszeichenkette {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Umgebungsvariablen werden mit der Syntax `${VAR}` oder `$VAR` interpoliert:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Verbindungsobjekt {#connection-object}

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

### Strukturierte Felder (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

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

### PostgreSQL mit Schema (Multi-Tenant) {#postgresql-with-schema-multi-tenant}

Für Multi-Tenant-Anwendungen nach dem Schema-per-Tenant-Muster:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Schema-Überschreibung"}
Die CLI-Option `--schema` hat stets Vorrang vor der Einstellung in der Konfigurationsdatei. So können Sie Operationen auf verschiedenen Schemas ausführen, ohne die Konfiguration zu ändern:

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

## Migrationskonfiguration {#migrations-configuration}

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
`kysera migrate create` schreibt standardmäßig nach `./migrations`. Setzen Sie `--dir` oder den Alias `--directory`, um einen anderen Speicherort zu wählen. Ein explizites `--dir` hat Vorrang, und dieser Befehl ignoriert `migrations.directory`. Alle anderen Migrate-Befehle berücksichtigen die Konfiguration.
:::

## Codegenerierung {#code-generation}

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

## Testkonfiguration {#testing-configuration}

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

## Plugin-Konfiguration {#plugin-configuration}

Plugin-Schlüssel sind `softDelete`, `timestamps`, `audit` und `rls`.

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

## Logging-Konfiguration {#logging-configuration}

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

## Health-Konfiguration {#health-configuration}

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

## Umgebungsvariablen {#environment-variables}

Verwenden Sie Umgebungsvariablen für sensible Daten — entweder über `process.env` in einer TypeScript-Konfiguration oder über `${VAR}`-Interpolation in Verbindungszeichenketten:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env wird automatisch geladen"}
Beim Start lädt die CLI eine `.env`-Datei aus dem aktuellen Arbeitsverzeichnis (falls vorhanden), sodass sowohl die `${VAR}`-Interpolation als auch `process.env` in einer TypeScript-Konfiguration deren Werte sehen. Bereits in der echten Umgebung gesetzte Variablen werden **niemals** durch `.env` überschrieben — von CI bereitgestellte Werte gewinnen immer.
:::

Das schnellste Zero-Config-Setup kommt oft ganz ohne `connection` in der Datei aus:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` überschreibt jede in der Konfigurationsdatei angegebene Verbindung (siehe [Rangfolge](#precedence)).

## Mehrere Umgebungen {#multiple-environments}

Halten Sie lokale Datenbanknamen explizit. Lehnen Sie eine unbekannte `NODE_ENV` ab, bevor Sie auf die Konfiguration zugreifen, und verlangen Sie den Produktions-Host und -Datenbanknamen nur in der Produktion.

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

## TypeScript-Konfiguration {#typescript-configuration}

Die Konfigurationsdatei verwendet TypeScript. Stellen Sie sicher, dass Ihre `tsconfig.json` dies unterstützt:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## CLI-Überschreibungen {#cli-overrides}

Befehlszeilenoptionen überschreiben die Konfigurationsdatei:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
