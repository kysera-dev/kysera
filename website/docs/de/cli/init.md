---
title: "init"
description: "Neues Kysera-Projekt initialisieren"
slug: "/de/docs/cli/init"
locale: "de"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Erstellen Sie ein Starter-Projekt mit der [Kysera CLI](/de/docs/cli/overview#installation) über interaktive Eingabeaufforderungen oder Kommandozeilenoptionen. Die CLI schreibt die [Omnitron-Registry-URL](/de/docs/getting-started#prerequisites) in die `.npmrc` des neuen Projekts. Außerdem erzeugt sie `pnpm-workspace.yaml` für pnpm oder `.yarnrc.yml` für Yarn. Die generierten Einstellungen enthalten keine Zugangsdaten und lassen Ihre Benutzerkonfiguration unberührt.

Das Starter-Projekt erfordert Node.js 22.18.0 oder neuer. Es fixiert die Kysera-Pakete auf die CLI-Version und nutzt die Abhängigkeitsbereiche der CLI für Kysely und den ausgewählten Treiber. Die TypeScript-Vorlagen für PostgreSQL und SQLite enthalten die jeweiligen Treiber-Typen.

Das generierte `checkConnection()` führt `SELECT 1` aus, was bereits vor der ersten Migration funktioniert. Schlägt eine Abfrage fehl, beendet sich der Basic-Starter mit einem Status ungleich null, die REST-Health-Route liefert HTTP 503 zurück und der GraphQL-Health-Resolver meldet `unhealthy`.

## Verwendung {#usage}

```bash
kysera init [project-name]
```

Lassen Sie den Projektnamen für eine interaktive Einrichtung im Terminal weg. In einem Skript übergeben Sie den Projektnamen und die Optionen explizit. `--json` wird nicht unterstützt und schlägt fehl, bevor Dateien geschrieben werden.

:::caution{title="Aktuelles Verzeichnis"}
Ein benanntes Verzeichnis muss neu oder leer sein. `kysera init .` kann mit unbeteiligten Dateien koexistieren. Es prüft geplante Pfade vor dem Schreiben und weigert sich, vorhandene Dateien zu überschreiben. Eine Paketmanager-Konfiguration, ein Lockfile oder `node_modules` kann `REGISTRY_CONFLICT` auslösen. Wählen Sie in diesem Fall ein neues Verzeichnis.

Bei aktiviertem Git löst ein vorhandenes `.git` oder ein explizites Git-Ziel in der Umgebung `GIT_TARGET_CONFLICT` aus. Die Initialisierung versucht, nur die generierten Dateien zu committen. Nutzen Sie `--no-git --no-install`, um diese vor der Ausführung eines der beiden Schritte zu prüfen. Schlägt der Installer fehl, beheben Sie das gemeldete Problem und führen Sie den Install-Befehl des gewählten Paketmanagers im generierten Projekt aus.
:::

## Optionen {#options}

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

## Vorlagen {#templates}

Die folgenden Verzeichnisbäume zeigen die TypeScript-Vorlagen. Alle enthalten ein Datenbankmodul und eine Beispiel-Umgebungsdatei. PostgreSQL- und MySQL-Projekte enthalten außerdem `SECURITY.md`.

### basic {#basic}

Minimales Setup mit Kernpaketen:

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

Express.js-REST-API-Setup:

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

Apollo-GraphQL-Server:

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

Monorepo-Verzeichnisstruktur:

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

Bei der Monorepo-Vorlage fügt `--package-manager pnpm` `apps/*` und `packages/*` zu `pnpm-workspace.yaml` hinzu. Andere pnpm-Vorlagen verwenden `.`. Fügen Sie Ihre eigene Turbo-Konfiguration hinzu, falls Sie Task-Orchestrierung wünschen.

## Verfügbare Plugins {#available-plugins}

Die ausgewählten Pakete werden als Abhängigkeiten hinzugefügt und in der CLI-Konfiguration als aktiviert markiert. Das `database`-Modul des Starters erstellt eine Kysely-Instanz. Registrieren Sie die Plugins mit [`createExecutor`](/de/docs/api/executor) oder [`createORM`](/de/docs/api/repository), um ihr Laufzeitverhalten zu aktivieren.

- `timestamps` - Automatisches `created_at`/`updated_at`
- `soft-delete` - Soft-Delete-Funktionalität
- `audit` - Audit-Logging
- `rls` - Row-Level Security

## Beispiele {#examples}

### Interaktiver Modus {#interactive-mode}

```bash
kysera init
```

### Nicht-interaktiv {#non-interactive}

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

### JavaScript-Projekte {#javascript-projects}

Ab Kysera 0.10.7 erstellt `--no-typescript` ESM-JavaScript-Quelldateien, `kysera.config.js` und `eslint.config.js`. `tsconfig.json`, die TypeScript-Build- und Type-Check-Skripte sowie reine TypeScript-Entwicklungsabhängigkeiten entfallen. Generierte Migrationen verwenden das Muster `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

Das generierte `migrate:create`-Skript übergibt `--no-ts`. Für einen direkten CLI-Aufruf verwenden Sie `kysera migrate create create_users --no-ts`. Die Anwendung läuft über `src/index.js`, und `npm run dev` nutzt den Watch-Modus von Node.

## Generierte Dateien {#generated-files}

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

Der Migrationsstatus wird standardmäßig in der Tabelle `migrations` nachverfolgt; setzen Sie `migrations.tableName` nur, wenn Sie eine andere Tabelle benötigen.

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

Kopieren Sie die Datei nach `.env` und hinterlegen Sie Zugangsdaten für eine bestehende Datenbank. Die CLI liest `.env` im Arbeitsverzeichnis und behält bereits in der Umgebung gesetzte Variablen bei. Der Standalone-Starter liest `process.env`. Bei einem kompilierten TypeScript-Starter laden Sie die Datei beim Start von Node explizit.

```bash
npm run build
node --env-file=.env dist/index.js
```
