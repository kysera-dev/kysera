---
title: "migrate"
description: "Befehle für Datenbankmigrationen"
slug: "/de/docs/cli/migrate"
locale: "de"
canonicalId: "cli/migrate"
canonicalSha256: "9718f87195749046"
---

# kysera migrate {#kysera-migrate}

Verwaltung von Datenbankmigrationen. Dies ist die Befehlsgruppe, mit der Sie im Alltag arbeiten: eine Migrationsdatei erstellen, sie anwenden, den aktuellen Zustand der Datenbank prüfen und – falls etwas schiefgelaufen ist – ein Rollback durchführen, einen Zustand übernehmen oder verifizieren. Sie basiert direkt auf dem Runner von [@kysera/migrations](/de/docs/api/migrations), sodass eine Anwendung, die die Bibliothek nutzt, und die CLI dasselbe Verhalten und dieselbe Tracking-Tabelle teilen.

## Kurzreferenz {#quick-reference}

| Befehl     | Beschreibung                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------- |
| `create`   | Neue Migrationsdatei erstellen                                                                                       |
| `up`       | Ausstehende Migrationen ausführen                                                                                    |
| `down`     | Migrationen zurückrollen (Standard: die zuletzt ausgeführte)                                                         |
| `status`   | Ausgeführte vs. ausstehende Migrationen anzeigen                                                                     |
| `list`     | Alle Migrationen auflisten                                                                                           |
| `baseline` | Migrationen als ausgeführt markieren, ohne sie auszuführen                                                           |
| `verify`   | Prüfen, ob ausgeführte Migrationen mit den Dateien auf der Festplatte übereinstimmen (Prüfsummen-Abweichung)         |
| `reset`    | Alle Migrationen zurückrollen (gefährlich!)                                                                          |
| `fresh`    | Alle Tabellen löschen und Migrationen erneut ausführen (gefährlich!)                                                 |

## Wie Ausführungen verfolgt und gesperrt werden {#how-runs-are-tracked-and-locked}

- **Tracking-Tabelle** – Ausgeführte Migrationen werden in der Tabelle `migrations` protokolliert (konfigurierbar über `migrations.tableName`): `name` als Primärschlüssel, `executed_at` sowie eine nullable Spalte `checksum`, die die CLI für `verify` pflegt. Die Struktur ist kompatibel mit Tabellen, die direkt von `@kysera/migrations` erstellt wurden (die Spalte `checksum` wird direkt ergänzt), sowie mit Tabellen älterer CLI-Versionen (deren zusätzliche Spalten weiterhin befüllt werden).
- **Advisory Locks** – Unter PostgreSQL und MySQL werden gleichzeitige Ausführungen über ein Datenbank-Advisory-Lock serialisiert (SQLite unterstützt von Natur aus nur einen Schreibzugriff gleichzeitig). Ein zweites `kysera migrate up` wartet bis zu `migrations.lockTimeout` (Standard: 10s) und schlägt dann mit dem Fehlercode `MIGRATION_LOCKED` fehl – es läuft niemals verschachtelt. Deaktivierbar mit `migrations.lockTable: false` (unsicher).
- **Atomare Protokollierung** – Jede Migration läuft *zusammen mit* ihrem Eintrag in die Tracking-Tabelle innerhalb einer Transaktion, sodass ein Absturz während der Ausführung keine angewendete, aber nicht protokollierte Migration hinterlassen kann.
- **Schreibgeschützte Lesevorgänge** – `status`, `list`, `verify` und jeder `--dry-run` führen keinerlei Schreibvorgänge aus; sie legen nicht einmal die Tracking-Tabelle an.

## Migrationsdateien {#migration-files}

Die Dateien liegen in `migrations.directory` (Standard: `./migrations`) und heißen `YYYYMMDDHHMMSS_name.ts` – die Ausführung erfolgt in der Reihenfolge der Dateinamen, wobei `.ts`, `.js` und `.mjs` gleichermaßen erkannt werden. Jede Migration muss sowohl `up` als auch `down` exportieren:

