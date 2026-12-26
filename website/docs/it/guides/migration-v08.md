---
title: "Guida alla migrazione v0.7 → v0.8"
description: "Aggiornamento da Kysera v0.7 a v0.8"
slug: "/it/docs/guides/migration-v08"
locale: "it"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Guida alla migrazione: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Questa guida illustra come migrare da Kysera v0.7 alla v0.8, una **versione di pulizia generale** che rimuove le API deprecate e uniforma le convenzioni di denominazione in tutto il codebase.

## Panoramica {#overview}

La **versione 0.8** è una release con modifiche incompatibili focalizzata su:

- **RLS sicuro per impostazione predefinita** - `requireContext` ora ha valore predefinito `true` per migliorare la sicurezza
- **Rimozione delle API deprecate** - Tutte le opzioni e gli alias di tipo deprecati nella v0.7 sono ora stati rimossi
- **Denominazione standardizzata** - Uso coerente del tipo `Dialect` in tutti i pacchetti
- **Superficie API più pulita** - Import semplificati e meno export legacy

:::warning{title="Modifiche incompatibili"}
La v0.8 rimuove tutte le API deprecate dalla v0.7. Se non hai ancora abbandonato le API deprecate, **consulta prima la guida alla migrazione alla v0.7**, poi segui questa guida per completare l'aggiornamento alla v0.8.
:::

## Novità nella v0.8 {#whats-changed-in-v08}

### 1. La codifica dei cursori ora carica la crittografia in modo lazy {#1-cursor-encoding-now-lazy-loads-crypto}

La codifica dei cursori all'interno di `paginateCursor` e `paginateCursorSimple` ora carica in modo lazy il meccanismo di sicurezza dei cursori, in modo che `node:crypto` venga caricato solo quando la firma o la cifratura dei cursori è effettivamente utilizzata. Ciò preserva la compatibilità cross-runtime (Node.js, Bun, Deno) per chi non ha bisogno di cursori firmati.

Non sono necessarie modifiche ai punti di chiamata: entrambe le funzioni di paginazione erano già asincrone e i cursori rimangono stringhe opache che passano attraverso `pagination.nextCursor` e l'opzione `cursor`. (`encodeCursor`/`decodeCursor` sono helper interni — non sono mai stati export pubblici di `@kysera/core`.)

### 2. Crittografia dei cursori disponibile come subpath export {#2-cursor-crypto-available-as-subpath-export}

Le funzioni di firma e cifratura dei cursori sono ora disponibili tramite un subpath export dedicato, per evitare di importare `node:crypto` per chi non ne ha bisogno:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

Il tipo `CursorSecurityOptions` continua a essere riesportato dal punto di ingresso principale `@kysera/core`.

### 3. Plugin RLS: `requireContext` ora è `true` per impostazione predefinita {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Impatto:** Questo è un miglioramento della sicurezza.

Il plugin RLS ora richiede il contesto per impostazione predefinita per garantire una maggiore sicurezza. In precedenza, le query senza contesto RLS venivano eseguite senza filtri, con il rischio di fughe accidentali di dati nelle applicazioni multi-tenant.

**Impatto:** Se la tua applicazione ha percorsi di codice che vengono eseguiti senza contesto RLS (ad es. background job, operazioni di sistema), devi:
- Avvolgerli in `rlsContext.asSystemAsync()` (consigliato)
- Oppure impostare esplicitamente `requireContext: false` nelle opzioni del plugin

### 4. Plugin RLS: opzione `skipTables` rimossa {#4-rls-plugin-skiptables-option-removed}

L'opzione deprecata `skipTables` nel plugin RLS è stata completamente rimossa. Questa opzione era stata deprecata nella v0.7.x a favore dell'opzione più descrittiva `excludeTables`.

**Impatto:** Se stai ancora usando `skipTables`, il tuo codice smetterà di funzionare nella v0.8.

### 5. Alias di tipo `DatabaseDialect` rimosso {#5-databasedialect-type-alias-removed}

L'alias di tipo `DatabaseDialect` è stato rimosso da diversi pacchetti:
- `@kysera/dialects`
- `@kysera/testing`
- Altri pacchetti che lo riesportavano

**Impatto:** Se stai importando `DatabaseDialect` invece di `Dialect`, TypeScript segnalerà errori.

### 6. Esportazioni dei pacchetti più pulite {#6-cleaner-package-exports}

La v0.8 rimuove i re-export legacy e uniforma la superficie API pubblica in tutti i pacchetti.

**Impatto:** Alcuni import interni o non documentati potrebbero non funzionare più.

## Modifiche incompatibili {#breaking-changes}

:::danger{title="Azione richiesta"}
Tutte le API deprecate dalla v0.7 sono state rimosse. Devi aggiornare il codice prima di passare alla v0.8.
:::

