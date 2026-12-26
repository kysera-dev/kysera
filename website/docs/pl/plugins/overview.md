---
title: "Przegląd wtyczek"
description: "Przegląd systemu wtyczek w Kysera"
slug: "/pl/docs/plugins/overview"
locale: "pl"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# System wtyczek {#plugin-system}

System wtyczek Kysera pozwala rozszerzać funkcjonalność repozytoriów bez modyfikowania kodu rdzenia. Wszystkie wtyczki działają za pośrednictwem ujednoliconej warstwy wykonania (Unified Execution Layer) pakietu **@kysera/executor**, zapewniając spójne zachowanie zarówno dla wzorca Repository, jak i DAL.

## Dostępne wtyczki {#available-plugins}

| Wtyczka                                     | Pakiet                | Opis                                             |
| ------------------------------------------- | --------------------- | ------------------------------------------------ |
| [Soft Delete](/pl/docs/plugins/soft-delete) | `@kysera/soft-delete` | Oznaczanie rekordów jako usuniętych bez usuwania |
| [Audit](/pl/docs/plugins/audit)             | `@kysera/audit`       | Śledzenie wszystkich zmian w bazie z historią    |
| [Timestamps](/pl/docs/plugins/timestamps)   | `@kysera/timestamps`  | Automatyczne created_at/updated_at               |
| [RLS](/pl/docs/plugins/rls)                 | `@kysera/rls`         | Zabezpieczenia na poziomie wierszy dla multi-tenant |

## Korzystanie z wtyczek {#using-plugins}

### Podstawowa konfiguracja ze wzorcem Repository {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### Podstawowa konfiguracja ze wzorcem DAL {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## Architektura wtyczek {#plugin-architecture}

System wtyczek Kysera bazuje na **@kysera/executor**, który dostarcza ujednoliconą warstwę wykonania dla wzorców Repository oraz DAL. Wtyczki są walidowane, sortowane według zależności i priorytetów oraz mogą rozszerzać funkcjonalność na kilka sposobów:

### 1. Przechwytywanie zapytań {#1-query-interception}

Modyfikuje konstruktory zapytań przed wykonaniem. Działa **zarówno we wzorcu Repository, jak i DAL**:

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**Przechwytywane operacje:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Rozszerzanie repozytorium (tylko Repository) {#2-repository-extension-repository-only}

Dodaje nowe metody do repozytoriów:

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### Cykl życia wtyczki {#plugin-lifecycle}

Wtyczki przechodzą pełny cykl życia zarządzany przez executor:

1. **Walidacja**: wtyczki są sprawdzane pod kątem zależności, konfliktów oraz odwołań cyklicznych
2. **Kolejność**: kolejność wtyczek jest wyznaczana za pomocą sortowania topologicznego z uwzględnieniem priorytetów
3. **Inicjalizacja**: `onInit()` wywołuje się po kolei dla każdej wtyczki
4. **Wykonanie**: stosowane są przechwytywanie zapytań i rozszerzenia repozytoriów
5. **Czyszczenie**: `onDestroy()` wywołuje się przy niszczeniu executora (jeśli zostało zaimplementowane)

### Jak to działa {#how-it-works}

1. **createORM** lub **createExecutor** waliduje i inicjalizuje wtyczki
2. **Executor** opakowuje Kysely obiektem Proxy, który przechwytuje metody budujące zapytania
3. **Przechwytywanie zapytań** obejmuje: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Rozszerzenia repozytoriów** dodają metody przez `extendRepository()`
5. **Opakowywanie transakcji** zachowuje działanie wtyczek wewnątrz transakcji
6. **Czyszczenie** odbywa się poprzez `onDestroy()` podczas niszczenia executora

**Przechwytywane metody:**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## Interfejs wtyczki {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="Tabele z aliasami"}
Podczas dodawania warunków na kolumnach w `interceptQuery`, kwalifikuj je za pomocą `context.alias ?? context.table` — po nadaniu aliasu tabeli SQL udostępnia jako nazwę korelacji wyłącznie ten alias.
:::

## Kolejność wtyczek {#plugin-order}

Kolejność wtyczek jest wyznaczana przez algorytm `resolvePluginOrder`:

1. **Sortowanie topologiczne**: wtyczki z zależnościami MUSZĄ uruchamiać się po swoich zależnościach
2. **Priorytet**: na tym samym poziomie wyższe `priority` uruchamia się jako pierwsze (domyślnie: 0)
3. **Rozstrzyganie remisów**: alfabetycznie po nazwie dla zachowania stabilności

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="Wytyczne dotyczące priorytetów"}

- **1100**: Wtyczki kontekstu (routing schematów, zakresowanie żądań) — uruchamiane przed bezpieczeństwem, aby wtyczki bezpieczeństwa mogły odczytać rozwiązany kontekst; wbudowana `schemaPlugin` z `@kysera/executor` działa właśnie tutaj
- **1000**: Wtyczki bezpieczeństwa (RLS) — muszą egzekwować polityki dostępu przed wszystkim innym
- **500**: Wtyczki filtrujące (soft-delete) — filtrują rekordy po warstwie bezpieczeństwa
- **100**: Wtyczki transformujące (timestamps) — modyfikują dane
- **50**: Wtyczki audytu — rejestrują ostateczny stan po wszystkich transformacjach
- **0**: Domyślny priorytet
- **-100**: Wtyczki debugujące — logowanie, profilowanie (uruchamiane na końcu)

Te poziomy są eksportowane jako `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) z `@kysera/core`.
:::

## Walidacja wtyczek {#plugin-validation}

Pakiet **@kysera/executor** waliduje wtyczki podczas inicjalizacji, aby zagwarantować poprawność:

**Sprawdzenia walidacji:**

- ✅ Brak duplikatów nazw wtyczek
- ✅ Obecność wszystkich zależności
- ✅ Brak zależności cyklicznych (wykrywane przez DFS)
- ✅ Brak kolidujących ze sobą wtyczek

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**Walidacja odbywa się automatycznie:**

- Podczas wywołania `createORM(db, plugins)` (przez `createExecutor`)
- Podczas bezpośredniego wywołania `createExecutor(db, plugins)`

Jeśli `onInit()` wtyczki rzuci wyjątek podczas tworzenia executora, błąd ujawnia się jako `PluginValidationError` z typem `'INITIALIZATION_FAILED'`.

## Tworzenie własnych wtyczek {#creating-custom-plugins}

Szczegółowe instrukcje tworzenia własnych wtyczek znajdziesz w [Przewodniku tworzenia wtyczek](/pl/docs/plugins/authoring-guide).

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
