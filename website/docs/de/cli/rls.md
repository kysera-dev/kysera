---
title: "rls"
description: "Native PostgreSQL-Policies für Row-Level Security generieren"
slug: "/de/docs/cli/rls"
locale: "de"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Hilfsprogramme für Row-Level Security mit nativen PostgreSQL-Policies. Wenn Sie Policies mit `defineRLSSchema` aus [@kysera/rls](/de/docs/plugins/rls) definieren, kann das Plugin diese in der ORM-Schicht durchsetzen – PostgreSQL kann sie jedoch auch direkt in der Datenbank über `CREATE POLICY` erzwingen. Diese Befehle übersetzen Ihr RLS-Schema-Modul in genau dieses native SQL: `rls generate` gibt die reinen SQL-Anweisungen aus (oder schreibt sie in eine Datei), `rls migration` verpackt sie in eine sofort ausführbare Kysely-Migration.

Keiner der beiden Befehle stellt eine Verbindung zur Datenbank her – sie laden lediglich Ihre Konfiguration (um sicherzustellen, dass der Dialekt PostgreSQL ist) und Ihr Schema-Modul.

## Kurzreferenz {#quick-reference}

| Befehl                         | Beschreibung                                                               |
| ------------------------------ | -------------------------------------------------------------------------- |
| `rls generate <schema-module>` | Native PostgreSQL-RLS-Anweisungen aus einem RLS-Schema-Modul generieren    |
| `rls migration <schema-module>`| Eine Kysely-Migrationsdatei zum Anwenden der Policies generieren           |

:::warning{title="Nur für PostgreSQL"}
Natives RLS richtet sich an die Row-Security-Funktionen von PostgreSQL. Bei jedem anderen konfigurierten Dialekt schlagen beide Befehle sofort fehl (`RLS_DIALECT_ERROR`). Verwenden Sie für MySQL und SQLite stattdessen das ORM-basierte `rlsPlugin()` aus `@kysera/rls`.
:::

## Das Schema-Modul {#the-schema-module}

Beide Befehle erwarten einen Pfad zu einem Modul, das das Ergebnis von `defineRLSSchema(...)` als Default-Export bereitstellt (benannte Exporte `rlsSchema` oder `schema` werden als Fallback akzeptiert). Nur Policies mit nativem SQL in `using` und/oder `withCheck` werden zu `CREATE POLICY`-Anweisungen – reine ORM-Policies (`filter`/`validate` oder Funktionsbedingungen ohne SQL) werden mit einem Hinweis übersprungen.

```typescript title="rls/schema.ts" example standalone
import { defineRLSSchema } from '@kysera/rls'

export default defineRLSSchema({
  posts: {
    policies: [
      {
        type: 'allow',
        operation: 'read',
        role: 'app_user',
        condition: '', // ORM-side rule; empty string for native-only policies
        using: "tenant_id = current_setting('app.tenant_id')::uuid"
      },
      {
        type: 'allow',
        operation: 'create',
        role: 'app_user',
        condition: '',
        withCheck: "tenant_id = current_setting('app.tenant_id')::uuid"
      }
    ]
  }
})
```

:::tip{title="condition ist erforderlich"}
`defineRLSSchema` validiert jede Policy und verlangt eine `condition` (die Regel, die das ORM-Plugin auswertet – eine Funktion oder ein String). Übergeben Sie bei Policies, die nur als natives SQL existieren, `condition: ''` und hinterlegen Sie das SQL in `using`/`withCheck`.
:::

Regeln für das Laden von Modulen:

- Kompilierte `.js`/`.mjs`/`.cjs`-Module werden immer geladen.
- `.ts`/`.mts`-Module werden geladen, wenn die Laufzeitumgebung TypeScript importieren kann – Node.js >= 22.18 (Type-Stripping für löschbare Syntax) oder Bun. Da die CLI selbst Node >= 22.18 voraussetzt, funktionieren Module mit reinen Typannotationen direkt; Module mit nicht löschbarer Syntax (Enums, Namespaces) müssen zuerst kompiliert werden.
- Die eigenen Importe des Moduls müssen auflösbar sein – `@kysera/rls` muss in Ihrem Projekt installiert sein.

## rls generate {#rls-generate}

Gibt das native SQL auf stdout aus oder schreibt es in eine Datei.

```bash
kysera rls generate ./rls/schema.ts
```

### Optionen {#options}

| Option                     | Beschreibung                                                             |
| -------------------------- | ------------------------------------------------------------------------ |
| `-o, --output <file>`      | SQL in eine Datei statt auf stdout schreiben                             |
| `--drop`                   | DROP/DISABLE- statt CREATE/ENABLE-Anweisungen generieren                 |
| `--functions`              | Die RLS-Kontext-Hilfsfunktionen (`rls_current_user_id`, ...) voranstellen|
| `-s, --schema <name>`      | Name des PostgreSQL-Schemas (Standard: `public`)                         |
| `--policy-prefix <prefix>` | Präfix für generierte Policy-Namen (Standard: `rls`)                     |
| `--no-force`               | `FORCE ROW LEVEL SECURITY` überspringen (Tabellenbesitzer umgehen RLS)   |
| `--json`                   | `{ statements: [...] }` als JSON ausgeben                                |
| `-c, --config <path>`      | Pfad zur Konfigurationsdatei                                             |

