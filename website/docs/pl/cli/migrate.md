---
title: "migrate"
description: "Polecenia migracji bazy danych"
slug: "/pl/docs/cli/migrate"
locale: "pl"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

Zarządzanie migracjami bazy danych. To grupa poleceń, z której będziesz korzystać na co dzień: utworzysz plik migracji, zastosujesz go, sprawdzisz stan bazy danych, a gdy coś pójdzie nie tak — wycofasz zmiany, zaadoptujesz istniejący schemat lub zweryfikujesz spójność. Narzędzie jest zbudowane bezpośrednio na silniku [@kysera/migrations](/pl/docs/api/migrations), dzięki czemu aplikacja korzystająca z biblioteki oraz CLI współdzielą to samo zachowanie i tę samą tabelę śledzenia.

## Szybki przegląd {#quick-reference}

| Polecenie  | Opis                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------- |
| `create`   | Utwórz nowy plik migracji                                                                     |
| `up`       | Uruchom oczekujące migracje                                                                   |
| `down`     | Wycofaj migracje (domyślnie: najnowszą)                                                       |
| `status`   | Pokaż wykonane i oczekujące migracje                                                          |
| `list`     | Wyświetl listę wszystkich migracji                                                            |
| `baseline` | Oznacz migracje jako wykonane bez ich uruchamiania                                            |
| `verify`   | Zweryfikuj zgodność wykonanych migracji z plikami na dysku (rozbieżność sum kontrolnych)      |
| `reset`    | Wycofaj wszystkie migracje (niebezpieczne!)                                                   |
| `fresh`    | Usuń wszystkie tabele i uruchom migracje ponownie (niebezpieczne!)                            |

## Jak przebiega śledzenie i blokowanie uruchomień {#how-runs-are-tracked-and-locked}

- **Tabela śledzenia** — wykonane migracje są zapisywane w tabeli `migrations` (konfigurowalnej przez `migrations.tableName`): `name` jako klucz główny, `executed_at` oraz opcjonalna (nullable) kolumna `checksum`, którą CLI utrzymuje na potrzeby `verify`. Struktura jest zgodna z tabelami tworzonymi bezpośrednio przez `@kysera/migrations` (kolumna sumy kontrolnej jest dodawana w miejscu) oraz z tabelami ze starszych wersji CLI (ich dodatkowe kolumny są nadal wypełniane).
- **Blokady doradcze (advisory locks)** — w bazach PostgreSQL i MySQL współbieżne uruchomienia są szeregowane za pomocą bazodanowej blokady doradczej (SQLite z natury obsługuje tylko jednego zapisującego naraz). Drugie uruchomienie `kysera migrate up` czeka maksymalnie `migrations.lockTimeout` (domyślnie 10s), po czym kończy się błędem o kodzie `MIGRATION_LOCKED` — migracje nigdy nie wykonują się z przeplotem. Możesz to wyłączyć przez `migrations.lockTable: false` (niebezpieczne).
- **Atomowe księgowanie** — każda migracja wykonuje się w transakcji *razem z* wpisem do tabeli śledzenia, więc awaria w trakcie uruchomienia nie może pozostawić zastosowanej, lecz niezarejestrowanej migracji.
- **Operacje tylko do odczytu** — `status`, `list`, `verify` oraz każde `--dry-run` nie wykonują żadnych zapisów; nie tworzą nawet tabeli śledzenia.

## Pliki migracji {#migration-files}

Pliki znajdują się w katalogu `migrations.directory` (domyślnie `./migrations`) i mają nazwy w formacie `YYYYMMDDHHMMSS_name.ts` — są wykonywane w kolejności nazw plików, a wykrywane są rozszerzenia `.ts`, `.js` i `.mjs`. Każda migracja musi eksportować zarówno `up`, jak i `down`:

