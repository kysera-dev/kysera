---
title: "@kysera/executor"
description: "Dokumentacja API ujednoliconej warstwy wykonawczej"
slug: "/pl/docs/api/executor"
locale: "pl"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Ujednolicona warstwa wykonawcza dla Kysera — wrapper dla Kysely obsługujący wtyczki, który pozwala wtyczkom bezproblemowo działać zarówno ze wzorcem Repository, jak i DAL.

## Instalacja {#installation}

```bash
npm install @kysera/executor kysely
```

## Przegląd {#overview}

**Zależności:** Brak (peer: kysely >=0.29.0)

`@kysera/executor` udostępnia ujednolicony system wtyczek, który bezproblemowo współpracuje zarówno ze wzorcem Repository, jak i DAL. Opakowuje instancje Kysely, dodając obsługę przechwytywania przez wtyczki, przy zachowaniu pełnego bezpieczeństwa typów i zerowego narzutu wydajnościowego, gdy żadne wtyczki nie są aktywne.

## Kluczowe funkcje {#key-features}

- **Ujednolicony system wtyczek** — jedna architektura wtyczek zarówno dla Repository, jak i DAL
- **Zerowy narzut** — brak spadku wydajności, gdy nie zarejestrowano wtyczek przechwytujących
- **Bezpieczeństwo typów** — pełne wsparcie TypeScript z zachowaniem typów Kysely
- **Obsługa transakcji** — wtyczki są automatycznie propagowane w ramach transakcji
- **Walidacja wtyczek** — wykrywa konflikty, brakujące zależności oraz zależności cykliczne
- **Wieloplatformowość** — działa w środowiskach Node.js, Bun i Deno

## Szybki start {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Przechwytywane metody:**

Executor przechwytuje następujące metody Kysely w celu zastosowania wtyczek:

- `selectFrom(table)` — zapytania SELECT
- `insertInto(table)` — zapytania INSERT
- `updateTable(table)` — zapytania UPDATE
- `deleteFrom(table)` — zapytania DELETE
- `replaceInto(table)` — zapytania MySQL REPLACE
- `mergeInto(table)` — zapytania SQL MERGE (Kysely 0.28+)

**Formy odwołań do tabel:**

Każda forma tekstowa akceptowana przez Kysely jest prawidłowo rozpoznawana — wtyczki zawsze otrzymują *bazową* nazwę tabeli, dzięki czemu listy dozwolonych (allowlists) nadal działają poprawnie, a także alias do właściwego kwalifikowania kolumn:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → dodaje `context.schema = 'auth'`
- `['users as u', 'posts']` (złączenie krzyżowe / cross join) → wtyczki uruchamiają się raz dla każdego elementu
- Argumenty będące podzapytaniami lub dynamicznymi konstruktorami przechodzą bez przechwytywania

Wtyczki dodające warunki dla kolumn muszą kwalifikować je za pomocą `context.alias ?? context.table`
(gdy tabela ma alias, SQL udostępnia jako nazwę korelacyjną wyłącznie ten alias).
Surowe wyrażenie jest dostępne jako `context.tableExpression`, a funkcja
`parseTableReference(expression)` jest eksportowana na potrzeby własnych narzędzi.

**Instancje pochodne (pokrycie API kysely 0.29):**

Interfejsy API Kysely zwracające instancje pochodne są ponownie opakowywane, dzięki czemu
przechwytywanie przez wtyczki nigdy nie zostaje po cichu utracone:

- `withSchema()` — ponownie opakowane w proxy z kontekstem schematu (buforowane LRU)
- `with()` / `withRecursive()` — wywołania zwrotne CTE otrzymują kreator świadomy wtyczek;
  forma bezpośredniego wyrażenia z kysely 0.29 (`with(name, query)`) przechodzi bezpośrednio
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — ponownie opakowane w proxy
- `withPlugin()` / `withoutPlugins()` zachowują mechanizmy przechwytujące Kysera. `withoutPlugins()` usuwa wtyczki Kysely, w tym schemat ustawiony przez `withSchema()`. Przed wykonaniem zapytania specyficznego dla schematu należy ponownie zastosować ten zakres.
- `transaction()` — pełny interfejs konstruktora, w tym `setIsolationLevel()` oraz
  `setAccessMode()`; wywołanie zwrotne otrzymuje transakcję świadomą wtyczek
