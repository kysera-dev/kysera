---
title: "doctor"
description: "Zustand von Laufzeitumgebung, Konfiguration, Treibern und Datenbank diagnostizieren"
slug: "/de/docs/cli/doctor"
locale: "de"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Eine einmalige Plausibilitätsprüfung der Umgebung. Nutzen Sie `kysera doctor`, wenn etwas nicht stimmt – die CLI findet Ihre Konfiguration nicht, ein Treiber lässt sich nicht laden, Migrationen verhalten sich unerwartet – oder als ersten Schritt in einer CI-Pipeline, um vor dem Ausführen von Migrationen frühzeitig abzubrechen (Fail-Fast). Der Befehl prüft die Laufzeitumgebung, das Auffinden und Validieren der Konfiguration, den Datenbanktreiber, die Datenbankkonnektivität, den Migrationsstatus sowie die installierten `@kysera/*`-Paketversionen und gibt anschließend einen `pass`/`warn`/`fail`-Bericht aus.

```bash
kysera doctor
```

## Optionen {#options}

| Option                | Beschreibung                 |
| --------------------- | ---------------------------- |
| `--json`              | Ausgabe im JSON-Format       |
| `-c, --config <path>` | Pfad zur Konfigurationsdatei |

## Was geprüft wird {#what-gets-checked}

Prüfungen verwenden den Namensraum `<section>.<name>` und sind in fünf Bereiche unterteilt:

| Bereich    | Prüfungen                                                                                                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | Node-Version anhand der `engines`-Vorgabe der CLI (`>=22.18.0`); Plattform/Architektur (meldet Bun, wenn unter Bun ausgeführt)                                                |
| `config`   | Welche Konfigurationsdatei bei der Suche gewonnen hat (`--config` > `KYSERA_CONFIG` > Aufwärtssuche); sichtbare Umgebungseingaben (`DATABASE_URL`, `.env`); Validierung    |
| `drivers`  | Ob der Treiber für den konfigurierten Dialekt (`pg`, `mysql2` oder `better-sqlite3`) importierbar ist und welche Version aufgelöst wird                                    |
| `database` | Konnektivität inklusive Latenz (`SELECT 1`); Migrationsstatus (Tracking-Tabelle vorhanden, Anzahl ausgeführter vs. ausstehender Migrationen)                               |
| `versions` | Die eigene Version der CLI sowie jedes in `node_modules` gefundene `@kysera/*`-Paket, mit einer Warnung bei Versionsabweichungen gegenüber der CLI                         |

Jede Prüfung meldet Ergebnisse, statt abzubrechen: Eine defekte Umgebung ist hier der erwartete Eingabefall, sodass eine fehlgeschlagene Prüfung als `fail` eingestuft wird und die übrigen Bereiche weiterhin ausgeführt werden. Prüfungen, die von einer fehlenden Voraussetzung abhängen (keine Datenbank konfiguriert, Datenbank nicht erreichbar), werden als übersprungene Warnungen statt als Fehler gemeldet.

## Exit-Code {#exit-code}

`kysera doctor` beendet sich mit `0`, wenn keine Prüfung fehlschlägt – Warnungen sind zulässig –, und andernfalls mit `1`. Damit lässt sich der Befehl direkt als CI-Gate verwenden.

## Beispiel {#example}

```bash
$ kysera doctor

Kysera Doctor

Runtime
  [OK] node: v24.13.0 (satisfies >=22.18.0)
  [OK] platform: darwin arm64 (node v24.13.0)

Configuration
  [OK] discovery: /work/my-app/kysera.config.ts
  [OK] env: DATABASE_URL not set; .env present; --config not given
  [OK] validation: valid (dialect: postgres)

Drivers
  [OK] pg: v8.23.1 (dialect: postgres)

Database
  [OK] connect: connected in 4ms (dialect: postgres)
  [WARN] migrations: 12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'

Versions
  [OK] cli: @kysera/cli v0.10.7
  [OK] packages: 4 package(s) at v0.10.7: core@0.10.7, dal@0.10.7, executor@0.10.7, repository@0.10.7

Summary: 9 pass, 1 warn, 0 fail
```

## JSON-Ausgabe {#json-output}

Mit `--json` wird der Bericht als einzelnes Objekt ausgegeben – `checks` ist ein Array von `{ id, status, detail }`, und `summary` fasst die Anzahl der Ergebnisse zusammen, wobei `summary.status` dem ungünstigsten Einzelstatus entspricht:

```bash
kysera doctor --json
```

```json
{
  "checks": [
    { "id": "runtime.node", "status": "pass", "detail": "v24.13.0 (satisfies >=22.18.0)" },
    { "id": "config.validation", "status": "pass", "detail": "valid (dialect: postgres)" },
    { "id": "database.connect", "status": "pass", "detail": "connected in 4ms (dialect: postgres)" },
    { "id": "database.migrations", "status": "warn", "detail": "12 executed, 2 pending (directory: migrations) - run 'kysera migrate up'" }
  ],
  "summary": { "pass": 9, "warn": 1, "fail": 0, "status": "warn" }
}
```

## CI-Rezepte {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Warnungen sind rein informativ"}
Ausstehende Migrationen, eine fehlende Konfigurationsdatei (es werden Standardwerte verwendet) oder Versionsabweichungen bei `@kysera/*` erscheinen alle als `warn`, nicht als `fail` – der Exit-Code bleibt `0`. Verwenden Sie die strengere Variante `jq -e '.summary.status == "pass"'`, wenn auch Warnungen den Build fehlschlagen lassen sollen.
:::

## Siehe auch {#see-also}

- [health](/de/docs/cli/health) — wiederkehrende Zustandsprüfungen und Metriken, sobald die Umgebung bekanntermaßen intakt ist
- [migrate](/de/docs/cli/migrate) — auf die Warnung zu ausstehenden Migrationen reagieren
- [Konfiguration](/de/docs/cli/configuration) — wie Konfigurationssuche und -rangfolge funktionieren