```typescript title="migrations/20260802140146_create_users.ts" example
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

Migracje w TypeScript są importowane bezpośrednio — bez etapu budowania. Opiera się to na mechanizmie usuwania typów (type stripping) w Node (CLI wymaga Node >= 22.18, w którym funkcja ta jest dostępna; Bun również działa), dlatego ogranicz migracje do wymazywalnej składni TypeScript: adnotacje typów są w porządku, natomiast `enum` i `namespace` już nie. Dwa pliki o tej samej nazwie bazowej (np. kopie `.ts` i `.js`) powodują błąd.

## create {#create}

Utwórz nowy plik migracji. Prefiks ze znacznikiem czasu jest generowany automatycznie.

```bash
kysera migrate create add_users_table
```

**Opcje:**

| Opcja                   | Opis                                                                            |
| ----------------------- | ------------------------------------------------------------------------------- |
| `-d, --dir <path>`      | Katalog migracji (domyślnie: `./migrations`)                                    |
| `--directory <path>`    | Alias dla `--dir`                                                               |
| `-t, --template <type>` | Szablon migracji (domyślnie: `default`)                                         |
| `--ts` / `--no-ts`      | Generuj TypeScript (domyślnie) lub JavaScript                                   |
| `--table <name>`        | Nazwa tabeli dla szablonów opartych na tabeli                                   |
| `--columns <list>`      | Rozdzielona przecinkami lista definicji kolumn (`name:type:nullable:default`)   |
| `--json`                | Zwróć `{ name, filename, path, template, timestamp }` jako JSON                 |

:::note
`migrate create` akceptuje `--dir` lub `--directory`. Gdy podano obie opcje, pierwszeństwo ma jawne `--dir`. To polecenie ignoruje ustawienie `migrations.directory`. Wszystkie pozostałe polecenia `migrate` respektują konfigurację.
:::

**Szablony:** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. Szablony `alter-table`, `add-columns`, `drop-columns` i `add-foreign-key` wymagają opcji `--table`; `create-table` wyprowadza nazwę tabeli z nazwy migracji (`add_posts` → `posts`), gdy `--table` zostanie pominięte.

W przypadku `seed-data` podaj `--table` i uzupełnij wiersze w `up`. Wygenerowana funkcja `down` rzuca wyjątek, dopóki nie zastąpisz jej zabezpieczenia wycofaniem ograniczonym dokładnie do tych wierszy. Zapisz stabilne identyfikatory i przetestuj oba kierunki na odizolowanej bazie danych przed zastosowaniem migracji.

**Przykłady:**

```bash
# Empty up/down skeleton
kysera migrate create add_users_table

# Create-table skeleton with columns
kysera migrate create create_posts --template create-table --table posts \
  --columns "title:varchar(255),body:text:nullable,views:integer::0"

# JavaScript migration
kysera migrate create add_flags --no-ts
```

## up {#up}

Uruchom oczekujące migracje, od najstarszej.

```bash
kysera migrate up
```

**Opcje:**

| Opcja                  | Opis                                                         |
| ---------------------- | ------------------------------------------------------------ |
| `-t, --to <migration>` | Migruj w górę do określonej migracji (włącznie)              |
| `--steps <number>`     | Liczba migracji do uruchomienia                              |
| `--count <number>`     | Alias dla `--steps`                                          |
| `--dry-run`            | Pokaż plan wykonania bez modyfikowania bazy danych           |
| `-v, --verbose`        | Pokaż szczegółowe dane wyjściowe                           |
| `-c, --config <path>`  | Ścieżka do pliku konfiguracyjnego                           |
| `--json`               | Zwróć wyniki jako JSON                                       |
| `-s, --schema <name>`  | Nazwa schematu PostgreSQL (domyślnie: `public`)              |

**Przykłady:**

```bash
# Run everything pending
kysera migrate up

# Only the next two
kysera migrate up --steps 2

# Everything up to and including a target
kysera migrate up --to 20260802140146_add_posts

