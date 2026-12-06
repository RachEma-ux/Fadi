# Lots Mission Dot 04–05 · pilotes locaux

Base : `ef6cd648` après application du [contrat CE‑01](CE-01-CONTRAT-PILOTE.md). Périmètre : pilote de calcul réutilisable et preuve de repère ; aucun écran remplacé, aucun nouvel exécuteur durable ni catalogue.

## Lot 04 · contour de site hors fil

L'adaptateur consomme une résolution CE‑01 autorisée pour `calcul` et un instantané de zone de la révision demandée. Il vise uniquement `contour-site`, version 1. Il réutilise **Ordonnanceur → HoteWorker → traitements Studio**, avec la même fonction du contour GeoData hors fil ou en repli direct. L'autorisation est vérifiée avant la soumission et avant de rendre le résultat ; une sélection remplacée ne rend rien. La version du dessin, la méthode et les droits restent dans les références, pas dans des valeurs de caméra ou les styles. Les droits et le stockage d'exports seront toujours contrôlés dans l'hôte compétent. Le pilote ne crée ni file serveur ni politique de cache persisté.

Recette : calcul du polygone de test ; modification de la révision avant la demande ; retrait du droit avant et pendant le calcul ; remplacement rapide ; annulation. La voie Worker doit avoir un validateur déclaré pour son résultat. Le périmètre analytique ou les couvertures P.118 ne sont pas déduits du contour projeté.

## Lot 05 · repère BIM–SIG

Le passage est explicite : `OGC:CRS84`, ordre longitude puis latitude → axes du dessin autour de l'Emplacement en mètres, nord vrai suivant l'orientation native ; pas de conversion tacite de repère vertical. Les mêmes fonctions `versDessin` et `depuisDessin` que le terrain Planche sont réutilisées. Pour une altitude source, le système déclaré doit correspondre à celui du zéro local. Un point horizontal sans altitude reste à z indéterminé. Contrôles du pilote à 1 km et entre ±85° ; refus en dehors de ce domaine, au lieu de produire une position trompeuse. L'écart numérique aller-retour est celui de l'algorithme testé, **pas** une précision cadastrale ni un contrôle de géomètre. Version source et version Planche sont attachées au résultat.

Recette : origine, rotation du nord, deux axes horizontaux, aller-retour, altitude autorisée et refus par datum, point non fini ou lointain. P.118 n'a pas été utilisé comme donnée de recette : la relation au projet réel doit être démontrée séparément avec les versions et référentiels autorisés.
