---
title: "Paginazione"
description: "Riferimento API per le utilità di paginazione"
slug: "/it/docs/api/core/pagination"
locale: "it"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Paginazione {#pagination}

Utilità di paginazione basata su offset e su cursore.

## paginate {#paginate}

Paginazione basata su offset per le query.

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

### Strategie di conteggio {#count-strategies}

Su tabelle di grandi dimensioni, il `COUNT(*)` dietro a `total` può costare più del recupero
della pagina stessa. L'opzione `count` seleziona la strategia:

| Modalità | Comportamento |
| --- | --- |
| `'exact'` (predefinita) | Esegue `COUNT(*)`. Comportamento legacy invariato. |
| `'none'` | Salta completamente il conteggio. `total`/`totalPages` vengono omessi; `hasNext` viene ricavato recuperando `limit + 1` righe. |
| `'estimated'` | Solo PostgreSQL: legge le statistiche del planner (`pg_class.reltuples`) per la tabella base della query invece di eseguire il conteggio. Ripiega su `'exact'` sugli altri dialetti, per clausole FROM non su singola tabella, per tabelle mai analizzate (`reltuples = -1`), o se la query di stima fallisce. `hasNext` proviene comunque da un sondaggio `limit + 1`. |

Quando viene passato `count`, la strategia che ha effettivamente prodotto il risultato viene
riportata come `pagination.countMode` (una richiesta `'estimated'` che è ripiegata sul fallback
riporta `'exact'`).

:::caution{title="I conteggi stimati sono statistiche sull'intera tabella"}
`'estimated'` riflette il conteggio delle righe della tabella base rilevato dall'ultimo
ANALYZE/autovacuum — ignora le clausole `WHERE`/`JOIN` e può essere non aggiornato.
Usalo per indicazioni nell'interfaccia utente ("~12.400 risultati"), mai per logiche in cui la
correttezza è critica. Nota che le statistiche si riferiscono all'intera tabella, quindi con la
row-level security la stima non è limitata alle righe visibili al chiamante.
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

### Esempio {#example}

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

Paginazione basata su cursore per una gestione efficiente di dataset di grandi dimensioni.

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

:::tip{title="Sicurezza del cursore"}
L'opzione `security` abilita la firma HMAC e/o la crittografia AES-256-GCM per i cursori per prevenire manomissioni. Consulta la [sezione Sicurezza del cursore in @kysera/core](/it/docs/api/core#cursor-security) per i dettagli.
:::

### Esempio {#example-1}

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

### Risultato {#result}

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

## Formato del cursore {#cursor-format}

I cursori sono codificati in base64:

- **Colonna singola:** `base64(column):base64(value)`
- **Più colonne:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Confronto delle prestazioni {#performance-comparison}

| Metodo | Complessità temporale | Caso d'uso                            |
| ------ | --------------------- | ----------------------------------- |
| Offset | O(n) a pagine alte    | Dataset piccoli, numeri di pagina necessari |
| Cursore | O(log n) con indice  | Dataset grandi, scorrimento infinito |

### Quando usare l'offset {#when-to-use-offset}

- Necessità dei numeri di pagina (es. "Pagina 3 di 10")
- Dataset di piccole o medie dimensioni (< 10.000 righe)
- Necessità di accesso casuale alle pagine

### Quando usare il cursore {#when-to-use-cursor}

- Dataset di grandi dimensioni (> 10.000 righe)
- Interfaccia con scorrimento infinito
- Dati in tempo reale (inserimenti/eliminazioni durante la paginazione)
- Solo accesso sequenziale

## Ottimizzazioni del database {#database-optimizations}

### Condizioni del cursore su più colonne {#multi-column-cursor-conditions}

I cursori su più colonne generano condizioni di confronto composte — la stessa forma su ogni dialetto:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Ogni colonna in ORDER BY aggiunge un ramo OR: confronto stretto sulla colonna corrente, uguaglianza su tutte le colonne precedenti. Un indice composito corrispondente (sotto) mantiene veloci queste ricerche.

### Indicizzazione {#indexing}

Crea indici compositi per la paginazione con cursore:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Paginazione con cursore semplificata che utilizza la colonna `id` in ordine crescente. Un wrapper di comodità attorno a `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Chiama internamente `paginateCursor` con `orderBy: [{ column: 'id', direction: 'asc' }]`. La tabella deve avere una colonna `id`.

## Best practice {#best-practices}

### 1. Includi sempre un tie-breaker {#1-always-include-tie-breaker}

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

### 2. Crea indici appropriati {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Limita la dimensione massima della pagina {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Comportamento specifico per database {#database-specific-behavior}

### Database supportati {#supported-databases}

La paginazione di Kysera supporta PostgreSQL, MySQL, SQLite e MSSQL. Il dialetto viene solitamente rilevato automaticamente ma può essere specificato in modo esplicito.

### Requisiti specifici per MSSQL {#mssql-specific-requirements}

MSSQL ha requisiti specifici per la paginazione con offset:

#### Paginazione con offset {#offset-pagination}

MSSQL richiede una clausola `ORDER BY` quando si utilizza la paginazione con offset. Kysera utilizza la sintassi `OFFSET/FETCH NEXT`:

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

**Importante:** Se tenti una paginazione con offset su MSSQL senza una clausola `ORDER BY`, la query fallirà.

#### Paginazione con cursore {#cursor-pagination}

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

### PostgreSQL {#postgresql}

PostgreSQL utilizza la sintassi standard `LIMIT`; i cursori su più colonne producono le stesse condizioni composte degli altri dialetti:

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

(La riga extra — `LIMIT 21` per `limit: 20` — viene recuperata per calcolare `hasNext`, quindi scartata.)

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

### Rilevamento automatico vs dialetto esplicito {#auto-detection-vs-explicit-dialect}

Il parametro dialect è opzionale. Kysera rileva tipicamente in modo automatico il tipo di database dall'istanza Kysely, ma puoi sovrascriverlo:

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
