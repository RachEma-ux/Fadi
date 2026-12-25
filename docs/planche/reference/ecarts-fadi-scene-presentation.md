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
5. **Textures en JPEG ou PNG, pas en KTX2 (FAB-012).** Chaque matière opaque texturée porte son image : 2 048 px de côté
   au plus dans la version complète, 1 024 px dans l'allégée, réécrite par le navigateur (coloris compris, métadonnées du
   fichier d'origine non reprises) en JPEG, ou en PNG si l'image est translucide. Le motif garde sa taille réelle et son
   calage. KTX2 demanderait un encodeur que Fadi n'a pas, et Blender ne le lit pas ; il allégerait la mémoire graphique,
   pas le téléchargement. Une matière translucide reste sans image ; une image introuvable laisse la couleur, et le
   panneau la compte. Une surface texturée n'est pas réduite dans la version allégée : elle est comptée avec les
   maillages gardés.
