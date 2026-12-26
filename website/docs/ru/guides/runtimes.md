---
title: "Node.js, Bun и Deno"
description: "Запуск Kysera в различных средах выполнения JavaScript — гарантии, тестирование и настройка для каждой среды"
slug: "/ru/docs/guides/runtimes"
locale: "ru"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun и Deno {#node-js-bun-and-deno}

Kysera поддерживает все три серверные среды выполнения JavaScript. В этом руководстве объясняется, что конкретно означает «кросс-рантаймовость» для этих пакетов, какие части зависят от среды выполнения (в основном драйверы) и как настроить запуск в каждой среде.

## Что здесь означает кросс-рантаймовость {#what-cross-runtime-means-here}

- **Только ESM.** Каждый пакет поставляется с `"type": "module"` и исключительно с ESM-экспортами — без сборок CommonJS.
- **Платформенно-нейтральные сборки.** Пакеты собираются как чистый современный ESM без встроенных прослоек (shims) для Node или совместимости с CJS; всё, что специфично для среды выполнения (встроенные модули Node, драйверы баз данных), остаётся внешним по отношению к бандлу.
- **Kysely является peer-зависимостью для всех 13 библиотек.** Устанавливайте его вместе с драйвером для вашей базы данных. CLI объявляет Kysely и поддерживаемые им драйверы напрямую.
- **Встроенные модули Node используются экономно и с префиксом `node:`**, который распознают и Node, и Bun, и Deno:
  - `node:crypto` обеспечивает пагинацию с подписанными курсорами в `@kysera/core/cursor-crypto` и проверку публичного ключа в CLI и `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` в `@kysera/rls` для передачи контекста. Поддерживается всеми тремя средами выполнения.
- **Определение среды выполнения вместо предположений** там, где окружение действительно отличается: `getEnv` (ниже) для переменных окружения и вспомогательные функции завершения работы в `@kysera/infra`, которые проверяют поддержку сигналов процесса и при их отсутствии выводят предупреждение, переходя на ручное завершение (`createShutdownController`).

Библиотеки объявляют требования **Node.js >= 22** и **Bun >= 1.0**. Для CLI и создаваемых им проектов требуется **Node.js >= 22.18.0**. В Deno нет аналога поля `engines`; предполагается использование актуальных версий Deno с поддержкой спецификаторов `npm:`.

### Протестировано и ожидается к работе {#tested-vs-expected-to-work}

Говоря точно о гарантиях:

- Полный набор тестов (модульные + интеграционные для нескольких БД против PostgreSQL, MySQL и SQLite) запускается в **Node.js**; CI использует Node 22.x и 24.x.
- **Bun** и **Deno** проверяются одним и тем же дымовым тестом (`test/runtime-compatibility.mjs`). Он импортирует все 13 пакетов в каждой среде выполнения и проверяет функции, чувствительные к рантайму (подпись курсоров через `node:crypto`, контекст RLS через `node:async_hooks`):

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- **Драйверы** баз данных проверяются автоматическим набором тестов только в Node. Ожидается, что в Bun и Deno перечисленные ниже драйверы работают согласно их собственной поддержке этих сред, но они не входят в автоматическую матрицу тестирования этого репозитория.

## Переменные окружения: `getEnv` {#environment-variables-getenv}

Функция `getEnv` из `@kysera/core` считывает переменные окружения в любой среде выполнения — `process.env` в Node.js и Bun, `Deno.env.get()` в Deno — и возвращает `undefined` (вместо выбрасывания исключения) в браузерах или при запуске Deno без флага `--allow-env`:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Драйверы — часть, зависящая от среды выполнения {#drivers-are-the-runtime-specific-part}

Сама Kysera не зависит от диалекта; ограничения среды выполнения исходят от диалектов Kysely и лежащих в их основе драйверов. Kysely 0.29 поставляется с `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (совместимые с `better-sqlite3` дескрипторы) и `MssqlDialect` (`tedious` + `tarn`).

| Диалект / драйвер | Node.js ≥ 22 | Bun ≥ 1.0 | Deno |
| ----------------- | ------------ | --------- | ---- |
| `PostgresDialect` + `pg` | Протестировано в репозитории | Ожидается работа | Ожидается работа через `npm:pg` |
| `SqliteDialect` + `better-sqlite3` | Протестировано в репозитории | Ожидается работа (Node-API) | Не рекомендуется (нативный аддон) |
| `MysqlDialect` + `mysql2` | Протестировано в репозитории | Ожидается работа | Здесь не рассматривается |
| `MssqlDialect` + `tedious` | Поддерживается | Здесь не рассматривается | Здесь не рассматривается |

:::tip

В Bun для SQLite отдавайте предпочтение `better-sqlite3` — именно этот драйвер используется в собственных тестах этого репозитория, и Bun загружает его как обычный модуль Node-API. Встроенный в Bun `bun:sqlite` требует стороннего диалекта Kysely, который в данном проекте не используется и не тестируется; если вы решите его использовать, проверьте его работу под вашей нагрузкой самостоятельно.

:::

В Deno избегайте нативных аддонов: вместо SQLite выберите сетевую базу данных (PostgreSQL через `npm:pg` — самый простой путь).

## Настройка для каждой среды выполнения {#per-runtime-bootstrap}

Один и тот же код Kysera работает везде; отличаются только импорт драйвера и настройка подключения.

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

### Bun (SQLite через better-sqlite3) {#bun-sqlite-via-better-sqlite3}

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

Запускайте с помощью `bun run app.ts` — шаг сборки не требуется; Bun выполняет TypeScript напрямую.

### Deno (PostgreSQL через спецификаторы npm:) {#deno-postgresql-via-npm-specifiers}

Направьте файл `.npmrc` вашего проекта на [реестр Omnitron](/ru/docs/getting-started#prerequisites) перед разрешением импортов `npm:`. Зафиксируйте полученный lock-файл Deno в репозитории.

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

В более крупных проектах перенесите спецификаторы `npm:` в карту `imports` файла `deno.json`, чтобы в исходных файлах использовались обычные импорты `kysely` / `@kysera/*`, оставаясь переносимыми между средами выполнения.

Два примечания по Deno:

- `getEnv` требует флаг `--allow-env`; без него функция возвращает `undefined` вместо выбрасывания исключения.
- Deno требует префикс `node:` в импортах встроенных модулей. Опубликованные сборки Kysera уже гарантируют это — шаг постобработки восстанавливает префиксы, которые удаляет сборщик, — поэтому `@kysera/core/cursor-crypto` и `@kysera/rls` загружаются в Deno без проблем.

## См. также {#related}

- [Начало работы](/ru/docs/getting-started)
- [Конфигурация для нескольких баз данных](/ru/docs/guides/multi-database) — подробнее о настройке подключения для каждого диалекта
- [Эксплуатация в продакшене](/ru/docs/guides/production) — проверки состояния, отказоустойчивость, завершение работы
- [Устранение неполадок](/ru/docs/guides/troubleshooting)
