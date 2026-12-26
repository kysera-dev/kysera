---
title: "rls"
description: "Генерація нативних політик безпеки на рівні рядків (Row-Level Security) PostgreSQL"
slug: "/uk/docs/cli/rls"
locale: "uk"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Утиліти безпеки на рівні рядків (Row-Level Security) для нативних політик PostgreSQL. Коли ви визначаєте політики за допомогою `defineRLSSchema` із пакета [@kysera/rls](/uk/docs/plugins/rls), плагін може застосовувати їх на рівні ORM — але PostgreSQL також може забезпечувати їх виконання безпосередньо в самій базі даних за допомогою `CREATE POLICY`. Ці команди перетворюють ваш модуль схеми RLS на відповідний нативний SQL: `rls generate` виводить (або записує) сирі SQL-інструкції, а `rls migration` обгортає їх у готову до запуску міграцію Kysely.

Жодна з команд не підключається до бази даних — вони лише завантажують вашу конфігурацію (щоб переконатися, що діалектом є PostgreSQL) і ваш модуль схеми.

## Швидкий довідник {#quick-reference}

| Команда                        | Опис                                                                    |
| ------------------------------ | ----------------------------------------------------------------------- |
| `rls generate <schema-module>` | Згенерувати нативні SQL-інструкції RLS для PostgreSQL із модуля схеми   |
| `rls migration <schema-module>`| Згенерувати файл міграції Kysely для застосування політик               |

:::warning{title="Тільки для PostgreSQL"}
Нативний RLS орієнтований на механізми безпеки рядків PostgreSQL. За будь-якого іншого налаштованого діалекту обидві команди одразу завершуються помилкою (`RLS_DIALECT_ERROR`). Для MySQL і SQLite використовуйте плагін рівня ORM `rlsPlugin()` із `@kysera/rls`.
:::

## Модуль схеми {#the-schema-module}

Обидві команди приймають шлях до модуля, який має експорт за замовчуванням (`default`) із результатом виклику `defineRLSSchema(...)` (іменовані експорти `rlsSchema` або `schema` приймаються як запасний варіант). Лише політики, що містять нативний SQL у `using` та/або `withCheck`, перетворюються на інструкції `CREATE POLICY` — політики рівня ORM (`filter`/`validate`, або функціональні умови без SQL) пропускаються з відповідним зауваженням.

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

:::tip{title="Властивість condition є обов'язковою"}
`defineRLSSchema` валідує кожну політику й вимагає наявності `condition` (правила, яке обчислює ORM-плагін — функції або рядка). Для політик, що існують лише у вигляді нативного SQL, передайте `condition: ''` і розмістіть SQL у `using`/`withCheck`.
:::

Правила завантаження модулів:

- Скомпільовані модулі `.js`/`.mjs`/`.cjs` завантажуються завжди.
- Модулі `.ts`/`.mts` завантажуються, коли середовище виконання може імпортувати TypeScript — Node.js >= 22.18 (видалення типів синтаксису, що стирається) або Bun. Оскільки сам CLI вимагає Node >= 22.18, звичайні модулі з анотаціями типів працюють одразу; модулі, що використовують синтаксис, який не стирається (`enum`, `namespace`), потрібно спершу скомпілювати.
- Власні імпорти модуля мають коректно розв'язуватися — пакет `@kysera/rls` повинен бути встановлений у вашому проєкті.

## rls generate {#rls-generate}

Вивести нативний SQL у stdout або записати його у файл.

```bash
kysera rls generate ./rls/schema.ts
```

### Опції {#options}

| Опція                      | Опис                                                                            |
| -------------------------- | ------------------------------------------------------------------------------- |
| `-o, --output <file>`      | Записати SQL у файл замість stdout                                              |
| `--drop`                   | Згенерувати інструкції DROP/DISABLE замість CREATE/ENABLE                       |
| `--functions`              | Додати на початку допоміжні функції контексту RLS (`rls_current_user_id`, ...)  |
| `-s, --schema <name>`      | Назва схеми PostgreSQL (за замовчуванням: `public`)                             |
| `--policy-prefix <prefix>` | Префікс для згенерованих імен політик (за замовчуванням: `rls`)                 |
| `--no-force`               | Пропустити `FORCE ROW LEVEL SECURITY` (власники таблиць обходять RLS)           |
| `--json`                   | Вивести `{ statements: [...] }` у форматі JSON                                  |
| `-c, --config <path>`      | Шлях до файлу конфігурації                                                      |

