---
title: "Multi-tenancy z RLS"
description: "Izolacja tenantów za pomocą wtyczki RLS, zakresowanie schematem na tenanta oraz natywny RLS w PostgreSQL"
slug: "/pl/docs/guides/multi-tenancy"
locale: "pl"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Architektura multi-tenancy z RLS {#multi-tenancy-with-rls}

Ten przewodnik przeprowadzi Cię przez budowę aplikacji multi-tenant w Kysera: wybór architektury izolacji, egzekwowanie izolacji na poziomie wierszy za pomocą `@kysera/rls`, zakresowanie według schematów za pomocą `@kysera/executor` oraz opcjonalne generowanie natywnych polityk RLS w PostgreSQL.

## Wybór architektury {#choosing-an-architecture}

**Izolacja na poziomie wierszy (row-based isolation)** — wszyscy tenanci współdzielą te same tabele; każdy wiersz należący do tenanta ma kolumnę `tenant_id`, a [wtyczka RLS](/pl/docs/plugins/rls) automatycznie wstrzykuje do zapytań warunek `WHERE tenant_id = ...`. Jeden schemat, jedna ścieżka migracji, jedna pula połączeń. To właściwy wybór domyślny dla aplikacji SaaS z wieloma małymi tenantami.

**Schemat na tenanta (schema-per-tenant)** — każdy tenant otrzymuje własny schemat PostgreSQL z identycznymi tabelami; zapytania są zakresowane za pomocą `executor.withSchema('tenant_x')`. Silniejsza separacja fizyczna i łatwy eksport lub usunięcie danych pojedynczego tenanta, kosztem uruchamiania migracji osobno dla każdego tenanta. Wybierz to podejście przy mniejszej liczbie większych tenantów lub gdy wymagania dotyczące izolacji narzucają osobne przestrzenie nazw.

Oba podejścia można łączyć: izolację na poziomie wierszy możesz uruchomić wewnątrz kilku współdzielonych schematów.

## Izolacja na poziomie wierszy od podstaw {#row-based-isolation-end-to-end}

Poniższe przykłady wykorzystują ten schemat:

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

### 1. Zdefiniuj polityki {#1-define-policies}

`defineRLSSchema` waliduje i zwraca mapę polityk dla poszczególnych tabel. Polityki tworzy się za pomocą funkcji budujących (builder functions):

- `filter(operation, condition, options?)` — dodaje warunki WHERE; `operation` to `'read'` lub `'all'`. Warunek **musi być synchroniczny** i zwracać obiekt par kolumna/wartość.
- `allow(operation | operations[], condition, options?)` — przyznaje dostęp, gdy warunek jest spełniony (dla operacji aktualizacji i usuwania oceniany względem modyfikowanego wiersza).
- `deny(operation, condition?, options?)` — blokuje dostęp, gdy warunek jest spełniony; uruchamia się przed regułami `allow` (domyślny priorytet 100). Bez podanego warunku zawsze odmawia dostępu.
- `validate('create' | 'update' | 'all', condition, options?)` — sprawdza dane mutacji przed jej wykonaniem.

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

Mutacje w repozytoriach domyślnie przyjmują `defaultDeny: true`. Walidator może odrzucić zapis, ale nadal wymagana jest pasująca reguła `allow`. Brak `tenantId` nigdy nie może usuwać warunku tenanta. Pusta tablica powyżej nie pasuje do żadnego wiersza.

### 2. Utwórz executor {#2-create-the-executor}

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

Przydatne opcje `rlsPlugin` (wszystkie opcjonalne poza `schema`): `tables` / `excludeTables` do zawężenia tabel obsługiwanych przez wtyczkę, `bypassRoles` dla ról pomijających RLS we **wszystkich** tabelach, `auditDecisions: true` do logowania każdej decyzji polityki, wywołanie zwrotne `onViolation` oraz `primaryKeyColumn` (domyślnie `'id'`) do odczytów wierszy wykonywanych przez strażników mutacji.

### 3. Utwórz kontekst o zasięgu żądania {#3-establish-request-scoped-context}

Wtyczka odczytuje tożsamość tenanta z kontekstu opartego na `AsyncLocalStorage`. Opakuj każde żądanie w `rlsContext.run` / `rlsContext.runAsync`, aby każde zapytanie wewnątrz handlera — przez Repository, DAL czy bezpośrednio przez executor — było filtrowane bez ręcznego przekazywania identyfikatorów tenanta:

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

`createRLSContext` sprawdza, czy `userId` jest obecne, a `roles` jest tablicą. Obiekt `auth` akceptuje również `organizationIds`, `permissions`, `attributes` oraz `isSystem`.

### 4. Co i gdzie jest egzekwowane (0.9) {#4-what-is-enforced-where-09}

Od wersji v0.9 polityki `filter` są egzekwowane na **poziomie SQL zarówno dla UPDATE i DELETE, jak i dla SELECT** — mutacja wywołana dowolną ścieżką (Repository, DAL, surowy executor) nie może naruszyć wierszy spoza zakresu filtra wywołującego, ponieważ te same predykaty są dołączane do klauzuli WHERE zapytania.

INSERT nie ma klauzuli WHERE do zawężenia, dlatego sprawdzanie na poziomie wartości (polityki `validate` i `allow`) działa w wrapperach metod repozytorium (`create` / `update` / `delete` w repozytoriach utworzonych przez `createORM`). Jeśli wstawiasz dane bezpośrednio przez DAL lub executor, kieruj operacje tworzenia przez repozytorium — albo zabezpiecz je przez [natywny RLS w PostgreSQL](#native-postgresql-rls) — aby zachować egzekwowanie reguł na poziomie wartości.

Repozytoria rozszerzone przez tę wtyczkę zyskują również dwie metody pomocnicze:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Zadania systemowe {#5-system-jobs}

Dwa odrębne przypadki:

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

`isSystem: true` omija wszystkie polityki; jest powiązane z kontekstem i widoczne w logach audytu, w przeciwieństwie do obejścia na surowym połączeniu.

### 6. Testuj polityki bez bazy danych {#6-test-policies-without-a-database}

Narzędzia testowe są eksportowane z głównego punktu wejścia `@kysera/rls`:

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

`PolicyTester` udostępnia także `testPolicy(table, policyName, context)`, `listPolicies(table)` oraz `getTables()`.

## Schemat na tenanta {#schema-per-tenant}

Aby uzyskać izolację opartą na schematach, zawężaj zapytania metodą `withSchema` — zwracana instancja zachowuje pełne przechwytywanie przez wtyczki — i użyj wbudowanej wtyczki `schemaPlugin` z `@kysera/executor` do centralnej walidacji i ustawiania domyślnych schematów:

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

Uwagi:

- `schemaPlugin` działa w warstwie CONTEXT (priorytet 1100, przed wtyczkami bezpieczeństwa) i akceptuje również funkcję `resolveSchema(context)` do dynamicznego routingu oraz asynchroniczny hook `validateSchema` sprawdzany podczas inicjalizacji. Inne wtyczki mogą odczytać wynik przez `getResolvedSchema(context)`.
- Proxy tworzone przez `withSchema` są buforowane w ramach executora w pamięci podręcznej LRU z limitem **100 schematów**; powyżej tego limitu najdawniej używane proxy jest odbudowywane na żądanie. Wywołanie `withSchema` na każde żądanie jest tanie.
- Migracje muszą zostać uruchomione osobno dla każdego schematu tenanta — uwzględnij to w swoim potoku wdrożeniowym.

## Natywny RLS w PostgreSQL {#native-postgresql-rls}

Dla głębszej ochrony (defense in depth) w PostgreSQL możesz egzekwować polityki w samej bazie danych, dzięki czemu ograniczone będą nawet połączenia omijające aplikację (psql, narzędzia BI). Podścieżka `@kysera/rls/native` generuje kod DDL na podstawie tego samego obiektu schematu.

Natywne generowanie obejmuje wyłącznie polityki `allow` / `deny`, które zawierają surowy SQL w polach `using` / `withCheck` — pola te istnieją w zwykłych literałach obiektowych polityk (funkcje budujące ich nie ustawiają). Polityki `filter` oraz `validate` działają wyłącznie w warstwie ORM i są pomijane:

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

W czasie wykonywania odzwierciedlaj kontekst aplikacji w ustawieniach sesji PostgreSQL. `syncContextToPostgres` używa `set_config(..., true)`, które ma **zasięg transakcyjny** — wywołaj je wewnątrz transakcji wykonującej chronione zapytania. PostgreSQL czyści te ustawienia lokalne po zatwierdzeniu (commit) lub wycofaniu (rollback) transakcji.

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

## Pułapki {#pitfalls}

:::warning

- **Nigdy nie używaj `getRawDb` w kodzie obsługującym tenantów.** Zwraca nieopakowaną instancję Kysely i omija *każdą* wtyczkę, w tym RLS. Istnieje wyłącznie na potrzeby wewnętrzne wtyczek. Jeśli musisz zrezygnować z działania jednej wtyczki (np. uwzględnić wiersze usunięte miękko), użyj `withPluginMetadata(executor, {...})` — utrzymuje ono aktywność wszystkich pozostałych wtyczek.
- **`withPluginMetadata` nie może wyłączyć RLS.** Kanał metadanych jest dostępny dla każdego wywołującego bez uwierzytelniania, dlatego `@kysera/rls` celowo go ignoruje. Dozwolone obejścia są powiązane z kontekstem i podlegają audytowi: `ctx.auth.isSystem`, `bypassRoles` na poziomie wtyczki, `skipFor` na poziomie tabeli lub `repo.withoutRLS()`.
- **`requireContext` ma domyślną wartość `true`.** Zapytanie bez kontekstu rzuca `RLSContextError` — to bezpieczne ustawienie domyślne; nie wyłączaj go, aby uciszyć błędy w zadaniach w tle, zamiast tego nadaj zadaniu kontekst systemowy. Jeśli jednak ustawisz `requireContext: false`, zachowując `allowUnfilteredQueries: false`, zapytania SELECT/UPDATE/DELETE bez kontekstu otrzymają niemożliwy do spełnienia predykat i nie dopasują żadnego wiersza.
- **Warunki `filter` są synchroniczne.** Pobierz wszelkie asynchroniczne dane (np. wyszukanie tenanta) *przed* zbudowaniem kontekstu i odczytuj je z `ctx.auth` wewnątrz filtra.

:::

## Powiązane {#related}

- [Wtyczka RLS](/pl/docs/plugins/rls) — pełna dokumentacja wtyczki
- [Dokumentacja API @kysera/rls](/pl/docs/api/rls)
- [Przykład aplikacji SaaS multi-tenant](/pl/docs/examples/multi-tenant-saas)
- [Konfiguracja wielu baz danych](/pl/docs/guides/multi-database)
