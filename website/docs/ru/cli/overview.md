---
title: "Обзор CLI"
description: "Обзор и установка CLI-инструмента Kysera"
slug: "/ru/docs/cli/overview"
locale: "ru"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Интерфейс командной строки для Kysera — управление базами данных, миграции, кодогенерация и многое другое.

## Установка {#installation}

Для работы с CLI используйте Node.js версии 22.18 или выше. Настройте [реестр Omnitron](/ru/docs/getting-started#prerequisites) в корне проекта. Этот реестр также предоставляет `@xec-sh/kit` и проксирует сторонние зависимости. Для чтения пакетов вход в систему не требуется.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Быстрый старт {#quick-start}

Выполняйте эти команды из настроенного проекта. Стартовый шаблон создаёт собственные настройки реестра. Используйте новый каталог и пустую базу данных для разработки. Чтобы просмотреть файлы до установки зависимостей, добавьте `--no-install`, а затем выполните `npm install` в сгенерированном проекте.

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

## Глобальные опции {#global-options}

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

Глобальные флаги распознаются **как до, так и после** подкоманды — `kysera --json migrate status` и `kysera migrate status --json` работают одинаково. Если сама подкоманда определяет такой же флаг, приоритет имеет значение, переданное подкоманде.

Корневая команда намеренно регистрирует `--version` и `--quiet` только как длинные флаги, поэтому однобуквенные сокращения вроде `-v` и `-q` всегда принадлежат вызываемой подкоманде: `kysera migrate status -v` включает подробный вывод, а `kysera query analyze -q "SELECT 1"` передаёт запрос.

## Контракты CLI {#cli-contracts}

Эти гарантии действуют для каждой команды — вы можете уверенно строить на них скрипты:

- **stdout — для данных, stderr — для диагностики.** Результаты (JSON, таблицы, сгенерированный SQL) выводятся в stdout; сообщения о прогрессе, предупреждения и ошибки направляются в stderr. `kysera migrate list --json > list.json` никогда не захватит лишний вывод индикаторов загрузки.
- **JSON — это формат вывода, а не согласие.** Команды с JSON-результатами выводят их в stdout; ошибки выводятся в виде JSON-документа (`{ "error": { name, message, code, suggestions } }`) в stderr. Интерактивное редактирование не может выполняться в режиме JSON; `init --json` завершается с ошибкой до начала записи, поскольку создание каркаса проекта не имеет JSON-контракта результата.
- **Коды возврата.** `0` при успехе, `1` при любой ошибке. `--help` и `--version` завершаются с кодом `0`. `kysera doctor` завершается с кодом `0`, если ни одна проверка не провалилась (предупреждения допускаются).
- **Подтверждение должно быть явным.** Защищённое создание или клонирование схем, очистка данных, восстановление из аудита, массовые изменения плагинов, сброс конфигурации и автоматические исправления требуют явного подтверждения. Без обоих потоков TTY или в режиме JSON такие команды завершаются с ошибкой `CONFIRMATION_REQUIRED`, если не передан флаг `--force`. Отказ и отмена запроса никогда не трактуются как согласие.
- **Поддержка dry-run объявляется явно.** Выбранная команда должна указывать `--dry-run` в своей справке; в противном случае `DRY_RUN_UNSUPPORTED` остановит выполнение до начала действия. Миграции и генераторы аудита и RLS реализуют предпросмотр без записи изменений.
- **Запуск.** Дерево команд регистрируется сразу, а тяжёлые зависимости загружаются лениво.
- **Версия из пакета.** `kysera --version` выводит версию пакета `@kysera/cli`.

## Группы команд {#command-groups}

### [init](/ru/docs/cli/init) {#init}

Опустите имя, чтобы запустить интерактивную настройку, или передайте имя и опции для запуска из скрипта.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/ru/docs/cli/doctor) {#doctor}

Диагностика окружения, конфигурации, драйвера и состояния базы данных.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/ru/docs/cli/migrate) {#migrate}

Управление миграциями базы данных на базе `@kysera/migrations` (с рекомендательными блокировками и проверкой контрольных сумм).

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

### [generate](/ru/docs/cli/generate) {#generate}

Генерация кода из схемы базы данных (псевдоним: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/ru/docs/cli/db) {#db}

Утилиты для работы с базой данных.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/ru/docs/cli/schema) {#schema}

Управление схемами PostgreSQL для мультитенантных архитектур.

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/ru/docs/cli/health) {#health}

Мониторинг работоспособности.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/ru/docs/cli/test) {#test}

Управление тестовым окружением.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/ru/docs/cli/audit) {#audit}

Журналирование аудита и отслеживание истории изменений.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/ru/docs/cli/rls) {#rls}

Нативный Row-Level Security в PostgreSQL на основе модуля `defineRLSSchema`.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/ru/docs/cli/debug) {#debug}

Инструменты отладки и анализа производительности.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/ru/docs/cli/query) {#query}

Утилиты для выполнения и анализа запросов к базе данных.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/ru/docs/cli/repository) {#repository}

Интроспекция репозиториев и управление ими.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/ru/docs/cli/plugin) {#plugin}

Управление плагинами и их конфигурацией.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Конфигурация {#configuration}

Создайте `kysera.config.ts` в корне проекта. Экспортируйте обычный объект или используйте [`defineConfig`](/ru/docs/cli/configuration#configuration-file) для проверки типов.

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

Настройки разрешаются в следующем порядке приоритета: **флаги > переменные окружения > `.env` > файл конфигурации > значения по умолчанию**. Файл `.env` в рабочем каталоге загружается автоматически (он никогда не переопределяет переменные, уже заданные в окружении), `DATABASE_URL` переопределяет настроенное подключение, а `KYSERA_CONFIG` задаёт путь к файлу конфигурации, если не указан флаг `--config`. Полный справочник см. в разделе [Конфигурация](/ru/docs/cli/configuration).

## Автодополнение в оболочке {#shell-completions}

Скрипты автодополнения по Tab для bash, zsh и fish сгенерированы из актуального дерева команд (все 15 команд верхнего уровня и 61 подкоманда, включая опции конкретных подкоманд и допустимые значения перечислений). Они находятся в репозитории Kysera в каталоге [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — выберите файл для вашей оболочки:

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

Автодополнение также поддерживает значения перечислений в опциях, например `kysera init --database <TAB>` предложит `postgres mysql sqlite`.

## Поддерживаемые окружения {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Базы данных**: PostgreSQL, MySQL, SQLite
