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

## D1b, seconde partie : imprimer à l'échelle (Maj+M, K)
- Commande `imprimer-feuille` (pictogramme `printer`, Ctrl+Maj+Espace, Maj+M, K ; bouton de la barre du panneau
  Feuilles). Elle ouvre un dialogue posé sur l'aperçu de la feuille : feuille (numéro, format, sens, mm), papier fixé au
  format de la feuille (liste désactivée), ajustement « aucun (100 %) », puis trois contrôles avant l'envoi
  (`controlesImpression`, pur) : échelles des fenêtres non vides déclarées au PDF, mire présente, aucune fenêtre hors
  de la zone de dessin. Les contrôles renseignent sans bloquer ; rien n'est corrigé.
- « Imprimer » passe d'abord le contrôle de lisibilité (D2c), puis envoie une page d'impression (`htmlImpression`, pure :
  une page nommée par feuille, `@page { size: largeur × hauteur mm; margin: 0 }`, SVG en mm, aucune ressource externe)
  au dialogue d'impression du navigateur par un cadre caché. Le rapport rappelle la mire à vérifier au réglet. Le pilote
  garde la main sur l'échelle : la mire sert à le vérifier, le dialogue le dit.
- « Exporter le PDF » émet le PDF mesurable de la feuille (première partie) ; « Annuler » (ou Échap) ferme sans rien
  envoyer.
- Le libellé orphelin « Imprimer (feuilles en PDF)… » (`menu.imprimer`, jamais affiché dans la Planche) est retiré des
  messages du Sandbox : la commande Imprimer à l'échelle le remplace. Le libellé du même nom de l'Atelier reste.
- Recette : `planche-feuilles-echelle.mjs` ouvre le dialogue par la porte, vérifie les contrôles, compte l'appel à
  `print()` du cadre et imprime la page d'impression en PDF (Chromium, `preferCSSPageSize`) : une page de
  1190,55 × 841,89 pt (A3 paysage), à 1 pt près. L'impression réelle sur papier n'est pas contrôlée en CI.
- Écart à la maquette : le dialogue est posé sur l'aperçu de la feuille, dans le panneau, et non sur toute la Planche.

## D1c : échelle vraie (Maj+M, W)
- Commande `echelle-vraie` (pictogramme `device-desktop-check`, Ctrl+Maj+Espace, Maj+M, W ; bouton de la barre du
  panneau Feuilles). Le corps du panneau montre la feuille choisie à sa taille papier (px CSS par mm × mm), défilable,
  avec une carte en haut à droite : titre et raccourci, aide, étalonnage, « Étalonné le », Refaire / Revenir à la feuille.
- Étalonnage : un cadre aux proportions de la carte ID-1 (ISO/IEC 7810, 85,60 × 53,98 mm) s'ajuste en glissant sa
  poignée (ou aux flèches, Maj pour 5 px) aux bords d'une carte posée contre l'écran ; « Enregistrer l'étalonnage »
  garde `{ pxParMm, date }` dans le navigateur (`localStorage`, clé `fadi.sandbox.planche.etalonnage-ecran`), préférence de
  l'appareil **hors de la Planche** : aucun pas d'annulation, rien dans le delta. Bornes 1 à 20 px/mm. Avant tout
  étalonnage, la référence CSS (96 px par pouce, 3,78 px/mm) sert, et la note le dit. Stockage indisponible : l'étalonnage
  vaut pour la séance et un message le dit.
- Réglet : 100 mm papier gradués au mm, posé au pointeur ; lecture en cm papier (tous les 2 cm) et, si le pointeur est
  sur une fenêtre non vide, en mètres réels à l'échelle de cette fenêtre (`fenetreSousPoint`, `graduationsReglet`,
  purs) ; hors fenêtre, lecture papier seule.
- Écart à la maquette : la croix de fermeture de la carte est remplacée par « Revenir à la feuille » (même effet) ; le
  cadre de la carte est à sa taille réelle étalonnée, la consigne passe dessous quand la carte du panneau est étroite.