### Beispiel {#example}

```bash
$ kysera rls generate ./rls/schema.ts
ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."posts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rls_posts_allow_0"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id')::uuid);

CREATE POLICY "rls_posts_allow_1"
  ON "public"."posts"
  AS PERMISSIVE
  TO "app_user"
  FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

Policy-Namen folgen dem Muster `<prefix>_<table>_<type>_<index>`, sofern eine Policy keinen eigenen `name` festlegt.

Bei mehreren Befehlen behält die erste Policy ihren Basisnamen. Nachfolgende Befehle hängen ein Suffix wie `_update` an. Alle vier unterschiedlichen Befehle erzeugen eine gemeinsame `FOR ALL`-Policy.

Verwenden Sie für ein Rollback dasselbe Schema und dieselben Optionen. Der Befehl `--drop` zielt ausschließlich auf Policy-Namen ab, die aus diesem Schema generiert wurden, einschließlich expliziter Namen. Row Security bleibt aktiviert, solange noch eine andere Policy auf der Tabelle vorhanden ist.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` stellt die `STABLE`-SQL-Hilfsfunktionen voran, auf denen die Policies aufbauen können (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), die jeweils eine `app.*`-Sitzungsvariable auslesen. Diese Option kann nicht mit `--drop` kombiniert werden.

Mit `-o/--output` wird das Zielverzeichnis bei Bedarf erstellt und eine Zusammenfassung auf stdout ausgegeben; das globale Flag `--dry-run` meldet, was geschrieben würde, ohne die Datei anzufassen.

:::warning{title="FORCE ist standardmäßig aktiviert"}
Das generierte SQL enthält `FORCE ROW LEVEL SECURITY`, sodass auch der Tabellenbesitzer den Policies unterliegt. Übergeben Sie `--no-force`, falls sich Ihre Anwendung als besitzende Rolle verbindet und RLS umgehen muss – und machen Sie sich die Auswirkungen auf die Durchsetzung bewusst.
:::

## rls migration {#rls-migration}

Erzeugt eine Kysely-Migrationsdatei anstelle von reinem SQL – dieselben Anweisungen verpackt in `up()`/`down()`, abgelegt in Ihrem Migrationsverzeichnis neben Ihren anderen Migrationen.

```bash
kysera rls migration ./rls/schema.ts
```

### Optionen {#options-1}

| Option                     | Beschreibung                                                             |
| -------------------------- | ------------------------------------------------------------------------ |
| `-d, --dir <path>`         | Migrationsverzeichnis (Standard: aus der Konfiguration)                  |
| `-n, --name <name>`        | Migrationsname (Standard: `rls_policies`)                                |
| `-s, --schema <name>`      | Name des PostgreSQL-Schemas (Standard: `public`)                         |
| `--policy-prefix <prefix>` | Präfix für generierte Policy-Namen (Standard: `rls`)                     |
| `--no-force`               | `FORCE ROW LEVEL SECURITY` überspringen (Tabellenbesitzer umgehen RLS)   |
| `--no-functions`           | Die RLS-Kontext-Hilfsfunktionen aus der Migration weglassen              |
| `-c, --config <path>`      | Pfad zur Konfigurationsdatei                                             |

### Beispiel {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

Die Datei erhält den Namen `<timestamp>_<name>.ts`, entsprechend den Dateinamen von `kysera migrate create`, sodass [`kysera migrate up`](/de/docs/cli/migrate) sie in der richtigen Reihenfolge aufnimmt. Ihre `up()`-Funktion erstellt die Kontextfunktionen (sofern nicht `--no-functions` gesetzt ist), aktiviert Row Security und legt die Policies an; `down()` entfernt sie wieder. Existiert bereits eine Datei mit demselben Namen, schlägt der Befehl fehl, statt sie zu überschreiben; das globale Flag `--dry-run` liefert eine Vorschau ohne Schreibzugriff.

Beachten Sie, dass sich die Standardwerte bewusst unterscheiden: `rls generate` lässt die Hilfsfunktionen weg, sofern Sie nicht `--functions` übergeben, während `rls migration` sie einschließt, sofern Sie nicht `--no-functions` angeben – eine Migration sollte in sich geschlossen sein.

## Typischer Workflow {#typical-workflow}

```bash
# 1. Define policies once, in code
#    (rls/schema.ts default-exporting defineRLSSchema({...}))

# 2. Emit a migration and apply it
kysera rls migration ./rls/schema.ts -n enable_rls
kysera migrate up

# 3. In the application, set the session variables the policies read
#    (app.tenant_id etc.) — the @kysera/rls plugin does this for you
#    when configured with the same schema.
```

## Siehe auch {#see-also}

- [@kysera/rls-Plugin](/de/docs/plugins/rls) – ORM-seitige Durchsetzung desselben Schemas und wie der Sitzungskontext gesetzt wird
- [migrate](/de/docs/cli/migrate) – Anwenden der generierten Migration
- [schema](/de/docs/cli/schema) – Mandantenfähige Schema-per-Tenant-Verwaltung als alternative Isolationsstrategie
