---
title: "Пагінація"
description: "Стратегії та реалізація пагінації"
slug: "/uk/docs/guides/pagination"
locale: "uk"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Пагінація {#pagination}

Реалізація ефективної пагінації за допомогою Kysera.

## Полегшене зміщення (applyOffset) {#lightweight-offset-applyoffset}

Коли загальна кількість записів не потрібна, використовуйте `applyOffset`, щоб отримати приріст продуктивності приблизно на 50%:

```typescript
import { applyOffset } from '@kysera/core'

// Simple pagination without COUNT(*)
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Infinite scroll pattern
async function loadMore(offset: number) {
  const posts = await applyOffset(
    db.selectFrom('posts').selectAll().where('published', '=', true).orderBy('created_at', 'desc'),
    { limit: 20, offset }
  ).execute()

  return {
    posts,
    hasMore: posts.length === 20 // If full page, might be more
  }
}
```

**Основні можливості:**

- Без запиту COUNT(\*)
- Ліміт: 1–100 (автоматично обмежується; `applyOffset` використовує внутрішній максимум 100)
- Сумісність із PostgreSQL, MySQL, SQLite та MSSQL

**Перевірка меж:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Offset-пагінація {#offset-pagination}

Традиційна сторінкова пагінація із загальною кількістю записів.

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('posts').selectAll().where('status', '=', 'published'),
  { page: 1, limit: 20 }
)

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

### Перевірка меж {#bounds-checking}

Kysera автоматично застосовує безпечні обмеження, щоб запобігти проблемам із продуктивністю:

```typescript
// Page bounds (internal max = 1,000,000)
paginate(query, { page: 0 }) // Uses page 1 (minimum)
paginate(query, { page: 15000 }) // Uses page 15000 (within bounds)
paginate(query, { page: 2_000_000 }) // Uses page 1,000,000 (max)
paginate(query, { page: -5 }) // Uses page 1 (minimum)

// Limit bounds (internal max = 10,000 for paginate/paginateCursor)
paginate(query, { page: 1, limit: 0 }) // Uses limit 0 (special case: no results)
paginate(query, { page: 1, limit: 20000 }) // Uses limit 10,000 (max)
paginate(query, { page: 1, limit: -10 }) // Uses limit 1 (minimum)

// MSSQL requires ORDER BY for offset pagination
paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

**Важливо:** великі номери сторінок при offset-пагінації змушують базу даних пропускати багато рядків і знижують продуктивність. Для великих наборів даних або великих номерів сторінок використовуйте курсорну пагінацію.

### Коли використовувати {#when-to-use}

- Потрібні номери сторінок (наприклад, «Сторінка 3 з 10»)
- Малі та середні набори даних
- Потрібен довільний доступ до будь-якої сторінки
- Адміністративні панелі, прості списки

### Переваги та недоліки {#pros-and-cons}

| Переваги                       | Недоліки                                  |
| ------------------------------ | ----------------------------------------- |
| Простота реалізації            | O(n) на далеких сторінках                 |
| Номери сторінок                | Неконсистентність при зміні даних         |
| Перехід на будь-яку сторінку   | Деградація продуктивності                 |
| Вбудовані обмеження            | Максимум 10 000 рядків на сторінку        |

## Курсорна пагінація {#cursor-pagination}

Ефективна пагінація на основі ключового набору (keyset).

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Always include unique tie-breaker
  ],
  limit: 20
})

// Next page
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Перевірка меж {#bounds-checking-1}

Курсорна пагінація також обмежує значення `limit` для безпеки:

<!-- doc-snippet: skip -->
```typescript
// Limit bounds automatically enforced (internal max = 10,000)
paginateCursor(query, { orderBy: [...], limit: 0 }) // Uses 0 (special case: no results)
paginateCursor(query, { orderBy: [...], limit: 20000 }) // Uses 10,000 (max)
paginateCursor(query, { orderBy: [...], limit: -10 }) // Uses 1 (minimum)

// No page limit - cursor pagination scales to any dataset size
const millionthPage = await paginateCursor(query, {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  cursor: lastCursor // Still O(log n) performance!
})

// MSSQL uses TOP clause for cursor pagination
paginateCursor(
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
```

### Коли використовувати {#when-to-use-1}

- Великі набори даних
- Інтерфейси з нескінченною прокруткою
- Дані в реальному часі (часті вставки/видалення)
- Відповіді API
- Мобільні застосунки
- Коли потрібна стабільна продуктивність за будь-якого розміру даних

### Переваги та недоліки {#pros-and-cons-1}

| Переваги                               | Недоліки                                 |
| -------------------------------------- | ---------------------------------------- |
| O(log n) за наявності індексу          | Немає номерів сторінок                   |
| Стабільність при зміні даних           | Лише послідовний доступ                  |
| Передбачувана продуктивність           | Складніша реалізація                     |
| Немає обмеження на глибину             | Потребує унікального порядку сортування  |

## Пагінація в репозиторіях {#repository-pagination}

Використання методів репозиторію:

```typescript
// Offset
const page = await userRepo.paginate({
  limit: 20,
  offset: 0,
  orderBy: 'created_at',
  orderDirection: 'desc'
})

// Cursor
const result = await userRepo.paginateCursor({
  limit: 20,
  cursor: null,
  orderBy: 'created_at',
  orderDirection: 'desc'
})
```

## Реалізація API {#api-implementation}

### REST API з Offset {#rest-api-with-offset}

```typescript
app.get('/posts', async (req, res) => {
  const page = parseInt(req.query.page) || 1
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)

  const result = await paginate(db.selectFrom('posts').selectAll(), { page, limit })

  res.json({
    data: result.data,
    meta: {
      page: result.pagination.page,
      limit: result.pagination.limit,
      total: result.pagination.total,
      totalPages: result.pagination.totalPages
    },
    links: {
      self: `/posts?page=${page}&limit=${limit}`,
      first: `/posts?page=1&limit=${limit}`,
      last: `/posts?page=${result.pagination.totalPages}&limit=${limit}`,
      next: result.pagination.hasNext ? `/posts?page=${page + 1}&limit=${limit}` : null,
      prev: result.pagination.hasPrev ? `/posts?page=${page - 1}&limit=${limit}` : null
    }
  })
})
```

### REST API з курсором {#rest-api-with-cursor}

```typescript
app.get('/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit,
    cursor
  })

  res.json({
    data: result.data,
    meta: {
      hasMore: result.pagination.hasNext
    },
    cursors: {
      next: result.pagination.nextCursor,
      prev: result.pagination.prevCursor
    }
  })
})
```

## Фільтрація за діапазоном дат {#date-range-filtering}

Поєднуйте фільтрацію з пагінацією для отримання відфільтрованих результатів:

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Get posts from last month, paginated
const result = await applyOffset(
  applyDateRange(db.selectFrom('posts').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: new Date('2024-01-01'),
    to: new Date('2024-01-31')
  }),
  { limit: 50 }
).execute()

// Last N days helper
function getLastNDays(days: number) {
  const now = new Date()
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  return { from, to: now }
}

const recentPosts = await applyDateRange(
  db.selectFrom('posts').selectAll(),
  'created_at',
  getLastNDays(7)
).execute()
```