- Recette : `planche-feuilles-echelle.mjs` (étalonnage par glisser et flèche, relecture, taille de la feuille, réglet à
  1:20 et hors fenêtre, modèle inchangé). La justesse physique de l'écran n'est pas contrôlable en CI.

## D1d, première partie : proposer échelle et format, lier les fenêtres
- « Proposer échelle et format » (`proposer-echelle-format`, pictogramme `scale-outline`, Ctrl+Maj+Espace, Maj+M,
  Maj+E) : depuis l'encombrement réel de la fenêtre choisie, pour chaque format A0 à A4 (sens de la feuille gardé), la
  plus grande échelle de la série normalisée qui tient dans la zone de dessin (cadre ISO 5457 moins cartouche, bande de
  la mire 10 mm et place du titre 22 mm, `zoneDessin`) ; les trois couples les mieux remplis, en pastilles sous
  l'échelle, avec leur taux (plus contrainte des deux directions). Rien n'est appliqué sans choix ; un couple choisi
  règle l'échelle de la fenêtre et le format de la feuille en **un** pas.
- « Lier les fenêtres » (`lier-fenetres`, pictogramme `arrows-join`, Ctrl+Maj+Espace, Maj+M, Maj+A) : lie la fenêtre
  choisie à la première autre fenêtre de même échelle (élévations exclues) ; la fenêtre choisie s'aligne sur l'autre le
  long de l'axe horizontal du dessin (un même point du modèle à la même abscisse papier). `FenetreVue.lien` réciproque,
  validé à la lecture (lien vers une fenêtre existante, réciproque, même échelle). Déplacer l'une déplace l'autre du même
  écart, en un pas ; changer l'échelle d'une seule est refusé avec le motif ; « Rompre le lien » (ou la même commande)
  délie sans rien déplacer ; supprimer une fenêtre rompt son lien. Le panneau dit « Liée à la fenêtre n ».
- Écarts à la maquette : l'alignement se fait sur l'axe horizontal du dessin projeté (l'axe ou le niveau nommé du modèle
  n'est pas encore choisi) ; le lien se pose sur la première fenêtre de même échelle ; pas de pictogramme de chaîne sur
  l'aperçu de la feuille.

## D1d, deuxième partie : remplacements par fenêtre
- Réglage de la fenêtre (sans raccourci) : `FenetreVue.remplacements { cachees?, plumes?, poche? }`. Une balise cachée
  disparaît de cette fenêtre seule (traits et cotes) ; une plume (0,05 à 2 mm) s'impose aux traits d'une balise dans
  cette fenêtre et l'emporte sur la table de plumes ; le poché de la vue passe en aplat gris ou disparaît. La scène
  source et le modèle restent inchangés ; un pas par réglage ; porté par le delta (balises existantes, chacune une fois).
- Un pictogramme (`layers-difference`) à côté du titre de la fenêtre signale qu'elle ne montre pas la scène telle
  quelle ; « Revenir à la scène » efface les remplacements en un pas (`effacerRemplacements`).
- Écart à la maquette : le poché se remplace pour toute la vue, pas par balise (les poches de coupe sont regroupées
  par matière, sans balise) ; les élévations développées n'ont pas de remplacements.
- Recette : `planche-feuilles-sorties.mjs` (balise cachée, plume 0,7 mm, poché gris, retour à la scène).

## D1d, troisième partie : formats allongés, rouleau, zones et repères
- Format de la feuille (réglage, sans raccourci) en trois groupes : formats A (ISO 216), formats allongés ISO 5457
  (A2×3, A2×4, A3×3, A3×4, A4×3, A4×4, A4×5 ; petit côté = grand côté du format A, grand côté = facteur × son petit
  côté, par exemple A3×3 = 420 × 891 mm) et rouleau (largeurs 420, 594, 841, 914 mm). La longueur d'un rouleau est
  calculée d'après les fenêtres (dessin le plus éloigné, 25 mm de titre et symboles, marge du cadre, arrondi aux 10 mm
  supérieurs ; au moins la largeur), bornée à 5 000 mm (limite de page PDF), et dite dans le panneau. Revenir à un
  format A retire l'allonge et le rouleau. PDF, SVG, impression et hors ligne prennent la taille composée.