```typescript title="migrations/20260802140146_create_users.ts" example
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

TypeScript-Migrationen werden direkt importiert – ohne Build-Schritt. Dies nutzt das Type-Stripping von Node.js (die CLI erfordert Node >= 22.18, wo es verfügbar ist; Bun funktioniert ebenfalls), beschränken Sie Migrationen daher auf entfernbare TypeScript-Syntax: Typannotationen sind in Ordnung, Enums und Namespaces jedoch nicht. Zwei Dateien mit demselben Basisnamen (etwa `.ts`- und `.js`-Kopien) führen zu einem Fehler.

## create {#create}

Erstellt eine neue Migrationsdatei. Das Zeitstempel-Präfix wird automatisch generiert.

```bash
kysera migrate create add_users_table
```

**Optionen:**

| Option                  | Beschreibung                                                               |
| ----------------------- | -------------------------------------------------------------------------- |
| `-d, --dir <path>`      | Migrationsverzeichnis (Standard: `./migrations`)                           |
| `--directory <path>`    | Alias für `--dir`                                                          |
| `-t, --template <type>` | Migrations-Vorlage (Standard: `default`)                                   |
| `--ts` / `--no-ts`      | TypeScript (Standard) oder JavaScript generieren                           |
| `--table <name>`        | Tabellenname für tabellenbasierte Vorlagen                                 |
| `--columns <list>`      | Kommagetrennte Spaltendefinitionen (`name:type:nullable:default`)          |
| `--json`                | `{ name, filename, path, template, timestamp }` als JSON ausgeben        |

:::note
`migrate create` akzeptiert `--dir` oder `--directory`. Sind beide angegeben, gewinnt ein explizites `--dir`. Dieser Befehl ignoriert die Einstellung `migrations.directory`. Alle anderen migrate-Befehle berücksichtigen die Konfiguration.
:::

**Vorlagen:** `default`, `create-table`, `alter-table`, `add-columns`, `drop-columns`, `create-index`, `drop-index`, `add-foreign-key`, `seed-data`. Die Vorlagen `alter-table`, `add-columns`, `drop-columns` und `add-foreign-key` erfordern `--table`; `create-table` leitet den Tabellennamen vom Migrationsnamen ab (`add_posts` → `posts`), wenn `--table` weggelassen wird.

Geben Sie für `seed-data` `--table` an und tragen Sie die Datensätze in `up` ein. Das generierte `down` wirft einen Fehler, bis Sie die Schutzabfrage durch ein Rollback ersetzen, das exakt auf diese Datensätze begrenzt ist. Verwenden Sie stabile Identifikatoren und testen Sie beide Richtungen in einer isolierten Datenbank, bevor Sie die Migration anwenden.

**Beispiele:**

```bash
# Empty up/down skeleton
kysera migrate create add_users_table

# Create-table skeleton with columns
kysera migrate create create_posts --template create-table --table posts \
  --columns "title:varchar(255),body:text:nullable,views:integer::0"

# JavaScript migration
kysera migrate create add_flags --no-ts
```

## up {#up}

Führt ausstehende Migrationen aus, beginnend mit der ältesten.

```bash
kysera migrate up
```

**Optionen:**

| Option                 | Beschreibung                                                  |
| ---------------------- | ------------------------------------------------------------- |
| `-t, --to <migration>` | Bis zu einer bestimmten Migration ausführen (einschließlich)  |
| `--steps <number>`     | Anzahl der auszuführenden Migrationen                         |
| `--count <number>`     | Alias für `--steps`                                           |
| `--dry-run`            | Ausführungsplan anzeigen, ohne die Datenbank zu verändern     |
| `-v, --verbose`        | Ausführliche Ausgabe anzeigen                                 |
| `-c, --config <path>`  | Pfad zur Konfigurationsdatei                                  |
| `--json`               | Ergebnisse als JSON ausgeben                                  |
| `-s, --schema <name>`  | PostgreSQL-Schemaname (Standard: `public`)                    |

**Beispiele:**

```bash
# Run everything pending
kysera migrate up

# Only the next two
kysera migrate up --steps 2

# Everything up to and including a target
kysera migrate up --to 20260802140146_add_posts

# See the plan first
kysera migrate up --dry-run
```

Der Fortschritt wird über stderr ausgegeben, eine Zeile pro Migration:

```
Running migrations
↑ 20260802140146_add_posts ✓ (85ms)
↑ 20260802140146_add_users ✓ (5ms)

