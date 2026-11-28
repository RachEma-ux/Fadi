# Synchronisation des fichiers de pilotage avec Drive

Règle de Roch du 28.11.2026 (22 h 06, heure de Zurich), inscrite comme règle 8 dans `Claude HQ/CLAUDE.md`.

## La règle

1. **Une seule source : le dépôt.** `analyses/capitalisation/hq/00-Pilotage/` est la copie de référence de
   `Claude HQ/Projets/Fadi/00-Pilotage/` dans Drive (CONTEXTE, CRITERES, DECISIONS, TACHES, CORRECTIONS, JOURNAL,
   GithubExpSkill, METHODE). Même nom, même contenu, octet pour octet.
2. **Les fils écrivent dans le dépôt, dans la PR de leur travail.** Un fil qui clôt un travail, prend une décision
   ou tire une leçon met à jour ces fichiers dans la même PR (une ligne au JOURNAL, une à DECISIONS, l'entrée
   E-FADI-NN de GithubExpSkill, TACHES si la suite change). Il n'écrit jamais dans Drive : il n'en a pas l'accès.
3. **Le coordinateur synchronise Drive à la fin de chaque session de travail, pour les seuls projets modifiés.**
   Un projet dont `00-Pilotage/` n'a pas changé depuis sa dernière synchronisation n'est jamais réécrit ; dans un
   projet modifié, seuls les fichiers modifiés partent.
4. **Chaque synchronisation laisse une marque dans le JOURNAL Drive.** Le JOURNAL de Drive est celui du dépôt suivi
   d'un bloc « Synchronisation » qui n'existe que dans Drive : une ligne par synchronisation,
   « Synchronisé avec Drive le JJ.MM.AAAA à HH h MM — commit <sha> », puis le résultat du contrôle des règles
   (voir [`CONTROLE-CLAUDE-MD.md`](CONTROLE-CLAUDE-MD.md)). La dernière marque donne le point de départ de la suivante.
5. **Un écart se voit.** Avant d'écrire, le coordinateur compare Drive au dépôt ; un fichier modifié dans Drive à la
   main n'est pas écrasé en silence : l'écart est signalé à Roch, et la modification reportée dans le dépôt par un fil.

Le dossier `analyses/capitalisation/hq/` des fichiers partagés du projet Planche n'est plus la copie de travail de
ces fichiers : il ne garde que les fichiers centraux de Claude HQ (CLAUDE.md, INDEX.md, github-skill.md, modèle de
GithubExpSkill), qui sont communs à tous les projets et restent écrits par le coordinateur.

## En fin de session : la marche à suivre du coordinateur

Depuis un clone à jour de `main` (`git fetch --depth=200 origin main` pour un clone superficiel), avec
l'outil [`outils/diff-hq.sh`](outils/diff-hq.sh) :

1. Télécharger `JOURNAL.md` de Drive (`Claude HQ/Projets/Fadi/00-Pilotage/`) dans un fichier local.
2. `analyses/capitalisation/hq/outils/diff-hq.sh modifie --journal-drive <JOURNAL Drive>`
   - « non » : le projet n'a pas changé depuis la dernière marque, **on ne touche pas à Drive** (pas même le JOURNAL).
   - « oui » : continuer.
3. `diff-hq.sh liste --journal-drive <JOURNAL Drive>` : une ligne par fichier à envoyer, avec son état (A ajouté,
   M modifié, D supprimé), son chemin dans Drive et son empreinte sha256.
4. Contrôler que Drive n'a pas été modifié à la main depuis la dernière synchronisation : télécharger le
   `00-Pilotage` Drive dans un dossier et lancer `diff-hq.sh verifier --dossier <dossier> --ref <sha de la dernière marque>`.
   Tout « écart » ou « absent » arrête la synchronisation, **y compris pour un fichier de la liste** : sinon l'envoi
   écraserait la modification faite dans Drive. Prévenir Roch ; la modification de Drive est reportée dans le dépôt
   par un fil, puis la synchronisation reprend à l'étape 2.
5. Envoyer chaque fichier de la liste (A et M : contenu du dépôt à la tête de `main` ; D : mettre à la corbeille),
   puis vérifier que l'empreinte du fichier écrit dans Drive est celle de la liste.
6. Contrôler les règles de `Claude HQ/CLAUDE.md` avec la grille [`CONTROLE-CLAUDE-MD.md`](CONTROLE-CLAUDE-MD.md).
7. Écrire le JOURNAL Drive :
   `diff-hq.sh journal --journal-drive <JOURNAL Drive> --ligne "$(diff-hq.sh marque) · Règles contrôlées : … / Écarts : …"`
   produit le fichier à envoyer (JOURNAL du dépôt, ancien bloc, nouvelle ligne).
8. `diff-hq.sh verifier --dossier <nouvelle copie Drive>` doit répondre « identique » partout.

**Première synchronisation** : le JOURNAL Drive n'a pas encore de marque. Le commit `e9ff05f` contient les fichiers
tels qu'ils étaient dans Drive le 28.11.2026 à 22 h 10 : utiliser `--depuis e9ff05f` (et `verifier --ref e9ff05f`
à l'étape 4), pour n'envoyer que ce qui a changé depuis.

Sans `--journal-drive` ni `--depuis`, l'outil liste tous les fichiers (première synchronisation). `--depuis` accepte
aussi un commit ou une date (« 2026-11-28 » ou « 2026-11-28 20:00 », heure de Zurich).

## Ce que la règle ne fait pas

- Elle ne crée pas de tâche planifiée : la synchronisation suit les sessions, pas l'horloge. La consolidation
  hebdomadaire de github-skill (lundi 6 h 43) reste une tâche à part.
- Elle ne fait pas écrire Drive par les fils.
- Elle ne couvre que `00-Pilotage/` du projet Fadi. Un autre projet de Claude HQ qui a un dépôt peut copier ce
  dossier et l'outil ; sans dépôt, sa copie Drive reste la source.
