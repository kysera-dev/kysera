---
title: "rls"
description: "Générer des politiques natives de Row-Level Security PostgreSQL"
slug: "/fr/docs/cli/rls"
locale: "fr"
canonicalId: "cli/rls"
canonicalSha256: "b54ca5ce0cae21f7"
---

# kysera rls {#kysera-rls}

Utilitaires de sécurité au niveau des lignes (Row-Level Security) pour les politiques PostgreSQL natives. Lorsque vous définissez des politiques avec `defineRLSSchema` de [@kysera/rls](/fr/docs/plugins/rls), le plugin peut les appliquer dans la couche ORM — mais PostgreSQL peut également les appliquer directement dans la base de données avec `CREATE POLICY`. Ces commandes traduisent votre module de schéma RLS dans ce SQL natif : `rls generate` affiche (ou écrit) les instructions brutes, tandis que `rls migration` les encapsule dans une migration Kysely prête à être exécutée.

Aucune des deux commandes ne se connecte à la base de données — elles chargent uniquement votre configuration (pour confirmer que le dialecte est PostgreSQL) et votre module de schéma.

## Référence rapide {#quick-reference}

| Commande                       | Description                                                               |
| ------------------------------ | ------------------------------------------------------------------------- |
| `rls generate <schema-module>` | Générer des instructions RLS PostgreSQL natives à partir d'un module de schéma RLS |
| `rls migration <schema-module>`| Générer un fichier de migration Kysely appliquant les politiques          |

:::warning{title="PostgreSQL uniquement"}
Le RLS natif cible les fonctionnalités de sécurité au niveau des lignes de PostgreSQL. Avec tout autre dialecte configuré, les deux commandes échouent d'emblée (`RLS_DIALECT_ERROR`). Pour MySQL et SQLite, utilisez plutôt `rlsPlugin()` au niveau de l'ORM depuis `@kysera/rls`.
:::

## Le module de schéma {#the-schema-module}

Les deux commandes prennent un chemin vers un module qui exporte par défaut le résultat de `defineRLSSchema(...)` (les exports nommés `rlsSchema` ou `schema` sont acceptés en secours). Seules les politiques contenant du SQL natif dans `using` et/ou `withCheck` deviennent des instructions `CREATE POLICY` — les politiques réservées à l'ORM (`filter`/`validate`, ou les conditions sous forme de fonction sans SQL) sont ignorées avec une note.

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

:::tip{title="condition est requis"}
`defineRLSSchema` valide chaque politique et exige une propriété `condition` (la règle évaluée par le plugin ORM — une fonction ou une chaîne de caractères). Pour les politiques qui n'existent qu'en SQL natif, passez `condition: ''` et placez le SQL dans `using`/`withCheck`.
:::

Règles de chargement des modules :

- Les modules compilés `.js`/`.mjs`/`.cjs` sont toujours chargés.
- Les modules `.ts`/`.mts` sont chargés lorsque le runtime peut importer TypeScript — Node.js >= 22.18 (suppression de types pour la syntaxe effaçable) ou Bun. Comme la CLI elle-même nécessite Node >= 22.18, les modules simplement annotés avec des types fonctionnent immédiatement ; les modules utilisant une syntaxe non effaçable (`enums`, `namespaces`) doivent d'abord être compilés.
- Les propres imports du module doivent être résolus — `@kysera/rls` doit être installé dans votre projet.

## rls generate {#rls-generate}

Affiche le SQL natif sur stdout ou l'écrit dans un fichier.

```bash
kysera rls generate ./rls/schema.ts
```

### Options {#options}

| Option                     | Description                                                                   |
| -------------------------- | ----------------------------------------------------------------------------- |
| `-o, --output <file>`      | Écrire le SQL dans un fichier plutôt que sur stdout                           |
| `--drop`                   | Générer des instructions DROP/DISABLE plutôt que CREATE/ENABLE                |
| `--functions`              | Préfixer avec les fonctions SQL d'aide au contexte RLS (`rls_current_user_id`, ...) |
| `-s, --schema <name>`      | Nom du schéma PostgreSQL (par défaut : `public`)                              |
| `--policy-prefix <prefix>` | Préfixe pour les noms de politiques générés (par défaut : `rls`)              |
| `--no-force`               | Ignorer `FORCE ROW LEVEL SECURITY` (les propriétaires de tables contournent le RLS) |
| `--json`                   | Produire `{ statements: [...] }` au format JSON                               |
| `-c, --config <path>`      | Chemin vers le fichier de configuration                                       |

