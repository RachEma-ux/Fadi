# Reprise du métré classé de Planche — F11.4-R6

Le 20 décembre 2026, sur R5 `d4f81091`, le [renvoi R6](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7894389078) et son [complément](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7894405879) maintiennent la publication fermée. Le serveur refuse la publication classée avec HTTP 409 et le motif `publication_classee_desactivee`.

R6 détache l’annotation d’une dalle dont l’occurrence disparaît, même si son ID est ensuite réutilisé. Le noyau enregistre la création des groupes vides et des groupes issus de faces. Un chemin temporairement absent redevient classé au retour si tous ses identifiants sont restés vivants. Les groupes historiques sans preuve restent non évalués selon le [bilan R5](../f11-4-r5-bilan.md).

## Trois limites connues à corriger avant toute réouverture

1. **Anciens deltas.** Si les deltas de suppression et de réutilisation d’ID ne contiennent aucune invalidation, leur rejeu fidèle peut réactiver le mur et son classement. R6 ne réécrit pas ces historiques.
2. **Collage d’un mur après annulation.** Copier le mur, annuler sa création, poser une dalle qui réutilise la définition, puis coller peut introduire la dalle à la place du mur.
3. **Couche éclatée puis recréée. Fermée le 22 décembre 2026** par les surfaces par définition (section ci-dessous) : une couche a une épaisseur, donc aucune surface définie. Constat d'origine : éclater une couche en six faces puis les regrouper détruit la filiation. Le groupe recréé redevient chiffrable, environ 213 CHF sur le témoin de C.

Les trois tests « limite connue » décrivent les défauts actuels. Leur réussite ne valide pas l’activation. Après correction, remplacer chaque constat par une attente de non-régression et confier la contre-revue à C avant décision du coordinateur.

## Vérifier la reprise

Depuis `packages/sandbox-planche-model`, exécuter `npm test -- metre-classe-r6`. Les six autres cas couvrent la règle de dalle avec et sans recyclage, les trois modes de création d’un plateau et le retour d’un ancêtre ou d’un plateau au même chemin. Vérifier la relecture et le delta pour chaque cas.

## R7 — Toiture supprimée et limite connue F08

Sur la base R6 `6ed01fa7`, le [renvoi R7](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7894860983) étend aux toitures la rupture du lien d’occurrence déjà traitée pour les murs et les dalles. Un rangement puis un retour sans suppression conserve le genre. Après suppression, un plateau neuf qui reprend le même ID ne doit plus être proposé par la règle de genre toiture. Le test `metre-classe-r7.test.ts` compare les deux modes d’allocation et vérifie la relecture et les deltas.

**Limite connue — panneau bois F08.** Un panneau neuf créé par l’outil bois conserve ses données de panneau mais ne porte pas de preuve de provenance pour le métré classé. Sa surface reste non évaluée avec le motif « provenance non prouvée ». Aucun montant ne doit être déduit de ses dimensions. Le témoin « limite connue » consigne ce comportement conforme à l’arbitrage, sans ajouter d’attestation. Les trois limites de R6 restent ouvertes et la publication reste fermée.

## R8 — Huit genres du métré

Le même critère de rupture vaut pour le mur, la dalle, la toiture, l’escalier droit, l’escalier V2, le garde-corps, la rampe et la menuiserie générée. L’annotation d’un escalier V2 est retirée, parce que son format refuse un identifiant vide. Remise [R8](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895279149), [contre-revue favorable](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895370374), témoins dans `metre-classe-r8.test.ts`. La publication reste fermée.

## Surfaces par définition (22 décembre 2026)

Une quantité en m² n'est plus la somme des faces. Chaque objet, natif ou importé, donne la surface de sa classe par une seule fonction, `lecteurSurfaces` (`surface-definition.ts`) :

| Objet | Surface |
| --- | --- |
| Dalle (native, `IfcSlab`) | Dessus net des trémies |
| Toiture (native, `IfcRoof`) | Même fonction pour une plaque ; rampante pour une toiture native |
| Porte, fenêtre | Baie, largeur × hauteur |
| Objet plan | Sa surface, avec provenance prouvée |
| Mur | Non évaluée : surface de mur non qualifiée |
| Autre (poteau, escalier, volume) | Non évaluée : aucune surface définie |

Une dalle importée reste « non évaluée » tant que l'import n'a pas écrit `donnees.ifc.vides = "lus"` (`VIDES_IFC_LUS`) : l'import actuel peut boucher ses trémies sans le dire. La branche LOD-V, qui perce ou annonce les vides, doit écrire cette attestation quand tous les vides déclarés pour l'objet ont été percés.

La somme reste lisible sous le nom « Surface de toutes les faces », jamais reliée à un prix. Les estimatifs enregistrés gardent leurs chiffres ; sans `regleSurface`, un estimatif qui a des m² signale que la règle a changé. La publication du métré classé reste fermée. Un panneau bois F08 porte désormais le motif « aucune surface définie ».
