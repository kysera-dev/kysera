---
title: "Архитектура"
description: "Понимание архитектуры и паттернов проектирования Kysera"
slug: "/ru/docs/core-concepts/architecture"
locale: "ru"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Архитектура {#architecture}


Kysera построена по модульной многослойной архитектуре, ориентированной на гибкость, типобезопасность и готовность к промышленной эксплуатации. В её основе лежат три базовых слоя: **Базовые утилиты** → **Executor (фундамент)** → **Паттерны доступа к данным (DAL/Repository)**.

## Принципы проектирования {#design-principles}

### 1. Минимальное ядро, всё остальное опционально {#1-minimal-core-optional-everything}

Базовый пакет намеренно сделан минималистичным (~8 КБ):

- Обработка ошибок и коды ошибок
- Помощники для пагинации (на основе offset и cursor)
- Определения типов (`Executor`, `Timestamps` и др.)
- Интерфейс логгера

Инфраструктурные утилиты (проверка работоспособности, повторы, отладка, тестирование) вынесены в отдельные подключаемые пакеты:

- `@kysera/infra` — проверки работоспособности (health checks), повторы (retry), автоматический выключатель (circuit breaker), корректное завершение работы (shutdown)
- `@kysera/debug` — логирование запросов, профилирование, форматирование SQL
- `@kysera/testing` — утилиты для тестирования (откат транзакций, фабрики)

Всё остальное (паттерн репозитория, плагины) опционально и поддерживает tree-shaking.

### 2. Минимум внешних зависимостей {#2-minimal-external-dependencies}

Базовые пакеты имеют минимум зависимостей времени выполнения:

- `@kysera/executor` не имеет зависимостей времени выполнения (только `kysely` как peer-зависимость)
- `@kysera/core` указывает `@kysera/executor` в зависимостях, но импортирует из него только типы
- Все остальные базовые пакеты зависят только от внутренних пакетов Kysera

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

Это обеспечивает:

- Минимальную поверхность атаки с точки зрения безопасности
- Отсутствие раздувания из-за транзитивных зависимостей
- Полный контроль над выполнением кода
- Поддержку tree-shaking для экспортов

### 3. Архитектура только для ESM {#3-esm-only-architecture}

Kysera поставляется исключительно в формате ESM для современных сред выполнения:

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

Преимущества:

- Более быстрая загрузка модулей
- Более эффективный tree-shaking
- Совместимость с Deno и Bun
- Отсутствие накладных расходов CommonJS

### 4. Строгий режим TypeScript {#4-typescript-strict-mode}

Все пакеты используют максимально строгую конфигурацию TypeScript:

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

## Трёхуровневая архитектура {#3-layer-architecture}

В современной архитектуре фундаментальным слоем выступает **@kysera/executor**:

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

Сплошная линия — это путь выполнения запроса: ваше приложение вызывает запрос репозитория или DAL, executor применяет зарегистрированные плагины к конструктору запросов, и итоговый SQL выполняется через Kysely в базе данных. Детали, которые схема сжимает:

- **Плагины** регистрируются в executor один раз (`createExecutor(db, [...])`), и с этого момента перехватывают каждый запрос, независимо от того, какой паттерн доступа к данным его инициировал.
- **@kysera/executor** занимает ~8 КБ и не имеет зависимостей времени выполнения; его тип `KyseraExecutor` расширяет `Kysely<DB>`, поэтому он подходит всюду, где ожидается экземпляр Kysely.
- **Пакеты утилит** располагаются рядом со стеком, а не внутри пути запроса: `@kysera/core` (~8 КБ) является зависимостью времени выполнения для пакетов паттернов и плагинов, тогда как `@kysera/infra`, `@kysera/debug` и `@kysera/testing` подключаются опционально, и ни один другой пакет от них не зависит.

### Поток зависимостей {#dependency-flow}

Стрелки направлены от пакета к тому, от чего он зависит:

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

Две связи заслуживают пояснения: `@kysera/core` указывает `@kysera/executor` в зависимостях, но импортирует из него только типы, поэтому код executor не попадает в бандлы core. Кроме того, `@kysera/audit`, `@kysera/rls` и `@kysera/timestamps` дополнительно объявляют `@kysera/repository` в качестве peer-зависимости для своих расширений репозиториев — пакету `@kysera/soft-delete` это не требуется.

## Паттерн фабрики репозиториев {#repository-factory-pattern}

Паттерн фабрики обеспечивает чистое внедрение зависимостей:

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

## Архитектура плагинов {#plugin-architecture}

Плагины расширяют функциональность через фундаментальный слой `@kysera/executor`:

### Прохождение плагинов через Executor {#plugin-flow-through-executor}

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

### 1. Перехватчики запросов (работают и с Repository, и с DAL) {#1-query-interceptors-work-with-both-repository--dal}

Модифицируют запросы перед выполнением через executor:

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

### 2. Расширения репозиториев (работают только с Repository) {#2-repository-extensions-work-with-repository-only}

Добавляют новые методы в репозитории:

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

## Характеристики производительности {#performance-characteristics}

| Пакет              | Размер       | Накладные расходы            | Зависимости        |
| ------------------ | ------------ | ---------------------------- | ------------------ |
| @kysera/core       | ~8 КБ        | Минимальные                  | executor           |
| @kysera/executor   | ~8 КБ        | &lt;0.1 мс (без перехватчиков)| 0                  |
|                    |              | &lt;0.2 мс (с перехватчиками) | (kysely peer)      |
| @kysera/repository | ~22 КБ       | &lt;0.3 мс на запрос         | executor, dal, core|
| @kysera/dal        | ~4 КБ        | &lt;0.2 мс на запрос         | executor, core     |
| @kysera/infra      | ~12 КБ       | &lt;0.2 мс на запрос         | core               |
| @kysera/debug      | ~5 КБ        | &lt;0.1 мс на запрос         | core               |
| @kysera/testing    | ~6 КБ        | Только для разработки        | core               |
| Плагины            | 4–12 КБ каждый| &lt;0.1 мс на запрос        | executor, core     |

### Бенчмарки {#benchmarks}

- Курсорная пагинация: 72 тыс. запросов/сек
- Плагин отладки: 18 тыс. запросов/сек с управлением памятью
- Кодирование курсоров: 4–5 млн операций/сек
