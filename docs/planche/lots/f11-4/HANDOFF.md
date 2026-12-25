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
| Mur (dessiné, `IfcWall`) | Une face, à l'axe du mur, baies déduites (voir « Surface d'un mur ») |
| Une couche seule d'un mur | Non évaluée : surface de mur non qualifiée |
| Autre (poteau, escalier, volume) | Non évaluée : aucune surface définie |

Une dalle importée n'est évaluée que si l'import atteste que son corps et tous ses vides sont lus (`donnees.ifc.vides = "lus"` sur sa définition, `VIDES_IFC_LUS`). Un vide non percé, ou une Planche importée avant cette attestation, laisse la surface « non évaluée » : réimporter le fichier la rétablit.

P. 118 du dépôt, dessin d'origine puis export et réimport (`planche-surfaces-p118.test.ts`) :

| Classe | Objets | Dessin d'origine | Après réimport | Écart | Toutes les faces |
| --- | --- | --- | --- | --- | --- |
| Dalles | 6 | 3 552,999 m² | 3 552,999 m² | 0 | 8 942,32 m² avec la toiture |
| Toiture et acrotère (`IfcSlab` après export) | 2 | 689,295 m² | 689,295 m² | 0 | (compris ci-dessus) |
| Portes | 84 | 216,540 m² | 216,540 m² | 0 | 455,51 m² |
| Fenêtres | 127 | 1 136,968 m² | 1 136,968 m² | 0 | 2 319,53 m² |
| Murs | 220 | 3 569,297 m² | 3 569,297 m² | 0 | 10 843,20 m² |
| Poteaux | 120 | non évaluée | non évaluée | | 583,80 m² |
| Escaliers | 27 | non évaluée | non évaluée | | 763,35 m² |
| Divers | 835 | non évaluée | non évaluée | | 2 514,19 m² |

La somme reste lisible sous le nom « Surface de toutes les faces », jamais reliée à un prix. Les estimatifs enregistrés gardent leurs chiffres ; sans `regleSurface`, un estimatif qui a des m² signale que la règle a changé. La publication du métré classé reste fermée. Un panneau bois F08 porte désormais le motif « aucune surface définie ».

### Relecture du 22 décembre, corrections

- Deux corps d'une dalle importée qui se recouvrent, ou le même corps écrit deux fois : surface « non évaluée », motif « des corps de l'objet se recouvrent ». La preuve est faite face contre face sur le dessus (`facesDisjointes`) ; des corps jointifs ou séparés restent mesurés. Même règle pour les faces d'un objet plan.
- Toiture en pente : sa forme se juge sans sa position (`formeToitureConservee`). Déplacée, tournée, en miroir, rangée dans un groupe ou copiée, elle garde sa surface ; agrandie ou modifiée à la main, elle ne l'a plus.
- Dalle ou toiture importée en pente, à ressaut ou à plusieurs niveaux : son propre motif, sans dire qu'elle a été modifiée. Copie dont l'original a été refait : le motif le dit.
- Comparaison des coûts depuis un estimatif d'avant la règle : « L'estimatif suit une règle de surface antérieure », à la place de « couverture non comparable ».

**Limites connues.**

- Acrotère de P. 118 : le fichier l'écrit `IfcSlab` de type `ROOF`, comme la toiture. Seul son nom le distingue, et un nom ne prouve rien : son dessus (16,295 m²) compte donc parmi les dalles et toitures (673,000 m² pour la toiture seule). Pour le chiffrer à part, lui donner sa propre catégorie dans le classement.
- Menuiserie dessinée dans la Planche : 1,25 m² au dessin, « non évaluée » après export et réimport, parce que la Planche l'écrit en `IfcBuildingElementProxy`. L'égalité des portes et fenêtres de P. 118 vient de l'export de l'Atelier.

### Surface d'un mur (22 décembre)