## Особливості різних баз даних {#database-specific-behavior}

### Підтримувані бази даних {#supported-databases}

Пагінація в Kysera підтримує **PostgreSQL**, **MySQL**, **SQLite** та **MSSQL**. Діалект **не** визначається автоматично: `paginate` та `paginateCursor` зчитують лише опцію `dialect` і за замовчуванням генерують стандартний SQL із `LIMIT/OFFSET`. Для MSSQL ви **обов'язково** маєте передавати `dialect: 'mssql'`, щоб отримати валідний SQL.

### Вимоги та оптимізації MSSQL {#mssql-requirements-and-optimizations}

MSSQL має специфічні вимоги й оптимізації для пагінації:

#### Offset-пагінація {#offset-pagination-1}

MSSQL **вимагає** наявності виразу `ORDER BY` при використанні offset-пагінації. Kysera використовує синтаксис MSSQL `OFFSET/FETCH NEXT`:

<!-- doc-snippet: skip -->
```typescript
import { paginate } from '@kysera/core'

// CORRECT: ORDER BY required for MSSQL
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required!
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

// WRONG: Will fail without ORDER BY
const result = await paginate(
  db.selectFrom('users').selectAll(), // Missing ORDER BY
  { page: 1, limit: 20, dialect: 'mssql' }
)
// Kysera emits the OFFSET/FETCH SQL as-is; SQL Server rejects it:
// "Invalid usage of the option NEXT in the FETCH statement."
```

#### Курсорна пагінація {#cursor-pagination-1}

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

**Чому TOP 21 для ліміту 20?** Додатковий рядок вибирається для того, щоб визначити, чи існує наступна сторінка (`hasNext`).

### Умови для багатоколонкових курсорів {#multi-column-cursor-conditions}

Багатоколонкові курсори генерують складені умови OR — однакову структуру SQL для будь-якого діалекту, незалежно від напрямку сортування колонок:

