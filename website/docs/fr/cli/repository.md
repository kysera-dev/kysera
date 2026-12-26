---
title: "repository"
description: "Introspection et gestion des repositories"
slug: "/fr/docs/cli/repository"
locale: "fr"
canonicalId: "cli/repository"
canonicalSha256: "50f71fc71e18541f"
---

# kysera repository {#kysera-repository}

Outils d'introspection et de gestion des repositories pour analyser et valider vos classes repository.

## Commandes {#commands}

| Commande   | Description                                          |
| ---------- | ---------------------------------------------------- |
| `list`     | Lister toutes les classes repository dans le projet  |
| `inspect`  | Inspecter un repository en détail                    |
| `validate` | Valider les schémas par rapport à la base de données |
| `methods`  | Afficher les méthodes disponibles du repository      |

## list {#list}

Liste toutes les classes repository trouvées dans le projet.

```bash
kysera repository list [options]
```

### Options {#options}

| Option                   | Description                                                            |
| ------------------------ | ---------------------------------------------------------------------- |
| `-d, --directory <path>` | Répertoire à analyser (par défaut : src)                               |
| `-p, --pattern <glob>`   | Motif de fichier à faire correspondre (par défaut : \**/*Repository.ts) |
| `--show-methods`         | Afficher les méthodes du repository                                    |
| `--show-schemas`         | Afficher les schémas d'entités                                         |
| `--json`                 | Sortie au format JSON                                                  |
| `--config <path>`        | Chemin vers le fichier de configuration                                |

### Exemples {#examples}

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

### Sortie {#output}

**Vue tableau (par défaut) :**

| Repository     | Table | Chemin                      | Méthodes | Fonctionnalités |
| -------------- | ----- | --------------------------- | -------- | --------------- |
| UserRepository | users | src/repos/UserRepository.ts | 12       | V P S           |

Indicateurs de fonctionnalités :

- `V` - Possède une validation (Zod/Valibot)
- `P` - Possède une pagination
- `S` - Possède une suppression logique (soft delete)

**Vue détaillée (avec `--show-methods` ou `--show-schemas`) :**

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

### Résumé {#summary}

La commande fournit un résumé indiquant :

- Nombre total de repositories trouvés
- Pourcentage avec validation
- Pourcentage avec pagination
- Pourcentage avec suppression logique

## inspect {#inspect}

Inspecte un repository spécifique en détail.

```bash
kysera repository inspect [options]
```

Le repository est sélectionné avec `-f/--file` ou `-c/--className` — il n'y a pas d'argument positionnel.

### Options {#options-1}

| Option                   | Description                                           |
| ------------------------ | ----------------------------------------------------- |
| `-f, --file <path>`      | Fichier du repository à inspecter                     |
| `-c, --className <name>` | Nom de la classe repository                           |
| `--show-ast`             | Afficher l'arbre syntaxique abstrait (AST)            |
| `--show-dependencies`    | Afficher le graphe des dépendances                    |
| `--show-complexity`      | Afficher les métriques de complexité                  |
| `--show-database`        | Afficher les informations de table de base de données |
| `--json`                 | Sortie au format JSON                                 |
| `--config <path>`        | Chemin vers le fichier de configuration               |

### Exemples {#examples-1}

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

### Sortie {#output-1}

L'inspection fournit :

- Chemin et emplacement du fichier
- Nom de la table
- Type d'entité
- Toutes les méthodes avec leurs signatures
- Dépendances
- Plugins utilisés
- Détails du schéma de validation

## validate {#validate}

Valide les schémas des repositories par rapport au schéma réel de la base de données.

```bash
kysera repository validate [options]
```

### Options {#options-2}

| Option                   | Description                                                            |
| ------------------------ | ---------------------------------------------------------------------- |
| `-d, --directory <path>` | Répertoire à analyser (par défaut : src)                               |
| `-p, --pattern <glob>`   | Motif de fichier à faire correspondre (par défaut : \**/*Repository.ts) |
| `--fix`                  | Tenter de corriger les problèmes                                       |
| `--force`                | Confirmer les corrections automatiques sans demander confirmation      |
| `--strict`               | Validation stricte (échoue en cas d'avertissements)                    |
| `--show-details`         | Afficher les résultats détaillés de la validation                      |
| `--json`                 | Sortie au format JSON                                                  |
| `--config <path>`        | Chemin vers le fichier de configuration                                |

### Exemples {#examples-2}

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

### Vérifications de validation {#validation-checks}

Le validateur vérifie :

| Vérification            | Description                                                    |
| ----------------------- | -------------------------------------------------------------- |
| Existence des colonnes  | Les propriétés du schéma correspondent aux colonnes de la base |
| Compatibilité des types | Les types TypeScript correspondent aux types SQL               |
| Champs nullables        | Les propriétés optionnelles correspondent aux contraintes NULL |
| Clés primaires          | Les champs d'identifiant correspondent à la clé primaire       |
| Clés étrangères         | Les références correspondent aux contraintes de clé étrangère  |

### Sortie {#output-2}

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

Affiche les méthodes disponibles dans l'ensemble des repositories.

```bash
kysera repository methods [options]
```

### Options {#options-3}

| Option                    | Description                                                          |
| ------------------------- | -------------------------------------------------------------------- |
| `-r, --repository <name>` | Nom de la classe repository                                          |
| `-f, --file <path>`       | Chemin du fichier du repository                                      |
| `-g, --group-by <type>`   | Regrouper par : visibility, type, category (par défaut : visibility) |
| `--filter <pattern>`      | Filtrer les méthodes selon un motif de nom                           |
| `--show-signatures`       | Afficher les signatures complètes des méthodes                       |
| `--show-examples`         | Afficher les exemples d'utilisation                                  |
| `--show-complexity`       | Afficher les métriques de complexité                                 |
| `--markdown`              | Sortie au format documentation Markdown                              |
| `--json`                  | Sortie au format JSON                                                |
| `--config <path>`         | Chemin vers le fichier de configuration                              |

### Exemples {#examples-3}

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

### Sortie {#output-3}

**Vue par défaut :**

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

**Avec signatures :**

```
UserRepository:
  • findById(id: string): Promise<User | null>
  • findByEmail(email: string): Promise<User | null>
  • create(data: CreateUserInput): Promise<User>
  ...
```

## Cas d'utilisation {#use-cases}

### Revue de code {#code-review}

```bash
# Check repository coverage
kysera repository list

# Verify validation is in place
kysera repository list --show-schemas
```

### Synchronisation de la base de données {#database-sync}

```bash
# Check for schema drift
kysera repository validate

# Get fix suggestions after migration
kysera repository validate --fix
```

### Documentation {#documentation}

```bash
# Generate method inventory
kysera repository methods --file src/repositories/UserRepository.ts --json > repository-methods.json

# Export repository details
kysera repository list --json --show-methods > repositories.json
```

### Prise en main {#onboarding}

```bash
# Understand available queries
kysera repository methods --filter "find*"

# Inspect specific repository
kysera repository inspect -c UserRepository
```

## Configuration {#configuration}

Les commandes repository analysent le répertoire indiqué par `-d/--directory` (par défaut : `src`) avec le motif glob `-p/--pattern` (par défaut : `**/*Repository.ts`). Les emplacements de sortie du code généré proviennent de la section `generate` de `kysera.config.ts` :

```typescript example
export default {
  generate: {
    repositories: './src/repositories',
    models: './src/models',
    schemas: './src/schemas'
  }
}
```

## Voir aussi {#see-also}

- [Commandes generate](/fr/docs/cli/generate) - Générer le code des repositories
- [@kysera/repository](/fr/docs/api/repository) - API Repository
- [Pattern Repository](/fr/docs/core-concepts/repository-pattern) - Concepts liés aux repositories
