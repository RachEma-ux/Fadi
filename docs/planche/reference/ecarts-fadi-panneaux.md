# Écarts Fadi — panneaux de bois (famille F08, lot 0)

Référence de l'outil Panneau, de la commande « Déclarer en panneau » et de l'Info entité d'un panneau (famille F08
« Bois, menuiserie, mobilier, agencement », lot 0 ; entrées D5-F6-002, D5-F6-005, D5-F6-006 et D5-F6-028 du catalogue des
extensions ; maquettes `f08-lot0a-panneau.png`, `f08-lot0b-info-entite.png` et `f08-lot0c-porte-batiment.png`, validées par
le maître d'ouvrage le 29 novembre 2026, point 26). SketchUp n'a pas d'outil Panneau : l'outil est **déclaré** au catalogue
avec le statut `fadi`. Fadi ne fournit **aucune** valeur : épaisseurs, chants et matières sont saisis par l'utilisateur.

## § 1 — Outil Panneau

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, 1 (famille Bâtiment du menu par familles, règle 21a du 29.11.2026). Icône propre
  (`fadi:panneau`), entrée dans Outils (Créer) et dans l'extension « Bois et menuiserie ».
- **Trois clics** : l'origine (plan de la face survolée, sinon plan de travail), la direction de la longueur, la largeur
  (de part et d'autre de la longueur). Aperçu de la boîte et de ses cotes en millimètres.
- **Champ Mesures** : « longueur ; largeur ; épaisseur » (séparateur de liste du projet), ou une valeur seule pour l'étape
  en cours ; à la première étape, une valeur seule est l'épaisseur. « retrait x » recule les quatre chants de x.
- **Tab** inverse le côté de l'épaisseur (par défaut : du côté de la normale de la face cliquée).
- **Panneau suivant** : après la pose, l'outil reste actif et reprend l'épaisseur, le retrait et le côté. La matière est
  celle de la palette active ; son épaisseur déclarée sert d'épaisseur tant qu'aucune n'est tapée.
- **Résultat** : le panneau est posé dans son propre groupe, en un pas d'historique « Panneau », et sélectionné. Fil le
  long de la longueur (clic 1 → 2), **verrouillé** par défaut ; aucun chant.
- **Refus** : épaisseur absente (« tapez d'abord l'épaisseur »), cote nulle ou négative, retrait qui annule une cote.

## § 2 — Déclarer en panneau

- **Raccourci** : Ctrl+Maj+Espace, Maj+B, 2. Icône propre (`fadi:declarer-panneau`).
- Un seul groupe ou composant sélectionné, dont la géométrie est une **boîte** (huit sommets, six faces rectangulaires,
  angles droits), devient une pièce panneau : sa plus petite cote devient l'épaisseur, la plus grande la longueur (sens du
  fil), la moyenne la largeur. La géométrie ne bouge pas. Un composant posé plusieurs fois devient panneau partout.
- **Refus, avec leur motif** : sélection vide ou multiple, déjà un panneau, pièce de profilé, objet qui n'est pas une boîte,
  objet mis à l'échelle.

## § 3 — Info entité d'un panneau

- Dimensions propres en millimètres (longueur, largeur, épaisseur), **modifiables** : la boîte est refaite aux nouvelles
  cotes, coin d'origine et axes inchangés.
- Matière : celle de l'objet, avec sa **source** (« saisie » tant qu'aucune n'est déclarée) ; la matière-panneau porte aussi
  une épaisseur et une source (champs de la matière).
- Sens du fil : « Tourner de 90° » le fait passer de la longueur à la largeur ; « verrouillé » (par défaut) dit que le
  débit et l'optimisation ne tourneront jamais la pièce.
- Chants par côté : L1 (avant) et L2 (arrière) le long de la longueur, l1 (gauche) et l2 (droite) aux bouts ; épaisseur
  (mm) et matière (texte) ; vide = aucun chant.
- **Cote de débit** = cote finie moins les chants des deux côtés concernés, formule affichée ; aucune surcote ni affleurage
  supposés. Un chant qui rendrait une cote de débit nulle est refusé.
- Dans la vue, le panneau sélectionné montre son sens du fil (tirets orange) et ses chants (faces violettes).
- Chaque changement est un pas d'historique.

## § 4 — Écarts déclarés par rapport à la maquette

- **Épaisseur de la matière** : la maquette ne montre pas où elle se saisit ; elle se saisit dans l'Info entité, à côté de
  la source de la matière. Elle ne change pas l'épaisseur des panneaux déjà posés.
