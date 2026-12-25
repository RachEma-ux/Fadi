# V02 — Chaîne GeoData → Studio → Parcours

Recette : [`apps/web/e2e/v02-chaine-site.mjs`](../../../apps/web/e2e/v02-chaine-site.mjs), tranche `complements`, base
jetable uniquement (compte et projet créés), hors préproduction (`E2E_HORS`). Le site est **fictif**, un point en mer :
aucune position de projet réel dans la recette ni dans ses captures.

| # | Segment | Preuve |
|---|---|---|
| 1 | GeoData → Studio « Analyse de sites » | Référence du site constituée dans GeoData, reprise et enregistrée par l'étude d'analyse, relue par l'API : même contenu, même empreinte. |
| 2 | Analyse de sites → projet → étude Studio | Étude d'analyse rattachée au projet (`PUT /studio05/api/studies/:id/rattachement`), puis référence reprise par l'étude Studio depuis le bloc « Site de l'étude » (`GET`, `PUT`, `DELETE /projects/:p/studio/studies/:s/site`) : même référence, origine, révision ; révision périmée refusée (409) ; retrait. |
| 3 | Étude Studio ↔ étape du Parcours | Étape liée depuis la page de l'étude ; l'étape montre l'étude et son lien la rouvre. |
| 4 | Validation dans le Parcours | L'étape n'est terminée que par « Marquer terminée » ; le site repris garde sa révision, son origine et son empreinte. |

## Règles

- La référence reprise est une **copie figée** : elle ne suit pas l'étude d'analyse. Une nouvelle reprise la remplace, à la
  révision attendue, après un nouveau contrôle des sources au registre.
- La reprise est un geste explicite. Le bloc dit avant l'envoi que les membres qui ont le droit d'export verront la position.
- Sans droit d'export, le serveur retire la référence et son empreinte (`RETIRES`, `position-formes.ts`) : le bloc dit
  « Position non montrée par le propriétaire. »
- Seules les études d'analyse de l'acteur, rattachées à ce projet et non archivées, sont proposées.
- L'archive d'un projet contient le site repris (`studio_etudes_sites`, version de tables `studio-v1/2026-12-25`). À la
  restauration, chaque référence est recontrôlée pour le compte qui restaure (lisible, empreinte exacte, sources encore
  ouvertes) ; un site écarté n'empêche pas la restauration, l'étude revient sans lui et une réserve le dit. Une archive
  antérieure se restaure comme avant, sans site.

## Limites

- Les liens étude ↔ étape sont des liens de lecture : aucune donnée d'étape n'est écrite.

## Passages réels, hors CI

Le 25 décembre 2026, sur une base locale jetable, avec le contour fourni par le maître d'ouvrage (fichier, rapports et images
hors du dépôt) :

- chaîne V02, segments 1 à 4 (`V02_POINT`, `OUT` hors du dépôt) ;
- recette SU-7 (`recette-p118.mjs`, `P118_KMZ`) : import lu dans le navigateur, un seul envoi, aucun hôte externe, retrait du
  site. Cette base ne contenait ni source ni champ : le registre et les champs y sont annoncés absents, ils ne sont pas éprouvés.
