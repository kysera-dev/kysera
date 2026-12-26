---
title: "CLI-Übersicht"
description: "Übersicht und Installation des Kysera-CLI-Tools"
slug: "/de/docs/cli/overview"
locale: "de"
canonicalId: "cli/overview"
canonicalSha256: "caf87be05c025e6a"
---

# Kysera CLI {#kysera-cli}

Kommandozeilenschnittstelle für Kysera – Datenbankverwaltung, Migrationen, Codegenerierung und mehr.

## Installation {#installation}

Verwenden Sie Node.js 22.18 oder höher für die CLI. Konfigurieren Sie die [Omnitron-Registry](/de/docs/getting-started#prerequisites) im Projektstammverzeichnis. Die Registry stellt außerdem `@xec-sh/kit` bereit und dient als Proxy für Abhängigkeiten von Drittanbietern. Für das Lesen von Paketen ist keine Anmeldung erforderlich.

```bash
npm install --save-dev --save-exact @kysera/cli@0.10.7
npm exec -- kysera --version
npm exec -- kysera --help
```

## Schnellstart {#quick-start}

Führen Sie diese Befehle aus dem konfigurierten Projekt heraus aus. Der Starter erstellt eigene Registry-Einstellungen. Verwenden Sie ein neues Verzeichnis und eine leere Entwicklungsdatenbank. Um die Dateien vor der Installation der Abhängigkeiten zu prüfen, fügen Sie `--no-install` hinzu und führen Sie anschließend `npm install` im generierten Projekt aus.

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

## Globale Optionen {#global-options}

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

Globale Flags werden **sowohl vor als auch nach** dem Unterbefehl erkannt – `kysera --json migrate status` und `kysera migrate status --json` verhalten sich identisch. Wenn ein Unterbefehl dasselbe Flag selbst definiert, hat der beim Unterbefehl angegebene Wert Vorrang.

Der Root-Befehl registriert `--version` und `--quiet` bewusst nur als Langformen, sodass einbuchstabige Kurzformen wie `-v` und `-q` immer zum aufgerufenen Unterbefehl gehören: `kysera migrate status -v` aktiviert die ausführliche Ausgabe und `kysera query analyze -q "SELECT 1"` übergibt die Abfrage.

## CLI-Verträge {#cli-contracts}

Diese Regeln gelten über alle Befehle hinweg – Sie können sich bei der Erstellung von Skripten fest darauf verlassen:

- **stdout liefert Daten, stderr liefert Diagnosen.** Ergebnisse (JSON, Tabellen, generiertes SQL) gehen an stdout; Fortschrittshinweise, Warnungen und Fehler gehen an stderr. `kysera migrate list --json > list.json` fängt niemals Spinner-Ausgaben mit ein.
- **JSON ist ein Ausgabeformat, keine Zustimmung.** Befehle mit JSON-Ergebnissen geben diese auf stdout aus; Fehler nutzen ein JSON-Dokument (`{ "error": { name, message, code, suggestions } }`) auf stderr. Interaktives Bearbeiten ist im JSON-Modus nicht möglich; `init --json` schlägt vor dem Schreiben fehl, da die Projektgerüst-Erstellung keinen JSON-Ergebnisvertrag hat.
- **Exit-Codes.** `0` bei Erfolg, `1` bei jedem Fehler. `--help` und `--version` enden mit `0`. `kysera doctor` endet mit `0`, wenn keine Prüfung fehlschlägt (Warnungen sind zulässig).
- **Bestätigung erfolgt explizit.** Geschütztes Erstellen/Klonen von Schemas, Bereinigungen (Purges), Audit-Wiederherstellungen, Massenänderungen an Plugins, Konfigurations-Resets und automatische Korrekturen erfordern eine explizite Bestätigung. Ohne beide TTY-Streams oder im JSON-Modus schlagen sie mit `CONFIRMATION_REQUIRED` fehl, sofern nicht `--force` übergeben wird. Ablehnung und Abbruch einer Eingabeaufforderung gelten niemals als Zustimmung.
- **Dry-Run-Unterstützung wird explizit deklariert.** Der ausgewählte Befehl muss `--dry-run` in seiner Hilfe aufführen; andernfalls bricht `DRY_RUN_UNSUPPORTED` die Ausführung vor der Aktion ab. Migrationen sowie die Audit-/RLS-Generatoren bieten Vorschauen ohne Schreibvorgänge.
- **Startverhalten.** Der Befehlsbaum wird sofort (eager) registriert und schwere Abhängigkeiten werden verzögert (lazy) geladen.
- **Version aus dem Paket.** `kysera --version` meldet die Paketversion von `@kysera/cli`.

## Befehlsgruppen {#command-groups}

### [init](/de/docs/cli/init) {#init}

Lassen Sie den Namen weg, um die interaktive Einrichtung zu starten, oder übergeben Sie einen Namen und Optionen für einen skriptgesteuerten Lauf.

```bash
kysera init
kysera init my-app -d postgres -t api
```

### [doctor](/de/docs/cli/doctor) {#doctor}

Diagnostiziert den Zustand von Umgebung, Konfiguration, Treiber und Datenbank.

```bash
kysera doctor
kysera doctor --json        # { checks: [...], summary } for CI
```

### [migrate](/de/docs/cli/migrate) {#migrate}

Verwaltung von Datenbankmigrationen auf Basis von `@kysera/migrations` (mit Advisory-Locks und Prüfsummenverifizierung).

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

### [generate](/de/docs/cli/generate) {#generate}

Codegenerierung aus dem Datenbankschema (Alias: `kysera g`).

```bash
kysera generate database     # one Kysely schema file for the whole DB
kysera generate model users
kysera generate repository users
kysera generate crud users
```

### [db](/de/docs/cli/db) {#db}

Datenbank-Hilfsprogramme.

```bash
kysera db seed               # Run seeders
kysera db reset              # Reset database (drops all tables!)
kysera db tables             # List tables
kysera db dump               # Export data
kysera db restore            # Restore from backup
kysera db introspect         # Introspect schema
kysera db console            # Interactive SQL console
```

### [schema](/de/docs/cli/schema) {#schema}

PostgreSQL-Schemaverwaltung für Mandantenarchitekturen (Multi-Tenant).

```bash
kysera schema list           # List all schemas
kysera schema create <name>  # Create a new schema
kysera schema drop <name>    # Drop a schema
kysera schema info <name>    # Show schema details
kysera schema clone <s> <t>  # Clone schema structure
kysera schema compare <a> <b># Compare two schemas
```

### [health](/de/docs/cli/health) {#health}

Zustandsüberwachung (Health Monitoring).

```bash
kysera health check
kysera health watch
kysera health watch --log health.log
kysera health metrics
```

### [test](/de/docs/cli/test) {#test}

Verwaltung von Testumgebungen.

```bash
kysera test setup
kysera test seed
kysera test teardown
```

### [audit](/de/docs/cli/audit) {#audit}

Audit-Logging und Verlaufsverfolgung.

```bash
kysera audit init              # Generate the audit-table migration
kysera audit logs              # View audit logs
kysera audit history <t> <id>  # View entity history
kysera audit restore <id>      # Restore from audit
kysera audit stats             # Audit statistics
kysera audit cleanup           # Clean old logs
```

### [rls](/de/docs/cli/rls) {#rls}

Natives PostgreSQL Row-Level Security aus einem `defineRLSSchema`-Modul.

```bash
kysera rls generate ./rls/schema.ts     # print CREATE POLICY statements
kysera rls migration ./rls/schema.ts    # emit a Kysely migration
```

### [debug](/de/docs/cli/debug) {#debug}

Werkzeuge für Debugging und Performance-Analyse.

```bash
kysera debug sql               # SQL query debugging
kysera debug profile           # Performance profiling
kysera debug errors            # Error analysis
kysera debug circuit-breaker   # Circuit breaker status
kysera debug analyzer          # Query analyzer
```

### [query](/de/docs/cli/query) {#query}

Hilfsprogramme für Datenbankabfragen.

```bash
kysera query by-timestamp      # Query by timestamp range
kysera query soft-deleted      # Manage soft-deleted records
kysera query analyze           # Analyze query performance
kysera query explain           # Show execution plan
```

### [repository](/de/docs/cli/repository) {#repository}

Introspektion und Verwaltung von Repositories.

```bash
kysera repository list         # List all repositories
kysera repository inspect -c <name>  # Inspect repository
kysera repository validate     # Validate schemas
kysera repository methods      # Show available methods
```

### [plugin](/de/docs/cli/plugin) {#plugin}

Plugin-Verwaltung und -Konfiguration.

```bash
kysera plugin list             # List available plugins
kysera plugin enable <name>    # Enable a plugin
kysera plugin disable <name>   # Disable a plugin
kysera plugin config <name>    # Configure plugin
```

## Konfiguration {#configuration}

Erstellen Sie `kysera.config.ts` in Ihrem Projektstammverzeichnis. Exportieren Sie ein einfaches Objekt oder verwenden Sie [`defineConfig`](/de/docs/cli/configuration#configuration-file) zur Typprüfung.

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

Einstellungen werden in der Rangfolge **Flags > Umgebungsvariablen > `.env` > Konfigurationsdatei > Standardwerte** aufgelöst: Eine `.env`-Datei im Arbeitsverzeichnis wird automatisch geladen (sie überschreibt niemals bereits in der Umgebung gesetzte Variablen), `DATABASE_URL` überschreibt die konfigurierte Verbindung, und `KYSERA_CONFIG` benennt eine Konfigurationsdatei, wenn `--config` nicht angegeben ist. Die vollständige Referenz finden Sie unter [Konfiguration](/de/docs/cli/configuration).

## Shell-Vervollständigungen {#shell-completions}

Tab-Vervollständigungsskripte für bash, zsh und fish werden aus dem tatsächlichen Befehlsbaum generiert (alle 15 Top-Level-Befehle und 61 Unterbefehle, einschließlich der Optionen pro Unterbefehl und Enum-Werte). Sie befinden sich im Kysera-Repository unter [`apps/cli/scripts/completions/`](https://github.com/kysera-dev/kysera/tree/main/apps/cli/scripts/completions) – holen Sie sich die Datei für Ihre Shell:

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

Die Vervollständigung deckt auch aufgezählte Optionswerte ab, z. B. bietet `kysera init --database <TAB>` die Werte `postgres mysql sqlite` an.

## Unterstützte Umgebungen {#environment-support}

- **Node.js** >= 22.18
- **Bun** >= 1.0
- **Datenbank**: PostgreSQL, MySQL, SQLite
