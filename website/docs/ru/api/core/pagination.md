---
title: "Пагинация"
description: "Справочник API утилит для пагинации"
slug: "/ru/docs/api/core/pagination"
locale: "ru"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Пагинация {#pagination}

Утилиты для пагинации со смещением и курсорной пагинации.

## paginate {#paginate}

Пагинация запросов на основе смещения (offset).

<!-- doc-snippet: skip -->
```typescript
async function paginate<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

### PaginationOptions {#paginationoptions}

```typescript
interface PaginationOptions {
  page?: number // Page number (default: 1, max: 1,000,000)
  limit?: number // Items per page (default: 20, max: 10,000)
  cursor?: string // Cursor string for cursor-based pagination
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  count?: 'exact' | 'none' | 'estimated' // Total-count strategy (default: 'exact')
}
```

### Стратегии подсчёта {#count-strategies}

На больших таблицах запрос `COUNT(*)`, вычисляющий `total`, может оказаться дороже самой
выборки страницы. Опция `count` задаёт стратегию подсчёта:

| Режим | Поведение |
| --- | --- |
| `'exact'` (по умолчанию) | Выполняет `COUNT(*)`. Прежнее поведение без изменений. |
| `'none'` | Полностью пропускает подсчёт. Поля `total`/`totalPages` не возвращаются; `hasNext` определяется путём выборки `limit + 1` строк. |
| `'estimated'` | Только для PostgreSQL: читает статистику планировщика (`pg_class.reltuples`) для базовой таблицы запроса вместо полного подсчёта. На других диалектах, при `FROM` не из одной таблицы, для ни разу не анализировавшихся таблиц (`reltuples = -1`) или при ошибке запроса оценки выполняется откат к `'exact'`. `hasNext` по-прежнему определяется через выборку `limit + 1` строк. |

Когда передана опция `count`, фактически использованная стратегия возвращается
в поле `pagination.countMode` (при откате стратегии `'estimated'` возвращается `'exact'`).

:::caution{title="Приблизительный подсчёт основан на статистике всей таблицы"}
`'estimated'` отражает количество строк базовой таблицы по последним данным
`ANALYZE`/`autovacuum` — оно игнорирует условия `WHERE`/`JOIN` и может быть устаревшим.
Используйте этот режим для подсказок в интерфейсе («~12 400 результатов»), но не для логики,
критичной к точности. Учтите, что статистика собирается по всей таблице, поэтому при использовании
политик защиты на уровне строк (RLS) оценка не ограничивается строками, видимыми текущему пользователю.
:::

```typescript
// Skip the COUNT on an infinite-scroll feed
const feed = await paginate(query, { page: 1, limit: 50, count: 'none' })
feed.pagination.hasNext // derived from limit + 1 probe
feed.pagination.total // undefined

// Planner-statistics estimate on PostgreSQL
const approx = await paginate(query, {
  page: 1,
  limit: 50,
  dialect: 'postgres',
  count: 'estimated'
})
approx.pagination.countMode // 'estimated' (or 'exact' if it fell back)
```

### PaginatedResult {#paginatedresult}

```typescript
interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string
    prevCursor?: string
    countMode?: 'exact' | 'none' | 'estimated' // Present when `count` was passed
  }
}
```

### Пример {#example}

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(db.selectFrom('users').selectAll().where('status', '=', 'active'), {
  page: 1,
  limit: 20
})

console.log(result)
// {
//   data: [...],
//   pagination: {
//     page: 1,
//     limit: 20,
//     total: 150,
//     totalPages: 8,
//     hasNext: true,
//     hasPrev: false
//   }
// }
```

## paginateCursor {#paginatecursor}