- « Zones et repères » (case de la feuille, sans raccourci) : repères de centrage (0,7 mm) au milieu des quatre côtés,
  repérage de la grille en chiffres (haut, bas) et en lettres (côtés), cases d'environ 50 mm en nombre pair, et repères
  de pliage A4 (210 × 297 mm) au-delà du format A4. L'aperçu montre en tiretés la zone de dessin (bleu) et la zone de
  texte au-dessus du cartouche (ocre). Une fenêtre qui sort de la zone de dessin est signalée comme débordant, avec
  le motif « La fenêtre sort de la zone de dessin. ». Les tiretés ne sortent jamais dans un fichier.
- Écarts à la maquette : le repérage suit la règle d'environ 50 mm par case, sans table propre à chaque format ; la
  zone de texte n'est pas encore réservée aux notes (aucune note posée par Fadi) ; les rouleaux ne connaissent ni
  coupe ni pagination.
- Recette : `planche-feuilles-echelle.mjs` (A3×3, rouleau 594 mm, retour à A3, zones à l'aperçu) ; capture
  `11-zones-reperes.png`.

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

## D2b : couleurs, demi-teinte, styles de sortie (deuxième lot de D2, point 66)
- Réglages de la feuille (`Feuille.sortie` : style, couleurs, réglages du Plan de permis) et de la fenêtre
  (`FenetreVue.demiTeinte`) ; portés par le delta, un pas par réglage. Le modèle et l'échelle ne changent jamais.
- Sortie d'origine = « Écran » en « Noir et blanc » (réglage absent) : les feuilles existantes sortent comme avant. La
  maquette montrait « Écran (couleur) » ; la couleur est un choix du panneau, pas la valeur par défaut.
- Couleurs : seuls les traits balisés prennent la couleur de leur balise ; cadre, cartouche, titres, textes et hachures
  restent noirs. Les aplats gris des poches et les textes gris sont inchangés.
- Table de plumes de l'agence (`reglages.plumesAgence`, gabarit `plumes`) : couleur de balise `#rrggbb`, plume
  facultative (0,05 à 2 mm ; absente = épaisseurs de l'échelle) et gris en % de noir. **Fadi n'en fournit aucune
  valeur.** Sans ligne, « Niveaux de gris » convertit par la luminance (Rec. 709 sur les composantes sRGB telles quelles)
  et « Noir et blanc » met tout en noir. Une ligne ajoutée reprend le gris que la sortie donne déjà à cette couleur
  (au dixième de %), sans plume. La plume de la table s'applique aux traits du dessin de la balise, pas à ses cotes.
- Demi-teinte : gris 40 % et trait de 0,25 mm (valeurs de la maquette), quelles que soient les couleurs de sortie ; les
  élévations développées n'ont pas de balise, la case n'y est pas proposée.
- Plan de permis : plume du coupé 0,7 mm et textes 5 / 3,5 mm, réglages modifiables. La maquette disait « textes 4,2 mm » ;
  la feuille reste dans la série ISO 3098 (D1a), le cran suivant est retenu. « Projeté hachuré » : les hachures des
  matières restent telles quelles ; « couleurs en noir » : le style ne force pas les couleurs, elles se choisissent à
  côté. Pendant le style, les hauteurs de texte de la feuille sont suspendues (le panneau le dit).
- Croquis : traits vus, coupés et cachés tremblés (écart de 0,35 mm au plus, extrémités exactes, même dessin à chaque
  sortie) ; cotes, symboles et habillage restent droits. Le DXF de feuille garde des traits droits.

## D2c : noms des calques, fichier hors ligne, lisibilité (troisième lot de D2, point 66)
- Commandes de la porte Maj+M (famille « Matières et rendu », famille de commandes « feuille ») : Exporter la feuille en
  SVG (X), Exporter en fichier hors ligne (H), Contrôler la lisibilité (T). Icônes : `file-type-svg`, `world-off` et
  `zoom-check` (`file-type-html` et `eye-check` sont déjà pris par la visionneuse et la vue d'état). Elles sont aussi dans
  la barre du panneau Feuilles.
- Table des calques (`reglages.calquesAgence`, gabarit `calques`) : balise désignée par son nom vers un nom de calque
  (lettres ASCII, chiffres, « - », « _ », « . », « $ », espace ; 64 au plus, la contrainte du DXF). Préréglage
  « ISO 13567 » : quatre champs (agent 2, élément 6, présentation 2, statut 1 facultatif) complétés par « - » ; aucun
  code n'est fourni. Elle nomme les calques du PDF, du SVG, du fichier hors ligne et du DXF de feuille (traits et textes
  de la balise ; l'épaisseur du calque DXF est celle de la classe du premier trait posé). Le DXF de vue (en mètres) garde
  ses calques fixes. Une balise sans ligne garde son nom.
- Lisibilité : textes sous 1,8 mm, traits sous 0,13 mm (regroupés par épaisseur), textes de cote qui se chevauchent
  (boîte approchée en Helvetica), fenêtres hors du cadre, hachures trop denses, caractères absents de la police. Elle
  tourne avant chaque émission (PDF, jeu PDF, SVG, fichier hors ligne) et par Maj+M, T. Un défaut ouvre la liste :
  « Aller au défaut » encadre la zone sur l'aperçu (feuille choisie au besoin), « Émettre quand même », « Revenir
  corriger ». Rien n'est corrigé. Une hachure trop dense reste refusée pour le PDF (règle d'avant). Le DXF n'est pas
  contrôlé (autre panneau).
- Fichier hors ligne : un `.html` seul, sans réseau ni compte ni ressource externe : la feuille en SVG millimétrique, un
  calque par case à cocher, zoom (boutons, Ctrl + molette, Ajuster) et recherche de texte sans casse ni accents. Les
  libellés suivent la langue de l'interface.

## D3a : nature de la vue, plan d'étage, hauteurs locales, sections ouvertes, selon l'échelle (point 69)
- Nature de la vue : réglage de la fenêtre (pastilles, sans raccourci), « Scène » ou « Plan d'étage » dans ce lot ; les
  autres natures (Coupe, Détail, Axonométrie, Profil, Toiture) arrivent avec D3b à D3d. Une fenêtre sans nature reste une
  scène : les documents antérieurs sont inchangés. Les élévations développées gardent leur bloc propre.
- Plan d'étage : niveau choisi (le plus bas par défaut au passage en plan d'étage) ; coupe à altitude + hauteur de coupe
  (celle du niveau, 1,10 m par défaut, modifiable par fenêtre) ; dessous vu jusqu'au niveau ; éléments au-dessus en tirets
  (classe « caché ») jusqu'à 2,80 m, réglage de dessin. Le dessus d'un élément coupé n'est pas redessiné en tirets ; dessus
  et dessous d'un élément haut ne donnent qu'un trait. Scène et plan de coupe de la fenêtre sont ignorés (champs masqués).
  Titre : nom du niveau.
- Hauteurs locales : zones rectangulaires, saisies en mètres (« x1 ; y1 ; x2 ; y2 ») ou dessinées sur l'aperçu par deux
  coins ; elles partent de la hauteur de la fenêtre. **Écarts** : pas de contour quelconque ni de dessin dans la vue 3D
  (rectangle seulement) ; le poché suit la zone qui contient son centre (pas de découpe booléenne des boucles), les traits
  sont découpés exactement au bord de zone. Bord de zone à l'aperçu seulement. 16 zones au plus.
- Sections ouvertes : un contour coupé non fermé est prolongé par ses deux bouts, jamais poché ; tracé en rouge à
  l'aperçu (cercles tiretés aux extrémités), compté dans la fenêtre et au contrôle de lisibilité (genre
  « section-ouverte », « Aller au défaut »). Le PDF ne le montre pas.
