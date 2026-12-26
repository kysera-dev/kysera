---
title: "Guide de migration v0.7 → v0.8"
description: "Mise à niveau de Kysera de la v0.7 vers la v0.8"
slug: "/fr/docs/guides/migration-v08"
locale: "fr"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Guide de migration : v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Ce guide couvre la migration de Kysera v0.7 vers la v0.8, une **version de nettoyage majeure** qui supprime les API dépréciées et unifie les conventions de nommage dans l'ensemble de la base de code.

## Aperçu {#overview}

La **version 0.8** est une version comportant des changements cassants axée sur :

- **RLS sécurisé par défaut** — `requireContext` vaut désormais `true` par défaut pour une sécurité renforcée
- **Suppression des API dépréciées** — Toutes les options et alias de types dépréciés de la v0.7 sont désormais supprimés
- **Nommage standardisé** — Utilisation cohérente du type `Dialect` dans tous les paquets
- **Surface d'API épurée** — Imports simplifiés et réduction des exports hérités

:::warning{title="Changements cassants"}
La v0.8 supprime toutes les API dépréciées de la v0.7. Si vous n'avez pas encore migré hors des API dépréciées, **consultez d'abord le guide de migration de la v0.7**, puis suivez ce guide pour finaliser votre mise à niveau vers la v0.8.
:::

## Nouveautés et changements de la v0.8 {#whats-changed-in-v08}

### 1. L'encodage des curseurs charge désormais la crypto à la demande {#1-cursor-encoding-now-lazy-loads-crypto}

L'encodage des curseurs dans `paginateCursor` et `paginateCursorSimple` charge désormais à la demande le mécanisme de sécurité des curseurs, de sorte que `node:crypto` n'est importé que lorsque la signature ou le chiffrement des curseurs est effectivement utilisé. Cela préserve la compatibilité multi-environnements d'exécution (Node.js, Bun, Deno) pour les utilisateurs qui n'ont pas besoin de curseurs signés.

Aucune modification aux sites d'appel n'est nécessaire : les deux fonctions de pagination étaient déjà asynchrones, et les curseurs restent des chaînes opaques transitant via `pagination.nextCursor` et l'option `cursor`. (`encodeCursor`/`decodeCursor` sont des helpers internes — ils n'ont jamais fait partie des exports publics de `@kysera/core`.)

### 2. Crypto des curseurs disponible via un export de sous-chemin {#2-cursor-crypto-available-as-subpath-export}

Les fonctions de signature et de chiffrement des curseurs sont désormais disponibles via un export de sous-chemin dédié afin d'éviter d'importer `node:crypto` pour les utilisateurs qui n'en ont pas besoin :

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

Le type `CursorSecurityOptions` reste réexporté depuis le point d'entrée principal de `@kysera/core`.

### 3. Plugin RLS : `requireContext` vaut désormais `true` par défaut {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Impact :** Il s'agit d'une amélioration de sécurité.

Le plugin RLS impose désormais le contexte par défaut pour une sécurité renforcée. Auparavant, les requêtes sans contexte RLS s'exécutaient sans filtrage, ce qui pouvait entraîner des fuites de données accidentelles dans les applications multi-locataires.

**Impact :** Si votre application comporte des chemins de code qui s'exécutent sans contexte RLS (par exemple, des tâches en arrière-plan, des opérations système), vous devez soit :
- Les envelopper dans `rlsContext.asSystemAsync()` (recommandé)
- Soit définir explicitement `requireContext: false` dans les options du plugin

### 4. Plugin RLS : option `skipTables` supprimée {#4-rls-plugin-skiptables-option-removed}

L'option dépréciée `skipTables` du plugin RLS a été complètement supprimée. Cette option avait été dépréciée dans la v0.7.x au profit de l'option plus descriptive `excludeTables`.

**Impact :** Si vous utilisez encore `skipTables`, votre code ne fonctionnera plus en v0.8.

