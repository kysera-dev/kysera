---
title: "rls"
description: "Генерация нативных политик Row-Level Security для PostgreSQL"
slug: "/ru/docs/cli/rls"
locale: "ru"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Утилиты Row-Level Security для нативных политик PostgreSQL. Когда вы определяете политики с помощью `defineRLSSchema` из [@kysera/rls](/ru/docs/plugins/rls), плагин может обеспечивать их соблюдение на уровне ORM — но PostgreSQL также может применять их непосредственно в самой базе данных с помощью `CREATE POLICY`. Эти команды преобразуют ваш модуль схемы RLS в нативный SQL: `rls generate` выводит (или записывает) чистые SQL-инструкции, а `rls migration` оборачивает их в готовую к запуску миграцию Kysely.

Ни одна из команд не подключается к базе данных — они лишь загружают вашу конфигурацию (чтобы убедиться, что используется диалект PostgreSQL) и ваш модуль схемы.

## Краткий справочник {#quick-reference}

| Команда                        | Описание                                                             |
| ------------------------------ | -------------------------------------------------------------------- |
| `rls generate <schema-module>` | Генерация нативных инструкций RLS для PostgreSQL из модуля схемы RLS |
| `rls migration <schema-module>`| Генерация файла миграции Kysely, применяющего политики               |

:::warning{title="Только PostgreSQL"}
Нативный RLS ориентирован на встроенные механизмы безопасности строк PostgreSQL. При любом другом настроенном диалекте обе команды сразу завершаются ошибкой (`RLS_DIALECT_ERROR`). Для MySQL и SQLite используйте плагин уровня ORM `rlsPlugin()` из `@kysera/rls`.
:::

## Модуль схемы {#the-schema-module}

Обе команды принимают путь к модулю, который экспортирует по умолчанию (default export) результат вызова `defineRLSSchema(...)` (в качестве запасного варианта также принимаются именованные экспорты `rlsSchema` или `schema`). В инструкции `CREATE POLICY` преобразуются только политики, содержащие нативный SQL в `using` и/или `withCheck` — политики только для ORM (`filter`/`validate` или функции-условия без SQL) пропускаются с соответствующим уведомлением.

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="Поле condition обязательно"}
`defineRLSSchema` валидирует каждую политику и требует наличия `condition` (правила, которое вычисляет ORM-плагин — функции или строки). Для политик, существующих только в виде нативного SQL, передайте `condition: ''` и укажите SQL в `using`/`withCheck`.
:::

Правила загрузки модулей:

- Скомпилированные модули `.js`/`.mjs`/`.cjs` загружаются всегда.
- Модули `.ts`/`.mts` загружаются, если среда выполнения умеет импортировать TypeScript — Node.js >= 22.18 (удаление типов с erasable-синтаксисом) или Bun. Поскольку сам CLI требует Node >= 22.18, обычные модули с аннотациями типов работают «из коробки»; модули, использующие не-erasable синтаксис (`enum`, `namespace`), необходимо предварительно скомпилировать.
- Собственные импорты модуля должны корректно разрешаться — пакет `@kysera/rls` должен быть установлен в вашем проекте.

## rls generate {#rls-generate}

Выводит нативный SQL в stdout или записывает его в файл.

```bash
kysera rls generate ./rls/schema.ts
```

### Опции {#options}

| Опция                      | Описание                                                                 |
| -------------------------- | ------------------------------------------------------------------------ |
| `-o, --output <file>`      | Записать SQL в файл вместо stdout                                        |
| `--drop`                   | Сгенерировать инструкции DROP/DISABLE вместо CREATE/ENABLE               |
| `--functions`              | Добавить в начало вспомогательные функции контекста RLS (`rls_current_user_id`, ...) |
| `-s, --schema <name>`      | Имя схемы PostgreSQL (по умолчанию: `public`)                            |
| `--policy-prefix <prefix>` | Префикс для генерируемых имён политик (по умолчанию: `rls`)              |
| `--no-force`               | Пропустить `FORCE ROW LEVEL SECURITY` (владельцы таблиц обходят RLS)     |
| `--json`                   | Вывести `{ statements: [...] }` в формате JSON                           |
| `-c, --config <path>`      | Путь к файлу конфигурации                                                |

