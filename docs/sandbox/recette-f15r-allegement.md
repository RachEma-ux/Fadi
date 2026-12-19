# F15.R — Recette de l’allègement, sans changement du moteur

Le témoin GLB est généré dans la recette. Aucun actif de fournisseur n’est requis. La coque est répétable et les deux primitives ont des matières distinctes. La grande version a 220 416 triangles et une occurrence, la petite deux poses de chaque primitive et 4 416 triangles comptés à la lecture.

- **Bureau** : charger la grande coque, observer les messages du vrai Worker et les images du fil principal pendant la tâche, distinguer lecture / traitement / message final. La scène ne change pas durant l’aperçu. Le bilan doit attester une réduction et un écart d’au plus 5 mm.
- **Téléphone 412 px** : importer la petite scène sans allègement, sélectionner une occurrence, provoquer le refus d’écart à 1 mm sans écrire dans la Planche, puis réduire à 40 % avec un écart admis de 40 mm. Comparer les deux occurrences, leur définition partagée, les matières, leurs positions, l’enveloppe et le nombre de faces. Annuler restaure l’ensemble.
- Les garde-fous de produit et de CI sont inchangés. Une limite de l’appareil ou une erreur réelle doit être affichée et examinée ; ce n’est pas une réussite de la charge.

`BASE_URL=http://localhost:3001 node apps/web/e2e/planche-f15r-allegement.mjs`. En CI, prévoir `OUT=atelier-captures/planche-f15r node apps/web/e2e/planche-f15r-allegement.mjs` dans la tranche `planche` après `planche-alleger-import.mjs`, et ajouter cette même commande à la recette E2E par défaut. Pas de modification de workflow dans ce patch.

Le seuil et la réduction sont vérifiés par la recette native ; seules les exécutions Chromium attestent la continuité d’interface et l’affichage à 412 px.
