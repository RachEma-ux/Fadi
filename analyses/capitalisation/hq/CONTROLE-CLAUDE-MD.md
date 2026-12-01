# Contrôle de l'exécution des règles de Claude HQ/CLAUDE.md

Demande de Roch du 28.11.2026 (22 h 09, heure de Zurich) : « instaurer un mécanisme de check de l'exécution des
instructions inscrites dans Claude.md ».

Deux niveaux :

1. **Chaque fil s'auto-contrôle à sa clôture** : une ligne « Règles CLAUDE.md : … » dans son Contrôle final.
2. **Le coordinateur contrôle en fin de session**, au moment de la synchronisation Drive
   ([`SYNCHRONISATION.md`](SYNCHRONISATION.md)), pour chaque projet synchronisé, et écrit le résultat dans le bloc
   « Synchronisation » du JOURNAL Drive du projet :
   « Règles contrôlées : 1, 2, … / Écarts : … ».

Une règle se contrôle par une **preuve qu'on peut relire** (fichier, ligne, trailer, trigger), jamais par une
affirmation. Une règle sans preuve lisible ce jour-là est notée « non vérifiée », pas « respectée ».
Une règle sans objet pendant la session (aucun nouveau projet, aucun problème) est notée « sans objet ».

## La grille

| Règle | Preuve vérifiable | Où la lire | Moment | Écart si |
|---|---|---|---|---|
| 1. Tâche faite plus de deux fois = skill | Les procédures répétées de la session ont un skill rangé et une ligne dans `Skills/INDEX.md` | Retours des fils de la session (rubrique « répété ») ; `Skills/INDEX.md` | Fin de session | Une même procédure décrite dans trois fils ou plus sans skill ni ligne dans INDEX |
| 2. Toute skill finit par un contrôle final | Chaque skill modifiée a sa section « Contrôle final » ; chaque fil clos finit par « Contrôlé : … / Non vérifié : … » | Diff des skills de la session ; dernier message de chaque fil clos | Clôture du fil ; fin de session | Skill sans section, ou fil clos sans la ligne |
| 3. Une correction de Roch corrige la skill | Chaque correction de Roch pendant la session a une ligne dans `00-Pilotage/CORRECTIONS.md`, colonne « Reporté dans une skill » à « Oui » ou un renvoi vers la tâche qui le fera | `CORRECTIONS.md` (dépôt) | Fin de session | Correction présente dans les messages de Roch, absente de CORRECTIONS ; ou « Non » depuis plus d'une semaine |
| 4. Nouveau projet = copie du modèle | Le dossier du nouveau projet a la structure de `Projets/_Modele-projet/` (README, 00-Pilotage et ses fichiers, 01 à 05) | Arborescence Drive du projet | Création du projet ; fin de session | Fichier ou dossier du modèle manquant |
| 5. Skill active = celle du compte, réimportée après modification | Pour chaque skill modifiée dans Drive : la même version sur le compte (date ou empreinte), ou une validation « réimporter » ouverte dans la liste consolidée de Roch | Drive `Skills/` ; copie synchronisée du skill du compte ; liste des validations en attente | Fin de session | Skill modifiée sans réimport ni demande en attente |
| 6. Leçon GitHub dans GithubExpSkill ; consolidation hebdomadaire | Chaque fil clos qui a touché GitHub a son entrée E-FADI-NN dans `00-Pilotage/GithubExpSkill.md` (dans sa PR) ; le trigger de consolidation du lundi existe et sa dernière exécution date de moins de 8 jours | `GithubExpSkill.md` (dépôt) ; liste des triggers | Clôture du fil ; fin de session ; lundi | Fil GitHub clos sans entrée ; trigger absent ou dernière exécution de plus de 8 jours |
| 7. Problème : signaler, investiguer, rendre l'analyse ; relance 20 min | Pour chaque problème de la session : message au coordinateur dans la minute, analyse et voie de résolution rendues, trigger de relance créé puis supprimé à la clôture | Messages des fils ; liste des triggers | En continu ; fin de session | Problème sans signalement ou sans analyse ; trigger absent pendant le problème ou encore actif après « problème clos » |
| 8. Source = dépôt ; synchronisation en fin de session, projets modifiés seulement | Chaque fil clos a son entrée JOURNAL (dossier partagé `00-Pilotage/entrees/<fil>.md`, versée par la veille dans une PR de pilotage — règle 10 de `analyses/suivi/REGLES-VEILLE-GITHUB.md`, Roch 29.11 point 51) ; les PR de fil ne touchent plus JOURNAL ni DECISIONS ; la dernière marque du JOURNAL Drive porte le commit de tête de `main` ; `diff-hq.sh verifier` répond « identique » ; aucun projet non modifié n'a de marque nouvelle | `git log -- analyses/capitalisation/hq/00-Pilotage` et trailers `Fil:` des merge commits ; JOURNAL Drive ; sortie de `diff-hq.sh` | Fin de session | Fil clos sans entrée JOURNAL ; PR de fil (ouverte après le 29.11 21 h 31) qui modifie JOURNAL.md ou DECISIONS.md ; entrées non versées depuis plus de 24 h ; écart Drive/dépôt ; projet réécrit sans modification |

### Lire les preuves du dépôt (règles 6 et 8)

```
# Merge commits de la session et leur fil
git log --merges --since="<début de session>" --format='%h %s%n  %(trailers:key=Fil,valueonly)' origin/main
# Ceux qui ont touché le pilotage
git log --since="<début de session>" --format='%h %s' origin/main -- analyses/capitalisation/hq/00-Pilotage
```

Un fil dont le trailer `Fil:` apparaît dans la première liste et dont aucun commit n'apparaît dans la seconde est un
écart à la règle 8 (ou à la règle 6 s'il a touché GitHub).
Depuis le 29.11 21 h 31 (règle 10 de la veille), la règle 8 se lit dans les fichiers d'entrées et dans les PR de
pilotage de la veille : un fil sans entrée JOURNAL, versée ou en attente, est un écart.

## L'auto-contrôle d'un fil à sa clôture

Le Contrôle final du fil (github-skill) reçoit une ligne de plus, après « Contrôlé : … / Non vérifié : … » :

```
Règles CLAUDE.md : 2 ok (ce contrôle final) · 3 sans objet · 6 ok (E-FADI-31) · 7 ok (signalé 21 h 12, clos 21 h 40)
· 8 ok (entrée JOURNAL déposée dans entrees/<fil>.md) · 1, 4, 5 sans objet
```

- Une entrée par règle, dans l'ordre : « ok » avec sa preuve entre parenthèses, « écart » avec sa raison, ou
  « sans objet ».
- Un écart n'empêche pas la clôture, mais il est dit au coordinateur, qui le reporte dans le JOURNAL.
- Le coordinateur reprend ces lignes pour son contrôle de fin de session, et ne revérifie que les preuves.

## Le résultat dans le JOURNAL Drive

Une ligne par synchronisation, dans le bloc « Synchronisation » :

```
- Synchronisé avec Drive le 28.11.2026 à 23 h 40 — commit 1a2b3c4 · Règles contrôlées : 1-8 / Écarts : 3 (correction
  du 28.11 21 h 15 absente de CORRECTIONS) ; 5 non vérifiée (skill du compte non lisible)
```

Un écart ouvert se retrouve dans la ligne suivante tant qu'il n'est pas réglé.
