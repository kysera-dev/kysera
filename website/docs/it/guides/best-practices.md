---
title: "Best practice"
description: "Pattern pronti per la produzione con Kysera"
slug: "/it/docs/guides/best-practices"
locale: "it"
canonicalId: "guides/best-practices"
canonicalSha256: "f483c6a870cdc96a"
---

# Best practice {#best-practices}

Raccomandazioni per utilizzare Kysera in modo efficace nelle applicazioni in produzione.

## Scelta del pattern di accesso ai dati {#choosing-data-access-pattern}

### Repository vs DAL funzionale {#repository-vs-functional-dal}

Scegli il pattern giusto per il tuo caso d'uso:

| Caso d'uso                                                            | Consigliato                               |
| --------------------------------------------------------------------- | ----------------------------------------- |
| Necessità di plugin di estensione repository (audit.restore(), timestamps) | **Repository**                            |
| Necessità di plugin di intercettazione query (soft-delete, filtro RLS)     | **Repository o DAL con createExecutor**   |
| Applicazione multi-tenant con RLS                                     | **Repository o DAL con createExecutor**   |
| Query personalizzate complesse, analytics                             | **DAL**                                   |
| Vertical Slice Architecture                                           | **DAL**                                   |
| Il team preferisce pattern OOP                                        | **Repository**                            |
| Il team preferisce pattern funzionali                                 | **DAL**                                   |

```typescript
// Repository: Full plugin support (interceptors + extensions)
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Plugin extension method works!

// DAL with createExecutor: Query interceptor plugins only
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const getUsers = createQuery(
  (ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute() // Soft-delete filter applied!
)
await getUsers(executor)

// DAL: Pure functional queries, no plugins
import { sql } from 'kysely'

const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql`count(*)`.as('total')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)
```

:::tip
Puoi combinare entrambi i pattern usando il pattern **CQRS-lite** tramite `orm.transaction()`. Repository per le scritture (con supporto completo dei plugin) e DAL per le letture complesse (condividendo gli stessi plugin). Consulta la [Guida Repository vs DAL](/it/docs/guides/dal-vs-repository) per un confronto dettagliato.
:::

## Pattern Repository {#repository-pattern}

### Mantenere i repository essenziali {#keep-repositories-thin}

I repository dovrebbero concentrarsi esclusivamente sull'accesso ai dati:

<!-- doc-snippet: skip -->
```typescript
// Good: Data access only
const user = await userRepo.findById(userId)

// Bad: Business logic in repository
const user = await userRepo.findByIdWithValidationAndNotifications(userId)
```

### Usare il pattern Factory {#use-factory-pattern}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

class UserService {
  constructor(private readonly repos: Repositories) {}
  load(id: number) { return this.repos.users.findById(id) }
}

function userService(db: Kysely<Database>) {
  return new UserService(createRepos(db))
}
```

### Definire confini chiari per lo schema {#define-clear-schema-boundaries}

```typescript
// Separate schemas for different operations
const schemas = {
  entity: z.object({
    id: z.number(),
    email: z.string().email(),
    createdAt: z.date()
  }),
  create: z.object({
    email: z.string().email(),
    name: z.string().min(1)
  }),
  update: z.object({
    email: z.string().email().optional(),
    name: z.string().min(1).optional()
  })
}
```

## Transazioni {#transactions}

### Usare sempre le transazioni per operazioni correlate {#always-use-transactions-for-related-operations}

<!-- doc-snippet: skip -->
```typescript
// Good: Atomic operations
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)
  const user = await repos.users.create({ ... })
  await repos.profiles.create({ userId: user.id, ... })
})

// Bad: Non-atomic operations
const user = await userRepo.create({ ... })
await profileRepo.create({ userId: user.id, ... })
// If second fails, first is committed!
```

### Mantenere brevi le transazioni {#keep-transactions-short}

```typescript
// Good: Prepare outside, execute inside
const userData = await validateData(input)
const externalData = await fetchExternalService(input)

