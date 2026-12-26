---
title: "Przewodnik migracji v0.7 → v0.8"
description: "Aktualizacja Kysera z wersji v0.7 do v0.8"
slug: "/pl/docs/guides/migration-v08"
locale: "pl"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Przewodnik migracji: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Ten przewodnik opisuje migrację z Kysera v0.7 do v0.8, która jest **głównym wydaniem porządkowym** usuwającym przestarzałe API oraz ujednolicającym konwencje nazewnictwa w całym kodzie.

## Przegląd {#overview}

**Wersja 0.8** to wydanie wprowadzające zmiany powodujące niezgodność, skupiające się na:

- **Bezpiecznym domyślnie RLS** – `requireContext` ma teraz domyślnie wartość `true` dla zwiększenia bezpieczeństwa
- **Usunięciu przestarzałych API** – wszystkie przestarzałe opcje i aliasy typów z v0.7 zostały usunięte
- **Ujednoliconym nazewnictwie** – spójnym używaniu typu `Dialect` we wszystkich pakietach
- **Czystszym interfejsie API** – uproszczonych importach i mniejszej liczbie starszych eksportów

:::warning{title="Zmiany powodujące niezgodność"}
Wersja v0.8 usuwa wszystkie przestarzałe API z v0.7. Jeśli nie zmigrowałeś jeszcze kodu z przestarzałych API, **najpierw zapoznaj się z przewodnikiem migracji v0.7**, a następnie postępuj zgodnie z tym przewodnikiem, aby dokończyć aktualizację do v0.8.
:::

## Co się zmieniło w v0.8 {#whats-changed-in-v08}

### 1. Kodowanie kursorów ładuje teraz kryptografię z opóźnieniem (lazy-loading) {#1-cursor-encoding-now-lazy-loads-crypto}

Kodowanie kursorów wewnątrz `paginateCursor` oraz `paginateCursorSimple` ładuje teraz mechanizm zabezpieczania kursorów z opóźnieniem, dzięki czemu moduł `node:crypto` jest wczytywany dopiero wtedy, gdy podpisywanie lub szyfrowanie kursorów jest faktycznie używane. Zachowuje to kompatybilność między środowiskami uruchomieniowymi (Node.js, Bun, Deno) dla użytkowników, którzy nie potrzebują podpisanych kursorów.

W miejscach wywołań nie są wymagane żadne zmiany: obie funkcje stronicowania były już asynchroniczne, a kursory pozostają nieprzezroczystymi ciągami znaków przepływającymi przez `pagination.nextCursor` oraz opcję `cursor`. (`encodeCursor`/`decodeCursor` to wewnętrzne funkcje pomocnicze — nigdy nie były publicznymi eksportami pakietu `@kysera/core`.)

### 2. Kryptografia kursorów dostępna jako eksport podścieżki {#2-cursor-crypto-available-as-subpath-export}

Funkcje podpisywania i szyfrowania kursorów są teraz dostępne przez dedykowany eksport podścieżki, aby uniknąć dołączania `node:crypto` dla użytkowników, którzy tego nie potrzebują:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

Typ `CursorSecurityOptions` jest nadal reeksportowany z głównego punktu wejścia `@kysera/core`.

### 3. Wtyczka RLS: `requireContext` ma teraz domyślnie wartość `true` {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Wpływ:** Jest to ulepszenie bezpieczeństwa.

Wtyczka RLS wymusza teraz domyślnie kontekst w celu zwiększenia bezpieczeństwa. Wcześniej zapytania bez kontekstu RLS wykonywały się bez filtrowania, co mogło prowadzić do przypadkowych wycieków danych w aplikacjach wielodostępnych (multi-tenant).

**Wpływ:** Jeśli Twoja aplikacja zawiera ścieżki kodu wykonywane bez kontekstu RLS (np. zadania w tle, operacje systemowe), musisz:
- Opakować je w `rlsContext.asSystemAsync()` (zalecane)
- Lub jawnie ustawić `requireContext: false` w opcjach wtyczki

### 4. Wtyczka RLS: usunięto opcję `skipTables` {#4-rls-plugin-skiptables-option-removed}

Przestarzała opcja `skipTables` we wtyczce RLS została całkowicie usunięta. Opcja ta została oznaczona jako przestarzała w wersji v0.7.x na rzecz bardziej opisowej opcji `excludeTables`.