### 3. Plugin RLS: `requireContext` ora è `true` per impostazione predefinita {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Cosa è cambiato:**
L'opzione `requireContext` ora ha valore predefinito `true` anziché `false`. Si tratta di un miglioramento di sicurezza che previene fughe accidentali di dati.

**Prima (v0.7.x - valore predefinito permissivo):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Dopo (v0.8.0 - valore predefinito sicuro):**
```typescript
const postRepo = orm.createRepository(createPostRepository)

// Option 1: Always run within RLS context (recommended)
await rlsContext.runAsync(userContext, async () => {
  await postRepo.findAll() // ✅ Properly filtered
})

// Option 2: Use system context for privileged operations
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // ✅ Explicit bypass
})

// Option 3: Opt out of secure defaults (not recommended)
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,       // Restore old behavior
    allowUnfilteredQueries: true // Allow unfiltered access
  })
])
```

**Passaggi per la migrazione:**
1. Identifica i percorsi di codice che non impostano un contesto RLS (background job, task cron, operazioni di sistema)
2. Avvolgili in `rlsContext.asSystemAsync()` per un accesso privilegiato esplicito
3. Oppure imposta `requireContext: false` se hai bisogno del comportamento precedente (non consigliato)

### 4. Plugin RLS: `skipTables` rimosso {#4-rls-plugin-skiptables-removed}

**Cosa è cambiato:**
L'opzione `skipTables` non è più disponibile nella configurazione del plugin RLS.

**Prima (v0.7.x con avviso di deprecazione):**
<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'audit_trail']  // ❌ Removed in v0.8
  })
])
```

**Dopo (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Passaggi per la migrazione:**
1. Trova tutte le occorrenze di `skipTables` nel tuo codebase
2. Rinomina in `excludeTables` (la funzionalità è identica)
3. Non sono necessarie altre modifiche - le opzioni funzionano allo stesso modo

**Pattern di ricerca:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Alias di tipo `DatabaseDialect` rimosso {#5-databasedialect-type-alias-removed-1}

**Cosa è cambiato:**
L'alias di tipo `DatabaseDialect` è stato rimosso. Usa invece `Dialect` da `@kysera/core`.

**Prima (v0.7.x con avviso di deprecazione):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Dopo (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { Dialect } from '@kysera/core'  // ✅ Use this instead

// Or use the re-exported version for convenience
import { Dialect } from '@kysera/dialects'  // ✅ Re-exported from @kysera/core
import { Dialect } from '@kysera/testing'   // ✅ Re-exported from @kysera/core

function query(dialect: Dialect) {
  // ...
}
```

**Passaggi per la migrazione:**
1. Trova tutti gli import di `DatabaseDialect`
2. Sostituiscili con `Dialect` dallo stesso pacchetto (ora riesportato da `@kysera/core`)
3. Oppure importa direttamente da `@kysera/core` se preferisci

**Pattern di migrazione TypeScript:**
```typescript
// Use TypeScript's rename feature in VS Code:
// 1. Place cursor on "DatabaseDialect"
// 2. Press F2 (Rename Symbol)
// 3. Type "Dialect"
// 4. Press Enter

// Or use find-and-replace:
// Find:    import { DatabaseDialect } from
// Replace: import { Dialect } from
```

**Pattern di ricerca:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Passaggi per la migrazione {#migration-steps}

### Passaggio 1: Verifica le deprecazioni della v0.7 {#step-1-review-v07-deprecations}

Prima di aggiornare alla v0.8, assicurati di aver già migrato tutte le deprecazioni della v0.7:

**Verifica la presenza di API deprecate:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Se trovi delle occorrenze, segui i passaggi indicati nella sezione **Modifiche incompatibili** qui sopra.

### Passaggio 2: Aggiorna le dipendenze {#step-2-update-dependencies}

Aggiorna tutti i pacchetti Kysera alla v0.8.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5
```

**Dipendenze peer:**
Assicurati che le dipendenze peer siano aggiornate:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Passaggio 3: Aggiorna la configurazione del plugin RLS {#step-3-update-rls-plugin-configuration}

Sostituisci tutte le opzioni `skipTables` con `excludeTables`:

**Prima (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'migrations', 'audit_trail']  // ❌ Old option
  })
])
```

**Dopo (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'migrations', 'audit_trail']  // ✅ New option
  })
])
```

**Migrazione automatica:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Passaggio 4: Aggiorna gli import dei tipi {#step-4-update-type-imports}

Sostituisci `DatabaseDialect` con `Dialect`:

**Prima (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'
import type { DatabaseDialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: DatabaseDialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Dopo (v0.8.0):**
```typescript
import { Dialect } from '@kysera/dialects'
import type { Dialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Oppure importa direttamente da @kysera/core:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Migrazione automatica:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Passaggio 5: Esegui il controllo dei tipi {#step-5-run-type-checking}

Dopo aver aggiornato import e opzioni, verifica che non ci siano errori di tipo:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Errori di tipo comuni:**

1. **`excludeTables` mancante:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Soluzione:** Sostituisci `skipTables` con `excludeTables`

2. **Tipo `DatabaseDialect` sconosciuto:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Soluzione:** Importa invece `Dialect`

### Passaggio 6: Aggiorna i test {#step-6-update-tests}

Se i tuoi test fanno riferimento ad API deprecate, aggiornali:

**Prima (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { DatabaseDialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: DatabaseDialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        skipTables: ['system_logs']  // ❌ Old option
      })
    ])

    // Test code...
  })
})
```

**Dopo (v0.8.0):**
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { Dialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: Dialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        excludeTables: ['system_logs']  // ✅ New option
      })
    ])

    // Test code...
  })
})
```

