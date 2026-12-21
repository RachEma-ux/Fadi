# Écarts Fadi — terrain du site depuis GeoData (cas 4 du catalogue des extensions, lot C3, étape 1)

Référence des commandes « Terrain du site », « Altitude au point » et « Grille de cotes NGF » de la Planche (fiches
D6-F8-040, D6-S-005 et D6-S-009 du catalogue des extensions, lot C3 du cas 4 « Noyau ou hôte » ; maquettes
`c3-etape-1a-terrain.png` et `c3-etape-1b-altitude-grille.png`, point 50 accordé par le maître d'ouvrage le
29 novembre 2026 à 20 h 26). L'outil de référence lit son terrain dans un service de cartes de l'éditeur ; la Planche le
lit dans les services de terrain **publiés par GeoData**, sans importer ni modifier le module GeoData.

## § 1 — Commandes, panneau, lecture

- **Terrain du site** : Ctrl+Maj+Espace, Maj+T, G (famille Site du menu par familles ; icône et entrée dans Outils,
  panneau du même nom). Rejouer la commande ferme le panneau.
- **Réglages** : centre lu dans l'Emplacement (« Modifier » ouvre l'Emplacement), emprise largeur × profondeur en mètres,
  pas de la grille (Ctrl+molette dans la vue le multiplie ou le divise par 1,25), nombre de points et de triangles,
  produit MNT (terrain naturel) ou MNS (sursol), cotes relatives au ±0,00 de la Planche.
- **Source** : version, référence verticale (« même référence que le ±0,00 » ou l'écart nommé), qualité, lacunes,
  attribution, lues dans les métadonnées que GeoData renvoie ; ce qui manque est « non évalué ».
- **Charger** lit un profil par rang de la grille (`POST /geodata/api/terrain/profil`, quatre à la fois, progression
  affichée), puis pose en **un pas** d'historique un groupe **verrouillé** « Terrain naturel · GeoData » (ou « Sursol ·
  GeoData ») : deux triangles par maille, une maille n'est gardée que si tous ses points ont une altitude ; un point sans
  altitude reste un **trou**, jamais estimé. Recharger remplace ce seul groupe ; un terrain dessiné à la main n'est jamais
  touché. La source, le ±0,00, la référence verticale, le nombre de points, de lacunes et de triangles restent sur le groupe.
- **Altitude au point** (Maj+T, A) : au survol, l'altitude NGF et relative du terrain chargé sous le curseur, avec sa
  source ; hors du terrain chargé, GeoData est interrogé au point (`GET /geodata/api/terrain/point`), sinon « non évaluée ».
  Un clic pose une cote de niveau NGF en un pas ; l'outil reste actif jusqu'à Échap.
- **Grille de cotes NGF** (Maj+T, N) : cotes de niveau NGF au pas saisi sur l'emprise du terrain ; celles qui tombent dans
  une lacune ne sont pas posées (leur nombre est dit). Changer le pas remplace la grille en un pas.

## § 2 — Écarts déclarés

1. **Emprise sans poignées.** L'emprise se règle par ses deux longueurs dans le panneau ; la vue la trace en rectangle bleu
   pointillé avec ses quatre coins, mais les coins ne se tirent pas à la souris.
2. **Aperçu du terrain après Charger.** Avant le chargement, la vue montre l'emprise seule et le panneau la source lue au
   centre ; le relief n'apparaît qu'une fois chargé (le lire en entier à chaque réglage multiplierait les appels à GeoData).
3. **« Cotes du terrain » = annotations.** La grille est faite de cotes de niveau NGF (annotations de la Planche, comme
   la cote posée au clic), non d'un groupe géométrique ; la fiche du terrain garde leur liste, ce qui permet de les
   remplacer ensemble.
4. **Plafond de points.** Une grille de plus de 40 000 points est refusée avant tout appel (le message dit combien et
   propose d'agrandir le pas) ; la grille de cotes est plafonnée au dixième. Ces plafonds bornent le travail du navigateur ;
   ce ne sont pas des seuils métier.
5. **Conversion dessin ↔ WGS 84.** Le dessin est rapporté au centre de l'Emplacement par le plan tangent local
   (rayons de courbure méridien et normal de l'ellipsoïde WGS 84, nord vrai de l'Emplacement). Sur quelques centaines de
   mètres l'écart avec une projection est négligeable devant le pas du terrain ; il n'est pas chiffré ici.
6. **Référence verticale stricte.** Une source dont la référence verticale n'est pas celle du point de base de la
   Planche (code ou libellé, comparés sans espaces ni ponctuation), ou n'est pas déclarée, est **refusée** : aucune
   conversion d'altitude n'est faite. Sans système vertical au point de base, le chargement est refusé et le message le dit.
7. **Diagonales adoucies.** Les diagonales des mailles sont adoucies : la vue ne trace que la grille du terrain.
   La couleur du terrain est celle des faces par défaut de la Planche (aucune matière inventée).

## § 3 — Recette

`apps/web/e2e/planche-terrain.mjs` (tranche planche de la CI et liste du déployeur de préproduction) : les services de
terrain de GeoData y sont **simulés** (plan incliné d'essai, un point sans donnée, aucune donnée réelle) ; GeoData n'est ni
importé ni modifié par la Planche.

### Retouches du terrain fini (F09, lot 5) : pinceau

Dans **Site et terrain → Retouches du terrain**, choisissez le terrain fini lorsque plusieurs existent, puis saisissez
le rayon au sol et la variation signée en mètres. **Ctrl+Maj+Espace, Maj+T, J** ouvre le pinceau natif : le survol
montre le rayon, un clic ou un glisser-relâcher prépare un aperçu. Le panneau indique le nombre de sommets et la
variation au centre. **Appliquer le pinceau** écrit en un Undo/Rétablir ; **Échap** ou **Annuler le pinceau** n'écrit
rien. La décroissance de la variation est continue au bord et un sommet ne cumule pas les passages d'un même geste.
Le terrain naturel n'est jamais ciblé, ni les trous traversés. Sont refusés : cible verrouillée, invisible, périmée,
définition partagée ou changement nécessaire de connectivité (par exemple pli d'une face polygonale). La cote des
sommets change sans remplacer l'occurrence, sa balise, sa définition ni ses références. Les analyses précédentes sont
à recalculer. **Maj+T, O** reste Disperser ; le pinceau de propriétés BIM n'est pas concerné.
