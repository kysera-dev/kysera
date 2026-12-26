---
title: "plugin"
description: "Gestione e configurazione dei plugin"
slug: "/it/docs/cli/plugin"
locale: "it"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Strumenti di gestione e configurazione dei plugin per scoprire, abilitare e configurare i plugin di Kysera.

## Comandi {#commands}

| Comando   | Descrizione                                    |
| --------- | ---------------------------------------------- |
| `list`    | Elenca i plugin disponibili e installati       |
| `enable`  | Abilita un plugin                              |
| `disable` | Disabilita un plugin                           |
| `config`  | Configura le impostazioni di un plugin         |

## list {#list}

L'elenco predefinito ispeziona i pacchetti installati in `node_modules/@kysera` e le voci locali in `plugins/`. `--available` mostra un catalogo integrato le cui versioni di esempio non riflettono il registry. Se entrambi i flag sono impostati, `--installed` ha la precedenza.

```bash
kysera plugin list [options]
```

### Opzioni {#options}

| Opzione                 | Descrizione                                    |
| ----------------------- | ---------------------------------------------- |
| `--installed`           | Mostra solo i plugin installati                |
| `--available`           | Mostra il catalogo integrato                   |
| `--enabled`             | Mostra solo i plugin abilitati                 |
| `--disabled`            | Mostra solo i plugin disabilitati              |
| `-c, --category <type>` | Filtra per categoria                           |
| `-s, --search <query>`  | Cerca i plugin per nome o descrizione          |
| `--show-details`        | Mostra informazioni dettagliate sul plugin     |
| `--json`                | Output in formato JSON                         |
| `--config <path>`       | Percorso del file di configurazione            |

### Categorie di plugin {#plugin-categories}

| Categoria    | Descrizione                            |
| ------------ | -------------------------------------- |
| `database`   | Plugin a livello di database           |
| `schema`     | Plugin di modifica dello schema        |
| `query`      | Plugin di potenziamento delle query    |
| `audit`      | Plugin di audit e logging              |
| `cache`      | Plugin di caching                      |
| `validation` | Plugin di validazione                  |

### Esempi {#examples}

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

### Output {#output}

L'elenco locale ricava nomi e versioni dai manifest dei pacchetti. Usa `--show-details` per visualizzare metadati aggiuntivi quando disponibili. Lo stato di abilitazione indicato riflette la configurazione caricata. Controlla la configurazione dell'esecutore dell'applicazione per verificare il comportamento a runtime.

### Stato dei plugin {#plugin-status}

| Stato       | Indicatore | Descrizione                                     |
| ----------- | ---------- | ----------------------------------------------- |
| Abilitato   | ●          | Abilitato nella configurazione                  |
| Disabilitato| ●          | Il plugin è installato ma non attivo            |
| Installato  | ●          | Il plugin è installato, stato sconosciuto       |
| Disponibile | ◯          | Elencato nel catalogo integrato                 |

## enable {#enable}

Abilita un plugin installato.

```bash
kysera plugin enable [name] [options]
```

### Argomenti {#arguments}

| Argomento | Descrizione                                               |
| --------- | --------------------------------------------------------- |
| `name`    | Nome del plugin (es. @kysera/audit); opzionale con `--all` |

### Opzioni {#options-1}

| Opzione           | Descrizione                                    |
| ----------------- | ---------------------------------------------- |
| `--all`           | Abilita tutti i plugin installati              |
| `-f, --force`     | Forza l'abilitazione senza controlli           |
| `--configure`     | Configura il plugin dopo l'abilitazione        |
| `--restart`       | Mostra un promemoria per il riavvio            |
| `--json`          | Output in formato JSON                         |
| `--config <path>` | Percorso del file di configurazione            |

### Esempi {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Effetto {#effect}

La CLI valida il plugin e salva il suo stato abilitato nella configurazione selezionata. `--restart` stampa un promemoria. Applica la nuova configurazione nella tua applicazione e riavviala separatamente quando necessario.

## disable {#disable}

Disabilita un plugin abilitato senza disinstallarlo.

```bash
kysera plugin disable [name] [options]
```

### Argomenti {#arguments-1}

