---
title: "doctor"
description: "Diagnostica lo stato di ambiente, configurazione, driver e database"
slug: "/it/docs/cli/doctor"
locale: "it"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Controllo rapido e completo dell'ambiente. Usa `kysera doctor` quando qualcosa non torna — la CLI non riesce a trovare la tua configurazione, un driver non si carica, le migrazioni si comportano in modo imprevisto — oppure come primo passo in una pipeline CI per fallire rapidamente prima di eseguire le migrazioni. Analizza il runtime, il rilevamento e la validazione della configurazione, il driver del database, la connettività al database, lo stato delle migrazioni e le versioni dei pacchetti `@kysera/*` installati, quindi stampa un report con esiti `pass`, `warn` e `fail`.

```bash
kysera doctor
```

## Opzioni {#options}

| Opzione               | Descrizione                        |
| --------------------- | ---------------------------------- |
| `--json`              | Restituisce l'output in JSON       |
| `-c, --config <path>` | Percorso del file di configurazione |

## Cosa viene verificato {#what-gets-checked}

I controlli sono organizzati nel namespace `<section>.<name>` e raggruppati in cinque sezioni:

| Sezione    | Controlli                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | Versione di Node rispetto al vincolo `engines` della CLI (`>=22.18.0`); piattaforma/architettura (segnala Bun quando viene eseguito sotto Bun)    |
| `config`   | Quale file di configurazione è stato scelto (`--config` > `KYSERA_CONFIG` > ricerca verso l'alto); input d'ambiente visibili (`DATABASE_URL`, `.env`); validazione |
| `drivers`  | Se il driver per il dialetto configurato (`pg`, `mysql2` o `better-sqlite3`) è importabile e quale versione viene risolta                         |
| `database` | Connettività con latenza (`SELECT 1`); stato delle migrazioni (presenza della tabella di tracciamento, conteggio di eseguite vs in sospeso)       |
| `versions` | La versione stessa della CLI più ogni pacchetto `@kysera/*` trovato in `node_modules`, con un avviso quando le versioni differiscono da quella della CLI |

Ogni verifica segnala un esito invece di interrompersi: un ambiente compromesso è l'input atteso in questo caso, quindi una verifica fallita diventa un controllo `fail` e le sezioni rimanenti vengono comunque eseguite. I controlli che dipendono da un prerequisito mancante (nessun database configurato, database non raggiungibile) vengono segnalati come avvisi ignorati anziché come errori.

## Codice di uscita {#exit-code}

`kysera doctor` esce con `0` quando nessun controllo fallisce — gli avvisi sono consentiti — e con `1` altrimenti. Questo lo rende direttamente utilizzabile come gate in CI.

## Esempio {#example}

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

## Output JSON {#json-output}

Con `--json` il report è un singolo oggetto — `checks` è un array di `{ id, status, detail }` e `summary` aggrega i conteggi, con `summary.status` che corrisponde allo stato individuale peggiore:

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

## Ricette CI {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Gli avvisi sono informativi"}
Migrazioni in sospeso, un file di configurazione mancante (vengono usati i valori predefiniti) o una divergenza di versione di `@kysera/*` emergono tutti come `warn`, non `fail` — il codice di uscita rimane `0`. Usa la forma più restrittiva `jq -e '.summary.status == "pass"'` quando vuoi che anche gli avvisi facciano fallire la build.
:::

## Vedi anche {#see-also}

- [health](/it/docs/cli/health) — controlli di integrità ricorrenti e metriche una volta verificato che l'ambiente è sano
- [migrate](/it/docs/cli/migrate) — intervieni sull'avviso relativo alle migrazioni in sospeso
- [Configurazione](/it/docs/cli/configuration) — come funzionano il rilevamento e la precedenza della configurazione
