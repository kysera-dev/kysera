---
title: "Przegląd CLI"
description: "Przegląd i instalacja narzędzia Kysera CLI"
slug: "/pl/docs/cli/overview"
locale: "pl"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Interfejs wiersza poleceń dla Kysera — zarządzanie bazą danych, migracje, generowanie kodu i wiele więcej.

## Instalacja {#installation}

Użyj Node.js 22.18 lub nowszego dla CLI. Skonfiguruj [rejestr Omnitron](/pl/docs/getting-started#prerequisites) w katalogu głównym projektu. Rejestr dostarcza również `@xec-sh/kit` i pośredniczy w pobieraniu zależności firm trzecich. Odczyt pakietów nie wymaga logowania.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Szybki start {#quick-start}

Uruchom te polecenia w skonfigurowanym projekcie. Szablon startowy tworzy własne ustawienia rejestru. Użyj nowego katalogu oraz pustej deweloperskiej bazy danych. Aby przejrzeć pliki przed instalacją zależności, dodaj `--no-install`, a następnie uruchom `npm install` w wygenerowanym projekcie.

```bash
npm exec -- kysera init my-app --database postgres --package-manager npm --no-git
cd my-app
cp .env.example .env
# Set credentials and DB_NAME in .env for an existing PostgreSQL database.
npm exec -- kysera doctor

npm exec -- kysera migrate create add_users_table
# Implement up and down in the generated migration to create and drop users.
npm exec -- kysera migrate up

# Generate database types, then CRUD operations for the users table.
npm exec -- kysera generate database
npm exec -- kysera generate crud users
npm exec -- kysera health check
```

## Opcje globalne {#global-options}

```
--version              Show CLI version
--verbose              Detailed output
--quiet                Minimal output
--dry-run              Preview when the selected command supports it
--config <path>        Custom configuration file
--json                 Output as JSON
--no-color             Disable colors
--env <environment>    Set environment (default: development)
-h, --help             Display help
```

Flagi globalne są rozpoznawane **zarówno przed, jak i po** podpoleceniu — `kysera --json migrate status` i `kysera migrate status --json` zachowują się identycznie. Gdy podpolecenie samo definiuje tę samą flagę, wygrywa wartość podana przy podpoleceniu.

Polecenie główne celowo rejestruje `--version` i `--quiet` wyłącznie jako długie flagi, dzięki czemu jednoliterowe skróty takie jak `-v` i `-q` zawsze należą do wywoływanego podpolecenia: `kysera migrate status -v` włącza szczegółowe wyjście, a `kysera query analyze -q "SELECT 1"` przekazuje zapytanie.

## Kontrakty CLI {#cli-contracts}

Obowiązują one dla każdego polecenia — możesz śmiało budować na ich podstawie skrypty:

- **stdout to dane, stderr to diagnostyka.** Wyniki (JSON, tabele, wygenerowany SQL) trafiają na stdout; komunikaty o postępie, ostrzeżenia i błędy trafiają na stderr. `kysera migrate list --json > list.json` nigdy nie przechwytuje szumu wskaźnika postępu.
- **JSON to format wyjściowy, a nie zgoda.** Polecenia zwracające wyniki w formacie JSON wypisują je na stdout; błędy używają dokumentu JSON (`{ "error": { name, message, code, suggestions } }`) na stderr. Interaktywna edycja nie może działać w trybie JSON; `init --json` kończy się błędem przed zapisem, ponieważ szkieletowanie projektu nie ma kontraktu wyniku JSON.
- **Kody wyjścia.** `0` przy powodzeniu, `1` przy dowolnym błędzie. `--help` i `--version` kończą się kodem `0`. `kysera doctor` zwraca `0`, gdy żaden test nie zakończy się niepowodzeniem (ostrzeżenia są dozwolone).
- **Potwierdzenie jest jawne.** Chronione tworzenie/klonowanie schematów, czyszczenie, przywracanie audytu, masowe zmiany wtyczek, resetowanie konfiguracji i automatyczne poprawki wymagają wyraźnego potwierdzenia. Bez obu strumieni TTY lub w trybie JSON kończą się błędem `CONFIRMATION_REQUIRED`, chyba że przekazano `--force`. Odmowa ani anulowanie monitu nigdy nie stają się zgodą.
- **Obsługa trybu próbnego (dry-run) jest deklarowana.** Wybrane polecenie musi wymieniać `--dry-run` w swojej pomocy; w przeciwnym razie `DRY_RUN_UNSUPPORTED` zatrzymuje wykonanie przed jego akcją. Migracje oraz generatory audytu/RLS implementują podgląd bez zapisów.
- **Uruchamianie.** Drzewo poleceń jest rejestrowane natychmiastowo, a ciężkie zależności ładowane są leniwie.
- **Wersja z pakietu.** `kysera --version` zgłasza wersję pakietu `@kysera/cli`.

## Grupy poleceń {#command-groups}

### [init](/pl/docs/cli/init) {#init}

Pomiń nazwę, aby uruchomić interaktywną konfigurację, lub przekaż nazwę i opcje dla uruchomienia skryptowego.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/pl/docs/cli/doctor) {#doctor}

Diagnozuj środowisko, konfigurację, sterownik i kondycję bazy danych.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/pl/docs/cli/migrate) {#migrate}

Zarządzanie migracjami bazy danych zbudowane na `@kysera/migrations` (z blokadami doradczymi i weryfikacją sum kontrolnych).

```bash
kysera migrate create <name>
kysera migrate up
kysera migrate down              # rolls back the most recent migration
kysera migrate status --json
kysera migrate list
kysera migrate baseline --all    # adopt an existing schema
kysera migrate verify            # detect drift in executed migrations
kysera migrate reset             # rollback everything (dangerous)
kysera migrate fresh             # drop all tables and re-run (dangerous)
```

### [generate](/pl/docs/cli/generate) {#generate}

Generowanie kodu ze schematu bazy danych (alias: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/pl/docs/cli/db) {#db}

Narzędzia bazodanowe.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/pl/docs/cli/schema) {#schema}

Zarządzanie schematami PostgreSQL dla architektur wielodostępnych (multi-tenant).

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/pl/docs/cli/health) {#health}

Monitorowanie kondycji.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/pl/docs/cli/test) {#test}

Zarządzanie środowiskiem testowym.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/pl/docs/cli/audit) {#audit}

Logowanie audytu i śledzenie historii.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/pl/docs/cli/rls) {#rls}

Natywne mechanizmy Row-Level Security w PostgreSQL na podstawie modułu `defineRLSSchema`.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/pl/docs/cli/debug) {#debug}

Narzędzia do debugowania i analizy wydajności.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/pl/docs/cli/query) {#query}

Narzędzia do zapytań bazodanowych.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/pl/docs/cli/repository) {#repository}

Introspekcja repozytoriów i zarządzanie nimi.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/pl/docs/cli/plugin) {#plugin}

Zarządzanie wtyczkami i konfiguracją.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Konfiguracja {#configuration}

Utwórz plik `kysera.config.ts` w katalogu głównym projektu. Wyeksportuj zwykły obiekt lub użyj [`defineConfig`](/pl/docs/cli/configuration#configuration-file) w celu sprawdzania typów.

```typescript example
export default {
  database: {
    dialect: 'postgres',
    // Connection string or object; ${VAR} is interpolated from the environment
    connection: '${DATABASE_URL}'
    // Alternatively for postgres/mysql: host, port, database, user, password, ssl
  },
  migrations: {
    directory: './migrations'
  },
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

Ustawienia są rozwiązywane w kolejności **flagi > zmienne środowiskowe > `.env` > plik konfiguracyjny > wartości domyślne**: plik `.env` w katalogu roboczym jest ładowany automatycznie (nigdy nie nadpisuje zmiennych już ustawionych w środowisku), `DATABASE_URL` nadpisuje skonfigurowane połączenie, a `KYSERA_CONFIG` wskazuje plik konfiguracyjny, gdy nie podano `--config`. Pełną dokumentację znajdziesz w sekcji [Konfiguracja](/pl/docs/cli/configuration).

## Uzupełnianie w powłoce {#shell-completions}

Skrypty autouzupełniania Tab dla powłok bash, zsh i fish są generowane z rzeczywistego drzewa poleceń (wszystkie 15 poleceń głównych i 61 podpoleceń, wraz z opcjami poszczególnych podpoleceń i wartościami wyliczeniowymi). Znajdują się w repozytorium Kysera w katalogu [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — pobierz plik odpowiedni dla swojej powłoki:

```bash
# Bash — add to ~/.bashrc or ~/.bash_profile
source /path/to/kysera.bash

# Zsh
mkdir -p ~/.zsh/completions
cp kysera.zsh ~/.zsh/completions/_kysera
echo 'fpath=(~/.zsh/completions $fpath)' >> ~/.zshrc
echo 'autoload -U compinit && compinit' >> ~/.zshrc

# Fish
cp kysera.fish ~/.config/fish/completions/
```

Uzupełnianie obejmuje również wartości opcji wyliczeniowych, np. `kysera init --database <TAB>` podpowiada `postgres mysql sqlite`.

## Wsparcie środowiskowe {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Bazy danych**: PostgreSQL, MySQL, SQLite
