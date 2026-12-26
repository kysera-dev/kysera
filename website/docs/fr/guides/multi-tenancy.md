---
title: "Architecture multi-tenant avec RLS"
description: "Isolation des tenants avec le plugin RLS, cloisonnement par schéma par tenant et RLS natif PostgreSQL"
slug: "/fr/docs/guides/multi-tenancy"
locale: "fr"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Architecture multi-tenant avec RLS {#multi-tenancy-with-rls}

Ce guide explique comment construire une application multi-tenant avec Kysera : choisir une architecture d'isolation, appliquer l'isolation au niveau des lignes avec `@kysera/rls`, cloisonner par schéma avec `@kysera/executor` et, en option, générer des politiques RLS natives PostgreSQL.

## Choisir une architecture {#choosing-an-architecture}

**Isolation par ligne** — tous les tenants partagent les mêmes tables ; chaque ligne appartenant à un tenant comporte une colonne `tenant_id`, et le [plugin RLS](/fr/docs/plugins/rls) injecte automatiquement `WHERE tenant_id = ...` dans les requêtes. Un seul schéma, un seul chemin de migration, un seul pool de connexions. C'est le choix par défaut adapté aux applications SaaS comptant de nombreux petits tenants.

**Un schéma par tenant** — chaque tenant dispose de son propre schéma PostgreSQL avec des tables identiques ; les requêtes sont restreintes avec `executor.withSchema('tenant_x')`. Cela offre une séparation physique plus stricte ainsi qu'un export ou une suppression facilités par tenant, au prix d'exécuter les migrations une fois par tenant. Choisissez cette approche pour un plus petit nombre de tenants volumineux ou lorsque les exigences d'isolation imposent des espaces de noms distincts.

Les deux approches se combinent : vous pouvez appliquer une isolation par ligne à l'intérieur de quelques schémas partagés.

## Isolation par ligne, de bout en bout {#row-based-isolation-end-to-end}

Les exemples ci-dessous utilisent le schéma suivant :

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. Définir les politiques {#1-define-policies}

`defineRLSSchema` valide et retourne une table de correspondance de politiques par table. Les politiques sont créées à l'aide des fonctions de construction :

- `filter(operation, condition, options?)` — ajoute des conditions WHERE ; `operation` vaut `'read'` ou `'all'`. La condition **doit être synchrone** et retourner un objet de paires colonne/valeur.
- `allow(operation | operations[], condition, options?)` — accorde l'accès lorsque la condition est vraie (évaluée sur la ligne concernée pour les mises à jour et suppressions).
- `deny(operation, condition?, options?)` — bloque l'accès lorsque la condition est vraie ; s'exécute avant les règles `allow` (priorité par défaut : 100). Sans condition, refuse toujours l'accès.
- `validate('create' | 'update' | 'all', condition, options?)` — vérifie les données de mutation avant l'exécution.

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

Les mutations de repository utilisent par défaut `defaultDeny: true`. Un validateur peut rejeter une écriture, mais une règle `allow` correspondante reste nécessaire. Un `tenantId` absent ne doit jamais supprimer la condition de tenant. Le tableau vide ci-dessus ne correspond à aucune ligne.

### 2. Créer l'exécuteur {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

Options utiles de `rlsPlugin` (toutes facultatives sauf `schema`) : `tables` / `excludeTables` pour cibler les tables traitées par le plugin, `bypassRoles` pour les rôles qui contournent le RLS sur **toutes** les tables, `auditDecisions: true` pour journaliser chaque décision de politique, le callback `onViolation`, et `primaryKeyColumn` (`'id'` par défaut) pour les recherches de lignes effectuées par les gardes de mutation.

### 3. Établir le contexte à la portée de la requête {#3-establish-request-scoped-context}

Le plugin lit l'identité du tenant depuis un contexte basé sur `AsyncLocalStorage`. Enveloppez chaque requête dans `rlsContext.run` / `rlsContext.runAsync` afin que chaque requête exécutée dans le gestionnaire — via un Repository, une DAL ou directement via l'exécuteur — soit filtrée sans avoir à propager les identifiants de tenant :

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext` vérifie que `userId` est présent et que `roles` est un tableau. L'objet `auth` accepte également `organizationIds`, `permissions`, `attributes` et `isSystem`.

### 4. Ce qui est appliqué et à quel endroit (0.9) {#4-what-is-enforced-where-09}

Depuis la version 0.9, les politiques `filter` sont appliquées au **niveau SQL pour UPDATE et DELETE ainsi que pour SELECT** — une mutation émise par n'importe quel chemin (Repository, DAL, exécuteur brut) ne peut pas toucher de lignes en dehors de la portée du filtre de l'appelant, car les mêmes prédicats sont ajoutés à la clause WHERE de l'instruction.

INSERT ne possède pas de clause WHERE à restreindre ; les vérifications au niveau des valeurs (politiques `validate` et `allow`) s'exécutent donc dans les enveloppes des méthodes de repository (`create` / `update` / `delete` sur les repositories créés via `createORM`). Si vous insérez directement via la DAL ou l'exécuteur, passez par un repository pour les créations — ou appuyez-vous sur le [RLS natif PostgreSQL](#native-postgresql-rls) — afin de conserver la validation au niveau des valeurs.

Les repositories étendus par le plugin disposent également de deux fonctions utilitaires :

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Tâches système {#5-system-jobs}

Deux cas distincts :

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true` contourne toutes les politiques ; il est lié au contexte et visible dans les journaux d'audit, contrairement à un contournement par connexion brute.

### 6. Tester les politiques sans base de données {#6-test-policies-without-a-database}

Les utilitaires de test sont exportés depuis le point d'entrée principal de `@kysera/rls` :

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester` propose aussi `testPolicy(table, policyName, context)`, `listPolicies(table)` et `getTables()`.

## Un schéma par tenant {#schema-per-tenant}

Pour une isolation par schéma, restreignez les requêtes avec `withSchema` — l'instance retournée conserve l'interception complète des plugins — et utilisez le plugin intégré `schemaPlugin` de `@kysera/executor` pour valider et définir les schémas par défaut de manière centralisée :

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

Remarques :

- `schemaPlugin` s'exécute dans le palier CONTEXT (priorité 1100, avant les plugins de sécurité) et accepte également une fonction `resolveSchema(context)` pour le routage dynamique ainsi qu'un hook asynchrone `validateSchema` vérifié à l'initialisation. Les autres plugins peuvent lire le résultat via `getResolvedSchema(context)`.
- Les proxys `withSchema` sont mis en cache par exécuteur dans un cache LRU limité à **100 schémas** ; au-delà, le proxy le moins récemment utilisé est reconstruit à la demande. Appeler `withSchema` à chaque requête est très peu coûteux.
- Les migrations doivent être exécutées une fois par schéma de tenant — prévoyez-le dans votre pipeline de déploiement.

## RLS natif PostgreSQL {#native-postgresql-rls}

Pour une défense en profondeur sur PostgreSQL, vous pouvez appliquer les politiques dans la base de données elle-même, afin que même les connexions qui contournent l'application (psql, outils de BI) soient contraintes. Le sous-chemin `@kysera/rls/native` génère le DDL à partir du même objet de schéma.

La génération native ne couvre que les politiques `allow` / `deny` contenant du SQL brut dans `using` / `withCheck` — ces champs existent sur les objets littéraux de politique simples (les fonctions de construction ne les définissent pas). Les politiques `filter` et `validate` sont propres à l'ORM et sont ignorées :

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

À l'exécution, reflétez le contexte applicatif dans les paramètres de session PostgreSQL. `syncContextToPostgres` utilise `set_config(..., true)`, dont la **portée est limitée à la transaction** — appelez-la à l'intérieur de la transaction qui exécute les requêtes protégées. PostgreSQL efface ces paramètres locaux lors du commit ou du rollback.

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## Pièges à éviter {#pitfalls}

:::warning

- **N'utilisez jamais `getRawDb` dans du code exposé aux tenants.** Il retourne l'instance Kysely non enveloppée et contourne *tous* les plugins, y compris RLS. Il est destiné aux mécanismes internes des plugins. Si vous devez désactiver le comportement d'un plugin particulier (par exemple pour inclure les lignes supprimées logiquement), utilisez `withPluginMetadata(executor, {...})` — cela garde tous les autres plugins actifs.
- **`withPluginMetadata` ne peut pas désactiver RLS.** Le canal de métadonnées est accessible à tout appelant sans authentification, c'est pourquoi `@kysera/rls` l'ignore délibérément. Les contournements autorisés sont liés au contexte et auditables : `ctx.auth.isSystem`, `bypassRoles` au niveau du plugin, `skipFor` au niveau de la table, ou `repo.withoutRLS()`.
- **`requireContext` vaut `true` par défaut.** Une requête sans contexte lève une erreur `RLSContextError` — c'est le comportement sécurisé par défaut ; ne le désactivez pas pour faire taire des erreurs dans des tâches de fond, donnez plutôt un contexte système à la tâche. Si vous définissez `requireContext: false` tout en conservant `allowUnfilteredQueries: false`, les instructions SELECT/UPDATE/DELETE sans contexte reçoivent un prédicat impossible et ne correspondent à aucune ligne.
- **Les conditions `filter` sont synchrones.** Récupérez toute donnée asynchrone (par exemple une recherche de tenant) *avant* de construire le contexte, et lisez-la depuis `ctx.auth` à l'intérieur du filtre.

:::

## Voir aussi {#related}

- [Plugin RLS](/fr/docs/plugins/rls) — documentation complète du plugin
- [Référence API @kysera/rls](/fr/docs/api/rls)
- [Exemple SaaS multi-tenant](/fr/docs/examples/multi-tenant-saas)
- [Configuration multi-bases de données](/fr/docs/guides/multi-database)