[OK] 2 migrations completed successfully (90ms)
```

**JSON-Formate** – Ein regulärer Lauf gibt `{ executed, count, duration, dryRun: false }` aus; ein Probelauf (`--dry-run`) gibt den Plan aus:

```bash
$ kysera migrate up --dry-run --json
{
  "dryRun": true,
  "count": 2,
  "plan": [
    { "name": "20260802140146_add_posts", "path": "/work/my-app/migrations/20260802140146_add_posts.ts" },
    { "name": "20260802140146_add_users", "path": "/work/my-app/migrations/20260802140146_add_users.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

Schlägt eine Migration fehl, stoppt der Lauf an dieser Stelle (bereits angewendete Migrationen bleiben angewendet – jede läuft in ihrer eigenen Transaktion), und die Fehlermeldung listet exakt auf, welche Migrationen vor dem Fehler angewendet wurden, welche noch ausstehen und welchen Dateipfad die fehlgeschlagene Migration hat.

:::note{title="up --force wurde entfernt"}
Ältere CLI-Versionen hatten ein Flag `up --force`; der neu entwickelte Runner hat keinen Force-Modus mehr für `up` – beheben Sie die fehlgeschlagene Migration und führen Sie den Befehl erneut aus.
:::

## down {#down}

Rollt Migrationen zurück, beginnend mit der neuesten. **Standardmäßig wird nur die einzelne zuletzt ausgeführte Migration zurückgerollt.**

```bash
kysera migrate down
```

**Optionen:**

| Option                 | Beschreibung                                                     |
| ---------------------- | ---------------------------------------------------------------- |
| `--steps <number>`     | Anzahl der zurückzurollenden Migrationen                         |
| `--count <number>`     | Alias für `--steps`                                              |
| `-t, --to <migration>` | Alles zurückrollen, was *nach* der angegebenen Migration liegt   |
| `--all`                | Alle Migrationen zurückrollen                                    |
| `--dry-run`            | Rollback-Plan anzeigen, ohne die Datenbank zu verändern          |
| `-v, --verbose`        | Ausführliche Ausgabe anzeigen                                    |
| `-c, --config <path>`  | Pfad zur Konfigurationsdatei                                     |
| `--force`              | Bestätigungsabfrage überspringen (verwendet mit `--all`)         |
| `--json`               | Ergebnisse als JSON ausgeben                                     |
| `-s, --schema <name>`  | PostgreSQL-Schemaname (Standard: `public`)                       |

**Beispiele:**

```bash
# Rollback the most recent migration (no prompt)
kysera migrate down

# Rollback the last three
kysera migrate down --steps 3

# Rollback everything applied after a target (the target itself stays)
kysera migrate down --to 20260802140146_add_posts

# Rollback everything — prompts in a terminal, requires --force headless
kysera migrate down --all --force

# Preview
kysera migrate down --dry-run
```

**JSON-Formate** – `{ rolledBack, count, duration, dryRun: false }` für einen regulären Lauf; ein Probelauf (`--dry-run`) hat dasselbe Format `{ dryRun: true, count, plan, table, dialect }` wie `up --dry-run --json`.

:::warning{title="Rollback-Semantik"}
- `down` ohne Optionen rollt exakt **eine** Migration zurück – und zwar ohne Bestätigungsabfrage. Nutzen Sie zuerst `--dry-run`, wenn Sie nicht sicher sind, welche Migration ganz oben liegt.
- `--to <name>` rollt alles zurück, was *nach* `<name>` ausgeführt wurde, und lässt `<name>` selbst angewendet.
- `--all` ist geschützt: In einem TTY fragt es nach einer Bestätigung und in CI-/Pipe-/JSON-Umgebungen **schlägt es fehl**, sofern nicht `--force` angegeben wird – destruktive Operationen laufen niemals automatisch durch.
- Wurde die Datei einer protokollierten Migration gelöscht, verweigert `down` den Vorgang (`FILE_NOT_FOUND`), statt sie stillschweigend zu überspringen und Schema sowie Protokollierung asynchron zurückzulassen. Stellen Sie die Datei wieder her oder übernehmen Sie den aktuellen Zustand mit `baseline`.
:::

## status {#status}

Zeigt ausgeführte gegenüber ausstehenden Migrationen an. Schreibgeschützt.

```bash
kysera migrate status
```

**Optionen:**

| Option                | Beschreibung                                           |
| --------------------- | ------------------------------------------------------ |
| `--json`              | Als JSON ausgeben                                      |
| `-v, --verbose`       | Details zu Dialekt/Schema/Verzeichnis/Tabelle anzeigen |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei                           |
| `-s, --schema <name>` | PostgreSQL-Schemaname (Standard: `public`)             |

Die Textausgabe listet ausgeführte Migrationen (mit Zeitstempeln und einer Markierung, falls eine Datei nicht mehr vorhanden ist) sowie ausstehende Migrationen auf. Das JSON-Format ist für CI-Konsumenten stabil:

```bash
$ kysera migrate status --json
{
  "total": 2,
  "executed": [
    {
      "name": "20260802140146_add_posts",
      "executedAt": "2026-08-02T08:01:47.000Z",
      "checksum": "818423de0f33a778218558a64d0524c3e95193aa..."
    }
  ],
  "pending": [
    { "name": "20260802150000_add_comments", "path": "/work/my-app/migrations/20260802150000_add_comments.ts" }
  ],
  "table": "migrations",
  "dialect": "postgres"
}
```

Mit `--verbose --json` wird ein `database`-Objekt hinzugefügt (Dialekt, Schema, Verbindung) – im Connection-String sind Zugangsdaten dabei immer geschwärzt.

## list {#list}

Listet Migrationen auf, optional gefiltert. Schreibgeschützt; funktioniert auch ohne erreichbare Datenbank, wenn das Migrationsverzeichnis noch nicht existiert (gibt `[]` aus).

```bash
kysera migrate list
```

**Optionen:**

| Option                | Beschreibung                               |
| --------------------- | ------------------------------------------ |
| `--pending`           | Nur ausstehende Migrationen anzeigen       |
| `--executed`          | Nur ausgeführte Migrationen anzeigen       |
| `--json`              | Als JSON ausgeben                          |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei               |
| `-s, --schema <name>` | PostgreSQL-Schemaname (Standard: `public`) |

`list --json` ist ein flaches **Array** – ein Eintrag pro Migration:

```bash
$ kysera migrate list --json
[
  {
    "name": "20260802140146_add_posts",
    "timestamp": "20260802140146",
    "status": "executed",
    "executedAt": "2026-08-02T08:01:47.000Z",
    "path": "/work/my-app/migrations/20260802140146_add_posts.ts"
  }
]
```

## baseline {#baseline}

Markiert Migrationen als ausgeführt, **ohne sie auszuführen** – gedacht für die Übernahme eines bereits vorhandenen Schemas (manuell erstellt, durch ein anderes Tool erzeugt oder aus einem Datenbank-Backup wiederhergestellt).

```bash
kysera migrate baseline <names...>
kysera migrate baseline --all
```

**Optionen:**

| Option                | Beschreibung                                           |
| --------------------- | ------------------------------------------------------ |
| `--all`               | Alle ausstehenden Migrationen als Baseline markieren   |
| `-v, --verbose`       | Ausführliche Ausgabe anzeigen                          |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei                           |
| `--json`              | Ergebnisse als JSON ausgeben                           |
| `-s, --schema <name>` | PostgreSQL-Schemaname (Standard: `public`)             |

Bereits ausgeführte Namen werden übersprungen (gemeldet, kein Fehler); unbekannte Namen schlagen mit der Liste der verfügbaren Migrationen fehl. JSON-Format: `{ marked, skipped, count, table, dialect }`.

**Typischer Ablauf – Übernahme einer bestehenden Datenbank:**

```bash
# The schema already matches migrations 1..N; record that fact:
kysera migrate baseline --all

# From here on, only new migrations actually run:
kysera migrate up
```
## verify {#verify}

Vergleicht ausgeführte Migrationen anhand der zum Ausführungszeitpunkt aufgezeichneten SHA-256-Prüfsummen mit den Dateien auf der Festplatte. Dies ist Ihre Absicherung gegen nachträgliche Verlaufsänderungen: Wurde eine Migration *nach* ihrer Ausführung bearbeitet, beschreibt die Datei nicht mehr das, was in der Datenbank tatsächlich durchgeführt wurde.

```bash
kysera migrate verify
```

**Optionen:**

| Option                | Beschreibung                                                                          |
| --------------------- | ------------------------------------------------------------------------------------- |
| `--update`            | Aktuelle Dateiprüfsummen für ausgeführte Einträge speichern, die noch keine besitzen  |
| `-v, --verbose`       | Ausführliche Ausgabe anzeigen                                                         |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei                                                          |
| `--json`              | Ergebnisse als JSON ausgeben                                                          |
| `-s, --schema <name>` | PostgreSQL-Schemaname (Standard: `public`)                                            |

Drei Arten von Befunden:

| Art                | Bedeutung                                                                        | Lässt Prüfung fehlschlagen |
| ------------------ | -------------------------------------------------------------------------------- | -------------------------- |
| `modified`         | Dateiinhalt weicht von der bei der Ausführung aufgezeichneten Prüfsumme ab       | Ja                         |
| `missing_file`     | Die Datei einer ausgeführten Migration fehlt                                     | Ja                         |
| `unknown_checksum` | Eintrag stammt aus der Zeit vor Prüfsummen (ältere CLI oder Bibliothekseintrag)  | Nein (nur Warnung)         |

Bei einer Abweichung (Drift) beendet sich der Befehl mit Exit-Code `1` und dem Fehlercode `MIGRATION_DRIFT`. Einträge ohne Prüfsummen können die aktuellen Datei-Hashes über `--update` übernehmen (bereits vorhandene, abweichende Prüfsummen werden niemals überschrieben).

```bash
$ kysera migrate verify --json
{
  "ok": true,
  "checked": 2,
  "pending": 0,
  "adopted": [],
  "issues": [],
  "table": "migrations",
  "dialect": "postgres"
}
```

## reset {#reset}

**Alle** Migrationen zurückrollen (Rollback). Optional danach erneut ausführen und Seeding durchführen.

```bash
kysera migrate reset --force
```

**Optionen:**

| Option                | Beschreibung                                |
| --------------------- | ------------------------------------------- |
| `--force`             | Bestätigungsabfrage überspringen            |
| `--run`               | Migrationen nach dem Reset erneut ausführen |
| `--seed`              | Seeds nach dem Reset ausführen             |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei                |
| `-v, --verbose`       | Ausführliche Ausgabe anzeigen               |
| `--json`              | Ergebnisse als JSON ausgeben                |
| `-s, --schema <name>` | PostgreSQL-Schemaname (Standard: `public`)  |

## fresh {#fresh}

**Alle Tabellen** im Schema löschen (nicht nur die durch Migrationen erstellten) und anschließend jede Migration von Grund auf neu ausführen.

```bash
kysera migrate fresh --force
```

**Optionen:**

| Option                | Beschreibung                               |
| --------------------- | ------------------------------------------ |
| `--seed`              | Seeds nach der Migration ausführen         |
| `--force`             | Bestätigungsabfrage überspringen           |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei               |
| `-v, --verbose`       | Ausführliche Ausgabe anzeigen              |
| `--json`              | Ergebnisse als JSON ausgeben               |
| `-s, --schema <name>` | PostgreSQL-Schemaname (Standard: `public`) |

:::danger{title="reset und fresh zerstören Daten"}
`reset` führt jedes `down()` in umgekehrter Reihenfolge aus; `fresh` löscht jede Tabelle im Zielschema (CASCADE unter PostgreSQL), einschließlich derer, die von keiner Migration erstellt wurden. Beide fragen auf einem TTY nach einer Bestätigung und **schlagen im Headless-Betrieb ohne `--force` fehl**. Erstellen Sie vorher ein Backup (`kysera db dump -o backup.sql`).
:::

## CI-Rezepte {#ci-recipes}

```bash
# Fail the pipeline when migrations are pending
test "$(kysera migrate status --json | jq '.pending | length')" -eq 0

# Detect migration-history tampering
kysera migrate verify        # exits 1 on drift

# Review what a deploy would do
kysera migrate up --dry-run --json | jq -r '.plan[].name'

# Apply, with machine-readable result
kysera migrate up --json
```

Gleichzeitige Deploy-Jobs sind unter PostgreSQL/MySQL sicher: Das Advisory Lock lässt den zweiten Runner warten und bei Überschreitung von `migrations.lockTimeout` mit `MIGRATION_LOCKED` (im `--json`-Modus auf stderr auch als `error.code` enthalten) fehlschlagen, falls der erste noch läuft.

## Mandantenfähige Schemas {#multi-tenant-schemas}

Jeder Unterbefehl akzeptiert `-s, --schema <name>`, um auf einem anderen PostgreSQL-Schema als `public` zu arbeiten — jedes Schema erhält seine eigene Tracking-Tabelle. Rangfolge: Flag `--schema` > `migrations.schema` > `database.schema` > `public`. Informationen zum Bereitstellen von Mandanten-Schemas finden Sie unter [schema](/de/docs/cli/schema).

```bash
kysera migrate up --schema tenant_acme
kysera migrate status --schema tenant_acme --json
```

## Siehe auch {#see-also}

- [@kysera/migrations](/de/docs/api/migrations) — der Bibliotheks-Runner, auf dem die CLI aufbaut
- [db](/de/docs/cli/db) — Dump/Restore rund um destruktive Operationen
- [doctor](/de/docs/cli/doctor) — enthält eine Prüfung des Migrationsstatus
- [Konfiguration](/de/docs/cli/configuration) — `migrations.*`-Einstellungen
