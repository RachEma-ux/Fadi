# Voie E · Q17 · Noyau d’ascenseur dans la Planche

Qualification documentaire de la cellule **Noyau d’ascenseur / P.118 / Planche** sur `bfc6179d32d2e3086953204191355e497897113b`, arbre `d464918270969053b75951c13ea866a7913700f6`. La ligne suit Espace / pièce dans la matrice. Le toit Q14, le niveau Q15 et les huit tables de F11.4-R8 ont leurs propres mandats. [Matrice LOD-0](../../docs/planche/analyses/LOD-0-MATRICE.md#noyau-dascenseur) · [Plan Q17](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7896380753) · [Visa](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7896432804) · [Tables R8](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895080933).

## Relevé des zones sources

Le corpus `p118-demo-v819` porte le blob Git `5dddff454cef4ff079aa4cc4c6c26c4a4da8e7c5` et le SHA-256 `590d8713f76528a63ef7e822047980332c1cce8d4974e2730be3dd740a4d6285`. Il contient **13 tracés fermés** `paths[role=core-zone]`. Le champ brut `height` vaut `0` pour chacun. Leur classe de source et leur hauteur brute ne documentent ni volume ni noyau d’ascenseur déclaré. [Corpus P.118](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/apps/api/src/data/examples/p118-native-model.json).

| Niveau source | Nombre | Identifiants des `core-zone` |
| --- | ---: | --- |
| Sous-sol technique | 2 | `EX118-ss-P-003`, `EX118-ss-V819-B-CORE` |
| RDC | 2 | `EX118-rdc-P-003`, `EX118-rdc-V819-B-CORE` |
| Mezzanine | 3 | `EX118-mezz-P-003`, `EX118-mezz-P-005`, `EX118-mezz-V819-B-CORE` |
| R+1 · Formation | 2 | `EX118-r1-P-003`, `EX118-r1-P-005` |
| R+2 · Bureaux | 2 | `EX118-r2-P-003`, `EX118-r2-P-005` |
| R+3 · Direction | 2 | `EX118-r3-P-003`, `EX118-r3-P-005` |

Le témoin `EX118-r1-P-003` et les tracés r2/r3 de même suffixe portent tous le libellé `Noyau A`, le même contour extérieur et les deux mêmes polygones de trous. Les ID de tracé et de trous appartiennent chacun à leur étage. Le contre-témoin `EX118-r1-P-005` porte `Noyau B`, un autre contour et aucun trou. Le relevé conserve chaque tracé et étage, sans regroupement vertical déduit du libellé ou de la géométrie. L’import natif Atelier donne 13 objets `zone` et zéro objet `noyau:ascenseur` pour ce jeu. [Import natif](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/atelier-model/src/import/natif.ts#L310-L322) · [Témoin P.118 de Q06](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/atelier-model/src/import/natif.test.ts#L163-L175).

## Lecture indépendante du STEP

`node --import=tsx apps/api/test-corpus/ifc/generer.ts "$Q17_OUT"` régénère le fichier IFC4X3_ADD2 sur la base visée. `p118.ifc` fait 3 496 950 octets, le SHA-256 `0cb6a4e8eecfb1f2fe80b2d148efa881b80778ddeabc2778825d57162d0629e2` est identique à celui du témoin Q16. IfcOpenShell 0.9.0 lit 13 `IfcZone`, dont chacun des GlobalId n’apparaît qu’une fois parmi 8 402 `IfcRoot`. Les comptes de `IfcElementAssembly`, `IfcTransportElement`, `IfcRelAssignsToGroup` et `IfcRelAssignsToProduct` sont nuls sur ce STEP. [Générateur](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/apps/api/test-corpus/ifc/generer.ts#L60-L82) · [Écriture IFC des zones](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/atelier-model/src/echanges/ifc.ts#L1167-L1173).

| Identifiant du corpus | Niveau source | Entité `IfcZone` | GlobalId |
| --- | --- | --- | --- |
| `EX118-r1-P-003` | R+1 · Formation | `#25704` | `1c8rUics4qs2iOekdufl21` |
| `EX118-r2-P-003` | R+2 · Bureaux | `#25706` | `3Wa2tj8z4dU6d1twYeu7lJ` |
| `EX118-r3-P-003` | R+3 · Direction | `#25708` | `0scz5YZd75T7zAyBErsn09` |
| `EX118-r1-P-005` | R+1 · Formation | `#25705` | `1a8rI6is5Qe2qOfWzKgHHL` |

L’attribution des 13 zones utilise la clé déterministe du générateur `guidIfc("corpus-P118|" + identifiant)`. Cette correspondance s’établit à partir du corpus et du code stock. Les entités `IfcZone` du fichier ne portent ni `Fadi_Identite/Identifiant`, ni relation inverse de rattachement, ni placement, ni représentation. Les étages de la table viennent du corpus natif. Quatre contre-épreuves rejouées couvrent trois motifs de refus. GlobalId attendu absent, GlobalId dupliqué et substitution par chacun des deux homonymes r2/r3. Dans les deux dernières copies, la vraie zone de R+1 reste présente et le candidat concurrent est refusé malgré son nom et sa forme. Les SHA-256 du rapport IFC et de l’inventaire sont respectivement `ca84a9c2f5adf3508ddca52f39047c9a9d3d20ded335ff22e746875f43ed339f` et `2c201b8f133347d5829b68a91593786059c49d8fbe5e4b1f4b722a323f6c3b4f`.

## Lecture, pose et réexport dans la Planche

Le STEP P.118 intégral est traité en mémoire. La lecture, la pose stock avec niveaux, la relecture JSON et la lecture du réexport IFC4X3_ADD2 comptent chacune 1 420 objets d’autres classes. La pose crée six niveaux. Aucun des 13 GlobalId de zone ne figure dans les objets lus, les éléments `sansForme`, les occurrences relues ou le réexport. Le lecteur stock n’admet pas `IfcZone` et aucun local natif n’est créé. Le JSON fait 8 632 119 octets. La preuve compare les états en mémoire, sans requête serveur sur l’intégral. SHA-256 du rapport `4a621b898f60e3a992004d47f94bead2cefd843b25ded209aed8760fc5268099`. [Classes lues](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/sandbox-planche-model/src/ifc-structure.ts#L109-L116) · [Pose IFC stock](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/sandbox-planche-model/src/ifc-structure.ts#L524-L579).

## Refus de l’extrait dans l’interface

L’extrait `zone-q17.ifc` (840 octets) contient le projet et ses unités et contexte, ainsi que la seule `IfcZone` du témoin R+1. IfcOpenShell 0.9.0 le valide sans erreur EXPRESS. SHA-256 `83d3fd183ba788f146d6f5dc5eff2ba9827b8e1c8a6e85a622c69f09d81c42da`.

Sur la page `/sandbox` du build Web `bfc6179d32d2-f49104352faa`, le même fichier est choisi dans le dialogue d’import IFC structuré en FR à 1 280 px et en EN à 390 px. Chromium 156 affiche « Aucun objet à la géométrie lisible dans ce fichier. » ou sa traduction. La commande Importer reste grisée. Le dessin témoin garde exactement son JSON, quatre occurrences et le pas 0. La fenêtre d’observation va de l’ouverture du sélecteur à au moins 1,5 s après le refus. Elle ne contient aucune requête, aucun archivage, aucune sauvegarde et aucun téléchargement. La session et les réponses de démarrage sont simulées dans un contexte éphémère. SHA-256 du rapport `33e442995d311f07e8d606832e5d19dc9b600c749f31237916997d742b872427`. [Garde avant archivage ou pose](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/apps/web/src/modules/sandbox/planche/Planche.tsx#L12137-L12166).

## Contrat du comparateur fictif Atelier

Le témoin déclaré de Q06 / LOD-6 garde son sens propre. L’export stock IFC4X3_ADD2 qualifie un noyau et sa trémie déclarée. IfcOpenShell relit un `IfcElementAssembly #103` de type `noyau:ascenseur`, sans corps, GlobalId `0dnk9wHsRGtQo8oWFG6i2i`. `IfcRelAssignsToProduct #120` nommé `Context` relie le noyau à la gaine-espace, au mur et à l’ouverture `#118`. La dalle hôte est référencée par `IfcRelVoidsElement #119`, lié à cette ouverture. [Contrat Q06](https://github.com/RachEma-ux/Fadi/pull/842) · [Contrat LOD-6](../../docs/planche/analyses/LOD-6-fiche.md) · [Témoin stock](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/atelier-model/src/echanges/ifc-noyau-ascenseur.test.ts#L9-L40).

Planche classe exactement ce noyau dans `sansForme`. Elle pose les deux maillages du mur et de la dalle et compte la gaine comme espace sans la poser. Après relecture JSON et réexport IFC4, les deux corps portent toujours leur GlobalId et leurs étages respectifs. Le noyau, la relation de contexte et l’ouverture liée à la dalle ne ressortent pas. Les deux profils de trou du corps de la dalle disparaissent aussi à la relecture. Le réexport du même comparateur sans déclaration est identique à l’octet. Ces constats appartiennent à ce dessin fictif. La lecture indépendante a pour SHA-256 `b3c1e62caa5ec41deb7127289bbdfd4e9189ab2110ac5ce2f8a05d0b6454483f`. [Lecture des profils](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/sandbox-planche-model/src/ifc-structure.ts#L307-L329).

Un contrôle synthétique séparé change uniquement la classe d’un produit maillé dans une copie IFC de recette. La Planche lit `IfcTransportElement` puis pose son maillage et conserve le GlobalId. Son classeur de sortie émet `IfcBuildingElementProxy`. L’opération atteste un parcours de maillage générique. [Classes du lecteur](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/sandbox-planche-model/src/ifc-structure.ts#L109-L116) · [Classement de sortie](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/sandbox-planche-model/src/ifc-structure.ts#L697-L715).


## État de la cellule

Le noyau natif Planche, son ancrage, les niveaux traversés, les membres, les dimensions et le volume de P.118 restent **non évalués**. Les `core-zone` documentent des tracés par étage. Leurs homologues de même géométrie ne constituent aucune preuve de continuité verticale. Le contrat BCF stock exclut `IfcZone` des produits liés et aucune vue Planche du noyau n’est liée à la même révision. La vue BCF reste **non évaluée**. [Écarts de la matrice](../../docs/planche/analyses/LOD-0-MATRICE.md) · [Contractualisation BCF](https://github.com/RachEma-ux/Fadi/blob/bfc6179d32d2e3086953204191355e497897113b/packages/atelier-model/src/echanges/ifc.ts#L1381-L1388).

## Validation et remise

| Travail | Dépendance | Effort | Critère de validation |
| --- | --- | --- | --- |
| Relevé des zones | Visa Q17 | S | Les 13 tracés gardent leurs ID et leurs niveaux dans le relevé. |
| Relecture IFC contradictoire | Relevé source | M | Classe, GUID et relations effectivement présentes, trois motifs de refus et comparateur Q06. |
| Lecture Planche et réexport | Relecture IFC | M | Compter les zones aux étapes de lecture, pose, relecture et réexport. Nommer le premier refus d’attribution. |
| Remise documentaire | Preuves précédentes | S | Mission, une cellule de matrice et une entrée backlog, cycle local puis contre-revue. |

Le build racine et son build API, le typecheck et les huit contrôles de continuité passent. Les 21 tests Atelier ciblés du comparateur passent, ainsi que les deux parcours Chromium sur l’extrait. Après interruption du premier cycle par un changement d’environnement, le rejeu intégral de `npm test` a exécuté **10 023 tests réussis**, sans échec exécuté. Trois cas étaient déjà marqués ignorés. Les 48 suites exigeant DB-3 sont refusées avant exécution par `TARGET_REQUIRED` hors CI attestée, avec code de sortie 1. [Archive de preuves](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7897061311).
