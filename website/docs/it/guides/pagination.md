---
title: "Paginazione"
description: "Strategie di paginazione e implementazione"
slug: "/it/docs/guides/pagination"
locale: "it"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Paginazione {#pagination}

Implementare una paginazione efficiente con Kysera.

## Offset leggero (applyOffset) {#lightweight-offset-applyoffset}

Quando non hai bisogno del conteggio totale, usa `applyOffset` per un incremento delle prestazioni di circa il 50%:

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

**Caratteristiche principali:**

- Nessuna query COUNT(\*)
- Limite: 1-100 (limitato automaticamente; `applyOffset` usa un massimo interno di 100)
- Compatibile con PostgreSQL, MySQL, SQLite e MSSQL

**Controllo dei limiti:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Paginazione con offset {#offset-pagination}

Paginazione tradizionale basata sulle pagine con conteggio totale.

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

### Controllo dei limiti {#bounds-checking}

Kysera applica automaticamente limiti di sicurezza per prevenire problemi di prestazioni:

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

**Importante:** numeri di pagina elevati con la paginazione con offset possono saltare molte righe e degradare le prestazioni. Per dataset di grandi dimensioni o numeri di pagina elevati, usa invece la paginazione con cursore.

### Quando usarla {#when-to-use}

- Necessità di mostrare i numeri di pagina (es. "Pagina 3 di 10")
- Dataset di dimensioni piccole o medie
- Necessità di accesso casuale alle pagine
- Pannelli di amministrazione, elenchi semplici

### Pro e contro {#pros-and-cons}

| Pro                 | Contro                             |
| ------------------- | ---------------------------------- |
| Semplice da implementare | O(n) con numeri di pagina elevati |
| Numeri di pagina    | Incoerente con le modifiche ai dati |
| Salto diretto a qualsiasi pagina | Le prestazioni degradano |
| Limiti integrati    | Limite massimo di 10.000 righe per pagina |

## Paginazione con cursore {#cursor-pagination}

Paginazione efficiente basata su keyset.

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

### Controllo dei limiti {#bounds-checking-1}

Anche la paginazione con cursore applica limiti di sicurezza sul parametro limit:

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

### Quando usarla {#when-to-use-1}

- Dataset di grandi dimensioni
- Interfacce utente con scorrimento infinito
- Dati in tempo reale (inserimenti/eliminazioni frequenti)
- Risposte API
- App mobile
- Quando servono prestazioni costanti con qualsiasi dimensione del dataset

### Pro e contro {#pros-and-cons-1}

| Pro                         | Contro                          |
| --------------------------- | ------------------------------- |
| O(log n) con indice         | Nessun numero di pagina         |
| Stabile alle modifiche dei dati | Solo accesso sequenziale    |
| Prestazioni costanti        | Più complessa                   |
| Nessun limite di pagina     | Richiede un ordinamento univoco |

## Paginazione con repository {#repository-pagination}

Utilizzo dei metodi del repository:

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

## Implementazione API {#api-implementation}

### API REST con offset {#rest-api-with-offset}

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

### API REST con cursore {#rest-api-with-cursor}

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

## Filtro per intervallo di date {#date-range-filtering}

Combinalo con la paginazione per ottenere risultati filtrati:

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

## Comportamento specifico per database {#database-specific-behavior}

### Database supportati {#supported-databases}

La paginazione di Kysera supporta **PostgreSQL**, **MySQL**, **SQLite** e **MSSQL**. Il dialetto **non** viene rilevato automaticamente: `paginate` e `paginateCursor` leggono soltanto l'opzione `dialect` e usano in modo predefinito SQL standard `LIMIT/OFFSET`. Su MSSQL **devi** passare `dialect: 'mssql'` per ottenere SQL valido.

### Requisiti e ottimizzazioni per MSSQL {#mssql-requirements-and-optimizations}

MSSQL prevede requisiti e ottimizzazioni specifici per la paginazione:

#### Paginazione con offset {#offset-pagination-1}

MSSQL **richiede** una clausola `ORDER BY` quando si utilizza la paginazione con offset. Kysera utilizza la sintassi `OFFSET/FETCH NEXT` di MSSQL:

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

#### Paginazione con cursore {#cursor-pagination-1}

La paginazione con cursore su MSSQL utilizza la clausola `TOP` per query efficienti:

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

**Perché TOP 21 per limit 20?** La riga aggiuntiva viene recuperata per determinare se esiste una pagina successiva (`hasNext`).

### Condizioni per cursori multi-colonna {#multi-column-cursor-conditions}

I cursori multi-colonna generano condizioni OR composte: la stessa forma SQL su ogni dialetto, indipendentemente dalla direzione delle colonne:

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

Con un indice multi-colonna corrispondente alla tua clausola ORDER BY, queste condizioni composte rimangono efficienti a qualsiasi profondità.

### MySQL e SQLite {#mysql-and-sqlite}

MySQL e SQLite utilizzano la sintassi standard `LIMIT/OFFSET`:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

Entrambi supportano la paginazione con cursore con clausole WHERE standard:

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

### Specificare il dialetto {#specifying-the-dialect}

L'opzione `dialect` controlla la generazione SQL: `paginate` e `paginateCursor` non ispezionano mai la tua istanza di Kysely. Quando viene omessa, emettono SQL standard `LIMIT/OFFSET`, che funziona su PostgreSQL, MySQL e SQLite. MSSQL fa eccezione: devi passare esplicitamente `dialect: 'mssql'`, altrimenti l'SQL generato fallirà sul server:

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

Per ricavare il dialetto a runtime (ad es. in codice multi-database), usa `detectDialect` da `@kysera/core`:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Ottimizzazione del database {#database-optimization}

### Indici per la paginazione con cursore {#indexes-for-cursor-pagination}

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

### Indici parziali {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Sicurezza dei cursori {#cursor-security}

Previeni la manomissione dei cursori tramite firma e crittografia.

### Perché la sicurezza dei cursori è importante {#why-cursor-security-matters}

I cursori sono valori codificati in base64 che possono essere decodificati e modificati dai client. Senza protezione, utenti malintenzionati possono:

- Manomettere i valori del cursore per accedere a dati non autorizzati
- Saltare a posizioni arbitrarie nei set di risultati
- Aggirare i limiti della paginazione
- Accedere a dati al di fuori del proprio ambito di permessi

### Firma HMAC (consigliata) {#hmac-signing-recommended}

Firma i cursori con HMAC per rilevare le manomissioni:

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

**I cursori manomessi sollevano `BadRequestError`:**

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

### Crittografia AES-256-GCM (sicurezza massima) {#aes-256-gcm-encryption-maximum-security}

Cifra i cursori per nasconderne completamente il contenuto:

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

**Vantaggi della crittografia:**

- I cursori non possono essere decodificati dai client
- Nasconde completamente lo stato della paginazione
- Previene la fuga di informazioni
- Rileva comunque le manomissioni tramite firma HMAC

**Considerazioni sulle prestazioni:**

| Metodo           | Velocità | Sicurezza | Dimensione del cursore |
| ---------------- | -------- | --------- | ---------------------- |
| Nessuna sicurezza | Massima | Nessuna   | Minima                 |
| Firma HMAC       | Elevata  | Alta      | +64 byte               |
| AES-256-GCM      | Buona    | Massima   | +128 byte              |

### Implementazione API con sicurezza {#api-implementation-with-security}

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

### Gestione delle chiavi segrete {#secret-key-management}

**Best practice:**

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

**Generare segreti sicuri:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Aggiungere all'ambiente:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Selezione dell'algoritmo {#algorithm-selection}

Scegli l'algoritmo HMAC in base ai requisiti di sicurezza:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### Migrazione da cursori non firmati {#migration-from-unsigned-cursors}

Fai scadere i cursori legacy al momento del cutover. Chiedi ai client di riavviare la paginazione e mantieni il segreto sul server. Rifiuta le firme non valide: riprovare senza verifica scarterebbe silenziosamente il controllo di integrità.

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

## Best practice {#best-practices}

### 1. Includere sempre un tie-breaker {#1-always-include-tie-breaker}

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

### 2. Limitare la dimensione massima della pagina {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Usare il cursore per dataset di grandi dimensioni {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Mettere in cache il conteggio totale {#4-cache-total-count}

Questo conteggio è pubblico all'interno di un tenant. Includi ogni vincolo di visibilità nella chiave di cache, limita la cache per i processi di lunga durata e invalidala in scrittura quando è necessaria una freschezza esatta dei dati.

Per la paginazione con offset, la query per il conteggio totale può essere costosa:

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

### 5. Considerare la paginazione differita {#5-consider-deferred-pagination}

Per query complesse, recupera prima gli ID:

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
