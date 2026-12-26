---
title: "Rilascio di Kysera"
description: "Prepara un batch con tag di Kysera, richiedi la CI e verifica il registro e la GitHub Release tramite Xec."
slug: "/it/docs/guides/releasing"
locale: "it"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Rilascio di Kysera {#releasing-kysera}

Kysera pubblica le proprie librerie e `@kysera/cli` insieme. Una versione,
un commit e un insieme di archivi identificano il rilascio. Conserva questi
archivi finché Xec non conferma sia il registro sia GitHub.

## Prerequisiti {#private-registry-release}

Lavora da un checkout pulito di `main` con l'intera cronologia Git, Node.js
22.18 o superiore, la versione di pnpm fissata in `package.json`, npm e `tar`.
Verifica che `origin` punti al repository Kysera e di poter eseguire il push
del branch e del tag. Autentica `gh` con i permessi per leggere le esecuzioni
dei workflow e creare rilasci.

Imposta `VERSION` sulla versione stabile nel formato `MAJOR.MINOR.PATCH` senza
il prefisso `v`. Usa il controller Omnitron locale per la pubblicazione, al di
fuori della CI. L'[installazione dei pacchetti](/it/docs/getting-started#prerequisites) e
la verifica del registro usano l'accesso pubblico.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

Controlla l'inventario per tutte le 13 librerie e la CLI. Esamina ciascun
`--dry-run` prima di usare `--yes`. L'anteprima verifica solo il piano locale.
Non apporta modifiche e non può confermare tag remoti, CI, contenuti del registro
o una GitHub Release.

## Rilascio con modifiche Git remote {#release-with-remote-git-changes}

**1. Prepara localmente.** Esegui il commit delle modifiche previste e delle note di rilascio
prima di iniziare. Xec esegue il commit delle modifiche di versione, convalida uno snapshot
pulito e crea il tag di rilascio locale dopo che gli archivi hanno superato la verifica.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

Esamina il commit, il tag `v$VERSION` e `release.json` in
`.release-artifacts/<version>/<commit>/`. Esegui il backup di quella directory insieme
agli archivi. Mantieni il checkout pulito e sul commit di rilascio.

**2. Esegui il push del commit e del tag esaminati.** Resta su `main`. Xec esegue il push
del branch e del tag selezionato verso `origin` in modo atomico. Questo passaggio non pubblica
né pacchetti né una GitHub Release.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Attendi che l'ultima esecuzione `push` di `.github/workflows/ci.yml` su `main`
a quell'esatto commit abbia successo. Un controllo di pull request, una build su tag o
un'esecuzione riuscita su un commit diverso non possono soddisfare questo requisito.

**3. Pubblica e verifica entrambe le destinazioni.** Usa il checkout originale
e gli archivi salvati.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Verifica che il JSON finale riporti la versione e il commit esaminati, il numero atteso
di pacchetti, `sources` contenente `registry` e `github`, e l'URL della
GitHub Release. Il solo push riuscito del tag lascia il rilascio
incompleto.

## Perimetro del rilascio {#release-boundaries}

- **Preparazione.** Il comando condiviso `workspaceRelease` aggiorna le versioni dei pacchetti
  pubblici e finalizza le voci di changelog applicabili. Usa
  il lockfile congelato per il workspace e una copia isolata del
  commit. `xec run release:check` di Kysera esegue
  `pnpm -r --include-workspace-root rebuild --pending`, compila con Turbo,
  esegue l'audit delle versioni bloccate, controlla gli esempi nei README ed esegue i test dei pacchetti
  con al massimo due task Turbo in parallelo.
  L'audit contatta OSV. Il flag opzionale `--offline` su `--prepare`
  limita l'installazione di pnpm allo store locale.
- **Accettazione della CLI.** Xec controlla i file impacchettati. Un consumer isolato
  scompatta la CLI candidata, esegue il suo eseguibile con `--version`,
  importa l'API pubblica e verifica la configurazione e i tipi di seed rispetto
  alle dichiarazioni incluse nel pacchetto. Un controllo fallito blocca il tag locale.
- **Pubblicazione.** Xec confronta gli oggetti tag locale, remoto e GitHub,
  verifica il repository ed eventuali rilasci esistenti, quindi richiede che la CI
  abbia avuto successo. Solo i caricamenti mancanti necessitano di una sessione di pubblicazione. Xec verifica i
  metadati, il canale di distribuzione e lo SHA-512 di nuovi download pubblici
  per l'intero batch. Un `latest` più recente viene preservato.
- **GitHub.** Dopo la verifica del registro, Xec crea un rilascio mancante
  e lo rilegge per verificarne tag, URL, stato di pubblicazione, tipo di
  rilascio e note. Una bozza esistente o un corpo differente richiede una revisione.
  Xec lo lascia intatto.

Le note su GitHub includono l'elenco dei pacchetti e la cronologia dei commit. Per descrivere
solo le modifiche successive a un antenato pubblicato e verificato, aggiungi `--notes-from`
con il suo ID commit completo in minuscolo a entrambi i comandi di spedizione. Usa la stessa
base per ogni nuovo tentativo e per il ripristino su GitHub.

L'ultima GitHub Release stabile richiede una distribuzione Pages separata.
Conferma il job **verify** nell'esecuzione **Deploy Documentation** su `main`
e apri il suo URL Pages. Per riprovare o includere modifiche alla documentazione, segui la
[guida alla pubblicazione del sito web](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish).

Per compilare un'immagine CLI, avvia manualmente `cli-image.yml`
sul tag di rilascio stabile `v$VERSION`. Il workflow verifica il rilascio pubblicato
e il manifest della CLI, quindi esegue il push di `ghcr.io/kysera-dev/cli:$VERSION`
senza creare un'altra GitHub Release.

## Ripristinare un rilascio parziale {#recover-a-partial-release}

Stabilisci prima quale passaggio è stato completato. Conserva `release.json`, gli archivi
esatti e qualsiasi ricevuta `publication.jsonl`. Non spostare mai un tag pubblicato
e non sostituire mai una versione pubblicata.

| Ultimo risultato noto | Azione successiva |
| --- | --- |
| Preparazione fallita prima della creazione del tag | Ispeziona il commit locale e il primo controllo fallito. Correggi la causa ed esamina di nuovo la preparazione. |
| Esito del push non chiaro | Confronta il branch e il tag con `origin`. Ripeti `--push` sullo stesso commit se necessario. |
| La CI è in sospeso o fallita | Attendi un'esecuzione `push` riuscita sull'esatto commit. Una modifica ai sorgenti richiede un nuovo candidato. |
| Un caricamento o una richiesta GitHub ha perso la risposta | Ripeti la stessa operazione `--ship --managed-registry`. `--resume --managed-registry` seleziona lo stesso percorso. |
| Un archivio salvato è assente o il suo digest differisce | Ripristina il batch originale dal backup. Se i byte pubblicati sono in conflitto, fermati e indaga prima di scegliere una nuova versione. |

I caricamenti sono visibili singolarmente. A un nuovo tentativo Xec controlla i pacchetti esistenti
e i caricamenti registrati prima di inviare quelli mancanti. Se il registro sta
ancora indicizzando un caricamento, conserva la relativa ricevuta e ripeti la verifica in seguito.

**Ripristino solo GitHub.** Usa questo percorso quando il tag remoto esiste e l'intero
set di pacchetti è già stato pubblicato. Esamina prima il piano locale.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

Il comando confermato può creare una GitHub Release mancante. Ricontrolla
il batch pubblicato in modo anonimo senza caricare, richiedere una sessione
di pubblicazione, spostare tag o richiedere una nuova esecuzione CI. Un pacchetto mancante blocca
il ripristino. Usa il normale percorso di spedizione per completare un caricamento incompleto.

Per ripristinare un rilascio precedente da strumenti più recenti, aggiungi
`--workspace /path/to/clean-tagged-checkout` a entrambi i comandi solo GitHub.
Il checkout storico deve contenere il tag originale, il commit e il batch
salvato. Questa opzione si applica solo a `--github-only`.

## Verificare gli strumenti {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

I controlli locali coprono i comandi del progetto e gli esempi nei README. Il gruppo
di test esegue anche la suite del workspace. Per l'ambiente di integrazione
separato, consulta [test su più database](/it/docs/guides/multi-database#testing-across-databases).
