# Cas 4, lot C3, étape 5a : hauteur libre la plus basse d'un local

Avant, la hauteur libre était une soustraction au centre du local : une poutre ou une gaine ailleurs dans la pièce ne
comptait pas, et le contrôle pouvait dire « Satisfait » à tort.

## Règle

- La hauteur est lue sur toute la surface du local, du sol fini à la première face au-dessus : dalle, faux plafond saisi,
  poutre, gaine, plafond dessiné, rampant. Un objet masqué dans la vue existe et compte. Une variante inactive et un objet
  « à démolir » ne comptent pas.
- Un conduit de fluide est lu à sa section, son altitude et sa pente saisies. S'il en manque une et qu'il passe au-dessus du
  local, la hauteur est « non évaluée ».
- Le mobilier, les appareils sanitaires et ménagers, les garde-corps et les portes posés au sol ne comptent pas, s'ils
  portent leur classe IFC. Suspendus, ils comptent.
- « Non évalué », avec son motif : contour ouvert, local sans niveau, sol fini ou faux plafond non saisi, aucune dalle
  rattachée au niveau du dessus, faux plafond sans dalle, rien au-dessus de tout ou partie du local, objet posé au sol sans
  classe et plus bas que le reste, sol dessiné plus haut que le sol fini saisi, fichier externe lié, face illisible.
- Hauteur sous plafond et volume : le contrôle n'est plus « Satisfait » si la hauteur n'a été lue qu'au centre, ou si un
  obstacle passe sous la valeur demandée.
- Aucun seuil n'est fourni. Rien n'est corrigé dans le dessin.

## Limites

- Un appareil électrique est un point sans volume : il n'est pas lu.
- Un conduit de fluide sans altitude saisie peut appartenir à n'importe quel étage : tous les locaux qu'il croise en plan sont
  « non évalués ». Un piquage ou un équipement de fluide n'a pas de volume : il n'est pas lu.
- Un recouvrement plus mince qu'un millimètre est tenu pour un jeu de dessin contre une paroi.

## Preuves

`packages/sandbox-planche-model/src/hauteur-libre.ts` et ses essais ; recette `apps/web/e2e/planche-c3-programme.mjs`
(cinq locaux : poutre, gaine, table sans classe, rampant, local sans dalle), 1280 px et 390 px, français et anglais.