### Passaggio 7: Esegui la suite di test completa {#step-7-run-full-test-suite}

Verifica che tutti i test vengano superati con la v0.8:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Passaggio 8: Aggiorna la documentazione (se applicabile) {#step-8-update-documentation-if-applicable}

Se mantieni documentazione interna o esempi di codice:

1. Aggiorna tutti i riferimenti da `skipTables` → `excludeTables`
2. Aggiorna tutti i riferimenti da `DatabaseDialect` → `Dialect`
3. Aggiorna i numeri di versione negli esempi alla v0.8.x

## Esempio completo di migrazione {#complete-migration-example}

Ecco un esempio completo che mostra tutte le modifiche insieme:

**Prima (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { DatabaseDialect } from '@kysera/dialects'  // ❌ Old type
import type { RLSSchema } from '@kysera/rls'

const dialect: DatabaseDialect = 'postgres'  // ❌ Old type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      skipTables: ['migrations', 'system_logs']  // ❌ Old option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

**Dopo (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Dialect } from '@kysera/dialects'  // ✅ New type
import type { RLSSchema } from '@kysera/rls'

const dialect: Dialect = 'postgres'  // ✅ New type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      excludeTables: ['migrations', 'system_logs']  // ✅ New option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

## Riepilogo delle modifiche incompatibili {#breaking-changes-summary}

Questo è l'elenco completo delle modifiche incompatibili nella v0.8.0:

### @kysera/core {#kyseracore}

| Modifica                           | Comportamento precedente       | Nuovo comportamento                                      |
| ---------------------------------- | ------------------------------ | -------------------------------------------------------- |
| Codifica interna dei cursori       | Crittografia caricata eager    | Caricamento lazy della crittografia (nessuna modifica API)|
| Subpath crittografia dei cursori   | Non disponibile                | Disponibile tramite `@kysera/core/cursor-crypto`         |

### @kysera/rls {#kyserarls}

| Modifica                         | Comportamento precedente     | Nuovo comportamento                                |
| -------------------------------- | ---------------------------- | -------------------------------------------------- |
| Valore predefinito `requireContext` | `false` (permissivo)      | `true` (sicuro per impostazione predefinita)       |
| Opzione `skipTables`             | Deprecata ma disponibile     | **Rimossa** - usa `excludeTables`                  |

### Alias di tipo {#type-aliases}

| Tipo rimosso        | Sostituzione | Pacchetto            |
| ------------------- | ------------ | -------------------- |
| `DatabaseDialect`   | `Dialect`    | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`    | `@kysera/testing`    |

**Nota:** `Dialect` è esportato da `@kysera/core` e riesportato da `@kysera/dialects` e `@kysera/testing` per comodità.

## Risoluzione dei problemi {#troubleshooting}

### Problema: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**Errore completo:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Causa:** Esecuzione di query senza contesto RLS dopo l'aggiornamento alla v0.8.0 (che imposta `requireContext: true` per impostazione predefinita).

**Soluzioni:**

```typescript
const postRepo = orm.createRepository(createPostRepository)

// Solution 1: Wrap in RLS context (for user operations)
await rlsContext.runAsync(
  { auth: { userId: user.id, tenantId: user.tenantId, roles: user.roles }, timestamp: new Date() },
  async () => {
    await postRepo.findAll()
  }
)

// Solution 2: Use system context (for background jobs)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll()
})

// Solution 3: Opt out of secure defaults (not recommended)
rlsPlugin({
  schema: rlsSchema,
  requireContext: false,
  allowUnfilteredQueries: true
})
```

### Problema: "Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**Errore completo:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Causa:** Utilizzo dell'opzione rimossa `skipTables`.

**Soluzione:** Sostituisci con `excludeTables`:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Problema: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**Errore completo:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Causa:** Importazione del tipo rimosso `DatabaseDialect`.

**Soluzione:** Importa invece `Dialect`:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Problema: La build fallisce dopo l'aggiornamento {#issue-build-fails-after-upgrade}

**Causa:** Definizioni di tipo obsolete o build in cache.

**Soluzione:** Svuota le cache e ricompila:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```

