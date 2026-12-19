# Mission Voie A · lot A7 · primitives communes de la vue Planche

Branche prévue : `codex/voie-a-lot-7`. [Plan et réservation](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871878088).

## Périmètre et dépendances

- A2 (#690) : la vue utilise déjà la navigation commune. Les gestes et leurs paramètres restent ceux de la Planche.
- A3 (#691) : le noyau retire et libère les enfants directs de la vue. Leurs textures restent la propriété des caches. Le contrat de libération récursive de Studio reste le défaut. Le rayon d'inférence de la Planche continue de viser un point.
- A4 (#754) et [correctif A6](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871908626) : la vue appelle la fabrique WebGL2 synchrone commune, avec le même canevas, les mêmes paramètres et la même remontée d'erreur.
- Fichiers : `vue-planche.ts`, `ressources-gpu.ts` et son test, `initialisation.test.ts`, `independance.test.ts` et cette fiche. Les caméras, les inférences, la triade, la loupe, les captures et le modèle gardent leur mise en œuvre actuelle.

## Vérifications

- Vérifier la création WebGL2 et le cycle de libération Planche en conservant les tests Studio et les autorisations de frontière A6.
- Rejouer les suites noyau, `vue-planche-textures.test.ts` et `triade.test.ts`, puis `planche-accrochage-saisie`, `planche-outils`, `sandbox-axes`, `planche-textures-servies` et `moteur-3d-sans-gpu`.
- Comparer avant/après les inférences, la triade et son export, la loupe tactile et les textures après reconstruction. Exécuter le cycle Git, build, typecheck, tests et frontières avant PRÊT.