```typescript
// All columns DESC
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

// Generated SQL (PostgreSQL shown):
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21

// Mixed directions work the same way - each column gets its own operator
const mixed = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'asc' } // asc compares with >, desc with <
    ],
    limit: 20
  }
)

// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id > $2)
// ORDER BY created_at DESC, id ASC
// LIMIT 21
```

За наявності багатоколонкового індексу, що відповідає вашому `ORDER BY`, ці складені умови залишаються ефективними на будь-якій глибині.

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

Обидві СКБД підтримують курсорну пагінацію зі стандартними умовами `WHERE`:

```typescript
// MySQL cursor pagination
const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [{ column: 'id', direction: 'asc' }],
    limit: 20,
    dialect: 'mysql'
  }
)

// MySQL query:
// SELECT * FROM posts
// WHERE id > ?
// ORDER BY id ASC
// LIMIT 20
```

### Вказання діалекту {#specifying-the-dialect}

Саме опція `dialect` керує генерацією SQL — `paginate` та `paginateCursor` ніколи не інспектують ваш екземпляр Kysely. Якщо її не вказано, вони формують стандартний SQL із `LIMIT/OFFSET`, який працює в PostgreSQL, MySQL та SQLite. MSSQL є винятком: потрібно явно передати `dialect: 'mssql'`, інакше згенерований SQL завершиться помилкою на сервері:

```typescript
// PostgreSQL / MySQL / SQLite: no dialect needed
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20 }
)

// MSSQL: dialect is REQUIRED
const mssqlResult = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

Щоб визначати діалект під час виконання (наприклад, у коді для кількох баз даних), використовуйте `detectDialect` із `@kysera/core`:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Оптимізація бази даних {#database-optimization}

### Індекси для курсорної пагінації {#indexes-for-cursor-pagination}

```sql
-- PostgreSQL / MySQL / MSSQL
CREATE INDEX idx_posts_created_at ON posts (created_at DESC);

-- Multi-column (recommended for cursor pagination)
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- With filtering (all databases)
CREATE INDEX idx_posts_status_created ON posts (status, created_at DESC, id DESC);

-- MSSQL with INCLUDE columns (for covering index)
CREATE INDEX idx_posts_cursor_mssql ON posts (created_at DESC, id DESC)
INCLUDE (title, content, author_id);
```

### Часткові індекси {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Безпека курсорів {#cursor-security}

Запобігайте підробці курсорів за допомогою підпису та шифрування.

### Чому безпека курсорів важлива {#why-cursor-security-matters}

Курсори — це закодовані в base64 значення, які клієнти можуть декодувати та змінювати. Без захисту зловмисники можуть:

- Підміняти значення курсора для доступу до неавторизованих даних
- Перескакувати на довільні позиції у вибірці
- Обходити обмеження пагінації
- Отримувати дані поза межами своїх прав доступу

### Підпис HMAC (рекомендовано) {#hmac-signing-recommended}

Підписуйте курсори за допомогою HMAC для виявлення підробки:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!, // Minimum 32 characters
    algorithm: 'sha256' // Default: sha256, options: sha256 | sha384 | sha512
  }
})

// Cursor format: base64-cursor.signature
// Example: aWQ=:MTA=.a1b2c3d4e5f6...

// Next page with same security options
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor,
  security: {
    secret: process.env.CURSOR_SECRET!,
    algorithm: 'sha256'
  }
})
```

**Підроблені курсори викидають `BadRequestError`:**

<!-- doc-snippet: skip -->
```typescript
try {
  await paginateCursor(query, {
    orderBy: [...],
    cursor: tamperedCursor,
    security: { secret: process.env.CURSOR_SECRET! }
  })
} catch (error) {
  // BadRequestError: Invalid cursor signature: cursor has been tampered with
}
```

### Шифрування AES-256-GCM (максимальна безпека) {#aes-256-gcm-encryption-maximum-security}

Шифруйте курсори, щоб повністю приховати їхній вміст:

```typescript
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!,
    encrypt: true, // Enable AES-256-GCM encryption
    algorithm: 'sha384' // Optional: defaults to sha256
  }
})

// Cursor format: iv.encrypted.authTag.signature
// Values are completely hidden from client
```

**Переваги шифрування:**

- Клієнти не можуть декодувати курсори
- Повністю приховує стан пагінації
- Запобігає витоку інформації
- Усе ще виявляє підробку завдяки HMAC-підпису

**Вплив на продуктивність:**

| Метод           | Швидкість   | Безпека      | Розмір курсора |
| --------------- | ----------- | ------------ | -------------- |
| Без захисту     | Найшвидший  | Немає        | Найменший      |
| Підпис HMAC     | Швидкий     | Висока       | +64 байти      |
| AES-256-GCM     | Хороша      | Максимальна  | +128 байтів    |