### Problema: I test falliscono dopo la migrazione {#issue-tests-fail-after-migration}

**Causa:** Utility di test o mock che usano API deprecate.

**Soluzione:** Cerca le API deprecate nei file di test:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Poi aggiorna seguendo i passaggi di migrazione indicati sopra.

### Problema: I plugin di terze parti non funzionano {#issue-third-party-plugins-dont-work}

**Causa:** I plugin di terze parti potrebbero ancora usare API deprecate.

**Soluzione:**
1. Verifica se il plugin ha una versione compatibile con la v0.8
2. Contatta l'autore del plugin per aggiornarlo alla v0.8
3. Se il plugin non è più mantenuto, valuta di farne un fork e aggiornarlo

**Soluzione temporanea:**
Rimani sulla v0.7.x finché i plugin non vengono aggiornati, oppure passa ai plugin ufficiali di Kysera.
## Checklist di migrazione {#migration-checklist}

Usa questa checklist per assicurarti di aver completato la migrazione:

- [ ] **Aggiorna package.json** - Tutti i pacchetti Kysera alla versione ^0.8.0
- [ ] **Gestisci il contesto RLS** - Assicurati che tutte le query vengano eseguite all'interno di `rlsContext.runAsync()` oppure usa `asSystemAsync()` per le operazioni di sistema
- [ ] **Sostituisci skipTables** - Tutte le occorrenze sostituite con `excludeTables`
- [ ] **Sostituisci DatabaseDialect** - Tutte le occorrenze sostituite con `Dialect`
- [ ] **Aggiorna gli import** - Importa `Dialect` dal pacchetto corretto
- [ ] **Esegui il typecheck** - Nessun errore TypeScript
- [ ] **Aggiorna i test** - Tutti i file di test migrati (verifica la presenza di RLSContextError nei test)
- [ ] **Esegui la suite di test** - Tutti i test superati
- [ ] **Aggiorna la documentazione** - Documentazione interna aggiornata (se applicabile)
- [ ] **Esamina il changelog** - Controlla eventuali modifiche specifiche per i singoli pacchetti

## Script di migrazione automatica {#automated-migration-script}

Usa questo script bash per automatizzare gran parte della migrazione:

```bash
#!/bin/bash

# kysera-v08-migrate.sh - Automated migration to v0.8.0

echo "🔄 Migrating to Kysera v0.8.0..."

# 1. Replace skipTables with excludeTables
echo "📝 Replacing skipTables with excludeTables..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +

# 2. Replace DatabaseDialect with Dialect
echo "📝 Replacing DatabaseDialect with Dialect..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +

# 3. Update package.json
echo "📦 Updating dependencies..."
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5

# 4. Clear cache and rebuild
echo "🧹 Clearing cache..."
turbo daemon clean
rm -rf node_modules/.cache

# 5. Run type checking
echo "🔍 Running type check..."
pnpm typecheck

# 6. Run tests
echo "🧪 Running tests..."
pnpm test

echo "✅ Migration complete!"
echo ""
echo "⚠️  Please review the changes and verify all tests pass."
echo "📚 See migration guide: https://kysera.dev/docs/guides/migration-v08"
```

**Utilizzo:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Nota:** Esamina sempre le modifiche automatiche prima di effettuare il commit!

## Prossimi passi {#next-steps}

Dopo aver completato la migrazione alla v0.8:

1. **Esamina il changelog:** [Note di rilascio v0.8.0](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **Aggiorna CI/CD:** Assicurati che le pipeline di deployment utilizzino la v0.8.x
3. **Monitora eventuali problemi:** Tieni sotto controllo eventuali casi limite in produzione
4. **Pianifica il prossimo aggiornamento:** La v0.9 è disponibile — consulta la [Guida alla migrazione v0.8 → v0.9](/it/docs/guides/migration-v09)

## Ottenere supporto {#getting-help}

Se riscontri problemi durante la migrazione:

- **Documentazione:** Consulta il [Riferimento API](/it/docs/api/overview)
- **GitHub Issues:** [Segnala un bug o fai una domanda](https://github.com/kysera-dev/kysera/issues)

## Vedi anche {#see-also}

- [Guida alla migrazione v0.6 → v0.7](/it/docs/guides/migration-v07) - Guida alla migrazione precedente
- [Plugin RLS](/it/docs/plugins/rls) - Documentazione su Row-Level Security
- [API Dialects](/it/docs/api/dialects) - Supporto ai dialetti del database
- [Guida ai test](/it/docs/guides/testing) - Best practice per i test
- [Best practice](/it/docs/guides/best-practices) - Pattern per la produzione
- [Changelog](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - Changelog completo
