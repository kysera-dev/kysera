---
title: "Kysera veröffentlichen"
description: "Einen getaggten Kysera-Release-Batch vorbereiten, CI voraussetzen und Registry sowie GitHub-Release über Xec verifizieren."
slug: "/de/docs/guides/releasing"
locale: "de"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Kysera veröffentlichen {#releasing-kysera}

Kysera veröffentlicht seine Bibliotheken und `@kysera/cli` gemeinsam. Eine Version,
ein Commit und ein Satz von Archiven identifizieren das Release. Bewahre diese
Archive auf, bis Xec sowohl die Registry als auch GitHub bestätigt.

## Voraussetzungen {#private-registry-release}

Arbeite aus einem sauberen Checkout von `main` mit der vollständigen Git-Historie, Node.js
22.18 oder neuer, der in `package.json` festgelegten pnpm-Version, npm und `tar`.
Prüfe, dass `origin` auf das Kysera-Repository zeigt und dass du den
Branch sowie das Tag pushen kannst. Authentifiziere `gh` mit Berechtigungen zum Lesen von Workflow-Läufen
und zum Erstellen von Releases.

Setze `VERSION` auf die stabile Version im Format `MAJOR.MINOR.PATCH` ohne
vorangestelltes `v`. Verwende für die Veröffentlichung den lokalen Omnitron-Controller außerhalb von
CI. [Paketinstallation](/de/docs/getting-started#prerequisites) und
Registry-Verifizierung nutzen den öffentlichen Zugriff.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

Prüfe das Inventar für alle 13 Bibliotheken und die CLI. Überprüfe jeden
`--dry-run`, bevor du `--yes` verwendest. Die Vorschau prüft nur den lokalen Plan.
Sie nimmt keine Änderungen vor und kann weder Remote-Tags noch CI, Registry-Inhalte
oder ein GitHub-Release bestätigen.

## Release mit Remote-Git-Änderungen {#release-with-remote-git-changes}

**1. Lokal vorbereiten.** Committe die geplanten Änderungen und Release-Notes,
bevor du beginnst. Xec committet Versionsänderungen, validiert einen sauberen Snapshot
und erstellt das lokale Release-Tag, nachdem die Archive die Verifizierung bestanden haben.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

Überprüfe den Commit, das Tag `v$VERSION` und `release.json` unter
`.release-artifacts/<version>/<commit>/`. Sichere dieses Verzeichnis zusammen mit
den Archiven. Halte den Checkout sauber und auf dem Release-Commit.

**2. Den geprüften Commit und das Tag pushen.** Bleibe auf `main`. Xec pusht den
Branch und das ausgewählte Tag atomar nach `origin`. Dieser Schritt veröffentlicht
weder Pakete noch ein GitHub-Release.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Warte, bis der neueste `push`-Lauf von `.github/workflows/ci.yml` auf `main`
für genau diesen Commit erfolgreich abgeschlossen ist. Ein Pull-Request-Check, ein Tag-Build oder
ein erfolgreicher Lauf auf einem anderen Commit erfüllt diese Anforderung nicht.

**3. Beide Ziele veröffentlichen und verifizieren.** Verwende den ursprünglichen Checkout
und die gesicherten Archive.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Prüfe das abschließende JSON auf die geprüfte Version und den Commit, die erwartete
Paketanzahl, `sources` mit `registry` und `github` sowie die
GitHub-Release-URL. Ein erfolgreicher Tag-Push allein lässt das Release
unvollständig zurück.

## Release-Grenzen {#release-boundaries}

- **Vorbereitung.** Der gemeinsame Befehl `workspaceRelease` aktualisiert öffentliche
  Paketversionen und finalisiert zutreffende Changelog-Einträge. Er verwendet
  das eingefrorene Lockfile für den Workspace sowie eine isolierte Kopie des
  Commits. Kyseras `xec run release:check` führt
  `pnpm -r --include-workspace-root rebuild --pending` aus, baut mit Turbo,
  prüft gesperrte Versionen, kontrolliert README-Beispiele und führt Pakettests
  mit höchstens zwei parallelen Turbo-Tasks aus.
  Das Audit kontaktiert OSV. Das optionale Flag `--offline` bei `--prepare`
  beschränkt die pnpm-Installation auf den lokalen Store.
- **CLI-Abnahme.** Xec prüft die gepackten Dateien. Ein isolierter Consumer
  entpackt die Kandidaten-CLI, führt deren ausführbare Datei mit `--version` aus,
  importiert die öffentliche API und prüft Konfigurations- und Seed-Typen gegen
  die gepackten Deklarationen. Ein fehlgeschlagener Check blockiert das lokale Tag.
- **Veröffentlichung.** Xec vergleicht die lokalen, Remote- und GitHub-Tag-Objekte,
  prüft das Repository sowie ein eventuell vorhandenes Release und setzt dann eine erfolgreiche
  CI voraus. Nur fehlende Uploads benötigen eine Publisher-Sitzung. Xec verifiziert
  Metadaten, Distributionskanal und SHA-512 frischer öffentlicher Downloads
  für den gesamten Batch. Ein neueres `latest` bleibt erhalten.
- **GitHub.** Nach der Registry-Verifizierung erstellt Xec ein fehlendes Release
  und liest es erneut aus, um Tag, URL, Veröffentlichungsstatus, Release-Art
  und Notes zu prüfen. Ein vorhandener Entwurf oder ein abweichender Text erfordert eine Prüfung.
  Xec lässt ihn unangetastet.

GitHub-Notes enthalten die Paketliste und die committete Historie. Um
nur Änderungen seit einem verifizierten veröffentlichten Vorgänger zu beschreiben, füge `--notes-from`
mit dessen vollständiger kleingeschriebener Commit-ID zu beiden Shipping-Befehlen hinzu. Verwende für jeden
erneuten Versuch und jede GitHub-Wiederherstellung dieselbe Basis.

Das neueste stabile GitHub-Release stößt ein separates Pages-Deployment an.
Bestätige den Job **verify** im Lauf **Deploy Documentation** auf `main`
und öffne dessen Pages-URL. Um einen erneuten Versuch zu starten oder Dokumentationsänderungen einzubinden, folge dem
[Leitfaden zur Website-Veröffentlichung](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish).

Um ein CLI-Image zu bauen, löse `cli-image.yml`
manuell auf dem stabilen Release-Tag `v$VERSION` aus. Es prüft das veröffentlichte
Release und das CLI-Manifest und pusht anschließend `ghcr.io/kysera-dev/cli:$VERSION`,
ohne ein weiteres GitHub-Release zu erstellen.

## Einen teilweisen Release wiederherstellen {#recover-a-partial-release}

Stelle zunächst fest, welcher Schritt abgeschlossen wurde. Bewahre `release.json`, die exakten
Archive und alle `publication.jsonl`-Belege auf. Verschiebe niemals ein veröffentlichtes
Tag und ersetze niemals eine veröffentlichte Version.

| Letztes bekanntes Ergebnis | Nächster Schritt |
| --- | --- |
| Vorbereitung vor dem Taggen fehlgeschlagen | Prüfe den lokalen Commit und den ersten fehlgeschlagenen Check. Behebe die Ursache und überprüfe die Vorbereitung erneut. |
| Ergebnis des Pushs unklar | Vergleiche Branch und Tag mit `origin`. Wiederhole `--push` bei Bedarf auf demselben Commit. |
| CI steht aus oder ist fehlgeschlagen | Warte auf einen erfolgreichen Push-Lauf für genau diesen Commit. Eine Quellcodeänderung erfordert einen neuen Kandidaten. |
| Bei einem Upload oder einer GitHub-Anfrage ging die Antwort verloren | Wiederhole denselben Vorgang `--ship --managed-registry`. `--resume --managed-registry` wählt denselben Pfad. |
| Ein gesichertes Archiv fehlt oder sein Digest weicht ab | Stelle den ursprünglichen Batch aus dem Backup wieder her. Falls die veröffentlichten Bytes in Konflikt stehen, brich ab und untersuche die Ursache, bevor du eine neue Version wählst. |

Uploads sind einzeln sichtbar. Bei einem erneuten Versuch prüft Xec vorhandene Pakete
und protokollierte Uploads, bevor fehlende Pakete gesendet werden. Falls die Registry
einen Upload noch indiziert, bewahre den Beleg auf und wiederhole die Verifizierung später.

**Nur-GitHub-Wiederherstellung.** Verwende dies, wenn das Remote-Tag existiert und der
gesamte Paketsatz bereits veröffentlicht wurde. Prüfe zuerst den lokalen Plan.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

Der bestätigte Befehl kann ein fehlendes GitHub-Release erstellen. Er prüft
den veröffentlichten Batch erneut anonym, ohne hochzuladen, eine Publisher-Sitzung
anzufordern, Tags zu verschieben oder einen neuen CI-Lauf zu verlangen. Ein fehlendes Paket blockiert
die Wiederherstellung. Verwende den normalen Shipping-Pfad, um einen unvollständigen Upload abzuschließen.

Um ein älteres Release mit neuerem Tooling wiederherzustellen, füge
`--workspace /path/to/clean-tagged-checkout` zu beiden Nur-GitHub-Befehlen hinzu.
Der historische Checkout muss das ursprüngliche Tag, den Commit und den gesicherten
Batch enthalten. Diese Option gilt nur für `--github-only`.

## Tooling verifizieren {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

Die lokalen Prüfungen decken die Projektbefehle und README-Beispiele ab. Die
Testgruppe führt außerdem die Workspace-Suite aus. Für die separate
Integrationsumgebung siehe [datenbankübergreifendes Testen](/de/docs/guides/multi-database#testing-across-databases).
