---
title: "Paginacja"
description: "Strategie i implementacja paginacji"
slug: "/pl/docs/guides/pagination"
locale: "pl"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Paginacja {#pagination}

Implementacja wydajnej paginacji za pomocą Kysera.

## Lekki offset (applyOffset) {#lightweight-offset-applyoffset}

Gdy nie potrzebujesz łącznej liczby rekordów, użyj `applyOffset`, aby uzyskać ~50% wzrost wydajności:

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

**Kluczowe cechy:**

- Brak zapytania COUNT(\*)
- Limit: 1–100 (ograniczany automatycznie; `applyOffset` używa wewnętrznego maksimum równego 100)
- Zgodność z PostgreSQL, MySQL, SQLite i MSSQL

**Sprawdzanie granic:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Paginacja offsetowa {#offset-pagination}

Tradycyjna paginacja oparta na stronach wraz z łączną liczbą rekordów.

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

### Sprawdzanie granic {#bounds-checking}

Kysera automatycznie wymusza bezpieczne limity, aby zapobiec problemom z wydajnością:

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

**Ważne:** Wysokie numery stron w paginacji offsetowej mogą powodować pomijanie wielu wierszy i pogarszać wydajność. W przypadku dużych zbiorów danych lub wysokich numerów stron użyj zamiast tego paginacji kursorowej.

### Kiedy używać {#when-to-use}

- Potrzebujesz numerów stron (np. „Strona 3 z 10”)
- Małe i średnie zbiory danych
- Wymagany swobodny dostęp do dowolnej strony
- Panele administracyjne, proste listy

### Zalety i wady {#pros-and-cons}

| Zalety                    | Wady                                       |
| ------------------------- | ------------------------------------------ |
| Prosta implementacja      | O(n) na dalszych stronach                  |
| Numery stron              | Niespójność przy zmianach danych           |
| Skok do dowolnej strony   | Spadek wydajności                          |
| Wbudowane ograniczenia    | Maksymalny limit 10 000 wierszy na stronę  |

## Paginacja kursorowa {#cursor-pagination}

Wydajna paginacja oparta na kluczach (keyset pagination).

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

### Sprawdzanie granic {#bounds-checking-1}

Paginacja kursorowa również wymusza granice limitu dla bezpieczeństwa:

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

### Kiedy używać {#when-to-use-1}

- Duże zbiory danych
- Interfejs z nieskończonym przewijaniem (infinite scroll)
- Dane czasu rzeczywistego (częste operacje wstawiania/usuwania)
- Odpowiedzi API
- Aplikacje mobilne
- Gdy potrzebujesz stałej wydajności niezależnie od rozmiaru zbioru danych

### Zalety i wady {#pros-and-cons-1}

| Zalety                          | Wady                             |
| ------------------------------- | -------------------------------- |
| O(log n) z indeksem             | Brak numerów stron               |
| Stabilna przy zmianach danych   | Tylko dostęp sekwencyjny         |
| Stała wydajność                 | Bardziej złożona                 |
| Brak limitu stron               | Wymaga unikalnego porządku       |

## Paginacja w repozytorium {#repository-pagination}

Korzystanie z metod repozytorium:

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

## Implementacja API {#api-implementation}

### REST API z offsetem {#rest-api-with-offset}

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

### REST API z kursorem {#rest-api-with-cursor}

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

## Filtrowanie po zakresie dat {#date-range-filtering}

Połącz z paginacją, aby uzyskać filtrowane wyniki:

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

## Zachowanie specyficzne dla baz danych {#database-specific-behavior}

### Obsługiwane bazy danych {#supported-databases}

Paginacja Kysera obsługuje **PostgreSQL**, **MySQL**, **SQLite** oraz **MSSQL**. Dialekt **nie** jest wykrywany automatycznie: `paginate` i `paginateCursor` odczytują wyłącznie opcję `dialect` i domyślnie generują standardowy SQL `LIMIT/OFFSET`. W przypadku MSSQL **musisz** przekazać `dialect: 'mssql'`, aby uzyskać poprawny SQL.

### Wymagania i optymalizacje MSSQL {#mssql-requirements-and-optimizations}

MSSQL ma specyficzne wymagania i optymalizacje dotyczące paginacji:

#### Paginacja offsetowa {#offset-pagination-1}

MSSQL **wymaga** klauzuli `ORDER BY` podczas korzystania z paginacji offsetowej. Kysera używa składni `OFFSET/FETCH NEXT` dla MSSQL:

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

#### Paginacja kursorowa {#cursor-pagination-1}

Paginacja kursorowa w MSSQL używa klauzuli `TOP` do wydajnych zapytań:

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

**Dlaczego TOP 21 dla limitu 20?** Dodatkowy wiersz jest pobierany w celu określenia, czy istnieje następna strona (`hasNext`).

### Warunki kursora wielokolumnowego {#multi-column-cursor-conditions}

Kursory wielokolumnowe generują złożone warunki OR — o identycznej strukturze SQL dla każdego dialektu, niezależnie od kierunków sortowania kolumn:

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

Z indeksem wielokolumnowym odpowiadającym klauzuli ORDER BY te złożone warunki pozostają wydajne na dowolnej głębokości.

### MySQL i SQLite {#mysql-and-sqlite}

MySQL i SQLite używają standardowej składni `LIMIT/OFFSET`:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

Obie bazy obsługują paginację kursorową ze standardowymi klauzulami WHERE:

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

### Określanie dialektu {#specifying-the-dialect}

Opcja `dialect` steruje generowaniem SQL — `paginate` i `paginateCursor` nigdy nie inspekcjonują instancji Kysely. Gdy zostanie pominięta, generowany jest standardowy SQL `LIMIT/OFFSET`, który działa w PostgreSQL, MySQL i SQLite. Wyjątkiem jest MSSQL: musisz jawnie przekazać `dialect: 'mssql'`, w przeciwnym razie wygenerowany SQL zakończy się błędem po stronie serwera:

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

Aby ustalić dialekt w czasie wykonywania (np. w kodzie obsługującym wiele baz danych), użyj `detectDialect` z `@kysera/core`:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Optymalizacja bazy danych {#database-optimization}

### Indeksy dla paginacji kursorowej {#indexes-for-cursor-pagination}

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

### Indeksy częściowe {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Bezpieczeństwo kursorów {#cursor-security}

Zapobiegaj manipulowaniu kursorami dzięki podpisywaniu i szyfrowaniu.

### Dlaczego bezpieczeństwo kursorów ma znaczenie {#why-cursor-security-matters}

Kursory to wartości zakodowane w base64, które klienci mogą dekodować i modyfikować. Bez ochrony złośliwi użytkownicy mogą:

- Manipulować wartościami kursora, aby uzyskać dostęp do nieautoryzowanych danych
- Przeskakiwać do dowolnych pozycji w zestawach wyników
- Omijać limity paginacji
- Uzyskiwać dostęp do danych spoza zakresu swoich uprawnień

### Podpisywanie HMAC (zalecane) {#hmac-signing-recommended}

Podpisuj kursory za pomocą HMAC, aby wykrywać próby manipulacji:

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

**Zmanipulowane kursory rzucają `BadRequestError`:**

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

### Szyfrowanie AES-256-GCM (maksymalne bezpieczeństwo) {#aes-256-gcm-encryption-maximum-security}

Szyfruj kursory, aby całkowicie ukryć ich zawartość:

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

**Korzyści z szyfrowania:**

- Kursory nie mogą być dekodowane przez klientów
- Całkowicie ukrywa stan paginacji
- Zapobiega wyciekowi informacji
- Nadal wykrywa manipulacje poprzez podpis HMAC

**Kwestie wydajnościowe:**

| Metoda             | Szybkość    | Bezpieczeństwo | Rozmiar kursora |
| ------------------ | ----------- | -------------- | --------------- |
| Brak zabezpieczeń  | Najszybsza  | Brak           | Najmniejszy     |
| Podpis HMAC        | Szybka      | Wysokie        | +64 bajty       |
| AES-256-GCM        | Dobra       | Maksymalne     | +128 bajtów     |

### Implementacja API z zabezpieczeniami {#api-implementation-with-security}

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

### Zarządzanie tajnymi kluczami {#secret-key-management}

**Dobre praktyki:**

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

**Generowanie bezpiecznych sekretów:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Dodawanie do środowiska:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Wybór algorytmu {#algorithm-selection}

Wybierz algorytm HMAC odpowiednio do wymagań bezpieczeństwa:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### Migracja z niepodpisanych kursorów {#migration-from-unsigned-cursors}

Wygaszaj starsze kursory w momencie przełączenia. Poproś klientów o ponowne rozpoczęcie paginacji i przechowuj sekret wyłącznie na serwerze. Odrzucaj nieprawidłowe podpisy. Ponawianie próby bez weryfikacji po cichu pominęłoby kontrolę integralności.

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

## Dobre praktyki {#best-practices}

### 1. Zawsze dołączaj kolumnę rozstrzygającą (tie-breaker) {#1-always-include-tie-breaker}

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

### 2. Ogranicz maksymalny rozmiar strony {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Używaj kursorów dla dużych zbiorów danych {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Buforuj łączną liczbę rekordów {#4-cache-total-count}

Ta liczba jest wspólna w obrębie jednego tenanta. Uwzględnij w kluczu pamięci podręcznej (cache) każde ograniczenie widoczności, ogranicz rozmiar bufora w długo działających procesach i unieważniaj go przy zapisach, gdy liczy się dokładna aktualność.

W przypadku paginacji offsetowej zapytanie o łączną liczbę rekordów może być kosztowne:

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

### 5. Rozważ odroczoną paginację (deferred pagination) {#5-consider-deferred-pagination}

W przypadku złożonych zapytań najpierw pobierz identyfikatory:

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
