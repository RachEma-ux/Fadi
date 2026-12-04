# F07.8b · Éléments d’architecture : lot 8b

État : Hors main selon l’inventaire ; vérifier le détail source. Vague : V2. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Implémenter le lot 8b de Éléments d’architecture. Comparer la maquette avec le code déjà fusionné ; ne développer que les fonctionnalités manquantes affectées explicitement à ce numéro. Le fichier d’inventaire signale le numéro, pas les détails fonctionnels : compléter la fiche avec la source avant le premier changement produit.

## Source, dépendances et limites

- Inventaire « lots-restants-2026-12-04.md » communiqué par Roch et plan d’exécution intégral du 4 décembre 2026. Retrouver le point de décision et la maquette exacts du lot dans le fil de la famille. Ne pas attribuer une fonction à ce numéro sans cette preuve.
- Vérifier l’état de F07.8a et n’en faire un prérequis bloquant que si le contrat ou la recette le nécessite.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Clore le lot 4 Escaliers en cours. Dans chaque autre lot, valider la maquette de l’objet avant de le coder ; utiliser le SDK et les objets natifs, vérifier pose, réouverture, identité, édition et contrôle des données. 8a et 8b restent deux entrées.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
