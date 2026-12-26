---
title: "Plugin-Übersicht"
description: "Überblick über das Plugin-System von Kysera"
slug: "/de/docs/plugins/overview"
locale: "de"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Plugin-System {#plugin-system}

Das Plugin-System von Kysera ermöglicht es Ihnen, die Repository-Funktionalität zu erweitern, ohne Kerncode zu verändern. Alle Plugins arbeiten über die Unified Execution Layer von **@kysera/executor** und sorgen so für ein einheitliches Verhalten sowohl im Repository- als auch im DAL-Pattern.

## Verfügbare Plugins {#available-plugins}

| Plugin                                      | Paket                 | Beschreibung                                                  |
| ------------------------------------------- | --------------------- | ------------------------------------------------------------- |
| [Soft Delete](/de/docs/plugins/soft-delete) | `@kysera/soft-delete` | Datensätze als gelöscht markieren, ohne sie zu entfernen      |
| [Audit](/de/docs/plugins/audit)             | `@kysera/audit`       | Alle Datenbankänderungen mit Historie nachverfolgen           |
| [Timestamps](/de/docs/plugins/timestamps)   | `@kysera/timestamps`  | Automatische Verwaltung von `created_at`/`updated_at`         |
| [RLS](/de/docs/plugins/rls)                 | `@kysera/rls`         | Row-Level Security für mandantenfähige Anwendungen            |

## Plugins verwenden {#using-plugins}

### Grundlegende Einrichtung mit dem Repository-Pattern {#basic-setup-with-repository-pattern}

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

### Grundlegende Einrichtung mit dem DAL-Pattern {#basic-setup-with-dal-pattern}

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

## Plugin-Architektur {#plugin-architecture}

Das Plugin-System von Kysera baut auf **@kysera/executor** auf, das eine einheitliche Ausführungsschicht für sowohl das Repository- als auch das DAL-Pattern bereitstellt. Plugins werden validiert, nach Abhängigkeiten und Priorität sortiert und können die Funktionalität auf verschiedene Weisen erweitern:

### 1. Query-Interception {#1-query-interception}

Query-Builder vor der Ausführung modifizieren. Funktioniert **sowohl im Repository- als auch im DAL-Pattern**:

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

**Abgefangene Operationen:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Repository-Erweiterung (nur Repository) {#2-repository-extension-repository-only}

Neue Methoden zu Repositories hinzufügen:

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

### Plugin-Lebenszyklus {#plugin-lifecycle}

Plugins durchlaufen einen vollständigen Lebenszyklus, der vom Executor verwaltet wird:

1. **Validierung**: Plugins werden auf Abhängigkeiten, Konflikte und zirkuläre Referenzen geprüft
2. **Sortierung**: Die Plugin-Reihenfolge wird per topologischer Sortierung mit Priorität aufgelöst
3. **Initialisierung**: `onInit()` wird für jedes Plugin der Reihe nach aufgerufen
4. **Ausführung**: Query-Interception und Repository-Erweiterungen werden angewendet
5. **Bereinigung**: `onDestroy()` wird aufgerufen, wenn der Executor zerstört wird (sofern implementiert)

### Funktionsweise {#how-it-works}

1. **createORM** oder **createExecutor** validiert und initialisiert Plugins
2. **Executor** umschließt Kysely mit einem Proxy, der Query-Builder-Methoden abfängt
3. **Query-Interception** greift bei: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Repository-Erweiterungen** fügen Methoden über `extendRepository()` hinzu
5. **Transaction-Wrapping** bewahrt das Plugin-Verhalten innerhalb von Transaktionen
6. **Bereinigung** erfolgt über `onDestroy()`, wenn der Executor zerstört wird

**Abgefangene Methoden:**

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

## Plugin-Schnittstelle {#plugin-interface}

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

:::note{title="Tabellen mit Alias"}
Wenn Sie in `interceptQuery` Spaltenbedingungen hinzufügen, qualifizieren Sie diese mit `context.alias ?? context.table` — sobald eine Tabelle einen Alias hat, stellt SQL nur noch den Alias als Korrelationsnamen bereit.
:::

## Plugin-Reihenfolge {#plugin-order}

Die Plugin-Reihenfolge wird durch den Algorithmus `resolvePluginOrder` bestimmt:

1. **Topologische Sortierung**: Plugins mit Abhängigkeiten MÜSSEN nach ihren Abhängigkeiten ausgeführt werden
2. **Priorität**: Innerhalb derselben Ebene wird eine höhere `priority` zuerst ausgeführt (Standard: 0)
3. **Gleichstandsauflösung**: Alphabetisch nach Namen für Stabilität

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

:::tip{title="Richtlinien für Prioritäten"}

- **1100**: Kontext-Plugins (Schema-Routing, Request-Scoping) – laufen vor der Sicherheitsschicht, damit Sicherheits-Plugins den aufgelösten Kontext lesen können; hier läuft das integrierte `schemaPlugin` aus `@kysera/executor`
- **1000**: Sicherheits-Plugins (RLS) – müssen Zugriffsrichtlinien vor allem anderen durchsetzen
- **500**: Filter-Plugins (Soft-Delete) – filtern Datensätze nach der Sicherheitsprüfung
- **100**: Transformations-Plugins (Timestamps) – modifizieren Daten
- **50**: Audit-Plugins – erfassen den Endzustand nach allen Transformationen
- **0**: Standardpriorität
- **-100**: Debug-Plugins – Logging, Profiling (laufen zuletzt)

Diese Stufen werden als `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) aus `@kysera/core` exportiert.
:::

## Plugin-Validierung {#plugin-validation}

Das Paket **@kysera/executor** validiert Plugins während der Initialisierung, um die Korrektheit sicherzustellen:

**Validierungsprüfungen:**

- ✅ Keine doppelten Plugin-Namen
- ✅ Alle Abhängigkeiten sind vorhanden
- ✅ Keine zirkulären Abhängigkeiten (erkannt via DFS)
- ✅ Keine miteinander in Konflikt stehenden Plugins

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

**Die Validierung erfolgt automatisch:**

- Beim Aufruf von `createORM(db, plugins)` (über `createExecutor`)
- Beim direkten Aufruf von `createExecutor(db, plugins)`

Wenn `onInit()` eines Plugins während der Executor-Erstellung einen Fehler wirft, erscheint der Fehlschlag als `PluginValidationError` mit dem Typ `'INITIALIZATION_FAILED'`.

## Eigene Plugins erstellen {#creating-custom-plugins}

Ausführliche Anweisungen zum Erstellen eigener Plugins finden Sie im [Leitfaden zur Plugin-Entwicklung](/de/docs/plugins/authoring-guide).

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
