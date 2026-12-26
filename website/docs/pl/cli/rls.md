---
title: "rls"
description: "Generowanie natywnych polityk Row-Level Security w PostgreSQL"
slug: "/pl/docs/cli/rls"
locale: "pl"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Narzędzia Row-Level Security dla natywnych polityk PostgreSQL. Gdy definiujesz polityki za pomocą `defineRLSSchema` z [@kysera/rls](/pl/docs/plugins/rls), wtyczka może egzekwować je w warstwie ORM — ale PostgreSQL może również egzekwować je bezpośrednio w bazie danych za pomocą `CREATE POLICY`. Te polecenia tłumaczą Twój moduł schematu RLS na natywny kod SQL: `rls generate` wyświetla (lub zapisuje) surowe instrukcje, a `rls migration` opakowuje je w gotową do uruchomienia migrację Kysely.

Żadne z tych poleceń nie łączy się z bazą danych — wczytują one jedynie Twoją konfigurację (aby potwierdzić, że dialektem jest PostgreSQL) oraz Twój moduł schematu.

## Szybki przegląd {#quick-reference}

| Polecenie                      | Opis                                                               |
| ------------------------------ | ------------------------------------------------------------------ |
| `rls generate <schema-module>` | Generuje natywne instrukcje RLS dla PostgreSQL z modułu schematu RLS |
| `rls migration <schema-module>`| Generuje plik migracji Kysely stosujący polityki                  |

:::warning{title="Tylko PostgreSQL"}
Natywny RLS jest przeznaczony dla funkcji zabezpieczeń wierszy w PostgreSQL. W przypadku dowolnego innego skonfigurowanego dialektu oba polecenia kończą się błędem na starcie (`RLS_DIALECT_ERROR`). Dla MySQL i SQLite użyj zamiast tego wtyczki `rlsPlugin()` z `@kysera/rls` działającej na poziomie ORM.
:::

## Moduł schematu {#the-schema-module}

Oba polecenia przyjmują ścieżkę do modułu, który domyślnie eksportuje wynik wywołania `defineRLSSchema(...)` (nazwane eksporty `rlsSchema` lub `schema` są akceptowane jako rozwiązanie awaryjne). Tylko polityki zawierające natywny kod SQL w `using` i/lub `withCheck` stają się instrukcjami `CREATE POLICY` — polityki działające wyłącznie w ORM (`filter`/`validate` lub warunki funkcyjne bez SQL) są pomijane wraz z odpowiednim komunikatem.

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="Pole condition jest wymagane"}
`defineRLSSchema` waliduje każdą politykę i wymaga pola `condition` (reguły ocenianej przez wtyczkę ORM — funkcji lub ciągu znaków). W przypadku polityk istniejących wyłącznie jako natywny SQL przekaż `condition: ''` i umieść kod SQL w `using`/`withCheck`.
:::

Zasady ładowania modułów:

- Skompilowane moduły `.js`/`.mjs`/`.cjs` są ładowane zawsze.
- Moduły `.ts`/`.mts` są ładowane, gdy środowisko uruchomieniowe potrafi importować TypeScript — Node.js >= 22.18 (usuwanie typów o wymazywalnej składni) lub Bun. Ponieważ samo CLI wymaga Node >= 22.18, zwykłe moduły z adnotacjami typów działają od razu; moduły używające składni niewymazywalnej (enum, namespace) muszą zostać najpierw skompilowane.
- Własne importy modułu muszą być rozwiązywalne — pakiet `@kysera/rls` musi być zainstalowany w Twoim projekcie.

## rls generate {#rls-generate}

Wyświetla natywny kod SQL na stdout lub zapisuje go do pliku.

```bash
kysera rls generate ./rls/schema.ts
```

### Opcje {#options}

| Opcja                      | Opis                                                                  |
| -------------------------- | --------------------------------------------------------------------- |
| `-o, --output <file>`      | Zapisuje SQL do pliku zamiast na stdout                               |
| `--drop`                   | Generuje instrukcje DROP/DISABLE zamiast CREATE/ENABLE                |
| `--functions`              | Poprzedza wynik funkcjami pomocniczymi kontekstu RLS (`rls_current_user_id`, ...) |
| `-s, --schema <name>`      | Nazwa schematu PostgreSQL (domyślnie: `public`)                       |
| `--policy-prefix <prefix>` | Prefiks dla generowanych nazw polityk (domyślnie: `rls`)              |
| `--no-force`               | Pomija `FORCE ROW LEVEL SECURITY` (właściciele tabel omijają RLS)     |
| `--json`                   | Zwraca `{ statements: [...] }` w formacie JSON                        |
| `-c, --config <path>`      | Ścieżka do pliku konfiguracyjnego                                    |

