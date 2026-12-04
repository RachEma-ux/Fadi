# F23.7 · Lot 7 différé

État : Prévu pour plus tard. Vague : Différé, ne pas lancer dans la file immédiate. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Préserver le périmètre et les prérequis du lot 7. Ne lancer ni développement, ni PR, ni CI tant que sa reprise n’est pas décidée.

## Source, dépendances et limites

- Inventaire « lots-restants-2026-12-04.md » communiqué par Roch et plan d’exécution intégral du 4 décembre 2026. Retrouver le point de décision et la maquette exacts du lot dans le fil de la famille. Ne pas attribuer une fonction à ce numéro sans cette preuve.
- Vérifier l’état de F23.6 et n’en faire un prérequis bloquant que si le contrat ou la recette le nécessite.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.
- Ne rien ouvrir ni déclencher avant le signal propre à ce lot.

## Preuve de sortie

Reprendre après validation de sa source et de sa place dans la file, sans dupliquer les lots 4 à 6.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