### Exemple {#example}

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

Les noms de politiques suivent le format `<prefix>_<table>_<type>_<index>`, sauf si une politique définit son propre `name`.

Pour plusieurs commandes, la première politique conserve son nom de base. Les commandes suivantes ajoutent un suffixe tel que `_update`. Les quatre commandes distinctes réunies produisent une seule politique `FOR ALL`.

Utilisez le même schéma et les mêmes options pour un retour arrière (rollback). L'option `--drop` cible uniquement les noms de politiques générés à partir de ce schéma, y compris les noms explicites. La sécurité au niveau des lignes reste activée s'il demeure une autre politique sur la table.

```bash
kysera rls generate ./rls/schema.ts --drop -o drop-rls.sql
```

`--functions` ajoute en préambule les fonctions d'aide SQL `STABLE` sur lesquelles les politiques peuvent s'appuyer (`rls_current_user_id()`, `rls_current_tenant_id()`, `rls_current_roles()`, `rls_has_role()`, `rls_current_permissions()`, `rls_has_permission()`), chacune lisant une variable de session `app.*`. Cette option ne peut pas être combinée avec `--drop`.

Avec `-o/--output`, le répertoire cible est créé si nécessaire et un résumé est affiché sur stdout ; l'option globale `--dry-run` indique ce qui serait écrit sans toucher au fichier.

:::warning{title="FORCE est activé par défaut"}
Le SQL généré inclut `FORCE ROW LEVEL SECURITY`, de sorte que même le propriétaire de la table est soumis aux politiques. Passez `--no-force` si votre application se connecte avec le rôle propriétaire et doit contourner le RLS — tout en gardant à l'esprit l'impact sur l'application des règles.
:::

## rls migration {#rls-migration}

Génère un fichier de migration Kysely plutôt que du SQL brut — les mêmes instructions encapsulées dans `up()`/`down()`, écrites dans votre répertoire de migrations aux côtés de vos autres migrations.

```bash
kysera rls migration ./rls/schema.ts
```

### Options {#options-1}

| Option                     | Description                                                                   |
| -------------------------- | ----------------------------------------------------------------------------- |
| `-d, --dir <path>`         | Répertoire des migrations (par défaut : depuis la configuration)                |
| `-n, --name <name>`        | Nom de la migration (par défaut : `rls_policies`)                             |
| `-s, --schema <name>`      | Nom du schéma PostgreSQL (par défaut : `public`)                              |
| `--policy-prefix <prefix>` | Préfixe pour les noms de politiques générés (par défaut : `rls`)              |
| `--no-force`               | Ignorer `FORCE ROW LEVEL SECURITY` (les propriétaires de tables contournent le RLS) |
| `--no-functions`           | Omettre les fonctions d'aide au contexte RLS de la migration                  |
| `-c, --config <path>`      | Chemin vers le fichier de configuration                                       |

### Exemple {#example-1}

```bash
$ kysera rls migration ./rls/schema.ts -n enable_rls
Migration created: 20260802140351_enable_rls.ts
  /work/my-app/migrations/20260802140351_enable_rls.ts
Run 'kysera migrate up' to apply the RLS policies
```

Le fichier est nommé `<timestamp>_<name>.ts`, correspondant aux noms de fichiers de `kysera migrate create`, afin que [`kysera migrate up`](/fr/docs/cli/migrate) le prenne en charge dans l'ordre. Sa méthode `up()` crée les fonctions de contexte (sauf avec `--no-functions`), active la sécurité au niveau des lignes et crée les politiques ; `down()` les supprime à nouveau. Si un fichier portant le même nom existe déjà, la commande échoue plutôt que de l'écraser ; l'option globale `--dry-run` permet de prévisualiser sans écrire.

Notez que les valeurs par défaut diffèrent délibérément : `rls generate` omet les fonctions d'aide sauf si vous passez `--functions`, tandis que `rls migration` les inclut sauf si vous passez `--no-functions` — une migration doit être autonome.

## Flux de travail type {#typical-workflow}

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

## Voir aussi {#see-also}

- [plugin @kysera/rls](/fr/docs/plugins/rls) — application au niveau de l'ORM du même schéma, et manière dont le contexte de session est défini
- [migrate](/fr/docs/cli/migrate) — application de la migration générée
- [schema](/fr/docs/cli/schema) — gestion multi-tenant avec un schéma par locataire, une stratégie d'isolation alternative
