# Écarts Fadi — scène de présentation (cas 4 du catalogue des extensions, lot C2, volet P, étape 2)

Référence de la commande « Préparer la scène » de la Planche (« C2 Note 1 » du 29 novembre 2026, volet P, étape 2 ;
maquette `C2-Presentation/maquettes/c2-p2-scene-presentation.png`, point 58 validé le 29 novembre 2026 sous délégation du
maître d'ouvrage ; décisions : deux versions, complète et allégée à 30 000 triangles et 2 cm d'écart au plus ; .glb pour
Blender ; meshopt plutôt que Draco ; KTX2 renvoyé à F12). L'outil de référence n'a pas de scène de présentation : la
commande est propre à Fadi, hors catalogue (exclue nommément du contrôle du catalogue dans `registre-sandbox.test.ts`).

## § 1 — Commandes, panneau, fichier

- **Préparer la scène** : Ctrl+Maj+Espace, Maj+M, G (famille « Matières et rendu » ; icône et entrée dans Outils, panneau
  « Scène de présentation »). **Télécharger (.glb)** : Maj+M, Maj+G, dans le panneau. Rien n'est écrit dans la Planche.
- **Scène** calculée par `preparerScenePresentation` (paquet `sandbox-planche-model`, pur, reproductible) : la maquette
  écrite par l'export glTF de F15 (hiérarchie, composants, matières, mètres, Y vers le haut) ; une caméra par plan du plan
  de vol **accepté** (aucune s'il n'y en a pas, dit dans le panneau) ; un nœud d'étiquette par local (nom, numéro, niveau,
  surface calculée, `null` = non évaluée) ; `scenes[0].extras.fadi` = format `fadi-scene-presentation/1`, version, plans
  (nature, plage de progression, caméra, texte).
- **Version allégée** : chaque maillage est réduit à sa part du budget (réduction de maillage du cas 4) ; une réduction
  dont l'écart au maillage d'origine dépasse 2 cm est refusée et le maillage gardé tel quel, compté et dit ; un budget
  hors d'atteinte sans dépasser l'écart est dit.
- **Compression** : extension glTF standard `EXT_meshopt_compression` (encodeur meshoptimizer, MIT, chargé à la demande),
  tampon de repli sans données, comme gltfpack ; lue par le décodeur meshopt de Three.js (lecteur, étape 3).

## § 2 — Écarts déclarés

1. **Coordonnées non quantifiées.** La maquette annonce « coordonnées quantifiées et maillages compressés ». La
   compression livrée est sans perte (positions et normales en flottants 32 bits, encodées par meshopt) : la quantification
   (`KHR_mesh_quantization`) change les valeurs et sera reprise avec le lecteur (étape 3), où son effet se voit.
2. **Téléchargement non compressé.** Blender ne lit pas `EXT_meshopt_compression` : « Télécharger (.glb) » écrit la
   version complète sans compression, quel que soit l'interrupteur, qui ne règle que la scène destinée au lecteur.
3. **Petits modèles.** Sur un modèle de quelques triangles, l'en-tête de l'extension pèse plus que le gain : le .glb
   compressé peut être plus lourd (recette : 3 364 octets contre 2 720). Le gain se mesure dès quelques centaines de
   triangles (test `scene-compression.test.ts`).
4. **Calcul dans le fil principal.** La préparation tourne à la demande dans la page (pas de Web Worker) ; elle reste
   courte sous le budget, et sera déplacée si les modèles réels le demandent.
