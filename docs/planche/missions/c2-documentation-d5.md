# C2.D5 · Planche liée au modèle

État : Hors main selon l’inventaire ; vérifier le détail source. Vague : V1. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Couvrir les dix entrées de D5 : cartouche rempli, tableau lié, vue périmée signalée, mesure publiée, planche de présentation, dessin 2D hors modèle, détails types, jeu automatique, 3D/plan/coupe côte à côte et guide de première planche.

## Source, dépendances et limites

- [Spécification C2, volet documentation](https://github.com/RachEma-ux/Fadi/blob/7fbeee2944bc902fd4ff8cd006be9f5ce93215cf/analyses/specifications/C2%20Note%201.md).
- Préserver D1–D4 et notamment #618. Aucun changement au volet présentation terminé.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Le premier sous-lot relie un détail à une feuille et teste mutation du modèle, déplacement de fenêtre, rechargement, Undo et export sans déplacer les symboles papier existants. Suivre chaque autre entrée séparément.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
