---
title: "Multi-tenancy con RLS"
description: "Isolamento dei tenant con il plugin RLS, isolamento per schema per tenant e RLS nativo di PostgreSQL"
slug: "/it/docs/guides/multi-tenancy"
locale: "it"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Multi-tenancy con RLS {#multi-tenancy-with-rls}

Questa guida illustra come realizzare un'applicazione multi-tenant con Kysera: scegliere un'architettura di isolamento, applicare l'isolamento a livello di riga con `@kysera/rls`, isolare per schema con `@kysera/executor` e, facoltativamente, generare policy RLS native di PostgreSQL.

## Scegliere un'architettura {#choosing-an-architecture}

**Isolamento a livello di riga** — tutti i tenant condividono le stesse tabelle; ogni riga appartenente a un tenant contiene una colonna `tenant_id` e il [plugin RLS](/it/docs/plugins/rls) inserisce automaticamente `WHERE tenant_id = ...` nelle query. Un solo schema, un solo percorso di migrazione, un solo pool di connessioni. È l'impostazione predefinita consigliata per SaaS con molti piccoli tenant.

**Schema per tenant** — ogni tenant dispone del proprio schema PostgreSQL con tabelle identiche; le query vengono limitate allo schema tramite `executor.withSchema('tenant_x')`. Offre una separazione fisica più forte e facilita export ed eliminazione per singolo tenant, al costo di dover eseguire le migrazioni una volta per ogni tenant. È la scelta adatta per un numero inferiore di tenant più grandi o quando i requisiti di isolamento impongono namespace separati.

I due approcci sono componibili: è possibile applicare l'isolamento a livello di riga all'interno di alcuni schema condivisi.

## Isolamento a livello di riga, end-to-end {#row-based-isolation-end-to-end}

Gli esempi seguenti utilizzano questo schema:

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. Definire le policy {#1-define-policies}

`defineRLSSchema` valida e restituisce una mappa di policy per tabella. Le policy vengono create con le funzioni builder:

- `filter(operation, condition, options?)` — aggiunge condizioni WHERE; `operation` è `'read'` oppure `'all'`. La condizione **deve essere sincrona** e restituire un oggetto di coppie colonna/valore.
- `allow(operation | operations[], condition, options?)` — concede l'accesso quando la condizione è vera (valutata rispetto alla riga interessata per update/delete).
- `deny(operation, condition?, options?)` — blocca l'accesso quando la condizione è vera; viene eseguita prima delle `allow` (priorità predefinita 100). Senza condizione, nega sempre l'accesso.
- `validate('create' | 'update' | 'all', condition, options?)` — verifica i dati della mutazione prima dell'esecuzione.

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

Le mutazioni dei repository hanno per impostazione predefinita `defaultDeny: true`. Un validatore può rifiutare una scrittura, ma è comunque necessario che corrisponda una regola `allow`. Un `tenantId` assente non deve mai rimuovere la condizione sul tenant. L'array vuoto sopra non corrisponde ad alcuna riga.

### 2. Creare l'executor {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

Opzioni utili di `rlsPlugin` (tutte facoltative tranne `schema`): `tables` / `excludeTables` per limitare le tabelle su cui il plugin interviene, `bypassRoles` per i ruoli che ignorano RLS su **tutte** le tabelle, `auditDecisions: true` per registrare ogni decisione delle policy, la callback `onViolation` e `primaryKeyColumn` (predefinito `'id'`) per le ricerche delle righe eseguite dalle guardie sulle mutazioni.

### 3. Stabilire il contesto con scope di richiesta {#3-establish-request-scoped-context}

Il plugin legge l'identità del tenant da un contesto basato su `AsyncLocalStorage`. Avvolgi ogni richiesta in `rlsContext.run` / `rlsContext.runAsync` in modo che ogni query all'interno dell'handler — tramite Repository, DAL o direttamente tramite l'executor — venga filtrata senza dover passare gli ID tenant manualmente:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext` verifica che `userId` sia presente e che `roles` sia un array. L'oggetto auth accetta anche `organizationIds`, `permissions`, `attributes` e `isSystem`.

### 4. Cosa viene applicato e dove (0.9) {#4-what-is-enforced-where-09}

Dalla v0.9, le policy `filter` vengono applicate a **livello SQL per UPDATE e DELETE oltre che per SELECT** — una mutazione eseguita attraverso qualsiasi percorso (Repository, DAL, executor diretto) non può toccare righe al di fuori dello scope del filtro del chiamante, perché gli stessi predicati vengono aggiunti alla clausola WHERE dell'istruzione.

INSERT non dispone di una clausola WHERE da restringere, quindi i controlli sui valori (policy `validate` e `allow`) vengono eseguiti nei wrapper dei metodi del repository (`create` / `update` / `delete` sui repository creati tramite `createORM`). Se esegui inserimenti direttamente tramite DAL o executor, instrada le operazioni di creazione attraverso un repository — oppure proteggile con [RLS nativo di PostgreSQL](#native-postgresql-rls) — per mantenere l'applicazione delle regole a livello di valore.

I repository estesi dal plugin ottengono inoltre due helper:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Job di sistema {#5-system-jobs}

Due casi distinti:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true` aggira tutte le policy; è vincolato al contesto e visibile nei log di audit, a differenza di una scappatoia basata sulla connessione raw.

### 6. Testare le policy senza un database {#6-test-policies-without-a-database}

Le utility di test sono esportate dal punto di ingresso principale `@kysera/rls`:

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester` mette a disposizione anche `testPolicy(table, policyName, context)`, `listPolicies(table)` e `getTables()`.

## Schema per tenant {#schema-per-tenant}

Per l'isolamento basato su schema, limita le query con `withSchema` — l'istanza restituita mantiene l'intercettazione completa dei plugin — e usa il plugin integrato `schemaPlugin` di `@kysera/executor` per validare e impostare in modo centralizzato gli schema predefiniti:

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

Note:

- `schemaPlugin` viene eseguito nel livello CONTEXT (priorità 1100, prima dei plugin di sicurezza) e accetta anche una funzione `resolveSchema(context)` per il routing dinamico oltre a un hook asincrono `validateSchema` verificato all'inizializzazione. Gli altri plugin possono leggere il risultato tramite `getResolvedSchema(context)`.
- I proxy `withSchema` vengono memorizzati nella cache per executor in una cache LRU limitata a **100 schema**; oltre tale soglia, il proxy usato meno di recente viene ricostruito su richiesta. Chiamare `withSchema` per ogni richiesta è economico.
- Le migrazioni devono essere eseguite una volta per ogni schema tenant — tienine conto nella tua pipeline di deploy.

## RLS nativo di PostgreSQL {#native-postgresql-rls}

Per una difesa in profondità su PostgreSQL puoi applicare le policy direttamente nel database, in modo che anche le connessioni che bypassano l'applicazione (psql, strumenti di BI) siano vincolate. Il subpath `@kysera/rls/native` genera il DDL dallo stesso oggetto schema.

La generazione nativa copre solo le policy `allow` / `deny` che contengono SQL raw in `using` / `withCheck` — tali campi esistono sugli oggetti letterali delle policy (le funzioni builder non li impostano). Le policy `filter` e `validate` sono solo per l'ORM e vengono ignorate:

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

A runtime, rispecchia il contesto dell'applicazione nelle impostazioni di sessione PostgreSQL. `syncContextToPostgres` utilizza `set_config(..., true)`, che ha **scope di transazione** — chiamala all'interno della transazione che esegue le query protette. PostgreSQL cancella queste impostazioni locali al commit o al rollback.

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## Errori comuni {#pitfalls}

:::warning

- **Non usare mai `getRawDb` nel codice esposto ai tenant.** Restituisce l'istanza Kysely non avvolta e aggira *ogni* plugin, incluso RLS. Esiste per l'uso interno dei plugin. Se hai bisogno di disattivare il comportamento di un singolo plugin (ad esempio per includere le righe eliminate con soft delete), usa `withPluginMetadata(executor, {...})` — mantiene attivi tutti gli altri plugin.
- **`withPluginMetadata` non può disattivare RLS.** Il canale dei metadati è raggiungibile da qualsiasi chiamante senza autenticazione, quindi `@kysera/rls` lo ignora deliberatamente. I bypass consentiti sono vincolati al contesto e tracciabili: `ctx.auth.isSystem`, `bypassRoles` a livello di plugin, `skipFor` a livello di tabella oppure `repo.withoutRLS()`.
- **`requireContext` è impostato su `true` per impostazione predefinita.** Una query senza contesto genera `RLSContextError` — è l'impostazione predefinita sicura; non disattivarla per silenziare gli errori nei job, ma assegna invece al job un contesto di sistema. Se imposti `requireContext: false` mantenendo `allowUnfilteredQueries: false`, le istruzioni SELECT/UPDATE/DELETE prive di contesto ricevono un predicato impossibile e non corrispondono ad alcuna riga.
- **Le condizioni dei filter sono sincrone.** Recupera qualsiasi dato asincrono (ad esempio la ricerca di un tenant) *prima* di costruire il contesto e leggilo da `ctx.auth` all'interno del filtro.

:::

## Risorse correlate {#related}

- [Plugin RLS](/it/docs/plugins/rls) — documentazione completa del plugin
- [Riferimento API di @kysera/rls](/it/docs/api/rls)
- [Esempio SaaS multi-tenant](/it/docs/examples/multi-tenant-saas)
- [Configurazione multi-database](/it/docs/guides/multi-database)
