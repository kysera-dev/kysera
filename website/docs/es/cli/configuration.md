---
title: "Configuración"
description: "Referencia de configuración de la CLI"
slug: "/es/docs/cli/configuration"
locale: "es"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Configuración {#configuration}

Referencia del archivo de configuración de la CLI de Kysera.

## Precedencia {#precedence}

Los ajustes se resuelven en este orden (las fuentes anteriores tienen prioridad):

1. **Opciones de línea de comandos** (`--config`, `-s/--schema`, ...)
2. **Variables de entorno** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **Archivo `.env`** en el directorio de trabajo: se carga automáticamente en el entorno, pero **nunca sobrescribe** las variables que ya estén definidas
4. **Archivo de configuración** (`kysera.config.ts` y equivalentes)
5. **Valores predeterminados integrados**

Dos variables de entorno reciben un tratamiento especial:

- **`DATABASE_URL`** sobrescribe la conexión del archivo de configuración. El dialecto se toma de `database.dialect` cuando está configurado; de lo contrario, se detecta a partir de la URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` o una extensión `.db`/`.sqlite`). Si ninguno determina un dialecto, el comando falla con un error de configuración.
- **`KYSERA_CONFIG`** indica el archivo de configuración que debe cargarse cuando no se especifica `--config`.

## Archivo de configuración {#configuration-file}

La CLI busca en el directorio actual y luego en cada directorio padre el primer archivo coincidente:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Pasa `--config <path>` (o define `KYSERA_CONFIG`) para usar un archivo específico en su lugar. Las rutas relativas dentro del archivo (`migrations.directory`, `generate.*`, `testing.*`) se resuelven respecto al directorio del archivo de configuración, no respecto al directorio de trabajo.

Crea `kysera.config.ts` en la raíz del proyecto. Una exportación por defecto simple funciona. Para obtener comprobación de tipos mientras editas, usa el helper `defineConfig` del paquete.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` devuelve el objeto proporcionado sin modificarlo. La CLI valida el archivo y aplica los valores predeterminados al cargarlo. `KyseraConfigInput` describe la entrada y `KyseraConfig` describe el resultado analizado. El mismo paquete exporta [`SeedContext`](/es/docs/cli/db#seed-file-structure) para funciones de seed. Importar estos helpers deja inactivo el analizador de comandos.

## Configuración completa {#full-configuration}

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

## Configuración de la base de datos {#database-configuration}

`connection` acepta una URL o un objeto. Cuando no está presente, PostgreSQL y MySQL leen `host`, `port`, `database`, `user`, `password` y `ssl` directamente desde `database`. Una conexión proporcionada tiene prioridad para el punto de conexión y las credenciales. MySQL conserva los ajustes de confianza configurados cuando `DATABASE_URL` reemplaza el punto de conexión.

### Autenticación de MySQL {#mysql-authentication}

Con mysql2 3.27, los plugins SHA-2 de MySQL pueden requerir autenticación completa en la primera conexión o tras reiniciar el servidor. Para un servidor remoto, usa TLS. Kysera habilita la verificación de certificado y de nombre de host con `ssl: true` o un objeto de opciones TLS. Establece `ca` con el contenido de un certificado de CA de confianza en formato PEM para una autoridad de certificación privada.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Si la URL de MySQL configurada incluye `?ssl=true`, reemplazar el punto de conexión con `DATABASE_URL` conserva la verificación de certificado y de nombre de host.

Por ejemplo, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` usa la contraseña `p@ss#word`. Codifica en porcentaje el nombre de usuario, la contraseña y el nombre de la base de datos por separado. Kysera decodifica cada uno una sola vez. Mantén las claves y los datos de la CA fuera de la URL. Los parámetros TLS no admitidos, las comprobaciones de certificados deshabilitadas y la recuperación automática de claves públicas producen un error de configuración.

Para un servidor aislado sin TLS, obtén su clave pública RSA de un administrador de confianza o del sistema de despliegue. Pasa el texto PEM como `database.serverPublicKey` o `database.connection.serverPublicKey` en un objeto. El fijado de clave protege únicamente el intercambio de contraseñas. Las sentencias SQL y los resultados permanecen sin cifrar.

Los proyectos nuevos de MySQL creados con `kysera init` usan TLS verificado de forma predeterminada. Su configuración de CLI y el pool de aplicación generados leen `MYSQL_SSL_CA` y `MYSQL_SERVER_PUBLIC_KEY` como contenido PEM. Para usar autenticación fijada sin TLS, establece `MYSQL_TRANSPORT=pinned`, proporciona `MYSQL_SERVER_PUBLIC_KEY` y deja `MYSQL_SSL_CA` sin definir. Proporcionar únicamente una clave mantiene TLS habilitado. Los proyectos existentes deben referenciar explícitamente estas variables de entorno en su propia configuración.

### Cadena de conexión {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Las variables de entorno se interpolan con la sintaxis `${VAR}` o `$VAR`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Objeto de conexión {#connection-object}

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

### Campos estructurados (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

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

### PostgreSQL con esquema (multitenant) {#postgresql-with-schema-multi-tenant}

Para aplicaciones multitenant que usan el patrón de esquema por inquilino:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Sobrescritura de esquema"}
La opción `--schema` de la CLI siempre tiene prioridad sobre el ajuste del archivo de configuración. Esto te permite ejecutar operaciones en diferentes esquemas sin modificar la configuración:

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

## Configuración de migraciones {#migrations-configuration}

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
`kysera migrate create` escribe en `./migrations` de forma predeterminada. Especifica `--dir` o su alias `--directory` para elegir otra ubicación. Un `--dir` explícito tiene prioridad y este comando ignora `migrations.directory`. Todos los demás comandos de migración respetan la configuración.
:::

## Generación de código {#code-generation}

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

## Configuración de pruebas {#testing-configuration}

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

## Configuración de plugins {#plugin-configuration}

Las claves de los plugins son `softDelete`, `timestamps`, `audit` y `rls`.

### Borrado lógico {#soft-delete}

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

### Marcas de tiempo {#timestamps}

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

### Auditoría {#audit}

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

### Seguridad a nivel de fila {#row-level-security}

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

## Configuración de registros {#logging-configuration}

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

## Configuración de estado de salud {#health-configuration}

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

## Variables de entorno {#environment-variables}

Usa variables de entorno para datos sensibles, ya sea mediante `process.env` en una configuración TypeScript o interpolación `${VAR}` en cadenas de conexión:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title=".env se carga automáticamente"}
Al iniciarse, la CLI carga un archivo `.env` del directorio de trabajo actual (si existe), de modo que tanto la interpolación `${VAR}` como `process.env` en una configuración TypeScript ven sus valores. Las variables ya definidas en el entorno real **nunca se sobrescriben** por `.env`; los valores proporcionados por CI siempre prevalecen.
:::

La configuración mínima sin ajustes suele consistir en no incluir `connection` en el archivo:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` sobrescribe cualquier conexión que especifique el archivo de configuración (consulta [Precedencia](#precedence)).

## Múltiples entornos {#multiple-environments}

Mantén explícitos los nombres de las bases de datos locales. Rechaza un `NODE_ENV` desconocido antes de indexar la configuración y exige el host de producción y el nombre de la base de datos solo en producción.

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

## Configuración de TypeScript {#typescript-configuration}

El archivo de configuración utiliza TypeScript. Asegúrate de que tu `tsconfig.json` lo admita:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## Sobrescrituras de la CLI {#cli-overrides}

Las opciones de línea de comandos sobrescriben el archivo de configuración:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
