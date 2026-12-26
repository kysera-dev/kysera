---
title: "Архітектура"
description: "Розуміння архітектурного дизайну та патернів Kysera"
slug: "/uk/docs/core-concepts/architecture"
locale: "uk"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Архітектура {#architecture}


Kysera побудована за модульною, багатошаровою архітектурою, розробленою для гнучкості, безпеки типів та готовності до продакшену. Архітектура базується на трьох основних рівнях: **Базові утиліти** → **Executor (Фундамент)** → **Патерни доступу до даних (DAL/Repository)**.

## Принципи проєктування {#design-principles}

### 1. Мінімальне ядро, усе інше — опціонально {#1-minimal-core-optional-everything}

Базовий пакет навмисно зроблено мінімальним (~8 КБ):

- Обробка помилок і коди помилок
- Допоміжні функції пагінації (на основі offset та cursor)
- Визначення типів (`Executor`, `Timestamps` тощо)
- Інтерфейс логера

Інфраструктурні утиліти (перевірка стану, повторні спроби, налагодження, тестування) винесені в окремі опціональні пакети:

- `@kysera/infra` — перевірки стану (health checks), повторні спроби, circuit breaker, коректне завершення роботи
- `@kysera/debug` — логування запитів, профілювання, форматування SQL
- `@kysera/testing` — утиліти для тестування (відкат транзакцій, фабрики)

Усе інше (патерн репозиторію, плагіни) є опціональним і підтримує tree-shaking.

### 2. Мінімум зовнішніх залежностей {#2-minimal-external-dependencies}

Базові пакети мають мінімальну кількість залежностей часу виконання:

- `@kysera/executor` не має жодної залежності часу виконання (лише `kysely` як peer-залежність)
- `@kysera/core` вказує `@kysera/executor` у залежностях, але імпортує з нього лише типи
- Усі інші базові пакети залежать лише від внутрішніх пакетів Kysera

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

Це забезпечує:

- Мінімальну поверхню безпеки
- Відсутність роздування через транзитивні залежності
- Повний контроль над виконанням коду
- Експорти, сумісні з tree-shaking

### 3. Архітектура лише для ESM {#3-esm-only-architecture}

Kysera підтримує лише ESM для сучасних середовищ виконання:

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

Переваги:

- Швидше завантаження модулів
- Кращий tree-shaking
- Сумісність із Deno та Bun
- Відсутність накладних витрат CommonJS

### 4. Суворий режим TypeScript {#4-typescript-strict-mode}

Усі пакети використовують найсуворішу конфігурацію TypeScript:

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## 3-рівнева архітектура {#3-layer-architecture}

Сучасна архітектура використовує **@kysera/executor** як фундаментальний рівень:

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

Суцільний шлях — це шлях запиту: ваш застосунок викликає запит репозиторію або DAL, executor застосовує зареєстровані плагіни до конструктора запитів, і фінальний SQL виконується через Kysely у базі даних. Деталі, стиснуті на діаграмі:

- **Плагіни** реєструються в executor один раз (`createExecutor(db, [...])`) і відтоді перехоплюють кожен запит, незалежно від того, який патерн доступу до даних його ініціював.
- **@kysera/executor** має розмір ~8 КБ і нуль залежностей часу виконання; його тип `KyseraExecutor` розширює `Kysely<DB>`, тому він підходить усюди, де очікується екземпляр Kysely.
- **Допоміжні пакети** розташовані поруч зі стеком, а не всередині шляху запиту: `@kysera/core` (~8 КБ) є залежністю часу виконання для пакетів патернів і плагінів, тоді як `@kysera/infra`, `@kysera/debug` та `@kysera/testing` є опціональними, і від них не залежить жоден інший пакет.

### Потік залежностей {#dependency-flow}

Стрілки вказують від пакета до того, від чого він залежить:

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

Два зв’язки варто відзначити окремо: `@kysera/core` вказує `@kysera/executor` як залежність, але імпортує з нього лише типи, тому код executor не потрапляє до бандлів core. А `@kysera/audit`, `@kysera/rls` та `@kysera/timestamps` додатково оголошують `@kysera/repository` як peer-залежність для своїх розширень репозиторію — `@kysera/soft-delete` це не потрібно.

## Патерн фабрики репозиторіїв {#repository-factory-pattern}

Патерн фабрики забезпечує чисте впровадження залежностей (dependency injection):

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## Архітектура плагінів {#plugin-architecture}

Плагіни розширюють функціональність через фундаментальний рівень `@kysera/executor`:

### Потік плагіна через Executor {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. Перехоплювачі запитів (працюють як із Repository, так і з DAL) {#1-query-interceptors-work-with-both-repository--dal}

Модифікуйте запити перед виконанням через executor:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. Розширення репозиторію (працюють лише з Repository) {#2-repository-extensions-work-with-repository-only}

Додавайте нові методи до репозиторіїв:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## Характеристики продуктивності {#performance-characteristics}

| Пакет              | Розмір      | Накладні витрати               | Залежності          |
| ------------------ | ----------- | ------------------------------ | ------------------- |
| @kysera/core       | ~8 КБ       | Мінімальні                     | executor            |
| @kysera/executor   | ~8 КБ       | &lt;0.1 мс (без перехоплювачів)| 0                   |
|                    |             | &lt;0.2 мс (із перехоплювачами)| (kysely peer)       |
| @kysera/repository | ~22 КБ      | &lt;0.3 мс на запит            | executor, dal, core |
| @kysera/dal        | ~4 КБ       | &lt;0.2 мс на запит            | executor, core      |
| @kysera/infra      | ~12 КБ      | &lt;0.2 мс на запит            | core                |
| @kysera/debug      | ~5 КБ       | &lt;0.1 мс на запит            | core                |
| @kysera/testing    | ~6 КБ       | Лише для розробки              | core                |
| Плагіни            | 4-12 КБ кожен| &lt;0.1 мс на запит           | executor, core      |

### Бенчмарки {#benchmarks}

- Курсорна пагінація: 72 тис. запитів/секунду
- Плагін налагодження: 18 тис. запитів/секунду з керуванням пам’яттю
- Кодування курсора: 4–5 млн операцій/секунду
