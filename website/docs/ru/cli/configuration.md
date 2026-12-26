---
title: "Конфигурация"
description: "Справочник по конфигурации Kysera CLI"
slug: "/ru/docs/cli/configuration"
locale: "ru"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Конфигурация {#configuration}

Справочник по файлу конфигурации Kysera CLI.

## Приоритет {#precedence}

Настройки разрешаются в следующем порядке — приоритет имеют более ранние источники:

1. **Флаги командной строки** (`--config`, `-s/--schema`, ...)
2. **Переменные окружения** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **Файл `.env`** в рабочей директории — загружается в окружение автоматически, но **никогда не перезаписывает** уже заданные переменные
4. **Файл конфигурации** (`kysera.config.ts` и аналогичные)
5. **Встроенные значения по умолчанию**

Особым образом обрабатываются две переменные окружения:

- **`DATABASE_URL`** переопределяет подключение из файла конфигурации. Диалект берётся из `database.dialect`, если он настроен, иначе определяется по URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` или расширению `.db`/`.sqlite`); если ни один из способов не позволяет определить диалект, команда завершается с ошибкой конфигурации.
- **`KYSERA_CONFIG`** задаёт путь к загружаемому файлу конфигурации, если не передан флаг `--config`.

## Файл конфигурации {#configuration-file}

CLI ищет первый подходящий файл в текущей директории, а затем последовательно в каждой родительской директории:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Передайте `--config <path>` (или задайте `KYSERA_CONFIG`), чтобы использовать конкретный файл. Относительные пути внутри файла (`migrations.directory`, `generate.*`, `testing.*`) разрешаются относительно директории файла конфигурации, а не рабочей директории.

Создайте файл `kysera.config.ts` в корне проекта. Подойдёт и обычный экспорт по умолчанию. Для проверки типов при редактировании используйте вспомогательную функцию `defineConfig` из пакета.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` возвращает переданный объект без изменений. CLI валидирует файл и применяет значения по умолчанию при его загрузке. Тип `KyseraConfigInput` описывает входную конфигурацию, а `KyseraConfig` — результат разбора. Тот же пакет экспортирует [`SeedContext`](/ru/docs/cli/db#seed-file-structure) для функций заполнения данными (seed). Импорт этих вспомогательных сущностей не запускает парсер команд.

## Полная конфигурация {#full-configuration}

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

## Конфигурация базы данных {#database-configuration}

`connection` принимает URL или объект. Если он отсутствует, PostgreSQL и MySQL считывают `host`, `port`, `database`, `user`, `password` и `ssl` напрямую из `database`. Переданный параметр `connection` имеет приоритет для адреса и учётных данных. MySQL сохраняет настроенные параметры доверия при замене адреса через `DATABASE_URL`.

### Аутентификация MySQL {#mysql-authentication}

В mysql2 3.27 плагины SHA-2 в MySQL могут требовать полной аутентификации при первом подключении или после перезапуска сервера. Для удалённого сервера используйте TLS. Kysera включает проверку сертификата и имени хоста при `ssl: true` или передаче объекта с параметрами TLS. Для частного центра сертификации передайте в `ca` содержимое доверенного сертификата CA в формате PEM.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Если настроенный URL MySQL содержит `?ssl=true`, замена адреса с помощью `DATABASE_URL` сохраняет проверку сертификата и имени хоста.

Например, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` использует пароль `p@ss#word`. Выполняйте процентное кодирование имени пользователя, пароля и имени базы данных по отдельности. Kysera декодирует каждое значение один раз. Храните ключи и данные CA вне URL. Неподдерживаемые параметры TLS, отключённая проверка сертификатов и автоматическое получение открытого ключа приводят к ошибке конфигурации.

Для изолированного сервера без TLS получите его открытый RSA-ключ от доверенного администратора или системы развёртывания. Передайте текст в формате PEM как `database.serverPublicKey` или `database.connection.serverPublicKey` в виде объекта. Закрепление ключа (pinning) защищает только обмен паролем. SQL-запросы и результаты остаются незашифрованными.

Новые проекты MySQL, созданные с помощью `kysera init`, по умолчанию используют проверяемый TLS. Сгенерированная конфигурация CLI и пул приложения считывают `MYSQL_SSL_CA` и `MYSQL_SERVER_PUBLIC_KEY` как содержимое PEM. Чтобы использовать аутентификацию с закреплённым ключом без TLS, задайте `MYSQL_TRANSPORT=pinned`, укажите `MYSQL_SERVER_PUBLIC_KEY` и оставьте `MYSQL_SSL_CA` незаданным. Указание только ключа оставляет TLS включённым. Существующие проекты должны явно ссылаться на эти переменные окружения в собственной конфигурации.

### Строка подключения {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Переменные окружения интерполируются с использованием синтаксиса `${VAR}` или `$VAR`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Объект подключения {#connection-object}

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

### Структурированные поля (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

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

### PostgreSQL со схемой (мультитенантность) {#postgresql-with-schema-multi-tenant}

Для мультитенантных приложений, использующих паттерн «отдельная схема на тенанта»:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Переопределение схемы"}
Параметр CLI `--schema` всегда имеет приоритет над настройкой в файле конфигурации. Это позволяет выполнять операции с разными схемами без изменения конфигурации:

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

## Конфигурация миграций {#migrations-configuration}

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
`kysera migrate create` по умолчанию записывает файлы в `./migrations`. Укажите `--dir` или его псевдоним `--directory`, чтобы выбрать другое расположение. Явно переданный флаг `--dir` имеет приоритет, и эта команда игнорирует `migrations.directory`. Все остальные команды миграции учитывают конфигурацию.
:::

## Генерация кода {#code-generation}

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

## Конфигурация тестирования {#testing-configuration}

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

## Конфигурация плагинов {#plugin-configuration}

Ключи плагинов: `softDelete`, `timestamps`, `audit` и `rls`.

### Мягкое удаление {#soft-delete}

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

### Временные метки {#timestamps}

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

### Аудит {#audit}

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

### Безопасность на уровне строк {#row-level-security}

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

## Конфигурация логирования {#logging-configuration}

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

## Конфигурация проверки работоспособности {#health-configuration}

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

## Переменные окружения {#environment-variables}

Используйте переменные окружения для конфиденциальных данных — через `process.env` в TypeScript-конфигурации или интерполяцию `${VAR}` в строках подключения:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title="Файл .env загружается автоматически"}
При запуске CLI загружает файл `.env` из текущей рабочей директории (если он существует), поэтому его значения доступны как при интерполяции `${VAR}`, так и через `process.env` в TypeScript-конфигурации. Переменные, уже заданные в реальном окружении, **никогда не перезаписываются** файлом `.env` — значения из CI всегда имеют приоритет.
:::

Самая быстрая настройка без конфигурации подключения часто вообще не требует `connection` в файле:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` переопределяет любое подключение, указанное в файле конфигурации (см. [Приоритет](#precedence)).

## Несколько окружений {#multiple-environments}

Указывайте имена локальных баз данных явно. Отклоняйте неизвестное значение `NODE_ENV` до индексации конфигурации и требуйте имя хоста и базы данных production-среды только в production.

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

## Конфигурация TypeScript {#typescript-configuration}

Файл конфигурации использует TypeScript. Убедитесь, что ваш `tsconfig.json` поддерживает его:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## Переопределения через CLI {#cli-overrides}

Параметры командной строки переопределяют файл конфигурации:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
