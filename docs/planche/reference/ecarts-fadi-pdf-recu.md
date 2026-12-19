# Écarts déclarés — PDF reçu (cas 4, lot C4, étape 4)

Maquette : `analyses/catalogue-extensions/cas-4/maquettes/c4-etape-4-pdf-recu.png`. Catalogue : D10-F14-008,
D10-F14-009, D10-S-004.

## Lecture du PDF
- Lecteur écrit pour Fadi (`packages/sandbox-planche-model/src/pdf-recu.ts`), sans bibliothèque : objets directs et
  flux d'objets (PDF 1.5), arbre des pages, MediaBox, Rotate, UserUnit, contenus et formulaires (XObject Form, 8 niveaux
  au plus). Décompression FlateDecode par `inflate.ts` (écrite pour Fadi). Les flux à prédicteur et les autres filtres
  (LZW, ASCII85…) ne sont pas lus : ils sont comptés « non lus » dans la liste des pages, jamais ignorés en silence.
- PDF chiffré : refusé avec motif.
- F15.6 : traits, arcs et courbes reçoivent la couleur de trait lue (gris ou RVB directs) et le type continu/tirets.
  L’option « Regrouper » crée des balises par couleur ou OCG, en séparant les styles différents. Les groupes de même
  calque dont les couleurs diffèrent ont une teinte neutre signalée. Sans regroupement, l’insertion de traits reste
  historique ; les hachures et espacements des tirets de la source ne sont pas repris à l’identique.
- Les OCG simples des ressources sont identifiés par leur dictionnaire, pas seulement par leur nom ; un OCG désactivé
  dans le réglage par défaut est ignoré et compté. Les règles complexes (OCMD), les couleurs CMJN/ICC et motifs de
  couleur spéciaux ne sont pas reconstruits. Un calque non lu n’est pas étiqueté « Sans calque PDF ».
- Aplats f/F/f*, B/B*, b/b* : comptés, repris exclusivement si la case « Reprendre les aplats en faces » est cochée
  (décochée à chaque nouveau fichier). Les boucles polygonales simples gardent les trous et l’orientation de remplissage.
  Béziers, contacts/croisements, transparence/fusion, couleur inconnue ou découpe partielle sont signalés mais pas
  reconstruits. Budget par peinture : 256 sommets ; budget cumulé : 500 000 comparaisons estimées par page et
  256 peintures remplies. Un dépassement est signalé sans pose partielle du contour concerné.
- Les épaisseurs de trait, la phase et la longueur exacte des tirets, la transparence des traits et le réexport OCG
  ne sont pas repris. Les aplats sélectionnés sont des faces géométriques, pas une image raster ;
  l’ordre de peinture PDF n’est pas garanti entre deux faces coplanaires superposées.
- Arcs : une courbe de Bézier qui suit un cercle à 0,05 mm papier près devient un vrai arc ; les arcs consécutifs d'un
  même cercle sont réunis (un cercle en quatre courbes redevient un cercle). Les ellipses et courbes libres sont posées
  en segments (4 à 32 par courbe), comptées.
- Textes : relevés seulement pour proposer l'échelle ; ils ne sont pas insérés. Les polices à codage propre (CID) ne
  donnent pas de texte lisible : l'échelle n'est alors pas proposée d'après le texte.
- Au-delà de 200 000 traits, la page n'est pas insérable (motif affiché) ; l'aperçu s'arrête à 30 000 traits, tous
  sont insérés.

## Échelle
- Proposée d'après le texte de la page (« 1:100 », « 1/50 », « 1 : 1 000 » ; la plus fréquente) ou d'après la barre
  d'échelle **pointée** : deux clics sur l'aperçu et la longueur réelle tapée. La barre graphique n'est pas reconnue
  automatiquement (écart à « échelle proposée d'après la barre d'échelle ») : la personne la pointe.
- Rien n'est inséré ni posé avant « Confirmer l'échelle » ; priorité : échelle tapée, puis barre pointée, puis texte.
- La concordance barre / texte est jugée à 1 % près.

## Insertion
- Une page = un groupe nommé « fichier · p. n », décrit par le fichier, la page, l'échelle et l'empreinte de l'original
  archivé. Arêtes à l'altitude du niveau choisi, à partir de l'origine saisie ; pas de rotation à l'insertion (elle se
  fait ensuite avec l'outil Rotation).
- Le groupe de page contient les sous-groupes de balises, ce qui garde des tracés superposés de styles distincts.
  Les faces d’aplat sont séparées des faces que les contours créaient déjà dans l’insertion d’arêtes historique.
  Origine, échelle, hauteur de niveau, provenance du PDF archivé et annulation unique restent communes.
- Les arêtes suivent les règles de la Planche (découpe aux croisements, faces automatiques) : un plan très chargé est
  lent à insérer (même limite que l'insertion d'un plan DXF au-delà de 5 000 traits).
- Mesure sur tablette : sur l'aperçu, deux clics accrochés aux extrémités des traits et des arcs ; longueur à l'échelle
  confirmée, sinon en millimètres papier.

## Page scannée
- Image JPEG (DCTDecode) ou pixels 8 bits gris / RVB (FlateDecode) ; les autres codages (JBIG2, CCITT, JPEG 2000) ne
  sont pas lus (comptés). La plus grande image de la page est posée comme un fond de l'étape 1, à l'échelle confirmée,
  calée et non verrouillée ; une image déformée ou en miroir est refusée.
- Le PDF d'origine est archivé tel quel en base (table `sandbox_references_fichiers`, format `pdf`) ; l'image extraite
  est archivée comme original du fond (`/sandbox/fonds`).
- Raccourcis en deux temps : P (panneau), Maj+P, E, B, Maj+E, I, F après Ctrl+Maj+Espace.


## Recette F15.6 pour intégration
- Témoin synthétique PDF 1.5 : apps/web/e2e/fixtures/f156-temoin-reception.b64 (PDF décodé SHA-256
  5f5f51d29b8bcb3d803b289144eb2a0d247c74436ffb46d642ee80afb9fe0cf9). Deux OCG aux couleurs croisées,
  tirets, cercle, boucle à trou, forme remplie et tracée, transparence refusée. Aucun extrait tiers.
- Suite modèle : pdf-recu.test.ts et pdf-finitions.test.ts. Navigateur : planche-pdf-recu-finitions.mjs,
  à côté de la recette planche-pdf-recu.mjs dans la tranche Planche.
- Ligne proposée à celui qui intègre la CI : OUT=atelier-captures/planche-pdf-recu-finitions node
  apps/web/e2e/planche-pdf-recu-finitions.mjs 2>&1 | tee -a e2e.log
- Ajouter apps/web/e2e/planche-pdf-recu-finitions.mjs à E2E_DEFAUT à côté du PDF reçu historique ; garder les deux recettes.
