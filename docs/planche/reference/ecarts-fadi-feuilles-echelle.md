# Écarts déclarés — Échelle et planche à l'échelle, lot D1a (C2, volet D)

Maquette : `analyses/familles/C2-Presentation/maquettes/d1/c2-d1a-feuille-echelle.png` (point 64). Catalogue :
D7-F11-063, D7-F11-204, D7-F11-033, D7-F11-062, D7-F11-149. Le lot complète le panneau Feuilles existant (cas 4,
étape 6) ; il n'ajoute ni panneau, ni porte, ni raccourci (tout est réglage du panneau). Les lots D1b (PDF mesurable,
mire, impression), D1c (échelle vraie) et D1d (proposer, lier, remplacements, gabarit et formats) suivent.

## Série d'échelles
- Série normalisée : 10:1, 5:1, 2:1, 1:1, 1:2, 1:5, 1:10, 1:20, 1:50, 1:100, 1:200, 1:500, 1:1000, 1:2000, 1:5000
  (`ECHELLES_NORMALISEES`, `packages/sandbox-planche-model/src/echelles.ts`). L'échelle reste le dénominateur : 0,5 = 2:1.
- Hors série : de 10:1 à 1:10 000, dénominateur entier ou agrandissement entier (1:75, 4:1). « Autre échelle… » ouvre
  une saisie ; une saisie illisible est refusée avec son motif ; l'échelle lue est annoncée « hors série » et n'est
  appliquée qu'au clic « Confirmer l'échelle hors série ». La liste la montre ensuite « 1:75 (hors série) ».
- La relecture d'un document accepte désormais toute échelle dans ces bornes (avant : la série 1:1 à 1:500 seulement) ;
  les documents antérieurs restent lisibles.

## Titres générés
- Sous chaque vue : « 1 — Nom » en gras, puis « ÉCHELLE 1:100 » dessous (« SCALE 1:100 » en anglais), à la hauteur
  ISO 3098 inférieure à celle des titres. Avant, « 1:100 » était aligné à droite sur la ligne du titre et chevauchait le
  nom d'une vue étroite. Le champ « Échelles » du cartouche reste généré, avec les agrandissements (« 2:1 · 1:100 »).

## Table des échelles (gabarit d'agence)
- Réglage de la Planche (`reglages.echellesAgence`), porté par le delta, « Dessiner à plusieurs » et le gabarit d'agence
  (`echelles` dans le fichier `fadi-gabarit/1`, lu, appliqué à la création, repris par « Enregistrer comme gabarit »).
  Un pas d'annulation par réglage.
- Une ligne par échelle (20 au plus) : unité des cotes (m, m + mm, cm), décimales (0 à 4, sans objet hors mètres),
  plumes coupé / vu / caché de 0,05 à 2 mm.
- **Fadi n'en fournit aucune valeur.** Une échelle sans ligne garde les traits d'origine (0,5 · 0,18 · 0,13 mm) et les
  cotes du style. « Ajouter l'échelle 1:100 » crée une ligne qui reprend ces réglages actuels, à régler par l'agence.
