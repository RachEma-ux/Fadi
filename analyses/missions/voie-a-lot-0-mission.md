# Voie A, lot A0 — ADR-MOTEUR3D-02 (étape 6 = portage du lecteur C2)

Fiche de lot (plan exhaustif d'implémentation V1, §0 et §2). Reprise par le fil Claude « Reprendre la voie A du moteur 3D »
le 6 décembre 2026, Codex A étant muet ; la branche `codex/voie-a-lot-0` n'est plus poussée (annonce dans #692).

| Rubrique | Contenu |
|---|---|
| Responsable | Fil Claude « Reprendre la voie A du moteur 3D » (chantier `moteur-3d`) |
| Fichiers | `docs/continuity/decisions/ADR-MOTEUR3D-02.md` (nouveau), `docs/continuity/decisions/README.md`, checkpoint `docs/workstreams/moteur-3d/STATUS.md` et `HANDOFF.md` |
| Dépendances bloquantes | Aucune |
| Travaux indépendants | A1 (matrice de convergence), fiches de A4 et A5 |
| Livrable | ADR acceptée le 6.12 à 22 h 49 par le coordinateur (mode auto), porte D franchie |
| Charge | S (1 unité) |
| Preuves | `node scripts/check-continuity.mjs --changed-base origin/main` ; relevé des fichiers C2 et de `lib/moteur-3d/` sur `main@50a866bd` |
| Risques | Aucun (documentaire) ; ne lance pas A6 |
| Hors périmètre | Tout code ; `Planche.tsx` (réservé à l'intégrateur) |

## Écart constaté avec la prompt de mission Codex A

La liste « Lots clés » de `codex-voie-a-moteur-3d-mission.md` (A0 = initialisation WebGL2, A1 = `scene3d.ts`…) ne suit pas
le plan. Le plan fait foi : A0 = ADR-MOTEUR3D-02, A1 = matrice de convergence, A2 navigation, A3 désignation et GPU,
A4 initialisation, A5 lecteur générique, A6 portage C2.

## État de la voie A au départ (main@50a866bd)

- A2 (étape 2, navigation) : fusionné, PR #690.
- A3 (étape 3, désignation et ressources GPU) : fusionné, PR #691.
- A4 et suivants : non engagés.