5. **Textures en JPEG ou PNG, pas en KTX2 (FAB-012).** Chaque matière opaque texturée porte son image : 1 024 px de côté
   au plus dans la version complète, 512 px dans l'allégée (FAB-176 : une matière en porte jusqu'à trois), réécrite par le navigateur (coloris compris, métadonnées du
   fichier d'origine non reprises) en JPEG, ou en PNG si l'image est translucide. Le motif garde sa taille réelle et son
   calage. KTX2 demanderait un encodeur que Fadi n'a pas, et Blender ne le lit pas ; il allégerait la mémoire graphique,
   pas le téléchargement. Une matière translucide reste sans image ; une image introuvable laisse la couleur, et le
   panneau la compte. Une surface texturée n'est pas réduite dans la version allégée : elle est comptée avec les
   maillages gardés.

## § 3 — Lumière des pièces (X-357)

- **Case « Calculer la lumière des pièces »**, cochée d'office : à la préparation et à la publication, l'appareil de la
  personne calcule la lumière du ciel et du soleil et ses rebonds (quatre au plus) sur les murs, sols et plafonds, dans des
  fils séparés, avec progression et Annuler. Aucun serveur, aucune carte graphique. Le résultat est une image et des
  coordonnées de plus dans le .glb (`scenes[0].extras.fadi.lumiere`, `TEXCOORD_1`), lues par le lecteur sans calcul.
- **Le soleil est celui de la vue** (date, heure, emplacement et nord du projet). Sans emplacement, le panneau écrit que sa
  direction est indicative. C'est un rendu, **jamais une étude d'éclairage** : le panneau le dit toujours.
- **Le soleil direct n'est pas dans l'image** : le lecteur le dessine en ombre nette, une fois par coupe d'étage. L'image ne
  porte que la lumière indirecte, qui varie lentement ; ses cases font de 0,25 m à ce que permet une carte de 2 048 px.
  Leur finesse vient du bâtiment seul : le relief et les voisins ont leurs propres cases, larges, et portent ombre.
- **Une lumière ne survit pas à ce qu'elle décrit.** Elle est liée au dessin et à une clé d'éclairage (moment, ciel, soleil).
  Le dessin ou le soleil change : elle est recalculée. Le lecteur ignore une carte dont la clé n'est pas la sienne.
- **Le calcul n'empêche jamais de publier** : projet trop grand, échec, soleil bas ou couché, la présentation garde
  l'éclairage ordinaire et le panneau dit pourquoi. Annuler pendant une publication ne publie rien.
- **Couleur renvoyée réduite à 35 %** et **exposition par plan** : choix de rendu, pour qu'un mur coloré ne teinte pas la
  pièce et que la matière choisie reste reconnaissable. La clarté de deux plans ne se compare donc pas.
- **Le grain suit l'exposition** de la pièce : le même partout. **Le halo des baies éclairées est du soir** (maquettes p3a à
  p3c) : de jour, aucune baie n'est éclairée, et un sol clair au soleil voilerait l'image.
- **Copie montrée sans la position du terrain** : elle a sa propre lumière, celle d'un **ciel uniforme, sans soleil**, calculée
  à la publication en ligne après celle de l'auteur (`lumiereSansPosition`, `TEXCOORD_2`). Le relief et les autres objets
  situés n'y font pas d'ombre. Le serveur n'écrit que celle-ci dans la copie, jamais l'image au soleil ni sa clé : deux
  soleils, deux nords ou deux reliefs donnent la même copie, octet pour octet (essai). Un échec de ce second calcul laisse
  la première lumière, et le panneau le dit. De nuit, ni l'une ni l'autre n'est calculée.
- **Sans carte** : le .glb téléchargé et la lecture ouverte avant tout calcul. Le fichier hors ligne porte celle de l'auteur.
- **Face peinte avancée de 3 mm** devant l'ouvrage du même plan, dans la scène seulement : sans cela, les deux se
  mêlaient à l'écran. Le dessin ne change pas.
- **Bords fermés** (X-389), dans la scène seulement : sans cela, des lignes pointillées sombres suivaient les murs sous les
  dalles et les bords des façades. Trois gestes : un ouvrage opaque au ras d'une dalle qu'il dépasse s'arrête 5 cm plus bas,
  dans l'épaisseur de la dalle (une plaque encastrée reste visible) ; les triangles entièrement collés à un autre ouvrage
  opaque ne sont pas écrits ; une arête longue reçoit les sommets des surfaces voisines du même plan. Dans un logiciel qui
  relit le .glb, un ouvrage isolé de ses voisins peut donc montrer une face ouverte là où il les touchait.
  Un objet importé de plus de 50 000 triangles garde ses faces telles quelles : ses bords et ses contacts ne sont pas repris.
- **Rugosité et relief** (FAB-176) : une matière texturée de la bibliothèque peut porter une valeur de rugosité et trois
  images (rugosité, relief, creux ombrés), de même taille réelle, même source et même licence que sa couleur. La scène
  réunit creux et rugosité dans une image (rouge et vert, format glTF) et tourne un relief DirectX dans le sens glTF.
  Fadi ne fournit et n'estime aucune valeur : sans donnée, la matière est « non évaluée » et reste mate. La vue de dessin
  et les plans ne changent pas. Une matière unie ou translucide garde sa seule valeur, sans image.
- **Arrivée** : le bâtiment se cadre dans la place que laissent le titre et la colonne des plans (largeur utile au
  téléphone) ; le plan de vol et les textes ne bougent pas.
