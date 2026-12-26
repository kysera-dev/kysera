---
title: "Конфігурація"
description: "Довідник конфігурації CLI"
slug: "/uk/docs/cli/configuration"
locale: "uk"
canonicalId: "cli/configuration"
canonicalSha256: "0637912703e9fc42"
---

# Конфігурація {#configuration}

Довідник конфігураційного файлу Kysera CLI.

## Пріоритет налаштувань {#precedence}

Налаштування визначаються в такому порядку — джерела вище мають вищий пріоритет:

1. **Прапорці командного рядка** (`--config`, `-s/--schema`, ...)
2. **Змінні середовища** (`DATABASE_URL`, `KYSERA_CONFIG`)
3. **Файл `.env`** у робочому каталозі — завантажується в середовище автоматично, але **ніколи не перевизначає** змінні, які вже встановлено
4. **Конфігураційний файл** (`kysera.config.ts` та аналогічні)
5. **Вбудовані значення за замовчуванням**

Дві змінні середовища мають особливу обробку:

- **`DATABASE_URL`** перевизначає параметри підключення з конфігураційного файлу. Діалект береться з `database.dialect`, якщо його налаштовано, інакше визначається за URL (`postgres://`/`postgresql://`, `mysql://`/`mysql2://`, `sqlite://` або суфікс `.db`/`.sqlite`); якщо жоден зі способів не дає змоги визначити діалект, команда завершується з помилкою конфігурації.
- **`KYSERA_CONFIG`** вказує на конфігураційний файл для завантаження, якщо не передано `--config`.

## Файл конфігурації {#configuration-file}

CLI шукає перший відповідний файл у поточному каталозі, а потім послідовно в кожному батьківському каталозі:

1. `kysera.config.ts`
2. `kysera.config.js`
3. `kysera.config.mjs`
4. `kysera.config.cjs`
5. `kysera.config.json`
6. `.kyserarc.ts`
7. `.kyserarc.js`
8. `.kyserarc.json`

Передайте `--config <path>` (або встановіть `KYSERA_CONFIG`), щоб використати конкретний файл. Відносні шляхи всередині файлу (`migrations.directory`, `generate.*`, `testing.*`) обчислюються відносно каталогу конфігураційного файлу, а не робочого каталогу.

Створіть `kysera.config.ts` у корені проєкту. Працює звичайний експорт за замовчуванням (`default export`). Для перевірки типів під час редагування використовуйте допоміжну функцію `defineConfig` з пакета.

```typescript example standalone
import { defineConfig, type KyseraConfigInput } from '@kysera/cli'

const config = {
  database: { dialect: 'sqlite', database: './database.sqlite' }
} satisfies KyseraConfigInput

export default defineConfig(config)
```

`defineConfig` повертає переданий об'єкт без змін. CLI валідує файл і застосовує значення за замовчуванням під час завантаження. `KyseraConfigInput` описує вхідні дані, а `KyseraConfig` — розпарсений результат. Той самий пакет експортує [`SeedContext`](/uk/docs/cli/db#seed-file-structure) для функцій наповнення бази даних (seed-функцій). Імпорт цих допоміжних функцій не запускає парсер команд.

## Повна конфігурація {#full-configuration}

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

## Конфігурація бази даних {#database-configuration}

`connection` приймає URL або об'єкт. Якщо його не вказано, PostgreSQL та MySQL зчитують `host`, `port`, `database`, `user`, `password` і `ssl` безпосередньо з `database`. Передане поле `connection` має пріоритет для кінцевої точки та облікових даних. MySQL зберігає налаштовані параметри довіри, коли `DATABASE_URL` замінює кінцеву точку.

### Автентифікація MySQL {#mysql-authentication}

Починаючи з mysql2 3.27, плагіни SHA-2 у MySQL можуть вимагати повної автентифікації під час першого підключення або після перезапуску сервера. Для віддаленого сервера використовуйте TLS. Kysera вмикає перевірку сертифіката та імені хоста за допомогою `ssl: true` або об'єкта параметрів TLS. Для приватного центру сертифікації вкажіть у `ca` вміст довіреного CA-сертифіката у форматі PEM.

```typescript example
export default {
  database: {
    dialect: 'mysql',
    connection: process.env.DATABASE_URL,
    ssl: process.env.MYSQL_SSL_CA ? { ca: process.env.MYSQL_SSL_CA } : true
  }
}
```

Якщо налаштований URL MySQL містить `?ssl=true`, заміна кінцевої точки через `DATABASE_URL` зберігає перевірку сертифіката та імені хоста.

Наприклад, `mysql://alice:p%40ss%23word@db.example.org/app?ssl=true` використовує пароль `p@ss#word`. Виконуйте відсоткове кодування (percent-encoding) для імені користувача, пароля та назви бази даних окремо. Kysera декодує кожен із них один раз. Зберігайте ключі та дані CA поза URL. Непідтримувані параметри TLS, вимкнені перевірки сертифікатів та автоматичне отримання відкритого ключа призводять до помилки конфігурації.

