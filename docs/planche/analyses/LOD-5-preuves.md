# LOD-5 · Témoin et preuves du 20 décembre 2026

Base `b4e2e1dcc0f7bd3ca790ca3002c790221a4f74ff`. [Fiche et plan visés](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7881636202). Aucun changement du modèle P.118, de la CI, du catalogue de recettes ou du schéma SQL.

## Contrôles réalisés

- **40 assertions dans cinq suites ciblées** : relecture du GlobalId réel dans l’IFC, sujet et vue associés, réouverture, refus des révisions/incarnations différentes, absence de provenance, version inconnue, GUID inconnu/ambigu et conversion orthogonale. Le parcours HTTP Studio tourne sur **base simulée** ; anciennes références JSONB relues.
- **Lecteur indépendant** : Python a relu les deux archives ZIP, et `lxml` 6.1.1 a validé les huit XML contre les [XSD buildingSMART BCF 2.1](https://github.com/buildingSMART/BCF-XML/tree/release_2_1/Schemas) (blobs `markup` `037464ee`, `visinfo` `17f47358`, `project` `8203889b`, `version` `55cbd2be`). Guid de vue et composant concordent ; l’extension n’existe que dans `fadi/bcf-revisions.json`. Pas de certification tous lecteurs.
  - Atelier, archive témoin SHA-256 `89d7daff23af29f39850a50a93295a5d49a16bb33a6e6e2e390bd3066fdfc8a5`.
  - Studio, archive témoin SHA-256 `d3652d0b1dda573f3dcc8d2514e5749f98e092a66b364e9a79269fb6c73f0457`.
- Typecheck atelier-model vert. Le typecheck API complet a été interrompu (137), et le typecheck Web complet a atteint son plafond mémoire (134).

## Contrôles à rejouer par l’intégration

1. DB-3 : `npx vitest run apps/api/src/routes/atelier-commands.test.ts -t 'LOD-5'`. Le garde-fou local répond `TARGET_REQUIRED` avant les assertions ; aucun contournement. Les deux scénarios ajoutés couvrent les colonnes PostgreSQL, les droits lecteur, la révision Studio devenue ancienne et l’historique du modèle Atelier.
2. Recette navigateur : `BASE_URL=http://localhost:3001 node --import tsx apps/web/e2e/atelier-bcf-lod5.mjs` sur une instance d’essai autorisée. Le script crée un témoin synthétique, importe dans l’interface native, recharge, vérifie qu’une seconde lecture ne réécrit rien, puis réexporte et relit sujet, vue, objet et révision. Syntaxe contrôlée ; parcours navigateur non joué. Inscription à la recette par l’intégration.
3. Q07/P.118 : aucune vue BCF qualifiée sur le témoin de référence par cette livraison. À rejouer après intégration, sans modifier l’original ; noter le manque si l’objet ou la vue explicite n’existent pas. Ni fusion ni préproduction attestées.

La réception des trois commits ne vaut pas validation de ces contrôles de sortie.
