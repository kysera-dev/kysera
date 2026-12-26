---
title: "Пагинация"
description: "Стратегии и реализация пагинации"
slug: "/ru/docs/guides/pagination"
locale: "ru"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Пагинация {#pagination}

Реализация эффективной пагинации в Kysera.

## Облегчённый offset (applyOffset) {#lightweight-offset-applyoffset}

Если вам не нужно общее количество записей, используйте `applyOffset` для прироста производительности примерно на 50%:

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

**Ключевые особенности:**

- Без запроса COUNT(\*)
- Лимит: 1–100 (ограничивается автоматически; в `applyOffset` используется внутренний максимум 100)
- Совместимость с PostgreSQL, MySQL, SQLite и MSSQL

**Проверка границ:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Offset-пагинация {#offset-pagination}

Традиционная постраничная пагинация с подсчётом общего количества записей.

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

### Проверка границ {#bounds-checking}

Kysera автоматически применяет безопасные ограничения, чтобы предотвратить проблемы с производительностью:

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

**Важно:** Большие номера страниц при offset-пагинации могут приводить к пропуску большого числа строк и снижению производительности. Для больших наборов данных или дальних страниц используйте курсорную пагинацию.

### Когда использовать {#when-to-use}

- Нужны номера страниц (например, «Страница 3 из 10»)
- Малые и средние наборы данных
- Требуется произвольный переход к любой странице
- Панели администратора, простые списки

### Плюсы и минусы {#pros-and-cons}

| Плюсы | Минусы |
| ----- | ------ |
| Простота реализации | Сложность O(n) на дальних страницах |
| Номера страниц | Несогласованность при изменении данных |
| Переход на любую страницу | Снижение производительности |
| Встроенные ограничения | Максимальный лимит 10 000 строк на страницу |

## Курсорная пагинация {#cursor-pagination}

Эффективная пагинация на основе ключевого множества (keyset).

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

### Проверка границ {#bounds-checking-1}

Курсорная пагинация также ограничивает допустимые значения лимита для безопасности:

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

### Когда использовать {#when-to-use-1}

- Большие наборы данных
- Интерфейсы с бесконечной прокруткой
- Данные в реальном времени (частые вставки и удаления)
- Ответы API
- Мобильные приложения
- Когда требуется стабильная производительность при любом объёме данных

### Плюсы и минусы {#pros-and-cons-1}

| Плюсы | Минусы |
| ----- | ------ |
| O(log n) при наличии индекса | Нет номеров страниц |
| Стабильность при изменении данных | Только последовательный доступ |
| Предсказуемая производительность | Сложнее в реализации |
| Нет ограничения на глубину страниц | Требуется уникальная сортировка |

## Пагинация в репозиториях {#repository-pagination}

Использование методов репозитория:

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

## Реализация в API {#api-implementation}

### REST API с offset-пагинацией {#rest-api-with-offset}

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

### REST API с курсорной пагинацией {#rest-api-with-cursor}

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

## Фильтрация по диапазону дат {#date-range-filtering}

Сочетайте с пагинацией для получения отфильтрованных результатов:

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

## Поведение в разных СУБД {#database-specific-behavior}

### Поддерживаемые базы данных {#supported-databases}

Пагинация в Kysera поддерживает **PostgreSQL**, **MySQL**, **SQLite** и **MSSQL**. Диалект **не** определяется автоматически: `paginate` и `paginateCursor` читают только опцию `dialect` и по умолчанию генерируют стандартный SQL с `LIMIT/OFFSET`. Для MSSQL вы **должны** передать `dialect: 'mssql'`, чтобы получить корректный SQL.

### Требования и оптимизации для MSSQL {#mssql-requirements-and-optimizations}

У MSSQL есть специфические требования и оптимизации для пагинации:

#### Offset-пагинация {#offset-pagination-1}

MSSQL **требует** указания предложения `ORDER BY` при использовании offset-пагинации. Kysera использует синтаксис MSSQL `OFFSET/FETCH NEXT`:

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

#### Курсорная пагинация {#cursor-pagination-1}

Курсорная пагинация в MSSQL использует предложение `TOP` для эффективных запросов:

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

**Почему TOP 21 при лимите 20?** Дополнительная строка запрашивается для определения наличия следующей страницы (`hasNext`).

### Условия для многоколоночных курсоров {#multi-column-cursor-conditions}

Многоколоночные курсоры формируют составные условия OR — одинаковую структуру SQL для каждого диалекта, независимо от направлений сортировки столбцов:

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

При наличии составного индекса, соответствующего вашему ORDER BY, эти составные условия остаются эффективными на любой глубине.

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

Обе СУБД поддерживают курсорную пагинацию со стандартными условиями WHERE:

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

### Указание диалекта {#specifying-the-dialect}

Генерацией SQL управляет опция `dialect` — `paginate` и `paginateCursor` никогда не анализируют ваш экземпляр Kysely. Если она не указана, формируется стандартный SQL с `LIMIT/OFFSET`, который работает в PostgreSQL, MySQL и SQLite. Исключением является MSSQL: для него нужно явно передать `dialect: 'mssql'`, иначе сгенерированный SQL завершится ошибкой на сервере:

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

Чтобы определить диалект во время выполнения (например, в коде для нескольких баз данных), используйте `detectDialect` из `@kysera/core`:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Оптимизация базы данных {#database-optimization}

### Индексы для курсорной пагинации {#indexes-for-cursor-pagination}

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

### Частичные индексы {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Безопасность курсоров {#cursor-security}

Предотвращайте подделку курсоров с помощью подписи и шифрования.

### Почему важна безопасность курсоров {#why-cursor-security-matters}

Курсоры — это значения в кодировке base64, которые клиенты могут декодировать и изменять. Без защиты злоумышленники могут:

- Подменять значения курсора для получения несанкционированного доступа к данным
- Переходить к произвольным позициям в выборках
- Обходить ограничения пагинации
- Получать доступ к данным вне области своих прав

### Подпись HMAC (рекомендуется) {#hmac-signing-recommended}

Подписывайте курсоры с помощью HMAC для обнаружения подделки:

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

**Подделанные курсоры вызывают ошибку `BadRequestError`:**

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

### Шифрование AES-256-GCM (максимальная безопасность) {#aes-256-gcm-encryption-maximum-security}

Шифруйте курсоры, чтобы полностью скрыть их содержимое:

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

**Преимущества шифрования:**

- Клиенты не могут декодировать курсоры
- Полностью скрывает состояние пагинации
- Предотвращает утечку информации
- По-прежнему выявляет подделку с помощью подписи HMAC

**Соображения по производительности:**

| Метод | Скорость | Безопасность | Размер курсора |
| ----- | -------- | ------------ | -------------- |
| Без защиты | Максимальная | Отсутствует | Минимальный |
| Подпись HMAC | Высокая | Высокая | +64 байта |
| AES-256-GCM | Хорошая | Максимальная | +128 байт |

### Реализация API с обеспечением безопасности {#api-implementation-with-security}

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

### Управление секретным ключом {#secret-key-management}

**Лучшие практики:**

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

**Генерация надёжных секретов:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Добавление в окружение:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Выбор алгоритма {#algorithm-selection}

Выбирайте алгоритм HMAC в зависимости от требований к безопасности:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### Миграция с неподписанных курсоров {#migration-from-unsigned-cursors}

Завершите срок действия устаревших курсоров при переключении. Попросите клиентов перезапустить пагинацию и храните секрет на сервере. Отклоняйте недействительную подпись: повторная попытка без проверки незаметно отменила бы проверку целостности.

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

## Лучшие практики {#best-practices}

### 1. Всегда добавляйте столбец для разрешения ничьих {#1-always-include-tie-breaker}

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

### 2. Ограничивайте максимальный размер страницы {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Используйте курсоры для больших наборов данных {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Кешируйте общее количество записей {#4-cache-total-count}

Этот счётчик является общим в пределах арендатора (tenant). Включайте все ограничения видимости в ключ кеша, ограничивайте размер кеша для долгоживущих процессов и сбрасывайте кеш при записи, когда важна точная актуальность данных.

Для offset-пагинации запрос подсчёта общего количества записей может быть дорогостоящим:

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

### 5. Рассмотрите отложенную пагинацию {#5-consider-deferred-pagination}

Для сложных запросов сначала получайте идентификаторы:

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
