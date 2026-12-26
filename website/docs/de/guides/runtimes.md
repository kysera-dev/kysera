---
title: "Node.js, Bun und Deno"
description: "Kysera über verschiedene JavaScript-Laufzeitumgebungen hinweg ausführen – was garantiert ist, was getestet wird und Einrichtung pro Laufzeitumgebung"
slug: "/de/docs/guides/runtimes"
locale: "de"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun und Deno {#node-js-bun-and-deno}

Kysera zielt auf alle drei serverseitigen JavaScript-Laufzeitumgebungen ab. Dieser Leitfaden erklärt, was „Cross-Runtime“ für diese Pakete konkret bedeutet, welche Teile laufzeitspezifisch sind (hauptsächlich Treiber) und wie Sie jede Laufzeitumgebung einrichten.

## Was Cross-Runtime hier bedeutet {#what-cross-runtime-means-here}

- **Ausschließlich ESM.** Jedes Paket wird mit `"type": "module"` und ausschließlich mit ESM-Exports ausgeliefert — keine CommonJS-Builds.
- **Plattformneutrale Builds.** Pakete werden als reines modernes ESM ohne Node-spezifische Shims oder fest eincompilierte CJS-Interoperabilität gebündelt; alles Laufzeitspezifische (Node-Built-ins, Datenbanktreiber) bleibt außerhalb des Bundles.
- **Kysely ist eine Peer-Abhängigkeit der 13 Bibliotheken.** Installieren Sie es zusammen mit dem Treiber für Ihre Datenbank. Die CLI deklariert Kysely und die unterstützten Treiber direkt.
- **Node-Built-ins werden sparsam und mit dem Präfix `node:` verwendet**, das Node, Bun und Deno gleichermaßen auflösen:
  - `node:crypto` unterstützt signierte Cursor-Paginierung in `@kysera/core/cursor-crypto` sowie die Validierung öffentlicher Schlüssel in der CLI und `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` in `@kysera/rls` für die Kontextweitergabe. Wird von allen drei Laufzeitumgebungen unterstützt.
- **Laufzeiterkennung statt Annahmen über die Laufzeit**, wo sich die Umgebung tatsächlich unterscheidet: `getEnv` (unten) für Umgebungsvariablen und die Shutdown-Helfer von `@kysera/infra`, die auf Unterstützung von Prozesssignalen prüfen und bei deren Fehlen auf eine Warnung sowie manuelles Herunterfahren (`createShutdownController`) zurückfallen.

Die Bibliotheken deklarieren **Node.js >= 22** und **Bun >= 1.0**. Die CLI und die von ihr generierten Projekte erfordern **Node.js >= 22.18.0**. Deno hat kein `engines`-Äquivalent; aktuelle Deno-Versionen mit Unterstützung für `npm:`-Spezifizierer werden vorausgesetzt.

### Getestet vs. erwartete Kompatibilität {#tested-vs-expected-to-work}

Genauere Angaben zu den Garantien:

- Die vollständige Test-Suite (Unit- und datenbankübergreifende Integrationstests gegen PostgreSQL, MySQL und SQLite) läuft unter **Node.js**; die CI verwendet Node 22.x und 24.x.
- **Bun** und **Deno** werden durch denselben Smoke-Test (`test/runtime-compatibility.mjs`) verifiziert. Dieser importiert alle 13 Pakete unter jeder Laufzeitumgebung und testet die laufzeitsensitiven Funktionen (`node:crypto`-Cursor-Signierung, `node:async_hooks`-RLS-Kontext):

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- Datenbank-**Treiber** werden von der automatisierten Test-Suite nur unter Node getestet. Unter Bun und Deno wird erwartet, dass die unten aufgeführten Treiber gemäß ihrer eigenen Laufzeitunterstützung funktionieren, sie sind jedoch nicht Teil der automatisierten Testmatrix dieses Repositories.

## Umgebungsvariablen: `getEnv` {#environment-variables-getenv}

`getEnv` aus `@kysera/core` liest Umgebungsvariablen in jeder Laufzeitumgebung — `process.env` unter Node.js und Bun, `Deno.env.get()` unter Deno — und gibt in Browsern oder wenn Deno ohne `--allow-env` ausgeführt wird `undefined` zurück (anstatt einen Fehler zu werfen):

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Treiber sind der laufzeitspezifische Teil {#drivers-are-the-runtime-specific-part}

Kysera selbst ist dialektagnostisch; Laufzeiteinschränkungen ergeben sich aus den Dialekten von Kysely und ihren zugrunde liegenden Treibern. Kysely 0.29 enthält `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (`better-sqlite3`-kompatible Handles) und `MssqlDialect` (`tedious` + `tarn`).

| Dialekt / Treiber                 | Node.js ≥ 22             | Bun ≥ 1.0                                    | Deno                                        |
| --------------------------------- | ------------------------ | -------------------------------------------- | ------------------------------------------- |
| `PostgresDialect` + `pg`          | In diesem Repo getestet  | Sollte funktionieren                         | Sollte über `npm:pg` funktionieren          |
| `SqliteDialect` + `better-sqlite3`| In diesem Repo getestet  | Sollte funktionieren (Node-API)              | Nicht empfohlen (natives Addon)             |
| `MysqlDialect` + `mysql2`         | In diesem Repo getestet  | Sollte funktionieren                         | Hier nicht abgedeckt                        |
| `MssqlDialect` + `tedious`        | Unterstützt              | Hier nicht abgedeckt                         | Hier nicht abgedeckt                        |

:::tip

Bevorzugen Sie unter Bun `better-sqlite3` für SQLite — es ist der Treiber, den auch die Test-Suites dieses Repositories verwenden, und Bun lädt ihn als reguläres Node-API-Modul. Buns integriertes `bun:sqlite` erfordert einen Kysely-Dialekt eines Drittanbieters, den dieses Projekt weder nutzt noch testet; falls Sie einen solchen einsetzen, validieren Sie ihn selbst anhand Ihrer Arbeitslast.

:::

Vermeiden Sie unter Deno native Addons: Wählen Sie statt SQLite eine Netzwerkdatenbank (PostgreSQL über `npm:pg` ist der einfachste Weg).

## Bootstrap pro Laufzeitumgebung {#per-runtime-bootstrap}

Derselbe Kysera-Code läuft überall; lediglich der Treiber-Import und der Verbindungsaufbau unterscheiden sich.

### Node.js (PostgreSQL) {#nodejs-postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { getEnv } from '@kysera/core'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

### Bun (SQLite über better-sqlite3) {#bun-sqlite-via-better-sqlite3}

```typescript standalone
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'
import { createExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new SqliteDialect({ database: new SQLite('app.db') })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Führen Sie dies mit `bun run app.ts` aus — kein Build-Schritt erforderlich; Bun führt TypeScript direkt aus.

### Deno (PostgreSQL über npm:-Spezifizierer) {#deno-postgresql-via-npm-specifiers}

Richten Sie die `.npmrc`-Datei Ihres Projekts auf die [Omnitron-Registry](/de/docs/getting-started#prerequisites) aus, bevor Sie die `npm:`-Imports auflösen. Committen Sie die resultierende Deno-Lockfile.

```typescript
// app.ts — run with: deno run --allow-env --allow-net app.ts
import { Kysely, PostgresDialect } from 'npm:kysely@^0.29.10'
import pg from 'npm:pg@^8.23.1'
import { createExecutor } from 'npm:@kysera/executor@0.10.7'
import { getEnv } from 'npm:@kysera/core@0.10.7'

interface Database {
  users: { id: number; email: string; name: string }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: getEnv('DATABASE_URL') })
  })
})

const executor = await createExecutor(db, [])
const users = await executor.selectFrom('users').selectAll().execute()
```

Bei größeren Projekten verschieben Sie die `npm:`-Spezifizierer in die `imports`-Map von `deno.json`, sodass Quelldateien bloße `kysely`- / `@kysera/*`-Imports verwenden und über Laufzeitumgebungen hinweg portabel bleiben.

Zwei Hinweise zu Deno:

- `getEnv` benötigt `--allow-env`; ohne dieses Flag gibt es `undefined` zurück, statt einen Fehler zu werfen.
- Deno erfordert das `node:`-Präfix bei Built-in-Imports. Die veröffentlichten Builds von Kysera garantieren dies bereits — ein Post-Build-Schritt stellt die Präfixe wieder her, die der Bundler entfernt —, sodass `@kysera/core/cursor-crypto` und `@kysera/rls` sauber unter Deno geladen werden.

## Weiterführende Themen {#related}

- [Erste Schritte](/de/docs/getting-started)
- [Multi-Datenbank-Konfiguration](/de/docs/guides/multi-database) — detaillierte Verbindungs­einrichtung pro Dialekt
- [Produktionsbetrieb](/de/docs/guides/production) — Health-Checks, Resilienz, Shutdown
- [Fehlerbehebung](/de/docs/guides/troubleshooting)
