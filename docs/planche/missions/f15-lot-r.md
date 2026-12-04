# F15.R · Import/export et interopérabilité : recette du lot R

État : Recette ou réparation à cadrer sur le prérequis exact. Vague : V4. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Traiter la reprise F15.R et sa recette : retrouver le prérequis exact, reproduire les cas bloquants, corriger les écarts du seul lot R et ne pas attribuer au Cas 4 une dépendance non démontrée.

## Source, dépendances et limites

- Inventaire « lots-restants-2026-12-04.md » communiqué par Roch et plan d’exécution intégral du 4 décembre 2026. Retrouver le point de décision et la maquette exacts du lot dans le fil de la famille. Ne pas attribuer une fonction à ce numéro sans cette preuve.
- Faire valider la référence et la disponibilité de la capacité consommée. Ne pas attendre une autre vague si ce prérequis est déjà livré.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Pour chaque format : unité, repère, transformations, composants et propriétés conservés ou écarts déclarés, aller-retour avec un fichier témoin. Pour le lot 4, retirer du périmètre de reprise les sous-lots déjà intégrés (le glTF/4b est documenté), sans déclarer l’ensemble du lot 4 fini.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
