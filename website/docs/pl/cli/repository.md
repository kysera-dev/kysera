---
title: "repository"
description: "Introspekcja i zarządzanie repozytoriami"
slug: "/pl/docs/cli/repository"
locale: "pl"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Narzędzia do introspekcji i zarządzania repozytoriami służące do analizy oraz walidacji klas repozytoriów.

## Polecenia {#commands}

| Polecenie  | Opis                                                   |
| ---------- | ------------------------------------------------------ |
| `list`     | Wyświetla listę wszystkich klas repozytoriów w projekcie |
| `inspect`  | Szczegółowo analizuje wybrane repozytorium             |
| `validate` | Waliduje schematy względem bazy danych               |
| `methods`  | Wyświetla dostępne metody repozytoriów                 |

## list {#list}

Wyświetla listę wszystkich klas repozytoriów znalezionych w projekcie.

```bash
kysera repository list [options]
```

### Opcje {#options}

| Opcja                    | Opis                                                           |
| ------------------------ | -------------------------------------------------------------- |
| `-d, --directory <path>` | Katalog do przeskanowania (domyślnie: src)                     |
| `-p, --pattern <glob>`   | Wzorzec plików do dopasowania (domyślnie: \**/*Repository.ts) |
| `--show-methods`         | Wyświetla metody repozytorium                                  |
| `--show-schemas`         | Wyświetla schematy encji                                       |
| `--json`                 | Zwraca wynik jako JSON                                         |
| `--config <path>`        | Ścieżka do pliku konfiguracyjnego                             |

### Przykłady {#examples}

```bash
# List all repositories
kysera repository list

# List with method details
kysera repository list --show-methods

# List with schema information
kysera repository list --show-schemas

# Scan a different directory
kysera repository list --directory lib

# Custom file pattern
kysera repository list --pattern "**/*Repo.ts"

# Output as JSON for scripting
kysera repository list --json
```

### Wynik {#output}

**Widok tabeli (domyślny):**

| Repozytorium   | Tabela | Ścieżka                     | Metody | Funkcje |
| -------------- | ------ | --------------------------- | ------ | ------- |
| UserRepository | users  | src/repos/UserRepository.ts | 12     | V P S   |

Wskaźniki funkcji:

- `V` - Posiada walidację (Zod/Valibot)
- `P` - Posiada stronicowanie
- `S` - Posiada miękkie usuwanie (soft delete)

**Widok szczegółowy (z `--show-methods` lub `--show-schemas`):**

```
UserRepository
  Path: src/repos/UserRepository.ts
  Table: users
  Entity: UserEntity
  Stats:
    Lines: 150
    Methods: 12
    [OK] Has validation
    [OK] Has pagination
    [OK] Has soft delete

  Methods:
    * findById()
    * findByEmail()
    * create()
    * update()
    ...
```

### Podsumowanie {#summary}

Polecenie wyświetla podsumowanie zawierające:

- Łączną liczbę znalezionych repozytoriów
- Odsetek repozytoriów z walidacją
- Odsetek repozytoriów ze stronicowaniem
- Odsetek repozytoriów z miękkim usuwaniem (soft delete)

## inspect {#inspect}

Szczegółowo analizuje wskazane repozytorium.

```bash
kysera repository inspect [options]
```

Repozytorium wybiera się za pomocą `-f/--file` lub `-c/--className` — polecenie nie przyjmuje argumentu pozycyjnego.

### Opcje {#options-1}

| Opcja                    | Opis                                             |
| ------------------------ | ------------------------------------------------ |
| `-f, --file <path>`      | Plik repozytorium do analizy                     |
| `-c, --className <name>` | Nazwa klasy repozytorium                         |
| `--show-ast`             | Wyświetla abstrakcyjne drzewo składniowe (AST)   |
| `--show-dependencies`    | Wyświetla graf zależności                        |
| `--show-complexity`      | Wyświetla metryki złożoności                     |
| `--show-database`        | Wyświetla informacje o tabeli w bazie danych     |
| `--json`                 | Zwraca wynik jako JSON                           |
| `--config <path>`        | Ścieżka do pliku konfiguracyjnego               |

### Przykłady {#examples-1}

```bash
# Inspect by class name
kysera repository inspect -c UserRepository

# Inspect a specific file
kysera repository inspect -f src/repos/UserRepository.ts

# Include dependency graph and complexity metrics
kysera repository inspect -c UserRepository --show-dependencies --show-complexity

# Cross-check against the database table
kysera repository inspect -c UserRepository --show-database
```

### Wynik {#output-1}

Analiza dostarcza następujące informacje:

- Ścieżkę i lokalizację pliku
- Nazwę tabeli
- Typ encji
- Wszystkie metody wraz z sygnaturami
- Zależności
- Używane wtyczki
- Szczegóły schematu walidacji

## validate {#validate}

Waliduje schematy repozytoriów względem rzeczywistego schematu bazy danych.

```bash
kysera repository validate [options]
```

### Opcje {#options-2}

| Opcja                    | Opis                                                             |
| ------------------------ | ---------------------------------------------------------------- |
| `-d, --directory <path>` | Katalog do przeskanowania (domyślnie: src)                       |
| `-p, --pattern <glob>`   | Wzorzec plików do dopasowania (domyślnie: \**/*Repository.ts)   |
| `--fix`                  | Próbuje automatycznie naprawić wykryte problemy                  |
| `--force`                | Zatwierdza automatyczne poprawki bez pytania o potwierdzenie     |
| `--strict`               | Ścisła walidacja (kończy się błędem przy ostrzeżeniach)          |
| `--show-details`         | Wyświetla szczegółowe wyniki walidacji                           |
| `--json`                 | Zwraca wynik jako JSON                                           |
| `--config <path>`        | Ścieżka do pliku konfiguracyjnego                               |

### Przykłady {#examples-2}

```bash
# Validate all repositories
kysera repository validate

# Strict validation with details
kysera repository validate --strict --show-details

# Validate a different directory
kysera repository validate -d lib

# Attempt automatic fixes
kysera repository validate --fix
```

### Sprawdzane reguły walidacji {#validation-checks}

Walidator sprawdza:

| Reguła                  | Opis                                                         |
| ----------------------- | ------------------------------------------------------------ |
| Istnienie kolumn        | Właściwości schematu odpowiadają kolumnom w bazie danych     |
| Zgodność typów          | Typy TypeScript są zgodne z typami SQL                       |
| Pola dopuszczające NULL | Opcjonalne właściwości odpowiadają ograniczeniom NULL        |
| Klucze główne           | Pola ID odpowiadają definicji klucza głównego                |
| Klucze obce             | Referencje odpowiadają ograniczeniom klucza obcego           |

### Wynik {#output-2}

```
Validating repositories against database schema...

UserRepository → users
  [OK] All 8 columns match

OrderRepository → orders
  [WARN] Column 'shipping_address' is nullable in DB but required in schema
  [ERR] Column 'legacy_id' exists in DB but not in schema

ProductRepository → products
  [OK] All 12 columns match

Summary:
  Validated: 3 repositories
  Passed: 2
  Warnings: 1
  Errors: 1
```

## methods {#methods}

Wyświetla dostępne metody we wszystkich repozytoriach.

```bash
kysera repository methods [options]
```

### Opcje {#options-3}

| Opcja                     | Opis                                                                   |
| ------------------------- | ---------------------------------------------------------------------- |
| `-r, --repository <name>` | Nazwa klasy repozytorium                                               |
| `-f, --file <path>`       | Ścieżka do pliku repozytorium                                          |
| `-g, --group-by <type>`   | Grupowanie według: visibility, type, category (domyślnie: visibility)  |
| `--filter <pattern>`      | Filtruje metody według wzorca nazwy                                    |
| `--show-signatures`       | Wyświetla pełne sygnatury metod                                        |
| `--show-examples`         | Wyświetla przykłady użycia                                             |
| `--show-complexity`       | Wyświetla metryki złożoności                                           |
| `--markdown`              | Zwraca dokumentację w formacie Markdown                                |
| `--json`                  | Zwraca wynik jako JSON                                                 |
| `--config <path>`         | Ścieżka do pliku konfiguracyjnego                                      |

### Przykłady {#examples-3}

```bash
# List all methods
kysera repository methods

# Show full signatures
kysera repository methods --show-signatures

# Filter by pattern
kysera repository methods --filter "find*"

# Group by method type
kysera repository methods --group-by type

# Methods of a single repository, as markdown docs
kysera repository methods -r UserRepository --markdown
```

### Wynik {#output-3}

**Widok domyślny:**

```
Repository Methods

UserRepository:
  • findById
  • findByEmail
  • findActive
  • create
  • update
  • delete
  • softDelete

OrderRepository:
  • findById
  • findByUser
  • findByStatus
  • create
  • updateStatus
  ...
```

**Z sygnaturami:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Przypadki użycia {#use-cases}

### Przegląd kodu {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Synchronizacja z bazą danych {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Dokumentacja {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### Wdrożenie nowych członków zespołu {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## Konfiguracja {#configuration}

Polecenia z grupy `repository` skanują katalog określony przez `-d/--directory` (domyślnie: `src`) z użyciem wzorca glob `-p/--pattern` (domyślnie: `**/*Repository.ts`). Ścieżki wyjściowe dla generowanego kodu pochodzą z sekcji `generate` pliku `kysera.config.ts`:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Zobacz także {#see-also}

- [Polecenia generate](/pl/docs/cli/generate) - Generowanie kodu repozytoriów
- [@kysera/repository](/pl/docs/api/repository) - API repozytorium
- [Wzorzec repozytorium](/pl/docs/core-concepts/repository-pattern) - Podstawowe pojęcia dotyczące repozytoriów
