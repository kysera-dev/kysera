---
title: "doctor"
description: "Diagnostiquer l'état de l'environnement, de la configuration, du pilote et de la base de données"
slug: "/fr/docs/cli/doctor"
locale: "fr"
canonicalId: "cli/doctor"
canonicalSha256: "9db813c09c9f2259"
---

# kysera doctor {#kysera-doctor}

Vérification ponctuelle de l'état de votre environnement. Utilisez `kysera doctor` lorsque quelque chose semble anormal — la CLI ne trouve pas votre configuration, un pilote ne se charge pas, les migrations se comportent de manière inattendue — ou comme première étape d'un pipeline CI pour échouer rapidement avant d'exécuter les migrations. La commande inspecte l'environnement d'exécution, la découverte et la validation de la configuration, le pilote de base de données, la connectivité à la base de données, l'état des migrations et les versions des paquets `@kysera/*` installés, puis affiche un rapport de type réussite/avertissement/échec.

```bash
kysera doctor
```

## Options {#options}

| Option                | Description                              |
| --------------------- | ---------------------------------------- |
| `--json`              | Afficher la sortie au format JSON        |
| `-c, --config <path>` | Chemin vers le fichier de configuration  |

## Éléments vérifiés {#what-gets-checked}

Les vérifications utilisent l'espace de noms `<section>.<name>` et sont regroupées en cinq sections :

| Section    | Vérifications                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`  | Version de Node par rapport à la contrainte `engines` de la CLI (`>=22.18.0`) ; plateforme/architecture (signale Bun lors de l'exécution sous Bun)                  |
| `config`   | Fichier de configuration retenu lors de la découverte (`--config` > `KYSERA_CONFIG` > recherche ascendante) ; entrées d'environnement visibles (`DATABASE_URL`, `.env`) ; validation |
| `drivers`  | Si le pilote du dialecte configuré (`pg`, `mysql2` ou `better-sqlite3`) peut être importé, et quelle version est résolue                                           |
| `database` | Connectivité avec latence (`SELECT 1`) ; état des migrations (présence de la table de suivi, nombre de migrations exécutées et en attente)                        |
| `versions` | Version de la CLI elle-même ainsi que chaque paquet `@kysera/*` trouvé dans `node_modules`, avec un avertissement en cas de décalage de version par rapport à la CLI |

Chaque sonde rapporte ses vérifications au lieu d'interrompre l'exécution : un environnement défaillant étant précisément le cas d'usage attendu, une sonde en échec produit une vérification `fail` et les sections restantes continuent de s'exécuter. Les vérifications qui dépendent d'un prérequis manquant (aucune base de données configurée, base de données inaccessible) sont signalées comme des avertissements ignorés plutôt que comme des échecs.

## Code de sortie {#exit-code}

`kysera doctor` renvoie `0` lorsqu'aucune vérification n'échoue — les avertissements sont autorisés — et `1` dans le cas contraire. Cela permet de l'utiliser directement comme garde-fou en CI.

## Exemple {#example}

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

## Sortie JSON {#json-output}

Avec `--json`, le rapport est un objet unique — `checks` est un tableau de `{ id, status, detail }` et `summary` agrège les compteurs, `summary.status` correspondant au pire statut individuel :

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

## Recettes CI {#ci-recipes}

```bash
# Gate a pipeline on the environment being sane (exit 1 on any failure)
kysera doctor

# Fail the build even on warnings
kysera doctor --json | jq -e '.summary.status == "pass"'

# Extract just the failing checks for a build annotation
kysera doctor --json | jq '[.checks[] | select(.status == "fail")]'
```

:::tip{title="Les avertissements sont informatifs"}
Des migrations en attente, un fichier de configuration manquant (les valeurs par défaut sont utilisées) ou un décalage de version `@kysera/*` apparaissent tous comme `warn`, et non `fail` — le code de sortie reste `0`. Utilisez la forme plus stricte `jq -e '.summary.status == "pass"'` si vous souhaitez que les avertissements fassent également échouer le build.
:::

## Voir aussi {#see-also}

- [health](/fr/docs/cli/health) — vérifications d'état récurrentes et métriques une fois l'environnement validé
- [migrate](/fr/docs/cli/migrate) — agir suite à l'avertissement de migrations en attente
- [Configuration](/fr/docs/cli/configuration) — fonctionnement de la découverte et de la précédence de la configuration
