# F17.0 · Audit du socle F17

État : Socle à confirmer : ne pas compter livré ou à refaire sans preuve. Vague : V1, avant les lots qui en dépendent. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Démontrer par PR, code et recette si le socle 0 est déjà livré : commandes, entrées et résultat prévu. La #653 prouve l’étude solaire, pas à elle seule le socle 0.

## Source, dépendances et limites

- Inventaire « lots-restants-2026-12-04.md » communiqué par Roch et plan d’exécution intégral du 4 décembre 2026. Retrouver le point de décision et la maquette exacts du lot dans le fil de la famille. Ne pas attribuer une fonction à ce numéro sans cette preuve.
- Vérifier l’état de F17.R et n’en faire un prérequis bloquant que si le contrat ou la recette le nécessite.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Si les preuves concordent, clôturer sans changement produit ; sinon identifier la seule capacité manquante avant d’écrire le code.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