- Selon l'échelle : détail omis par fenêtre (0 à 5 mm papier ; 0,2 mm par défaut en plan d'étage, 0 sinon) : un groupe de
  traits reliés plus petit que le seuil est omis. Échelle maximale par balise (`echelleMax`, série des échelles), portée
  par la balise et le gabarit d'agence : au-delà, traits, poché et cotes de la balise sont cachés. **Écart** : le seuil de
  détail omis n'est pas encore une valeur du gabarit (fenêtre seulement). Le modèle ne change jamais.
- Recette : `apps/web/e2e/planche-vues-derivees.mjs` ; captures `analyses/familles/C2-Presentation/captures/d3a/`.

## D3b : coupe de feuille, coupe décrochée, terrain, gabarit de la coupe de rue, détail lié (point 69)
- Nature « Coupe » : réglage de la fenêtre (pastille, sans raccourci), offerte dès qu'un plan de coupe existe ; le premier
  plan est pris par défaut. Titre : noms des plans (« Plan 1 + Plan 2 »). Scène et plan de coupe de la fenêtre sont
  ignorés (champs masqués). Profondeur de vue par fenêtre (m), celle du plan sinon.
- Coupe décrochée : jusqu'à quatre plans **parallèles et de même sens**, cochés (la maquette montrait une liste
  déroulante) ; sinon refus « Plans de coupe : parallèles, de même sens, quatre au plus. ». Chaque plan garde sa bande
  le long de la coupe, triée selon son étendue. **Écarts** : le poché suit la bande qui contient son centre (pas de
  découpe booléenne au changement de bande) ; le symbole de coupe brisée sur le plan de repérage n'est pas tracé : il
  vient avec les repères de D4b.
