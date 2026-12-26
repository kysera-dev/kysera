---
title: "Node.js, Bun та Deno"
description: "Запуск Kysera у різних середовищах виконання JavaScript — що гарантується, що тестується та як налаштувати кожен рантайм"
slug: "/uk/docs/guides/runtimes"
locale: "uk"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun та Deno {#node-js-bun-and-deno}

Kysera підтримує всі три серверні середовища виконання JavaScript. Цей посібник пояснює, що конкретно означає «крос-рантаймність» для цих пакетів, які частини залежать від середовища виконання (переважно драйвери) та як налаштувати кожне середовище.

## Що тут означає крос-рантаймність {#what-cross-runtime-means-here}

- **Лише ESM.** Кожен пакет постачається з `"type": "module"` і виключно ESM-експортами — без CommonJS-збірок.
- **Платформонезалежні збірки.** Пакети збираються як чистий сучасний ESM без прошарків, специфічних для Node, або вбудованої сумісності з CJS; усе, що залежить від середовища виконання (вбудовані модулі Node, драйвери баз даних), залишається зовнішнім відносно бандлу.
- **Kysely є peer-залежністю для 13 бібліотек.** Встановлюйте його разом із драйвером для вашої бази даних. CLI оголошує Kysely та підтримувані драйвери напряму.
- **Вбудовані модулі Node використовуються ощадливо й із префіксом `node:`**, який розв'язують і Node, і Bun, і Deno:
  - `node:crypto` забезпечує підписану курсорну пагінацію в `@kysera/core/cursor-crypto` та валідацію публічних ключів у CLI й `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` у `@kysera/rls` для передачі контексту. Підтримується всіма трьома середовищами виконання.
- **Визначення середовища виконання замість припущень про нього** там, де середовища справді відрізняються: `getEnv` (нижче) для змінних середовища та хелпери завершення роботи в `@kysera/infra`, які перевіряють підтримку сигналів процесу й за її відсутності виводять попередження та переходять до ручного завершення (`createShutdownController`).

Бібліотеки оголошують підтримку **Node.js >= 22** та **Bun >= 1.0**. CLI та проєкти, які він генерує, потребують **Node.js >= 22.18.0**. Deno не має еквівалента `engines`; очікується використання актуальних версій Deno з підтримкою специфікаторів `npm:`.

### Протестовано vs. очікується робота {#tested-vs-expected-to-work}

Якщо говорити точно про гарантії:

- Повний набір тестів (юніт-тести + мультибазові інтеграційні тести для PostgreSQL, MySQL та SQLite) запускається під **Node.js**; у CI використовуються Node 22.x та 24.x.
- **Bun** та **Deno** перевіряються тим самим smoke-тестом (`test/runtime-compatibility.mjs`). Він імпортує всі 13 пакетів у кожному середовищі виконання та тестує чутливі до рантайму можливості (підпис курсорів через `node:crypto`, RLS-контекст через `node:async_hooks`):

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- **Драйвери** баз даних перевіряються автоматизованим набором тестів лише в Node. Очікується, що в Bun та Deno зазначені нижче драйвери працюватимуть відповідно до їхньої власної підтримки рантаймів, але вони не входять до матриці автоматичного тестування цього репозиторію.

## Змінні середовища: `getEnv` {#environment-variables-getenv}

`getEnv` із `@kysera/core` зчитує змінні середовища в будь-якому рантаймі — `process.env` у Node.js та Bun, `Deno.env.get()` у Deno — і повертає `undefined` (замість викидання помилки) у браузерах або коли Deno запущено без `--allow-env`:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Драйвери — частина, специфічна для середовища виконання {#drivers-are-the-runtime-specific-part}

Сама Kysera не залежить від діалекту; обмеження рантайму походять від діалектів Kysely та їхніх базових драйверів. Kysely 0.29 постачає `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (інтерфейси, сумісні з `better-sqlite3`) та `MssqlDialect` (`tedious` + `tarn`).

| Діалект / драйвер                 | Node.js ≥ 22            | Bun ≥ 1.0                          | Deno                                    |
| ---------------------------------- | ----------------------- | ---------------------------------- | --------------------------------------- |
| `PostgresDialect` + `pg`           | Протестовано в цьому репо | Очікується робота                | Очікується робота через `npm:pg`        |
| `SqliteDialect` + `better-sqlite3` | Протестовано в цьому репо | Очікується робота (Node-API)       | Не рекомендовано (нативний аддон)       |
| `MysqlDialect` + `mysql2`          | Протестовано в цьому репо | Очікується робота                | Тут не розглядається                    |
| `MssqlDialect` + `tedious`         | Підтримується           | Тут не розглядається               | Тут не розглядається                    |

:::tip

У Bun надавайте перевагу `better-sqlite3` для SQLite — саме цей драйвер використовується в тестах цього репозиторію, і Bun завантажує його як звичайний модуль Node-API. Вбудований у Bun `bun:sqlite` потребує стороннього діалекту Kysely, який цей проєкт не використовує й не тестує; якщо ви обираєте його, перевірте його роботу на власному навантаженні самостійно.

:::

У Deno уникайте нативних аддонів: обирайте мережеву базу даних (PostgreSQL через `npm:pg` — найпростіший шлях) замість SQLite.

## Ініціалізація для кожного середовища виконання {#per-runtime-bootstrap}

Той самий код Kysera працює скрізь; відрізняються лише імпорт драйвера та налаштування підключення.

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (SQLite via better-sqlite3) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Запускайте командою `bun run app.ts` — етап збірки не потрібен; Bun виконує TypeScript напряму.

### Deno (PostgreSQL через специфікатори npm:) {#deno-postgresql-via-npm-specifiers}

Спрямуйте `.npmrc` вашого проєкту на [реєстр Omnitron](/uk/docs/getting-started#prerequisites) перед розв'язанням імпортів `npm:`. Закомітьте отриманий lockfile Deno.

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Для більших проєктів перенесіть специфікатори `npm:` до мапи `imports` у `deno.json`, щоб вихідні файли використовували звичайні імпорти `kysely` / `@kysera/*` та залишалися переносимими між середовищами виконання.

Дві примітки щодо Deno:

- `getEnv` потребує прапорця `--allow-env`; без нього функція повертає `undefined` замість помилки.
- Deno вимагає префікса `node:` для вбудованих імпортів. Опубліковані збірки Kysera вже гарантують це — крок пост-збірки відновлює префікси, які видаляє бандлер, тож `@kysera/core/cursor-crypto` та `@kysera/rls` завантажуються в Deno без проблем.

## Пов'язані матеріали {#related}

- [Початок роботи](/uk/docs/getting-started)
- [Конфігурація кількох баз даних](/uk/docs/guides/multi-database) — детальне налаштування підключень для кожного діалекту
- [Експлуатація в продакшені](/uk/docs/guides/production) — перевірки стану, відмовостійкість, завершення роботи
- [Усунення несправностей](/uk/docs/guides/troubleshooting)