- `startTransaction()` — kontrolowane transakcje są świadome wtyczek, włącznie
  z transakcjami zwracanymi przez polecenia `savepoint()` / `rollbackToSavepoint()` /
  `releaseSavepoint()`
- `connection()` — wywołanie zwrotne otrzymuje pojedyncze połączenie świadome wtyczek

Wszystkie pozostałe metody Kysely przechodzą bez zmian (natywne gettery `#private`,
takie jak `db.schema`, `db.fn`, `db.dynamic`, działają poprawnie przez proxy).

## Główne funkcje {#core-functions}

### createExecutor {#createexecutor}

Tworzy executor świadomy wtyczek z asynchroniczną inicjalizacją wtyczek.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Parametry:**

- `db` — instancja bazy danych Kysely
- `plugins` — tablica wtyczek do zastosowania (domyślnie: `[]`)
- `config.enabled` — włącza/wyłącza przechwytywanie wtyczek w czasie wykonania (domyślnie: `true`)

**Zwraca:** `KyseraExecutor<DB>` — wrapper Kysely świadomy wtyczek

**Przykład:**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**Inicjalizacja wtyczek:**

Wtyczki są kolejno:

1. Walidowane pod kątem konfliktów i zależności
2. Sortowane według priorytetu i zależności (sortowanie topologiczne)
3. Inicjalizowane za pomocą hooka cyklu życia `onInit` (asynchronicznie)
4. Buforowane w celu wydajnego przechwytywania

**Wydajność:**

- **Brak wtyczek / brak interceptorów:** Zwraca lekkie Proxy, które dodaje właściwości znacznikowe `__kysera*` i całkowicie pomija przechwytywanie zapytań (bliski zeru narzut). Interfejsy API instancji pochodnych (`transaction()`, `connection()`, `withSchema()`, `with()`) nadal zwracają ponownie opakowane instancje, dzięki czemu znaczniki i wtyczki są zachowane
- **Z interceptorami:** Wykorzystuje zoptymalizowane Proxy z buforowaniem metod

### destroyExecutor {#destroyexecutor}

Niszczy executor i wywołuje hooki czyszczące dla wszystkich wtyczek.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Parametry:**

- `executor` — instancja `KyseraExecutor` do zniszczenia

**Zwraca:** `Promise<void>` — rozwiązuje się po zakończeniu wszystkich hooków `onDestroy` wtyczek

**Przykład:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Zastosowania:**

- Zamykanie aplikacji — zwalnianie zasobów wtyczek (połączeń, timerów itp.)
- Testowanie — zapewnienie czystego stanu między testami
- Hot reloading — zniszczenie starego executora przed utworzeniem nowego
- Zarządzanie zasobami — jawne zwalnianie zasobów wtyczek

**Zachowanie:**

- Wywołuje hook `onDestroy()` dla każdej wtyczki w odwrotnej kolejności (zależności na końcu)
- Ignoruje wtyczki bez hooka `onDestroy`
- Błędy w hookach `onDestroy` są zbierane — każdy hook nadal się wykonuje, a na końcu rzucany jest jeden błąd zbiorczy
- Wielokrotne wywołanie spowoduje ponowne uruchomienie hooków `onDestroy` — upewnij się, że wywołujesz tę funkcję tylko raz

### createExecutorSync {#createexecutorsync}

Synchroniczna wersja `createExecutor`, która pomija asynchroniczną inicjalizację wtyczek.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Parametry:**

- `db` — instancja bazy danych Kysely
- `plugins` — tablica wtyczek do zastosowania (domyślnie: `[]`)
- `config.enabled` — włącza/wyłącza przechwytywanie wtyczek (domyślnie: `true`)

**Zwraca:** `KyseraExecutor<DB>` — wrapper Kysely świadomy wtyczek

**Przykład:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Zastosowania:**

- Wtyczki bez hooków `onInit`
- Krytyczne wydajnościowo ścieżki inicjalizacji
- Scenariusze testowe, w których inicjalizacja nie jest potrzebna