- Terrain : balises désignées par fenêtre (terrain naturel, terrain fini), deux balises distinctes de la scène. Les
  coupes ouvertes de faces portant la balise TN sont tracées en tirets, celles de TF en trait de coupe. Sans
  désignation, rien n'est distingué et l'aide le dit. Aucun terrain n'est inventé.
- Gabarit de la coupe de rue : lignes saisies dans la fenêtre Coupe (hauteur limite, retrait, prospect H/L avec pied),
  **chacune avec sa source** ; sans source, tracée en tirets et écrite « non évaluée ». Aucune règle ni valeur n'est
  fournie par Fadi. La fenêtre s'agrandit pour contenir les lignes (marge 0,5 m). **Écart** : la coupe de rue n'est pas
  une nature à part : c'est une coupe qui porte un gabarit ; le cartouche ne reprend pas encore la mention.
- Détail lié : Maj+M, C (« Extraire un détail », icône propre, barre Feuilles) sur une fenêtre Coupe ou Plan d'étage ;
  cadre dessiné sur l'aperçu par deux coins ; fenêtre « Détail n, lié à la fenêtre m » au 1:5, posée à droite de la
  source, ou dessous si elle n'y tient pas ; repère tracé sur la source (cadre tireté, cercle repère / numéro de feuille).
  La source est un réglage du détail (bouton « Choisir la source ») ; supprimer la source supprime ses détails, en un pas.
  **Écarts** : pas de tableau « Détails tirés de cette fenêtre » dans la fenêtre source (le repère est sur le dessin) ;
  le dessin 2D posé sur le détail (isolant, annotations) vient avec D5 « Planche liée au modèle ».
- Recette : `apps/web/e2e/planche-coupes-details.mjs` ; captures `analyses/familles/C2-Presentation/captures/d3b/`.

