---
title: "Publier Kysera"
description: "Préparer un lot Kysera tagué, exiger la CI et vérifier le registre et la GitHub Release via Xec."
slug: "/fr/docs/guides/releasing"
locale: "fr"
canonicalId: "guides/releasing"
canonicalSha256: "030ea3539e7870f1"
---

# Publier Kysera {#releasing-kysera}

Kysera publie ses bibliothèques et `@kysera/cli` ensemble. Une seule version,
un seul commit et un seul ensemble d'archives identifient la publication. Conservez
ces archives jusqu'à ce que Xec confirme à la fois le registre et GitHub.

## Prérequis {#private-registry-release}

Travaillez depuis une copie locale propre de `main` avec l'historique Git complet,
Node.js 22.18 ou plus récent, la version de pnpm figée dans `package.json`, npm et `tar`.
Vérifiez que `origin` pointe vers le dépôt Kysera et que vous pouvez pousser
la branche et le tag. Authentifiez `gh` avec les permissions nécessaires pour lire les
exécutions de workflow et créer des releases.

Définissez `VERSION` sur la version stable au format `MAJOR.MINOR.PATCH` sans
préfixe `v`. Utilisez le contrôleur Omnitron local pour la publication, en dehors
de la CI. [L'installation des paquets](/fr/docs/getting-started#prerequisites) et la
vérification du registre utilisent l'accès public.

```bash
pnpm install --frozen-lockfile
pnpm exec xec release --list-packages
```

Vérifiez l'inventaire des 13 bibliothèques et de la CLI. Examinez chaque
`--dry-run` avant d'utiliser `--yes`. L'aperçu vérifie uniquement le plan local.
Il n'effectue aucune modification et ne peut pas confirmer les tags distants, la CI,
le contenu du registre ou une GitHub Release.

## Publier avec des changements Git distants {#release-with-remote-git-changes}

**1. Préparer localement.** Commitez les modifications prévues et les notes de version
avant de commencer. Xec commite les changements de version, valide un instantané
propre et crée le tag de version local après vérification des archives.

```bash
pnpm exec xec release "$VERSION" --prepare --dry-run
pnpm exec xec release "$VERSION" --prepare --yes
```

Vérifiez le commit, le tag `v$VERSION` et `release.json` dans
`.release-artifacts/<version>/<commit>/`. Sauvegardez ce répertoire avec
les archives. Gardez la copie locale propre et positionnée sur le commit de publication.

**2. Pousser le commit et le tag vérifiés.** Restez sur `main`. Xec pousse la
branche et le tag sélectionné vers `origin` de manière atomique. Cette étape ne publie
ni les paquets ni une GitHub Release.

```bash
pnpm exec xec release "$VERSION" --push --dry-run
pnpm exec xec release "$VERSION" --push --yes
```

Attendez que la dernière exécution `push` de `.github/workflows/ci.yml` sur `main`
à ce commit exact réussisse. Une vérification de pull request, un build de tag ou
une exécution réussie sur un autre commit ne suffit pas à satisfaire cette exigence.

**3. Publier et vérifier les deux destinations.** Utilisez la copie locale d'origine
et les archives sauvegardées.

```bash
pnpm exec xec release "$VERSION" --ship --managed-registry --dry-run
pnpm exec xec release "$VERSION" --ship --managed-registry --yes
```

Vérifiez dans le JSON final la version et le commit examinés, le nombre de paquets
attendu, `sources` contenant `registry` et `github`, ainsi que l'URL de la
GitHub Release. Une simple poussée de tag réussie laisse la publication
inachevée.

## Périmètre de la publication {#release-boundaries}

- **Préparation.** La commande partagée `workspaceRelease` met à jour les versions
  des paquets publics et finalise les entrées de changelog applicables. Elle utilise
  le lockfile figé pour l'espace de travail et une copie isolée du
  commit. La commande `xec run release:check` de Kysera exécute
  `pnpm -r --include-workspace-root rebuild --pending`, compile avec Turbo,
  audite les versions verrouillées, vérifie les exemples des README et exécute les tests des paquets
  avec au plus deux tâches Turbo en parallèle.
  L'audit contacte OSV. L'option facultative `--offline` sur `--prepare`
  limite l'installation pnpm au store local.
- **Acceptation de la CLI.** Xec vérifie les fichiers empaquetés. Un consommateur isolé
  décompresse la CLI candidate, exécute son binaire avec `--version`,
  importe l'API publique et vérifie les types de configuration et de seed par rapport
  aux déclarations empaquetées. Tout échec bloque le tag local.
- **Publication.** Xec compare les objets de tag locaux, distants et GitHub,
  vérifie le dépôt et toute release existante, puis exige une CI
  réussie. Seuls les téléversements manquants nécessitent une session d'éditeur. Xec vérifie les
  métadonnées, le canal de distribution et le SHA-512 de nouveaux téléchargements publics
  pour l'ensemble du lot. Un tag `latest` plus récent est préservé.
- **GitHub.** Après vérification du registre, Xec crée une release manquante
  et la relit pour contrôler son tag, son URL, son état de publication, son type de
  release et ses notes. Un brouillon existant ou un corps différent demande une vérification.
  Xec le laisse intact.

Les notes GitHub incluent la liste des paquets et l'historique commité. Pour décrire
uniquement les changements depuis un ancêtre publié et vérifié, ajoutez `--notes-from`
avec son ID de commit complet en minuscules aux deux commandes d'envoi. Utilisez la même
base pour chaque nouvelle tentative et récupération GitHub.

La dernière GitHub Release stable déclenche un déploiement Pages distinct.
Confirmez le job **verify** dans l'exécution **Deploy Documentation** sur `main`
et ouvrez son URL Pages. Pour réessayer ou inclure des modifications de documentation, suivez le
[guide de publication du site web](https://github.com/kysera-dev/kysera/blob/main/website/README.md#publish).

Pour construire une image CLI, déclenchez `cli-image.yml`
manuellement sur le tag de version stable `v$VERSION`. Il vérifie la release
publiée et le manifeste de la CLI, puis pousse `ghcr.io/kysera-dev/cli:$VERSION`
sans créer d'autre GitHub Release.

## Récupérer une publication partielle {#recover-a-partial-release}

Déterminez d'abord quelle étape s'est terminée. Conservez `release.json`, les archives
exactes et tout reçu `publication.jsonl`. Ne déplacez jamais un tag publié
et ne remplacez jamais une version publiée.

| Dernier résultat connu | Action suivante |
| --- | --- |
| La préparation a échoué avant le tag | Inspectez le commit local et la première vérification en échec. Corrigez la cause et revérifiez la préparation. |
| Le résultat du push est incertain | Comparez la branche et le tag avec `origin`. Répétez `--push` sur le même commit si nécessaire. |
| La CI est en attente ou en échec | Attendez une exécution push réussie sur le commit exact. Une modification des sources nécessite un nouveau candidat. |
| Un téléversement ou une requête GitHub a perdu sa réponse | Répétez la même opération `--ship --managed-registry`. `--resume --managed-registry` sélectionne le même chemin. |
| Une archive sauvegardée est absente ou son condensat diffère | Restaurez le lot d'origine depuis la sauvegarde. Si les octets publiés divergent, arrêtez et enquêtez avant de choisir une nouvelle version. |

Les téléversements sont visibles individuellement. Lors d'une nouvelle tentative, Xec vérifie les paquets
existants et les téléversements enregistrés avant d'envoyer ceux qui manquent. Si le registre
indexe encore un téléversement, conservez son reçu et réessayez la vérification plus tard.

**Récupération GitHub uniquement.** Utilisez cette option lorsque le tag distant existe et que
l'ensemble complet des paquets a déjà été publié. Examinez d'abord le plan local.

```bash
pnpm exec xec release "$VERSION" --github-only --dry-run
pnpm exec xec release "$VERSION" --github-only --yes
```

La commande confirmée peut créer une GitHub Release manquante. Elle revérifie
le lot publié de manière anonyme sans téléverser, sans demander de session
d'éditeur, sans déplacer de tags et sans exiger une nouvelle exécution de CI. Un paquet manquant bloque
la récupération. Utilisez le chemin d'envoi normal pour terminer un téléversement incomplet.

Pour récupérer une ancienne version depuis un outillage plus récent, ajoutez
`--workspace /path/to/clean-tagged-checkout` aux deux commandes GitHub-only.
La copie locale historique doit contenir le tag, le commit et le lot sauvegardé
d'origine. Cette option s'applique uniquement à `--github-only`.

## Vérifier l'outillage {#verify-the-tooling}

```bash
pnpm exec xec verify --dry-run
pnpm exec xec verify
pnpm exec xec verify --level tests
```

Les vérifications locales couvrent les commandes du projet et les exemples des README. Le
groupe de tests exécute également la suite de l'espace de travail. Pour l'environnement
d'intégration distinct, consultez [tester sur plusieurs bases de données](/fr/docs/guides/multi-database#testing-across-databases).