await db.transaction().execute(async trx => {
  // Quick DB operations only
  await trx.insertInto('users').values(userData).execute()
})

// Bad: External calls inside transaction
await db.transaction().execute(async trx => {
  await trx.insertInto('users').values(input).execute()
  await sendEmail(input.email) // External call holds lock!
})
```

## Validazione {#validation}

### Validare ai confini dell'API {#validate-at-api-boundaries}

```typescript
// Good: Validate at API boundary
app.post('/users', async (req, res) => {
  const input = CreateUserSchema.parse(req.body)
  const user = await userRepo.create(input)
  res.json(user)
})

// Bad: Rely only on repository validation
app.post('/users', async (req, res) => {
  try {
    const user = await userRepo.create(req.body) // Unvalidated!
    res.json(user)
  } catch (error) {
    res.status(500).json({ error: String(error) })
  }
})
```

### Controllare l'ambito della validazione {#control-validation-scope}

La validazione dei repository viene configurata per singolo repository, non tramite variabile d'ambiente:

```typescript
const userRepo = factory.create({
  tableName: 'users',
  // Input validation: 'strict' (default) or 'none'
  validationStrategy: 'strict',
  // Result validation: defaults to NODE_ENV === 'development'
  validateDbResults: false
  // ...
})
```

La variabile d'ambiente `KYSERA_VALIDATION_MODE` (`always` / `never` / `development` / `production`) influisce solo sugli helper di validazione standalone (`getValidationMode()` / `shouldValidate()` da `@kysera/repository`) — non modifica il comportamento dei repository.

## Gestione degli errori {#error-handling}

### Usare errori tipizzati {#use-typed-errors}

<!-- doc-snippet: skip -->
```typescript
import {
  UniqueConstraintError,
  ForeignKeyError,
  NotNullError,
  parseDatabaseError
} from '@kysera/core'
import { ZodError } from 'zod'

// ✅ Good: Specific error handling with type guards
try {
  await userRepo.create({ email: 'test@test.com' })
} catch (err) {
  // Validation failures surface as the validator's own error type
  // (ZodError when using zodAdapter) — handle them before DB errors
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Invalid input',
      issues: err.issues
    })
  }

  // Parse database-specific errors into typed errors
  const error = parseDatabaseError(err, 'postgres') // or 'mysql', 'sqlite'

  if (error instanceof UniqueConstraintError) {
    return res.status(409).json({
      error: 'Email already exists',
      constraint: error.constraint,
      columns: error.columns,
      table: error.table
    })
  }

  if (error instanceof ForeignKeyError) {
    return res.status(400).json({
      error: 'Referenced record does not exist',
      constraint: error.constraint,
      table: error.table
    })
  }

  if (error instanceof NotNullError) {
    return res.status(400).json({
      error: 'Required field is missing',
      column: error.column,
      table: error.table
    })
  }

  // Unknown error - log and return generic message
  logger.error('Unexpected error', { error })
  return res.status(500).json({ error: 'Internal server error' })
}

// ❌ Bad: Generic error handling
try {
  await userRepo.create(data)
} catch (error) {
  console.log(error) // No specific handling, poor UX
}
```

:::note
`@kysera/repository` esporta un'**interfaccia** `ValidationError` (la forma dell'errore all'interno dei risultati di `safeParse`: `{ success: false, error: ValidationError }`) — non è una classe, quindi `instanceof ValidationError` non funziona. Per gestire gli errori di validazione senza try/catch, chiama `schema.safeParse(data)` sul tuo adapter e controlla `result.success`.
:::

### Registrare i log con il contesto {#log-with-context}

```typescript
import type { KyseraLogger } from '@kysera/core'

try {
  await userRepo.update(userId, data)
} catch (err) {
  logger.error('Failed to update user', {
    userId,
    data: { ...data, password: '[REDACTED]' }, // Redact sensitive fields
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined
  })
  throw err
}
```

### Degradazione controllata {#graceful-degradation}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

async function createAppExecutor(db: Kysely<Database>) {
  try {
    // Attempt to create executor with plugins
    return await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])
  } catch (error) {
    logger.warn('Failed to initialize plugins, using base executor', { error })
    // Fallback to executor without plugins
    return await createExecutor(db, [])
  }
}
```

