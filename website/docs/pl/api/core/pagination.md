---
title: "Paginacja"
description: "Dokumentacja API narzędzi do paginacji"
slug: "/pl/docs/api/core/pagination"
locale: "pl"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Paginacja {#pagination}

Narzędzia do paginacji opartej na offsecie i kursorach.

## paginate {#paginate}

Paginacja zapytań oparta na offsecie.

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

### Strategie zliczania {#count-strategies}

W dużych tabelach `COUNT(*)` stojące za `total` może kosztować więcej niż samo pobranie
strony. Opcja `count` pozwala wybrać strategię:

| Tryb | Zachowanie |
| --- | --- |
| `'exact'` (domyślny) | Wykonuje `COUNT(*)`. Niezmienione dotychczasowe zachowanie. |
| `'none'` | Całkowicie pomija zliczanie. Pola `total`/`totalPages` są pomijane; `hasNext` jest określane przez pobranie `limit + 1` wierszy. |
| `'estimated'` | Tylko PostgreSQL: odczytuje statystyki planisty (`pg_class.reltuples`) dla tabeli bazowej zapytania zamiast zliczać wiersze. Wycofuje się do `'exact'` w innych dialektach, przy klauzulach FROM niebędących pojedynczą tabelą, dla nigdy nieanalizowanych tabel (`reltuples = -1`) lub gdy zapytanie szacujące się nie powiedzie. `hasNext` nadal pochodzi z pobrania `limit + 1` wierszy. |

Gdy przekazano `count`, strategia, która faktycznie wygenerowała wynik, jest
zwracana jako `pagination.countMode` (żądanie `'estimated'`, które wycofało się do trybu dokładnego,
raportuje `'exact'`).

:::caution{title="Szacowana liczba wierszy to statystyka dla całej tabeli"}
`'estimated'` odzwierciedla liczbę wierszy tabeli bazowej ostatnio zarejestrowaną przez
ANALYZE/autovacuum — ignoruje klauzule `WHERE`/`JOIN` i może być nieaktualna.
Używaj tej opcji do wskazówek w interfejsie („~12 400 wyników”), nigdy do logiki
wymagającej ścisłej poprawności. Pamiętaj, że statystyki dotyczą całej tabeli, więc przy
zabezpieczeniach na poziomie wiersza (RLS) szacunek nie jest ograniczony do wierszy widocznych dla wywołującego.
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

### Przykład {#example}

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

Paginacja oparta na kursorach do wydajnej obsługi dużych zbiorów danych.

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

:::tip{title="Bezpieczeństwo kursorów"}
Opcja `security` włącza podpisywanie HMAC i/lub szyfrowanie AES-256-GCM dla kursorów, aby zapobiec manipulacjom. Szczegóły znajdziesz w [sekcji Bezpieczeństwo kursorów w @kysera/core](/pl/docs/api/core#cursor-security).
:::

### Przykład {#example-1}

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

### Wynik {#result}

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

## Format kursora {#cursor-format}

Kursory są kodowane w formacie base64:

- **Pojedyncza kolumna:** `base64(column):base64(value)`
- **Wiele kolumn:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Porównanie wydajności {#performance-comparison}

| Metoda | Złożoność czasowa     | Przypadek użycia                            |
| ------ | ------------------- | ----------------------------------- |
| Offset | O(n) przy dalszych stronach  | Małe zbiory danych, wymagane numery stron |
| Kursor | O(log n) z indeksem | Duże zbiory danych, nieskończone przewijanie     |

### Kiedy używać offsetu {#when-to-use-offset}

- Potrzebne są numery stron (np. „Strona 3 z 10”)
- Małe i średnie zbiory danych (< 10 000 wierszy)
- Wymagany jest losowy dostęp do stron

### Kiedy używać kursora {#when-to-use-cursor}

- Duże zbiory danych (> 10 000 wierszy)
- Interfejs z nieskończonym przewijaniem (infinite scroll)
- Dane w czasie rzeczywistym (wstawienia/usunięcia w trakcie paginacji)
- Wyłącznie dostęp sekwencyjny

## Optymalizacje bazodanowe {#database-optimizations}

### Warunki kursorów wielokolumnowych {#multi-column-cursor-conditions}

Kursory wielokolumnowe generują złożone warunki porównania — o takim samym kształcie w każdym dialekcie:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Każda kolumna w ORDER BY dodaje jedną gałąź OR: ścisłe porównanie dla bieżącej kolumny oraz równość dla wszystkich poprzedzających kolumn. Pasujący indeks złożony (poniżej) utrzymuje wysoką szybkość takich wyszukiwań.

### Indeksowanie {#indexing}

Utwórz indeksy złożone na potrzeby paginacji kursorowej:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Uproszczona paginacja kursorowa używająca kolumny `id` w kolejności rosnącej. Wygodny wrapper wokół `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Wewnętrznie wywołuje `paginateCursor` z `orderBy: [{ column: 'id', direction: 'asc' }]`. Tabela musi posiadać kolumnę `id`.

## Dobre praktyki {#best-practices}

### 1. Zawsze dodawaj kolumnę rozstrzygającą (tie-breaker) {#1-always-include-tie-breaker}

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

### 2. Twórz odpowiednie indeksy {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Ograniczaj maksymalny rozmiar strony {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Zachowanie zależne od bazy danych {#database-specific-behavior}

### Obsługiwane bazy danych {#supported-databases}

Paginacja w Kysera obsługuje PostgreSQL, MySQL, SQLite i MSSQL. Dialekt jest zazwyczaj wykrywany automatycznie, ale można go też wskazać jawnie.

### Wymagania specyficzne dla MSSQL {#mssql-specific-requirements}

MSSQL ma specyficzne wymagania dla paginacji opartej na offsecie:

#### Paginacja z offsetem {#offset-pagination}

MSSQL wymaga klauzuli `ORDER BY` podczas korzystania z paginacji z offsetem. Kysera używa składni `OFFSET/FETCH NEXT`:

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

**Ważne:** Jeśli spróbujesz użyć paginacji z offsetem w MSSQL bez klauzuli `ORDER BY`, zapytanie zakończy się błędem.

#### Paginacja kursorowa {#cursor-pagination}

Paginacja kursorowa w MSSQL używa klauzuli `TOP` dla wydajnych zapytań:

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

PostgreSQL używa standardowej składni `LIMIT`; kursory wielokolumnowe generują te same złożone warunki co w innych dialektach:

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

(Dodatkowy wiersz — `LIMIT 21` dla `limit: 20` — jest pobierany w celu wyznaczenia `hasNext`, a następnie odrzucany.)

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

### Automatyczne wykrywanie a jawny dialekt {#auto-detection-vs-explicit-dialect}

Parametr dialektu jest opcjonalny. Kysera zazwyczaj automatycznie wykrywa typ bazy danych z instancji Kysely, ale możesz go nadpisać:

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
