# Noyau 3D partagé (moteur-3d) — Tâches

## À faire

- [ ] MOTEUR_3D-04 — Création commune du moteur WebGL2 / WebGPU avec repli déclaré. (Issue #558)
- [ ] MOTEUR_3D-05 — Extraire le lecteur de scène de `scene3d.ts` ; `Scene3D` le compose. (Issue #558)
- [ ] MOTEUR_3D-06 — Parcours guidé par le défilement, lecture seule, sur le lecteur. (Issue #558)

## En cours

- [ ] GDE-8.0 — Cadrage et audit, Issue #682 ; documentation proposée, audit de code complet et tests à réaliser.


- [ ] MOTEUR_3D-03 — Extraction picking/GPU sur `feat/558-picking-gpu`. Preuves navigateur et intégration à relever.

## Terminé

- [x] MOTEUR_3D-02 — Navigation intégrée par #690. CI de main et préproduction à relever.

- [x] MOTEUR_3D-01 — ADR acceptée, PR #559 fusionnée le 3 décembre 2026 ; déploiement non vérifié.

## Bloqué

- L’accord du 3 décembre couvre la décision d’architecture de l’étape 1. Les étapes 2 à 6 restent à autoriser séparément.

## Critères de sortie

- Chaque tâche liée à une preuve, une Issue et une PR si elle modifie le dépôt.
- Étapes 2 à 5 : recettes e2e qui lisent `window.fadiMesures3D` vertes, appels de dessin du projet P.118 inchangés,
  three.js absent du paquet principal.

## Priorité Geospatial Diagram Engine — 4 décembre 2026

- Issue mère [#682](https://github.com/RachEma-ux/Fadi/issues/682) : capacité transversale des deux moteurs, extension 8 ; travaux indépendants 2D et audit en parallèle, étapes 2–5 protégées.
- [Spécification Geospatial Diagram Engine V1](GEOSPATIAL-DIAGRAM-ENGINE.md) ; [complément 3D Engine et Compute Engine](3D-ENGINE-ET-COMPUTE-ENGINE.md) ; [mandat Codex](CODEX-MISSION-GEOSPATIAL-DIAGRAM.md).

- [ ] GDE-8.1–8.3 : contrats, calques sémantiques, premier flux 2D et gabarits après validation des dépendances.
- [ ] GDE-8.4–8.11 : lecteur partagé/SIG, axonométrie, éclaté, styles, catalogue, C2, exports, intégration et recette, selon dépendances et autorisations.

## Incrément 2D des zones GeoData

Suivi 8.3 : contour de zone consultable dans Études. Restent les couches versionnées, composition enregistrée et export autorisé. Voir [l’audit 8.0](AUDIT-8-0.md).

Le plan comprend une barre d’échelle indicative au centre de la projection.

P.118 : vérification du contour S01 effectuée par la recette geodata-diagramme-p118.mjs. Les couches analytiques et le transfert vers Studio restent ouverts.

- [ ] Mission Dot : compléter la caractérisation CE-00 et qualifier les contrats après l’audit initial du [volet de pilotage](MISSION-DOT-FADI.md).
- [ ] Voie B, CE-00 (plan exhaustif §3) : B0a [inventaire C01–C48](ce-00/B0A-INVENTAIRE.md), B0b [graphe des dépendances](ce-00/B0B-GRAPHE-DEPENDANCES.md) et B0c [algorithmes par module](ce-00/B0C-ALGORITHMES.md) rédigés en lecture seule à `main@743dbb78`, à valider ; restent B0d (mesures, Q), B0e (serveur, accès préprod) et B0f (couverture de tests).
