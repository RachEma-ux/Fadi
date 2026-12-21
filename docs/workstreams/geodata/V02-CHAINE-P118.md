# V02a — Chaîne GeoData → Studio → Parcours sur le P.118

Lot V02 du plan exhaustif V1 (§4, voie C) : « Validation chaîne complète, GeoData → Studio → Parcours sur P.118 ».
Le plan le fait dépendre de S04 (mise en œuvre de K5) et de P01 (Portfolio). Ni l'un ni l'autre n'est sur `main` au
21 décembre 2026 (base `bfc6179d`). Le périmètre visé est donc **V02a** : démontrer la chaîne telle qu'elle existe sur
`main`, et déclarer chaque segment absent comme **non disponible**, sans le simuler. V02 complète viendra en complément
après la fusion des lots manquants.

Cette version suppose V02-S2 (rattachement d'une étude d'Analyse de sites à un projet), sur laquelle elle est empilée.

Recette : [`apps/web/e2e/v02-chaine-p118.mjs`](../../../apps/web/e2e/v02-chaine-p118.mjs). Elle tourne en CI dans la
tranche `complements`, sur une base jetable uniquement (`FADI_RECETTE_JETABLE=oui`, compte créé, exemple importé). Elle
est donc hors préproduction (`E2E_HORS` de `deploy/preprod/fadi-preprod` et référence de `deploy/preprod/tests/run.sh`).
Le rapport `rapport-v02a.json`, la référence de site et les captures sont écrits dans `OUT`.

## Matrice segment → preuve → statut

| # | Segment | Preuve dans la recette | Statut sur `main` |
|---|---|---|---|
| 1 | GeoData → Studio « Analyse de sites » | Référence du site constituée dans GeoData au point du P.118 (moyenne des bornes WGS84 de `p118-parcel.json`), importée dans Analyse de sites (« Reprendre la référence de site »), enregistrée dans l'étude (201), puis relue par l'API `/studio05/api/studies/:id` : même document, même empreinte SHA-256. | **Prouvé par la recette** (à confirmer par la CI, voir « Vérification ») |
| 2 | Analyse de sites → projet P.118 (V02-S2) | L'étude d'Analyse de sites est rattachée à la copie de travail du P.118 par l'API de V02-S2 (`/studio05/api/studies/:id/project`) : le projet figure parmi les choix, le rattachement se fait à la révision attendue (200, nouvelle révision), puis la relecture montre l'étude liée au P.118, qui porte toujours la référence de GeoData à la même empreinte. L'étude Studio du projet, celle que le Parcours connaît, reprend ensuite cette référence depuis le bloc « Site de l'étude » de sa page (`GET/PUT /projects/:p/studio/studies/:s/site`, migration 0112) : la relecture donne la même référence, la même empreinte, l'origine (étude d'analyse et révision) et la révision 1 ; le bloc affiche le repère lu dans la référence. | **Prouvé par la recette, avec V02-S2 et la reprise** (branche `claude/project-thread-jhk8tw-v02s2`, `57a7a8ce`, à fusionner, puis les patches de ce lot ; à confirmer par la CI). |
| 3 | Étude Studio du P.118 ↔ étape du Parcours | Copie de travail du P.118 (provenance conservée) et étude exemple Studio installée. Une étape du site, choisie d'après son titre, est liée depuis la page de l'étude puis enregistrée côté serveur. L'étape affiche « Études Studio liées », et le lien rouvre l'étude. | **Prouvé par la recette** (à confirmer par la CI) |
| 4 | Conclusions validées Studio → Parcours (S04 / K5) et Portfolio (P01) | Rien n'est revendiqué. Le rapport porte `revendique: false`. | **Non disponible sur `main`**, attendus avec la branche `o50lcv-voie-d` (`1d2cc277`, migration 0069). S04 et P01 ont aussi existé sur une branche de Dot (`studio-d2`, 7 décembre) non fusionnée, à vérifier par le fil Regrouper. |

## Ce que la chaîne ne fait pas aujourd'hui

- La référence reprise par l'étude Studio est une copie figée : elle ne suit pas les changements ultérieurs de l'étude
  d'analyse. Une nouvelle reprise la remplace, à la révision attendue, après un nouveau contrôle des sources.
- Les liens étude ↔ étape sont des liens de lecture. Aucune donnée d'étape n'est écrite, et aucune conclusion n'est
  transmise (segment 4).
- Au point du P.118, sur une base jetable, GeoData ne trouve aucune version publiée. Chaque rubrique est évaluée ou
  déclarée non évaluée, avec son motif, et aucune valeur n'est inventée. La recette exige seulement que chaque exclusion
  ait un motif.

## Vérification

- Syntaxe du scénario (`node --check`) : vérifiée.
- `deploy/preprod/tests/run.sh` : 348 sur 348, ce qui inclut l'égalité de la liste E2E préprod avec la référence.
- Exécution du scénario : **non faite localement**. Le serveur de travail s'est bloqué par saturation mémoire le
  20 décembre, pendant un build préprod, alors qu'une base jetable locale venait d'être démarrée. Il n'y a plus de build
  complet local. La recette est à valider par la CI de la PR (tranche `complements`).

## Suite

1. CI verte sur la PR, captures relues.
2. Fusionner V02-S2, puis la reprise de la référence par l'étude Studio du projet (migration 0112).
3. V02 complète, après la fusion de `o50lcv-voie-d` : étendre la recette au segment 4 (S04, P01).
