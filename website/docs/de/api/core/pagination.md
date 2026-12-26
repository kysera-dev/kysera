---
title: "Paginierung"
description: "API-Referenz für Paginierungs-Hilfsfunktionen"
slug: "/de/docs/api/core/pagination"
locale: "de"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Paginierung {#pagination}

Hilfsfunktionen für Offset-basierte und Cursor-basierte Paginierung.

## paginate {#paginate}

Offset-basierte Paginierung für Abfragen.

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

### Zählstrategien {#count-strategies}

Bei großen Tabellen kann das `COUNT(*)` hinter `total` mehr kosten als der eigentliche
Seitenabruf selbst. Die Option `count` wählt die Strategie aus:

| Modus | Verhalten |
| --- | --- |
| `'exact'` (Standard) | Führt `COUNT(*)` aus. Unverändertes bisheriges Verhalten. |
| `'none'` | Überspringt das Zählen vollständig. `total`/`totalPages` werden weggelassen; `hasNext` wird durch Abrufen von `limit + 1` Zeilen ermittelt. |
| `'estimated'` | Nur PostgreSQL: Liest die Planer-Statistiken (`pg_class.reltuples`) für die Basistabelle der Abfrage, statt zu zählen. Fällt auf `'exact'` zurück bei anderen Dialekten, bei FROMs ohne einzelne Tabelle, bei noch nie analysierten Tabellen (`reltuples = -1`) oder wenn die Schätzabfrage fehlschlägt. `hasNext` stammt weiterhin aus einer `limit + 1`-Prüfung. |

Wenn `count` übergeben wird, wird die Strategie, die das Ergebnis tatsächlich erzeugt hat,
als `pagination.countMode` zurückgegeben (eine `'estimated'`-Anfrage, die zurückgefallen ist,
meldet `'exact'`).

:::caution{title="Geschätzte Anzahlen sind Statistiken über die gesamte Tabelle"}
`'estimated'` spiegelt die Zeilenanzahl der Basistabelle wider, wie sie zuletzt von
ANALYZE/autovacuum erfasst wurde — sie ignoriert Ihre `WHERE`/`JOIN`-Klauseln und kann veraltet sein.
Verwenden Sie sie für UI-Hinweise („~12.400 Ergebnisse“), niemals für korrekturkritische
Logik. Beachten Sie, dass die Statistiken tabellenweit gelten, sodass die Schätzung bei Row-Level Security
nicht auf die für den Aufrufer sichtbaren Zeilen beschränkt ist.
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

### Beispiel {#example}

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

Cursor-basierte Paginierung für die effiziente Verarbeitung großer Datensätze.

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

:::tip{title="Cursor-Sicherheit"}
Die Option `security` aktiviert HMAC-Signierung und/oder AES-256-GCM-Verschlüsselung für Cursors, um Manipulationen zu verhindern. Details finden Sie im [Abschnitt zur Cursor-Sicherheit in @kysera/core](/de/docs/api/core#cursor-security).
:::

### Beispiel {#example-1}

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

### Ergebnis {#result}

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

## Cursor-Format {#cursor-format}

Cursors sind Base64-kodiert:

- **Einzelne Spalte:** `base64(column):base64(value)`
- **Mehrere Spalten:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Performance-Vergleich {#performance-comparison}

| Methode | Zeitkomplexität     | Anwendungsfall                      |
| ------- | ------------------- | ----------------------------------- |
| Offset  | O(n) bei hohen Seiten | Kleine Datensätze, Seitenzahlen nötig |
| Cursor  | O(log n) mit Index  | Große Datensätze, Infinite Scroll   |

### Wann Offset verwenden {#when-to-use-offset}

- Seitenzahlen werden benötigt (z. B. „Seite 3 von 10“)
- Kleine bis mittlere Datensätze (< 10.000 Zeilen)
- Wahlfreier Seitenzugriff erforderlich

### Wann Cursor verwenden {#when-to-use-cursor}

- Große Datensätze (> 10.000 Zeilen)
- Infinite-Scroll-UI
- Echtzeitdaten (Einfügungen/Löschungen während der Paginierung)
- Nur sequenzieller Zugriff

## Datenbankoptimierungen {#database-optimizations}

### Cursor-Bedingungen für mehrere Spalten {#multi-column-cursor-conditions}

Mehrspaltige Cursors erzeugen zusammengesetzte Vergleichsbedingungen — in derselben Form für jeden Dialekt:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Jede ORDER-BY-Spalte fügt einen OR-Zweig hinzu: strikter Vergleich auf der aktuellen Spalte, Gleichheit auf allen vorhergehenden Spalten. Ein passender zusammengesetzter Index (siehe unten) hält diese Abfragen schnell.

### Indizierung {#indexing}

Erstellen Sie zusammengesetzte Indizes für die Cursor-Paginierung:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Vereinfachte Cursor-Paginierung, die die Spalte `id` in aufsteigender Reihenfolge verwendet. Ein praktischer Wrapper um `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Ruft intern `paginateCursor` mit `orderBy: [{ column: 'id', direction: 'asc' }]` auf. Die Tabelle muss eine `id`-Spalte besitzen.

## Best Practices {#best-practices}

### 1. Immer einen Tie-Breaker einbauen {#1-always-include-tie-breaker}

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

### 2. Geeignete Indizes erstellen {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Maximale Seitengröße begrenzen {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Datenbankspezifisches Verhalten {#database-specific-behavior}

### Unterstützte Datenbanken {#supported-databases}

Die Kysera-Paginierung unterstützt PostgreSQL, MySQL, SQLite und MSSQL. Der Dialekt wird in der Regel automatisch erkannt, kann aber explizit angegeben werden.

### MSSQL-spezifische Anforderungen {#mssql-specific-requirements}

MSSQL stellt besondere Anforderungen an die Offset-Paginierung:

#### Offset-Paginierung {#offset-pagination}

MSSQL erfordert bei der Offset-Paginierung eine `ORDER BY`-Klausel. Kysera verwendet die `OFFSET/FETCH NEXT`-Syntax:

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

**Wichtig:** Wenn Sie eine Offset-Paginierung unter MSSQL ohne `ORDER BY`-Klausel versuchen, schlägt die Abfrage fehl.

#### Cursor-Paginierung {#cursor-pagination}

Die MSSQL-Cursor-Paginierung verwendet die `TOP`-Klausel für effiziente Abfragen:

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

PostgreSQL verwendet die Standard-`LIMIT`-Syntax; mehrspaltige Cursors erzeugen dieselben zusammengesetzten Bedingungen wie in anderen Dialekten:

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

(Die zusätzliche Zeile — `LIMIT 21` bei `limit: 20` — wird abgerufen, um `hasNext` zu berechnen, und anschließend verworfen.)

### MySQL und SQLite {#mysql-and-sqlite}

MySQL und SQLite verwenden die Standard-`LIMIT/OFFSET`-Syntax:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### Automatische Erkennung vs. expliziter Dialekt {#auto-detection-vs-explicit-dialect}

Der Dialekt-Parameter ist optional. Kysera erkennt den Datenbanktyp typischerweise automatisch aus der Kysely-Instanz, Sie können ihn jedoch überschreiben:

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
