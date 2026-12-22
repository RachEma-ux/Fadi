# Cas 4, lot C3, étape 5a : hauteur libre la plus basse d'un local

Avant, la hauteur libre était une soustraction au centre du local : une poutre ou une gaine ailleurs dans la pièce ne
comptait pas, et le contrôle pouvait dire « Satisfait » à tort.

## Règle

- La hauteur est lue sur toute la surface du local, du sol fini à la première face au-dessus : dalle, faux plafond saisi,
  poutre, gaine, plafond dessiné, rampant. Un objet masqué dans la vue existe et compte. Une variante inactive et un objet
  « à démolir » ne comptent pas.
- Un conduit de fluide est lu à sa section, son altitude et sa pente saisies. S'il en manque une et qu'il passe au-dessus du
  local, la hauteur est « non évaluée ». De section inconnue, il compte aussi s'il longe le local à moins de 0,50 m. Chaque
  tronçon droit se lit à part : posé au sol, la hauteur se lit au-dessus de lui.
- Le mobilier, les appareils sanitaires et ménagers, les garde-corps et les portes ne comptent pas, posés ou suspendus, s'ils
  portent leur classe IFC.
- Le dessous d'un mur posé au sol, tout entier dans l'épaisseur de ce mur et en bordure du local, est un passage de porte ou
  une baie : il ne compte pas. L'épaisseur se lit sur ce que le mur pose au sol. Un linteau, une tablette plus profonde que son
  mur, un passage d'angle à l'intérieur du local comptent ; si les épaisseurs du mur ne tranchent pas, « non évalué ». Une
  fenêtre dans l'épaisseur du mur ne compte pas non plus.
- Le dessous d'un obstacle fait foi. Exception, l'obstacle bas, dont le dessus est à 0,50 m du sol au plus : la hauteur se lit
  au-dessus de lui, et l'écran le nomme. Ce 0,50 m est un réglage du projet, « choix de Fadi, à confirmer », jamais une norme.
- Le dessus et le dessous se prouvent par la géométrie, solide par solide, jamais par le sens des faces : une dalle et sa
  retombée dans un même objet importé se lisent comme deux objets.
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

- Ce que le dessin ne dit pas au-dessus du point lu rend la hauteur « non évaluée », jamais un chiffre : objet sans classe ou
  palier au-dessus d'un tuyau au sol, bloc plein posé au sol et plus haut que l'obstacle bas (seuls un mur, un poteau et une
  fenêtre occupent sûrement leur place), épaisseur de mur qui ne tranche pas, objets imbriqués trop profondément. La surface sous
  le critère n'est pas donnée non plus si un tel objet passe sous le seuil.
- Un appareil électrique est un point sans volume : il n'est pas lu.
- Un conduit de fluide sans altitude saisie peut appartenir à n'importe quel étage : tous les locaux qu'il croise en plan sont
  « non évalués ». Un piquage ou un équipement de fluide n'a pas de volume : il n'est pas lu.
- Ce qui n'entre dans le local que d'un millimètre est tenu pour un jeu de dessin contre une paroi.

## Preuves

`packages/sandbox-planche-model/src/hauteur-libre.ts` et ses essais ; recette `apps/web/e2e/planche-c3-programme.mjs`
(cinq locaux : poutre, gaine, table sans classe, rampant, local sans dalle), 1280 px et 390 px, français et anglais.
