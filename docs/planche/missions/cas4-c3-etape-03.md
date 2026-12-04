# Cas 4 · C3.3 · Noyau ou hôte : étape C3.3

État : Hors main selon l’inventaire ; vérifier le détail source. Vague : V1. Cette branche contient la mission de préparation, pas une fonctionnalité livrée.

## Travail à faire

Terminer uniquement l’étape C3.3 du Cas 4. Identifier la capacité native, le contrat hôte/SDK, le ou les lots R consommateurs et la décision d’origine. Ne pas intégrer le Cas 3 du protocole, C2 présentation ni le moteur partagé.

## Source, dépendances et limites

- [Suivi Cas 4](https://github.com/RachEma-ux/Fadi/issues/526).
- Vérifier l’état de Cas 4 · C3.2 et n’en faire un prérequis bloquant que si le contrat ou la recette le nécessite.
- Périmètre Planche seulement ; préserver les fonctions déjà livrées. Ne pas modifier la production.

## Preuve de sortie

Cartographier les capacités natives attendues par chaque lot R, puis coder C3.2 à C3.8 et le C5 entier en incréments indépendants autant que possible. Ne pas confondre C3 du Cas 4 avec le cas 3 du protocole des extensions, ni avec le moteur 3D partagé #558.

Associer chaque changement à sa source. Lorsque le lot est déclenché : ajouter un contrôle positif et un refus motivé, vérifier la recette utilisateur et les régressions pertinentes, noter le SHA exact. Repartir du vrai main avant l’ouverture de la PR, vérifier les conflits et la capacité CI ; conclure seulement après fusion, publication en préprod et recette.

Base de préparation au 4 décembre 2026 : 861215d74d5d5372add24f358b31403a92f22281.
