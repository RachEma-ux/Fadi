# Voie A, lot A1 — Matrice de convergence des consommateurs 3D

Fiche de lot (plan exhaustif d'implémentation V1, §0 et §2). Fil Claude « Reprendre la voie A du moteur 3D », 6 décembre 2026.

| Rubrique | Contenu |
|---|---|
| Responsable | Fil Claude « Reprendre la voie A du moteur 3D » (chantier `moteur-3d`) |
| Fichiers | `docs/workstreams/moteur-3d/STATUS.md` (matrice), `HANDOFF.md` (checkpoint) |
| Dépendances bloquantes | Aucune |
| Travaux indépendants | A0 ; fiches de A4 et A5 |
| Livrable | Matrice (3D Engine et Compute Engine V3, §9.6) dans STATUS, relevée sur `main@50a866bd`, avec l'état des étapes et les pièces du noyau déjà utilisées par chaque consommateur |
| Charge | S (1 unité) |
| Preuves | `grep -rln "lib/moteur-3d" apps/web/src` ; `grep -rln "WebGLRenderer(" apps/web/src` ; `node scripts/check-continuity.mjs --changed-base origin/main` |
| Risques | Matrice périmée : chaque PR de la voie A la met à jour |
| Hors périmètre | Tout code ; `Planche.tsx` |

## Constats du relevé

- Cinq rendus three.js créent leur propre `WebGLRenderer` : `scene3d.ts` (Atelier, avec WebGPU en option),
  `atelier/nouveau/planche/vue-planche.ts`, `sandbox/planche/vue-planche.ts`, `studio/vue3d/Vue3DStudio.tsx`,
  `sandbox/planche/lecteur-presentation.tsx`. L'étape 4 (A4) vise d'abord l'Atelier et Studio, seuls à gérer WebGPU.
- Le lecteur C2 et le lecteur hors ligne n'utilisent encore aucune pièce du noyau.