Курсорная пагинация для эффективной работы с большими наборами данных.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursor<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options: CursorOptions<O>
): Promise<PaginatedResult<O>>
```

### CursorOptions {#cursoroptions}

```typescript
interface CursorOptions<O> {
  orderBy: Array<{
    column: keyof O & string
    direction: 'asc' | 'desc'
  }>
  limit?: number // Default: 20, max: 10,000
  cursor?: string // Cursor from previous page
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  security?: CursorSecurityOptions // Security options for cursor signing/encryption
}
```

:::tip{title="Безопасность курсоров"}
Опция `security` включает HMAC-подпись и/или шифрование AES-256-GCM для курсоров, предотвращая их подделку. Подробности см. в [разделе о безопасности курсоров в @kysera/core](/ru/docs/api/core#cursor-security).
:::

### Пример {#example-1}

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Next page using cursor
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Результат {#result}

<!-- doc-snippet: skip -->
```typescript
{
  data: [...],
  pagination: {
    limit: 20,
    hasNext: true,
    hasPrev: true,
    nextCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...',
    prevCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...'
  }
}
```

## Формат курсора {#cursor-format}

Курсоры кодируются в base64:

- **Один столбец:** `base64(column):base64(value)`
- **Несколько столбцов:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Сравнение производительности {#performance-comparison}

| Метод | Временная сложность | Сценарий использования |
| ------ | ------------------- | ----------------------------------- |
| Offset | O(n) на дальних страницах | Небольшие наборы данных, нужны номера страниц |
| Cursor | O(log n) при наличии индекса | Большие наборы данных, бесконечная прокрутка |

### Когда использовать пагинацию со смещением {#when-to-use-offset}

- Нужны номера страниц (например, «Страница 3 из 10»)
- Небольшие и средние наборы данных (< 10 000 строк)
- Требуется произвольный доступ к страницам

### Когда использовать курсорную пагинацию {#when-to-use-cursor}

- Большие наборы данных (> 10 000 строк)
- Интерфейс с бесконечной прокруткой
- Данные, обновляемые в реальном времени (вставки/удаления во время пагинации)
- Только последовательный доступ

## Оптимизации для баз данных {#database-optimizations}

### Условия курсора по нескольким столбцам {#multi-column-cursor-conditions}

Курсоры по нескольким столбцам генерируют составные условия сравнения — одинаковой структуры во всех диалектах:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Каждый столбец из `ORDER BY` добавляет одну ветвь `OR`: строгое сравнение по текущему столбцу и равенство по всем предыдущим столбцам. Соответствующий составной индекс (см. ниже) сохраняет высокую скорость таких запросов.

### Индексирование {#indexing}

Создавайте составные индексы для курсорной пагинации:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Упрощённая курсорная пагинация, использующая столбец `id` по возрастанию. Удобная обёртка вокруг `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Внутри вызывает `paginateCursor` с `orderBy: [{ column: 'id', direction: 'asc' }]`. В таблице должен присутствовать столбец `id`.

## Лучшие практики {#best-practices}

### 1. Всегда добавляйте поле для разрешения неоднозначности {#1-always-include-tie-breaker}

```typescript
// Good: Include unique column for consistent ordering
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique tie-breaker
  ]
}

// Bad: May have inconsistent ordering
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Создавайте подходящие индексы {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Ограничивайте максимальный размер страницы {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Поведение в различных СУБД {#database-specific-behavior}

### Поддерживаемые базы данных {#supported-databases}

Пагинация в Kysera поддерживает PostgreSQL, MySQL, SQLite и MSSQL. Диалект обычно определяется автоматически, но его можно указать явно.

### Особые требования MSSQL {#mssql-specific-requirements}

В MSSQL действуют особые требования к пагинации со смещением:

#### Пагинация со смещением {#offset-pagination}

MSSQL требует наличия выражения `ORDER BY` при использовании пагинации со смещением. Kysera использует синтаксис `OFFSET/FETCH NEXT`:

```typescript
import { paginate } from '@kysera/core'

// MSSQL offset pagination
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // ORDER BY required for MSSQL
  {
    page: 1,
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT * FROM users
// ORDER BY id ASC
// OFFSET 0 ROWS
// FETCH NEXT 20 ROWS ONLY
```

**Важно:** при попытке выполнить пагинацию со смещением в MSSQL без `ORDER BY` запрос завершится ошибкой.

#### Курсорная пагинация {#cursor-pagination}

Курсорная пагинация в MSSQL использует выражение `TOP` для эффективных запросов:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT TOP 21 * FROM posts
// WHERE (created_at < @p1 OR (created_at = @p1 AND id < @p2))
// ORDER BY created_at DESC, id DESC
```

### PostgreSQL {#postgresql}

PostgreSQL использует стандартный синтаксис `LIMIT`; курсоры по нескольким столбцам формируют те же составные условия, что и в других диалектах:

```typescript
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20
  }
)

// Generated SQL:
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21
```

(Лишняя строка — `LIMIT 21` при `limit: 20` — выбирается для вычисления `hasNext`, а затем отбрасывается.)

### MySQL и SQLite {#mysql-and-sqlite}

MySQL и SQLite используют стандартный синтаксис `LIMIT/OFFSET`:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### Автоопределение и явное указание диалекта {#auto-detection-vs-explicit-dialect}

Параметр диалекта необязателен. Kysera обычно автоматически определяет тип базы данных по экземпляру Kysely, но вы можете переопределить его:

<!-- doc-snippet: skip -->
```typescript
// Auto-detected (recommended)
const result = await paginate(query, { page: 1, limit: 20 })

// Explicit dialect (for testing or specific optimizations)
const result = await paginate(query, {
  page: 1,
  limit: 20,
  dialect: 'mssql'
})
```
