# Reprise du métré classé de Planche — F11.4-R6

Le 20 décembre 2026, sur R5 `d4f81091`, le [renvoi R6](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7894389078) et son [complément](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7894405879) maintiennent la publication fermée. Le serveur refuse la publication classée avec HTTP 409 et le motif `publication_classee_desactivee`.

R6 détache l’annotation d’une dalle dont l’occurrence disparaît, même si son ID est ensuite réutilisé. Le noyau enregistre la création des groupes vides et des groupes issus de faces. Un chemin temporairement absent redevient classé au retour si tous ses identifiants sont restés vivants. Les groupes historiques sans preuve restent non évalués selon le [bilan R5](../f11-4-r5-bilan.md).

## Trois limites connues à corriger avant toute réouverture

1. **Anciens deltas.** Si les deltas de suppression et de réutilisation d’ID ne contiennent aucune invalidation, leur rejeu fidèle peut réactiver le mur et son classement. R6 ne réécrit pas ces historiques.
2. **Collage d’un mur après annulation.** Copier le mur, annuler sa création, poser une dalle qui réutilise la définition, puis coller peut introduire la dalle à la place du mur.
3. **Couche éclatée puis recréée.** Éclater une couche en six faces puis les regrouper détruit la filiation. Le groupe recréé redevient chiffrable, environ 213 CHF sur le témoin de C.

Les trois tests « limite connue » décrivent les défauts actuels. Leur réussite ne valide pas l’activation. Après correction, remplacer chaque constat par une attente de non-régression et confier la contre-revue à C avant décision du coordinateur.

## Vérifier la reprise

Depuis `packages/sandbox-planche-model`, exécuter `npm test -- metre-classe-r6`. Les six autres cas couvrent la règle de dalle avec et sans recyclage, les trois modes de création d’un plateau et le retour d’un ancêtre ou d’un plateau au même chemin. Vérifier la relecture et le delta pour chaque cas.