## D3c : axonométries, coupe perspective pochée (point 69)
- Nature « Axonométrie » (réglage de la fenêtre, sans raccourci) : isométrique par défaut ; cavalière (fuyantes à 30°,
  45° ou 60°, rapport 0,5 ou 1), planométrique (plan tourné 30°/60° ou 45°/45°, verticales 1 ou 2/3), isométrique (axes
  à 30°, vraie grandeur sur les axes), dimétrique 7°/42° (x réduit de moitié). Conventions de dessin normalisées, aucune
  donnée de projet. Dessin vectoriel au trait caché (tirets), par transformation linéaire du modèle puis projection
  parallèle. Titre : genre et réglages ; ligne d'échelle suivie de « sur les axes » (« sur x et z », « sur le plan »,
  « sur y et z »). Pas de cotes dans une axonométrie. **Écarts** : isométrique et dimétrique sont des axonométries de
  dessin (axes vraie grandeur), pas des projections orthogonales réduites ; pas d'éclaté à la feuille (l'éclaté reste à
  l'écran).
- Nature « Coupe perspective » : une scène en perspective (œil, cible, champ vertical) et un plan de coupe ; la tranche
  coupée est en aplat noir (défaut) ou gris, jamais hachurée ; traits cachés éliminés. La cible garde sa vraie grandeur ;
  le titre n'écrit pas d'échelle et la fenêtre ne compte pas dans les échelles du cartouche (l'échelle de la fenêtre ne
  règle que la taille sur le papier). Offerte dès qu'une scène en perspective et un plan existent ; sinon l'aide le dit.
  **Écarts** : le champ latéral retenu est 1,5 fois le champ vertical (la scène n'enregistre pas le rapport de l'écran) ;
  une face qui passe derrière l'œil n'occulte rien ; le PDF et le SVG gardent l'aplat noir, le DXF le rend en aplat gris
  (couleur 9).
- Recette : `apps/web/e2e/planche-axonometries.mjs` ; captures `analyses/familles/C2-Presentation/captures/d3c/`.

## D3d : profil en long et profils en travers, plan de toiture (point 69)
- Commande « Profil en long » (porte Maj+M, lettre N, icône et bouton de la barre du panneau Feuilles) : nouvelle
  fenêtre de nature « Profil » sur la chaîne d'arêtes sélectionnée, à 1:100. Coupe verticale le long de chaque segment,
  dépliée en distance cumulée ; points P1…Pn repérés ; tableau sous le dessin (point, distance, z relatif, altitude).
  Altitude = altitude de l'Emplacement + z ; Emplacement sans altitude → « non évaluée ». Référence altimétrique écrite
  seulement si elle est saisie. Profils en travers optionnels (pas et largeur saisis, rien par défaut), posés à droite
  du profil en long, étiquetés « Tn · s m ». **Écarts** : pas d'exagération verticale (même échelle en long et en
  hauteur) ; le chemin se prend sur les arêtes du contexte racine seulement ; la chaîne se lit depuis son extrémité la
  plus à l'ouest ; une chaîne perdue (arête effacée) passe en erreur nommée.
- Nature « Toiture » (réglage de la fenêtre, sans raccourci) : vue de dessus au trait caché ; faces de toit = normale
  vers le haut et pente lisible (≥ 0,5 %), pente lue sur la géométrie, en % (défaut) ou en degrés, flèche dans le sens
  de l'écoulement ; arêtes nommées faîtage, noue, arêtier, égout ; descentes (EP) tirées d'une balise désignée,
  sinon aucune. **Écarts** : les rives (arête inclinée bordant une seule face de toit) ne sont pas nommées ; une
  descente n'est lue que sur une arête quasi verticale portant la balise ; une face de toit retournée (normale vers le
  bas) n'est pas annotée ; les étiquettes s'écartent du trait d'un écart fixe sur le papier (1,2 mm).
