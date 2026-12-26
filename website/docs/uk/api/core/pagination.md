---
title: "Пагінація"
description: "Довідник API утиліт для пагінації"
slug: "/uk/docs/api/core/pagination"
locale: "uk"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Пагінація {#pagination}

Утиліти для пагінації на основі зміщення (offset) та курсорів (cursor).

## paginate {#paginate}

Пагінація запитів на основі зміщення.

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

### Стратегії підрахунку {#count-strategies}

На великих таблицях запит `COUNT(*)` для отримання `total` може коштувати дорожче, ніж сама
вибірка сторінки. Опція `count` визначає стратегію підрахунку:

| Режим | Поведінка |
| --- | --- |
| `'exact'` (за замовчуванням) | Виконує `COUNT(*)`. Незмінна стандартна поведінка. |
| `'none'` | Повністю пропускає підрахунок. `total`/`totalPages` не повертаються; `hasNext` визначається за допомогою вибірки `limit + 1` рядків. |
| `'estimated'` | Лише PostgreSQL: зчитує статистику планувальника (`pg_class.reltuples`) для базової таблиці запиту замість повного підрахунку. Переходить на `'exact'` в інших діалектах, для запитів із кількома таблицями у FROM, для таблиць, які ніколи не аналізувалися (`reltuples = -1`), або якщо запит оцінки завершився помилкою. `hasNext` усе одно визначається через вибірку `limit + 1`. |

Коли передано `count`, стратегія, яка фактично сформувала результат,
повертається в `pagination.countMode` (якщо запит `'estimated'` перейшов у запасний режим,
буде вказано `'exact'`).

:::caution{title="Приблизний підрахунок — це статистика всієї таблиці"}
`'estimated'` відображає кількість рядків базової таблиці станом на останній запуск
ANALYZE/autovacuum — він ігнорує ваші умови `WHERE`/`JOIN` і може бути застарілим.
Використовуйте його для підказок в інтерфейсі («~12 400 результатів»), але ніколи — для логіки,
чутливої до точності. Зверніть увагу, що статистика стосується всієї таблиці, тому при захисті на рівні рядків (row-level security)
оцінка не обмежується рядками, видимими поточному користувачеві.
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

### Приклад {#example}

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

Курсорна пагінація для ефективної роботи з великими наборами даних.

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

:::tip{title="Безпека курсорів"}
Опція `security` вмикає HMAC-підпис та/або шифрування AES-256-GCM для курсорів, щоб запобігти їх підробці. Докладніше дивіться у [розділі про безпеку курсорів у @kysera/core](/uk/docs/api/core#cursor-security).
:::

### Приклад {#example-1}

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

Курсори кодуються у base64:

- **Один стовпець:** `base64(column):base64(value)`
- **Кілька стовпців:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Порівняння продуктивності {#performance-comparison}

| Метод | Часова складність | Сценарій використання |
| ------ | ------------------- | ----------------------------------- |
| Offset | O(n) на далеких сторінках | Невеликі набори даних, потрібні номери сторінок |
| Cursor | O(log n) з індексом | Великі набори даних, нескінченна прокрутка |

### Коли використовувати Offset {#when-to-use-offset}

- Потрібні номери сторінок (наприклад, «Сторінка 3 з 10»)
- Невеликі або середні набори даних (< 10 000 рядків)
- Потрібен довільний перехід на конкретну сторінку

### Коли використовувати Cursor {#when-to-use-cursor}

- Великі набори даних (> 10 000 рядків)
- Інтерфейс із нескінченною прокруткою
- Дані в реальному часі (вставки/видалення під час пагінації)
- Лише послідовний перегляд

## Оптимізації баз даних {#database-optimizations}

### Умови для багатостовпцевих курсорів {#multi-column-cursor-conditions}

Багатостовпцеві курсори генерують складені умови порівняння — однакової форми для кожного діалекту:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Кожен стовпець ORDER BY додає одну гілку OR: суворе порівняння за поточним стовпцем і рівність за всіма попередніми стовпцями. Відповідний складений індекс (нижче) забезпечує швидке виконання таких запитів.

### Індексування {#indexing}

Створюйте складені індекси для курсорної пагінації:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Спрощена курсорна пагінація, яка використовує стовпець `id` у порядку зростання. Зручна обгортка над `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Всередині викликає `paginateCursor` з параметром `orderBy: [{ column: 'id', direction: 'asc' }]`. Таблиця повинна мати стовпець `id`.

## Найкращі практики {#best-practices}

### 1. Завжди додавайте поле для розв'язання збігів (tie-breaker) {#1-always-include-tie-breaker}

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

### 2. Створюйте відповідні індекси {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Обмежуйте максимальний розмір сторінки {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Особливості окремих баз даних {#database-specific-behavior}

### Підтримувані бази даних {#supported-databases}

Пагінація Kysera підтримує PostgreSQL, MySQL, SQLite та MSSQL. Діалект зазвичай визначається автоматично, але його можна вказати явно.

### Специфічні вимоги MSSQL {#mssql-specific-requirements}

MSSQL має особливі вимоги до пагінації зі зміщенням:

#### Пагінація зі зміщенням (Offset) {#offset-pagination}

MSSQL вимагає наявності виразу `ORDER BY` при використанні пагінації зі зміщенням. Kysera використовує синтаксис `OFFSET/FETCH NEXT`:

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

**Важливо:** Якщо спробувати виконати пагінацію зі зміщенням у MSSQL без виразу `ORDER BY`, запит завершиться помилкою.

#### Курсорна пагінація {#cursor-pagination}

Курсорна пагінація в MSSQL використовує вираз `TOP` для ефективних запитів:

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

PostgreSQL використовує стандартний синтаксис `LIMIT`; багатостовпцеві курсори формують такі самі складені умови, як і в інших діалектах:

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

(Додатковий рядок — `LIMIT 21` для `limit: 20` — вибирається для визначення `hasNext`, а потім відкидається.)

### MySQL та SQLite {#mysql-and-sqlite}

MySQL та SQLite використовують стандартний синтаксис `LIMIT/OFFSET`:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### Автовизначення та явний діалект {#auto-detection-vs-explicit-dialect}

Параметр діалекту є необов'язковим. Kysera зазвичай автоматично визначає тип бази даних з екземпляра Kysely, але ви можете перевизначити його вручну:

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
