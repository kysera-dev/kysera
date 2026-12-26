---
title: "Migrationsleitfaden v0.7 → v0.8"
description: "Upgrade von Kysera v0.7 auf v0.8"
slug: "/de/docs/guides/migration-v08"
locale: "de"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Migrationsleitfaden: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Dieser Leitfaden beschreibt die Migration von Kysera v0.7 auf v0.8, ein **umfangreiches Bereinigungs-Release**, das veraltete APIs entfernt und Namenskonventionen in der gesamten Codebasis vereinheitlicht.

## Überblick {#overview}

**Version 0.8** ist ein Release mit inkompatiblen Änderungen (Breaking Changes), das sich auf folgende Punkte konzentriert:

- **Standardmäßig sicheres RLS (Secure-by-Default)** – `requireContext` hat für höhere Sicherheit nun den Standardwert `true`
- **Entfernung veralteter APIs** – Alle als veraltet markierten Optionen und Typaliase aus v0.7 wurden entfernt
- **Vereinheitlichte Benennung** – Konsistente Verwendung des Typs `Dialect` in allen Paketen
- **Aufgeräumte API-Oberfläche** – Vereinfachte Importe und weniger Legacy-Exporte

:::warning{title="Inkompatible Änderungen"}
v0.8 entfernt alle veralteten APIs aus v0.7. Falls Sie noch nicht von diesen veralteten APIs migriert haben, **lesen Sie zuerst den Migrationsleitfaden für v0.7** und folgen Sie anschließend diesem Leitfaden, um das Upgrade auf v0.8 abzuschließen.
:::

## Neuerungen und Änderungen in v0.8 {#whats-changed-in-v08}

### 1. Cursor-Kodierung lädt Crypto jetzt per Lazy Loading {#1-cursor-encoding-now-lazy-loads-crypto}

Die Cursor-Kodierung in `paginateCursor` und `paginateCursorSimple` lädt die Sicherheitsmechanismen für Cursor jetzt verzögert (Lazy Loading), sodass `node:crypto` nur dann geladen wird, wenn das Signieren oder Verschlüsseln von Cursorn tatsächlich verwendet wird. Dies bewahrt die plattformübergreifende Laufzeitkompatibilität (Node.js, Bun, Deno) für Anwendungen, die keine signierten Cursor benötigen.

An den Aufrufstellen sind keine Änderungen erforderlich: Beide Paginierungsfunktionen waren bereits asynchron, und Cursor bleiben opake Strings, die über `pagination.nextCursor` und die Option `cursor` übergeben werden. (`encodeCursor`/`decodeCursor` sind interne Hilfsfunktionen – sie waren nie Teil der öffentlichen Exporte von `@kysera/core`.)

### 2. Cursor-Crypto als Subpath-Export verfügbar {#2-cursor-crypto-available-as-subpath-export}

Funktionen zum Signieren und Verschlüsseln von Cursorn sind jetzt über einen eigenen Subpath-Export verfügbar, damit `node:crypto` nicht für Anwendungen geladen wird, die es nicht benötigen:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

Der Typ `CursorSecurityOptions` wird weiterhin über den Haupteinstiegspunkt `@kysera/core` re-exportiert.

### 3. RLS-Plugin: `requireContext` hat jetzt den Standardwert `true` {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Auswirkung:** Dies ist eine Sicherheitsverbesserung.

Das RLS-Plugin erzwingt für höhere Sicherheit nun standardmäßig einen Kontext. Zuvor wurden Abfragen ohne RLS-Kontext ungefiltert ausgeführt, was in Mandanten-Anwendungen (Multi-Tenant) zu versehentlichen Datenlecks führen konnte.

**Auswirkung:** Wenn Ihre Anwendung Codepfade enthält, die ohne RLS-Kontext ausgeführt werden (z. B. Hintergrundjobs, Systemoperationen), müssen Sie diese entweder:
- in `rlsContext.asSystemAsync()` einschließen (empfohlen)
- oder in den Plugin-Optionen explizit `requireContext: false` setzen

### 4. RLS-Plugin: Option `skipTables` entfernt {#4-rls-plugin-skiptables-option-removed}

Die veraltete Option `skipTables` im RLS-Plugin wurde vollständig entfernt. Diese Option war bereits in v0.7.x zugunsten der aussagekräftigeren Option `excludeTables` als veraltet markiert worden.

