---
title: "Présentation de la CLI"
description: "Présentation et installation de l'outil en ligne de commande Kysera"
slug: "/fr/docs/cli/overview"
locale: "fr"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# CLI Kysera {#kysera-cli}

Interface en ligne de commande pour Kysera : gestion de bases de données, migrations, génération de code et plus encore.

## Installation {#installation}

Utilisez Node.js 22.18 ou une version ultérieure pour la CLI. Configurez le [registre Omnitron](/fr/docs/getting-started#prerequisites) à la racine du projet. Le registre fournit également `@xec-sh/kit` et sert de proxy pour les dépendances tierces. La lecture des paquets ne nécessite aucune authentification.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Démarrage rapide {#quick-start}

Exécutez ces commandes depuis le projet configuré. Le modèle de démarrage crée ses propres paramètres de registre. Utilisez un nouveau répertoire et une base de données de développement vide. Pour inspecter les fichiers avant d'installer les dépendances, ajoutez `--no-install` puis exécutez `npm install` dans le projet généré.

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

## Options globales {#global-options}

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

Les options globales sont reconnues **aussi bien avant qu'après** la sous-commande — `kysera --json migrate status` et `kysera migrate status --json` se comportent de manière identique. Lorsqu'une sous-commande définit elle-même la même option, la valeur passée à la sous-commande l'emporte.

La commande racine enregistre volontairement `--version` et `--quiet` uniquement sous forme longue, afin que les options courtes d'une seule lettre comme `-v` et `-q` appartiennent toujours à la sous-commande invoquée : `kysera migrate status -v` active la sortie détaillée, et `kysera query analyze -q "SELECT 1"` transmet la requête.

## Contrats de la CLI {#cli-contracts}

Ces garanties s'appliquent à chaque commande — vous pouvez écrire vos scripts en toute confiance sur cette base :

- **stdout pour les données, stderr pour les diagnostics.** Les résultats (JSON, tableaux, SQL généré) vont sur stdout ; les messages de progression, avertissements et erreurs vont sur stderr. `kysera migrate list --json > list.json` ne capture jamais le bruit de l'indicateur de chargement.
- **JSON est un format de sortie, pas un consentement.** Les commandes ayant des résultats JSON les émettent sur stdout ; les erreurs utilisent un document JSON (`{ "error": { name, message, code, suggestions } }`) sur stderr. L'édition interactive ne peut pas s'exécuter en mode JSON ; `init --json` échoue avant toute écriture car l'initialisation de projet n'a pas de contrat de résultat JSON.
- **Codes de sortie.** `0` en cas de succès, `1` en cas d'échec. `--help` et `--version` retournent `0`. `kysera doctor` retourne `0` lorsqu'aucune vérification n'échoue (les avertissements sont autorisés).
- **La confirmation est explicite.** La création ou le clonage protégé de schémas, les purges, la restauration d'audit, les modifications groupées de plugins, les réinitialisations de configuration et les corrections automatiques exigent une confirmation positive. Sans les deux flux TTY, ou en mode JSON, ces opérations échouent avec `CONFIRMATION_REQUIRED` à moins que `--force` ne soit fourni. Un refus ou l'annulation de l'invite ne devient jamais un consentement.
- **La prise en charge de la simulation (`dry-run`) est déclarée.** La commande sélectionnée doit lister `--dry-run` dans son aide ; sinon `DRY_RUN_UNSUPPORTED` interrompt l'exécution avant son action. Les migrations ainsi que les générateurs d'audit/RLS implémentent des aperçus sans écriture.
- **Démarrage.** L'arbre des commandes est enregistré de manière immédiate (eager) et les dépendances lourdes sont chargées paresseusement (lazy).
- **Version issue du paquet.** `kysera --version` indique la version du paquet `@kysera/cli`.

## Groupes de commandes {#command-groups}

### [init](/fr/docs/cli/init) {#init}

Omettez le nom pour démarrer la configuration interactive, ou passez un nom et des options pour une exécution scriptée.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/fr/docs/cli/doctor) {#doctor}

Diagnostique l'environnement, la configuration, le pilote et l'état de santé de la base de données.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/fr/docs/cli/migrate) {#migrate}

Gestion des migrations de base de données, construite sur `@kysera/migrations` (avec verrous consultatifs et vérification par somme de contrôle).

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

### [generate](/fr/docs/cli/generate) {#generate}

Génération de code à partir du schéma de base de données (alias : `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/fr/docs/cli/db) {#db}

Utilitaires de base de données.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/fr/docs/cli/schema) {#schema}

Gestion des schémas PostgreSQL pour les architectures multi-locataires (multi-tenant).

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/fr/docs/cli/health) {#health}

Surveillance de l'état de santé.

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/fr/docs/cli/test) {#test}

Gestion de l'environnement de test.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/fr/docs/cli/audit) {#audit}

Journalisation d'audit et suivi de l'historique.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/fr/docs/cli/rls) {#rls}

Row-Level Security native PostgreSQL à partir d'un module `defineRLSSchema`.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/fr/docs/cli/debug) {#debug}

Outils de débogage et d'analyse des performances.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/fr/docs/cli/query) {#query}

Utilitaires de requêtage de base de données.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/fr/docs/cli/repository) {#repository}

Introspection et gestion des repositories.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/fr/docs/cli/plugin) {#plugin}

Gestion et configuration des plugins.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Configuration {#configuration}

Créez `kysera.config.ts` à la racine de votre projet. Exportez un objet simple ou utilisez [`defineConfig`](/fr/docs/cli/configuration#configuration-file) pour bénéficier du typage.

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

Les paramètres sont résolus selon l'ordre de priorité **options CLI > environnement > `.env` > fichier de configuration > valeurs par défaut** : un fichier `.env` dans le répertoire de travail est chargé automatiquement (il n'écrase jamais les variables déjà définies dans l'environnement), `DATABASE_URL` remplace la connexion configurée et `KYSERA_CONFIG` désigne un fichier de configuration lorsque `--config` n'est pas précisé. Consultez [Configuration](/fr/docs/cli/configuration) pour la référence complète.

## Complétion shell {#shell-completions}

Les scripts de complétion par tabulation pour bash, zsh et fish sont générés à partir de l'arbre réel des commandes (les 15 commandes de premier niveau et 61 sous-commandes, y compris les options par sous-commande et les valeurs d'énumération). Ils se trouvent dans le dépôt Kysera sous [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) — récupérez le fichier correspondant à votre shell :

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

La complétion couvre également les valeurs d'options énumérées, par exemple `kysera init --database <TAB>` propose `postgres mysql sqlite`.

## Environnements pris en charge {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Bases de données** : PostgreSQL, MySQL, SQLite