**Wpływ:** Jeśli nadal używasz `skipTables`, Twój kod przestanie działać w wersji v0.8.

### 5. Usunięto alias typu `DatabaseDialect` {#5-databasedialect-type-alias-removed}

Alias typu `DatabaseDialect` został usunięty z wielu pakietów:
- `@kysera/dialects`
- `@kysera/testing`
- Innych pakietów, które go reeksportowały

**Wpływ:** Jeśli importujesz `DatabaseDialect` zamiast `Dialect`, TypeScript zgłosi błędy.

### 6. Czystsze eksporty pakietów {#6-cleaner-package-exports}

Wersja v0.8 usuwa starsze reeksporty i ujednolica publiczną powierzchnię API we wszystkich pakietach.

**Wpływ:** Niektóre nieudokumentowane lub wewnętrzne importy mogą przestać działać.

## Zmiany powodujące niezgodność {#breaking-changes}

:::danger{title="Wymagane działanie"}
Wszystkie przestarzałe API z wersji v0.7 zostały usunięte. Musisz zaktualizować swój kod przed aktualizacją do v0.8.
:::

### 3. Wtyczka RLS: `requireContext` ma teraz domyślnie wartość `true` {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Co się zmieniło:**
Opcja `requireContext` przyjmuje teraz domyślnie wartość `true` zamiast `false`. Jest to ulepszenie bezpieczeństwa zapobiegające przypadkowym wyciekom danych.

**Przed (v0.7.x – pobłażliwa wartość domyślna):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Po (v0.8.0 – bezpieczna wartość domyślna):**
```typescript
const postRepo = orm.createRepository(createPostRepository)

// Option 1: Always run within RLS context (recommended)
await rlsContext.runAsync(userContext, async () => {
  await postRepo.findAll() // ✅ Properly filtered
})

// Option 2: Use system context for privileged operations
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // ✅ Explicit bypass
})

// Option 3: Opt out of secure defaults (not recommended)
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,       // Restore old behavior
    allowUnfilteredQueries: true // Allow unfiltered access
  })
])
```

**Kroki migracji:**
1. Zidentyfikuj ścieżki kodu, które nie ustawiają kontekstu RLS (zadania w tle, zadania cron, operacje systemowe)
2. Opakuj je w `rlsContext.asSystemAsync()`, aby jawnie przyznać dostęp uprzywilejowany
3. Lub ustaw `requireContext: false`, jeśli potrzebujesz poprzedniego zachowania (niezalecane)

### 4. Wtyczka RLS: usunięto `skipTables` {#4-rls-plugin-skiptables-removed}

**Co się zmieniło:**
Opcja `skipTables` nie jest już dostępna w konfiguracji wtyczki RLS.

**Przed (v0.7.x z ostrzeżeniem o wycofaniu):**
<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'audit_trail']  // ❌ Removed in v0.8
  })
])
```

**Po (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Kroki migracji:**
1. Znajdź wszystkie wystąpienia `skipTables` w swojej bazie kodu
2. Zmień nazwę na `excludeTables` (funkcjonalność jest identyczna)
3. Nie są potrzebne żadne inne zmiany — opcje działają w ten sam sposób

**Wzorzec wyszukiwania:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Usunięto alias typu `DatabaseDialect` {#5-databasedialect-type-alias-removed-1}

**Co się zmieniło:**
Alias typu `DatabaseDialect` został usunięty. Zamiast niego używaj `Dialect` z pakietu `@kysera/core`.

**Przed (v0.7.x z informacją o wycofaniu):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Po (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { Dialect } from '@kysera/core'  // ✅ Use this instead

// Or use the re-exported version for convenience
import { Dialect } from '@kysera/dialects'  // ✅ Re-exported from @kysera/core
import { Dialect } from '@kysera/testing'   // ✅ Re-exported from @kysera/core

function query(dialect: Dialect) {
  // ...
}
```

**Kroki migracji:**
1. Znajdź wszystkie importy `DatabaseDialect`
2. Zamień je na `Dialect` z tego samego pakietu (teraz reeksportowany z `@kysera/core`)
3. Lub importuj bezpośrednio z `@kysera/core`, jeśli wolisz

