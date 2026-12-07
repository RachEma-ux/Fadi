# Voie A, lot A4 — Étape 4 : initialisation WebGL2, WebGPU en option avec repli déclaré

Fiche de lot (plan exhaustif d'implémentation V1, §2 ; ADR-MOTEUR3D-01, point 5.4). Fil Claude « Reprendre la voie A du
moteur 3D », 6 décembre 2026.

| Rubrique | Contenu |
|---|---|
| Responsable | Fil Claude « Reprendre la voie A du moteur 3D » |
| Fichiers | `apps/web/src/lib/moteur-3d/initialisation.ts` et `.test.ts` (nouveaux) ; `modules/studio/vue3d/moteur-3d.ts` ; `modules/atelier/nouveau/vue3d/scene3d.ts` (méthode `initialiser`) ; checkpoint `docs/workstreams/moteur-3d/` |
| Dépendances bloquantes | A3 (fusionné, #691) |
| Travaux indépendants | Fiche de A5 |
| Livrable | Création commune du moteur ; règle F.1-01 en paramètre de Studio ; repli testé |
| Charge | M (2 unités) |
| Preuves | `initialisation.test.ts` (7 tests) ; TR-EX-056 (`studio/vue3d/moteur-3d.test.ts`) inchangé et vert ; typecheck, build, `check-module-deps` ; recettes Atelier (`fadiMesures3D.moteur`) et Studio en CI |
| Risques | Contexte perdu : comportement inchangé (même repli qu'avant) ; three.js hors du paquet principal (seuls `scene3d.ts` et `Vue3DStudio.tsx`, chargés à la demande, importent le noyau) |
| Hors périmètre | `Planche.tsx` ; vue Planche (A7) ; lecteur C2 (A6) ; Planches posées de l'Atelier |

## Comportement

- Studio : mêmes moteurs, mêmes raisons de repli, mêmes textes d'état.
- Atelier : WebGPU essayé seulement si demandé et si `navigator.gpu` existe ; échec → WebGL2 (`powerPreference`
  « high-performance »), comme avant. Le noyau dit désormais la raison du repli ; l'Atelier ne l'affiche pas encore
  (`window.fadiMesures3D` inchangé).