Для ізольованого сервера без TLS отримайте його відкритий ключ RSA від довіреного адміністратора або системи розгортання. Передайте текст у форматі PEM як `database.serverPublicKey` або `database.connection.serverPublicKey` в об'єкті. Закріплення ключа (pinning) захищає лише обмін паролем. SQL-інструкції та результати залишаються незашифрованими.

Нові проєкти MySQL, створені за допомогою `kysera init`, за замовчуванням використовують перевірений TLS. Їхня згенерована конфігурація CLI та пул застосунку зчитують `MYSQL_SSL_CA` і `MYSQL_SERVER_PUBLIC_KEY` як вміст у форматі PEM. Щоб використовувати закріплену автентифікацію без TLS, встановіть `MYSQL_TRANSPORT=pinned`, задайте `MYSQL_SERVER_PUBLIC_KEY` і залиште `MYSQL_SSL_CA` невстановленим. Надання лише самого ключа залишає TLS увімкненим. Існуючі проєкти повинні явно посилатися на ці змінні середовища у власній конфігурації.

### Рядок підключення {#connection-string}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: 'postgres://user:pass@localhost:5432/myapp'
  }
}
```

Змінні середовища інтерполюються за синтаксисом `${VAR}` або `$VAR`:

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}'
  }
}
```

### Об'єкт підключення {#connection-object}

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

### Структуровані поля (PostgreSQL/MySQL) {#structured-fields-postgresqlmysql}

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

### PostgreSQL зі схемою (Multi-Tenant) {#postgresql-with-schema-multi-tenant}

Для мультитенантних застосунків, що використовують патерн schema-per-tenant (окрема схема на орендаря):

```typescript example
export default {
  database: {
    dialect: 'postgres',
    connection: '${DATABASE_URL}',
    schema: process.env.TENANT_SCHEMA || 'public' // Dynamic schema
  }
}
```

:::tip{title="Перевизначення схеми"}
Параметр CLI `--schema` завжди має пріоритет над налаштуванням у конфігураційному файлі. Це дає змогу виконувати операції над різними схемами без зміни конфігурації:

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

## Конфігурація міграцій {#migrations-configuration}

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
`kysera migrate create` за замовчуванням записує файли в `./migrations`. Встановіть `--dir` або його псевдонім `--directory`, щоб вибрати інше розташування. Явно вказаний `--dir` має пріоритет, і ця команда ігнорує `migrations.directory`. Усі інші команди `migrate` враховують конфігурацію.
:::

## Генерація коду {#code-generation}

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

## Конфігурація тестування {#testing-configuration}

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

## Конфігурація плагінів {#plugin-configuration}

Ключами плагінів є `softDelete`, `timestamps`, `audit` та `rls`.

### М'яке видалення {#soft-delete}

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

### Мітки часу {#timestamps}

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

### Безпека на рівні рядків {#row-level-security}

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

## Конфігурація логування {#logging-configuration}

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

## Конфігурація моніторингу стану {#health-configuration}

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

## Змінні середовища {#environment-variables}

Використовуйте змінні середовища для конфіденційних даних — через `process.env` у TypeScript-конфігурації або інтерполяцію `${VAR}` у рядках підключення:

<!-- doc-snippet: skip -->
```typescript
database: {
  dialect: 'postgres',
  connection: 'postgres://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:5432/myapp'
}
```

:::tip{title="Файл .env завантажується автоматично"}
Під час запуску CLI завантажує файл `.env` з поточного робочого каталогу (якщо він існує), тому його значення доступні як для інтерполяції `${VAR}`, так і для `process.env` у TypeScript-конфігурації. Змінні, вже встановлені в реальному середовищі, **ніколи не перевизначаються** файлом `.env` — значення з CI завжди мають пріоритет.
:::

Найшвидше налаштування без конфігурації підключення у файлі часто взагалі не містить `connection`:

```bash
# .env (gitignored)
DATABASE_URL=postgres://app:secret@localhost:5432/myapp
```

`DATABASE_URL` перевизначає будь-яке підключення, вказане у файлі конфігурації (див. [Пріоритет налаштувань](#precedence)).

## Кілька середовищ {#multiple-environments}

Вказуйте назви локальних баз даних явно. Відхиляйте невідоме значення `NODE_ENV` перед зверненням до конфігурації за ключем і вимагайте продакшн-хост та назву бази даних лише в продакшн-середовищі.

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

## Конфігурація TypeScript {#typescript-configuration}

Файл конфігурації використовує TypeScript. Переконайтеся, що ваш `tsconfig.json` підтримує його:

```json
{
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "bundler"
  }
}
```

## Перевизначення через CLI {#cli-overrides}

Параметри командного рядка перевизначають конфігураційний файл:

```bash
# Override database
kysera migrate up --config ./other-config.ts

# Override with env
DB_NAME=other_db kysera migrate status
```