- **Définition**, écrite près du chiffre : une face, à l'axe du mur, baies déduites. C'est le volume net divisé par l'épaisseur, soit la moyenne des deux grandes faces ; un raccord d'angle ou en T ne compte aucune partie deux fois (`surface-mur.ts`).
- **Murs qui se recouvrent** (`recouvrement-murs.ts`) : la matière commune à deux murs mesurés, dessinés ou reçus, est calculée sur leurs corps. Trois cas :
  - *coin d'équerre*, pas plus long que l'épaisseur de l'autre mur : il est compté une seule fois. Si les deux murs s'arrêtent au coin, chacun en porte la moitié, comme deux murs coupés à 45° ; en T, le montant s'arrête au mur qu'il rejoint. L'avis donne le nombre de murs et les m² retirés, au métré, dans son CSV et dans l'estimatif (`mursCoins`) ;
  - *autre recouvrement jusqu'à 3 %* de la surface du mur (`RECOUVREMENT_ADMIS`, écrit à l'écran) : surface gardée, avis avec le nombre de murs et les m² comptés deux fois (`mursRecouverts`) ;
  - *au-delà* (croix, murs l'un sur l'autre, fichier reçu deux fois, mur entièrement couvert) : « Non évalué ».
  `Fadi_Mur.SurfaceNette` déclare le mur seul, coins compris (`surfaceSeule`) : la relecture ne retire le coin qu'une fois. P. 118 bis : 38 murs, 2,54 m² de coins retirés, 3 629,52 m² pour 221 murs, au dessin comme après export et réimport.
- **Tracé du mur** : la face mesurée est celle qui suit le tracé, jamais la plus grande (un trumeau de 0,3 m de long et 0,5 m d'épaisseur fait 0,9 m² sur 3 m de haut, pas 1,5). Le tracé vient du dessin, ou de la représentation « Axis » du fichier. Sans tracé, la longueur est déduite de la forme si elle vaut au moins 3 fois l'épaisseur (`LONGUEUR_SANS_TRACE`, choix de Fadi écrit à l'écran), avec un avis et le nombre de murs au métré, dans les CSV et l'estimatif ; en dessous, « Non évalué ». Nos exports IFC écrivent le tracé de chaque mur mesuré, sauf s'il a été déduit. Un tracé dont la longueur ressemble plus à l'épaisseur du corps qu'à sa longueur est posé en travers : « Non évalué », motif `trace-contredite`.
- **Faces d'un même plan** (`rangerFace`) : des sommets arrondis font tourner la normale d'une petite face ; ce sont donc les sommets qui sont comparés à un plan commun, à la `Precision` déclarée par le fichier (la plus fine de ses contextes ; 10 µm s'il n'en déclare pas), jamais plus loin. Des pans qui s'écartent davantage restent distincts et le mur « Non évalué ». L'ancien fichier IFC de P. 118 bis donne ainsi ses 221 murs, 3 629,52 m², sans être réexporté.
- **Recouvrement d'une partie des murs** : l'avis donne la surface commune entière, même si l'autre mur n'est pas dans la sélection ou le poste (`hors`), et dit alors qu'elle compte deux fois si l'autre est aussi compté.
- **Verticalité** : prouvée sur les faces reçues, à 1 mm par mètre près. Dès que des faces penchées pèsent face aux deux grandes, le motif est « Mur incliné » ; un pignon, une hauteur variable ou un dessus en pente restent mesurés.
- **Ouvertures qui se chevauchent** dans un fichier : leur réunion est une seule baie, comparée au seuil et déduite une fois.
- **Seuil des baies** : saisie du métreur, vide au départ ; Fadi n'en propose aucun. Une baie strictement plus petite que le seuil n'est pas déduite. Il est gardé avec le dessin (`annotations.classementMetre.seuilBaies`), avec l'estimatif (`seuilBaies`, colonne `seuil_baies_m2`) et repris dans le CSV du métré classé. Un estimatif enregistré garde ses chiffres ; il dit son seuil et celui de la Planche quand ils diffèrent.
- **Côté** : extérieur ou intérieur seulement si `Pset_WallCommon.IsExternal` le dit ; sinon « Non précisé dans le modèle ».
- **Non évalué**, avec la raison et le nombre de murs : mur étiré ou modifié à la main, courbe, incliné ou à plusieurs pans reçu d'un autre logiciel, ouverture IFC non percée ou import antérieur, corps qui se recouvrent, murs qui se recouvrent au-delà de 3 %.
- **IFC** : l'export écrit `Fadi_Mur` (surface et volume nets, surfaces des baies) ; à la relecture, ces valeurs ne servent que si le volume et les faces relus les confirment. Une Planche importée avant ce lot est à réimporter.
- `REGLE_SURFACE` vaut 3. P. 118 (`planche-murs-p118.test.ts`) : 211 baies dans les murs (1 353,51 m²) ; avec un seuil de 2 m², 12 baies (21,42 m²) ne sont plus déduites.
- L'acrotère de P. 118 est écrit `IfcSlab` `ROOF` comme la toiture (16,295 m²) ; seul son nom le distingue.
