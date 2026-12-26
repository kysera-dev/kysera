---
title: "rls"
description: "Genera policy Row-Level Security native per PostgreSQL"
slug: "/it/docs/cli/rls"
locale: "it"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Utilità Row-Level Security per policy native PostgreSQL. Quando definisci le policy con `defineRLSSchema` da [@kysera/rls](/it/docs/plugins/rls), il plugin può applicarle nel livello ORM — ma PostgreSQL può anche applicarle direttamente nel database tramite `CREATE POLICY`. Questi comandi traducono il tuo modulo di schema RLS in quel codice SQL nativo: `rls generate` stampa (o scrive) le istruzioni raw, mentre `rls migration` le incapsula in una migrazione Kysely pronta per l'esecuzione.

Nessuno dei due comandi si connette al database — caricano soltanto la tua configurazione (per confermare che il dialetto sia PostgreSQL) e il modulo di schema.

## Riferimento rapido {#quick-reference}

| Comando                        | Descrizione                                                           |
| ------------------------------ | --------------------------------------------------------------------- |
| `rls generate <schema-module>` | Genera istruzioni RLS native per PostgreSQL da un modulo di schema RLS |
| `rls migration <schema-module>`| Genera un file di migrazione Kysely che applica le policy             |

:::warning{title="Solo PostgreSQL"}
La RLS nativa si rivolge alle funzionalità di row security di PostgreSQL. Con qualsiasi altro dialetto configurato, entrambi i comandi falliscono immediatamente (`RLS_DIALECT_ERROR`). Per MySQL e SQLite, usa invece `rlsPlugin()` a livello ORM da `@kysera/rls`.
:::

## Il modulo di schema {#the-schema-module}

Entrambi i comandi accettano il percorso di un modulo che esporta di default il risultato di `defineRLSSchema(...)` (sono accettati come fallback anche gli export con nome `rlsSchema` o `schema`). Solo le policy che includono SQL nativo in `using` e/o `withCheck` diventano istruzioni `CREATE POLICY` — le policy solo ORM (`filter`/`validate`, o condizioni con funzioni senza SQL) vengono ignorate con una nota.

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

:::tip{title="condition è obbligatorio"}
`defineRLSSchema` valida ogni policy e richiede una `condition` (la regola valutata dal plugin ORM — una funzione o una stringa). Per le policy che esistono solo come SQL nativo, passa `condition: ''` e inserisci il codice SQL in `using`/`withCheck`.
:::

Regole di caricamento del modulo:

- I moduli compilati `.js`/`.mjs`/`.cjs` vengono sempre caricati.
- I moduli `.ts`/`.mts` vengono caricati quando il runtime è in grado di importare TypeScript — Node.js >= 22.18 (type stripping per sintassi erasable) oppure Bun. Poiché la CLI stessa richiede Node >= 22.18, i moduli con semplici annotazioni di tipo funzionano subito; i moduli che usano sintassi non erasable (enum, namespace) devono prima essere compilati.
- Gli import interni del modulo devono risolversi — `@kysera/rls` deve essere installato nel progetto.

## rls generate {#rls-generate}

Stampa l'SQL nativo su stdout oppure scrivilo in un file.

```bash
kysera rls generate ./rls/schema.ts
```

### Opzioni {#options}

| Opzione                    | Descrizione                                                             |
| -------------------------- | ----------------------------------------------------------------------- |
| `-o, --output <file>`      | Scrive l'SQL in un file anziché su stdout                               |
| `--drop`                   | Genera istruzioni DROP/DISABLE anziché CREATE/ENABLE                    |
| `--functions`              | Premette le funzioni helper di contesto RLS (`rls_current_user_id`, ...) |
| `-s, --schema <name>`      | Nome dello schema PostgreSQL (predefinito: `public`)                    |
| `--policy-prefix <prefix>` | Prefisso per i nomi delle policy generate (predefinito: `rls`)          |
| `--no-force`               | Salta `FORCE ROW LEVEL SECURITY` (i proprietari delle tabelle aggirano la RLS) |
| `--json`                   | Restituisce `{ statements: [...] }` in formato JSON                     |
| `-c, --config <path>`      | Percorso del file di configurazione                                     |

