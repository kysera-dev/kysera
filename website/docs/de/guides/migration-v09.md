---
title: "Migrationsleitfaden v0.8 → v0.9"
description: "Upgrade von Kysera v0.8 auf v0.9 (kysely 0.29)"
slug: "/de/docs/guides/migration-v09"
locale: "de"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Migrationsleitfaden: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

v0.9 stellt das Toolkit auf **kysely 0.29** um, härtet die Query-Operator-Schicht
und schließt mehrere Lücken mit stillen Fehlern, die bei einem vollständigen Codebase-Audit gefunden wurden.
Die meisten Anwendungen können ohne Codeänderungen aktualisiert werden — die folgenden Breaking Changes
sind Korrekturen von Verhalten, das zuvor bereits fehlerhaft oder gefährlich war.

## Anforderungen {#requirements}

| Anforderung | v0.8 | v0.9 |
| ----------- | ---- | ---- |
| kysely (Peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Relevante Highlights von Kysely 0.29 für Kysera-Nutzer: die Compile-Time-Helfer `$pickTables`/`$omitTables`,
überall kontrollierte Transaktionen, Abbruch von Queries
über `AbortSignal` sowie die Verlagerung der Migration-Exporte nach `'kysely/migration'`
(Kysera liefert einen eigenen Runner aus — für `@kysera/migrations` sind keine Import-Änderungen erforderlich).

## Korrekturen mit Breaking Changes {#breaking-behavior-corrections}

### 1. Fehlerhafte Operatorwerte lösen nun eine Ausnahme aus (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Zuvor hat ein gültiger Operator mit einem fehlerhaften Wert den **Filter stillschweigend
verworfen** und die gesamte Tabelle zurückgegeben:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Falls Sie sich auf das bisherige Verhalten verlassen haben, korrigieren Sie den Operatorwert — er hat ohnehin nie
das gefiltert, was Sie erwartet haben.

### 2. `$ne` / `$nin` folgen nun der MongoDB-NULL-Semantik {#2-ne--nin-now-follow-mongodb-null-semantics}

```typescript
// Rows where age IS NULL now MATCH $ne / $nin (as in MongoDB):
await repo.find({ where: { age: { $ne: 30 } } })
// v0.8: WHERE age <> 30            (NULL rows silently dropped)
// v0.9: WHERE (age <> 30 OR age IS NULL)

// Exclude NULLs explicitly when you need SQL semantics:
await repo.find({ where: { age: { $ne: 30, $isNotNull: true } } })
// or include null in the exclusion list:
await repo.find({ where: { age: { $nin: [30, null] } } })
```

`$in: [x, null]` trifft nun auch auf NULL-Zeilen zu.

### 3. `$ilike` ist portabel {#3-ilike-is-portable}

`$ilike` wird zu `LOWER(col) LIKE LOWER(pattern)` kompiliert und funktioniert in jedem
Dialekt (zuvor wurde das PostgreSQL-Schlüsselwort `ILIKE` ausgegeben, was unter
MySQL/SQLite/MSSQL zu Abstürzen führte). PostgreSQL-Nutzer, die natives `ILIKE` (Trigram-Indizes) benötigen,
sollten den DAL oder direktes kysely verwenden.

### 4. `orderBy` und dynamische Spaltennamen werden validiert {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` wurde bisher durchgereicht und führte auf einigen Dialekten
stillschweigend zu einer falschen Sortierung; nun wird eine Ausnahme ausgelöst. Übergeben Sie Spalte und Richtung
getrennt: `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

Die Validierung von Spaltennamen hängt nicht mehr von `NODE_ENV` ab: Prüfungen auf gültige Bezeichnerform
laufen immer (kostengünstig), und strenge Whitelist-Prüfungen laufen, wenn Sie
`allowedColumns` angeben. Entwicklung und Produktion verhalten sich nun identisch.

### 5. Korrekturen für DAL `withTransaction`: `isolationLevel`, schema-bezogene Verschachtelung {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

Zwei stille Fehler in `@kysera/dal` wurden behoben:

- `withTransaction(db, fn, { isolationLevel })` wendet das Level
  nun tatsächlich an. Kysely-Builder sind unveränderlich (immutable) — der vorherige Code hat den von
  `setIsolationLevel()` zurückgegebenen Builder verworfen, sodass jede Transaktion mit dem
  Standardwert des Dialekts lief, obwohl sie konfiguriert aussah.
- Ein schema-bezogener Kontext, der innerhalb einer Transaktion erstellt wurde
  (`createContext(ctx.db.withSchema(...), ...)`), verliert nicht mehr die
  Transaktionserkennung: Ein verschachteltes `withTransaction` öffnet darauf nun korrekt einen
  **Savepoint**, statt eine zweite Top-Level-Transaktion zu versuchen
  (kysely 0.29 lehnt dies ab; Single-Connection-SQLite geriet dadurch in einen Deadlock).

### 6. `testWithIsolation` nutzt `setIsolationLevel` von kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

`testWithIsolation` aus `@kysera/testing` sendet kein rohes
`SET TRANSACTION ISOLATION LEVEL` mehr (was innerhalb aktiver MySQL-Transaktionen fehlschlug
und unter SQLite ein Syntaxfehler war). Stattdessen delegiert es nun an den
dialektbewussten Transaktions-Builder von kysely.

## Neue Funktionen {#new-capabilities}

### Executor deckt jede API abgeleiteter Instanzen ab (inkl. kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Plugins gehen nicht mehr stillschweigend verloren bei:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (zuvor war nur `execute` verfügbar)
- kontrollierten Transaktionen über `startTransaction()`, einschließlich von Savepoints abgeleiteter Transaktionen
- `connection()`-Callbacks
- `with(name, query)` in der direkten CTE-Ausdrucksform (neu in kysely 0.29)

Native `#private`-Getter (`db.schema`, Introspektion) funktionieren nun über den
Proxy — `executor.schema.createTable(...)` löste zuvor
`Cannot read private member` aus.

### Tabellenreferenzen mit Aliasen sind sicher {#aliased-table-references-are-safe}

`selectFrom('users as u')` brachte zuvor Soft-Delete zum Absturz (ungültiges SQL) oder —
noch schlimmer — übersprang stillschweigend Plugin-Filter, wenn eine `tables:`-Allowlist gesetzt war.
Plugins erhalten nun den Basis-Tabellennamen sowie `context.alias` /
`context.tableExpression`, und die integrierten Plugins qualifizieren ihre Bedingungen
mit dem Alias. Die Cross-Join-Array-Form wendet Plugins pro Eintrag an.

Für Autoren eigener Plugins: Qualifizieren Sie Spaltenbedingungen mit
`context.alias ?? context.table`.

### Advisory Lock im Migrations-Runner {#migration-runner-advisory-lock}

Parallele Deployments führen Migrationen nicht mehr doppelt aus: Der Runner setzt für jeden Lauf ein
PostgreSQL `pg_try_advisory_lock` / MySQL `GET_LOCK`
(`advisoryLock: true` standardmäßig, `lockTimeoutMs: 60000`). Siehe den
[Migrationsleitfaden](/de/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` erkennt echte SQLite-/MSSQL-Instanzen {#detectdialect-identifies-real-sqlitemssql-instances}

Die Erkennung orientiert sich nun am Stil der Parameter-Platzhalter (`$1` / `?` / `@1`), der
über die Compiler von kysely hinweg eindeutig ist. Echte SQLite-Instanzen wurden
zuvor als `postgres` gemeldet (beide setzen Bezeichner in doppelte Anführungszeichen), was
Plugins unter SQLite falsche Zeitstempelformate lieferte.

### Korrekturen am MySQL-Adapter (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` verarbeiten großgeschriebene `information_schema`-Ergebnisschlüssel
  von MySQL 8 (zuvor wurden `undefined`-Einträge zurückgegeben)
- `getDatabaseSize` wandelt die von Treibern zurückgegebenen DECIMAL/BIGINT-Strings in
  Zahlen um (ebenfalls im PostgreSQL-Adapter)

## Sicherheitshärtung (Plugin-Schicht) {#security-hardening-plugin-layer}

### RLS erzwingt Filter-Policies nun auch bei Mutationen über den DAL-Pfad {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Zuvor erhielten `executor.updateTable(...)` / `executor.deleteFrom(...)` (der DAL-Pfad)
**überhaupt keine RLS-Prüfung** — ein Kontext für Tenant 1 konnte Zeilen von Tenant 2 überschreiben oder
löschen. UPDATE- und DELETE-Anweisungen erhalten nun auf SQL-Ebene dieselben
Filterprädikate wie SELECT; bei fehlendem Kontext (und
`allowUnfilteredQueries: false`) treffen sie auf null Zeilen zu.

**INSERT-Einschränkung:** Ein INSERT besitzt keine WHERE-Klausel zum Eingrenzen. Wertbasierte
Policy-Prüfungen (`allow`/`validate`) laufen in den Repository-Wrappern — leiten Sie
Inserts über Repositories oder nutzen Sie datenbanknatives RLS als Absicherung.

### soft-delete: „with deleted“-Methoden umgehen keine anderen Plugins mehr {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` /
`hardDelete()` verwendeten die rohe Kysely-Instanz und umgingen damit stillschweigend **jedes**
Plugin — in Kombination mit RLS legte dies Zeilen anderer Tenants offen. Sie nutzen nun ein
bereichsbezogenes Opt-out (`withPluginMetadata(executor, { includeDeleted: true })` aus
`@kysera/executor`): Nur das Soft-Delete-Prädikat wird übersprungen, RLS und
weitere Plugins bleiben aktiv.

### soft-delete schränkt UPDATE/DELETE ein {#soft-delete-narrows-updatedelete}

Generische Updates/Deletes über den Executor tragen nun
`deleted_at IS NULL` — per Soft-Delete gelöschte Zeilen können über den generischen Pfad
nicht mehr stillschweigend geändert oder endgültig gelöscht werden. `softDelete`/`restore`/`hardDelete`
nehmen sich intern davon aus (`softDelete` bleibt idempotent).

### CTE-Namen sind von der Plugin-Interception ausgeschlossen {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` behandelte `t` zuvor als echte Tabelle —
Soft-Delete gab `t.deleted_at` aus (ungültiges SQL). CTE-Rümpfe werden weiterhin
abgefangen; registrierte CTE-Namen werden übersprungen. Die Callback-Form zur Namensbildung
(`with(cte => cte('name')...)`) besitzt keinen statisch bekannten Namen und wird nicht
erfasst.

### ORM-Repositories behalten Plugins innerhalb von Transaktionen bei {#orm-repositories-keep-plugins-inside-transactions}

`repo.withTransaction(trx)` auf einem über `createORM` erstellten Repository gab zuvor
ein **ungepluggtes** Repository zurück — ohne Soft-Delete-Methoden, ohne Zeitstempel,
ohne Audit-Zeilen und ohne RLS-Prüfungen, ganz stillschweigend. Nun wird die vollständige
Plugin-Erweiterungskette auf einer mit Plugins umschlossenen Transaktion erneut ausgeführt.

## Erinnerung an das empfohlene Muster {#recommended-pattern-reminder}

`repo.transaction(fn)` übergibt dem Callback eine rohe kysely-`Transaction`. Aufrufe auf
dem **äußeren** Repository innerhalb des Callbacks bleiben an den Basis-Executor gebunden —
sie entkommen der Transaktion und führen seit dem strikten Single-Connection-Mutex von kysely 0.29
unter SQLite zu einem Deadlock. Binden Sie immer neu:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Änderungen an der Paketierung {#packaging-changes}

- `@kysera/executor` ist nun eine **erforderliche** Peer-Abhängigkeit von soft-delete / timestamps /
  audit / rls (alle vier importieren Laufzeitwerte daraus; Installationen ohne dieses Paket
  schlugen beim Import fehl).
- `RLSPluginOptionsSchema` wurde vom Haupteinstiegspunkt `@kysera/rls` nach
  `@kysera/rls/schema` verschoben — der Haupteinstiegspunkt importiert `zod` nicht mehr hart
  (das eine optionale Peer-Abhängigkeit ist), passend zu den anderen Plugins.
