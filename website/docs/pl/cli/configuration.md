---
title: "Konfiguracja"
description: "Dokumentacja konfiguracji CLI"
slug: "/pl/docs/cli/configuration"
locale: "pl"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Konfiguracja {#configuration}

Dokumentacja pliku konfiguracyjnego Kysera CLI.

## Pierwszeństwo {#precedence}

Ustawienia są rozwiązywane w następującej kolejności — wcześniejsze źródła mają pierwszeństwo:

1. **Flagi wiersza poleceń** (`--config`, `-s/--schema`, ...)
2. **Zmienne środowiskowe** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **Plik `.env`** w katalogu roboczym — ładowany automatycznie do środowiska, ale **nigdy nie nadpisuje** zmiennych, które są już ustawione
4. **Plik konfiguracyjny** (`kysera.config.ts` i pokrewne)
5. **Wbudowane wartości domyślne**

Dwie zmienne środowiskowe są traktowane w szczególny sposób:

- **`DATABASE_URL`** nadpisuje połączenie z pliku konfiguracyjnego. Dialekt jest pobierany z `database.dialect`, jeśli został skonfigurowany; w przeciwnym razie jest wykrywany na podstawie adresu URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` lub rozszerzenia `.db`/`.sqlite`). Jeśli żadna z metod nie pozwoli ustalić dialektu, polecenie kończy się błędem konfiguracji.
- **`KYSERA_CONFIG`** wskazuje plik konfiguracyjny do załadowania, gdy nie podano `--config`.

## Plik konfiguracyjny {#configuration-file}

CLI przeszukuje bieżący katalog, a następnie kolejne katalogi nadrzędne w poszukiwaniu pierwszego pasującego pliku:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Przekaż `--config <path>` (lub ustaw `KYSERA_CONFIG`), aby użyć innego, konkretnego pliku. Ścieżki względne wewnątrz pliku (`migrations.directory`, `generate.*`, `testing.*`) są rozwiązywane względem katalogu pliku konfiguracyjnego, a nie katalogu roboczego.

Utwórz `kysera.config.ts` w katalogu głównym projektu. Zwykły eksport domyślny działa poprawnie. Aby uzyskać sprawdzanie typów podczas edycji, użyj funkcji pomocniczej `defineConfig` z tego pakietu.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` zwraca przekazany obiekt bez zmian. CLI waliduje plik i stosuje wartości domyślne podczas jego ładowania. `KyseraConfigInput` opisuje dane wejściowe, a `KyseraConfig` opisuje wynik po parsowaniu. Ten sam pakiet eksportuje [`SeedContext`](/pl/docs/cli/db#seed-file-structure) dla funkcji seedujących. Zaimportowanie tych helperów pozostawia parser poleceń bezczynnym.

## Pełna konfiguracja {#full-configuration}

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

## Konfiguracja bazy danych {#database-configuration}

`connection` akceptuje adres URL lub obiekt. Gdy go brakuje, PostgreSQL i MySQL odczytują `host`, `port`, `database`, `user`, `password` oraz `ssl` bezpośrednio z `database`. Podane połączenie ma pierwszeństwo w zakresie punktu końcowego i poświadczeń. MySQL zachowuje skonfigurowane ustawienia zaufania, gdy `DATABASE_URL` zastępuje punkt końcowy.

### Uwierzytelnianie MySQL {#mysql-authentication}

W mysql2 3.27 wtyczki SHA-2 dla MySQL mogą wymagać pełnego uwierzytelniania przy pierwszym połączeniu lub po restarcie serwera. W przypadku serwera zdalnego użyj TLS. Kysera włącza weryfikację certyfikatu i nazwy hosta za pomocą `ssl: true` lub obiektu opcji TLS. Ustaw `ca` na zawartość zaufanego certyfikatu CA w formacie PEM dla prywatnego urzędu certyfikacji.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Jeśli skonfigurowany adres URL MySQL zawiera `?ssl=true`, zastąpienie punktu końcowego przez `DATABASE_URL` zachowuje weryfikację certyfikatu i nazwy hosta.

Na przykład `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` używa hasła `p@ss#word`. Zakoduj procentowo nazwę użytkownika, hasło oraz nazwę bazy danych oddzielnie. Kysera dekoduje każdy z tych elementów jednokrotnie. Klucze i dane CA trzymaj poza adresem URL. Nieobsługiwane parametry TLS, wyłączone sprawdzanie certyfikatów oraz automatyczne pobieranie klucza publicznego powodują błąd konfiguracji.

W przypadku odizolowanego serwera bez TLS uzyskaj jego klucz publiczny RSA od zaufanego administratora lub z systemu wdrożeniowego. Przekaż tekst PEM jako `database.serverPublicKey` lub `database.connection.serverPublicKey` w obiekcie. Przypinanie klucza (pinning) chroni wyłącznie wymianę hasła. Zapytania SQL i wyniki pozostają nieszyfrowane.

Nowe projekty MySQL tworzone przez `kysera init` domyślnie używają zweryfikowanego TLS. Wygenerowana dla nich konfiguracja CLI oraz pula aplikacji odczytują `MYSQL_SSL_CA` i `MYSQL_SERVER_PUBLIC_KEY` jako zawartość PEM. Aby używać przypiętego uwierzytelniania bez TLS, ustaw `MYSQL_TRANSPORT=pinned`, podaj `MYSQL_SERVER_PUBLIC_KEY` i pozostaw `MYSQL_SSL_CA` nieustawione. Podanie samego klucza utrzymuje TLS włączone. Istniejące projekty muszą jawnie odwoływać się do tych zmiennych środowiskowych we własnej konfiguracji.

### Łańcuch połączenia {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Zmienne środowiskowe są interpolowane przy użyciu składni `${VAR}` lub `$VAR`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Obiekt połączenia {#connection-object}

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

### Pola strukturalne (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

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

### PostgreSQL ze schematem (Multi-Tenant) {#postgresql-with-schema-multi-tenant}

Dla aplikacji multi-tenant wykorzystujących wzorzec schema-per-tenant:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Nadpisanie schematu"}
Opcja CLI `--schema` zawsze ma pierwszeństwo przed ustawieniem w pliku konfiguracyjnym. Pozwala to wykonywać operacje na różnych schematach bez modyfikowania konfiguracji:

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

## Konfiguracja migracji {#migrations-configuration}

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
`kysera migrate create` domyślnie zapisuje w `./migrations`. Ustaw `--dir` lub jego alias `--directory`, aby wybrać inną lokalizację. Jawne `--dir` ma pierwszeństwo, a to polecenie ignoruje `migrations.directory`. Wszystkie pozostałe polecenia `migrate` respektują konfigurację.
:::

## Generowanie kodu {#code-generation}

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

## Konfiguracja testów {#testing-configuration}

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

## Konfiguracja wtyczek {#plugin-configuration}

Klucze wtyczek to `softDelete`, `timestamps`, `audit` oraz `rls`.

### Miękkie usuwanie {#soft-delete}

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

### Znaczniki czasu {#timestamps}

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

### Audyt {#audit}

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

### Zabezpieczenia na poziomie wiersza {#row-level-security}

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

## Konfiguracja logowania {#logging-configuration}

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

## Konfiguracja monitorowania stanu {#health-configuration}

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

## Zmienne środowiskowe {#environment-variables}

Używaj zmiennych środowiskowych do przechowywania poufnych danych — poprzez `process.env` w konfiguracji TypeScript albo interpolację `${VAR}` w łańcuchach połączenia:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title="Plik .env jest ładowany automatycznie"}
Podczas uruchamiania CLI ładuje plik `.env` z bieżącego katalogu roboczego (jeśli istnieje), dzięki czemu zarówno interpolacja `${VAR}`, jak i `process.env` w konfiguracji TypeScript widzą jego wartości. Zmienne już ustawione w rzeczywistym środowisku **nigdy nie są nadpisywane** przez `.env` — wartości dostarczone przez CI zawsze wygrywają.
:::

Najszybsza konfiguracja bez dodatkowych ustawień często w ogóle nie zawiera `connection` w pliku:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` nadpisuje dowolne połączenie określone w pliku konfiguracyjnym (zobacz [Pierwszeństwo](#precedence)).

## Wiele środowisk {#multiple-environments}

Nazwy lokalnych baz danych podawaj jawnie. Odrzucaj nieznane `NODE_ENV` przed indeksowaniem konfiguracji i wymagaj nazwy hosta oraz bazy produkcyjnej wyłącznie w środowisku produkcyjnym.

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

## Konfiguracja TypeScript {#typescript-configuration}

Plik konfiguracyjny wykorzystuje TypeScript. Upewnij się, że Twój `tsconfig.json` go obsługuje:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## Nadpisywanie z poziomu CLI {#cli-overrides}

Opcje wiersza poleceń nadpisują plik konfiguracyjny:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