- **Panneau dans un groupe ouvert** : il est posé dans le groupe ouvert (contexte d'édition), comme les autres outils.
- **Débit** : les panneaux n'entrent pas encore dans la liste de débit (onglet Panneaux, lot 1 de F08).

## § 5 — Caisson et Boîte en caisson (F08, lots 3 et 4)

- **Caisson** : cliquer l'origine dans la vue, saisir largeur ; hauteur ; profondeur ; épaisseur, Entrée confirme. Le
  caisson et ses panneaux de débit sont posés en un seul pas ; la matière vient du catalogue bois (référence exacte :
  source, version, identifiant), jamais d'une valeur fournie par Fadi.
- **Boîte en caisson** : cliquer la face avant verticale d'une boîte orthogonale, Entrée confirme ; la boîte devient un
  caisson sans perdre son identité. Une boîte déformée est refusée (pas de conversion devinée).
- Détail et vérifications : `docs/planche/analyses/F08-CAISSONS-CATALOGUE.md`.

## § 6 — Façades et tiroirs, Linéaire et niche (F08, lots 5 et 6)

- **Façades et tiroirs** (Maj+B 5) : pointer la face avant d'un caisson, aperçu des rangées, colonnes, jeux et
  recouvrements, puis confirmation. Remplacer la façade garde son occurrence et le corps du caisson. Coulisses et poignée
  sont dessinées à leurs cotes explicites, hors débit ; aucune valeur standard de quincaillerie n'est présumée.
- **Linéaire et niche** (Maj+B 6) : deux bornes, aperçu, correction dans Mesures, confirmation. Seules des largeurs
  sourcées sont retenues ; un résultat trop court, trop complexe ou non sourcé est refusé. Ce n'est pas un assistant
  automatique d'implantation.
- Détail et vérifications : `docs/planche/analyses/F08-AGENCEMENT-BOIS.md`.

## § 7 — Quincaillerie et perçages (F08, lot 7)

- **Quincaillerie et perçages** (Maj+B 7) : quincaillerie sourcée du catalogue bois, entraxes et positions saisis ; la
  trame est saisie, aucun pas n'est implicite. Source absente, trame absente ou hors trame, trou hors panneau, profondeur
  impossible ou superposition : refus motivé. Confirmer crée des cercles natifs et les perçages dans le panneau en un pas.
- La quincaillerie entre à la liste de débit avec sa référence, sa version, sa source et sa quantité.
- Sorties d'atelier (F08.8, menu par familles Maj+S) : plan d'atelier J, liste de commande A4 Maj+J.
- Détail et vérifications : `docs/planche/analyses/F08-PERCAGES-SORTIES-ATELIER.md`.

## § 9 — Charpente depuis la toiture native (F08.9)

Dans la porte Bâtiment, Maj+B puis **8**, la barre Charpente reprend la toiture native sélectionnée (type, niveau et côté d’égout). Saisir l’entraxe, les deux sections et leur provenance, puis demander un aperçu. Sans ces données, aucune pièce n’est évaluée. Les axes de chevrons et de pannes sablières/faîtières viennent du même calcul que dans l’Atelier. Le choix de l’égout est pris dans la toiture native. Poser crée un groupe de pièces dans la Planche, visible au Débit ; la toiture d’origine reste inchangée, y compris sa signature. La pose entière s’annule en un pas.

Toiture plate, type non pris en charge ou toiture modifiée à la main : refus explicite. Fermes, liteaux et pannes intermédiaires : non évalués. Ce parcours ne dimensionne pas la structure.

## § 10 — Assemblage bois (F08.10)

- **Assemblage bois** (Maj+B 9) : cliquer deux profilés ou deux panneaux, choisir tenon-mortaise, queue d'aronde, mi-bois ou tourillons, saisir les cotes et le jeu, puis Confirmer. Les deux pièces sont usinées en un seul pas d'annulation. Aucune cote ni aucun jeu n'est proposé : un champ vide reste « À saisir ».
- Sections pliées par défaut avec leur résumé. Au téléphone, le panneau se réduit tant que les deux pièces ne sont pas choisies, et son contenu défile au-dessus de Confirmer.
- Refus motivés, sans rien changer au dessin : pièces sans contact, usinage hors de la pièce, perçage ou autre assemblage rencontré, pièce verrouillée, mise à l'échelle, coupée par un profil ou retouchée à la main.
- **Liste de débit** : onglet Assemblages (pliés), CSV, sélectionner, modifier, retirer. Tenons et queues s'ajoutent à la cote de débit. Les tourillons sont comptés « à prévoir », sans référence inventée.
- Supprimer une des deux pièces retire l'assemblage de l'autre dans le même pas, avec un message.
- La résistance reste « Non évalué ».
- Détail et vérifications : `docs/planche/analyses/F08-ASSEMBLAGES-BOIS.md`.