**Wzorzec migracji TypeScript:**
```typescript
// Use TypeScript's rename feature in VS Code:
// 1. Place cursor on "DatabaseDialect"
// 2. Press F2 (Rename Symbol)
// 3. Type "Dialect"
// 4. Press Enter

// Or use find-and-replace:
// Find:    import { DatabaseDialect } from
// Replace: import { Dialect } from
```

**Wzorzec wyszukiwania:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Kroki migracji {#migration-steps}

### Krok 1: Przejrzyj elementy wycofane w v0.7 {#step-1-review-v07-deprecations}

Przed aktualizacją do v0.8 upewnij się, że zmigrowałeś kod ze wszystkich elementów wycofanych w v0.7:

**Sprawdź występowanie przestarzałych API:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Jeśli znajdziesz jakiekolwiek wystąpienia, wykonaj kroki migracji z sekcji **Zmiany powodujące niezgodność** powyżej.

### Krok 2: Zaktualizuj zależności {#step-2-update-dependencies}

Zaktualizuj wszystkie pakiety Kysera do wersji v0.8.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5
```

**Zależności równorzędne (peer dependencies):**
Upewnij się, że zależności równorzędne są aktualne:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Krok 3: Zaktualizuj konfigurację wtyczki RLS {#step-3-update-rls-plugin-configuration}

Zamień wszystkie opcje `skipTables` na `excludeTables`:

**Przed (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'migrations', 'audit_trail']  // ❌ Old option
  })
])
```

**Po (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'migrations', 'audit_trail']  // ✅ New option
  })
])
```

**Automatyczna migracja:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Krok 4: Zaktualizuj importy typów {#step-4-update-type-imports}

Zamień `DatabaseDialect` na `Dialect`:

**Przed (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'
import type { DatabaseDialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: DatabaseDialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Po (v0.8.0):**
```typescript
import { Dialect } from '@kysera/dialects'
import type { Dialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Lub zaimportuj bezpośrednio z @kysera/core:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Automatyczna migracja:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Krok 5: Uruchom sprawdzanie typów {#step-5-run-type-checking}

Po zaktualizowaniu importów i opcji sprawdź, czy nie ma błędów typów:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Częste błędy typów:**

1. **Brakujące excludeTables:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Rozwiązanie:** Zamień `skipTables` na `excludeTables`

2. **Nieznany typ DatabaseDialect:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Rozwiązanie:** Zaimportuj `Dialect` zamiast tego

### Krok 6: Zaktualizuj testy {#step-6-update-tests}

Jeśli Twoje testy odwołują się do przestarzałych API, zaktualizuj je:

**Przed (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { DatabaseDialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: DatabaseDialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        skipTables: ['system_logs']  // ❌ Old option
      })
    ])

    // Test code...
  })
})
```

**Po (v0.8.0):**
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { Dialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: Dialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        excludeTables: ['system_logs']  // ✅ New option
      })
    ])

    // Test code...
  })
})
```

### Krok 7: Uruchom pełny zestaw testów {#step-7-run-full-test-suite}

