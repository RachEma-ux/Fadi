# Noyau 3D partagé (moteur-3d) — Tâches

## À faire

- [ ] MOTEUR_3D-03 — Déplacer la table de désignation et la libération GPU de Studio dans le noyau. (Issue #558)
- [ ] MOTEUR_3D-04 — Création commune du moteur WebGL2 / WebGPU avec repli déclaré. (Issue #558)
- [ ] MOTEUR_3D-05 — Extraire le lecteur de scène de `scene3d.ts` ; `Scene3D` le compose. (Issue #558)
- [ ] MOTEUR_3D-06 — Parcours guidé par le défilement, lecture seule, sur le lecteur. (Issue #558)

## En cours

- [ ] MOTEUR_3D-01 — ADR-MOTEUR3D-01 et règle `lib/moteur-3d` dans `frontieres.json` (branche `docs/558-noyau-3d-adr`).

- [ ] MOTEUR_3D-02 — Implémentation proposée dans `feat/558-navigation-partagee`. Revue et non-régression navigateur à consigner. (Issue #558)

## Terminé

- Aucune tâche validée.

## Bloqué

- L’accord du 3 décembre couvre la décision d’architecture de l’étape 1. Les étapes 2 à 6 restent à autoriser séparément.

## Critères de sortie

- Chaque tâche liée à une preuve, une Issue et une PR si elle modifie le dépôt.
- Étapes 2 à 5 : recettes e2e qui lisent `window.fadiMesures3D` vertes, appels de dessin du projet P.118 inchangés,
  three.js absent du paquet principal.
