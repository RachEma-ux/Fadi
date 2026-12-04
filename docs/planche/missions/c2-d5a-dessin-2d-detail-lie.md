# C2 D5a : dessin 2D rattaché à un détail

État : proposition de maquette et recette à approuver, aucun changement produit. Ce premier incrément n’épuise pas les dix entrées de D5.

## Problème vérifié

- D3b sait extraire un détail depuis une fenêtre Coupe ou Plan d’étage, lui attribue une échelle et garde son lien à la fenêtre source. Son écart déclaré renvoie à D5 le dessin 2D posé sur ce détail.
- D4c expose déjà « Poser un symbole » (Maj+M, Maj+S), la bibliothèque du gabarit et le choix de taille en mm papier ou mètres réels. La recette existante vérifie le champ de fenêtre utilisé pour l’échelle. Cela ne veut pas dire que le symbole suit la fenêtre.
- Dans le rendu actuel, la position des traits du symbole est calculée autour des coordonnées papier sp.x/sp.y, pas du repère de la fenêtre. Il n’est donc pas possible d’annoter volontairement un détail avec un lien spatial durable sans distinguer les anciens symboles papier.

Sources : [D3b et D4c](https://github.com/RachEma-ux/Fadi/blob/861215d74d5d5372add24f358b31403a92f22281/docs/planche/reference/ecarts-fadi-feuilles-echelle.md#L241), [rendu du symbole](https://github.com/RachEma-ux/Fadi/blob/861215d74d5d5372add24f358b31403a92f22281/packages/sandbox-planche-model/src/feuilles.ts#L1720), [recette D4c](https://github.com/RachEma-ux/Fadi/blob/861215d74d5d5372add24f358b31403a92f22281/apps/web/e2e/planche-reperage-feuille.mjs#L229), [les dix entrées de D5](https://github.com/RachEma-ux/Fadi/blob/7fbeee2944bc902fd4ff8cd006be9f5ce93215cf/analyses/specifications/C2%20Note%201.md#L29). La maquette D5 validée n’a pas été trouvée dans l’arbre ; le croquis ci-dessous n’en est pas une copie et n’autorise pas de changement d’interface à lui seul.

## Tranche proposée

1. Dans Feuilles, garder l’entrée existante « Poser un symbole », sans ajouter de raccourci, de barre globale ni d’écran.
2. Garder « Sur la feuille » comme comportement par défaut sur tous les documents, même sur un détail. Proposition : offrir un second choix « Lié à ce détail » seulement si une fenêtre Détail valide est active.
3. Poser un symbole 2D existant du gabarit dans le repère de ce détail. Il doit suivre le déplacement de sa fenêtre. Le symbole papier ordinaire ne change pas. La pose et le déplacement ne doivent jamais modifier les faces, arêtes, occurrences ou géométries du modèle.
4. Garder le choix d’un symbole et sa taille papier/réelle. Hors de cette tranche : dessin libre complet, nouveaux gabarits d’agence, refonte de la barre, liaison automatique des anciens symboles, nouveaux formats d’export et tout le volet présentation.

Croquis de contrôle, à valider :

    Feuilles > fenêtre active « Détail A »
    Poser un symbole : [bibliothèque du gabarit] [taille]
    Ancrage : (●) Sur la feuille    (○) Lié à ce détail
    Cliquez dans l’aperçu ; Terminer ferme le mode existant.

## Contrat candidat et points d’arbitrage

- Préférer un ancrage facultatif de version additive, distinct du lien de taille existant : identifiant stable de la fenêtre et position dans le repère du détail. Un doc historique sans ancrage continue à rendre exactement les anciennes coordonnées papier et la même taille. Éviter une migration globale.
- Projection déjà utilisée par le détail : pour un point de vue `(u,v)` en mètres, `k = 1000 / échelle`, `x = w.x + (u - cadre.min.x) * k`, `y = w.y + (cadre.max.y - v) * k`. Employer le même repère et son inverse pour poser le symbole dans le cadre choisi, y compris si le dessin ne le remplit pas. À 1:5, un point à 0,10 m du bord gauche et à 0,05 m sous le bord haut donne (20 mm, 10 mm) depuis l’origine papier de la fenêtre. Le partage du calcul par l’aperçu, le PDF et le DXF de feuille ne suppose pas d’ajouter les symboles au DXF d’une vue isolée.
- Choisir explicitement le sort d’un lien si le détail/source est supprimé ou devient invalide. Recommandation : état orphelin honnête et hors export, avec retrait séparé ou règle existante confirmée. Ne jamais rattacher silencieusement à une autre fenêtre : l’identifiant numérique laissé libre peut être réattribué au prochain détail. Si l’orphelin est conservé, le marquer explicitement dans la même opération d’historique que la suppression ; un identifiant seul ne suffit pas. Undo doit rendre le lien initial. Ne pas modifier dans ce lot le calcul de taille des symboles historiques.
- Le mode « Lié » ne doit agir que sur le détail explicitement choisi, avec refus si la zone cliquée n’appartient pas à ce détail. Pas d’accrochage 3D promis sur une annotation de feuille.
- Fichiers à vérifier avant code : modèle pur Feuille/SymbolePose, lecture/validation de l’archive, projection de détail et génération de primitives ; raccord au panneau Feuilles existant et libellés FR/EN seulement après accord sur la maquette. Réutiliser les primitives actuelles en SVG/PDF/DXF lorsque ces formats émettent déjà les symboles.

## Recette d’acceptation avant implémentation

| Cas | Action | Attendu |
|---|---|---|
| D5a-01, témoin historique | Ouvrir une feuille existante puis déplacer sa fenêtre | L’ancien symbole papier garde sa position et son échelle d’avant, fichier historique lisible. |
| D5a-02, deux ancrages | Poser côte à côte deux symboles du même gabarit, papier et détail. Translater le détail de 30 mm à droite et 12 mm en bas | Le symbole lié se translate de 30/12 mm, le symbole papier de 0/0. Pas de déplacement du modèle. |
| D5a-03, échelle | À détail identique, passer de 1:5 à 1:10, symbole réel et symbole taille papier | Point lié reprojeté suivant le contrat approuvé, taille papier constante pour le mode papier, taille réelle convertie à la vraie échelle. |
| D5a-04, réouverture | Enregistrer, fermer, rouvrir et déplacer le même détail | Identifiant et ancrage conservés, aucun ajout de symbole. |
| D5a-05, historique | Annuler puis rétablir la pose et le déplacement | Un pas par geste ; l’Undo revient exactement à l’état antérieur du document et la géométrie 3D ne change pas. |
| D5a-06, refus et réutilisation d’identifiant | Tenter « Lié » hors détail. Annoter le dernier détail `v2`, supprimer `v2` ou sa source, recréer un autre `v2`, puis annuler la création et la suppression | Hors détail : refus sans écriture. Le détail de remplacement ne reçoit jamais l’ancien symbole, ni en aperçu ni à l’export de la feuille. L’annulation restaure le détail d’origine avec son symbole ; le témoin papier conserve le comportement D4c d’avant. |
| D5a-07, sorties | Comparer primitives, aperçu SVG et sortie PDF/DXF applicable | Les mêmes coordonnées et la même présence/absence sont projetées dans le format supporté ; pas d’amélioration revendiquée pour un format non testé. |

Recettes de non-régression : planche-coupes-details, planche-reperage-feuille et sorties de feuilles. Ajouter un cas modèle déterministe avec deux symboles et un cas navigateur de déplacement/réouverture, sur le même document témoin.

## Suite de D5

Garder des lignes distinctes pour cartouche rempli, tableau lié, vue périmée, mesure d’une feuille publiée, planche de présentation, dessin 2D hors modèle, détails types, jeu automatique, 3D/plan/coupe côte à côte et guide première planche. Cette fiche ne clôt que la préparation de la candidate « dessin 2D hors modèle » ; aucun des neuf autres points n’est considéré livré ni exclu.