**Auswirkung:** Wenn Sie noch `skipTables` verwenden, funktioniert Ihr Code in v0.8 nicht mehr.

### 5. Typalias `DatabaseDialect` entfernt {#5-databasedialect-type-alias-removed}

Der Typalias `DatabaseDialect` wurde aus mehreren Paketen entfernt:
- `@kysera/dialects`
- `@kysera/testing`
- Weitere Pakete, die ihn re-exportiert haben

**Auswirkung:** Wenn Sie `DatabaseDialect` statt `Dialect` importieren, meldet TypeScript Fehler.

### 6. Aufgeräumte Paket-Exporte {#6-cleaner-package-exports}

v0.8 entfernt Legacy-Re-Exporte und vereinheitlicht die öffentliche API-Oberfläche über alle Pakete hinweg.

**Auswirkung:** Einige undokumentierte oder interne Importe funktionieren möglicherweise nicht mehr.

## Inkompatible Änderungen {#breaking-changes}

:::danger{title="Erforderliche Maßnahmen"}
Alle veralteten APIs aus v0.7 wurden entfernt. Sie müssen Ihren Code vor dem Upgrade auf v0.8 aktualisieren.
:::

### 3. RLS-Plugin: `requireContext` hat jetzt den Standardwert `true` {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Was sich geändert hat:**
Die Option `requireContext` hat jetzt standardmäßig den Wert `true` statt `false`. Dies ist eine Sicherheitsverbesserung, die versehentliche Datenlecks verhindert.

**Vorher (v0.7.x – freizügiger Standardwert):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Nachher (v0.8.0 – sicherer Standardwert):**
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

**Migrationsschritte:**
1. Identifizieren Sie Codepfade, die keinen RLS-Kontext setzen (Hintergrundjobs, Cron-Tasks, Systemoperationen)
2. Schließen Sie diese für einen expliziten privilegierten Zugriff in `rlsContext.asSystemAsync()` ein
3. Oder setzen Sie `requireContext: false`, falls Sie das alte Verhalten benötigen (nicht empfohlen)

### 4. RLS-Plugin: `skipTables` entfernt {#4-rls-plugin-skiptables-removed}

**Was sich geändert hat:**
Die Option `skipTables` ist in der Konfiguration des RLS-Plugins nicht mehr verfügbar.

**Vorher (v0.7.x mit Veraltungswarnung):**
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

