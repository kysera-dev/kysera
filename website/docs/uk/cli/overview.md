---
title: "Огляд CLI"
description: "Огляд і встановлення інструмента командного рядка Kysera CLI"
slug: "/uk/docs/cli/overview"
locale: "uk"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Інтерфейс командного рядка для Kysera — керування базами даних, міграціями, генерацією коду тощо.

## Встановлення {#installation}

Використовуйте Node.js 22.18 або новішої версії для CLI. Налаштуйте [реєстр Omnitron](/uk/docs/getting-started#prerequisites) у корені проєкту. Цей реєстр також постачає `@xec-sh/kit` і проксує сторонні залежності. Читання пакетів не потребує входу в обліковий запис.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Швидкий старт {#quick-start}

Виконуйте ці команди з налаштованого проєкту. Стартовий шаблон створює власні налаштування реєстру. Використовуйте новий каталог і порожню базу даних для розробки. Щоб переглянути файли перед встановленням залежностей, додайте `--no-install`, а потім запустіть `npm install` у згенерованому проєкті.

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## Глобальні параметри {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

Глобальні прапорці розпізнаються **як перед підкомандою, так і після неї** — `kysera --json migrate status` і `kysera migrate status --json` поводяться однаково. Якщо підкоманда сама визначає такий самий прапорець, перевагу має значення, передане для підкоманди.

Коренева команда навмисно реєструє `--version` і `--quiet` лише як довгі прапорці, щоб однолітерні скорочення на кшталт `-v` і `-q` завжди належали викликаній підкоманді: `kysera migrate status -v` вмикає докладний вивід, а `kysera query analyze -q "SELECT 1"` передає запит.

## Контракти CLI {#cli-contracts}

Ці правила діють для кожної команди — ви можете впевнено будувати на них скрипти:

- **stdout — для даних, stderr — для діагностики.** Результати (JSON, таблиці, згенерований SQL) спрямовуються у stdout; повідомлення про перебіг виконання, попередження та помилки — у stderr. `kysera migrate list --json > list.json` ніколи не захопить зайвий вивід спінерів.
- **JSON — це формат виводу, а не згода.** Команди, що повертають результати у JSON, виводять їх у stdout; помилки використовують JSON-документ (`{ "error": { name, message, code, suggestions } }`) у stderr. Інтерактивне редагування не може виконуватися в режимі JSON; `init --json` завершується з помилкою ще до запису, оскільки формування каркаса проєкту не має контракту JSON-результату.
- **Коди завершення.** `0` у разі успіху, `1` у разі будь-якої помилки. `--help` і `--version` завершуються з кодом `0`. `kysera doctor` завершується з кодом `0`, коли жодна перевірка не зазнала невдачі (попередження допускаються).
- **Підтвердження є явним.** Захищене створення/клонування схем, очищення даних, відновлення аудиту, масові зміни плагінів, скидання конфігурації та автоматичні виправлення вимагають явного підтвердження. За відсутності обох потоків TTY або в режимі JSON вони завершуються помилкою `CONFIRMATION_REQUIRED`, якщо не передано `--force`. Відмова та скасування запиту ніколи не трактуються як згода.
- **Підтримка пробного запуску (dry-run) оголошується явно.** Обрана команда має містити `--dry-run` у своїй довідці; інакше `DRY_RUN_UNSUPPORTED` зупиняє виконання перед початком дії. Міграції та генератори аудиту/RLS реалізують попередній перегляд без внесення змін.
- **Запуск.** Дерево команд реєструється одразу, а важкі залежності завантажуються ліниво.
- **Версія з пакета.** `kysera --version` виводить версію пакета `@kysera/cli`.

## Групи команд {#command-groups}

### [init](/uk/docs/cli/init) {#init}

Пропустіть назву, щоб запустити інтерактивне налаштування, або передайте назву й параметри для сценарного запуску.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/uk/docs/cli/doctor) {#doctor}

Діагностика середовища, конфігурації, драйвера та стану бази даних.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/uk/docs/cli/migrate) {#migrate}

Керування міграціями бази даних на основі `@kysera/migrations` (із рекомендаційним блокуванням і перевіркою контрольних сум).

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/uk/docs/cli/generate) {#generate}

Генерація коду зі схеми бази даних (псевдонім: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/uk/docs/cli/db) {#db}

Утиліти для роботи з базою даних.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/uk/docs/cli/schema) {#schema}

Керування схемами PostgreSQL для мультитенантних архітектур.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/uk/docs/cli/health) {#health}

Моніторинг стану.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/uk/docs/cli/test) {#test}

Керування тестовим середовищем.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/uk/docs/cli/audit) {#audit}

Журналювання аудиту та відстеження історії змін.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/uk/docs/cli/rls) {#rls}

Нативний Row-Level Security у PostgreSQL на основі модуля `defineRLSSchema`.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/uk/docs/cli/debug) {#debug}

Інструменти налагодження та аналізу продуктивності.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/uk/docs/cli/query) {#query}

Утиліти для виконання запитів до бази даних.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/uk/docs/cli/repository) {#repository}

Інтроспекція та керування репозиторіями.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/uk/docs/cli/plugin) {#plugin}

Керування плагінами та їхньою конфігурацією.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Конфігурація {#configuration}

Створіть `kysera.config.ts` у корені проєкту. Експортуйте звичайний об’єкт або використовуйте [`defineConfig`](/uk/docs/cli/configuration#configuration-file) для перевірки типів.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

Налаштування визначаються в порядку пріоритету **прапорці > змінні середовища > `.env` > файл конфігурації > значення за замовчуванням**: файл `.env` у робочому каталозі завантажується автоматично (він ніколи не перезаписує змінні, вже задані в середовищі), `DATABASE_URL` перевизначає налаштоване підключення, а `KYSERA_CONFIG` вказує файл конфігурації, коли `--config` не задано. Повний довідник дивіться в розділі [Конфігурація](/uk/docs/cli/configuration).

## Автодоповнення оболонки {#shell-completions}

Скрипти автодоповнення за Tab для bash, zsh і fish генеруються з фактичного дерева команд (усі 15 команд верхнього рівня та 61 підкоманда, включно з параметрами окремих підкоманд і перелічуваними значеннями). Вони зберігаються в репозиторії Kysera в каталозі [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — візьміть файл для своєї оболонки:

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

Автодоповнення також охоплює перелічувані значення параметрів, наприклад `kysera init --database <TAB>` пропонує `postgres mysql sqlite`.

## Підтримка середовищ {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Бази даних**: PostgreSQL, MySQL, SQLite
