# Écarts — étages répétés (cas 4, lot C1, étape 1c, première partie)

Entrée : D4-F5-117 (répéter un étage courant : étages liés, une modification passe aux étages liés en un pas
d'annulation, un objet modifié sur un étage lié devient une exception locale listée et réversible). Maquette
`analyses/catalogue-extensions/cas-4/maquettes/c1-etape-1c-etages-repetes.png`.

## Livré

- « Répéter l'étage » : Ctrl+Maj+Espace, Maj+B, R (icône `copy-plus`, barre du panneau Niveaux). Formulaire dans le
  panneau : nombre de fois, hauteur d'étage, noms (proposés « R+k » suivants), appliqué par Entrée, un pas.
- Les étages créés sont posés au-dessus de la source, au pas de la hauteur saisie, liés à elle (`Niveau.lien`) et remplis
  de copies de ses objets (`Occurrence.copieDe`) décalées de l'écart d'altitude.
- Après chaque opération, les copies suivent la source dans le même pas d'annulation (position, définition, nom,
  matière, balise, statut, données d'extension) ; un objet ajouté à la source est copié, un objet retiré disparaît des
  étages liés.
- Une copie déplacée, modifiée ou effacée sur un étage lié devient une exception (« 1 exception » dans la colonne Lien)
  et ne suit plus la source. « Rétablir » (Maj+B, X, icône `restore`) remet les exceptions de l'étage à l'image de la
  source. « Détacher » (Maj+B, D, icône `link-minus`) rompt le lien sans rien déplacer.
- Colonne « Lien » : « ⛓ R+1 » pour un étage lié, « source de n » pour la source.

## Écarts déclarés

- Le choix « Contenu » de la maquette (murs, baies, locaux, dalles) n'est pas livré : tous les objets rattachés à
  l'étage source sont copiés. Les locaux et la géométrie libre ne sont pas des objets rattachés et ne sont pas copiés.
- Une copie ne reprend ni le verrou, ni l'identité IFC, ni l'ouverture découpée, ni le repère de pièce de son objet
  source (propres à l'objet ou à son étage).
- Un étage lié ne peut pas servir de source (répéter sa source à la place). Une source supprimée détache ses étages,
  dont les objets restent en place.
- Le contenu d'un groupe copié est partagé avec l'objet source (même définition, comme pour la commande Copier).
- Deuxième partie de l'étape 1c, « Altitude variable » (D4-F23-046, Maj+B, A), à suivre.
