# F11.R · Métrés et nomenclatures : recette du lot R

État : Recette ou réparation à cadrer sur le prérequis exact. Vague : V4. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Traiter la reprise F11.R et sa recette : retrouver le prérequis exact, reproduire les cas bloquants, corriger les écarts du seul lot R et ne pas attribuer au Cas 4 une dépendance non démontrée.

## Source, dépendances et limites

- Inventaire « lots-restants-2026-12-04.md » communiqué par Roch et plan d’exécution intégral du 4 décembre 2026. Retrouver le point de décision et la maquette exacts du lot dans le fil de la famille. Ne pas attribuer une fonction à ce numéro sans cette preuve.
- Faire valider la référence et la disponibilité de la capacité consommée. Ne pas attendre une autre vague si ce prérequis est déjà livré.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Prouver que les lignes se mettent à jour avec le modèle, que les unités sont explicites et les valeurs non calculables signalées. Réutiliser une même fixture de référence côté affichage et export.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.

## Correctif préparé : précision des métrés géoréférencés

Ce correctif stabilise une capacité F11 déjà validée (point 41) ; il ne redéfinit pas le contenu du lot R. Un solide oblique de 0,96 m³ déplacé de (4 500 000 m, 3 600 000 m, 700 m) était mesuré à 0,960139666 m³, sans changement de géométrie. Le calcul des écarts se fait désormais avant l’application de la partie linéaire de la transformation. Le calcul de volume prend une origine commune à toutes les faces. L’encombrement conserve ses coordonnées monde. Le cas déterministe vérifie volume, surfaces, longueurs et déplacement de l’encombrement ; les anciens cas couvrent toujours l’échelle et les imbrications. Aucun changement de format ni d’interface.