- Les élévations développées prennent les plumes de la table ; leurs cotes restent au millimètre (convention propre de la
  vue d'élévation).
- Le DXF de feuille garde ses calques à épaisseurs fixes (FADI_COUPE 0,50 mm…) : la table n'y est pas reportée.

## Textes ISO 3098
- Par feuille : hauteur des titres et des cotes dans la série 1,8 ; 2,5 ; 3,5 ; 5 ; 7 mm (défaut 3,5 et 2,5, valeurs
  d'origine). Les petits textes du cartouche et des graduations ne changent pas.
- Police du PDF : Helvetica standard en WinAnsi, qui couvre les diacritiques français ; pas de police intégrée.

## Échelle graphique et nord vrai
- Case « Échelle graphique et nord vrai » par fenêtre. Barre de la plus grande longueur ronde (1, 2 ou 5 × 10ⁿ m) qui
  tient dans 60 mm de papier (elle en mesure alors plus de 24) : 0 à 5 m à 1:100, 0 à 1 m à 1:20 ; 5 graduations
  (4 pour une longueur en 2). Segments alternés en aplat gris (même aplat que les poches sans motif), pas en noir plein.
- Nord vrai : seulement pour une vue en plan (vue de dessus ou scène qui regarde à la verticale), orienté d'après le nord
  vrai de l'Emplacement. Sans Emplacement saisi, rien n'est posé et le panneau le dit ; pour une perspective ou une
  élévation, le panneau dit « sans objet ».

## D1b, première partie : mire et PDF mesurable
- Mire de 100 mm (graduée tous les 10 mm) posée au-dessus du cartouche, à gauche ; une case par feuille la retire
  (`Feuille.mire`, absent = posée). La note d'émission rappelle de la vérifier au réglet.
- PDF passé de 1.4 à 1.6 : catalogue `/ViewerPreferences << /PrintScaling /None >>` ; chaque fenêtre non vide est
  déclarée par un `/VP` de page (Viewport, `/BBox` en points, `/Name` « titre 1:100 ») et sa mesure (`/Measure /RL`,
  `/R (1:100)`, unité `m`, facteur 1 pt = 25,4/72 mm × échelle / 1000). Une élévation est déclarée comme les autres
  fenêtres (mesure horizontale et verticale en mètres).
- Le fichier émis est relu avant téléchargement : formats, nombre de fenêtres déclarées, impression sans ajustement ;
  un écart refuse le téléchargement. Contrôlé localement avec pdfinfo (poppler) et pypdf en lecture stricte, contrôles
  qui ne tournent pas en CI.
- Lecteurs : la mesure par viewport est lue par Acrobat ; d'autres lecteurs l'ignorent sans erreur. « PrintScaling None »
  est une préférence : le pilote d'impression peut encore réduire, d'où la mire.
- « Imprimer à l'échelle » (Maj+M, K) vient dans la seconde partie de D1b, une fois la porte Maj+M (plan de vol, #597)
  dans main.

## D2a : police incorporée, calques, SVG en millimètres (premier lot de D2, point 66)
- Police : Liberation Sans 2.1.5 Regular et Bold (SIL OFL 1.1, métriques d'Helvetica), servie sous `/polices/` avec sa
  licence et sa notice (`public/licences/liberation-sans/`, SHA-256). Chargée à la première émission d'un PDF, gardée pour
  la session ; si le chargement échoue, le PDF reste en Helvetica standard et la note le dit.
- Incorporation : CIDFontType2, Identity-H, CIDToGIDMap Identity, largeurs `/W` réelles, ToUnicode (le texte se copie et
  se cherche), sous-ensemble écrit pour Fadi (`police-pdf.ts`) : glyphes employés et composants gardés, autres vidés,
  numéros inchangés ; tables gardées : cvt, fpgm, glyf, head, hhea, hmtx, loca, maxp, prep. Flux non compressés (environ
  50 ko de police par PDF). Contrôlé localement par pdffonts, pdftotext et pypdf strict (hors CI).
- Liberation Sans n'a pas le signe diamètre ⌀ (U+2300) : il est dessiné avec Ø, relu ⌀ par ToUnicode, et la note
  d'émission le signale. Un caractère absent sans équivalent est dessiné en glyphe vide et signalé.
- Calques : un calque optionnel (OCG) par balise présente sur la feuille, nommé comme elle, plus « Dessin sans balise »,
  « Cotes » (cotes sans balise) et « Cadre, cartouche et titres ». Le contenu est marqué par suites (BDC/EMC), l'ordre de
  tracé est gardé. Une cote balisée va dans le calque de sa balise.
- SVG : `svgFeuille(c, { calques: true })` en millimètres papier, un groupe par suite de primitives du même calque
  (calque Inkscape nommé) : un calque interrompu par un autre apparaît en plusieurs groupes du même nom.
- Le bouton « Exporter la feuille en SVG » (Maj+M, X) vient avec la porte Maj+M (#597), comme Imprimer à l'échelle.
- La table de correspondance des noms de calques (ISO 13567) est au lot D2c.