**Ograniczenia:**

- Nie wywołuje hooków `plugin.onInit()`
- Wtyczki wymagające inicjalizacji asynchronicznej nie będą działać poprawnie

### isKyseraExecutor {#iskyseraexecutor}

Strażnik typu (type guard) sprawdzający, czy wartość jest instancją `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Parametry:**

- `value` — instancja `Kysely` lub `KyseraExecutor` do sprawdzenia

**Zwraca:** `true`, jeśli wartość jest instancją `KyseraExecutor`, w przeciwnym razie `false`

**Przykład:**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

Pobiera listę wtyczek z instancji `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Parametry:**

- `executor` — instancja `KyseraExecutor`

**Zwraca:** Tablica wtyczek w kolejności wykonywania

**Przykład:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Pobiera surową instancję Kysely z executora, z pominięciem interceptorów wtyczek.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Parametry:**

- `executor` — instancja `Kysely` lub `KyseraExecutor`

**Zwraca:** Surowa instancja Kysely bez przechwytywania przez wtyczki

**Przykład:**

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Zastosowania:**

- Wewnętrzne zapytania wtyczek, które nie powinny wyzwalać interceptorów
- Unikanie podwójnego filtrowania (np. wtyczka soft-delete sprawdzająca własne rekordy)
- Operacje administracyjne wymagające pełnego dostępu do bazy danych
- Zapytania krytyczne wydajnościowo, w których należy uniknąć narzutu wtyczek

**Bezpieczeństwo:**

Używaj ostrożnie — omijanie wtyczek może ujawnić usunięte rekordy, naruszyć polityki RLS itp.
**Wybieraj `withPluginMetadata`, gdy musisz zrezygnować tylko z zachowania JEDNEJ wtyczki** — `getRawDb` wyłącza wszystkie wtyczki naraz.

### withPluginMetadata {#withpluginmetadata}

Tworzy pochodny executor, którego konteksty wtyczek zaczynają się od podanych metadanych —
bezpieczna, ograniczona zakresem alternatywa dla `getRawDb`.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Parametry:**

- `executor` — instancja `Kysely` lub `KyseraExecutor` (zwracana bez zmian, jeśli nie jest `KyseraExecutor`)
- `metadata` — bazowe metadane scalane z każdym `QueryBuilderContext.metadata`

**Przykład:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Zastosowania:**

- Wewnętrzne zapytania wtyczek, które muszą pominąć wyłącznie predykat danej wtyczki
  (właśnie z tego korzystają `findAllWithDeleted`/`restore`/`hardDelete` w soft-delete)
- Przekazywanie per wywołanie flag *behawioralnych*, które wtyczka odczytuje z `context.metadata`