## Paginazione {#pagination}

### Usare la paginazione a cursore per dataset di grandi dimensioni {#use-cursor-pagination-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Good: Cursor pagination for large datasets
const result = await paginateCursor(query, {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Bad: Offset pagination at high pages
const page = 10000 // Skip 200,000 rows!
const result = await paginate(query, { page, limit: 20 })
```

### Creare indici appropriati {#create-appropriate-indexes}

```sql
-- Index for cursor pagination
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## Plugin {#plugins}

### Non ordinare i plugin manualmente {#dont-order-plugins-manually}

```typescript
import { createORM } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

// Array order does NOT matter — execution order is resolved from each
// plugin's priority (higher runs first):
// RLS (1000) → soft-delete (500) → timestamps (100) → audit (50)
const orm = await createORM(db, [
  auditPlugin(),
  timestampsPlugin(),
  softDeletePlugin()
])
```

### Non sottoporre ad audit la tabella di audit {#dont-audit-the-audit-table}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### Pulire le risorse dei plugin {#cleanup-plugin-resources}

I plugin possono allocare risorse (connessioni, timer, ecc.). Esegui sempre la pulizia al termine:

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...

// Cleanup when shutting down
await destroyExecutor(executor) // Calls plugin.onDestroy() for each plugin that implements it
await db.destroy()              // Then close the underlying connection pool
```

Nota: `executor.destroy()` inoltra la chiamata al metodo `destroy()` di Kysely — chiude il pool di connessioni ma **non** esegue gli hook `onDestroy` dei plugin. Usa `destroyExecutor()` per la pulizia dei plugin.

Per i plugin personalizzati che richiedono pulizia:

```typescript example
import type { Plugin } from '@kysera/executor'

export function myPlugin(): Plugin {
  let interval: NodeJS.Timeout | undefined

  return {
    name: 'my-plugin',
    version: '1.0.0',

    async onInit() {
      // Start background task
      interval = setInterval(() => {
        // Periodic task...
      }, 60000)
    },

    async onDestroy() {
      // Cleanup resources
      if (interval) {
        clearInterval(interval)
      }
    }
  }
}
```

## Prestazioni {#performance}

### Usare le operazioni bulk {#use-bulk-operations}

```typescript
// Good: Bulk operations (validates all inputs, consistent error behavior)
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } }
])
```

:::note
`bulkUpdate` esegue gli aggiornamenti in sequenza (uno alla volta) per garantire un ordinamento coerente e un comportamento prevedibile in caso di errore. Per ottenere l'atomicità, racchiudi l'operazione in una transazione: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — la callback deve utilizzare un repository associato alla transazione (le chiamate sul repository esterno sfuggono alla transazione e, a partire da kysely 0.29, causano un deadlock su SQLite a connessione singola). Per ottenere vere prestazioni batch con molte righe, valuta l'uso del query builder raw di Kysely con una singola istruzione UPDATE.
:::

### Limitare la memoria del plugin di debug {#limit-debug-plugin-memory}

```typescript
const debugDb = withDebug(db, {
  maxMetrics: 1000 // Circular buffer prevents memory leaks (default: 1000)
})
```

### Selezionare solo le colonne necessarie {#select-only-needed-columns}

<!-- doc-snippet: skip -->
```typescript
// Good: Select only needed columns
const users = await db.selectFrom('users').select(['id', 'name']).execute()

// Bad: Select all when only need few
const users = await db.selectFrom('users').selectAll().execute()
const names = users.map(u => u.name)
```

## Sicurezza {#security}

### Sanitizzare l'input dell'utente {#sanitize-user-input}

```typescript standalone
import { z } from 'zod'

