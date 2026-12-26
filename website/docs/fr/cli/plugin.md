---
title: "plugin"
description: "Gestion et configuration des plugins"
slug: "/fr/docs/cli/plugin"
locale: "fr"
canonicalId: "cli/plugin"
canonicalSha256: "928d011acd2df52a"
---

# kysera plugin {#kysera-plugin}

Outils de gestion et de configuration permettant de découvrir, d'activer et de configurer les plugins Kysera.

## Commandes {#commands}

| Commande  | Description                                       |
| --------- | ------------------------------------------------- |
| `list`    | Lister les plugins disponibles et installés       |
| `enable`  | Activer un plugin                                 |
| `disable` | Désactiver un plugin                              |
| `config`  | Configurer les paramètres d'un plugin             |

## list {#list}

La liste par défaut inspecte les paquets installés dans `node_modules/@kysera` ainsi que les entrées locales dans `plugins/`. `--available` affiche un catalogue intégré dont les versions d'exemple ne reflètent pas le registre. Si les deux options sont définies, `--installed` est prioritaire.

```bash
kysera plugin list [options]
```

### Options {#options}

| Option                  | Description                                            |
| ----------------------- | ------------------------------------------------------ |
| `--installed`           | Afficher uniquement les plugins installés              |
| `--available`           | Afficher le catalogue intégré                          |
| `--enabled`             | Afficher uniquement les plugins activés                |
| `--disabled`            | Afficher uniquement les plugins désactivés             |
| `-c, --category <type>` | Filtrer par catégorie                                  |
| `-s, --search <query>`  | Rechercher des plugins par nom ou description          |
| `--show-details`        | Afficher les informations détaillées des plugins       |
| `--json`                | Formater la sortie en JSON                             |
| `--config <path>`       | Chemin vers le fichier de configuration                |

### Catégories de plugins {#plugin-categories}

| Catégorie    | Description                               |
| ------------ | ----------------------------------------- |
| `database`   | Plugins au niveau de la base de données   |
| `schema`     | Plugins de modification de schéma         |
| `query`      | Plugins d'amélioration des requêtes       |
| `audit`      | Plugins d'audit et de journalisation      |
| `cache`      | Plugins de mise en cache                  |
| `validation` | Plugins de validation                     |

### Exemples {#examples}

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

### Sortie {#output}

La liste locale extrait les noms et les versions à partir des manifestes de paquets. Utilisez `--show-details` pour afficher des métadonnées supplémentaires lorsqu'elles sont disponibles. L'état d'activation indiqué reflète la configuration chargée. Vérifiez la configuration de l'exécuteur de votre application pour contrôler le comportement à l'exécution.

### Statut des plugins {#plugin-status}

| Statut     | Indicateur | Description                                        |
| ---------- | ---------- | -------------------------------------------------- |
| Activé     | ●          | Activé dans la configuration                       |
| Désactivé  | ●          | Le plugin est installé mais n'est pas actif        |
| Installé   | ●          | Le plugin est installé, statut inconnu             |
| Disponible | ◯          | Répertorié dans le catalogue intégré               |

## enable {#enable}

Active un plugin installé.

```bash
kysera plugin enable [name] [options]
```

### Arguments {#arguments}

| Argument | Description                                                    |
| -------- | -------------------------------------------------------------- |
| `name`   | Nom du plugin (ex. `@kysera/audit`) ; facultatif avec `--all`  |

### Options {#options-1}

| Option            | Description                                     |
| ----------------- | ----------------------------------------------- |
| `--all`           | Activer tous les plugins installés              |
| `-f, --force`     | Forcer l'activation sans vérifications          |
| `--configure`     | Configurer le plugin après l'activation         |
| `--restart`       | Afficher un rappel de redémarrage               |
| `--json`          | Formater la sortie en JSON                      |
| `--config <path>` | Chemin vers le fichier de configuration         |

### Exemples {#examples-1}

```bash
# Enable a plugin
kysera plugin enable @kysera/soft-delete

# Enable and configure interactively
kysera plugin enable @kysera/audit --configure

# Enable everything that is installed
kysera plugin enable --all
```

### Effet {#effect}

La CLI valide le plugin et enregistre son état activé dans la configuration sélectionnée. `--restart` affiche un rappel. Appliquez la nouvelle configuration dans votre application et redémarrez-la séparément si nécessaire.

## disable {#disable}

Désactive un plugin activé sans le désinstaller.

```bash
kysera plugin disable [name] [options]
```

### Arguments {#arguments-1}

| Argument | Description                                                    |
| -------- | -------------------------------------------------------------- |
| `name`   | Nom du plugin (ex. `@kysera/audit`) ; facultatif avec `--all`  |

### Options {#options-2}

