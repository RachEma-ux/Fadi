# C3.4 — Plan des surfaces posé sur une feuille

Panneau Surfaces, onglet Plan : niveau, échelle de la série, feuille existante ou nouvelle, puis pose en un pas.

- La vue posée (nature « plan-surfaces ») ne garde que le niveau. Zones, étiquettes, légende et totaux sont relus du dessin et des
  règles saisies à chaque composition : un local agrandi ou une règle retirée change la feuille.
- Une hachure par catégorie, la même à tous les niveaux ; un local de deux catégories porte les deux. Les hachures sont des
  constantes de dessin, 24 au plus ; au-delà, la pose est refusée.
- L'étiquette (numéro, nom, surface) est découpée dans la hachure. Si elle ne tient pas, il reste le numéro, au besoin à côté.
- Un local sans règle saisie est dessiné sans hachure et compté à part. Une catégorie dont une part n'est pas mesurable est « non
  évaluée ». Une part partielle hachure tout le local et la légende dit son pourcentage : son emplacement n'est pas saisi.
- Un local supprimé dont la règle reste rend sa catégorie « non évaluée » à chaque niveau, et la légende dit « local supprimé ».
- Un local compté dans plusieurs catégories figure dans chaque total. Une phrase le dit sous la légende et sous le tableau : ces
  totaux ne s'additionnent pas.
- L'aire des contours dessinés est comparée aux surfaces du tableau (0,005 m² près) ; un écart est signalé.
- Nouvelle feuille : paysage, premier format A3 à A0 où le plan tient. Feuille existante : première place libre, sans toucher aux
  autres vues. Aucun refus ne modifie le dessin. Un niveau supprimé rend la vue « périmée ».
- SVG et PDF : la feuille elle-même, à l'échelle ; le PDF est relu avant d'être remis.

Limite : trémies et parties basses n'ont pas de catégorie propre dans les règles saisies ; elles ne sont pas hachurées à part.

Preuves : `packages/sandbox-planche-model/src/plan-surfaces.test.ts`, recette `apps/web/e2e/planche-c3-surfaces.mjs`.