- Recette : `apps/web/e2e/planche-profils-toiture.mjs` ; captures `analyses/familles/C2-Presentation/captures/d3d/`.

## D4a : cotation sur la feuille (point 70, lot D4a)
- Cotes du modèle reprises dans chaque fenêtre plane (réglage « Reprendre les cotes du modèle », coché par défaut) :
  une cote parallèle au plan de la vue est dessinée en vraie grandeur ; une cote vue en raccourci n'est pas dessinée et
  est listée « non reprise ». **Écarts** : la reprise ne vaut que pour les vues planes (dessus, coupe, élévation) ;
  l'axonométrie et la coupe perspective n'en reprennent aucune.
- « Coter dans la fenêtre » (porte Maj+M, Maj+D) : deux sommets du modèle touchés sur l'aperçu, la cote est mesurée
  dans la vue et n'existe que sur la feuille (rien dans le modèle 3D). Une cote dont un sommet a disparu est
  « orpheline », comptée, et retirable. **Écarts** : seuls les sommets du contexte racine sont offerts (au plus
  2 000) ; deux sommets superposés dans la vue n'offrent qu'une accroche ; le décalage de la cote est fixe sur le
  papier (8 mm), sans glisser.
- « Coter les niveaux » (porte Maj+M, Q), sur une coupe : verticale choisie sur l'aperçu ; arrêts aux traits
  horizontaux coupés ou vus qu'elle traverse et aux niveaux déclarés, cotes partielles, cote totale, cotes de niveau
  avec le nom du niveau. « Hauteur depuis le TN » (réglage de la coupe) : TN lu sur un terrain désigné, sinon
  « non évaluée », rien supposé. **Écarts** : la verticale est enregistrée au millimètre (tolérance de 1,5 mm sur
  l'about d'un trait) ; les textes de la chaîne se placent à gauche de la verticale sans évitement.
- « Cote de contrôle » (porte Maj+M, Maj+K) sur l'arête sélectionnée : valeur lue dans le modèle, nom, formule et
  source saisis (aucune règle fournie par Fadi) ; dessinée sur les vues de dessus avec son nom ; le toucher montre
  les deux points, la référence altimétrique (altitude de l'Emplacement « non renseignée » si absente), la formule et
  la source. **Écarts** : la cote de contrôle ne juge rien (aucune comparaison à un seuil) ; elle n'est dessinée que
  sur les vues de dessus.
- Un texte posé sous le dessin (cote de contrôle, cote de la feuille) repousse le titre de la fenêtre.
- Recette : `apps/web/e2e/planche-cotes-feuille.mjs` ; captures `analyses/familles/C2-Presentation/captures/d4a/`.

## D4b : repères, étiquettes de baies, escaliers, files de trame, police (point 70, lot D4b)
- Réglages de la fenêtre (puces « Annotations de la vue », sans raccourci) : repères de coupe (actifs par défaut, à
  retirer), étiquettes de baies, escaliers, files de trame.
- Repères de coupe et de détail liés : chaque coupe de feuille reçoit une lettre (A, B… AA) et le numéro de la feuille
  qui la porte ; les deux bouts de la coupe sont tracés sur les vues en plan avec bulle, lettre, numéro et flèche du sens
  de vue. **Écarts** : une coupe décrochée est tracée comme ses plans successifs, en traits pleins par plan, sans les
  retours du décrochement ; la lettre n'est pas reprise dans le titre de la coupe.
- Étiquettes de baies : « repère · largeur×hauteur » en centimètres, allège en dessous ; le repère est un champ
  facultatif de la baie, saisi dans le tableau des baies d'Info entité (16 caractères au plus), « ? » sans repère.
  **Écarts** : pas de cadre autour de l'étiquette ; elle se place au-dessus de la baie sans évitement.
- Escalier en plan : contremarches, ligne de foulée numérotée (1 et n), coupe oblique à la hauteur de coupe, partie
  haute en tirets, flèche de montée ; un clic sur la flèche de l'aperçu inverse le sens pour cette fenêtre seule.
- Files de trame : un guide (droite ou segment) nommé dans Info entité (8 caractères au plus, nom unique) devient une
  file ; tracée en trait d'axe sur les vues en plan, bulle en haut pour une file verticale sur le papier, à gauche pour
  une file horizontale, rognée au bord du dessin ; en coupe, verticale au point de percée du plan. **Écarts** : une chaîne
  de cotes ne part pas encore d'une file ; la numérotation suit le nom saisi, sans renumérotation automatique.
- Police, hauteur, alignement : champs d'Info entité pour un ou plusieurs textes et cotes (valeur mixte « — »,
  changement en un pas) ; polices de l'application seulement (sans empattement, avec empattement, chasse fixe) ;
  hauteurs de la série ISO 3098. **Écarts** : l'aperçu SVG suit la police ; le PDF et le DXF gardent Helvetica ; la vue
  3D suit police, taille relative et alignement sur l'étiquette.
