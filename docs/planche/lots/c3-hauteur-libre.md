# Cas 4, lot C3, étape 5a : hauteur libre la plus basse d'un local

Avant, la hauteur libre était une soustraction au centre du local : une poutre ou une gaine ailleurs dans la pièce ne
comptait pas, et le contrôle pouvait dire « Satisfait » à tort.

## Règle

- La hauteur est lue sur toute la surface du local, du sol fini à la première face au-dessus : dalle, faux plafond saisi,
  poutre, gaine, plafond dessiné, rampant. Un objet masqué dans la vue existe et compte. Une variante inactive et un objet
  « à démolir » ne comptent pas.
- Un conduit de fluide est lu à sa section, son altitude et sa pente saisies. S'il en manque une et qu'il passe au-dessus du
  local, la hauteur est « non évaluée ».
- Le mobilier, les appareils sanitaires et ménagers, les garde-corps et les portes ne comptent pas, posés ou suspendus, s'ils
  portent leur classe IFC.
- Le dessous d'un mur posé au sol, tout entier dans l'épaisseur de ce mur et en bordure du local, est un passage de porte ou
  une baie : il ne compte pas. Un linteau ou une poutre à l'intérieur du local compte toujours.
- Le dessus et le dessous d'un objet fermé se prouvent par sa géométrie, jamais par le sens de ses faces.
- « Non évalué », avec son motif : contour ouvert, local sans niveau, sol fini ou faux plafond non saisi, aucune dalle
  rattachée au niveau du dessus, faux plafond sans dalle, rien au-dessus de tout ou partie du local, objet posé au sol sans
  classe et plus bas que le reste, objet suspendu de nature non précisée (sans classe, ou « IfcBuildingElementProxy »), escalier
  posé dans le local, sol dessiné plus haut que le sol fini saisi, fichier externe lié, face illisible.
- Hauteur sous plafond et volume : le contrôle n'est plus « Satisfait » si la hauteur n'a été lue qu'au centre, ou si un
  obstacle passe sous la valeur demandée.
- Aucun seuil n'est fourni. Rien n'est corrigé dans le dessin.

## Calcul

Chaque hauteur est calculée à la demande, une fois par dessin et par local, par tranches entre deux images : saisir un critère
n'en relance aucune, et l'export IFC, le chiffrage ou les étages éclatés n'en paient pas le prix. Sur un bâtiment de 48 locaux,
le relevé complet prend environ 0,7 s, un local au plus 0,1 s.

## Limites

- Un appareil électrique est un point sans volume : il n'est pas lu.
- Un conduit de fluide sans altitude saisie peut appartenir à n'importe quel étage : tous les locaux qu'il croise en plan sont
  « non évalués ». Un piquage ou un équipement de fluide n'a pas de volume : il n'est pas lu.
- Ce qui n'entre dans le local que d'un millimètre est tenu pour un jeu de dessin contre une paroi.

## Preuves

`packages/sandbox-planche-model/src/hauteur-libre.ts` et ses essais ; recette `apps/web/e2e/planche-c3-programme.mjs`
(cinq locaux : poutre, gaine, table sans classe, rampant, local sans dalle), 1280 px et 390 px, français et anglais.
