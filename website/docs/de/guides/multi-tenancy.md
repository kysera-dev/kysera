---
title: "Mandantenfähigkeit mit RLS"
description: "Mandantenisolation mit dem RLS-Plugin, Schema-per-Tenant-Scoping und nativem PostgreSQL-RLS"
slug: "/de/docs/guides/multi-tenancy"
locale: "de"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Mandantenfähigkeit mit RLS {#multi-tenancy-with-rls}

Dieser Leitfaden führt Sie durch den Aufbau einer mandantenfähigen Anwendung mit Kysera: Wahl einer Isolationsarchitektur, Durchsetzung zeilenbasierter Isolation mit `@kysera/rls`, Scoping nach Schema mit `@kysera/executor` und optional die Generierung nativer PostgreSQL-RLS-Richtlinien.

## Wahl der Architektur {#choosing-an-architecture}

**Zeilenbasierte Isolation** — alle Mandanten teilen sich dieselben Tabellen; jede mandanteneigene Zeile trägt eine `tenant_id`-Spalte, und das [RLS-Plugin](/de/docs/plugins/rls) fügt Abfragen automatisch `WHERE tenant_id = ...` hinzu. Ein Schema, ein Migrationspfad, ein Connection-Pool. Dies ist die richtige Standardwahl für SaaS-Anwendungen mit vielen kleinen Mandanten.

**Schema-per-Tenant** — jeder Mandant erhält ein eigenes PostgreSQL-Schema mit identischen Tabellen; Abfragen werden mit `executor.withSchema('tenant_x')` auf das jeweilige Schema begrenzt. Stärkere physische Trennung und einfacher mandantenweiser Export oder Löschung, allerdings auf Kosten der Ausführung von Migrationen pro Mandant. Wählen Sie diesen Ansatz für weniger, größere Mandanten oder wenn Isolationsanforderungen getrennte Namespaces verlangen.

Beide Ansätze lassen sich kombinieren: Sie können zeilenbasierte Isolation innerhalb einer Handvoll gemeinsam genutzter Schemas betreiben.

## Zeilenbasierte Isolation von Ende zu Ende {#row-based-isolation-end-to-end}

Die folgenden Beispiele verwenden dieses Schema:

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

### 1. Richtlinien definieren {#1-define-policies}

`defineRLSSchema` validiert eine tabellenbezogene Richtlinien-Map und gibt sie zurück. Richtlinien werden mit den Builder-Funktionen erstellt:

- `filter(operation, condition, options?)` — fügt WHERE-Bedingungen hinzu; `operation` ist `'read'` oder `'all'`. Die Bedingung **muss synchron sein** und ein Objekt aus Spalten-/Wert-Paaren zurückgeben.
- `allow(operation | operations[], condition, options?)` — gewährt Zugriff, wenn die Bedingung wahr ist (bei Update/Delete gegen die betroffene Zeile ausgewertet).
- `deny(operation, condition?, options?)` — blockiert den Zugriff, wenn die Bedingung wahr ist; wird vor `allow`-Regeln ausgeführt (Standardpriorität 100). Ohne Bedingung wird immer verweigert.
- `validate('create' | 'update' | 'all', condition, options?)` — prüft Mutationsdaten vor der Ausführung.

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

Repository-Mutationen verwenden standardmäßig `defaultDeny: true`. Ein Validator kann einen Schreibvorgang ablehnen, aber ein passendes `allow` ist weiterhin erforderlich. Eine fehlende `tenantId` darf niemals die Mandantenbedingung entfernen. Das leere Array oben trifft auf keine Zeilen zu.

### 2. Executor erstellen {#2-create-the-executor}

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

Nützliche Optionen für `rlsPlugin` (alle außer `schema` optional): `tables` / `excludeTables` zur Eingrenzung, welche Tabellen das Plugin berücksichtigt, `bypassRoles` für Rollen, die RLS auf **allen** Tabellen umgehen, `auditDecisions: true` zur Protokollierung jeder Richtlinienentscheidung, der Callback `onViolation` sowie `primaryKeyColumn` (Standard `'id'`) für die Zeilenabfragen, die die Mutations-Guards durchführen.

### 3. Request-bezogenen Kontext einrichten {#3-establish-request-scoped-context}

Das Plugin liest die Mandantenidentität aus einem auf `AsyncLocalStorage` basierenden Kontext. Umschließen Sie jeden Request mit `rlsContext.run` / `rlsContext.runAsync`, sodass jede Abfrage innerhalb des Handlers — über Repository, DAL oder direkt über den Executor — gefiltert wird, ohne Mandanten-IDs weiterreichen zu müssen:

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

`createRLSContext` prüft, ob `userId` vorhanden und `roles` ein Array ist. Das Auth-Objekt akzeptiert außerdem `organizationIds`, `permissions`, `attributes` und `isSystem`.

### 4. Was wird wo durchgesetzt (0.9) {#4-what-is-enforced-where-09}

Seit v0.9 werden Filter-Richtlinien auf **SQL-Ebene sowohl für UPDATE und DELETE als auch für SELECT** durchgesetzt — eine Mutation über einen beliebigen Pfad (Repository, DAL, Raw-Executor) kann keine Zeilen außerhalb des Filterbereichs des Aufrufers verändern, da dieselben Prädikate an die WHERE-Klausel der Anweisung angehängt werden.

INSERT besitzt keine WHERE-Klausel zur Eingrenzung, daher laufen Prüfungen auf Wertebene (`validate`- und `allow`-Richtlinien) in den Wrapper-Methoden des Repositorys (`create` / `update` / `delete` auf Repositories, die über `createORM` erstellt wurden). Wenn Sie direkt über das DAL oder den Executor einfügen, leiten Sie Erstellungen über ein Repository — oder sichern Sie sie mit [nativem PostgreSQL-RLS](#native-postgresql-rls) ab —, um die Durchsetzung auf Wertebene beizubehalten.

Vom Plugin erweiterte Repositories erhalten außerdem zwei Hilfsmethoden:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. System-Jobs {#5-system-jobs}

Zwei unterschiedliche Fälle:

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

`isSystem: true` umgeht alle Richtlinien; es ist kontextgebunden und in Audit-Logs sichtbar, im Gegensatz zu einem Escape-Hatch über eine direkte Rohverbindung.

### 6. Richtlinien ohne Datenbank testen {#6-test-policies-without-a-database}

Die Test-Hilfsprogramme werden über den Haupteinstiegspunkt `@kysera/rls` exportiert:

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

`PolicyTester` bietet außerdem `testPolicy(table, policyName, context)`, `listPolicies(table)` und `getTables()`.

## Schema-per-Tenant {#schema-per-tenant}

Für schemabasierte Isolation grenzen Sie Abfragen mit `withSchema` ein — die zurückgegebene Instanz behält die vollständige Plugin-Interception bei — und verwenden das integrierte `schemaPlugin` aus `@kysera/executor`, um Schemas zentral zu validieren und mit Standardwerten zu versehen:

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

Hinweise:

- `schemaPlugin` läuft in der CONTEXT-Stufe (Priorität 1100, vor Sicherheits-Plugins) und akzeptiert außerdem eine Funktion `resolveSchema(context)` für dynamisches Routing sowie einen asynchronen Hook `validateSchema`, der bei der Initialisierung geprüft wird. Andere Plugins können das Ergebnis über `getResolvedSchema(context)` auslesen.
- `withSchema`-Proxys werden pro Executor in einem LRU-Cache mit einer Obergrenze von **100 Schemas** zwischengespeichert; darüber hinaus wird der am längsten nicht verwendete Proxy bei Bedarf neu erstellt. Der Aufruf von `withSchema` pro Request ist kostengünstig.
- Migrationen müssen einmal pro Mandanten-Schema ausgeführt werden — planen Sie dies in Ihrer Deployment-Pipeline ein.

## Natives PostgreSQL-RLS {#native-postgresql-rls}

Für Defense in Depth unter PostgreSQL können Sie Richtlinien direkt in der Datenbank durchsetzen, sodass selbst Verbindungen, die die Anwendung umgehen (`psql`, BI-Tools), eingeschränkt sind. Der Subpfad `@kysera/rls/native` generiert die DDL aus demselben Schema-Objekt.

Die native Generierung deckt nur `allow`- / `deny`-Richtlinien ab, die Roh-SQL in `using` / `withCheck` enthalten — diese Felder existieren bei einfachen Richtlinien-Objektliteralen (die Builder-Funktionen setzen sie nicht). `filter`- und `validate`-Richtlinien gelten nur für das ORM und werden übersprungen:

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

Zur Laufzeit spiegeln Sie den Anwendungskontext in die PostgreSQL-Session-Einstellungen. `syncContextToPostgres` verwendet `set_config(..., true)`, was **transaktionsbezogen** ist — rufen Sie es innerhalb der Transaktion auf, die die geschützten Abfragen ausführt. PostgreSQL löscht diese lokalen Einstellungen bei Commit oder Rollback.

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

## Typische Fallstricke {#pitfalls}

:::warning

- **Verwenden Sie `getRawDb` niemals in mandantenbezogenem Code.** Es gibt die unverpackte Kysely-Instanz zurück und umgeht *jedes* Plugin, einschließlich RLS. Es existiert für Plugin-Interna. Wenn Sie das Verhalten eines einzelnen Plugins deaktivieren müssen (z. B. um per Soft-Delete gelöschte Zeilen einzubeziehen), verwenden Sie `withPluginMetadata(executor, {...})` — dabei bleiben alle anderen Plugins aktiv.
- **`withPluginMetadata` kann RLS nicht deaktivieren.** Der Metadaten-Kanal ist für jeden Aufrufer ohne Authentifizierung erreichbar, daher ignoriert `@kysera/rls` ihn bewusst. Zulässige Umgehungen sind kontextgebunden und auditierbar: `ctx.auth.isSystem`, `bypassRoles` auf Plugin-Ebene, `skipFor` auf Tabellen-Ebene oder `repo.withoutRLS()`.
- **`requireContext` ist standardmäßig `true`.** Eine Abfrage ohne Kontext wirft `RLSContextError` — das ist der sichere Standardwert; schalten Sie ihn nicht ab, um Fehler in Jobs zu unterdrücken, sondern geben Sie dem Job stattdessen einen System-Kontext. Wenn Sie `requireContext: false` setzen und gleichzeitig `allowUnfilteredQueries: false` beibehalten, erhalten kontextlose SELECT/UPDATE/DELETE-Anweisungen ein unerfüllbares Prädikat und treffen auf null Zeilen.
- **Filterbedingungen sind synchron.** Rufen Sie alles Asynchrone (z. B. einen Mandanten-Lookup) *vor* dem Erstellen des Kontexts ab und lesen Sie es innerhalb des Filters aus `ctx.auth`.

:::

## Weiterführende Links {#related}

- [RLS-Plugin](/de/docs/plugins/rls) — vollständige Plugin-Dokumentation
- [@kysera/rls-API-Referenz](/de/docs/api/rls)
- [Multi-Tenant-SaaS-Beispiel](/de/docs/examples/multi-tenant-saas)
- [Multi-Datenbank-Konfiguration](/de/docs/guides/multi-database)