- Recette : `apps/web/e2e/planche-annotations-vues.mjs` ; captures `analyses/familles/C2-Presentation/captures/d4b/`.

## D4c : points coordonnés, carroyage, notes repérées, surfaces hachurées, symboles 2D (point 70, lot D4c)
- Commandes dans la porte Maj+M : Point coordonné (Y), Note repérée (Z), Hachurer une surface (Maj+H), Poser un symbole
  (Maj+S) ; chacune ouvre un mode sur l'aperçu de la feuille, fermé par « Terminer ». Carroyage : puce de la fenêtre
  (vue de dessus et plan d'étage), sans raccourci.
- Points coordonnés (212) : un sommet du modèle touché sur l'aperçu reçoit le numéro suivant (P1, P2…) ; un point retiré
  garde la place de son numéro. Tableau posé d'un toucher, en repère local ou projeté ; le projeté est refusé sans point
  de base déclaré ; H « non évaluée » sans altitude de référence. Export CSV (séparateur « ; », système et origine en
  première ligne). **Écarts** : seuls les sommets du modèle s'accrochent (pas un point libre ni un point d'arête) ; le
  tableau ne se déplace qu'en le reposant.
- Carroyage (110) : croisillons et valeurs E, N au cadre de la fenêtre, pas de 10, 50 ou 100 m selon l'échelle ; sans
  point de base : « système non déclaré », rien tracé. **Écart** : le pas suit l'échelle, il ne se choisit pas.
- Notes repérées (R-003) : table des notes du projet (code unique, texte, lot, article facultatif) dans le panneau
  Feuilles ; la note proposée d'office est celle de la matière (ou du type de mur) de l'objet sélectionné ; bulle reliée
  au point visé ; légende de la feuille au-dessus du cartouche, seulement les notes posées, par lot, « article non lié »
  sans article. **Écarts** : la bulle se pose à 10 mm du point, sans glisser ; le lien avec un descriptif reste un texte.
- Surfaces hachurées (100) : contour touché dans une fenêtre de dessus (accrochage aux sommets à 2 mm), légende et aire
  calculée (« Emprise · 200,00 m² »), motif du document ou contour seul ; légende, motif et retrait en un pas.
  **Écarts** : pas de prise directe d'une face ; contour sans arc.
- Symboles 2D et flèches (159) : symboles du gabarit d'agence seulement (SVG : ligne, polyligne, polygone, rectangle,
  cercle, chemin droit ; une courbe est ignorée et comptée), taille en mm papier ou en mètres réels à l'échelle de la
  fenêtre touchée ; rotation par pas de 90° ; flèche de principe le long d'une polyligne, pointe au dernier point.
  **Écart** : aucun déplacement à la souris d'un symbole posé (le reposer).
- Recette : `apps/web/e2e/planche-reperage-feuille.mjs` ; captures `analyses/familles/C2-Presentation/captures/d4c/`.
