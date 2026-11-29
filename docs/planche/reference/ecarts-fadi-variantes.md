# Écarts Fadi — variantes nommées (cas 4 du catalogue des extensions, lot C1, étape 5)

Référence du panneau « Variantes », du sélecteur de variante posé dans la vue et du comparatif base / variantes (fiche
D3-F3-027 du catalogue des extensions, lot C1 du cas 4 « Noyau ou hôte » ; maquettes `c1-etape-5a-variantes.png` et
`c1-etape-5b-comparer.png`, validées par le maître d'ouvrage le 29 novembre 2026 : variantes de **toute la Planche**,
comparatif avec les indicateurs des tableaux existants seulement, **sans nouveau calcul**). L'outil de référence n'a pas
de variantes nommées : la commande est **déclarée** au catalogue avec le statut `fadi`.

## § 1 — Modèle

- La **base** est commune à toutes les variantes. Une variante porte ses **objets propres** (dessinés pendant qu'elle est
  active, ou recopiés de la base) et la liste des **objets de la base qu'elle masque**. Les variantes vivent dans les
  annotations du dessin (`annotations.variantes`), passent par le delta d'enregistrement et sont relues avec contrôle :
  une variante forgée, ou deux variantes actives, rendent le document illisible.
- **Dessin dans la variante active** : chaque opération nouvelle range ce qu'elle crée à la racine dans la variante
  active, dans le même pas d'historique. Un objet de la base effacé pendant qu'une variante est active y est **masqué**,
  jamais effacé de la base (l'objet et ses définitions sont rétablis, dans le même pas).
- **Affichage** : la vue montre la base sans ses objets masqués, plus les objets propres de la variante active ; les
  objets propres des autres variantes sont cachés. Les objets propres de la variante active sont cernés (boîte en
  pointillé).

## § 2 — Commandes et réglage

- **Variantes** : Ctrl+Maj+Espace, Maj+B, Maj+V (famille Bâtiment du menu par familles ; icône et entrée dans Outils).
  Ouvre le panneau : base et variantes (choix par bouton radio, nom, nombre d'objets propres, Renommer, Supprimer pour
  l'active), « Nouvelle variante depuis l'active », « Comparer », « Retenir … dans la base », « Recopier ».
- **Recopier la sélection dans la variante** : Ctrl+Maj+Espace, Maj+B, Maj+C. Remplace les objets de la base choisis par
  une copie propre à la variante active (l'original est masqué) ; refusée sans variante active ou sans objet de la base
  choisi, avec son motif.
- **Gestion** (panneau Variantes, chaque commande avec son icône et son raccourci) : Nouvelle variante depuis l'active
  (Maj+B, Maj+N), Comparer (Maj+B, Maj+Q), Retenir la variante active dans la base (Maj+B, Maj+T : aperçu d'abord),
  Supprimer la variante active (Maj+B, Maj+X). Renommer se fait dans la ligne (réglage, sans raccourci).
- **Sélection** : ce que la variante active cache n'est ni visé ni pris par « Tout sélectionner ».
- **Objet du bâtiment de la base modifié dans une variante** (dalle, mur, toiture, escalier régénérés) : la base garde
  l'objet et son annotation ; le remplaçant, propre à la variante, reçoit la sienne.
- **Sélecteur de variante** : posé dans la vue dès qu'une variante existe (réglage, sans raccourci propre) ; un clic
  change de variante.
- **Retenir dans la base** : aperçu (entités propres qui deviennent communes, objets masqués qui seront effacés), puis
  accord. Les autres variantes restent.
- Chaque action (changer de variante, créer, renommer, supprimer, recopier, retenir) est un pas d'annulation.

## § 3 — Comparatif

- Une colonne par variante, la base en premier ; chaque colonne est calculée sur la base plus la variante par les
  fonctions des tableaux de la Planche : nombre de locaux évalués et leur surface (tableau des locaux), longueur d'axe
  des murs, nombre de baies. Un écart avec la base est en couleur. Aucun classement, aucune recommandation. Export CSV.

## § 4 — Écarts déclarés par rapport à la maquette

- **Surface habitable** : la ligne est présente mais toujours « non évaluée » : la surface habitable est calculée par
  l'extension SHAB (cas 3), que le comparatif n'appelle pas (aucun nouveau calcul, validé le 29 novembre 2026).
- **Commande « Recopier »** ajoutée (Maj+B, Maj+C) : la maquette parle d'objets « recopiés de la base puis modifiés » sans
  nommer la commande qui recopie.
- **Nouvelle variante depuis l'active** : recopie les objets propres de l'active (copies neuves) et ses masques ; depuis la
  base, la variante naît vide.
- **Géométrie libre** : une arête ou une face dessinée à la main qui coupe un objet de la base modifie la base (les
  variantes rangent des objets, groupes et composants, et les entités nouvelles de la racine).
- **Autres tableaux** (locaux, débit, métré…) : ils lisent tout le dessin, variantes comprises ; seul le comparatif lit
  variante par variante.
