---
title: "repository"
description: "Introspektion und Verwaltung von Repositories"
slug: "/de/docs/cli/repository"
locale: "de"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Werkzeuge zur Repository-Introspektion und -Verwaltung für die Analyse und Validierung Ihrer Repository-Klassen.

## Befehle {#commands}

| Befehl     | Beschreibung                                       |
| ---------- | -------------------------------------------------- |
| `list`     | Alle Repository-Klassen im Projekt auflisten       |
| `inspect`  | Ein Repository im Detail untersuchen               |
| `validate` | Schemas gegen die Datenbank validieren             |
| `methods`  | Verfügbare Repository-Methoden anzeigen            |

## list {#list}

Listet alle im Projekt gefundenen Repository-Klassen auf.

```bash
kysera repository list [options]
```

### Optionen {#options}

| Option                   | Beschreibung                                               |
| ------------------------ | ---------------------------------------------------------- |
| `-d, --directory <path>` | Zu durchsuchendes Verzeichnis (Standard: src)              |
| `-p, --pattern <glob>`   | Abzugleichendes Dateimuster (Standard: \**/*Repository.ts) |
| `--show-methods`         | Repository-Methoden anzeigen                               |
| `--show-schemas`         | Entitätsschemas anzeigen                                   |
| `--json`                 | Ausgabe als JSON                                           |
| `--config <path>`        | Pfad zur Konfigurationsdatei                               |

### Beispiele {#examples}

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

### Ausgabe {#output}

**Tabellenansicht (Standard):**

| Repository     | Tabelle | Pfad                        | Methoden | Funktionen |
| -------------- | ------- | --------------------------- | -------- | ---------- |
| UserRepository | users   | src/repos/UserRepository.ts | 12       | V P S      |

Funktionsindikatoren:

- `V` - Verfügt über Validierung (Zod/Valibot)
- `P` - Verfügt über Paginierung
- `S` - Verfügt über Soft Delete

**Detailansicht (mit `--show-methods` oder `--show-schemas`):**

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

### Zusammenfassung {#summary}

Der Befehl liefert eine Zusammenfassung mit:

- Gesamtanzahl gefundener Repositories
- Prozentsatz mit Validierung
- Prozentsatz mit Paginierung
- Prozentsatz mit Soft Delete

## inspect {#inspect}

Untersucht ein bestimmtes Repository im Detail.

```bash
kysera repository inspect [options]
```

Das Repository wird über `-f/--file` oder `-c/--className` ausgewählt — es gibt kein Positionsargument.

### Optionen {#options-1}

| Option                   | Beschreibung                                |
| ------------------------ | ------------------------------------------- |
| `-f, --file <path>`      | Zu untersuchende Repository-Datei           |
| `-c, --className <name>` | Klassenname des Repositories                |
| `--show-ast`             | Abstrakten Syntaxbaum (AST) anzeigen        |
| `--show-dependencies`    | Abhängigkeitsgraphen anzeigen               |
| `--show-complexity`      | Komplexitätsmetriken anzeigen               |
| `--show-database`        | Informationen zur Datenbanktabelle anzeigen |
| `--json`                 | Ausgabe als JSON                            |
| `--config <path>`        | Pfad zur Konfigurationsdatei                |

### Beispiele {#examples-1}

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

### Ausgabe {#output-1}

Die Untersuchung liefert:

- Dateipfad und Speicherort
- Tabellenname
- Entitätstyp
- Alle Methoden mit Signaturen
- Abhängigkeiten
- Verwendete Plugins
- Details zum Validierungsschema

## validate {#validate}

Validiert Repository-Schemas gegen das tatsächliche Datenbankschema.

```bash
kysera repository validate [options]
```

### Optionen {#options-2}

| Option                   | Beschreibung                                               |
| ------------------------ | ---------------------------------------------------------- |
| `-d, --directory <path>` | Zu durchsuchendes Verzeichnis (Standard: src)              |
| `-p, --pattern <glob>`   | Abzugleichendes Dateimuster (Standard: \**/*Repository.ts) |
| `--fix`                  | Versuchen, Probleme zu beheben                             |
| `--force`                | Automatische Korrekturen ohne Rückfrage bestätigen         |
| `--strict`               | Strikte Validierung (bei Warnungen fehlschlagen)           |
| `--show-details`         | Detaillierte Validierungsergebnisse anzeigen               |
| `--json`                 | Ausgabe als JSON                                           |
| `--config <path>`        | Pfad zur Konfigurationsdatei                               |

### Beispiele {#examples-2}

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

### Validierungsprüfungen {#validation-checks}

Der Validator prüft:

| Prüfung           | Beschreibung                                                 |
| ----------------- | ------------------------------------------------------------ |
| Spaltenexistenz   | Schema-Eigenschaften stimmen mit Datenbankspalten überein    |
| Typkompatibilität | TypeScript-Typen stimmen mit SQL-Typen überein               |
| Nullable-Felder   | Optionale Eigenschaften stimmen mit NULL-Constraints überein |
| Primärschlüssel   | ID-Felder stimmen mit der Primärschlüsseldefinition überein  |
| Fremdschlüssel    | Referenzen stimmen mit Fremdschlüssel-Constraints überein    |

### Ausgabe {#output-2}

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

Zeigt verfügbare Methoden über alle Repositories hinweg an.

```bash
kysera repository methods [options]
```

### Optionen {#options-3}

| Option                    | Beschreibung                                                       |
| ------------------------- | ------------------------------------------------------------------ |
| `-r, --repository <name>` | Klassenname des Repositories                                       |
| `-f, --file <path>`       | Dateipfad des Repositories                                         |
| `-g, --group-by <type>`   | Gruppieren nach: visibility, type, category (Standard: visibility) |
| `--filter <pattern>`      | Methoden nach Namensmuster filtern                                 |
| `--show-signatures`       | Vollständige Methodensignaturen anzeigen                           |
| `--show-examples`         | Verwendungsbeispiele anzeigen                                      |
| `--show-complexity`       | Komplexitätsmetriken anzeigen                                      |
| `--markdown`              | Ausgabe als Markdown-Dokumentation                                 |
| `--json`                  | Ausgabe als JSON                                                   |
| `--config <path>`         | Pfad zur Konfigurationsdatei                                       |

### Beispiele {#examples-3}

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

### Ausgabe {#output-3}

**Standardansicht:**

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

**Mit Signaturen:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Anwendungsfälle {#use-cases}

### Code-Review {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Datenbanksynchronisation {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Dokumentation {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### Onboarding {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## Konfiguration {#configuration}

Repository-Befehle durchsuchen das mit `-d/--directory` angegebene Verzeichnis (Standard: `src`) anhand des Glob-Musters `-p/--pattern` (Standard: `**/*Repository.ts`). Die Ausgabeorte für generierten Code stammen aus dem Abschnitt `generate` in `kysera.config.ts`:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Siehe auch {#see-also}

- [Generate-Befehle](/de/docs/cli/generate) - Repository-Code generieren
- [@kysera/repository](/de/docs/api/repository) - Repository-API
- [Repository-Pattern](/de/docs/core-concepts/repository-pattern) - Repository-Konzepte
