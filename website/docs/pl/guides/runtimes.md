---
title: "Node.js, Bun i Deno"
description: "Uruchamianie Kysera w środowiskach uruchomieniowych JavaScript — co jest gwarantowane, co jest testowane i jak skonfigurować poszczególne środowiska"
slug: "/pl/docs/guides/runtimes"
locale: "pl"
canonicalId: "guides/runtimes"
canonicalSha256: "9f3b439b06d4415c"
---

# Node.js, Bun i Deno {#node-js-bun-and-deno}

Kysera celuje we wszystkie trzy serwerowe środowiska uruchomieniowe JavaScript. Ten przewodnik wyjaśnia, co „wielośrodowiskowość” (cross-runtime) konkretnie oznacza w kontekście tych pakietów, które elementy są specyficzne dla środowiska (głównie sterowniki) oraz jak uruchomić projekt w każdym z nich.

## Co oznacza tu wielośrodowiskowość {#what-cross-runtime-means-here}

- **Tylko ESM.** Każdy pakiet publikuje `"type": "module"` wyłącznie z eksportami ESM — bez kompilacji CommonJS.
- **Kompilacje niezależne od platformy.** Pakiety są budowane jako czysty, nowoczesny kod ESM bez wbudowanych shimów specyficznych dla Node ani warstwy zgodności CJS; wszystko, co zależy od środowiska (moduły wbudowane Node, sterowniki baz danych), pozostaje poza bundlem.
- **Kysely jest zależnością równorzędną (peer dependency) dla 13 bibliotek.** Zainstaluj je obok sterownika dla swojej bazy danych. CLI deklaruje Kysely i obsługiwane przez siebie sterowniki bezpośrednio.
- **Moduły wbudowane Node są używane oszczędnie i z prefiksem `node:`**, który rozwiązują zarówno Node, Bun, jak i Deno:
  - `node:crypto` obsługuje podpisywaną paginację kursorową w `@kysera/core/cursor-crypto` oraz walidację klucza publicznego w CLI i `@kysera/testing`.
  - `node:async_hooks` — `AsyncLocalStorage` w `@kysera/rls` do propagacji kontekstu. Obsługiwane przez wszystkie trzy środowiska.
- **Wykrywanie środowiska zamiast założeń** tam, gdzie środowiska faktycznie się różnią: `getEnv` (poniżej) dla zmiennych środowiskowych oraz pomocniki zamykania procesu z `@kysera/infra`, które sprawdzają obsługę sygnałów procesu i w razie jej braku przechodzą na ostrzeżenie oraz ręczne zamykanie (`createShutdownController`).

Biblioteki deklarują **Node.js >= 22** oraz **Bun >= 1.0**. CLI oraz generowane przez nie projekty wymagają **Node.js >= 22.18.0**. Deno nie ma odpowiednika pola `engines`; zakładane są najnowsze wersje Deno z obsługą specyfikatorów `npm:`.

### Przetestowane vs. oczekiwane działanie {#tested-vs-expected-to-work}

Precyzując gwarancje:

- Pełny zestaw testów (jednostkowe + wielobazowe testy integracyjne dla PostgreSQL, MySQL i SQLite) uruchamiany jest pod **Node.js**; CI wykorzystuje Node 22.x i 24.x.
- **Bun** i **Deno** są weryfikowane tym samym testem dymnym (smoke test: `test/runtime-compatibility.mjs`). Importuje on wszystkie 13 pakietów w każdym środowisku i sprawdza funkcje wrażliwe na środowisko uruchomieniowe (podpisywanie kursorów `node:crypto`, kontekst RLS `node:async_hooks`):

  ```bash
  pnpm exec xec run test:bun
  pnpm exec xec run test:deno
  ```

- **Sterowniki** baz danych są testowane przez zautomatyzowany zestaw wyłącznie na Node. W środowiskach Bun i Deno poniższe sterowniki powinny działać zgodnie z własnym wsparciem danego środowiska, ale nie wchodzą w skład zautomatyzowanej macierzy testowej tego repozytorium.

## Zmienne środowiskowe: `getEnv` {#environment-variables-getenv}