### Esempio {#example}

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

I nomi delle policy seguono il formato `<prefix>_<table>_<type>_<index>`, a meno che una policy non imposti un proprio `name`.

In presenza di più comandi, la prima policy mantiene il nome base. I comandi successivi aggiungono un suffisso come `_update`. Tutti e quattro i comandi distinti producono un'unica policy `FOR ALL`.

Usa lo stesso schema e le stesse opzioni per il rollback. Il comando `--drop` agisce solo sui nomi delle policy generati da quello schema, inclusi i nomi espliciti. La row security rimane abilitata se sulla tabella resta qualsiasi altra policy.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` premette le funzioni helper SQL `STABLE` su cui le policy possono basarsi (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), ciascuna delle quali legge una variabile di sessione `app.*`. Non può essere combinata con `--drop`.

Con `-o/--output`, la directory di destinazione viene creata se necessario e un riepilogo viene inviato a stdout; l'opzione globale `--dry-run` segnala cosa verrebbe scritto senza toccare il file.

:::warning{title="FORCE è attivo per impostazione predefinita"}
L'SQL generato include `FORCE ROW LEVEL SECURITY`, quindi anche il proprietario della tabella è soggetto alle policy. Passa `--no-force` se la tua applicazione si connette come ruolo proprietario e deve aggirare la RLS — e tieni presenti le implicazioni per l'applicazione delle regole.
:::

## rls migration {#rls-migration}

Genera un file di migrazione Kysely invece dell'SQL raw — le stesse istruzioni incapsulate in `up()`/`down()`, scritte nella directory delle migrazioni insieme alle altre migrazioni.

```bash
kysera rls migration ./rls/schema.ts
```

### Opzioni {#options-1}

| Opzione                    | Descrizione                                                             |
| -------------------------- | ----------------------------------------------------------------------- |
| `-d, --dir <path>`         | Directory delle migrazioni (predefinita: dalla configurazione)          |
| `-n, --name <name>`        | Nome della migrazione (predefinito: `rls_policies`)                     |
| `-s, --schema <name>`      | Nome dello schema PostgreSQL (predefinito: `public`)                    |
| `--policy-prefix <prefix>` | Prefisso per i nomi delle policy generate (predefinito: `rls`)          |
| `--no-force`               | Salta `FORCE ROW LEVEL SECURITY` (i proprietari delle tabelle aggirano la RLS) |
| `--no-functions`           | Omette le funzioni helper di contesto RLS dalla migrazione              |
| `-c, --config <path>`      | Percorso del file di configurazione                                     |

### Esempio {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

Il file viene denominato `<timestamp>_<name>.ts`, in linea con i nomi generati da `kysera migrate create`, in modo che [`kysera migrate up`](/it/docs/cli/migrate) lo rilevi in ordine. Il metodo `up()` crea le funzioni di contesto (a meno di usare `--no-functions`), abilita la row security e crea le policy; `down()` le elimina di nuovo. Se esiste già un file con lo stesso nome, il comando fallisce anziché sovrascriverlo; l'opzione globale `--dry-run` mostra un'anteprima senza scrivere su disco.

Nota che i valori predefiniti differiscono intenzionalmente: `rls generate` omette le funzioni helper a meno che non si passi `--functions`, mentre `rls migration` le include a meno che non si passi `--no-functions` — una migrazione dovrebbe essere autonoma.

## Flusso di lavoro tipico {#typical-workflow}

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

## Vedi anche {#see-also}

- [plugin @kysera/rls](/it/docs/plugins/rls) — applicazione a livello ORM dello stesso schema e impostazione del contesto di sessione
- [migrate](/it/docs/cli/migrate) — applicazione della migrazione generata
- [schema](/it/docs/cli/schema) — gestione multi-tenant con schema per tenant, una strategia di isolamento alternativa
