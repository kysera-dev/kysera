---
title: "Guida alla migrazione v0.8 → v0.9"
description: "Aggiornamento da Kysera v0.8 a v0.9 (kysely 0.29)"
slug: "/it/docs/guides/migration-v09"
locale: "it"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Guida alla migrazione: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

La v0.9 aggiorna il toolkit a **kysely 0.29**, irrobustisce il livello degli operatori di query
e chiude diverse lacune legate a fallimenti silenziosi individuate durante un audit completo del codice.
La maggior parte delle applicazioni si aggiorna senza modifiche al codice — le breaking change seguenti
correggono comportamenti che erano già errati o rischiosi.

## Requisiti {#requirements}

| Requisito | v0.8 | v0.9 |
| ----------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Novità principali di Kysely 0.29 rilevanti per gli utenti di Kysera: helper compile-time `$pickTables`/`$omitTables`,
transazioni controllate ovunque, annullamento delle query tramite `AbortSignal` ed export delle migrazioni spostati in `'kysely/migration'`
(Kysera include il proprio runner — non sono necessarie modifiche agli import per `@kysera/migrations`).

## Correzioni di comportamento con breaking change {#breaking-behavior-corrections}

### 1. I valori di operatore malformati ora lanciano un'eccezione (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

In precedenza un operatore valido con un valore malformato **scartava silenziosamente il
filtro** e restituiva l'intera tabella:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Se facevi affidamento sul vecchio comportamento, correggi il valore dell'operatore — non stava mai
filtrando ciò che pensavi.

### 2. `$ne` / `$nin` ora seguono la semantica NULL di MongoDB {#2-ne--nin-now-follow-mongodb-null-semantics}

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

Ora anche `$in: [x, null]` corrisponde alle righe NULL.

### 3. `$ilike` è portabile {#3-ilike-is-portable}

`$ilike` viene compilato in `LOWER(col) LIKE LOWER(pattern)` e funziona su ogni
dialetto (in precedenza emetteva la parola chiave `ILIKE` di PostgreSQL, che falliva su
MySQL/SQLite/MSSQL). Gli utenti PostgreSQL che necessitano di `ILIKE` nativo (indici trigram)
dovrebbero usare il DAL o kysely raw.

### 4. `orderBy` e i nomi dinamici delle colonne vengono validati {#4-orderby-and-dynamic-column-names-are-validated}

`paginate({ orderBy: 'name desc' })` veniva passato direttamente e ordinava
silenziosamente in modo errato su alcuni dialetti; ora lancia un'eccezione. Passa la colonna e la direzione
separatamente: `paginate({ orderBy: 'name', orderDirection: 'desc' })`.

La validazione dei nomi di colonna non dipende più da `NODE_ENV`: i controlli sulla forma
degli identificatori vengono sempre eseguiti (sono leggeri) e i controlli rigorosi tramite whitelist vengono eseguiti quando fornisci
`allowedColumns`. Sviluppo e produzione ora si comportano in modo identico.

### 5. Correzioni a `withTransaction` nel DAL: isolationLevel e annidamento con scope di schema {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

Sono stati corretti due fallimenti silenziosi in `@kysera/dal`:

- `withTransaction(db, fn, { isolationLevel })` ora applica effettivamente il livello.
  I builder di Kysely sono immutabili — il codice precedente scartava il
  builder restituito da `setIsolationLevel()`, quindi ogni transazione veniva eseguita con il
  valore predefinito del dialetto pur sembrando configurata.
- Un contesto con scope di schema creato all'interno di una transazione
  (`createContext(ctx.db.withSchema(...), ...)`) non perde più il rilevamento della transazione:
  un `withTransaction` annidato su di esso ora apre correttamente un
  **savepoint** invece di tentare una seconda transazione di primo livello
  (kysely 0.29 la rifiuta; SQLite a connessione singola andava in deadlock).

### 6. `testWithIsolation` usa `setIsolationLevel` di kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

`testWithIsolation` di `@kysera/testing` non esegue più un comando raw
`SET TRANSACTION ISOLATION LEVEL` (che falliva all'interno delle transazioni MySQL attive
ed era un errore di sintassi su SQLite). Ora delega al transaction builder di kysely
consapevole del dialetto.

## Nuove funzionalità {#new-capabilities}

### L'executor copre tutte le API delle istanze derivate (incl. kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

I plugin non vengono più persi silenziosamente su:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (in precedenza era esposto solo `execute`)
- transazioni controllate `startTransaction()`, incluse quelle derivate da savepoint
- callback `connection()`
- forma CTE a espressione diretta `with(name, query)` (novità di kysely 0.29)

I getter nativi `#private` (`db.schema`, introspection) ora funzionano attraverso il
proxy — in precedenza `executor.schema.createTable(...)` lanciava
`Cannot read private member`.

### I riferimenti a tabelle con alias sono sicuri {#aliased-table-references-are-safe}

In precedenza `selectFrom('users as u')` mandava in crash soft-delete (SQL non valido) o —
peggio ancora — saltava silenziosamente i filtri dei plugin quando era impostata una allowlist `tables:`.
I plugin ora ricevono il nome base della tabella più `context.alias` /
`context.tableExpression`, e i plugin integrati qualificano le proprie condizioni
con l'alias. La forma a array del cross-join applica i plugin per ogni voce.