# See the plan first
kysera migrate up --dry-run
```

Postęp trafia na `stderr`, po jednym wierszu na migrację:

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**Struktury JSON** — rzeczywiste uruchomienie zwraca `{ executed, count, duration, dryRun: false }`; uruchomienie próbne (`--dry-run`) zwraca plan:

```bash
$ kysera migrate up --dry-run --json
{
  "dryRun": true,
  "count": 2,
  "plan": [
    { "name": "20260802140146_add_posts", "path": "/work/my-app/migrations/20260802140146_add_posts.ts" },
    { "name": "20260802140146_add_users", "path": "/work/my-app/migrations/20260802140146_add_users.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

Jeśli migracja zakończy się niepowodzeniem, wykonywanie zatrzymuje się w tym miejscu (już zastosowane migracje pozostają zastosowane — każda działa we własnej transakcji), a błąd wymienia dokładnie, które migracje zostały zastosowane przed awarią, które pozostały do wykonania, oraz ścieżkę do pliku, który zawiódł.

:::note{title="Flaga up --force została usunięta"}
Starsze wersje CLI miały flagę `up --force`; przebudowany silnik nie ma trybu wymuszania dla `up` — napraw wadliwą migrację i uruchom polecenie ponownie.
:::

## down {#down}

Wycofaj migracje, od najnowszej. **Domyślnie wycofywana jest tylko jedna, najnowsza migracja.**

```bash
kysera migrate down
```

**Opcje:**

| Opcja                  | Opis                                                         |
| ---------------------- | ------------------------------------------------------------ |
| `--steps <number>`     | Liczba migracji do wycofania                                 |
| `--count <number>`     | Alias dla `--steps`                                          |
| `-t, --to <migration>` | Wycofaj wszystko *po* wskazanej migracji                     |
| `--all`                | Wycofaj wszystkie migracje                                   |
| `--dry-run`            | Pokaż plan wycofania bez modyfikowania bazy danych           |
| `-v, --verbose`        | Pokaż szczegółowe dane wyjściowe                           |
| `-c, --config <path>`  | Ścieżka do pliku konfiguracyjnego                           |
| `--force`              | Pomiń pytanie o potwierdzenie (używane przez `--all`)        |
| `--json`               | Zwróć wyniki jako JSON                                       |
| `-s, --schema <name>`  | Nazwa schematu PostgreSQL (domyślnie: `public`)              |

**Przykłady:**

```bash
# Rollback the most recent migration (no prompt)
kysera migrate down

# Rollback the last three
kysera migrate down --steps 3

# Rollback everything applied after a target (the target itself stays)
kysera migrate down --to 20260802140146_add_posts

# Rollback everything — prompts in a terminal, requires --force headless
kysera migrate down --all --force

# Preview
kysera migrate down --dry-run
```

**Struktury JSON** — `{ rolledBack, count, duration, dryRun: false }` dla rzeczywistego uruchomienia; uruchomienie próbne ma taką samą strukturę `{ dryRun: true, count, plan, table, dialect }` jak `up --dry-run --json`.

:::warning{title="Semantyka wycofywania"}
- `down` bez opcji wycofuje dokładnie **jedną** migrację — i robi to bez pytania o potwierdzenie. Użyj najpierw `--dry-run`, jeśli nie masz pewności, co znajduje się na szczycie.
- `--to <name>` wycofuje wszystko, co zostało wykonane *po* `<name>`, pozostawiając samą migrację `<name>` zastosowaną.
- `--all` jest zabezpieczone: w trybie TTY wyświetla monit o potwierdzenie, a w CI/potokach/trybie JSON **kończy się błędem**, chyba że podano `--force` — operacje destrukcyjne nigdy nie wykonują się automatycznie.
- Jeśli plik zarejestrowanej migracji został usunięty, `down` odmawia działania (`FILE_NOT_FOUND`), zamiast po cichu go pomijać i doprowadzić do rozsynchronizowania schematu oraz tabeli śledzenia. Przywróć plik albo zaadoptuj bieżący stan za pomocą `baseline`.
:::

## status {#status}

Pokaż wykonane i oczekujące migracje. Operacja tylko do odczytu.

```bash
kysera migrate status
```

**Opcje:**

| Opcja                 | Opis                                                  |
| --------------------- | ----------------------------------------------------- |
| `--json`              | Zwróć wynik jako JSON                                 |
| `-v, --verbose`       | Pokaż szczegóły dialektu/schematu/katalogu/tabeli     |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                    |
| `-s, --schema <name>` | Nazwa schematu PostgreSQL (domyślnie: `public`)       |

Wyjście tekstowe wyświetla wykonane migracje (ze znacznikami czasu, oznaczając każdą, której plik zniknął) oraz migracje oczekujące. Struktura JSON jest stabilna dla narzędzi CI:

```bash
$ kysera migrate status --json
{
  "total": 2,
  "executed": [
    {
      "name": "20260802140146_add_posts",
      "executedAt": "2026-08-02T08:01:47.000Z",
      "checksum": "818423de0f33a778218558a64d0524c3e95193aa..."
    }
  ],
  "pending": [
    { "name": "20260802150000_add_comments", "path": "/work/my-app/migrations/20260802150000_add_comments.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

Z flagami `--verbose --json` dodawany jest obiekt `database` (dialekt, schemat, połączenie) — ciąg połączenia ma zawsze zamaskowane dane uwierzytelniające.

## list {#list}

Wyświetl listę migracji, opcjonalnie przefiltrowaną. Operacja tylko do odczytu; działa bez osiągalnej bazy danych, gdy katalog migracji jeszcze nie istnieje (zwraca `[]`).

```bash
kysera migrate list
```

**Opcje:**

| Opcja                 | Opis                                              |
| --------------------- | ------------------------------------------------- |
| `--pending`           | Pokaż tylko oczekujące migracje                   |
| `--executed`          | Pokaż tylko wykonane migracje                     |
| `--json`              | Zwróć wynik jako JSON                             |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                |
| `-s, --schema <name>` | Nazwa schematu PostgreSQL (domyślnie: `public`)   |

`list --json` zwraca płaską **tablicę** — po jednym wpisie na migrację:

```bash
$ kysera migrate list --json
[
  {
    "name": "20260802140146_add_posts",
    "timestamp": "20260802140146",
    "status": "executed",
    "executedAt": "2026-08-02T08:01:47.000Z",
    "path": "/work/my-app/migrations/20260802140146_add_posts.ts"
  }
]
```

## baseline {#baseline}

Oznacz migracje jako wykonane **bez ich uruchamiania** — do adaptacji schematu, który już istnieje (utworzonego ręcznie, przez inne narzędzie lub przez przywrócenie bazy danych).

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**Opcje:**

| Opcja                 | Opis                                                  |
| --------------------- | ----------------------------------------------------- |
| `--all`               | Oznacz jako baseline wszystkie oczekujące migracje    |
| `-v, --verbose`       | Pokaż szczegółowe dane wyjściowe                    |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                    |
| `--json`              | Zwróć wyniki jako JSON                                |
| `-s, --schema <name>` | Nazwa schematu PostgreSQL (domyślnie: `public`)       |

Nazwy już wykonanych migracji są pomijane (raportowane, ale nie stanowią błędu); nieznane nazwy powodują błąd z listą dostępnych migracji. Struktura JSON: `{ marked, skipped, count, table, dialect }`.

**Typowy przepływ — adaptacja istniejącej bazy danych:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

Porównuje wykonane migracje z plikami na dysku za pomocą sum kontrolnych SHA-256 zapisanych w momencie wykonania. Stanowi to ochronę przed nadpisywaniem historii: zmodyfikowanie pliku migracji *po* jej uruchomieniu oznacza, że plik nie odpowiada już temu, co faktycznie zostało zastosowane w bazie danych.

```bash
kysera migrate verify
```

**Opcje:**

| Opcja                 | Opis                                                                             |
| --------------------- | -------------------------------------------------------------------------------- |
| `--update`            | Zapisuje bieżące sumy kontrolne plików dla wykonanych wpisów, które ich nie mają |
| `-v, --verbose`       | Wyświetla szczegółowe dane wyjściowe                                             |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                                                |
| `--json`              | Zwraca wyniki w formacie JSON                                                    |
| `-s, --schema <name>` | Nazwa schematu PostgreSQL (domyślnie: `public`)                                  |

Trzy rodzaje wykrytych niezgodności:

| Rodzaj             | Znaczenie                                                                                  | Powoduje błąd           |
| ------------------ | ------------------------------------------------------------------------------------------ | ----------------------- |
| `modified`         | Zawartość pliku różni się od sumy kontrolnej zapisanej podczas wykonania                   | Tak                     |
| `missing_file`     | Brakuje pliku wykonanej migracji                                                           | Tak                     |
| `unknown_checksum` | Wpis pochodzi sprzed wprowadzenia sum kontrolnych (starsze CLI lub zapis przez bibliotekę) | Nie (tylko ostrzeżenie) |

W przypadku rozbieżności polecenie kończy działanie z kodem `1` oraz kodem błędu `MIGRATION_DRIFT`. Wpisy bez sum kontrolnych mogą przejąć bieżące skróty plików za pomocą flagi `--update` (istniejące niezgodne sumy kontrolne nigdy nie są nadpisywane).

```bash
$ kysera migrate verify --json
{
  "ok": true,
  "checked": 2,
  "pending": 0,
  "adopted": [],
  "issues": [],
  "table": "migrations",
  "dialect": "postgres"
}
```

## reset {#reset}

Wycofuje **wszystkie** migracje. Opcjonalnie uruchamia je ponownie oraz wykonuje seedowanie.

```bash
kysera migrate reset --force
```

**Opcje:**

| Opcja                 | Opis                                            |
| --------------------- | ----------------------------------------------- |
| `--force`             | Pomija prośbę o potwierdzenie                   |
| `--run`               | Uruchamia migracje ponownie po resecie          |
| `--seed`              | Uruchamia seedy po resecie                      |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                |
| `-v, --verbose`       | Wyświetla szczegółowe dane wyjściowe            |
| `--json`              | Zwraca wyniki w formacie JSON                   |
| `-s, --schema <name>` | Nazwa schematu PostgreSQL (domyślnie: `public`) |

## fresh {#fresh}

Usuwa **wszystkie tabele** w schemacie (nie tylko te utworzone przez migracje), a następnie uruchamia wszystkie migracje od zera.

```bash
kysera migrate fresh --force
```

**Opcje:**

| Opcja                 | Opis                                            |
| --------------------- | ----------------------------------------------- |
| `--seed`              | Uruchamia seedy po zakończeniu migracji         |
| `--force`             | Pomija prośbę o potwierdzenie                   |
| `-c, --config <path>` | Ścieżka do pliku konfiguracyjnego                |
| `-v, --verbose`       | Wyświetla szczegółowe dane wyjściowe            |
| `--json`              | Zwraca wyniki w formacie JSON                   |
| `-s, --schema <name>` | Nazwa schematu PostgreSQL (domyślnie: `public`) |

:::danger{title="reset i fresh usuwają dane"}
`reset` wykonuje każdą metodę `down()` w odwrotnej kolejności; `fresh` usuwa każdą tabelę w docelowym schemacie (CASCADE w PostgreSQL), w tym tabele nieutworzone przez żadną migrację. Oba polecenia pytają o potwierdzenie w trybie TTY i **kończą się błędem bez flagi `--force`** w środowisku bezinteraktywnym. Najpierw wykonaj kopię zapasową (`kysera db dump -o backup.sql`).
:::

## Receptury CI {#ci-recipes}

```bash
# Fail the pipeline when migrations are pending
test "$(kysera migrate status --json | jq '.pending | length')" -eq 0

# Detect migration-history tampering
kysera migrate verify        # exits 1 on drift

# Review what a deploy would do
kysera migrate up --dry-run --json | jq -r '.plan[].name'

# Apply, with machine-readable result
kysera migrate up --json
```

Równoległe zadania wdrożeniowe są bezpieczne w PostgreSQL/MySQL: blokada doradcza sprawia, że drugi proces czeka, a następnie kończy działanie z błędem `MIGRATION_LOCKED` (obecnym również jako `error.code` na wyjściu stderr w trybie `--json`), jeśli pierwszy proces nadal działa po upływie `migrations.lockTimeout`.

## Schematy multi-tenant {#multi-tenant-schemas}

Każde podpolecenie akceptuje flagę `-s, --schema <name>`, aby działać na schemacie PostgreSQL innym niż `public` — każdy schemat otrzymuje własną tabelę śledzenia migracji. Kolejność pierwszeństwa: flaga `--schema` > `migrations.schema` > `database.schema` > `public`. Zobacz [schema](/pl/docs/cli/schema), aby dowiedzieć się, jak przygotowywać schematy najemców.

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## Zobacz także {#see-also}

- [@kysera/migrations](/pl/docs/api/migrations) — biblioteka wykonująca migracje, na której bazuje CLI
- [db](/pl/docs/cli/db) — zrzut i przywracanie bazy przed operacjami destrukcyjnymi
- [doctor](/pl/docs/cli/doctor) — zawiera sprawdzenie stanu migracji
- [Konfiguracja](/pl/docs/cli/configuration) — ustawienia `migrations.*`
