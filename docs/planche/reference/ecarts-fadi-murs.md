# Écarts Fadi — murs à épaisseur (cas 4 du catalogue des extensions, étape 4)

Référence de l'outil Mur et de la commande « Murs depuis les arêtes » (fiche D4-F5-003 du catalogue des extensions,
lot C0 du cas 4 « Noyau ou hôte »). SketchUp n'a pas d'outil Mur : il ne le propose que par des extensions de tiers. L'outil
est donc **déclaré** au catalogue avec le statut `fadi`. Aucune épaisseur ni hauteur n'est fournie comme donnée du
projet : elles se saisissent dans la barre d'options (valeurs de départ de l'outil, modifiables avant chaque tracé).

## § 1 — Mur

- **Barre d'options** : épaisseur (m), hauteur (m), côté de référence (axe, nu intérieur, nu extérieur) et bouton
  « Murs depuis les arêtes ». Une épaisseur ou une hauteur non positive bloque l'outil, avec son motif.
- **Étape 1** : « Cliquez le début de l'axe du mur. »
- **Étape 2** : « Cliquez le point suivant ou tapez une longueur ; Entrée ou double-clic termine, Échap annule le segment
  en cours. » Un clic sur le premier point ferme le tracé. L'empreinte du mur suit le curseur en aperçu.
- **Flèches** : verrou d'axe. **Maj** : verrou d'inférence. **Ctrl** frappé seul fait défiler le côté de référence.
- **Nu intérieur** : le tracé est la face gauche du mur, dans le sens du tracé ; **nu extérieur** : la face droite.
- **Résultat** : un groupe ordinaire de la racine, extrudé de la hauteur, sélectionné ; un pas d'historique « Mur ».
  Le mur reste modifiable directement (pousser-tirer…).
- **Jonctions**, calculées à chaque pose : angle en L (tracé continu ou deux murs joints par leurs extrémités) en coupe
  d'onglet, le voisin intact étant régénéré ; jonction en T arrêtée contre la face du mur traversant ; croix, nœuds et
  couches : § 3. Un angle trop aigu (moins de 10°) ou un voisin modifié à la main sont **signalés**, jamais corrigés en
  silence. Un mur modifié à la main n'est jamais régénéré (un mur seulement déplacé ou tourné dans le plan est suivi, § 3).
- **Info entité** : épaisseur, hauteur, référence, couches, longueur d'axe, jonctions (en L, en T, en croix) et jonctions
  non résolues avec leur lieu.
- **Raccourci Fadi** : Ctrl+Maj+M. La maquette prévoyait Maj+W, qui est le Zoom fenêtre ; Maj+X, la seule lettre libre
  avec Maj, commencerait une saisie au champ Mesures.

## § 2 — Murs depuis les arêtes

- **Présélection** : des arêtes horizontales de la racine. Elles sont ordonnées en chaînes continues ; chaque chaîne
  devient un mur (fermé si elle boucle), avec l'épaisseur, la hauteur et la référence de la barre d'options.
- **Résultat** : tous les murs posés en un seul pas ; les arêtes d'origine restent.
- **Raccourci Fadi** : Ctrl+Maj+H (Ctrl+Maj+M, prévu par la maquette, passe à l'outil Mur).

## § 3 — Raccord des murs (cas 4, lot C1, étape 7 : D4-F5-027)

Maquettes `c1-etape-7a-raccords.png` et `c1-etape-7b-couches.png`, accordées par le maître d'ouvrage le 29 novembre 2026.

- **Couches** : champ « Couches » de la barre d'options (nom facultatif puis épaisseur, séparés par « ; », de gauche à
  droite dans le sens du tracé, douze au plus, même saisie que « Couches d'une face »). Saisies, l'épaisseur devient leur
  somme, lue et figée. Le groupe du mur contient un groupe par couche, nommé d'après elle ; une baie traverse chaque
  couche. Info entité liste les couches et permet de les changer (vide : le mur garde sa seule épaisseur) ; le mur et ses
  voisins sont reconstruits en un pas. Aucune couche n'est fournie par Fadi.
- **Angle en L couche avec couche** : chaque bord de couche est raccordé d'onglet au bord correspondant de l'autre mur
  (extérieur avec extérieur), quel que soit le sens de tracé des deux murs.
- **Couches incompatibles** (nombres de couches différents à un angle) : le mur entier est raccordé d'onglet, les bords
  intérieurs des couches s'arrêtent sur la ligne d'onglet ; la jonction est **signalée** (marque orange).
- **Croix** : deux murs dont les axes se croisent hors de leurs extrémités. Le mur le plus récent est coupé en morceaux
  qui s'arrêtent sur les faces du plus ancien, resté entier : la zone commune est d'un seul tenant. Écart : l'outil de
  référence de l'Atelier peint la zone commune sans couper ; dans la Planche, chaque mur est un volume, la coupe évite
  le double volume.
- **Nœud de trois murs ou plus** (extrémités au même point) : une paire alignée se prolonge et les autres murs s'arrêtent
  sur sa face, comme un T ; sans paire alignée, la jonction est **non résolue**, signalée (marque rouge), bouts droits.
- **Marques sur le dessin** : une par jonction non résolue, à son lieu, avec son motif au survol ; Info entité la liste
  avec ses coordonnées.
- **Recalcul quand un mur bouge** : un mur dont le groupe a seulement été déplacé ou tourné dans le plan (translation,
  rotation autour de la verticale, ou translation verticale) reprend son axe déplacé et est reconstruit ; ses jonctions
  et celles de ses voisins sont recalculées, dans le même pas d'historique. Écart avec la relecture #490 (mur déplacé =
  modifié à la main) : seul ce mouvement est suivi ; toute autre modification garde la règle « jamais régénéré ».
- **Métrés** : comptés sur l'axe, inchangés. **Paramètres** : inchangés par un raccord.
- **Groupe d'un mur en couches** : il ne contient que les groupes de ses couches ; Info entité le dit « Pas un solide »
  comme tout groupe d'assemblage, chaque couche étant un solide.
- **Aucune commande nouvelle** : les raccords sont automatiques ; le champ Couches est un réglage de l'outil (sans
  raccourci).