### Przykład {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

Nazwy polityk mają format `<prefix>_<table>_<type>_<index>`, chyba że polityka definiuje własne pole `name`.

W przypadku wielu poleceń pierwsza polityka zachowuje swoją nazwę bazową. Kolejne polecenia dodają przyrostek, taki jak `_update`. Wszystkie cztery różne polecenia tworzą jedną politykę `FOR ALL`.

Do wycofania zmian użyj tego samego schematu i tych samych opcji. Polecenie `--drop` obejmuje wyłącznie nazwy polityk wygenerowane z tego schematu, w tym nazwy jawne. Zabezpieczenia na poziomie wierszy pozostają włączone, jeśli w tabeli pozostała jakakolwiek inna polityka.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

Flaga `--functions` dodaje na początku funkcje pomocnicze SQL oznaczone jako `STABLE`, na których mogą bazować polityki (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), z których każda odczytuje zmienną sesyjną `app.*`. Nie można jej łączyć z flagą `--drop`.

Z opcją `-o/--output` katalog docelowy jest tworzony w razie potrzeby, a podsumowanie trafia na stdout; globalna flaga `--dry-run` informuje, co zostałoby zapisane, bez modyfikowania pliku.

:::warning{title="FORCE jest domyślnie włączone"}
Wygenerowany kod SQL zawiera `FORCE ROW LEVEL SECURITY`, więc nawet właściciel tabeli podlega politykom. Przekaż `--no-force`, jeśli Twoja aplikacja łączy się jako rola będąca właścicielem i musi omijać RLS — oraz upewnij się, że rozumiesz konsekwencje tego rozwiązania dla egzekwowania uprawnień.
:::

## rls migration {#rls-migration}

Generuje plik migracji Kysely zamiast surowego kodu SQL — te same instrukcje opakowane w `up()`/`down()`, zapisane w Twoim katalogu migracji obok pozostałych migracji.

```bash
kysera rls migration ./rls/schema.ts
```

### Opcje {#options-1}

| Opcja                      | Opis                                                               |
| -------------------------- | ------------------------------------------------------------------ |
| `-d, --dir <path>`         | Katalog migracji (domyślnie: z konfiguracji)                       |
| `-n, --name <name>`        | Nazwa migracji (domyślnie: `rls_policies`)                         |
| `-s, --schema <name>`      | Nazwa schematu PostgreSQL (domyślnie: `public`)                    |
| `--policy-prefix <prefix>` | Prefiks dla generowanych nazw polityk (domyślnie: `rls`)           |
| `--no-force`               | Pomija `FORCE ROW LEVEL SECURITY` (właściciele tabel omijają RLS)  |
| `--no-functions`           | Pomija funkcje pomocnicze kontekstu RLS w migracji                 |
| `-c, --config <path>`      | Ścieżka do pliku konfiguracyjnego                                 |

### Przykład {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

Plik otrzymuje nazwę `<timestamp>_<name>.ts`, zgodną z nazewnictwem polecenia `kysera migrate create`, dzięki czemu [`kysera migrate up`](/pl/docs/cli/migrate) uwzględnia go w odpowiedniej kolejności. Jego metoda `up()` tworzy funkcje kontekstu (chyba że podano `--no-functions`), włącza zabezpieczenia wierszy i tworzy polityki; metoda `down()` usuwa je z powrotem. Jeśli plik o tej samej nazwie już istnieje, polecenie kończy się błędem zamiast nadpisywać plik; globalna flaga `--dry-run` wyświetla podgląd bez zapisu.

Zwróć uwagę, że wartości domyślne różnią się celowo: `rls generate` pomija funkcje pomocnicze, chyba że przekażesz `--functions`, podczas gdy `rls migration` je dołącza, chyba że przekażesz `--no-functions` — migracja powinna być samowystarczalna.

## Typowy przepływ pracy {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## Zobacz także {#see-also}

- [Wtyczka @kysera/rls](/pl/docs/plugins/rls) — egzekwowanie tego samego schematu na poziomie ORM oraz sposób ustawiania kontekstu sesji
- [migrate](/pl/docs/cli/migrate) — stosowanie wygenerowanej migracji
- [schema](/pl/docs/cli/schema) — zarządzanie wielodostępnością w modelu schema-per-tenant, alternatywna strategia izolacji
