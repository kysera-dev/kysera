---
title: "repository"
description: "Introspezione e gestione dei repository"
slug: "/it/docs/cli/repository"
locale: "it"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Strumenti di introspezione e gestione dei repository per analizzare e validare le tue classi repository.

## Comandi {#commands}

| Comando    | Descrizione                                        |
| ---------- | -------------------------------------------------- |
| `list`     | Elenca tutte le classi repository nel progetto     |
| `inspect`  | Ispeziona un repository in dettaglio               |
| `validate` | Valida gli schema rispetto al database             |
| `methods`  | Mostra i metodi disponibili dei repository         |

## list {#list}

Elenca tutte le classi repository trovate nel progetto.

```bash
kysera repository list [options]
```

### Opzioni {#options}

| Opzione                  | Descrizione                                                       |
| ------------------------ | ----------------------------------------------------------------- |
| `-d, --directory <path>` | Directory da scansionare (predefinito: src)                       |
| `-p, --pattern <glob>`   | Pattern di file da abbinare (predefinito: \**/*Repository.ts)     |
| `--show-methods`         | Mostra i metodi del repository                                    |
| `--show-schemas`         | Mostra gli schema delle entità                                    |
| `--json`                 | Output in formato JSON                                            |
| `--config <path>`        | Percorso del file di configurazione                               |

### Esempi {#examples}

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

### Output {#output}

**Vista tabellare (predefinita):**

| Repository     | Tabella | Percorso                    | Metodi | Funzionalità |
| -------------- | ------- | --------------------------- | ------ | ------------ |
| UserRepository | users   | src/repos/UserRepository.ts | 12     | V P S        |

Indicatori delle funzionalità:

- `V` - Dispone di validazione (Zod/Valibot)
- `P` - Dispone di paginazione
- `S` - Dispone di soft delete

**Vista dettagliata (con `--show-methods` o `--show-schemas`):**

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

### Riepilogo {#summary}

Il comando fornisce un riepilogo che mostra:

- Totale dei repository trovati
- Percentuale con validazione
- Percentuale con paginazione
- Percentuale con soft delete

## inspect {#inspect}

Ispeziona in dettaglio un repository specifico.

```bash
kysera repository inspect [options]
```

Il repository viene selezionato con `-f/--file` o `-c/--className` — non è previsto alcun argomento posizionale.

### Opzioni {#options-1}

| Opzione                  | Descrizione                         |
| ------------------------ | ----------------------------------- |
| `-f, --file <path>`      | File del repository da ispezionare  |
| `-c, --className <name>` | Nome della classe repository        |
| `--show-ast`             | Mostra l'abstract syntax tree       |
| `--show-dependencies`    | Mostra il grafo delle dipendenze    |
| `--show-complexity`      | Mostra le metriche di complessità   |
| `--show-database`        | Mostra le informazioni sulla tabella del database |
| `--json`                 | Output in formato JSON              |
| `--config <path>`        | Percorso del file di configurazione |

### Esempi {#examples-1}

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

### Output {#output-1}

L'ispezione fornisce:

- Percorso e posizione del file
- Nome della tabella
- Tipo dell'entità
- Tutti i metodi con le relative firme
- Dipendenze
- Plugin utilizzati
- Dettagli dello schema di validazione

## validate {#validate}

Valida gli schema dei repository rispetto allo schema effettivo del database.

```bash
kysera repository validate [options]
```

### Opzioni {#options-2}

| Opzione                  | Descrizione                                                       |
| ------------------------ | ----------------------------------------------------------------- |
| `-d, --directory <path>` | Directory da scansionare (predefinito: src)                       |
| `-p, --pattern <glob>`   | Pattern di file da abbinare (predefinito: \**/*Repository.ts)     |
| `--fix`                  | Tenta di correggere i problemi                                    |
| `--force`                | Conferma le correzioni automatiche senza chiedere conferma        |
| `--strict`               | Validazione rigorosa (fallisce in caso di avvisi)                 |
| `--show-details`         | Mostra i risultati dettagliati della validazione                  |
| `--json`                 | Output in formato JSON                                            |
| `--config <path>`        | Percorso del file di configurazione                               |

### Esempi {#examples-2}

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

### Controlli di validazione {#validation-checks}

Il validatore verifica:

| Controllo               | Descrizione                                                        |
| ----------------------- | ------------------------------------------------------------------ |
| Esistenza delle colonne | Le proprietà dello schema corrispondono alle colonne del database  |
| Compatibilità dei tipi  | I tipi TypeScript corrispondono ai tipi SQL                        |
| Campi nullable          | Le proprietà opzionali corrispondono ai vincoli NULL               |
| Chiavi primarie         | I campi ID corrispondono alla definizione della chiave primaria    |
| Chiavi esterne          | I riferimenti corrispondono ai vincoli di chiave esterna           |

### Output {#output-2}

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

Mostra i metodi disponibili in tutti i repository.

```bash
kysera repository methods [options]
```

### Opzioni {#options-3}

| Opzione                   | Descrizione                                                          |
| ------------------------- | -------------------------------------------------------------------- |
| `-r, --repository <name>` | Nome della classe repository                                         |
| `-f, --file <path>`       | Percorso del file del repository                                     |
| `-g, --group-by <type>`   | Raggruppa per: visibility, type, category (predefinito: visibility)  |
| `--filter <pattern>`      | Filtra i metodi per pattern del nome                                 |
| `--show-signatures`       | Mostra le firme complete dei metodi                                  |
| `--show-examples`         | Mostra esempi d'uso                                                  |
| `--show-complexity`       | Mostra le metriche di complessità                                    |
| `--markdown`              | Output come documentazione markdown                                  |
| `--json`                  | Output in formato JSON                                               |
| `--config <path>`         | Percorso del file di configurazione                                  |

### Esempi {#examples-3}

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

### Output {#output-3}

**Vista predefinita:**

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

**Con firme:**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Casi d'uso {#use-cases}

### Revisione del codice {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Sincronizzazione del database {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Documentazione {#documentation}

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

## Configurazione {#configuration}

I comandi `repository` scansionano la directory specificata con `-d/--directory` (predefinito: `src`) usando il glob `-p/--pattern` (predefinito: `**/*Repository.ts`). Le posizioni di output per il codice generato provengono dalla sezione `generate` di `kysera.config.ts`:

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Vedi anche {#see-also}

- [Comandi Generate](/it/docs/cli/generate) - Genera codice per i repository
- [@kysera/repository](/it/docs/api/repository) - API di Repository
- [Pattern Repository](/it/docs/core-concepts/repository-pattern) - Concetti sui repository
