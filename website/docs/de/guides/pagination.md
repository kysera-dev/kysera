---
title: "Paginierung"
description: "Paginierungsstrategien und deren Implementierung"
slug: "/de/docs/guides/pagination"
locale: "de"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Paginierung {#pagination}

Effiziente Paginierung mit Kysera implementieren.

## Leichtgewichtiger Offset (applyOffset) {#lightweight-offset-applyoffset}

Wenn Sie die Gesamtanzahl nicht benötigen, verwenden Sie `applyOffset` für einen Leistungsgewinn von ca. 50 %:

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

**Hauptmerkmale:**

- Keine `COUNT(\*)`-Abfrage (COUNT(\*))
- Limit: 1–100 (automatisch begrenzt; `applyOffset` verwendet ein internes Maximum von 100)
- Kompatibel mit PostgreSQL, MySQL, SQLite und MSSQL

**Bereichsprüfung:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Offset-Paginierung {#offset-pagination}

Traditionelle seitenbasierte Paginierung mit Gesamtanzahl.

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

### Bereichsprüfung {#bounds-checking}

Kysera erzwingt automatisch sichere Limits, um Leistungsprobleme zu vermeiden:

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

**Wichtig:** Hohe Seitenzahlen bei der Offset-Paginierung können viele Zeilen überspringen und die Leistung beeinträchtigen. Verwenden Sie bei großen Datensätzen oder hohen Seitenzahlen stattdessen die Cursor-Paginierung.

### Wann verwenden {#when-to-use}

- Seitenzahlen erforderlich (z. B. „Seite 3 von 10“)
- Kleine bis mittlere Datensätze
- Direkter Zugriff auf beliebige Seiten erforderlich
- Admin-Panels, einfache Listen

### Vor- und Nachteile {#pros-and-cons}

| Vorteile                      | Nachteile                                      |
| ----------------------------- | ---------------------------------------------- |
| Einfach zu implementieren     | O(n) bei hohen Seitenzahlen                    |
| Seitenzahlen                  | Inkonsistent bei Datenänderungen               |
| Sprung zu jeder Seite         | Leistung verschlechtert sich                   |
| Integrierte Begrenzungen      | Maximales Limit von 10.000 Zeilen pro Seite    |

## Cursor-Paginierung {#cursor-pagination}

Effiziente Keyset-basierte Paginierung.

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

### Bereichsprüfung {#bounds-checking-1}

Die Cursor-Paginierung erzwingt aus Sicherheitsgründen ebenfalls Limit-Grenzen:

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

### Wann verwenden {#when-to-use-1}

- Große Datensätze
- Benutzeroberflächen mit Infinite Scroll
- Echtzeitdaten (häufige Einfügungen/Löschungen)
- API-Antworten
- Mobile Apps
- Wenn Sie bei jeder Datensatzgröße eine konsistente Leistung benötigen

### Vor- und Nachteile {#pros-and-cons-1}

| Vorteile                           | Nachteile                         |
| ---------------------------------- | --------------------------------- |
| O(log n) mit Index                 | Keine Seitenzahlen                |
| Stabil bei Datenänderungen         | Nur sequenzieller Zugriff         |
| Konsistente Leistung               | Komplexer                         |
| Kein Seitenlimit                   | Erfordert eindeutige Sortierung   |

## Repository-Paginierung {#repository-pagination}

Verwendung von Repository-Methoden:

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

## API-Implementierung {#api-implementation}

### REST-API mit Offset {#rest-api-with-offset}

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

### REST-API mit Cursor {#rest-api-with-cursor}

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

## Datumsbereichsfilterung {#date-range-filtering}

Für gefilterte Ergebnisse mit Paginierung kombinieren:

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

## Datenbankspezifisches Verhalten {#database-specific-behavior}

### Unterstützte Datenbanken {#supported-databases}

Die Kysera-Paginierung unterstützt **PostgreSQL**, **MySQL**, **SQLite** und **MSSQL**. Der Dialekt wird **nicht** automatisch erkannt: `paginate` und `paginateCursor` lesen ausschließlich die Option `dialect` und verwenden standardmäßig reguläres `LIMIT/OFFSET`-SQL. Bei MSSQL **müssen** Sie `dialect: 'mssql'` übergeben, um gültiges SQL zu erhalten.

### MSSQL-Anforderungen und -Optimierungen {#mssql-requirements-and-optimizations}

MSSQL stellt besondere Anforderungen und bietet spezifische Optimierungen für die Paginierung:

#### Offset-Paginierung {#offset-pagination-1}

MSSQL **erfordert** bei der Offset-Paginierung eine `ORDER BY`-Klausel. Kysera verwendet die MSSQL-Syntax `OFFSET/FETCH NEXT`:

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

#### Cursor-Paginierung {#cursor-pagination-1}

Die MSSQL-Cursor-Paginierung nutzt die `TOP`-Klausel für effiziente Abfragen:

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

**Warum TOP 21 bei einem Limit von 20?** Die zusätzliche Zeile wird abgerufen, um festzustellen, ob eine nächste Seite existiert (`hasNext`).

### Mehrspaltige Cursor-Bedingungen {#multi-column-cursor-conditions}

Mehrspaltige Cursor erzeugen zusammengesetzte OR-Bedingungen — dieselbe SQL-Struktur in jedem Dialekt, unabhängig von den Sortierrichtungen der Spalten:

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

Mit einem mehrspaltigen Index, der zu Ihrem `ORDER BY` passt, bleiben diese zusammengesetzten Bedingungen in jeder Tiefe effizient.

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

Beide unterstützen Cursor-Paginierung mit Standard-WHERE-Klauseln:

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

### Angabe des Dialekts {#specifying-the-dialect}

Die Option `dialect` steuert die SQL-Generierung — `paginate` und `paginateCursor` untersuchen Ihre Kysely-Instanz niemals selbst. Wenn sie weggelassen wird, erzeugen sie Standard-`LIMIT/OFFSET`-SQL, was unter PostgreSQL, MySQL und SQLite funktioniert. MSSQL ist die Ausnahme: Sie müssen `dialect: 'mssql'` explizit übergeben, da das generierte SQL sonst auf dem Server fehlschlägt:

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

Um den Dialekt zur Laufzeit zu ermitteln (z. B. in Code für mehrere Datenbanken), verwenden Sie `detectDialect` aus `@kysera/core`:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Datenbankoptimierung {#database-optimization}

### Indizes für Cursor-Paginierung {#indexes-for-cursor-pagination}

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

### Partielle Indizes {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Cursor-Sicherheit {#cursor-security}

Verhindern Sie Manipulationen an Cursorn durch Signierung und Verschlüsselung.

### Warum Cursor-Sicherheit wichtig ist {#why-cursor-security-matters}

Cursor sind Base64-kodierte Werte, die von Clients dekodiert und verändert werden können. Ohne Schutz können böswillige Benutzer:

- Cursor-Werte manipulieren, um auf unberechtigte Daten zuzugreifen
- Zu beliebigen Positionen in Ergebnismengen springen
- Paginierungslimits umgehen
- Auf Daten außerhalb ihres Berechtigungsbereichs zugreifen

### HMAC-Signierung (Empfohlen) {#hmac-signing-recommended}

Signieren Sie Cursor mit HMAC, um Manipulationen zu erkennen:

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

**Manipulierte Cursor werfen `BadRequestError`:**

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

### AES-256-GCM-Verschlüsselung (Maximale Sicherheit) {#aes-256-gcm-encryption-maximum-security}

Verschlüsseln Sie Cursor, um ihren Inhalt vollständig zu verbergen:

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

**Vorteile der Verschlüsselung:**

- Cursor können von Clients nicht dekodiert werden
- Verbirgt den Paginierungszustand vollständig
- Verhindert Informationslecks
- Erkennt Manipulationen weiterhin über die HMAC-Signatur

**Leistungsaspekte:**

| Methode             | Geschwindigkeit | Sicherheit | Cursor-Größe |
| ------------------- | --------------- | ---------- | ------------ |
| Keine Sicherheit    | Am schnellsten  | Keine      | Am kleinsten |
| HMAC-Signierung     | Schnell         | Hoch       | +64 Bytes    |
| AES-256-GCM         | Gut             | Maximal    | +128 Bytes   |

### API-Implementierung mit Sicherheit {#api-implementation-with-security}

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

### Verwaltung geheimer Schlüssel {#secret-key-management}

**Bewährte Praktiken:**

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

**Sichere Secrets generieren:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Zur Umgebung hinzufügen:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Algorithmusauswahl {#algorithm-selection}

Wählen Sie den HMAC-Algorithmus entsprechend den Sicherheitsanforderungen:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### Migration von unsignierten Cursorn {#migration-from-unsigned-cursors}

Lassen Sie ältere Cursor bei der Umstellung ablaufen. Bitten Sie Clients, die Paginierung neu zu starten, und bewahren Sie das Secret auf dem Server auf. Lehnen Sie eine ungültige Signatur ab. Ein erneuter Versuch ohne Überprüfung würde die Integritätsprüfung stillschweigend verwerfen.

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

## Bewährte Praktiken {#best-practices}

### 1. Immer einen Tie-Breaker einbeziehen {#1-always-include-tie-breaker}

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

### 2. Maximale Seitengröße begrenzen {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Cursor für große Datensätze verwenden {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Gesamtanzahl cachen {#4-cache-total-count}

Diese Anzahl ist innerhalb eines Mandanten öffentlich. Nehmen Sie jede Sichtbarkeitseinschränkung in den Cache-Schlüssel auf, begrenzen Sie den Cache für langlebige Prozesse und invalidieren Sie ihn bei Schreibvorgängen, wenn exakte Aktualität wichtig ist.

Bei der Offset-Paginierung kann die Abfrage der Gesamtanzahl teuer sein:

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

### 5. Verzögerte Paginierung in Betracht ziehen {#5-consider-deferred-pagination}

Rufen Sie bei komplexen Abfragen zuerst die IDs ab:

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