### 5. Alias de type `DatabaseDialect` supprimé {#5-databasedialect-type-alias-removed}

L'alias de type `DatabaseDialect` a été supprimé de plusieurs paquets :
- `@kysera/dialects`
- `@kysera/testing`
- Les autres paquets qui le réexportaient

**Impact :** Si vous importez `DatabaseDialect` au lieu de `Dialect`, TypeScript signalera des erreurs.

### 6. Exports de paquets épurés {#6-cleaner-package-exports}

La v0.8 supprime les réexports hérités et uniformise la surface d'API publique dans tous les paquets.

**Impact :** Certains imports internes ou non documentés peuvent ne plus fonctionner.

## Changements cassants {#breaking-changes}

:::danger{title="Action requise"}
Toutes les API dépréciées de la v0.7 ont été supprimées. Vous devez mettre à jour votre code avant de passer à la v0.8.
:::

### 3. Plugin RLS : `requireContext` vaut désormais `true` par défaut {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Ce qui a changé :**
L'option `requireContext` vaut désormais `true` par défaut au lieu de `false`. Il s'agit d'une amélioration de sécurité qui prévient les fuites de données accidentelles.

**Avant (v0.7.x — valeur par défaut permissive) :**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Après (v0.8.0 — valeur par défaut sécurisée) :**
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

**Étapes de migration :**
1. Identifiez les chemins de code qui ne définissent pas de contexte RLS (tâches en arrière-plan, tâches cron, opérations système)
2. Enveloppez-les dans `rlsContext.asSystemAsync()` pour un accès privilégié explicite
3. Ou définissez `requireContext: false` si vous avez besoin de l'ancien comportement (non recommandé)

### 4. Plugin RLS : `skipTables` supprimé {#4-rls-plugin-skiptables-removed}

**Ce qui a changé :**
L'option `skipTables` n'est plus disponible dans la configuration du plugin RLS.

**Avant (v0.7.x avec avertissement de dépréciation) :**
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

**Après (v0.8.0) :**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Étapes de migration :**
1. Recherchez toutes les occurrences de `skipTables` dans votre base de code
2. Renommez en `excludeTables` (le fonctionnement est identique)
3. Aucune autre modification n'est nécessaire — les options fonctionnent de la même manière