`getEnv` z `@kysera/core` odczytuje zmienne środowiskowe w dowolnym środowisku — `process.env` w Node.js i Bun, `Deno.env.get()` w Deno — oraz zwraca `undefined` (zamiast rzucać wyjątek) w przeglądarkach lub gdy Deno działa bez flagi `--allow-env`:

```typescript standalone
import { getEnv } from '@kysera/core'

const databaseUrl = getEnv('DATABASE_URL')
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set')
}
```

## Sterowniki to część specyficzna dla środowiska {#drivers-are-the-runtime-specific-part}

Sama Kysera jest niezależna od dialektu; ograniczenia środowiskowe wynikają z dialektów Kysely i używanych przez nie sterowników. Kysely 0.29 dostarcza `PostgresDialect` (`pg`), `MysqlDialect` (`mysql2`), `SqliteDialect` (uchwyty zgodne z `better-sqlite3`) oraz `MssqlDialect` (`tedious` + `tarn`).

| Dialekt / sterownik               | Node.js ≥ 22              | Bun ≥ 1.0                                | Deno                                      |
| --------------------------------- | ------------------------- | ---------------------------------------- | ----------------------------------------- |
| `PostgresDialect` + `pg`          | Testowane w tym repo      | Oczekiwane działanie                     | Oczekiwane działanie przez `npm:pg`       |
| `SqliteDialect` + `better-sqlite3`| Testowane w tym repo      | Oczekiwane działanie (Node-API)          | Niezalecane (natywny dodatek)             |
| `MysqlDialect` + `mysql2`         | Testowane w tym repo      | Oczekiwane działanie                     | Nieujęte tutaj                            |
| `MssqlDialect` + `tedious`        | Obsługiwane               | Nieujęte tutaj                           | Nieujęte tutaj                            |

:::tip

W Bun preferuj `better-sqlite3` dla SQLite — jest to sterownik używany przez zestawy testów tego repozytorium, a Bun ładuje go jako zwykły moduł Node-API. Wbudowany `bun:sqlite` wymaga zewnętrznego dialektu Kysely, którego ten projekt ani nie używa, ani nie testuje; jeśli zdecydujesz się go użyć, samodzielnie zweryfikuj go pod kątem własnego obciążenia.

:::

W Deno unikaj natywnych dodatków: zamiast SQLite wybierz sieciową bazę danych (PostgreSQL przez `npm:pg` to najprostsza ścieżka).

## Konfiguracja startowa dla poszczególnych środowisk {#per-runtime-bootstrap}

Ten sam kod Kysera działa wszędzie; różnią się jedynie import sterownika i konfiguracja połączenia.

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

### Bun (SQLite przez better-sqlite3) {#bun-sqlite-via-better-sqlite3}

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

Uruchom za pomocą `bun run app.ts` — bez etapu kompilacji; Bun wykonuje TypeScript bezpośrednio.

### Deno (PostgreSQL przez specyfikatory npm:) {#deno-postgresql-via-npm-specifiers}

Skieruj plik `.npmrc` swojego projektu na [rejestr Omnitron](/pl/docs/getting-started#prerequisites) przed rozwiązaniem importów `npm:`. Zatwierdź wygenerowany plik blokady Deno w repozytorium.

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

W większych projektach przenieś specyfikatory `npm:` do mapy `imports` w pliku `deno.json`, aby pliki źródłowe używały prostych importów `kysely` / `@kysera/*` i pozostały przenośne między środowiskami.

Dwie uwagi dotyczące Deno:

- `getEnv` wymaga flagi `--allow-env`; bez niej zwraca `undefined` zamiast rzucać wyjątek.
- Deno wymaga prefiksu `node:` przy importach modułów wbudowanych. Opublikowane kompilacje Kysera już to gwarantują — krok po kompilacji przywraca prefiksy usunięte przez bundler — więc `@kysera/core/cursor-crypto` i `@kysera/rls` ładują się bez problemu w Deno.

## Powiązane {#related}

- [Pierwsze kroki](/pl/docs/getting-started)
- [Konfiguracja wielu baz danych](/pl/docs/guides/multi-database) — szczegółowa konfiguracja połączeń dla poszczególnych dialektów
- [Operacje produkcyjne](/pl/docs/guides/production) — health checki, odporność na awarie, zamykanie aplikacji
- [Rozwiązywanie problemów](/pl/docs/guides/troubleshooting)