:::danger{title="Kontrakt bezpieczeństwa dla autorów wtyczek"}
Ten kanał jest dostępny dla każdego wywołującego posiadającego executor, **bez żadnego
kontekstu uwierzytelniania**. Wtyczki mogą respektować tutaj rezygnacje behawioralne
(widoczność wierszy usuniętych miękko, szczegółowość logów), ale **nigdy** nie mogą respektować
obejść zabezpieczeń. `@kysera/rls` celowo całkowicie ignoruje ten kanał —
jego jedyne obejścia są powiązane z kontekstem i audytowalne (`ctx.auth.isSystem`,
`bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Opakowuje transakcję wtyczkami z executora.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Parametry:**

- `trx` — instancja transakcji Kysely
- `plugins` — tablica wtyczek do zastosowania

**Zwraca:** `KyseraTransaction<DB>` — transakcja świadoma wtyczek

**Przykład:**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**Uwaga:** Zazwyczaj nie jest to potrzebne — `executor.transaction()` automatycznie opakowuje transakcje.

### applyPlugins {#applyplugins}

Ręcznie stosuje wtyczki do konstruktora zapytań.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Parametry:**

- `qb` — instancja konstruktora zapytań
- `plugins` — tablica wtyczek do zastosowania
- `context` — kontekst zapytania (operacja, tabela, metadane)

**Zwraca:** Zmodyfikowany konstruktor zapytań

**Przykład:**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**Zastosowania:**

- Dynamiczne budowanie zapytań, w których automatyczne przechwytywanie nie działa
- Niestandardowe wzorce konstruktorów zapytań
- Testowanie zachowania wtyczek w izolacji

### validatePlugins {#validateplugins}

Waliduje wtyczki pod kątem konfliktów, zależności i zależności cyklicznych.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Parametry:**

- `plugins` — tablica wtyczek do walidacji

**Rzuca:** `PluginValidationError`, jeśli walidacja się nie powiedzie

**Przykład:**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**Sprawdzenia walidacyjne:**

1. **Zduplikowane nazwy** — każda wtyczka musi mieć unikalną nazwę
2. **Brakujące zależności** — wszystkie zależności muszą być zarejestrowane
3. **Konflikty** — konfliktujące wtyczki nie mogą być ładowane razem
4. **Zależności cykliczne** — graf zależności musi być acykliczny

**Typy błędów:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Wyznacza kolejność wykonywania wtyczek przy użyciu sortowania topologicznego z priorytetami.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Parametry:**

- `plugins` — tablica wtyczek do posortowania

**Zwraca:** Posortowana tablica wtyczek w kolejności wykonywania

**Przykład:**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**Algorytm sortowania:**

1. **Sortowanie topologiczne** — wtyczki z zależnościami uruchamiają się po swoich zależnościach
2. **Priorytet** — w obrębie tego samego poziomu wtyczki o wyższym priorytecie uruchamiają się jako pierwsze (domyślnie: 0)
3. **Rozstrzyganie remisów** — alfabetycznie według nazwy dla zachowania stabilności

**Wytyczne dotyczące priorytetów:**

- **1100**: Wtyczki schematu/kontekstu — ustanawiają kontekst przed uruchomieniem czegokolwiek innego
- **1000**: Wtyczki bezpieczeństwa (RLS) — muszą filtrować dane, zanim zobaczą je inne wtyczki
- **500**: Wtyczki filtrujące (soft-delete) — widoczność wierszy
- **100**: Wtyczki transformujące (timestamps) — modyfikacja wartości
- **50**: Wtyczki audytowe — rejestrowanie stanu końcowego
- **0**: Standardowe wtyczki (domyślnie)

### parseTableReference {#parsetablereference}

Parsuje ciąg wyrażenia tabeli dokładnie w taki sam sposób jak Kysely. Przydatne we własnych
wtyczkach i narzędziach wymagających wyodrębnienia bazowych nazw tabel z wyrażeń.

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**Przykłady:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Odzwierciedlając własną gramatykę Kysely (`parseAliasedTable`), separatorem aliasu jest
dosłowny ciąg **małymi literami** `' as '` — `'users AS u'` nie jest dzielone — a
separatorem schematu jest `.`.
## Typy {#types}

### Plugin {#plugin}

Interfejs wtyczki do rozszerzania funkcjonalności Kysera.

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**Opakowywanie błędów w interceptQuery:**

Jeśli hook `interceptQuery` wtyczki rzuci błąd, egzekutor opakowuje go w ogólny obiekt `Error` z informacjami kontekstowymi; oryginalny błąd jest zachowywany jako `error.cause`:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Dotyczy to zarówno automatycznego przechwytywania (przez proxy), jak i ręcznych wywołań `applyPlugins()`. Ze względu na to opakowywanie sprawdzenia `instanceof` względem własnej klasy błędu wtyczki muszą być wykonywane na `error.cause`, a nie na samym przechwyconym błędzie. (Błędy rzucone w `onInit` są opakowywane inaczej — w `PluginValidationError` typu `INITIALIZATION_FAILED`.)

**Hooki wtyczek:**

| Hook               | Kiedy wywoływany                              | Przypadek użycia                        |
| ------------------ | --------------------------------------------- | --------------------------------------- |
| `onInit`           | Raz podczas `createExecutor`                  | Konfiguracja, walidacja, sprawdzanie schematu |
| `onDestroy`        | Podczas czyszczenia (ręcznego lub zamykania)  | Zamykanie połączeń, zwalnianie zasobów  |
| `interceptQuery`   | Przed wykonaniem zapytania                    | Dodawanie klauzul WHERE, modyfikacja zapytań |
| `extendRepository` | Tworzenie repozytorium (tylko wzorzec Repository) | Dodawanie niestandardowych metod        |

**Przykład:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

Kontekst przekazywany do hooków `interceptQuery`.

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Kontekst schematu:**

Gdy używana jest metoda `executor.withSchema()`, właściwość `schema` zawiera bieżącą nazwę schematu. Pozwala to wtyczkom dostosować swoje zachowanie do kontekstu schematu:

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**Przykład:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Użycie metadanych:**

Obiekt `metadata` służy do dwóch celów: wtyczki mogą zapisywać wartości odczytywane przez inne wtyczki w łańcuchu, a kod aplikacji może wstępnie wypełniać go za pomocą `withPluginMetadata(executor, {...})`, aby zrezygnować z określonego zachowania wtyczki (np. `{ includeDeleted: true }` dla miękkiego usuwania).

:::note{title="Kontrakt bezpieczeństwa"}
Kanał metadanych jest dostępny dla każdego wywołującego posiadającego egzekutor, bez
żadnego kontekstu uwierzytelniania. Wtyczki mogą honorować przekazane przez niego *behawioralne* wyłączenia
(widoczność wierszy, szczegółowość, ...), ale NIE mogą honorować obejść zabezpieczeń —
`@kysera/rls` celowo całkowicie ignoruje ten kanał.
:::

Wtyczki mogą używać `context.metadata` do komunikacji:

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

Typ wrappera Kysely świadomego wtyczek.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Właściwości:**

- `__kysera` - Znacznik typu (zawsze `true`)
- `__plugins` - Zarejestrowane wtyczki w kolejności wykonywania
- `__rawDb` - Surowa instancja Kysely pomijająca interceptory
- `__schema` - Bieżący kontekst schematu (gdy użyto `withSchema()`)

**Przykład:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

Typ wrappera transakcji świadomego wtyczek.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Transakcje utworzone z `KyseraExecutor` automatycznie dziedziczą wtyczki:

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

Konfiguracja tworzenia egzekutora.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Przykład:**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

Błąd rzucany, gdy walidacja wtyczek zakończy się niepowodzeniem.

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**Przykład:**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

Bazowy interfejs dla obiektów podobnych do repozytoriów, które mogą być rozszerzane przez wtyczki.

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

Ten interfejs reprezentuje minimalny kontrakt, jaki obiekt podobny do repozytorium musi spełnić, aby mógł być rozszerzany przez wtyczki. Został zaprojektowany tak, aby działać zarówno ze wzorcem `@kysera/repository`, jak i z niestandardowymi implementacjami repozytoriów.

### isRepositoryLike {#isrepositorylike}

Strażnik typu (type guard) sprawdzający, czy obiekt jest obiektem podobnym do repozytorium.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Parametry:**

- `obj` - Obiekt do sprawdzenia

**Zwraca:** `true`, jeśli obiekt jest podobny do repozytorium, w przeciwnym razie `false`

**Przykład:**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## Przechwytywane metody {#intercepted-methods}

Egzekutor przechwytuje następujące metody Kysely w celu zastosowania wtyczek:

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

Mapowanie metod na operacje jest obsługiwane wewnętrznie:

| Metoda           | Operacja    |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**Przechwytywanie metod:**

| Metoda Kysely            | Typ operacji | Zastosowanie wtyczek |
| ------------------------ | ------------ | -------------------- |
| `selectFrom(table)`      | `'select'`   | ✅ Tak               |
| `insertInto(table)`      | `'insert'`   | ✅ Tak               |
| `updateTable(table)`     | `'update'`   | ✅ Tak               |
| `deleteFrom(table)`      | `'delete'`   | ✅ Tak               |
| `replaceInto(table)`     | `'replace'`  | ✅ Tak               |
| `mergeInto(table)`       | `'merge'`    | ✅ Tak               |
| Metody niewymienione powyżej | Nie dotyczy | ❌ Przepuszczane bez zmian (powiązane z obiektem docelowym) |

**Co to oznacza:**

- Tylko metody rozpoczynające zapytanie na tabeli wyzwalają przechwytywanie przez wtyczki
- Metody budujące zapytanie (`.where()`, `.select()`, `.join()` itd.) przechodzą bez zmian
- Metody wykonujące (`.execute()`, `.executeTakeFirst()`) przechodzą bez zmian
- Metody schematu (`.schema`, `.introspection`) przechodzą bez zmian
- Metody zwracające pochodne instancje (`withSchema()`, `transaction()`, `with()`, ...) są ponownie opakowywane, dzięki czemu przechwytywanie nigdy nie zostaje po cichu utracone — zobacz listę instancji pochodnych w sekcji [Szybki start](#quick-start)

**Przykład:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## Ograniczenia {#limitations}

Chociaż egzekutor zapewnia zaawansowane możliwości wtyczek, istnieje kilka ograniczeń, o których warto pamiętać:

### 1. Szablony zapytań SQL {#1-sql-template-strings-sql}

Surowe szablony zapytań SQL całkowicie omijają przechwytywanie przez wtyczki:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**Obejście:** Używaj metod konstruktora zapytań Kysely zamiast surowego SQL wszędzie tam, gdzie potrzebne są wtyczki.

### 2. CTE (Common Table Expressions) {#2-ctes-common-table-expressions}

Wyrażenia CTE używające `.with()` oraz `.withRecursive()` **są** przechwytywane. Egzekutor opakowuje wywołanie zwrotne tak, aby zapytania wewnątrz definicji CTE przechodziły przez proxy wtyczek, a wynik `.with()` również jest opakowany:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. Dynamiczne budowanie zapytań {#3-dynamic-query-building}

Zapytania budowane poza kontekstem egzekutora nie podlegają przechwytywaniu przez wtyczki:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**Obejście:** Zawsze rozpoczynaj zapytania od egzekutora, a nie od surowej instancji bazy danych.

### 4. Podzapytania {#4-subqueries}

Podzapytania utworzone za pomocą `.selectFrom()` wewnątrz wyrażeń nie wyzwalają przechwytywania:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**Obejście:** Używaj złączeń zamiast podzapytań lub ręcznie stosuj filtry wtyczek.

### 5. Introspekcja schematu {#5-schema-introspection}

Metody introspekcji schematu Kysely omijają wtyczki:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Uwaga:** Jest to oczekiwane zachowanie — introspekcja dotyczy wyłącznie metadanych i nie powinna być filtrowana.

## Wzorce użycia {#usage-patterns}

### Ze wzorcem Repository {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### Ze wzorcem DAL {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### Propagacja transakcji {#transaction-propagation}

Wtyczki automatycznie propagują się przez transakcje:

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### Omijanie wtyczek {#bypassing-plugins}

Użyj `getRawDb`, aby ominąć interceptory wtyczek:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

### Przykład niestandardowej wtyczki {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## Architektura {#architecture}

### Jak to działa {#how-it-works}

Egzekutor stosuje różne strategie w zależności od konfiguracji wtyczek:

**1. Ścieżka samych znaczników** (brak wtyczek lub żadna wtyczka nie ma `interceptQuery`):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

Instancja nigdy nie jest mutowana za pomocą `Object.assign` — Kysely korzysta z pól
`#private`, a mutowanie instancji wywołującego spowodowałoby wyciek znaczników
na ten obiekt. `__plugins` zawsze odzwierciedla przekazane wtyczki (mogą one nadal
dostarczać `extendRepository` lub hooki cyklu życia nawet bez interceptorów).

Nawet na tej ścieżce nie wszystko jest przekazywane bezpośrednio: interfejsy API instancji pochodnych
(`transaction()`, `connection()`, `withSchema()`, `with()`, ...) nadal zwracają
ponownie opakowane instancje, dzięki czemu znaczniki i wtyczki przetrwają derywację. Zwykłe
metody zapytań są wiązane z bazową instancją Kysely i przepuszczane bez zmian.

**2. Ścieżka proxy** (z interceptorami):

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### Przechwytywane metody {#intercepted-methods-1}

Następujące metody wyzwalają przechwytywanie przez wtyczki:

| Metoda               | Operacja    | Kontekst                          |
| -------------------- | ----------- | --------------------------------- |
| `selectFrom(table)`  | `'select'`  | Konstruktor zapytania dla SELECT  |
| `insertInto(table)`  | `'insert'`  | Konstruktor zapytania dla INSERT  |
| `updateTable(table)` | `'update'`  | Konstruktor zapytania dla UPDATE  |
| `deleteFrom(table)`  | `'delete'`  | Konstruktor zapytania dla DELETE  |
| `replaceInto(table)` | `'replace'` | Konstruktor zapytania dla REPLACE |
| `mergeInto(table)`   | `'merge'`   | Konstruktor zapytania dla MERGE   |

Metody niewymienione powyżej przechodzą bez przechwytywania (powiązane z obiektem docelowym); metody instancji pochodnych (`withSchema()`, `transaction()`, `with()`, ...) zwracają ponownie opakowane instancje, dzięki czemu wtyczki nigdy nie zostają po cichu utracone.

:::note{title="Przechwytywanie wewnątrz wyrażeń CTE"}
W `with()` oraz `withRecursive()` funkcja zwrotna otrzymuje kreator zapytań świadomy wtyczek. Odczyt fizycznej tabeli, taki jak `qb.selectFrom('users')` wewnątrz tej funkcji zwrotnej, uruchamia interceptory zapytań. Kolejny niekwalifikowany odczyt nazwy CTE pomija je, więc egzekutor nigdy nie dodaje dodatkowego filtra do wyniku CTE.

Fizyczna tabela kwalifikowana nazwą schematu lub cel operacji zapisu nadal podlega przechwytywaniu, nawet jeśli istnieje CTE o tej samej nazwie. Wstępnie zbudowane wyrażenie przekazane bezpośrednio do `with()` zachowuje reguły konstruktora, który je utworzył. Zbuduj je przez egzekutor, aby zastosować filtry Kysera.
:::

### Cykl życia wtyczek {#plugin-lifecycle}

1. **Walidacja** - `validatePlugins()` sprawdza konflikty, zależności i zależności cykliczne
2. **Kolejność** - `resolvePluginOrder()` wykonuje sortowanie topologiczne z uwzględnieniem priorytetu
3. **Inicjalizacja** - metoda `onInit()` każdej wtyczki jest wywoływana po kolei (asynchronicznie)
4. **Filtrowanie** - tylko wtyczki z `interceptQuery` są buforowane jako interceptory
5. **Wykonanie** - interceptory są stosowane przy każdym wywołaniu przechwytywanej metody

### Obsługa transakcji {#transaction-handling}

Transakcje automatycznie dziedziczą wtyczki:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

Ręczne opakowywanie jest również obsługiwane za pomocą `wrapTransaction(trx, plugins)`.

Zauważ, że opakowane konstruktory transakcji i połączeń są strukturalnie
kompatybilne z konstruktorami Kysely, ale **nie** są ich instancjami w rozumieniu `instanceof`; gdy jakaś
biblioteka wymaga natywnych klas, wyjściem awaryjnym jest `__rawDb`. Ich
typy są eksportowane jako `WrappedTransactionBuilder<DB>` (z
`executor.transaction()`, z metodami `setAccessMode` / `setIsolationLevel` /
`execute`) oraz `WrappedControlledTransactionBuilder<DB>` (z
`executor.startTransaction()`) do użycia we własnych sygnaturach.

## Wydajność {#performance}

### Szybkie ścieżki o zerowym narzucie {#zero-overhead-fast-paths}

Egzekutor wykorzystuje wiele strategii optymalizacji:

1. **Brak wtyczek / brak interceptorów:** Zwraca Proxy zawierające wyłącznie znaczniki (niemal zerowy narzut)
2. **Z interceptorami:** Używa zoptymalizowanego Proxy z:
   - Buforowaniem metod (unikanie wielokrotnych wywołań `.bind()`)
   - Wyszukiwaniem opartym na zbiorach `Set` (O(1) zamiast O(n))
   - Buforowanymi przechwytywanymi metodami
   - Buforowanym wrapperem transakcji

### Testy wydajnościowe {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Wtyczka Schema {#schema-plugin}

Pakiet executor zawiera wbudowaną wtyczkę Schema do ujednoliconego zarządzania schematami we wszystkich zapytaniach.

### schemaPlugin {#schemaplugin}

Tworzy wtyczkę do zarządzania schematami z obsługą walidacji i rozpoznawania schematów.

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### Przykłady użycia {#usage-examples}

**Podstawowe użycie z domyślnym schematem:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Tylko walidacja i metadane — bez przepisywania zapytań"}
`schemaPlugin` **nie** przepisuje zapytań na inny schemat. Jego metoda `interceptQuery` jedynie waliduje schemat (względem `allowedSchemas`) i zapisuje rozpoznany schemat w `context.metadata.__resolvedSchema` na potrzeby kolejnych wtyczek w łańcuchu. Aby faktycznie kierować zapytania do wybranego schematu, użyj `executor.withSchema('...')` — tak jak w poniższym przykładzie multi-tenant.
:::

**Z listą dozwolonych schematów (whitelist):**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**Architektura multi-tenant z listą dozwolonych schematów:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**Dynamiczne rozpoznawanie schematu (metadane na poziomie zapytania):**

Użyj `resolveSchema`, aby wyznaczać *rozpoznany schemat* osobno dla każdego zapytania — na potrzeby walidacji oraz kolejnych wtyczek. Nie zmienia to schematu, na którym wykonywany jest SQL:

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

Rozpoznana wartość jest walidowana względem `allowedSchemas` (rzucając wyjątek lub przechodząc do wartości zapasowej zgodnie z `strictValidation`) i zapisywana w `context.metadata.__resolvedSchema`, skąd wtyczki bezpieczeństwa lub filtrujące mogą ją odczytać za pomocą `getResolvedSchema()`. Aby faktycznie kierować zapytania do schematu, połącz to z `executor.withSchema()`.

**Z walidacją schematu:**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

Funkcja pomocnicza do pobierania rozpoznanego schematu z metadanych kontekstu zapytania.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Używana przez inne wtyczki do uzyskiwania dostępu do rozpoznanego schematu:

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

Błąd rzucany, gdy walidacja schematu zakończy się niepowodzeniem.

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**Przykład:**

Gdy błąd zostanie rzucony z `interceptQuery`, executor opakowuje go w ogólny `Error`, a oryginalny błąd jest dostępny jako `error.cause` (zobacz [Opakowywanie błędów w interceptQuery](#plugin)) — dlatego sprawdzaj `error.cause`:

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

Podczas wywołania `createExecutor()` (tj. gdy błąd zostanie rzucony z `onInit`, np. z powodu nieprawidłowego `defaultSchema`), błąd jest zamiast tego zgłaszany jako `PluginValidationError` typu `INITIALIZATION_FAILED`.

### Szczegóły wtyczki {#plugin-details}

- **Nazwa:** `@kysera/schema`
- **Wersja:** `1.0.0`
- **Priorytet:** `1100` (poziom CONTEXT — celowo powyżej poziomu SECURITY/RLS o priorytecie 1000)

Priorytet na poziomie CONTEXT gwarantuje, że kontekst schematu zostanie rozpoznany przed przetworzeniem zapytania przez wtyczki bezpieczeństwa, takie jak RLS (priorytet 1000), oraz wtyczki filtrujące, takie jak soft-delete (priorytet 500), dzięki czemu mogą one odczytać `metadata.__resolvedSchema`.

## Zobacz także {#see-also}

- [Repository API](/pl/docs/api/repository) - Dokumentacja wzorca Repository
- [DAL API](/pl/docs/api/dal) - Dokumentacja funkcyjnej warstwy dostępu do danych (DAL)
- [Przegląd wtyczek](/pl/docs/plugins/overview) - Omówienie systemu wtyczek
- [Przewodnik tworzenia wtyczek](/pl/docs/plugins/authoring-guide) - Tworzenie własnych wtyczek
- [Wtyczka Soft Delete](/pl/docs/api/soft-delete) - Funkcjonalność miękkiego usuwania (soft delete)
- [Wtyczka RLS](/pl/docs/api/rls) - Zabezpieczenia na poziomie wierszy (Row-Level Security)
