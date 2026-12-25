# Planche en anglais : backlog (22.12.2026)

Suite des lots « Planche en anglais » 1 à 3. Rien ici n'est engagé ; chaque famille sera un lot à part, sur décision.

## Textes du modèle (`packages/sandbox-planche-model`)

Environ 865 textes candidats (avis, refus, libellés), dont 452 de 40 caractères au plus. Ce relevé contient des faux
positifs (messages de développeur, textes jamais affichés). Familles, par nombre de textes :

- Agents et assistants : `agents-planche.ts` (57), `agents-mcp.ts` (23).
- Géométrie et saisie : `geometrie-libre.ts` (42), `saisie-vcb.ts` (41), `inference.ts` (étiquettes anglaises propres au modèle).
- Extensions : `services-extensions.ts` (42), `protocole-extensions.ts` (35), `extensions-sandbox.ts` (18),
  `fichiers-extensions.ts` (13), `saisies-extensions.ts` (11). Pile en attente de fusion : à traiter après elle.
- Échanges et formats : `formats-3d.ts` (40), `gltf-lot.ts` (19), `ifc-structure.ts` (11), `ifc-step.ts` (10).
- Scripts et composants : `scripts.ts` (28), `composants-dynamiques.ts` (27), `composants-l8.ts` (20), `variation.ts` (12).
- Feuilles : `feuilles.ts` (22).
- Escaliers : `escaliers-p118.ts` (16), `escaliers-supports.ts` (12), `escaliers-collisions.ts` (11).
- Analyses : `irradiation.ts` (14), `ombres-capturees.ts` (13), `nuage-points.ts` (13).

## Relevé du 22.12.2026 et lots accordés

Relevé sur la branche réunie : 1 101 littéraux français candidats dans le modèle (plafond, faux positifs compris), 966 à
l'écran, 136 dans un fichier seulement. Ce qui ne part que dans un fichier (en-têtes CSV, propriétés IFC, documents
produits) reste en français. Ordre accordé : A outils, C refus et avis de saisie, D échanges et analyses, E feuilles et
« autres ». Reportés : marque de provenance des noms fournis par Fadi (un nom enregistré s'affiche tel quel, même
« Mur »), extensions (après leur pile), agents (non affichés).

- Lot A, outils : fait. Le relevé brut (« 280 ») comptait les fiches de relevé de l'autre logiciel (`PANNEAUX`, jamais
  affichées) et des morceaux de phrases déjà traduites entières. Restaient 101 textes affichés : conditions des étapes,
  refus et consignes des machines d'outils, formes attendues par Mesures. Essai `lib/i18n/outils-anglais.test.ts`
  (traduction et longueur) ; captures à 390 et 1280 px : `apps/web/e2e/planche-anglais-outils.mjs`, à jouer hors du
  serveur de préproduction.

## Décisions prises, à garder

- Noms d'outils : aucun renommage, ni en français ni en anglais (registre, raccourcis et recettes en dépendent). Quinze
  noms anglais restent proches de ceux de l'autre logiciel.
