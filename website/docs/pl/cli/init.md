---
title: "init"
description: "Inicjalizacja nowego projektu Kysera"
slug: "/pl/docs/cli/init"
locale: "pl"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Wygeneruj projekt startowy za pomocą [Kysera CLI](/pl/docs/cli/overview#installation), korzystając z interaktywnych pytań lub opcji wiersza poleceń. Narzędzie CLI zapisuje [adres URL rejestru Omnitron](/pl/docs/getting-started#prerequisites) w pliku `.npmrc` nowego projektu. Tworzy również `pnpm-workspace.yaml` dla pnpm lub `.yarnrc.yml` dla Yarn. Wygenerowane ustawienia nie zawierają poświadczeń i pozostawiają konfigurację użytkownika nienaruszoną.

Projekt startowy wymaga Node.js 22.18.0 lub nowszego. Przypina pakiety Kysera do wersji CLI oraz używa zakresów zależności CLI dla Kysely i wybranego sterownika. Szablony TypeScript dla PostgreSQL i SQLite zawierają typy swoich sterowników.

Wygenerowana funkcja `checkConnection()` wykonuje `SELECT 1`, co działa jeszcze przed pierwszą migracją. Nieudane zapytanie powoduje, że podstawowy projekt startowy kończy działanie z niezerowym kodem wyjścia, punkt końcowy stanu REST zwraca kod HTTP 503, a resolver stanu GraphQL zgłasza `unhealthy`.

## Użycie {#usage}

```bash
kysera init [project-name]
```

Pomiń nazwę projektu, aby uruchomić interaktywną konfigurację w terminalu. W skryptach przekaż nazwę projektu i opcje jawnie. Flaga `--json` nie jest obsługiwana i powoduje błąd przed zapisaniem jakichkolwiek plików.

:::caution{title="Bieżący katalog"}
Wskazany katalog musi być nowy lub pusty. Polecenie `kysera init .` może współistnieć z niepowiązanymi plikami. Sprawdza ono planowane ścieżki przed zapisem i odmawia nadpisania istniejących plików. Konfiguracja menedżera pakietów, plik blokady (lockfile) lub `node_modules` mogą wywołać błąd `REGISTRY_CONFLICT`. W takim przypadku wybierz nowy katalog.

Gdy włączony jest Git, istniejący katalog `.git` lub jawny cel Git w środowisku powoduje `GIT_TARGET_CONFLICT`. Inicjalizacja próbuje zatwierdzić (commit) wyłącznie wygenerowane pliki. Użyj `--no-git --no-install`, aby przejrzeć je przed wykonaniem któregokolwiek z tych kroków. Jeśli instalator zawiedzie, usuń zgłoszony problem i uruchom polecenie instalacji wybranego menedżera pakietów w wygenerowanym projekcie.
:::

## Opcje {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## Szablony {#templates}

Poniższe drzewa katalogów przedstawiają szablony TypeScript. Wszystkie zawierają moduł bazy danych oraz przykładowy plik zmiennych środowiskowych. Projekty PostgreSQL i MySQL zawierają dodatkowo plik `SECURITY.md`.

### basic {#basic}

Minimalna konfiguracja z podstawowymi pakietami:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Konfiguracja REST API w Express.js:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Serwer Apollo GraphQL:

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Struktura katalogów monorepo:

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

W przypadku szablonu monorepo opcja `--package-manager pnpm` dodaje `apps/*` oraz `packages/*` do pliku `pnpm-workspace.yaml`. Pozostałe szablony pnpm używają `.`. Jeśli potrzebujesz orkiestracji zadań, dodaj własną konfigurację Turbo.

## Dostępne wtyczki {#available-plugins}

Wybrane pakiety są dodawane jako zależności i oznaczane jako włączone w konfiguracji CLI. Moduł `database` projektu startowego tworzy instancję Kysely. Zarejestruj wtyczki za pomocą [`createExecutor`](/pl/docs/api/executor) lub [`createORM`](/pl/docs/api/repository), aby włączyć ich działanie w czasie wykonywania.

- `timestamps` - Automatyczne pola `created_at`/`updated_at`
- `soft-delete` - Funkcjonalność miękkiego usuwania
- `audit` - Rejestrowanie audytu zmian
- `rls` - Zabezpieczenia na poziomie wiersza (Row-level security)

## Przykłady {#examples}

### Tryb interaktywny {#interactive-mode}

```bash
kysera init
```

### Tryb nieinteraktywny {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### Projekty JavaScript {#javascript-projects}

Od wersji Kysera 0.10.7 flaga `--no-typescript` tworzy pliki źródłowe ESM JavaScript, `kysera.config.js` oraz `eslint.config.js`. Pomija `tsconfig.json`, skrypty budowania i sprawdzania typów TypeScript oraz zależności deweloperskie przeznaczone wyłącznie dla TypeScript. Generowane migracje stosują wzorzec `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

Wygenerowany skrypt `migrate:create` przekazuje flagę `--no-ts`. W przypadku bezpośredniego wywołania CLI użyj `kysera migrate create create_users --no-ts`. Aplikacja uruchamia się z `src/index.js`, a `npm run dev` korzysta z trybu obserwowania (watch mode) w Node.

## Wygenerowane pliki {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

Stan migracji jest śledzony w domyślnej tabeli `migrations`; ustaw `migrations.tableName` tylko wtedy, gdy potrzebujesz innej nazwy tabeli.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

Skopiuj ten plik do `.env` i ustaw poświadczenia dla istniejącej bazy danych. CLI wczytuje `.env` z katalogu roboczego i zachowuje zmienne już ustawione w środowisku. Samodzielny projekt startowy czyta `process.env`. W przypadku skompilowanego projektu startowego TypeScript załaduj ten plik jawnie podczas uruchamiania Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
