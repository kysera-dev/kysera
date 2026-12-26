---
title: "Przewodnik migracji v0.8 → v0.9"
description: "Aktualizacja Kysera z wersji v0.8 do v0.9 (kysely 0.29)"
slug: "/pl/docs/guides/migration-v09"
locale: "pl"
canonicalId: "guides/migration-v09"
canonicalSha256: "e4d25adcf74e8460"
---

# Przewodnik migracji: v0.8 → v0.9 {#migration-guide-v0-8-v0-9}

Wersja v0.9 przenosi zestaw narzędzi na **kysely 0.29**, wzmacnia warstwę
operatorów zapytań oraz zamyka kilka luk powodujących ciche błędy, wykrytych
podczas pełnego audytu kodu. Większość aplikacji można zaktualizować bez zmian
w kodzie — poniższe zmiany niekompatybilne wstecz to poprawki zachowań, które
już wcześniej były nieprawidłowe lub niebezpieczne.

## Wymagania {#requirements}

| Wymaganie | v0.8 | v0.9 |
| --------- | ---- | ---- |
| kysely (peer) | >=0.28.14 | **>=0.29.0** |
| Node.js | >=20 | **>=22** |
| TypeScript | ^6.0.2 | ^6.0.3 |

Najważniejsze nowości Kysely 0.29 istotne dla użytkowników Kysera: pomocniki
czasu kompilacji `$pickTables`/`$omitTables`, kontrolowane transakcje w całym
API, anulowanie zapytań przez `AbortSignal` oraz przeniesienie eksportów
migracji do `'kysely/migration'` (Kysera dostarcza własny mechanizm uruchamiania
migracji — w przypadku `@kysera/migrations` zmiany importów nie są wymagane).

## Poprawki zachowań niekompatybilne wstecz {#breaking-behavior-corrections}

### 1. Nieprawidłowe wartości operatorów rzucają teraz wyjątek (`InvalidOperatorValueError`) {#1-malformed-operator-values-now-throw-invalidoperatorvalueerror}

Poprzednio poprawny operator z nieprawidłowo sformułowaną wartością po cichu
**pomijał filtr** i zwracał całą tabelę:

```typescript
// v0.8: returned ALL rows (filter silently dropped!)
// v0.9: throws InvalidOperatorValueError
await repo.find({ where: { age: { $between: [30] } } })      // needs [min, max]
await repo.find({ where: { age: { $isNull: 'yes' } } })      // needs boolean
await repo.find({ where: { name: { $contains: null } } })    // needs string
await repo.find({ where: { age: { $in: 'oops' } } })         // needs array
```

Jeśli Twój kod polegał na poprzednim zachowaniu, popraw wartość operatora —
nigdy nie filtrował on tego, czego oczekiwałeś.

### 2. `$ne` / `$nin` stosują teraz semantykę NULL z MongoDB {#2-ne--nin-now-follow-mongodb-null-semantics}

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

`$in: [x, null]` dopasowuje teraz również wiersze z wartością NULL.

### 3. `$ilike` jest przenośny między dialektami {#3-ilike-is-portable}

`$ilike` kompiluje się do `LOWER(col) LIKE LOWER(pattern)` i działa w każdym
dialekcie (poprzednio generował słowo kluczowe `ILIKE` specyficzne dla
PostgreSQL, co powodowało błędy w MySQL/SQLite/MSSQL). Użytkownicy PostgreSQL
potrzebujący natywnego `ILIKE` (np. dla indeksów trigramowych) powinni użyć
warstwy DAL lub surowego Kysely.

### 4. `orderBy` i dynamiczne nazwy kolumn są walidowane {#4-orderby-and-dynamic-column-names-are-validated}

Wywołanie `paginate({ orderBy: 'name desc' })` było wcześniej przekazywane dalej
i na niektórych dialektach po cichu sortowało nieprawidłowo; teraz rzuca
wyjątek. Kolumnę i kierunek sortowania należy przekazywać osobno:
`paginate({ orderBy: 'name', orderDirection: 'desc' })`.

Walidacja nazw kolumn nie zależy już od `NODE_ENV`: sprawdzanie poprawności
kształtu identyfikatora uruchamia się zawsze (jest tanie), a ścisłe sprawdzanie
względem białej listy działa po przekazaniu `allowedColumns`. Środowiska
deweloperskie i produkcyjne zachowują się teraz identycznie.

### 5. Poprawki `withTransaction` w DAL: `isolationLevel`, zagnieżdżanie z zakresem schematu {#5-dal-withtransaction-fixes-isolationlevel-schema-scoped-nesting}

Naprawiono dwa ciche błędy w `@kysera/dal`:

- `withTransaction(db, fn, { isolationLevel })` rzeczywiście ustawia teraz
  poziom izolacji. Buildery Kysely są niemutowalne — poprzedni kod odrzucał
  builder zwracany przez `setIsolationLevel()`, przez co każda transakcja
  działała z domyślnym poziomem izolacji dialektu, mimo że wyglądała na
  skonfigurowaną.
- Kontekst ograniczony do schematu utworzony wewnątrz transakcji
  (`createContext(ctx.db.withSchema(...), ...)`) nie traci już wykrywania
  transakcji: zagnieżdżone `withTransaction` na nim otwiera teraz poprawnie
  **savepoint** zamiast próbować rozpocząć drugą transakcję najwyższego poziomu
  (kysely 0.29 odrzuca taką próbę, a jednowątkowy SQLite ulegał zakleszczeniu).

### 6. `testWithIsolation` używa `setIsolationLevel` z Kysely {#6-testwithisolation-uses-kyselys-setisolationlevel}

Funkcja `testWithIsolation` z `@kysera/testing` nie wykonuje już surowego
zapytania `SET TRANSACTION ISOLATION LEVEL` (które zawodziło wewnątrz aktywnych
transakcji MySQL i było błędem składni w SQLite). Teraz deleguje to do
świadomego dialektu buildera transakcji w Kysely.

## Nowe możliwości {#new-capabilities}

### Executor obejmuje każde API instancji pochodnych (w tym kysely 0.29) {#executor-covers-every-derived-instance-api-incl-kysely-029}

Wtyczki nie są już po cichu gubione w następujących metodach:

- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()`
- `withPlugin()` / `withoutPlugins()`
- `transaction().setIsolationLevel(...).setAccessMode(...)` (poprzednio
  udostępniana była tylko metoda `execute`)
- kontrolowane transakcje `startTransaction()`, w tym te pochodne dla
  punktów zapisu (savepoint)
- wywołania zwrotne `connection()`
- bezpośrednia forma wyrażenia CTE `with(name, query)` (nowość w kysely 0.29)

Natywne gettery `#private` (`db.schema`, introspekcja) działają teraz poprawnie
przez proxy — wywołanie `executor.schema.createTable(...)` wcześniej rzucało
`Cannot read private member`.

### Referencje do tabel z aliasami są bezpieczne {#aliased-table-references-are-safe}

`selectFrom('users as u')` powodowało wcześniej awarię soft-delete
(nieprawidłowy SQL) lub — co gorsza — po cichu pomijało filtry wtyczek, gdy
ustawiono listę dozwolonych tabel `tables:`. Wtyczki otrzymują teraz bazową
nazwę tabeli oraz `context.alias` / `context.tableExpression`, a wbudowane
wtyczki kwalifikują swoje warunki za pomocą aliasu. Forma tablicowa dla
`crossJoin` aplikuje wtyczki dla każdego wpisu.

Autorzy własnych wtyczek: kwalifikujcie warunki kolumn za pomocą
`context.alias ?? context.table`.

### Blokada doradcza (advisory lock) w runnerze migracji {#migration-runner-advisory-lock}

