---
title: "plugin"
description: "Plugin-Verwaltung und -Konfiguration"
slug: "/de/docs/cli/plugin"
locale: "de"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Tools zur Plugin-Verwaltung und -Konfiguration für das Auffinden, Aktivieren und Konfigurieren von Kysera-Plugins.

## Befehle {#commands}

| Befehl    | Beschreibung                                  |
| --------- | --------------------------------------------- |
| `list`    | Verfügbare und installierte Plugins auflisten |
| `enable`  | Ein Plugin aktivieren                         |
| `disable` | Ein Plugin deaktivieren                       |
| `config`  | Plugin-Einstellungen konfigurieren            |

## list {#list}

Die Standardliste untersucht installierte Pakete unter `node_modules/@kysera` sowie lokale `plugins/`-Einträge. `--available` zeigt einen integrierten Katalog, dessen Beispielversionen nicht die Registry widerspiegeln. Sind beide Flags gesetzt, hat `--installed` Vorrang.

```bash
kysera plugin list [options]
```

### Optionen {#options}

| Option                  | Beschreibung                                    |
| ----------------------- | ----------------------------------------------- |
| `--installed`           | Nur installierte Plugins anzeigen               |
| `--available`           | Den integrierten Katalog anzeigen               |
| `--enabled`             | Nur aktivierte Plugins anzeigen                 |
| `--disabled`            | Nur deaktivierte Plugins anzeigen               |
| `-c, --category <type>` | Nach Kategorie filtern                          |
| `-s, --search <query>`  | Plugins nach Name oder Beschreibung durchsuchen |
| `--show-details`        | Detaillierte Plugin-Informationen anzeigen      |
| `--json`                | Als JSON ausgeben                               |
| `--config <path>`       | Pfad zur Konfigurationsdatei                    |

### Plugin-Kategorien {#plugin-categories}

| Kategorie    | Beschreibung                 |
| ------------ | ---------------------------- |
| `database`   | Datenbank-Plugins            |
| `schema`     | Schema-Modifikations-Plugins |
| `query`      | Query-Erweiterungs-Plugins   |
| `audit`      | Audit- und Logging-Plugins   |
| `cache`      | Caching-Plugins              |
| `validation` | Validierungs-Plugins         |

### Beispiele {#examples}

```bash
# List local plugins
kysera plugin list

# List installed plugins only
kysera plugin list --installed

# Show the built-in catalog
kysera plugin list --available

# Filter by category
kysera plugin list --category audit

# Search plugins
kysera plugin list --search "soft delete"

# Show detailed information
kysera plugin list --show-details

# Show only enabled plugins
kysera plugin list --enabled
```

### Ausgabe {#output}

Die lokale Liste leitet Namen und Versionen aus den Paket-Manifesten ab. Verwenden Sie `--show-details`, um verfügbare zusätzliche Metadaten anzuzeigen. Der angezeigte Aktivierungsstatus spiegelt die geladene Konfiguration wider. Überprüfen Sie das Executor-Setup der Anwendung, um das Laufzeitverhalten zu verifizieren.

### Plugin-Status {#plugin-status}

| Status      | Indikator | Beschreibung                             |
| ----------- | --------- | ---------------------------------------- |
| Aktiviert   | ●         | In der Konfiguration aktiviert           |
| Deaktiviert | ●         | Plugin ist installiert, aber nicht aktiv |
| Installiert | ●         | Plugin ist installiert, Status unbekannt |
| Verfügbar   | ◯         | Im integrierten Katalog aufgeführt       |

## enable {#enable}

Ein installiertes Plugin aktivieren.

```bash
kysera plugin enable [name] [options]
```

### Argumente {#arguments}

| Argument | Beschreibung                                            |
| -------- | ------------------------------------------------------- |
| `name`   | Plugin-Name (z. B. @kysera/audit); optional mit `--all` |

### Optionen {#options-1}

| Option            | Beschreibung                             |
| ----------------- | ---------------------------------------- |
| `--all`           | Alle installierten Plugins aktivieren    |
| `-f, --force`     | Aktivierung ohne Prüfungen erzwingen     |
| `--configure`     | Plugin nach dem Aktivieren konfigurieren |
| `--restart`       | Hinweis zum Neustart anzeigen            |
| `--json`          | Als JSON ausgeben                        |
| `--config <path>` | Pfad zur Konfigurationsdatei             |

### Beispiele {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Auswirkung {#effect}

Die CLI validiert das Plugin und speichert den Aktivierungsstatus in der ausgewählten Konfiguration. `--restart` gibt einen Hinweis aus. Wenden Sie die neue Konfiguration in Ihrer Anwendung an und starten Sie diese bei Bedarf separat neu.

## disable {#disable}

Ein aktiviertes Plugin deaktivieren, ohne es zu deinstallieren.

```bash
kysera plugin disable [name] [options]
```

### Argumente {#arguments-1}

| Argument | Beschreibung                                            |
| -------- | ------------------------------------------------------- |
| `name`   | Plugin-Name (z. B. @kysera/audit); optional mit `--all` |

### Optionen {#options-2}

