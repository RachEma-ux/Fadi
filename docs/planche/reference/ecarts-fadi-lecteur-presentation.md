# Écarts Fadi — lecteur de présentation (cas 4 du catalogue des extensions, lot C2, volet P, étape 3)

Référence de la commande « Lire la présentation » de la Planche (« C2 Note 1 » du 29 novembre 2026, volet P, étape 3 ;
maquettes `C2-Presentation/maquettes/p3/c2-p3a-lecteur-ordinateur.png` et `c2-p3b-lecteur-telephone.png`, point 59 validé
le 29 novembre 2026 sous délégation du maître d'ouvrage, à côté des maquettes p3a à p3c des points 52-57). L'outil de
référence n'a pas de lecteur de présentation : la commande est propre à Fadi, hors catalogue (exclue nommément du contrôle
du catalogue dans `registre-sandbox.test.ts`).

## § 1 — Commande et lecteur

- **Lire la présentation** : Ctrl+Maj+Espace, Maj+M, A (icône et entrée dans Outils). Exige un dessin et un plan de vol
  accepté. Le lecteur couvre la fenêtre (plein écran demandé au navigateur) ; Échap ou « Quitter » rend la Planche ; rien
  n'est écrit dans la Planche.
- **Source** : la scène préparée de l'étape 2 (préparée d'abord si besoin), version choisie compressée (meshopt) et lue par
  le chargeur glTF de Three.js avec son décodeur meshopt. Le plan de vol est relu dans la scène (`lireSceneLecteur`, pur) :
  station, visée, durée, nom du local ou du niveau, coupe des passages d'étage.
- **Progression unique** lissée, même courbe que l'aperçu de l'étape 1 ; molette, doigt, flèches, Page haut / bas, Espace,
  Début / Fin, points des plans, boutons Précédent / Suivant.
- **Écran** : nom de la Planche ; plan 1 = nom et chiffres calculés depuis les étiquettes (niveaux, locaux, surface ; « surface
  non évaluée » dès qu'un local n'a pas la sienne), « Défiler pour visiter » ; autres plans = « Plan i / n », titre, texte
  libre du plan. Étiquettes : le local visité, les locaux de l'étage traversé, tous pour la vue d'ensemble. Passage
  d'étage : le bâtiment est coupé au-dessus de l'étage (toit et étages supérieurs retirés).
- **Version** : complète sur ordinateur ; allégée sous 760 px de large ou avec un pointeur tactile ; la complète passe à
  l'allégée si la fluidité mesurée sur ses deux premières secondes tombe sous 30 images par seconde (dit dans la barre
  d'état).

## § 2 — Écarts déclarés

1. **Ambiance et son.** Lumière neutre, sans halo, grain ni étalonnage, et sans bouton son : c'est l'étape 4 (maquettes
   p3a à p3c, réglages p5).
2. **Étiquettes d'objets** (livrées, F4-010). La porte d'entrée du plan de vol à l'arrivée et à son approche, les baies vitrées
   et leurs dimensions dans le local visité, calculées du modèle à la préparation de la scène. Le nom de la façade n'est
   donné que si le nord est déclaré ; sinon l'étiquette dit le niveau. Une présentation publiée avant elles ne les montre
   qu'une fois publiée de nouveau. Le point est au centre de l'ouverture ; coupée par le
   bord de l'écran, cachée par un mur ou vue de trop près, elle n'est pas étiquetée. Une étiquette passe à gauche de son
   point, puis s'efface, plutôt que de couvrir un texte, un bouton ou une autre étiquette.
3. **Chargement progressif.** La scène est déjà dans la page : le bâtiment s'affiche dès sa lecture, les étiquettes au
   premier rendu. Le chargement par morceaux depuis le réseau sera celui de la page publiée (étape 5).
4. **Texte clair.** Les couleurs du lecteur reprennent deux teintes déjà présentes dans les feuilles (fond `#2c2c2c`, texte
   `#fffaf0`) au lieu du fond et du texte des maquettes, pour ne pas ajouter de couleur.