### Пример {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

Имена политик формируются по шаблону `<prefix>_<table>_<type>_<index>`, если для политики не задано собственное имя `name`.

При наличии нескольких команд первая политика сохраняет базовое имя. Последующие команды добавляют суффикс, например `_update`. Все четыре различные команды порождают одну политику `FOR ALL`.

Для отката используйте ту же схему и те же опции. Команда `--drop` затрагивает только имена политик, сгенерированные из этой схемы, включая явно заданные имена. Безопасность на уровне строк остаётся включённой, если на таблице сохраняются любые другие политики.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

Флаг `--functions` добавляет в начало `STABLE` SQL-функции-помощники, на которые могут опираться политики (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), каждая из которых считывает переменную сессии `app.*`. Этот флаг нельзя сочетать с `--drop`.

При использовании `-o/--output` целевая директория создаётся при необходимости, а сводка выводится в stdout; глобальный флаг `--dry-run` показывает, что было бы записано, не затрагивая файл.

:::warning{title="FORCE включён по умолчанию"}
Сгенерированный SQL включает `FORCE ROW LEVEL SECURITY`, поэтому политики действуют даже на владельца таблицы. Передайте `--no-force`, если ваше приложение подключается от имени роли-владельца и должно обходить RLS — и убедитесь, что понимаете последствия этого для обеспечения безопасности.
:::

## rls migration {#rls-migration}

Генерирует файл миграции Kysely вместо сырого SQL — те же инструкции, обёрнутые в `up()`/`down()`, записываются в вашу директорию миграций рядом с остальными миграциями.

```bash
kysera rls migration ./rls/schema.ts
```

### Опции {#options-1}

| Опция                      | Описание                                                               |
| -------------------------- | ---------------------------------------------------------------------- |
| `-d, --dir <path>`         | Директория миграций (по умолчанию: из конфигурации)                    |
| `-n, --name <name>`        | Имя миграции (по умолчанию: `rls_policies`)                            |
| `-s, --schema <name>`      | Имя схемы PostgreSQL (по умолчанию: `public`)                          |
| `--policy-prefix <prefix>` | Префикс для генерируемых имён политик (по умолчанию: `rls`)            |
| `--no-force`               | Пропустить `FORCE ROW LEVEL SECURITY` (владельцы таблиц обходят RLS)   |
| `--no-functions`           | Исключить вспомогательные функции контекста RLS из миграции            |
| `-c, --config <path>`      | Путь к файлу конфигурации                                              |

### Пример {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

Файл именуется как `<timestamp>_<name>.ts`, что соответствует формату имён `kysera migrate create`, поэтому [`kysera migrate up`](/ru/docs/cli/migrate) подхватывает его в нужном порядке. Его метод `up()` создаёт функции контекста (если не передан `--no-functions`), включает безопасность на уровне строк и создаёт политики; `down()` удаляет их обратно. Если файл с таким именем уже существует, команда завершится ошибкой, а не перезапишет его; глобальный флаг `--dry-run` выполняет предпросмотр без записи.

Обратите внимание, что значения по умолчанию различаются намеренно: `rls generate` опускает вспомогательные функции, если не передан флаг `--functions`, тогда как `rls migration` включает их, если не передан `--no-functions` — миграция должна быть самодостаточной.

## Типичный рабочий процесс {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## См. также {#see-also}

- [Плагин @kysera/rls](/ru/docs/plugins/rls) — применение той же схемы на уровне ORM и настройка контекста сессии
- [migrate](/ru/docs/cli/migrate) — применение сгенерированной миграции
- [schema](/ru/docs/cli/schema) — управление мультитенантностью по схеме на тенанта, альтернативная стратегия изоляции