**Motif de recherche :**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Alias de type `DatabaseDialect` supprimé {#5-databasedialect-type-alias-removed-1}

**Ce qui a changé :**
L'alias de type `DatabaseDialect` a été supprimé. Utilisez `Dialect` depuis `@kysera/core` à la place.

**Avant (v0.7.x avec avis de dépréciation) :**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Après (v0.8.0) :**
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

**Étapes de migration :**
1. Recherchez tous les imports de `DatabaseDialect`
2. Remplacez-les par `Dialect` depuis le même paquet (désormais réexporté depuis `@kysera/core`)
3. Ou importez directement depuis `@kysera/core` si vous préférez

**Modèle de migration TypeScript :**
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

**Motif de recherche :**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Étapes de migration {#migration-steps}

### Étape 1 : Passer en revue les dépréciations de la v0.7 {#step-1-review-v07-deprecations}

Avant de passer à la v0.8, assurez-vous d'avoir migré hors de toutes les dépréciations de la v0.7 :

**Vérifier la présence d'API dépréciées :**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Si vous trouvez des occurrences, suivez les étapes de migration dans la section **Changements cassants** ci-dessus.

### Étape 2 : Mettre à jour les dépendances {#step-2-update-dependencies}

Mettez à jour tous les paquets Kysera vers la v0.8.x :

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

**Dépendances homologues (peer dependencies) :**
Assurez-vous que les dépendances homologues sont à jour :

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Étape 3 : Mettre à jour la configuration du plugin RLS {#step-3-update-rls-plugin-configuration}

Remplacez toutes les options `skipTables` par `excludeTables` :

**Avant (v0.7.x) :**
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

**Après (v0.8.0) :**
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

**Migration automatisée :**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Étape 4 : Mettre à jour les imports de types {#step-4-update-type-imports}

Remplacez `DatabaseDialect` par `Dialect` :

**Avant (v0.7.x) :**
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

**Après (v0.8.0) :**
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

**Ou importez directement depuis @kysera/core :**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Migration automatisée :**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Étape 5 : Exécuter la vérification des types {#step-5-run-type-checking}

Après avoir mis à jour les imports et les options, vérifiez qu'il n'y a aucune erreur de type :

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Erreurs de type courantes :**

1. **Propriété `excludeTables` manquante :**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Correction :** Remplacez `skipTables` par `excludeTables`

2. **Type `DatabaseDialect` inconnu :**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Correction :** Importez `Dialect` à la place

### Étape 6 : Mettre à jour les tests {#step-6-update-tests}

Si vos tests font référence à des API dépréciées, mettez-les à jour :

**Avant (v0.7.x) :**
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

**Après (v0.8.0) :**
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

### Étape 7 : Exécuter la suite de tests complète {#step-7-run-full-test-suite}

Vérifiez que tous les tests passent avec la v0.8 :

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Étape 8 : Mettre à jour la documentation (le cas échéant) {#step-8-update-documentation-if-applicable}

Si vous maintenez une documentation interne ou des exemples de code :

1. Mettez à jour toutes les références à `skipTables` → `excludeTables`
2. Mettez à jour toutes les références à `DatabaseDialect` → `Dialect`
3. Mettez à jour les numéros de version dans les exemples vers la v0.8.x

## Exemple complet de migration {#complete-migration-example}

Voici un exemple complet illustrant l'ensemble des changements :

**Avant (v0.7.x) :**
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

**Après (v0.8.0) :**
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

## Résumé des changements cassants {#breaking-changes-summary}

Voici la liste complète des changements cassants de la v0.8.0 :

### @kysera/core {#kyseracore}

| Changement                         | Comportement précédent          | Nouveau comportement                                |
| ---------------------------------- | ------------------------------- | --------------------------------------------------- |
| Encodage interne des curseurs      | Crypto chargée immédiatement    | Charge la crypto à la demande (aucun changement d'API publique) |
| Sous-chemin crypto des curseurs    | Non disponible                  | Disponible via `@kysera/core/cursor-crypto`         |

### @kysera/rls {#kyserarls}

| Changement                         | Comportement précédent    | Nouveau comportement                              |
| ---------------------------------- | ------------------------- | ------------------------------------------------- |
| Valeur par défaut de `requireContext` | `false` (permissif)    | `true` (sécurisé par défaut)                      |
| Option `skipTables`                | Dépréciée mais disponible | **Supprimée** — utilisez `excludeTables`          |

### Alias de types {#type-aliases}

| Type supprimé       | Remplacement | Paquet               |
| ------------------- | ------------ | -------------------- |
| `DatabaseDialect`   | `Dialect`    | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`    | `@kysera/testing`    |

**Remarque :** `Dialect` est exporté depuis `@kysera/core` et réexporté par `@kysera/dialects` et `@kysera/testing` par commodité.

## Dépannage {#troubleshooting}

### Problème : « RLSContextError: RLS context required » {#issue-rlscontexterror-rls-context-required}

**Erreur complète :**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Cause :** Exécution de requêtes sans contexte RLS après la mise à niveau vers la v0.8.0 (qui utilise `requireContext: true` par défaut).

**Solutions :**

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

### Problème : « Property 'skipTables' does not exist » {#issue-property-skiptables-does-not-exist}

**Erreur complète :**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Cause :** Utilisation de l'option supprimée `skipTables`.

**Solution :** Remplacez par `excludeTables` :

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Problème : « Cannot find name 'DatabaseDialect' » {#issue-cannot-find-name-databasedialect}

**Erreur complète :**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Cause :** Import du type supprimé `DatabaseDialect`.

**Solution :** Importez `Dialect` à la place :

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Problème : La compilation échoue après la mise à niveau {#issue-build-fails-after-upgrade}

**Cause :** Définitions de types obsolètes ou builds mis en cache.

**Solution :** Videz les caches et recompilez :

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

### Problème : Les tests échouent après la migration {#issue-tests-fail-after-migration}

**Cause :** Utilitaires de test ou mocks utilisant des API dépréciées.

**Solution :** Recherchez les API dépréciées dans les fichiers de test :

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Puis mettez à jour en suivant les étapes de migration ci-dessus.

### Problème : Les plugins tiers ne fonctionnent pas {#issue-third-party-plugins-dont-work}

**Cause :** Les plugins tiers utilisent peut-être encore des API dépréciées.

**Solution :**
1. Vérifiez si le plugin dispose d'une version compatible avec la v0.8
2. Contactez l'auteur du plugin pour qu'il le mette à jour pour la v0.8
3. Si le plugin n'est plus maintenu, envisagez de le forker et de le mettre à jour

**Contournement temporaire :**
Restez sur la v0.7.x en attendant que les plugins soient mis à jour, ou migrez vers les plugins officiels de Kysera.
## Liste de vérification pour la migration {#migration-checklist}

Utilisez cette liste de vérification pour vous assurer que la migration est complète :

- [ ] **Mettre à jour package.json** - Tous les paquets Kysera vers ^0.8.0
- [ ] **Gérer le contexte RLS** - Assurez-vous que toutes les requêtes s'exécutent dans `rlsContext.runAsync()` ou utilisez `asSystemAsync()` pour les opérations système
- [ ] **Remplacer skipTables** - Toutes les occurrences remplacées par `excludeTables`
- [ ] **Remplacer DatabaseDialect** - Toutes les occurrences remplacées par `Dialect`
- [ ] **Mettre à jour les imports** - Importer `Dialect` depuis le bon paquet
- [ ] **Exécuter la vérification des types** - Aucune erreur TypeScript
- [ ] **Mettre à jour les tests** - Tous les fichiers de test migrés (vérifier la présence de RLSContextError dans les tests)
- [ ] **Exécuter la suite de tests** - Tous les tests passent
- [ ] **Mettre à jour la documentation** - Documentation interne mise à jour (le cas échéant)
- [ ] **Consulter le changelog** - Vérifier les changements spécifiques à chaque paquet

## Script de migration automatisée {#automated-migration-script}

Utilisez ce script bash pour automatiser la majeure partie de la migration :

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

**Utilisation :**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Remarque :** Vérifiez toujours les modifications automatisées avant de faire un commit !

## Prochaines étapes {#next-steps}

Après avoir migré avec succès vers la v0.8 :

1. **Consulter le changelog :** [Notes de version v0.8.0](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **Mettre à jour la CI/CD :** Assurez-vous que vos pipelines de déploiement utilisent la v0.8.x
3. **Surveiller les anomalies :** Restez attentif aux cas limites en production
4. **Planifier la prochaine mise à niveau :** La v0.9 est disponible — consultez le [Guide de migration v0.8 → v0.9](/fr/docs/guides/migration-v09)

## Obtenir de l'aide {#getting-help}

Si vous rencontrez des problèmes lors de la migration :

- **Documentation :** Consultez la [Référence de l'API](/fr/docs/api/overview)
- **GitHub Issues :** [Signaler un bug ou poser une question](https://github.com/kysera-dev/kysera/issues)

## Voir aussi {#see-also}

- [Guide de migration v0.6 → v0.7](/fr/docs/guides/migration-v07) - Guide de migration précédent
- [Plugin RLS](/fr/docs/plugins/rls) - Documentation sur le Row-Level Security
- [API Dialects](/fr/docs/api/dialects) - Prise en charge des dialectes de base de données
- [Guide des tests](/fr/docs/guides/testing) - Bonnes pratiques de test
- [Bonnes pratiques](/fr/docs/guides/best-practices) - Modèles pour la production
- [Changelog](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - Journal des modifications complet