- En-têtes des CSV et documents produits : en français (D-163, pas d'exception).
- Valeurs entre guillemets : jamais traduites, sans exception (les gabarits « choix de Fadi » du lot 3 sont retirés).

## Laissé tel quel

- Atelier : titres de tableaux et de vues des feuilles (« « {titre} » dépasse le cadre… ») et libellés de paramètres de
  scripts, entre guillemets. L'application ne distingue pas un titre saisi d'un titre fourni : ils ne se traduisent pas.

## Lots C, D et E : tri des textes du modèle (22.12.2026)

Essai : `apps/web/src/lib/i18n/modele-ecran-anglais.test.ts` (une famille par lot, motifs des exceptions dans `HORS`).

- C : composants, scripts, variation, géométrie libre, escaliers (161 textes).
- D : refus de lecture des imports (IFC, STEP, OBJ, STL, glTF, GLB, PLY, 3MF, COLLADA, 3DS, KML), nuages de points, refus
  de la capture d'ombre (100 textes).
- E : bibliothèques et fichiers lus (CSV, XML, courbes) et avis d'écran restants (46 textes).

Restent en français, par décision (D-163) ou parce qu'ils ne sont pas montrés :
- Feuilles (`feuilles.ts`, `reperage-feuille.ts`, `cotes-feuille.ts`, `chantier-feuille-rendu.ts`) : texte dessiné dans la
  feuille, document produit ; aucun message d'écran dans ces fichiers.
- Fichiers produits : en-têtes et propriétés IFC, rapports d'échange et de sortie, hypothèses des rapports d'ombre et
  d'irradiation, CSV (débit, météo), fiche de calage, gabarit SVG, zones thermiques, nomenclature électrique, visionneuse
  hors ligne.
- Noms d'objets et de balises posés par Fadi (« Fixation de poignée », « Volume composé », « Étude solaire »…) : affichés
  tels quels.
- Erreurs de programmation (`RangeError`, symboles internes, registre) et motifs jamais lus par l'interface
  (`qualification-escaliers-ifc.ts`, libellés de profil remplacés par le catalogue).
- Agents (non affichés) et pile des extensions (après sa fusion).

## Clés de `en.json` sans usage, à retirer plus tard

Après le retrait des traces du relevé et des numéros de lot (Planche du module Sandbox et Planche de l'Atelier), ces
clés ne sont plus employées par aucun texte du code. Elles restent pour l'instant : d'autres lots en attente de fusion
modifient `en.json` et peuvent encore s'en servir. À retirer une fois ces fusions faites, après une nouvelle recherche.

- `Cliquez pour créer un guide. | Ctrl = Cycle Lignes de guide/Points de guide/Mesure. | Flèches = Verrouiller/déverrouiller la direction d'inférence.`
- `Cliquez sur l'élément depuis lequel mesurer. | Ctrl = Cycle Lignes de guide/Points de guide/Mesure. | Flèches = Verrouiller/déverrouiller la direction d'inférence.`
- `Double-cliquez, ou cliquez et mesurez, pour créer un point de guide | Ctrl = Cycle Lignes de guide/Points de guide/Mesure. | Flèches = Verrouiller/déverrouiller la direction d'inférence.`
- `Sur une arête : surface des deux côtés (écart Fadi).`
- `Sur une arête : le long de l'arête, pour l'allonger (écart Fadi).`
- `Après le 1er clic : branche verrouillée sur l'axe bleu projeté dans le plan de rotation (lot L18).`
- `Après le 1er clic : branche verrouillée sur l'axe rouge projeté dans le plan de rotation (lot L18).`
- `Après le 1er clic : branche verrouillée sur l'axe vert projeté dans le plan de rotation (lot L18).`
- `Avant le 1er clic : garde le plan du rapporteur tel qu'il est, relâché avec Maj (lot L18).`
- `Clic-clic, pas de glisser. Un seul objet sélectionné montre 24 poignées de rotation sur sa boîte (4 par face) ; un clic sur l'une fait pivoter l'objet autour de la normale de sa face (lot L18, choix Fadi). Après un déplacement, la sélection reste active et le champ garde la saisie. Après une copie, « x3 », « 3x » ou « /3 » crée un réseau ; retaper une distance ré-espace tout le réseau ; la sélection est alors vidée. Un réseau s'annule en un seul pas ; en mode tampon, chaque copie est un pas distinct.`
- `Option Axes : contexte / objet — plans selon les axes propres d'un seul groupe ou composant, par le centre de sa boîte orientée (lot L18).`
- `Option Chevauchement : Refusé (défaut ; une boucle qui se recoupe ou en croise une autre est refusée, nommée) / Autorisé (boucles insérées telles quelles). SketchUp élague par défaut ; Fadi refuse (lot L18).`
- `Retour à l'étape 1, la sélection est conservée. L'angle s'accroche sur les axes. Sans sélection préalable, un clic sur une face ne sélectionne que cette face (la géométrie connectée est étirée). Un glisser depuis le centre définit un axe de rotation quelconque (lot L18, choix Fadi).`
- `poignée de rotation d'un objet sélectionné (choix Fadi, lot L18)`
- `Cliquez sur un élément pour commencer à le déplacer. | Ctrl = Cycle Copier/Tamponner/Déplacer. | Alt = Pliage automatique. | Flèches = Verrouiller/déverrouiller la direction d'inférence.`
- `Option Chevauchement : Refusé (défaut ; une boucle qui se recoupe ou en croise une autre est refusée, nommée) / Autorisé (boucles insérées telles quelles). Fadi refuse par défaut (lot L18).`
- `Ne garde que le volume commun. (d'après la documentation, non observé).`
- `Fusionne en un solide (peut conserver des vides internes). (d'après la documentation, non observé).`
- `Le 1er solide cliqué est l'outil de coupe et disparaît ; le 2e garde le creux. (d'après la documentation, non observé).`
- `Comme Soustraction, mais le 1er solide est conservé. (d'après la documentation, non observé).`
- `Découpe selon les intersections en plusieurs groupes. (d'après la documentation, non observé).`
