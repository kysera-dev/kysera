---
title: "init"
description: "Initialiser un nouveau projet Kysera"
slug: "/fr/docs/cli/init"
locale: "fr"
canonicalId: "cli/init"
canonicalSha256: "af4ea65386270f6e"
---

# kysera init {#kysera-init}

Générez un projet de démarrage avec le [CLI Kysera](/fr/docs/cli/overview#installation) à l'aide d'invites interactives ou d'options en ligne de commande. Le CLI écrit l'[URL du registre Omnitron](/fr/docs/getting-started#prerequisites) dans le fichier `.npmrc` du nouveau projet. Il écrit également `pnpm-workspace.yaml` pour pnpm ou `.yarnrc.yml` pour Yarn. Les paramètres générés ne contiennent aucun identifiant d'authentification et laissent votre configuration utilisateur intacte.

Le projet de démarrage nécessite Node.js 22.18.0 ou une version ultérieure. Il épingle les paquets Kysera à la version du CLI et utilise les plages de dépendances du CLI pour Kysely et le pilote sélectionné. Les modèles TypeScript PostgreSQL et SQLite incluent les types de leur pilote.

La fonction générée `checkConnection()` exécute `SELECT 1`, ce qui fonctionne avant la première migration. Une requête qui échoue fait quitter le projet de démarrage basique avec un code de sortie non nul, renvoie HTTP 503 sur la route de santé REST et fait signaler `unhealthy` par le résolveur de santé GraphQL.

## Utilisation {#usage}

```bash
kysera init [project-name]
```

Omettez le nom du projet pour une configuration interactive dans un terminal. Dans un script, passez le nom du projet et les options explicitement. `--json` n'est pas pris en charge et échoue avant l'écriture des fichiers.

:::caution{title="Répertoire courant"}
Un répertoire nommé doit être nouveau ou vide. `kysera init .` peut coexister avec des fichiers sans rapport. Il vérifie les chemins prévus avant d'écrire et refuse d'écraser des fichiers existants. Une configuration de gestionnaire de paquets, un fichier de verrouillage ou `node_modules` peut provoquer `REGISTRY_CONFLICT`. Choisissez un nouveau répertoire dans ce cas.

Lorsque Git est activé, un répertoire `.git` existant ou une cible Git explicite dans l'environnement provoque `GIT_TARGET_CONFLICT`. L'initialisation tente de ne valider que les fichiers générés. Utilisez `--no-git --no-install` pour les examiner avant d'exécuter l'une ou l'autre étape. Si l'installateur échoue, corrigez le problème signalé et exécutez la commande d'installation du gestionnaire de paquets choisi dans le projet généré.
:::

## Options {#options}

```
-t, --template <name>         Project template (default: basic)
                              Options: basic, api, graphql, monorepo
-d, --database <dialect>      Database dialect (default: postgres)
                              Options: postgres, mysql, sqlite
-p, --plugins <list>          Comma-separated plugin names
                              Default: timestamps,soft-delete
--package-manager <pm>        Package manager (npm/pnpm/yarn/bun)
--typescript                  Use TypeScript (default: true)
--no-typescript               Use JavaScript
--git                         Initialize git repository (default: true)
--no-git                      Skip git initialization
--install                     Install dependencies (default: true)
--no-install                  Skip dependency installation
```

## Modèles {#templates}

Les arborescences ci-dessous montrent les modèles TypeScript. Tous incluent un module de base de données et un fichier d'environnement d'exemple. Les projets PostgreSQL et MySQL incluent également `SECURITY.md`.

### basic {#basic}

Configuration minimale avec les paquets principaux :

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   └── repositories/
├── migrations/
├── tests/
├── package.json
├── tsconfig.json
├── kysera.config.ts
├── .env.example
├── .npmrc
├── .gitignore
├── README.md
└── SECURITY.md
```

### api {#api}

Configuration d'API REST Express.js :

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── repositories/
│   └── middleware/
├── migrations/
└── ...
```

### graphql {#graphql}

Configuration de serveur GraphQL Apollo :

```text
my-app/
├── src/
│   ├── index.ts
│   ├── database.ts
│   ├── schema/
│   ├── dataloaders/
│   ├── resolvers/
│   └── repositories/
└── ...
```

### monorepo {#monorepo}

Structure de répertoires monorepo :

```text
my-app/
├── apps/
│   ├── api/
│   └── worker/
├── packages/
│   ├── database/
│   ├── repositories/
│   └── schemas/
└── ...
```

Pour le modèle monorepo, `--package-manager pnpm` ajoute `apps/*` et `packages/*` à `pnpm-workspace.yaml`. Les autres modèles pnpm utilisent `.`. Ajoutez votre propre configuration Turbo si vous souhaitez orchestrer les tâches.

## Plugins disponibles {#available-plugins}

Les paquets sélectionnés sont ajoutés aux dépendances et marqués comme activés dans la configuration du CLI. Le module `database` du projet de démarrage crée une instance Kysely. Enregistrez les plugins avec [`createExecutor`](/fr/docs/api/executor) ou [`createORM`](/fr/docs/api/repository) pour activer leur comportement à l'exécution.

- `timestamps` - `created_at`/`updated_at` automatiques
- `soft-delete` - Fonctionnalité de suppression logique
- `audit` - Journalisation d'audit
- `rls` - Sécurité au niveau des lignes (Row-level security)

## Exemples {#examples}

### Mode interactif {#interactive-mode}

```bash
kysera init
```

### Mode non interactif {#non-interactive}

```bash
# API with PostgreSQL
kysera init my-app -d postgres -t api

# GraphQL with MySQL
kysera init my-app -d mysql -t graphql

# With specific plugins
kysera init my-app -p timestamps,audit,rls

# Current directory (empty)
kysera init . -d postgres --no-git
```

### Projets JavaScript {#javascript-projects}

Dans Kysera 0.10.7, `--no-typescript` crée des fichiers sources JavaScript ESM, `kysera.config.js` et `eslint.config.js`. Il omet `tsconfig.json`, les scripts de compilation TypeScript et de vérification de types, ainsi que les dépendances de développement propres à TypeScript. Les migrations générées utilisent le modèle `{timestamp}_{name}.js`.

```bash
kysera init demo-js --no-typescript --database sqlite --package-manager npm --no-git
cd demo-js
npm run migrate:create -- create_users
npm start
```

Le script généré `migrate:create` passe `--no-ts`. Pour une invocation directe du CLI, utilisez `kysera migrate create create_users --no-ts`. L'application s'exécute depuis `src/index.js`, et `npm run dev` utilise le mode watch de Node.

## Fichiers générés {#generated-files}

### kysera.config.ts {#kyseraconfigts}

```typescript example
export default {
  database: {
    dialect: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'my-app',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || ''
  },
  migrations: {
    directory: './migrations'
  },
  plugins: {
    timestamps: { enabled: true },
    softDelete: { enabled: true }
  }
}
```

L'état des migrations est suivi dans la table par défaut `migrations` ; ne définissez `migrations.tableName` que si vous avez besoin d'un nom différent.

### .env.example {#envexample}

```
# Database Configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=my-app
DB_USER=postgres
DB_PASSWORD=

# Application
NODE_ENV=development
PORT=3000
```

Copiez le fichier vers `.env` et définissez les identifiants d'une base de données existante. Le CLI lit `.env` dans le répertoire de travail et conserve les variables déjà définies dans l'environnement. Le projet de démarrage autonome lit `process.env`. Pour un projet de démarrage TypeScript compilé, chargez le fichier explicitement lors de l'exécution de Node.

```bash
npm run build
node --env-file=.env dist/index.js
```
