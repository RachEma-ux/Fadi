# Mission #682 · lot 03 — désignation et propriété des ressources

Base `185fcbd8f464d3888b594a711d4ffdcaf51511da`. #690 a livré la navigation,
#691 a déplacé les fonctions déjà utilisées par Studio. Ce lot n'extrait pas de
nouveau Studio et ne remplace pas les gestes de sélection d'un hôte.

| Hôte | Désignation | Ressources |
| --- | --- | --- |
| Atelier | Table commune rattachée au lot de dessin ; ID d'occurrence conservé. Le rayon Three, les groupes masqués, les plans de coupe, le point local, l'ordre des impacts et les poignées restent dans l'hôte. | Géométries de lots explicitement possédées ; le cache de matériaux et les matériaux d'arêtes restent à la scène. |
| Planche | Le vrai clic (partagé avec le Lasso) injecte la comparaison de distance du noyau de façon facultative, sans dépendance inversée vers Web ; les règles de priorité et coordonnées du modèle restent les mêmes, notamment l'arête devant la face, la tolérance, le repère, les masques et le chemin complet d'édition. | Propriété explicite de deux groupes transitoires (différences et propositions de murs), libérés au remplacement et au démontage. Les textures de fonds/du modèle, la géométrie de nuage et les autres caches ne sont pas repris. |
| Studio | inchangé | fonctions historiques inchangées ; traitement DFG et caches propres préservés. |

Le contrat de ressources est explicite : n'inscrire que les ressources détenues ;
chaque consommateur d'une ressource partagée est déclaré dans le même registre
avant la première libération. Ne pas déduire qu'une texture est possédée
uniquement parce qu'un matériau la référence. Les compteurs d'événements
dispose servent au test, ne sont pas des mesures d'octets GPU.

## Contrôles

- Vitest : `src/modules/atelier/nouveau/vue3d/adoption-hotes.test.ts` (hors de `lib/moteur-3d` : le noyau 3D n'importe aucun module, ADR-MOTEUR3D-01),
  `picking.test.ts` et `ressources-gpu.test.ts`. Les tests utilisent des objets
  Three réels sans créer de contexte WebGL, et la machine de clic native de
  Planche sur un composant instancié deux fois.
- Rejouer dans Chromium contre une API et un PostGIS jetables :
  `node apps/web/e2e/atelier-nouveau.mjs`,
  `node apps/web/e2e/atelier-canevas.mjs`,
  `node apps/web/e2e/planche-objets.mjs` et
  `node apps/web/e2e/planche-filtre-selection.mjs`.
  Vérifier Atelier en sélection, coupe et manipulations de poignées, et le
  double-clic sur deux occurrences en Planche puis sur l'enfant de la seconde,
  après masquage et verrouillage. Aucun geste en lecture seule ne doit produire
  un historique d'édition.
- Sur les mêmes scènes, remplacer puis reconstruire plusieurs fois les lots
  Atelier et les deux groupes transitoires Planche, démonter/remonter, et
  observer les compteurs stables après échauffement. Ne pas assimiler une
  rétention documentée interne de Three à une fuite. Si un moteur de rendu
  ne démarre pas, ne pas annoncer de résultat ; vérifier la recette sur le
  navigateur d'intégration puis soumettre le seuil au lot 16.
- Aucun parcours Chromium, aucune preuve WebGL réelle ni déploiement revendiqués
  dans la recette locale.

## Preuves locales du candidat

- Le patch s'applique sans erreur ni alerte d'espace sur les blobs exacts du
  SHA indiqué. Dans la copie locale assemblée avec les autres lots, seul le
  contexte de `vue-planche.ts` est rejoué sur ses ancres pour ne pas écraser
  des groupes voisins. Les imports des packages pointent bien vers la copie
  testée. Cette annexe ne prétend pas reconstruire tout `main` octet par octet.
- 13 tests Web (3 fichiers) et 475 tests modèle sur les outils de Planche
  (47 fichiers) réussis. TypeScript Web ciblé (adaptateurs et tests) et
  typecheck du package modèle terminés avec code 0 sur cette copie.
- Résultats bruts : [résumé de commande](recette-03-resultats.txt). Le test
  avec deux meshes partageant une géométrie, un matériau et une texture
  ne reçoit aucun événement dispose à la première sortie, puis un seul par
  ressource. Ce sont de vrais objets Three, pas un compteur matériel.