| Option            | Description                                                |
| ----------------- | ---------------------------------------------------------- |
| `--all`           | Désactiver tous les plugins activés                        |
| `-f, --force`     | Forcer la désactivation sans vérifications de dépendances  |
| `--keep-config`   | Conserver la configuration du plugin                       |
| `--restart`       | Afficher un rappel de redémarrage                          |
| `--json`          | Formater la sortie en JSON                                 |
| `--config <path>` | Chemin vers le fichier de configuration                    |

### Exemples {#examples-2}

```bash
# Disable a specific plugin
kysera plugin disable @kysera/audit

# Disable but keep its configuration for later
kysera plugin disable @kysera/audit --keep-config

# Disable all plugins
kysera plugin disable --all
```

### Effet {#effect-1}

La CLI enregistre `enabled: false` et laisse le paquet installé. Utilisez `--keep-config` pour conserver les paramètres. Une application en cours d'exécution continue d'utiliser ses plugins existants jusqu'à ce qu'elle recharge la configuration.

## config {#config}

Configure les paramètres d'un plugin.

```bash
kysera plugin config [name] [options]
```

### Arguments {#arguments-2}

| Argument | Description                                  |
| -------- | -------------------------------------------- |
| `name`   | Nom du plugin (ex. `@kysera/soft-delete`)    |

### Options {#options-3}

| Option            | Description                                                 |
| ----------------- | ----------------------------------------------------------- |
| `-g, --get <key>` | Récupérer une valeur de configuration                       |
| `-s, --set <key>` | Définir une clé de configuration                            |
| `--value <value>` | Valeur associée à la clé fournie via `--set`                |
| `--reset`         | Réinitialiser à la configuration par défaut                 |
| `--force`         | Confirmer la réinitialisation sans demande de confirmation  |
| `--show`          | Afficher la configuration actuelle                          |
| `--edit`          | Modifier la configuration de manière interactive            |
| `--validate`      | Valider la configuration                                    |
| `--export <file>` | Exporter la configuration vers un fichier                   |
| `--import <file>` | Importer la configuration depuis un fichier                 |
| `--json`          | Formater la sortie en JSON                                  |
| `--config <path>` | Chemin vers le fichier de configuration                     |

La définition d'une valeur utilise la paire `--set <key> --value <value>` — une clé par invocation ; exécutez de nouveau la commande pour chaque clé supplémentaire.

### Exemples {#examples-3}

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

### Configuration dans kysera.config.ts {#configuration-in-kyseraconfigts}

La configuration des plugins est stockée dans le fichier de configuration sous les clés `softDelete`, `timestamps`, `audit` et `rls` :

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

## Plugins officiels {#official-plugins}

### @kysera/soft-delete {#kyserasoft-delete}

Prise en charge de la suppression logique avec filtrage automatique.

```bash
kysera plugin enable @kysera/soft-delete
kysera plugin config @kysera/soft-delete --set deletedAtColumn --value deleted_at
```

### @kysera/timestamps {#kyseratimestamps}

Horodatages automatiques `created_at` et `updated_at`.

```bash
kysera plugin enable @kysera/timestamps
```

### @kysera/audit {#kyseraaudit}

Journalisation d'audit complète.

```bash
kysera plugin enable @kysera/audit
kysera plugin config @kysera/audit --set auditTable --value audit_logs
```

### @kysera/rls {#kyserarls}

Sécurité au niveau des lignes (Row-Level Security) pour les applications multi-locataires.

```bash
kysera plugin enable @kysera/rls
```

## Plugins personnalisés {#custom-plugins}

Vous pouvez créer des plugins personnalisés dans un répertoire `plugins/` :

```text
my-project/
├── plugins/
│   └── my-custom-plugin/
│       ├── package.json
│       └── index.ts
└── kysera.config.ts
```

Les plugins personnalisés sont automatiquement découverts par `kysera plugin list`.

## Voir aussi {#see-also}

- [Aperçu des plugins](/fr/docs/plugins/overview) - Architecture des plugins
- [@kysera/soft-delete](/fr/docs/plugins/soft-delete) - Plugin de suppression logique
- [@kysera/audit](/fr/docs/plugins/audit) - Plugin d'audit
- [@kysera/timestamps](/fr/docs/plugins/timestamps) - Plugin d'horodatage
- [Création de plugins](/fr/docs/plugins/authoring-guide) - Créer des plugins personnalisés

## Utilisation non interactive et annulation {#non-interactive-use-and-cancellation}

`plugin enable --all`, `plugin disable --all` et `plugin config --reset`
nécessitent une confirmation explicite. En CI, dans les pipes ou en mode `--json`,
ajoutez explicitement `--force`. Pour `enable`/`disable`, `--force` contourne également
les vérifications de plugin documentées ; ce n'est pas une simple option d'affichage.
La sélection d'un plugin et la modification de ses champs requièrent un terminal interactif.
Utilisez un nom explicite et `--set --value` dans les scripts d'automatisation.
L'annulation d'une sélection ou d'un champ modifié interrompt l'opération sans
enregistrer de configuration partielle.

```bash
kysera plugin config @kysera/soft-delete --reset --force --json
```
