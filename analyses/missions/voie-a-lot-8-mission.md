# Mission Voie A · lot A8 · primitives Studio

Branche prévue : `codex/voie-a-lot-8`. Base empilée [#810](https://github.com/RachEma-ux/Fadi/pull/810) à `b8ef10cf7d11bf3a305d0e755b9f210bea23201b`, à raccorder à `main` après la fusion d'A6. [Plan visé et décision Studio](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872850644).

## Périmètre

- Remplacer l'ouverture WebGL2 de `apps/web/src/modules/studio/vue3d/Vue3DStudio.tsx` par la fabrique synchrone commune. Conserver le canevas, ses attributs, le tampon de capture, l'antialiasing, le DPR et la remontée d'erreur.
- A3 fournit la désignation et la libération GPU. A4 porte le choix de moteur avec la règle F.1-01. La scène incrémentale, les instances, le rendu à la demande et la dégradation EX-057 gardent leur fonctionnement.
- La réservation couvre la vue Studio et cette fiche. A13 a son propre visa et sa propre PR.

## Vérifications

- Comparer les trames, lots et reconstructions, la désignation, les compteurs GPU et les réouvertures sur le même banc. Vérifier la dégradation EX-057, la capture PNG et l'indisponibilité WebGL2.
- Rejouer `moteur-3d.test.ts`, `qualite-rendu.test.ts`, `scene-rendu*.test.ts`, `instanciation.test.ts`, `scene-gpu.preuves-a.test.ts`, puis `studio-rendu`, `studio-memoire` et `studio-visualisation`.
- Exécuter build, typecheck, tests, frontières, continuité et contrôle de compatibilité avec `origin/main` avant PRÊT.