| Argomento | Descrizione                                               |
| --------- | --------------------------------------------------------- |
| `name`    | Nome del plugin (es. @kysera/audit); opzionale con `--all` |

### Opzioni {#options-2}

| Opzione           | Descrizione                                              |
| ----------------- | -------------------------------------------------------- |
| `--all`           | Disabilita tutti i plugin abilitati                      |
| `-f, --force`     | Forza la disabilitazione senza controlli sulle dipendenze |
| `--keep-config`   | Mantieni la configurazione del plugin                    |
| `--restart`       | Mostra un promemoria per il riavvio                      |
| `--json`          | Output in formato JSON                                   |
| `--config <path>` | Percorso del file di configurazione                      |

### Esempi {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Effetto {#effect-1}

La CLI salva `enabled: false` e lascia il pacchetto installato. Usa `--keep-config` per conservare le impostazioni. Un'applicazione in esecuzione continua a utilizzare i plugin esistenti finché non ricarica la configurazione.

## config {#config}

Configura le impostazioni dei plugin.

```bash
kysera plugin config [name] [options]
```

### Argomenti {#arguments-2}

| Argomento | Descrizione                                  |
| --------- | -------------------------------------------- |
| `name`    | Nome del plugin (es. @kysera/soft-delete)    |

### Opzioni {#options-3}

| Opzione           | Descrizione                                       |
| ----------------- | ------------------------------------------------- |
| `-g, --get <key>` | Ottieni un valore di configurazione               |
| `-s, --set <key>` | Imposta una chiave di configurazione              |
| `--value <value>` | Valore per la chiave specificata tramite `--set`  |
| `--reset`         | Ripristina la configurazione predefinita          |
| `--force`         | Conferma il ripristino senza chiedere             |
| `--show`          | Mostra la configurazione corrente                 |
| `--edit`          | Modifica la configurazione in modo interattivo    |
| `--validate`      | Valida la configurazione                          |
| `--export <file>` | Esporta la configurazione su file                 |
| `--import <file>` | Importa la configurazione da file                 |
| `--json`          | Output in formato JSON                            |
| `--config <path>` | Percorso del file di configurazione               |

L'impostazione di un valore utilizza la coppia `--set <key> --value <value>` — una chiave per invocazione; esegui nuovamente il comando per ciascuna chiave aggiuntiva.

### Esempi {#examples-3}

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

### Configurazione in kysera.config.ts {#configuration-in-kyseraconfigts}

La configurazione dei plugin viene salvata nel file di configurazione sotto le chiavi `softDelete`, `timestamps`, `audit` e `rls`:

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

## Plugin ufficiali {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Supporto per l'eliminazione logica (soft delete) con filtro automatico.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Timestamp automatici `created_at` e `updated_at`.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Audit logging completo.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Row-Level Security per applicazioni multi-tenant.

```bash
kysera plugin enable @kysera/rls
```

## Plugin personalizzati {#custom-plugins}

Puoi creare plugin personalizzati in una directory `plugins/`:

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

I plugin personalizzati vengono rilevati automaticamente da `kysera plugin list`.

## Vedi anche {#see-also}

- [Panoramica dei plugin](/it/docs/plugins/overview) - Architettura dei plugin
- [@kysera/soft-delete](/it/docs/plugins/soft-delete) - Plugin soft delete
- [@kysera/audit](/it/docs/plugins/audit) - Plugin audit
- [@kysera/timestamps](/it/docs/plugins/timestamps) - Plugin timestamps
- [Creazione di plugin](/it/docs/plugins/authoring-guide) - Creare plugin personalizzati

## Uso non interattivo e annullamento {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all` e `plugin config --reset`
richiedono una conferma esplicita. In CI, nelle pipe o in modalità `--json`, aggiungi `--force`
esplicitamente. Per `enable`/`disable`, `--force` aggira anche i controlli documentati
sui plugin; non è semplicemente un'opzione di visualizzazione. La scelta di un plugin e la modifica dei suoi
campi richiedono un terminale interattivo. Usa un nome esplicito e `--set --value`
nell'automazione. L'annullamento di qualsiasi selezione o campo modificato interrompe l'operazione senza salvare
configurazioni parziali.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
