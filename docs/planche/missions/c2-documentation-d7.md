# C2.D7 · Permis et plans thématiques

État : Hors main selon l’inventaire ; vérifier le détail source. Vague : V3. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Composer PC2/PC3/PC5, modificatif, cloisonnement/revêtements, réservations, métré coloré, site et ensoleillement selon la maquette D7.

## Source, dépendances et limites

- [Spécification C2, volet documentation](https://github.com/RachEma-ux/Fadi/blob/7fbeee2944bc902fd4ff8cd006be9f5ce93215cf/analyses/specifications/C2%20Note%201.md).
- D5/D6 et les sorties F10/F09/F11/F17 que chaque plan thématique consomme, à confirmer par sa maquette.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Utiliser les vues et modèles déjà vérifiés, sans recréer leurs données. Vérifier chaque gabarit sur une feuille et dans le fichier produit.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
