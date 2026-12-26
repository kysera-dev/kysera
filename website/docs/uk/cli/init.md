---
title: "init"
description: "Ініціалізація нового проєкту Kysera"
slug: "/uk/docs/cli/init"
locale: "uk"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Згенеруйте стартовий проєкт за допомогою [Kysera CLI](/uk/docs/cli/overview#installation) через інтерактивні підказки або параметри командного рядка. CLI записує [URL-адресу реєстру Omnitron](/uk/docs/getting-started#prerequisites) у файл `.npmrc` нового проєкту. Він також створює `pnpm-workspace.yaml` для pnpm або `.yarnrc.yml` для Yarn. Згенеровані налаштування не містять облікових даних і не змінюють вашу конфігурацію користувача.

Стартовий проєкт потребує Node.js 22.18.0 або новішої версії. Він фіксує пакети Kysera на версії CLI та використовує діапазони залежностей CLI для Kysely й вибраного драйвера. Шаблони TypeScript для PostgreSQL і SQLite містять типи відповідних драйверів.

Згенерована функція `checkConnection()` виконує `SELECT 1`, що працює ще до першої міграції. Невдалий запит змушує базовий стартовий проєкт завершитися з ненульовим кодом виходу, маршрут стану REST — повернути HTTP 503, а GraphQL-резолвер стану — повідомити `unhealthy`.

## Використання {#usage}

```bash
kysera init [project-name]
```

Не вказуйте назву проєкту для інтерактивного налаштування в терміналі. У скриптах передавайте назву проєкту та параметри явно. `--json` не підтримується та призводить до помилки ще до запису файлів.

:::caution{title="Поточний каталог"}
Іменований каталог має бути новим або порожнім. `kysera init .` може співіснувати з непов’язаними файлами. Він перевіряє заплановані шляхи перед записом і відмовляється перезаписувати наявні файли. Конфігурація менеджера пакетів, lock-файл або `node_modules` можуть спричинити `REGISTRY_CONFLICT`. У такому разі виберіть новий каталог.

Коли Git увімкнено, наявний `.git` або явно задана ціль Git у середовищі спричиняє `GIT_TARGET_CONFLICT`. Ініціалізація намагається закомітити лише згенеровані файли. Використовуйте `--no-git --no-install`, щоб переглянути їх перед виконанням будь-якого з цих кроків. Якщо інсталятор завершиться з помилкою, усуньте зазначену проблему та виконайте команду встановлення вибраного менеджера пакетів у згенерованому проєкті.
:::

## Параметри {#options}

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

## Шаблони {#templates}

Наведені нижче дерева каталогів показують шаблони TypeScript. Усі вони містять модуль бази даних і приклад файлу змінних середовища. Проєкти PostgreSQL і MySQL також містять `SECURITY.md`.

### basic {#basic}

Мінімальне налаштування з базовими пакетами:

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

Налаштування REST API на базі Express.js:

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

Структура каталогів монорепозиторію:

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

Для шаблону monorepo параметр `--package-manager pnpm` додає `apps/*` і `packages/*` до `pnpm-workspace.yaml`. Інші шаблони pnpm використовують `.`. Якщо вам потрібна оркестрація завдань, додайте власну конфігурацію Turbo.

## Доступні плагіни {#available-plugins}

Вибрані пакети додаються до залежностей і позначаються як увімкнені в конфігурації CLI. Модуль `database` стартового проєкту створює екземпляр Kysely. Зареєструйте плагіни за допомогою [`createExecutor`](/uk/docs/api/executor) або [`createORM`](/uk/docs/api/repository), щоб увімкнути їхню поведінку під час виконання.

- `timestamps` — автоматичні created_at/updated_at
- `soft-delete` — функціональність м’якого видалення
- `audit` — журналювання аудиту
- `rls` — безпека на рівні рядків

## Приклади {#examples}

### Інтерактивний режим {#interactive-mode}

```bash
kysera init
```

### Неінтерактивний режим {#non-interactive}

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

### Проєкти JavaScript {#javascript-projects}

У Kysera 0.10.7 параметр `--no-typescript` створює вихідні файли ESM JavaScript, `kysera.config.js` та `eslint.config.js`. Він не створює `tsconfig.json`, скрипти збирання та перевірки типів TypeScript, а також залежності розробки, специфічні для TypeScript. Згенеровані міграції використовують шаблон `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

Згенерований скрипт `migrate:create` передає `--no-ts`. Для прямого виклику CLI використовуйте `kysera migrate create create_users --no-ts`. Застосунок запускається з `src/index.js`, а `npm run dev` використовує режим спостереження Node.

## Згенеровані файли {#generated-files}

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

Стан міграцій відстежується в таблиці `migrations` за замовчуванням; задавайте `migrations.tableName` лише тоді, коли вам потрібна інша назва.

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

Скопіюйте цей файл у `.env` і вкажіть облікові дані для наявної бази даних. CLI зчитує `.env` у робочому каталозі та зберігає змінні, уже задані в середовищі. Автономний стартовий проєкт зчитує `process.env`. Для скомпільованого стартового проєкту TypeScript завантажуйте файл явно під час запуску Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
