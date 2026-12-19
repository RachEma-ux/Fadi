# Mission Voie A · lot A6 · portage du lecteur C2

Branche prévue : `codex/voie-a-lot-6`. Base de préparation : `77c9e5a9a13d87a359eedcf8555fc2729e7969b1`.
Mandat et visa : [#692](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871184833) et [plan visé](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871432667). A0 et A5 sont intégrés par [#754](https://github.com/RachEma-ux/Fadi/pull/754).

## Périmètre

- Le lecteur de présentation C2 compose le lecteur 3D générique pour la scène, la caméra, le moteur WebGL2, le dimensionnement et le rendu. L'adaptateur Planche porte le chargement GLB meshopt, le composer, les effets, les étiquettes et l'audio. Les règles de progression et A6b restent dans leur parcours existant.
- Fichiers : `apps/web/src/modules/sandbox/planche/lecteur-presentation.tsx`, `apps/web/src/lib/moteur-3d/lecteur.ts`, `apps/web/src/lib/moteur-3d/lecteur.test.ts`, `apps/web/src/modules/sandbox/independance.test.ts` et cette fiche.

## Correctif du lecteur hors ligne

Le premier portage a ajouté 623 763 octets à l'IIFE, de 2 986 482 à 3 610 245 octets. Le script hors ligne assemble les imports dynamiques dans le même fichier. C2 compose donc `lecteur-scene.ts` et `webgl2.ts`. `lecteur.ts` et `initialisation.ts` gardent le parcours WebGPU de l'Atelier. Ces quatre fichiers sont dans `apps/web/src/lib/moteur-3d/`. Le fil d'intégration relève de nouveau la taille brute et gzip au build. [Écart relevé](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871834160)

## Vérifications

- Rejouer la [recette de compatibilité ADR-02](https://github.com/RachEma-ux/Fadi/blob/main/docs/continuity/decisions/ADR-MOTEUR3D-02.md#recette-de-compatibilit%C3%A9-condition-de-fusion-du-portage-a6) avant et après sur le même banc : GLB complet/allégé, rendu, caméras à progression égale, plans sautés, navigation et mouvement réduit, son, seuil de bascule, deux générations du lecteur autonome, ancienne publication et mesures P.118.
- Exécuter les quatre recettes C2 existantes et `atelier-nouveau`, puis build, typecheck, tests, dépendances et frontières. Vérifier l'IIFE hors ligne et le chargement différé de Three.
- Les preuves d'intégration et tout écart de recette sont consignés dans #692 avant PRÊT.
