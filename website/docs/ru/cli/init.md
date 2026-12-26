---
title: "init"
description: "Инициализация нового проекта Kysera"
slug: "/ru/docs/cli/init"
locale: "ru"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Создайте стартовый проект с помощью [Kysera CLI](/ru/docs/cli/overview#installation), используя интерактивные подсказки или параметры командной строки. CLI записывает [URL-адрес реестра Omnitron](/ru/docs/getting-started#prerequisites) в файл `.npmrc` нового проекта. Он также создаёт `pnpm-workspace.yaml` для pnpm или `.yarnrc.yml` для Yarn. Сгенерированные настройки не содержат учётных данных и не затрагивают вашу пользовательскую конфигурацию.

Для стартового проекта требуется Node.js 22.18.0 или новее. Он фиксирует версии пакетов Kysera по версии CLI и использует диапазоны зависимостей CLI для Kysely и выбранного драйвера. Шаблоны TypeScript для PostgreSQL и SQLite включают типы соответствующих драйверов.

Сгенерированная функция `checkConnection()` выполняет `SELECT 1`, что работает ещё до первой миграции. При неудачном запросе базовый стартовый шаблон завершается с ненулевым кодом выхода, REST-маршрут проверки состояния возвращает HTTP 503, а GraphQL-резолвер проверки состояния сообщает статус `unhealthy`.

## Использование {#usage}

```bash
kysera init [project-name]
```

Не указывайте имя проекта для запуска интерактивной настройки в терминале. В скриптах передавайте имя проекта и параметры явно. Флаг `--json` не поддерживается и вызывает ошибку до записи файлов.

:::caution{title="Текущий каталог"}
Именованный каталог должен быть новым или пустым. Команда `kysera init .` может сосуществовать с несвязанными файлами. Она проверяет планируемые пути перед записью и отказывается перезаписывать существующие файлы. Наличие конфигурации пакетного менеджера, lock-файла или `node_modules` может вызвать ошибку `REGISTRY_CONFLICT`. В таком случае выберите новый каталог.

При включённом Git существующий каталог `.git` или явно заданная цель Git в окружении вызывают ошибку `GIT_TARGET_CONFLICT`. Инициализация пытается закоммитить только сгенерированные файлы. Используйте `--no-git --no-install`, чтобы проверить их перед выполнением любого из этих шагов. Если установщик завершится с ошибкой, устраните указанную проблему и запустите команду установки выбранного пакетного менеджера в созданном проекте.
:::

## Параметры {#options}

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

## Шаблоны {#templates}

Деревья ниже показывают шаблоны TypeScript. Все они включают модуль базы данных и пример файла окружения. Проекты PostgreSQL и MySQL также включают файл `SECURITY.md`.

### basic {#basic}

Минимальная конфигурация с основными пакетами:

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

Конфигурация REST API на Express.js:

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

Сервер Apollo GraphQL:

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

Структура каталогов монорепозитория:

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

Для шаблона монорепозитория флаг `--package-manager pnpm` добавляет `apps/*` и `packages/*` в `pnpm-workspace.yaml`. Другие шаблоны pnpm используют `.`. Добавьте собственную конфигурацию Turbo, если вам нужна оркестрация задач.

## Доступные плагины {#available-plugins}

Выбранные пакеты добавляются в зависимости и отмечаются как включённые в конфигурации CLI. Модуль `database` стартового проекта создаёт экземпляр Kysely. Зарегистрируйте плагины с помощью [`createExecutor`](/ru/docs/api/executor) или [`createORM`](/ru/docs/api/repository), чтобы включить их поведение во время выполнения.

- `timestamps` — автоматические поля created_at/updated_at
- `soft-delete` — функциональность мягкого удаления
- `audit` — журнал аудита
- `rls` — защита на уровне строк (Row-level security)

## Примеры {#examples}

### Интерактивный режим {#interactive-mode}

```bash
kysera init
```

### Неинтерактивный режим {#non-interactive}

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

### Проекты на JavaScript {#javascript-projects}

Начиная с Kysera 0.10.7, флаг `--no-typescript` создаёт исходные файлы ESM JavaScript, `kysera.config.js` и `eslint.config.js`. При этом не создаются `tsconfig.json`, скрипты сборки и проверки типов TypeScript, а также dev-зависимости, относящиеся только к TypeScript. Сгенерированные миграции используют шаблон `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

Сгенерированный скрипт `migrate:create` передаёт флаг `--no-ts`. Для прямого вызова CLI используйте `kysera migrate create create_users --no-ts`. Приложение запускается из `src/index.js`, а `npm run dev` использует режим отслеживания файлов Node.

## Сгенерированные файлы {#generated-files}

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

Состояние миграций отслеживается в таблице `migrations` по умолчанию; задавайте `migrations.tableName` только в том случае, если вам нужна другая таблица.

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

Скопируйте этот файл в `.env` и укажите учётные данные для существующей базы данных. CLI читает `.env` в рабочем каталоге и сохраняет переменные, уже заданные в окружении. Автономный стартовый шаблон читает `process.env`. Для скомпилированного стартового проекта TypeScript загружайте файл явно при запуске Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