| Option            | Beschreibung                                      |
| ----------------- | ------------------------------------------------- |
| `--all`           | Alle aktivierten Plugins deaktivieren             |
| `-f, --force`     | Deaktivierung ohne Abhängigkeitsprüfung erzwingen |
| `--keep-config`   | Plugin-Konfiguration beibehalten                  |
| `--restart`       | Hinweis zum Neustart anzeigen                     |
| `--json`          | Als JSON ausgeben                                 |
| `--config <path>` | Pfad zur Konfigurationsdatei                      |

### Beispiele {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Auswirkung {#effect-1}

Die CLI speichert `enabled: false` und lässt das Paket installiert. Verwenden Sie `--keep-config`, um Einstellungen beizubehalten. Eine laufende Anwendung verwendet weiterhin ihre bisherigen Plugins, bis sie die Konfiguration neu lädt.

## config {#config}

Plugin-Einstellungen konfigurieren.

```bash
kysera plugin config [name] [options]
```

### Argumente {#arguments-2}

| Argument | Beschreibung                            |
| -------- | --------------------------------------- |
| `name`   | Plugin-Name (z. B. @kysera/soft-delete) |

### Optionen {#options-3}

| Option            | Beschreibung                                    |
| ----------------- | ----------------------------------------------- |
| `-g, --get <key>` | Einen Konfigurationswert abrufen                |
| `-s, --set <key>` | Einen Konfigurationsschlüssel setzen            |
| `--value <value>` | Wert für den über `--set` angegebenen Schlüssel |
| `--reset`         | Auf Standardkonfiguration zurücksetzen          |
| `--force`         | Zurücksetzen ohne Rückfrage bestätigen          |
| `--show`          | Aktuelle Konfiguration anzeigen                 |
| `--edit`          | Konfiguration interaktiv bearbeiten             |
| `--validate`      | Konfiguration validieren                        |
| `--export <file>` | Konfiguration in eine Datei exportieren         |
| `--import <file>` | Konfiguration aus einer Datei importieren       |
| `--json`          | Als JSON ausgeben                               |
| `--config <path>` | Pfad zur Konfigurationsdatei                    |

Das Setzen eines Werts erfolgt über das Paar `--set <key> --value <value>` — ein Schlüssel pro Aufruf; führen Sie den Befehl für jeden weiteren Schlüssel erneut aus.

### Beispiele {#examples-3}

```bash
# Show current configuration
kysera plugin config @kysera/soft-delete --show

# Set a configuration value (one key per invocation)
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at

# Get a specific value
kysera plugin config @kysera/soft-delete --get deletedAtColumn

# Edit interactively
kysera plugin config @kysera/audit --edit

# Reset to defaults
kysera plugin config @kysera/soft-delete --reset
```

### Konfiguration in kysera.config.ts {#configuration-in-kyseraconfigts}

Die Plugin-Konfiguration wird in der Konfigurationsdatei unter den Schlüsseln `softDelete`, `timestamps`, `audit` und `rls` gespeichert:

```typescript example
export default {
  plugins: {
    softDelete: {
      enabled: true,
      deletedAtColumn: 'deleted_at',
      includeDeleted: false
    },
    timestamps: {
      enabled: true,
      createdAtColumn: 'created_at',
      updatedAtColumn: 'updated_at'
    },
    audit: {
      enabled: true,
      auditTable: 'audit_logs'
    }
  }
}
```

## Offizielle Plugins {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Soft-Delete-Unterstützung mit automatischer Filterung.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Automatische Zeitstempel `created_at` und `updated_at`.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Umfassendes Audit-Logging.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Row-Level Security für mandantenfähige Anwendungen.

```bash
kysera plugin enable @kysera/rls
```

## Eigene Plugins {#custom-plugins}

Sie können eigene Plugins in einem `plugins/`-Verzeichnis erstellen:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Eigene Plugins werden automatisch von `kysera plugin list` erkannt.

## Siehe auch {#see-also}

- [Plugin-Übersicht](/de/docs/plugins/overview) – Plugin-Architektur
- [@kysera/soft-delete](/de/docs/plugins/soft-delete) – Soft-Delete-Plugin
- [@kysera/audit](/de/docs/plugins/audit) – Audit-Plugin
- [@kysera/timestamps](/de/docs/plugins/timestamps) – Timestamps-Plugin
- [Plugins entwickeln](/de/docs/plugins/authoring-guide) – Eigene Plugins erstellen

## Nicht-interaktive Verwendung und Abbruch {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all` und `plugin config --reset`
erfordern eine ausdrückliche Bestätigung. Fügen Sie in CI, Pipes oder im `--json`-Modus
explizit `--force` hinzu. Bei `enable`/`disable` umgeht `--force` zudem die
dokumentierten Plugin-Prüfungen; es ist nicht nur eine Anzeigeoption. Das Auswählen
eines Plugins und das Bearbeiten seiner Felder erfordern ein interaktives Terminal.
Verwenden Sie in Automatisierungen einen expliziten Namen sowie `--set --value`.
Der Abbruch einer Auswahl oder eines bearbeiteten Felds beendet den Vorgang, ohne
eine unvollständige Konfiguration zu speichern.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