### Реалізація API із захистом {#api-implementation-with-security}

```typescript
import { paginateCursor } from '@kysera/core'
import { BadRequestError } from '@kysera/core'

const CURSOR_SECRET = process.env.CURSOR_SECRET! // Set in environment

app.get('/api/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  try {
    const result = await paginateCursor(
      db.selectFrom('posts').selectAll(),
      {
        orderBy: [
          { column: 'created_at', direction: 'desc' },
          { column: 'id', direction: 'desc' }
        ],
        limit,
        cursor,
        security: {
          secret: CURSOR_SECRET,
          encrypt: true // Optional: use encryption for sensitive data
        }
      }
    )

    res.json({
      data: result.data,
      cursors: {
        next: result.pagination.nextCursor,
        prev: result.pagination.prevCursor
      }
    })
  } catch (error) {
    if (error instanceof BadRequestError) {
      // Tampered cursor detected
      return res.status(400).json({ error: 'Invalid cursor' })
    }
    throw error
  }
})
```

### Керування секретними ключами {#secret-key-management}

**Найкращі практики:**

<!-- doc-snippet: skip -->
```typescript
// ✅ Good: Environment variable
const secret = process.env.CURSOR_SECRET!

// ✅ Good: Key management service
const secret = await kms.getSecret('cursor-secret')

// ❌ Bad: Hard-coded secret
const secret = 'my-secret-key-12345' // Don't do this!

// ❌ Bad: Short secret
const secret = 'short' // Minimum 32 characters required
```

**Генерація надійних секретів:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Додавання до змінних середовища:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Вибір алгоритму {#algorithm-selection}

Обирайте алгоритм HMAC відповідно до вимог безпеки:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### Міграція з непідписаних курсорів {#migration-from-unsigned-cursors}

Завершіть дію застарілих курсорів у момент переходу. Попросіть клієнтів перезапустити пагінацію й зберігайте секрет на сервері. Відхиляйте невалідний підпис — повторна спроба без перевірки непомітно проігнорувала б контроль цілісності.

```typescript standalone
import type { Kysely } from 'kysely'
import { paginateCursor } from '@kysera/core'

interface Database { posts: { id: number; tenant_id: number } }

function listPosts(db: Kysely<Database>, tenantId: number, secret: string, cursor?: string) {
  if (!secret) throw new Error('Missing cursor secret')
  // Old clients should restart at page one, without their legacy cursor.
  const query = db.selectFrom('posts').where('tenant_id', '=', tenantId).select('id')
  return paginateCursor(query, {
    orderBy: [{ column: 'id', direction: 'asc' }],
    cursor,
    limit: 20,
    security: { secret }
  })
}
```

## Найкращі практики {#best-practices}

### 1. Завжди додавайте tie-breaker {#1-always-include-tie-breaker}

```typescript
// Good: Unique tie-breaker prevents duplicates
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique!
  ]
}

// Bad: May have inconsistent results
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Обмежуйте максимальний розмір сторінки {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Використовуйте курсори для великих наборів даних {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Кешуйте загальну кількість {#4-cache-total-count}

Ця кількість є спільною в межах тенанта. Додавайте кожне обмеження видимості до ключа кешу, обмежуйте розмір кешу для довгоживучих процесів та інвалідуйте його при записах, коли критична точна актуальність.

При offset-пагінації запит на отримання загальної кількості може бути дорогим:

```typescript standalone
import type { Kysely } from 'kysely'

interface Database { posts: { id: number; tenant_id: number; status: string } }

function createCounter(db: Kysely<Database>) {
  const counts = new Map<number, { count: bigint; until: number }>()
  return async (tenantId: number) => {
    const cached = counts.get(tenantId)
    if (cached && cached.until > Date.now()) return cached.count
    const result = await db.selectFrom('posts')
      .where('tenant_id', '=', tenantId)
      .where('status', '=', 'published')
      .select(eb => eb.fn.count('id').as('total'))
      .executeTakeFirstOrThrow()
    const count = BigInt(result.total)
    counts.set(tenantId, { count, until: Date.now() + 60000 })
    return count
  }
}
```

### 5. Розгляньте відкладену пагінацію {#5-consider-deferred-pagination}

Для складних запитів спочатку вибирайте ідентифікатори:

```typescript
// Get just IDs (fast with index)
const ids = await db
  .selectFrom('posts')
  .select('id')
  .orderBy('created_at', 'desc')
  .limit(20)
  .offset(offset)
  .execute()

// Fetch full records
const posts = await db
  .selectFrom('posts')
  .selectAll()
  .where(
    'id',
    'in',
    ids.map(r => r.id)
  )
  .execute()
```
