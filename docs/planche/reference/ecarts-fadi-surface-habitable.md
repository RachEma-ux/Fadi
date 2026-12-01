# Surface habitable (suite du cas 3, n° 4, D9-F15e-002) : écarts déclarés

L'extension Surfaces réglementaires reçoit un onglet « Surface habitable », d'après les maquettes 4a et 4b validées par le maître d'ouvrage le 28.11.2026 à 23 h 19 (`analyses/catalogue-extensions/cas-3/suite/`). Commande : Ctrl+Maj+Espace, Maj+B, Maj+H. Protocole 1.9 (`locaux.lire`).

Ce qui est livré :
- **Rattachement (4b).** Chaque local du panneau Locaux se rattache à un logement nommé (« Nouveau logement »), avec une case Annexe. Le rattachement est gardé dans la Planche, dans les données du projet de l'extension. Chaque modification fait un pas d'annulation.
- **Calcul (4a).** Pour chaque local, l'onglet donne le sol, les déductions, la partie sous le seuil et la SHAB, puis le total du logement, les annexes exclues, le volume habitable et l'écart au programme.
- **Export.** Le tableau s'exporte en CSV, avec les exclusions local par local.

Règle (table `fadi-regles-surfaces/1`, entrée `shab`) : `seuilHauteur`, `hauteurCoupe`, `deductions` (balises du dessin et motif), `annexes` (genre et motif) et `source`. Fadi ne fournit aucune valeur. Sans règle, le sol est mesuré, et les déductions, la partie sous le seuil et la SHAB sont « non évaluée ».

Écarts à la maquette ou précisions :
1. **Commandes existantes.** La maquette 4a montre « Surfaces de plancher par niveau » sous la lettre S de Maj+B. Cette lettre est déjà prise par « Saillies » (Coordination structure). Les cinq commandes existantes gardent donc leur raccourci, et seule la commande nouvelle est rangée dans Maj+B.
2. **Titre de colonne.** Le titre est « Logement · local » et non « Logement A · local », car un projet peut avoir plusieurs logements. Les totaux de chaque logement suivent ses locaux.
3. **Passage d'une vue à l'autre.** La maquette ne montre pas comment on passe du calcul au rattachement. Toucher une ligne du calcul ouvre le rattachement, et toucher l'onglet Surface habitable revient au calcul. Sans aucun logement, l'onglet s'ouvre directement sur le rattachement. Aucun bouton n'est ajouté.
4. **Partie sous le seuil.** Elle est lue sur la bande « sous la ligne » tracée par l'extension Toitures (cas 1). Cette bande est reconnue par le nom de son groupe, en français ou en anglais, et retenue seulement si sa hauteur est égale au seuil de la règle. Elle est découpée dans le contour du local, au même niveau.
   - Si aucune bande ne touche le local, sa hauteur décide : en dessous du seuil, tout le local est sous le seuil ; au-dessus, la partie vaut 0.
   - Si la hauteur du local est inconnue, la partie est « non évaluée ».
5. **Déductions.** On coupe les volumes des balises citées à la hauteur de coupe de la règle, au-dessus du sol du local, et on garde la partie située dans son contour. Une partie à la fois déduite et sous le seuil n'est comptée qu'une fois.
6. **Volume habitable.** C'est la somme, sur chaque local, de sa SHAB multipliée par sa hauteur. Il n'est calculé que si chaque local du logement a une hauteur connue et aucune partie sous le seuil. Sinon il est « non évalué », car la hauteur sous rampants n'est pas mesurée.
7. **Écart au programme.** Il est calculé contre la ligne du programme (CSV « nom ; surface », onglet Programme) qui porte le nom du logement. Sans cette ligne, il est « non évalué ».
8. **Annexes.** Une annexe cochée est toujours exclue. Elle est dite « annexe listée » si son nom ou son usage contient un genre d'annexe de la règle. Sinon elle est dite « annexe non listée par le jeu de règles ».
9. **Présentation.** La phrase sur la ligne de hauteur s'affiche dans l'encart gris des autres onglets, et non en texte simple comme sur la maquette.

## Revue de #560 (Codex, 28.11.2026)

10. Un objet balisé à déduire qui n'est pas un volume fermé ne se coupe pas. Les déductions de chaque local coupé à cette
    hauteur restent alors « non évaluées », jamais comptées à zéro. Le résultat « Objets non comptés » le signale, et
    l'export l'indique en motif. La position d'un objet non fermé n'est pas évaluée : tous les locaux coupés à cette
    hauteur sont touchés.
11. Tant qu'aucun local n'est rattaché à un logement, le rattachement reste ouvert, car le calcul serait vide.
12. Logements et rattachements sont rangés chacun en une valeur de 4 000 caractères au plus (borne du protocole). Une
    liste qui la dépasserait est refusée avec son motif, et rien n'est écrit.