const createUserSchema = z.object({
  email: z.string().email().toLowerCase(), // Sanitize
  name: z.string().min(1).max(100).trim(), // Limit
  role: z.enum(['user', 'admin']) // Restrict
})
```

### Usare query parametrizzate (prevenzione di SQL injection) {#use-parameterized-queries-sql-injection-prevention}

Kysera (tramite Kysely) utilizza automaticamente query parametrizzate per prevenire SQL injection:

<!-- doc-snippet: skip -->
```typescript
import { sql } from 'kysely'

// ✅ SAFE: Parameterized query (Kysely default)
const users = await db
  .selectFrom('users')
  .where('email', '=', userInput) // Automatically parameterized
  .execute()

// ✅ SAFE: sql.ref() for dynamic column names
const sortColumn = userInput // e.g., 'created_at'
const users = await db
  .selectFrom('users')
  .selectAll()
  .orderBy(sql.ref(sortColumn)) // Safe dynamic column
  .execute()

// ❌ DANGEROUS: String interpolation in raw SQL
await sql`SELECT * FROM users WHERE email = '${userInput}'`.execute(db)
// SQL injection vulnerability!

// ✅ SAFE: Use sql.raw() with parameterized values
const users = await sql`
  SELECT * FROM users
  WHERE email = ${userInput}
`.execute(db) // Kysely automatically parameterizes ${userInput}

// ❌ DANGEROUS: Template literal with sql.raw()
const query = sql.raw(`SELECT * FROM users WHERE email = '${userInput}'`)
// Vulnerable to SQL injection!

// ✅ SAFE: Use sql.raw() only for SQL fragments, not values
const orderByClause = sql.raw('created_at DESC, id DESC')
const users = await db
  .selectFrom('users')
  .selectAll()
  .orderBy(orderByClause)
  .execute()
```

**Regole chiave per la sicurezza:**
1. **Usa sempre il query builder di Kysely** per gli input dell'utente (parametrizzato automaticamente)
2. **Non usare mai l'interpolazione di stringhe** (`${userInput}`) in `sql.raw()`
3. **Usa `sql.ref()`** per nomi dinamici di colonne o tabelle
4. **Valida e sanitizza** tutto l'input dell'utente prima delle query
5. **Usa allowlist** per nomi di colonne dinamici invece di usare direttamente l'input dell'utente

```typescript
// Best practice: Allowlist for dynamic sorting
const ALLOWED_SORT_COLUMNS = ['created_at', 'name', 'email'] as const
type SortColumn = typeof ALLOWED_SORT_COLUMNS[number]

function getUsers(sortBy: string) {
  // Validate against allowlist
  if (!ALLOWED_SORT_COLUMNS.includes(sortBy as SortColumn)) {
    throw new Error('Invalid sort column')
  }

  return db
    .selectFrom('users')
    .selectAll()
    .orderBy(sql.ref(sortBy)) // Safe after validation
    .execute()
}
```

### Non registrare dati sensibili nei log {#dont-log-sensitive-data}

```typescript
// ❌ Bad: Logs password
logger.info('User created', { password: user.password })

// ✅ Good: No sensitive data
logger.info('User created', { userId: user.id, email: user.email })

// ✅ Good: Redact sensitive fields
const { password, ...safeData } = userData
logger.info('User data', safeData)
```

## Test {#testing}

### Usare test basati su transazioni {#use-transaction-based-tests}

<!-- doc-snippet: skip -->
```typescript
it('creates user', async () => {
  await testInTransaction(db, async (trx) => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ ... })
    expect(user.id).toBeDefined()
    // Auto-rollback - no cleanup!
  })
})
```

### Usare le factory per i dati di test {#use-factories-for-test-data}

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

// Sequence factories receive an auto-incrementing counter
const userFactory = createSequenceFactory(seq => ({
  email: `user${seq}@test.com`,
  name: `User ${seq}`
}))

const users = Array.from({ length: 10 }, () => userFactory())
```

Con `createFactory` semplice, le funzioni per i valori predefiniti **non accettano argomenti** (ad es. `email: () => randomEmail()`) — usa `createSequenceFactory` quando hai bisogno di sequenze numerate.