Sprawdź, czy wszystkie testy przechodzą na wersji v0.8:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Krok 8: Zaktualizuj dokumentację (jeśli dotyczy) {#step-8-update-documentation-if-applicable}

Jeśli utrzymujesz wewnętrzną dokumentację lub przykłady kodu:

1. Zaktualizuj wszystkie odniesienia `skipTables` → `excludeTables`
2. Zaktualizuj wszystkie odniesienia `DatabaseDialect` → `Dialect`
3. Zaktualizuj numery wersji w przykładach na v0.8.x

## Pełny przykład migracji {#complete-migration-example}

Oto pełny przykład pokazujący wszystkie zmiany razem:

**Przed (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { DatabaseDialect } from '@kysera/dialects'  // ❌ Old type
import type { RLSSchema } from '@kysera/rls'

const dialect: DatabaseDialect = 'postgres'  // ❌ Old type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      skipTables: ['migrations', 'system_logs']  // ❌ Old option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

**Po (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Dialect } from '@kysera/dialects'  // ✅ New type
import type { RLSSchema } from '@kysera/rls'

const dialect: Dialect = 'postgres'  // ✅ New type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      excludeTables: ['migrations', 'system_logs']  // ✅ New option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

## Podsumowanie zmian powodujących niezgodność {#breaking-changes-summary}

Oto pełna lista zmian powodujących niezgodność w wersji v0.8.0:

### @kysera/core {#kyseracore}

| Zmiana                             | Poprzednie zachowanie        | Nowe zachowanie                                     |
| ---------------------------------- | ---------------------------- | --------------------------------------------------- |
| Wewnętrzne kodowanie kursorów      | Kryptografia ładowana od razu | Kryptografia ładowana z opóźnieniem (bez zmian publicznego API) |
| Podścieżka kryptografii kursorów   | Niedostępna                  | Dostępna przez `@kysera/core/cursor-crypto`         |

### @kysera/rls {#kyserarls}

| Zmiana                           | Poprzednie zachowanie      | Nowe zachowanie                                   |
| -------------------------------- | -------------------------- | ------------------------------------------------- |
| Domyślne `requireContext`        | `false` (pobłażliwe)       | `true` (bezpieczne domyślnie)                     |
| Opcja `skipTables`               | Przestarzała, ale dostępna | **Usunięta** – użyj `excludeTables`               |

### Aliasy typów {#type-aliases}

| Usunięty typ        | Zamiennik | Pakiet               |
| ------------------- | --------- | -------------------- |
| `DatabaseDialect`   | `Dialect` | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect` | `@kysera/testing`    |

**Uwaga:** Typ `Dialect` jest eksportowany z `@kysera/core` i reeksportowany przez `@kysera/dialects` oraz `@kysera/testing` dla wygody.

## Rozwiązywanie problemów {#troubleshooting}

### Problem: „RLSContextError: RLS context required” {#issue-rlscontexterror-rls-context-required}

**Pełny błąd:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Przyczyna:** Wykonywanie zapytań bez kontekstu RLS po aktualizacji do v0.8.0 (która domyślnie ustawia `requireContext: true`).

**Rozwiązania:**

```typescript
const postRepo = orm.createRepository(createPostRepository)

// Solution 1: Wrap in RLS context (for user operations)
await rlsContext.runAsync(
  { auth: { userId: user.id, tenantId: user.tenantId, roles: user.roles }, timestamp: new Date() },
  async () => {
    await postRepo.findAll()
  }
)

// Solution 2: Use system context (for background jobs)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll()
})

// Solution 3: Opt out of secure defaults (not recommended)
rlsPlugin({
  schema: rlsSchema,
  requireContext: false,
  allowUnfilteredQueries: true
})
```

### Problem: „Property 'skipTables' does not exist” {#issue-property-skiptables-does-not-exist}

**Pełny błąd:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Przyczyna:** Użycie usuniętej opcji `skipTables`.

**Rozwiązanie:** Zamień na `excludeTables`:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Problem: „Cannot find name 'DatabaseDialect'” {#issue-cannot-find-name-databasedialect}

**Pełny błąd:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Przyczyna:** Importowanie usuniętego typu `DatabaseDialect`.

**Rozwiązanie:** Zaimportuj zamiast niego `Dialect`:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Problem: Błąd budowania po aktualizacji {#issue-build-fails-after-upgrade}

**Przyczyna:** Nieaktualne definicje typów lub buforowane artefakty budowania.

**Rozwiązanie:** Wyczyść pamięć podręczną i przebuduj projekt:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```

### Problem: Testy kończą się niepowodzeniem po migracji {#issue-tests-fail-after-migration}

**Przyczyna:** Narzędzia testowe lub mocki używają przestarzałych API.

**Rozwiązanie:** Wyszukaj przestarzałe API w plikach testowych:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Następnie zaktualizuj kod zgodnie z powyższymi krokami migracji.

### Problem: Zewnętrzne wtyczki nie działają {#issue-third-party-plugins-dont-work}

**Przyczyna:** Zewnętrzne wtyczki mogą nadal używać przestarzałych API.

**Rozwiązanie:**
1. Sprawdź, czy wtyczka ma wersję kompatybilną z v0.8
2. Skontaktuj się z autorem wtyczki w sprawie aktualizacji do v0.8
3. Jeśli wtyczka nie jest już utrzymywana, rozważ utworzenie forka i jej aktualizację