Per gli autori di plugin personalizzati: qualificate le condizioni sulle colonne con
`context.alias ?? context.table`.

### Advisory lock per il runner delle migrazioni {#migration-runner-advisory-lock}

I deployment concorrenti non eseguono più le migrazioni due volte: il runner acquisisce un
`pg_try_advisory_lock` su PostgreSQL / `GET_LOCK` su MySQL attorno a ogni esecuzione
(`advisoryLock: true` per impostazione predefinita, `lockTimeoutMs: 60000`). Consulta la
[guida alle migrazioni](/it/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` identifica le vere istanze SQLite/MSSQL {#detectdialect-identifies-real-sqlitemssql-instances}

Il rilevamento ora si basa sullo stile dei segnaposto dei parametri (`$1` / `?` / `@1`), che
è univoco tra i compilatori di kysely. Le vere istanze SQLite venivano
in precedenza segnalate come `postgres` (entrambi usano i doppi apici per gli identificatori), fornendo
formati di timestamp errati ai plugin su SQLite.

### Correzioni all'adapter MySQL (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` gestiscono le chiavi dei risultati `information_schema`
  in maiuscolo di MySQL 8 (in precedenza restituivano voci `undefined`)
- `getDatabaseSize` converte in numeri le stringhe DECIMAL/BIGINT restituite dai driver
  (anche nell'adapter PostgreSQL)

## Rafforzamento della sicurezza (livello plugin) {#security-hardening-plugin-layer}

### RLS ora applica le policy di filtro alle mutazioni tramite DAL {#rls-now-enforces-filter-policies-on-dal-path-mutations}

In precedenza `executor.updateTable(...)` / `executor.deleteFrom(...)` (il percorso
DAL) non ricevevano **alcun controllo RLS** — un contesto del tenant 1 poteva riscrivere o
eliminare le righe del tenant 2. Le istruzioni UPDATE e DELETE ora ricevono a livello SQL gli stessi predicati di filtro
di SELECT; in assenza di contesto (e con `allowUnfilteredQueries: false`) non corrispondono ad alcuna riga.

**Limitazione di INSERT:** una INSERT non ha una clausola WHERE da restringere. I controlli delle policy
a livello di valore (`allow`/`validate`) vengono eseguiti nei wrapper dei repository — instrada gli
inserimenti attraverso i repository oppure usa l'RLS nativo del database come ulteriore protezione.

### soft-delete: i metodi "with deleted" non aggirano più gli altri plugin {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` /
`hardDelete()` utilizzavano l'istanza Kysely raw, aggirando silenziosamente **ogni**
plugin — in combinazione con RLS questo esponeva le righe di altri tenant. Ora utilizzano un
opt-out con scope (`withPluginMetadata(executor, { includeDeleted: true })` da
`@kysera/executor`): viene saltato solo il predicato di soft-delete, mentre RLS e gli altri
continuano a essere applicati.

### soft-delete restringe UPDATE/DELETE {#soft-delete-narrows-updatedelete}

Gli aggiornamenti e le eliminazioni generiche tramite l'executor ora includono
`deleted_at IS NULL` — le righe eliminate tramite soft-delete non possono più essere modificate
o eliminate definitivamente in modo silenzioso attraverso il percorso generico. `softDelete`/`restore`/`hardDelete`
eseguono l'opt-out internamente (`softDelete` rimane idempotente).

### I nomi delle CTE sono esclusi dall'intercettazione dei plugin {#cte-names-are-excluded-from-plugin-interception}

In precedenza `executor.with('t', qb => ...)` trattava `t` come una tabella reale —
soft-delete emetteva `t.deleted_at` (SQL non valido). I corpi delle CTE vengono comunque
intercettati; i nomi delle CTE registrati vengono saltati. La forma con callback per il nome
(`with(cte => cte('name')...)`) non ha un nome noto staticamente e non viene
tracciata.

### I repository ORM mantengono i plugin all'interno delle transazioni {#orm-repositories-keep-plugins-inside-transactions}

`repo.withTransaction(trx)` su un repository creato tramite `createORM` restituiva
un repository **privo di plugin** — nessun metodo di soft-delete, nessun timestamp,
nessuna riga di audit, nessun controllo RLS, il tutto silenziosamente. Ora riesegue l'intera catena di estensione
dei plugin su una transazione avvolta dai plugin.

## Promemoria sul pattern consigliato {#recommended-pattern-reminder}

`repo.transaction(fn)` passa alla callback una `Transaction` raw di kysely. Le chiamate sul
repository **esterno** all'interno della callback restano legate all'executor di base —
sfuggono alla transazione e, dato il rigido mutex a connessione singola di kysely 0.29,
mandano in deadlock SQLite. Ricollega sempre l'istanza:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Modifiche ai pacchetti {#packaging-changes}

- `@kysera/executor` è ora una peer dependency **obbligatoria** di soft-delete / timestamps /
  audit / rls (tutti e quattro importano valori a runtime da esso; le installazioni senza di esso
  fallivano al momento dell'import).
- `RLSPluginOptionsSchema` è stato spostato dall'entry point principale di `@kysera/rls` a
  `@kysera/rls/schema` — l'entry point principale non importa più direttamente `zod`
  (che è una peer dependency opzionale), in linea con gli altri plugin.