### Приклад {#example}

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

Імена політик формуються за шаблоном `<prefix>_<table>_<type>_<index>`, якщо в самій політиці не задано власне ім'я `name`.

Для кількох команд перша політика зберігає своє базове ім'я. Наступні команди додають суфікс, наприклад `_update`. Усі чотири окремі команди утворюють одну політику `FOR ALL`.

Використовуйте ту саму схему й опції для відкату. Команда `--drop` націлена лише на імена політик, згенеровані з цієї схеми, включно з явно заданими іменами. Безпека рядків залишається ввімкненою, якщо на таблиці лишається будь-яка інша політика.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` додає на початку `STABLE` SQL-функції-помічники, на які можуть спиратися політики (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), кожна з яких зчитує сесійну змінну `app.*`. Її не можна поєднувати з `--drop`.

З прапором `-o/--output` цільовий каталог створюється за потреби, а підсумок виводиться в stdout; глобальний прапор `--dry-run` показує, що було б записано, не змінюючи файл.

:::warning{title="FORCE увімкнено за замовчуванням"}
Згенерований SQL містить `FORCE ROW LEVEL SECURITY`, тому навіть власник таблиці підпадає під дію політик. Передайте `--no-force`, якщо ваш застосунок підключається від імені ролі-власника та повинен обходити RLS — і переконайтеся, що розумієте наслідки цього для забезпечення безпеки.
:::

## rls migration {#rls-migration}

Згенерувати файл міграції Kysely замість сирого SQL — ті самі інструкції, обгорнуті в `up()`/`down()`, записуються у ваш каталог міграцій поруч із рештою міграцій.

```bash
kysera rls migration ./rls/schema.ts
```

### Опції {#options-1}

| Опція                      | Опис                                                                  |
| -------------------------- | --------------------------------------------------------------------- |
| `-d, --dir <path>`         | Каталог міграцій (за замовчуванням: із конфігурації)                  |
| `-n, --name <name>`        | Назва міграції (за замовчуванням: `rls_policies`)                     |
| `-s, --schema <name>`      | Назва схеми PostgreSQL (за замовчуванням: `public`)                   |
| `--policy-prefix <prefix>` | Префікс для згенерованих імен політик (за замовчуванням: `rls`)       |
| `--no-force`               | Пропустити `FORCE ROW LEVEL SECURITY` (власники таблиць обходять RLS) |
| `--no-functions`           | Не включати допоміжні функції контексту RLS у міграцію                |
| `-c, --config <path>`      | Шлях до файлу конфігурації                                            |

### Приклад {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

Файл отримує назву `<timestamp>_<name>.ts`, що відповідає формату імен `kysera migrate create`, тому [`kysera migrate up`](/uk/docs/cli/migrate) підхопить його в потрібному порядку. Метод `up()` створює функції контексту (якщо не передано `--no-functions`), вмикає безпеку рядків і створює політики; `down()` знову їх видаляє. Якщо файл із таким самим ім'ям уже існує, команда завершується помилкою замість перезапису; глобальний прапор `--dry-run` виконує попередній перегляд без запису на диск.

Зверніть увагу, що значення за замовчуванням навмисно відрізняються: `rls generate` не включає допоміжні функції, якщо ви не передасте `--functions`, тоді як `rls migration` включає їх, якщо не передано `--no-functions` — міграція має бути самодостатньою.

## Типовий робочий процес {#typical-workflow}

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

## Див. також {#see-also}

- [Плагін @kysera/rls](/uk/docs/plugins/rls) — застосування тієї самої схеми на рівні ORM та налаштування сесійного контексту
- [migrate](/uk/docs/cli/migrate) — застосування згенерованої міграції
- [schema](/uk/docs/cli/schema) — керування мультитенантними схемами (окрема схема на тенант) як альтернативна стратегія ізоляції