**Tymczasowe obejście:**
Pozostań przy wersji v0.7.x do czasu aktualizacji wtyczek lub zmigruj do oficjalnych wtyczek Kysera.
## Lista kontrolna migracji {#migration-checklist}

Użyj tej listy kontrolnej, aby upewnić się, że migracja została w pełni ukończona:

- [ ] **Zaktualizuj package.json** - Wszystkie pakiety Kysera do wersji ^0.8.0
- [ ] **Obsłuż kontekst RLS** - Upewnij się, że wszystkie zapytania działają wewnątrz `rlsContext.runAsync()` lub użyj `asSystemAsync()` dla operacji systemowych
- [ ] **Zastąp skipTables** - Wszystkie wystąpienia zastąpione przez `excludeTables`
- [ ] **Zastąp DatabaseDialect** - Wszystkie wystąpienia zastąpione przez `Dialect`
- [ ] **Zaktualizuj importy** - Importuj `Dialect` z właściwego pakietu
- [ ] **Uruchom typecheck** - Brak błędów TypeScript
- [ ] **Zaktualizuj testy** - Wszystkie pliki testowe zmigrowane (sprawdź występowanie RLSContextError w testach)
- [ ] **Uruchom zestaw testów** - Wszystkie testy przechodzą
- [ ] **Zaktualizuj dokumentację** - Wewnętrzna dokumentacja zaktualizowana (jeśli dotyczy)
- [ ] **Przejrzyj dziennik zmian** - Sprawdź zmiany specyficzne dla poszczególnych pakietów

## Automatyczny skrypt migracji {#automated-migration-script}

Użyj tego skryptu bash, aby zautomatyzować większość migracji:

```bash
#!/bin/bash

# kysera-v08-migrate.sh - Automated migration to v0.8.0

echo "🔄 Migrating to Kysera v0.8.0..."

# 1. Replace skipTables with excludeTables
echo "📝 Replacing skipTables with excludeTables..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +

# 2. Replace DatabaseDialect with Dialect
echo "📝 Replacing DatabaseDialect with Dialect..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +

# 3. Update package.json
echo "📦 Updating dependencies..."
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5

# 4. Clear cache and rebuild
echo "🧹 Clearing cache..."
turbo daemon clean
rm -rf node_modules/.cache

# 5. Run type checking
echo "🔍 Running type check..."
pnpm typecheck

# 6. Run tests
echo "🧪 Running tests..."
pnpm test

echo "✅ Migration complete!"
echo ""
echo "⚠️  Please review the changes and verify all tests pass."
echo "📚 See migration guide: https://kysera.dev/docs/guides/migration-v08"
```

**Użycie:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Uwaga:** Zawsze przejrzyj automatyczne zmiany przed wykonaniem commita!

## Następne kroki {#next-steps}

Po pomyślnej migracji do wersji v0.8:

1. **Przejrzyj dziennik zmian:** [Informacje o wydaniu v0.8.0](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **Zaktualizuj CI/CD:** Upewnij się, że potoki wdrożeniowe używają wersji v0.8.x
3. **Monitoruj pod kątem problemów:** Obserwuj przypadki brzegowe na produkcji
4. **Zaplanuj kolejną aktualizację:** Wersja v0.9 jest już dostępna — zobacz [Przewodnik migracji v0.8 → v0.9](/pl/docs/guides/migration-v09)

## Uzyskiwanie pomocy {#getting-help}

Jeśli napotkasz problemy podczas migracji:

- **Dokumentacja:** Sprawdź [Dokumentację API](/pl/docs/api/overview)
- **GitHub Issues:** [Zgłoś błąd lub zadaj pytanie](https://github.com/kysera-dev/kysera/issues)

## Zobacz także {#see-also}

- [Przewodnik migracji v0.6 → v0.7](/pl/docs/guides/migration-v07) - Poprzedni przewodnik migracji
- [Wtyczka RLS](/pl/docs/plugins/rls) - Dokumentacja zabezpieczeń na poziomie wierszy (Row-Level Security)
- [API dialektów](/pl/docs/api/dialects) - Obsługa dialektów baz danych
- [Przewodnik po testowaniu](/pl/docs/guides/testing) - Najlepsze praktyki testowania
- [Najlepsze praktyki](/pl/docs/guides/best-practices) - Wzorce produkcyjne
- [Dziennik zmian](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - Pełny dziennik zmian
