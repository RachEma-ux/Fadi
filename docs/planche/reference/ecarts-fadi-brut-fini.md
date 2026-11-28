# Écarts — niveau brut et niveau fini (cas 4, lot C1, étape 1b)

Entrée : D4-F5-041 (niveau brut, niveau fini et hauteur libre par local). Maquette
`analyses/catalogue-extensions/cas-4/maquettes/c1-etape-1b-brut-fini.png` ; découpage 1a → 1b → 1c décidé le 28.11.2026.

## Livré

- Panneau Niveaux : colonne « Brut » (l'altitude du niveau, qui porte la structure), « Sol fini » saisi dans le tableau
  (`Niveau.solFini`, ≥ 0 et inférieur à la hauteur d'étage, un pas d'annulation), « Fini » = brut + sol fini et
  « Fini NGF » = fini + niveau de référence, calculés ; sans sol fini saisi : « non évalué ».
- Panneau Locaux : « Faux plafond » saisi au local (`Local.fauxPlafond`, ≥ 0, un pas) et « Hauteur libre » = brut du
  niveau au-dessus − épaisseur de la dalle − faux plafond − sol fini du niveau du local.
- Épaisseur de la dalle lue sur l'objet : groupe ou composant rattaché au niveau au-dessus, dont le dessus est à
  l'altitude brute de ce niveau (± 5 mm) et dont l'emprise couvre le centre du local ; épaisseur = hauteur de sa boîte.

## Écarts déclarés

- Une seule donnée absente (niveau du local, niveau au-dessus, dalle rattachée, faux plafond ou sol fini) rend la hauteur
  libre « non évaluée » ; rien n'est supposé. Un faux plafond saisi à 0,00 est une donnée.
- Aucune hauteur minimale n'est contrôlée.
- Les colonnes existantes (Coupe, Altitude NGF du brut, Objets ; HSP, Volume) sont conservées à côté des nouvelles :
  les tableaux défilent en largeur. La maquette ne montrait que les colonnes nouvelles.
- La maquette montrait les deux tableaux côte à côte et le titre « Locaux · RDC » : chaque tableau reste dans son
  panneau, et le tableau des locaux n'est pas filtré par étage.