Równoległe wdrożenia nie uruchamiają już migracji podwójnie: runner zakłada
blokadę `pg_try_advisory_lock` w PostgreSQL lub `GET_LOCK` w MySQL wokół
każdego uruchomienia (domyślnie `advisoryLock: true`, `lockTimeoutMs: 60000`).
Zobacz [przewodnik po migracjach](/pl/docs/guides/migrations#concurrent-deployments-advisory-lock).

### `detectDialect` rozpoznaje rzeczywiste instancje SQLite/MSSQL {#detectdialect-identifies-real-sqlitemssql-instances}

Wykrywanie opiera się teraz na stylu symboli zastępczych parametrów
(`$1` / `?` / `@1`), który jest jednoznaczny w kompilatorach Kysely.
Rzeczywiste instancje SQLite były wcześniej rozpoznawane jako `postgres`
(oba dialekty używają cudzysłowów dla identyfikatorów), co przekazywało
wtyczkom w SQLite błędne formaty znaczników czasu.

### Poprawki adaptera MySQL (`@kysera/dialects`) {#mysql-adapter-fixes-kyseradialects}

- `getTables` / `getTableColumns` obsługują wielkie litery kluczy wyników
  `information_schema` w MySQL 8 (wcześniej zwracały wpisy `undefined`).
- `getDatabaseSize` konwertuje ciągi znaków DECIMAL/BIGINT zwracane przez
  sterowniki na liczby (dotyczy również adaptera PostgreSQL).

## Wzmocnienie bezpieczeństwa (warstwa wtyczek) {#security-hardening-plugin-layer}

### RLS egzekwuje teraz polityki filtrowania w mutacjach na ścieżce DAL {#rls-now-enforces-filter-policies-on-dal-path-mutations}

Wcześniej `executor.updateTable(...)` / `executor.deleteFrom(...)` (ścieżka
DAL) nie przechodziły **żadnego sprawdzenia RLS** — kontekst najemcy 1 mógł
nadpisać lub usunąć wiersze najemcy 2. Polecenia UPDATE i DELETE otrzymują
teraz na poziomie SQL te same predykaty filtrujące co SELECT; w przypadku braku
kontekstu (oraz `allowUnfilteredQueries: false`) dopasowują zero wierszy.

**Ograniczenie INSERT:** polecenie INSERT nie ma klauzuli WHERE, którą można
zawęzić. Sprawdzenia polityk na poziomie wartości (`allow`/`validate`) działają
w wrapperach repozytoriów — kieruj operacje wstawiania przez repozytoria lub
używaj natywnego RLS bazy danych jako dodatkowego zabezpieczenia.

### soft-delete: metody „with deleted” nie omijają już innych wtyczek {#soft-delete-with-deleted-methods-no-longer-bypass-other-plugins}

`findAllWithDeleted()` / `findWithDeleted()` / `findDeleted()` / `restore()` /
`hardDelete()` korzystały z surowej instancji Kysely, po cichu omijając
**każdą** wtyczkę — w połączeniu z RLS prowadziło to do wycieku wierszy
innych najemców. Teraz używają wyłączenia o ograniczonym zakresie
(`withPluginMetadata(executor, { includeDeleted: true })` z `@kysera/executor`):
pomijany jest wyłącznie predykat soft-delete, natomiast RLS i pozostałe
wtyczki pozostają egzekwowane.

### soft-delete zawęża UPDATE/DELETE {#soft-delete-narrows-updatedelete}

Ogólne aktualizacje i usunięcia wykonywane przez executor zawierają teraz
warunek `deleted_at IS NULL` — wiersze oznaczone jako miękko usunięte nie mogą
już być po cichu modyfikowane ani trwale usuwane przez ścieżkę ogólną.
`softDelete`/`restore`/`hardDelete` wyłączają ten warunek wewnętrznie
(`softDelete` pozostaje idempotentne).

### Nazwy CTE są wykluczone z przechwytywania przez wtyczki {#cte-names-are-excluded-from-plugin-interception}

`executor.with('t', qb => ...)` traktowało wcześniej `t` jako prawdziwą tabelę
— soft-delete generowało `t.deleted_at` (nieprawidłowy SQL). Ciała CTE nadal
są przechwytywane, ale zarejestrowane nazwy CTE są pomijane. Forma
callbackowa budująca nazwę (`with(cte => cte('name')...)`) nie ma statycznie
znanej nazwy i nie jest śledzona.

### Repozytoria ORM zachowują wtyczki wewnątrz transakcji {#orm-repositories-keep-plugins-inside-transactions}

Wywołanie `repo.withTransaction(trx)` na repozytorium utworzonym przez
`createORM` zwracało wcześniej repozytorium **pozbawione wtyczek** — po cichu
znikały metody soft-delete, znaczniki czasu, wiersze audytu i sprawdzenia RLS.
Teraz ponownie uruchamia pełny łańcuch rozszerzeń wtyczek na transakcji
opakowanej przez wtyczki.

## Przypomnienie zalecanego wzorca {#recommended-pattern-reminder}

`repo.transaction(fn)` przekazuje do callbacku surową instancję `Transaction`
z Kysely. Wywołania na **zewnętrznym** repozytorium wewnątrz callbacku
pozostają powiązane z bazowym executorem — uciekają poza transakcję, a od
czasu wprowadzenia ścisłego jednowątkowego muteksu połączeń w kysely 0.29
powodują zakleszczenie w SQLite. Zawsze powiązuj ponownie:

<!-- doc-snippet: skip -->
```typescript
await repo.transaction(async trx => {
  const txRepo = repo.withTransaction(trx)
  return txRepo.bulkUpdate(updates)
})
```

## Zmiany w pakietach {#packaging-changes}

- `@kysera/executor` jest teraz **wymaganą** zależnością równorzędną (peer
  dependency) pakietów soft-delete / timestamps / audit / rls (wszystkie cztery
  importują z niego wartości czasu wykonania; instalacje bez niego kończyły się
  błędem w momencie importu).
- `RLSPluginOptionsSchema` przeniesiono z głównego punktu wejścia `@kysera/rls`
  do `@kysera/rls/schema` — główny punkt wejścia nie wymusza już importu `zod`
  (który jest opcjonalną zależnością równorzędną), zgodnie z pozostałymi
  wtyczkami.