**Nachher (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Migrationsschritte:**
1. Suchen Sie alle Vorkommen von `skipTables` in Ihrer Codebasis
2. Benennen Sie diese in `excludeTables` um (die Funktionalität ist identisch)
3. Weitere Änderungen sind nicht nötig – die Optionen funktionieren genau gleich

**Suchmuster:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Typalias `DatabaseDialect` entfernt {#5-databasedialect-type-alias-removed-1}

**Was sich geändert hat:**
Der Typalias `DatabaseDialect` wurde entfernt. Verwenden Sie stattdessen `Dialect` aus `@kysera/core`.

**Vorher (v0.7.x mit Veraltungshinweis):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Nachher (v0.8.0):**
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

**Migrationsschritte:**
1. Suchen Sie alle Importe von `DatabaseDialect`
2. Ersetzen Sie diese durch `Dialect` aus demselben Paket (jetzt von `@kysera/core` re-exportiert)
3. Oder importieren Sie bei Bedarf direkt aus `@kysera/core`

**TypeScript-Migrationsmuster:**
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

**Suchmuster:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Migrationsschritte {#migration-steps}

### Schritt 1: Veraltete APIs aus v0.7 prüfen {#step-1-review-v07-deprecations}

Stellen Sie vor dem Upgrade auf v0.8 sicher, dass Sie alle in v0.7 als veraltet markierten APIs migriert haben:

**Auf veraltete APIs prüfen:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Wenn Sie Treffer finden, folgen Sie den Migrationsschritten im obigen Abschnitt **Inkompatible Änderungen**.

### Schritt 2: Abhängigkeiten aktualisieren {#step-2-update-dependencies}

Aktualisieren Sie alle Kysera-Pakete auf v0.8.x:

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

**Peer-Dependencies:**
Stellen Sie sicher, dass die Peer-Dependencies aktuell sind:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Schritt 3: RLS-Plugin-Konfiguration aktualisieren {#step-3-update-rls-plugin-configuration}

Ersetzen Sie alle `skipTables`-Optionen durch `excludeTables`:

**Vorher (v0.7.x):**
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

**Nachher (v0.8.0):**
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

**Automatisierte Migration:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Schritt 4: Typ-Importe aktualisieren {#step-4-update-type-imports}

Ersetzen Sie `DatabaseDialect` durch `Dialect`:

**Vorher (v0.7.x):**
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

**Nachher (v0.8.0):**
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

**Oder direkt aus @kysera/core importieren:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Automatisierte Migration:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Schritt 5: Typprüfung ausführen {#step-5-run-type-checking}

Prüfen Sie nach der Aktualisierung der Importe und Optionen, ob keine Typfehler mehr auftreten:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Häufige Typfehler:**

1. **Fehlendes excludeTables:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Behebung:** Ersetzen Sie `skipTables` durch `excludeTables`

2. **Unbekannter Typ DatabaseDialect:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Behebung:** Importieren Sie stattdessen `Dialect`

### Schritt 6: Tests aktualisieren {#step-6-update-tests}

Wenn Ihre Tests auf veraltete APIs verweisen, aktualisieren Sie diese:

**Vorher (v0.7.x):**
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

**Nachher (v0.8.0):**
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

### Schritt 7: Vollständige Testsuite ausführen {#step-7-run-full-test-suite}

Überprüfen Sie, ob alle Tests mit v0.8 bestehen:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Schritt 8: Dokumentation aktualisieren (falls zutreffend) {#step-8-update-documentation-if-applicable}

Wenn Sie interne Dokumentation oder Codebeispiele pflegen:

1. Aktualisieren Sie alle Verweise von `skipTables` → `excludeTables`
2. Aktualisieren Sie alle Verweise von `DatabaseDialect` → `Dialect`
3. Aktualisieren Sie die Versionsnummern in den Beispielen auf v0.8.x

## Vollständiges Migrationsbeispiel {#complete-migration-example}

Hier ist ein vollständiges Beispiel, das alle Änderungen zusammen zeigt:

**Vorher (v0.7.x):**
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

**Nachher (v0.8.0):**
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

## Zusammenfassung der inkompatiblen Änderungen {#breaking-changes-summary}

Dies ist die vollständige Liste der inkompatiblen Änderungen in v0.8.0:

### @kysera/core {#kyseracore}

| Änderung                         | Vorheriges Verhalten        | Neues Verhalten                                               |
| -------------------------------- | --------------------------- | ------------------------------------------------------------- |
| Interne Cursor-Kodierung         | Crypto wurde sofort geladen | Lädt Crypto per Lazy Loading (keine öffentliche API-Änderung) |
| Subpath-Export für Cursor-Crypto | Nicht verfügbar             | Verfügbar über `@kysera/core/cursor-crypto`                   |

### @kysera/rls {#kyserarls}

| Änderung                          | Vorheriges Verhalten     | Neues Verhalten                              |
| --------------------------------- | ------------------------ | -------------------------------------------- |
| Standardwert für `requireContext` | `false` (freizügig)      | `true` (standardmäßig sicher)                |
| Option `skipTables`               | Veraltet, aber verfügbar | **Entfernt** – verwenden Sie `excludeTables` |

### Typaliase {#type-aliases}

| Entfernter Typ    | Ersatz    | Paket              |
| ----------------- | --------- | ------------------ |
| `DatabaseDialect` | `Dialect` | `@kysera/dialects` |
| `DatabaseDialect` | `Dialect` | `@kysera/testing`  |

**Hinweis:** `Dialect` wird von `@kysera/core` exportiert und der Einfachheit halber von `@kysera/dialects` sowie `@kysera/testing` re-exportiert.

## Fehlerbehebung {#troubleshooting}

### Problem: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**Vollständige Fehlermeldung:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Ursache:** Abfragen werden nach dem Upgrade auf v0.8.0 (bei dem `requireContext: true` der Standard ist) ohne RLS-Kontext ausgeführt.

**Lösungen:**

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

### Problem: "Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**Vollständige Fehlermeldung:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Ursache:** Verwendung der entfernten Option `skipTables`.

**Lösung:** Durch `excludeTables` ersetzen:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Problem: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**Vollständige Fehlermeldung:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Ursache:** Import des entfernten Typs `DatabaseDialect`.

**Lösung:** Stattdessen `Dialect` importieren:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Problem: Build schlägt nach dem Upgrade fehl {#issue-build-fails-after-upgrade}

**Ursache:** Veraltete Typdefinitionen oder zwischengespeicherte Builds.

**Lösung:** Caches leeren und neu kompilieren:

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

### Problem: Tests schlagen nach der Migration fehl {#issue-tests-fail-after-migration}

**Ursache:** Test-Hilfsprogramme oder Mocks verwenden veraltete APIs.

**Lösung:** Suchen Sie in Testdateien nach veralteten APIs:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Aktualisieren Sie diese anschließend gemäß den obigen Migrationsschritten.

### Problem: Plugins von Drittanbietern funktionieren nicht {#issue-third-party-plugins-dont-work}

**Ursache:** Plugins von Drittanbietern verwenden möglicherweise noch veraltete APIs.

**Lösung:**
1. Prüfen Sie, ob eine v0.8-kompatible Version des Plugins existiert
2. Kontaktieren Sie den Autor des Plugins, um ein Update für v0.8 anzufragen
3. Falls das Plugin nicht mehr gepflegt wird, ziehen Sie einen Fork und eine eigene Aktualisierung in Betracht

**Vorübergehender Workaround:**
Bleiben Sie bei v0.7.x, bis die Plugins aktualisiert wurden, oder migrieren Sie auf offizielle Kysera-Plugins.
## Migrations-Checkliste {#migration-checklist}

Verwende diese Checkliste, um eine vollständige Migration sicherzustellen:

- [ ] **package.json aktualisieren** - Alle Kysera-Pakete auf ^0.8.0
- [ ] **RLS-Kontext behandeln** - Sicherstellen, dass alle Abfragen innerhalb von `rlsContext.runAsync()` ausgeführt werden oder für Systemoperationen `asSystemAsync()` verwenden
- [ ] **skipTables ersetzen** - Alle Vorkommen durch `excludeTables` ersetzen
- [ ] **DatabaseDialect ersetzen** - Alle Vorkommen durch `Dialect` ersetzen
- [ ] **Imports aktualisieren** - `Dialect` aus dem richtigen Paket importieren
- [ ] **Typecheck ausführen** - Keine TypeScript-Fehler
- [ ] **Tests aktualisieren** - Alle Testdateien migriert (in Tests auf RLSContextError prüfen)
- [ ] **Testsuite ausführen** - Alle Tests bestanden
- [ ] **Dokumentation aktualisieren** - Interne Dokumentation aktualisiert (falls zutreffend)
- [ ] **Changelog prüfen** - Auf paketspezifische Änderungen prüfen

## Automatisiertes Migrationsskript {#automated-migration-script}

Verwende dieses Bash-Skript, um den Großteil der Migration zu automatisieren:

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

**Verwendung:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Hinweis:** Überprüfe automatisierte Änderungen immer vor dem Committen!

## Nächste Schritte {#next-steps}

Nach der erfolgreichen Migration auf v0.8:

1. **Changelog prüfen:** [v0.8.0 Release Notes](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **CI/CD aktualisieren:** Stelle sicher, dass Deployment-Pipelines v0.8.x verwenden
3. **Auf Probleme achten:** Behalte Edge-Cases in der Produktion im Blick
4. **Nächstes Upgrade planen:** v0.9 ist verfügbar — siehe den [Migrationsleitfaden v0.8 → v0.9](/de/docs/guides/migration-v09)

## Hilfe erhalten {#getting-help}

Falls bei der Migration Probleme auftreten:

- **Dokumentation:** Sieh dir die [API-Referenz](/de/docs/api/overview) an
- **GitHub Issues:** [Fehler melden oder eine Frage stellen](https://github.com/kysera-dev/kysera/issues)

## Siehe auch {#see-also}

- [Migrationsleitfaden v0.6 → v0.7](/de/docs/guides/migration-v07) - Vorheriger Migrationsleitfaden
- [RLS-Plugin](/de/docs/plugins/rls) - Dokumentation zu Row-Level Security
- [Dialects-API](/de/docs/api/dialects) - Unterstützung für Datenbankdialekte
- [Testing-Leitfaden](/de/docs/guides/testing) - Best Practices für Tests
- [Best Practices](/de/docs/guides/best-practices) - Muster für die Produktion
- [Changelog](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - Vollständiges Changelog
