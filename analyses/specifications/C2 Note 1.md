# C2 Note 1

*29 novembre 2026, Roch. Note de spécification : elle retrace une étape de l'évolution des spécifications. Les validations officielles restent celles du chat de projet. Lot C2 du cas 4 ; suite d'[Assistant Note 1](Assistant%20Note%201.md) et d'[Igloo Note 1](Igloo%20Note%201.md).*

## D'où l'on part
- Dans la feuille de route, **C2 = « rendu vectoriel, documentation et présentation » (82 entrées)**, presque toutes de documentation 2D : échelles, planches et PDF, cotes, coupes, indices de révision, pièces du permis, chantier.
- Le 29.11 (22 h), Roch dégèle C2 avec un but nouveau : **une présentation 3D animée du niveau d'igloo.inc**, tirée du vrai bâtiment (capacité 5 d'Assistant Note 1). Dans le catalogue, seules trois entrées s'en approchent : D8-F12-039 rendu réaliste dans le navigateur, D7-F11-075 planche de présentation, D7-F11-144 planche consultable hors ligne.
- C2 a donc **deux volets** : P, la présentation 3D (nouveau) ; D, la documentation vectorielle (les 82 entrées).

## Volet P : présentation 3D animée
Principe retenu de l'étude igloo.inc : une seule **progression** de 0 à 1, pilotée par le défilement ou le doigt, lissée ; chaque scène occupe une plage de cette progression. La page ne défile pas, la caméra avance.

Étapes proposées, une maquette validée avant chaque code :
1. **Plan de vol** : depuis le plan, la Planche propose le parcours caméra scène par scène (approche extérieure, entrée, pièce par pièce, vue finale), présenté comme un story-board à accepter ou corriger. Rien n'est inventé : seules les pièces du modèle existent. Nombre de scènes libre : environ une par pièce importante (6 à 12 en général) ; avertissement au-delà de 20 (page lourde sur téléphone). Modèle incomplet (pièce sans nom, par exemple) : la scène est sautée et l'assistant le signale.
2. **Export de scène** : le bâtiment allégé et compressé (glTF, Draco, KTX2), à partir des outils de F15 (export glTF, réduction de maillage).
3. **Lecteur de présentation** : page web Three.js, progression unique (courbes et lissage écrits dans le dépôt, sans GSAP : proposition du fil C2, à valider), étiquettes nettes des pièces (nom et surface, tirés du modèle) et un texte libre court et facultatif par scène, que l'assistant peut proposer. Navigation : défilement et doigt, plus des boutons discrets « précédent / suivant » et les flèches du clavier (réunion client, accessibilité). Fluidité cible : 30 images par seconde sur un téléphone moyen, version allégée sinon ; chargement progressif.
4. **Ambiance** : lumière d'environnement, matières (F12), bloom léger, étalonnage, grain ; **son : oui** (décision de Roch, 29.11 22 h 23), une ambiance sonore par scène, prise dans une petite bibliothèque libre de droits fournie (vent, intérieur, pas, ville) ou dans les fichiers de l'auteur. Entrées du catalogue rattachées : D8-F12-039 (rendu réaliste progressif dans le navigateur), D8-F13-017 (texture à la taille réelle de son motif).
5. **Partage** : **pas de partage public** (décision de Roch, 29.11 22 h 23) ; la présentation reste dans le compte : lien en lecture seule réservé aux membres, figé à une version, et fichier unique ouvrable hors ligne (rejoint D7-F11-114 et D7-F11-144 du volet D).
6. **Assistant** (F23) : il voit la présentation, propose le plan de vol, fait le rendu, regarde, corrige jusqu'à trois fois, puis montre.
7. **Rendus lourds** : Blender pour les images et vidéos de qualité (Blender Note 1), plus tard sur serveur GPU.

## Volet D : documentation vectorielle (80 entrées en 8 étapes)
Découpage du 29.11.2026, dans l'ordre ; chaque étape aura sa maquette validée avant le code. Il part du plan vectoriel et des planches PDF de C0 (D7-F11-006, -011, -013). Les deux entrées de rendu (D8-F12-039, D8-F13-017) sont rangées dans le volet P.

1. **Échelle et planche à l'échelle** (13) · D7-F11-063, -204, -033, -062, -149, -102, -194, -116, -125, -205, -198, S-D7-1, S-D7-2 : échelle normalisée inscrite sous la vue ; unité, précision et plumes selon l'échelle ; textes ISO 3098 et symboles à hauteur papier constante ; impression exacte depuis le navigateur ; échelle déclarée dans le PDF et mire de contrôle ; gabarit ISO 5457 et formats allongés.
2. **Sorties de fichiers** (10) · D7-F11-010, -175, -077, -206, -213, -167, -144, -162, -184, -148 : SVG en millimètres papier ; PDF à calques par balise et police française ; noir et blanc, demi-teinte ; calques ISO 13567 ; fichier unique hors ligne ; rendu croquis ; style « plan de permis » ; alerte de lisibilité avant émission.
3. **Vues dérivées** (13) · D7-F11-016, D7-S-003, D7-F11-073, -046, -060, -168, -134, D8-F12-081, D7-F11-220, -208, -232, -003, -065 : plan d'étage par coupe horizontale et hauteur locale ; coupes (terrain naturel et fini, à décrochement, perspective pochée, de rue) ; détail lié ; axonométries ; profils en long ; plan de toiture ; sections ouvertes signalées ; objet représenté selon l'échelle.
4. **Cotation et annotation** (15) · D7-F11-154, D7-R-015, D7-F11-074, -145, -047, -195, -190, -197, -159, -186, -212, -110, D7-R-003, D7-F11-179, -100 : cotes 3D reprises en 2D, chaînes verticales, hauteur depuis le terrain naturel, cotes de contrôle ; repères de coupe et de détail ; étiquettes de baies, escaliers, trames, traits d'axe ; points coordonnés et carroyage Lambert 93 ; notes repérées ; hachures avec surface.
5. **Planche liée au modèle** (10) · D7-F11-014, -067, -069, -115, -075, -172, D7-R-010, D7-S-002, D7-S-012, D7-F11-097 : cartouche rempli, tableau lié, vue périmée signalée, mesure sur planche publiée, planche de présentation, dessin 2D hors modèle, détails types d'agence, jeu de planches automatique, 3D + plan + coupe côte à côte, guide jusqu'à la première planche.
6. **Indices et révisions** (7) · D7-F11-050, -120, -049, -118, -155, -124, -114 : nuages de révision automatiques et indicés, comparaison de deux indices, QR « indice en vigueur », existant / démoli / construit, visa en ligne, lien de consultation figé à l'indice (réservé aux membres, décision de Roch).
7. **Pièces du permis et plans thématiques** (7) · D7-S-008, N-D7-1, D7-F11-233, -171, -235, -217, -165 : modèles PC2, PC3, PC5 ; permis modificatif ; cloisonnement et revêtements ; réservations ; métré coloré ; analyse de site ; planche d'ensoleillement.
8. **Chantier, revue et variantes** (5) · D7-F11-150, -146, -122, D8-F12-058, D7-F11-140 : photo épinglée, procès-verbal de réserves, remarque de revue, variantes côte à côte (vues et plans synchronisés).

## Maquettes
Fil C2 : `analyses/catalogue-extensions/cas-4/maquettes/c2/` (p1a, p1b plan de vol ; p3a à p3c lecteur et ambiance ; p5 partage), lettres proposées Maj+M F, J, U ; validation dans le chat de projet.

## Décisions de Roch (29.11.2026)
- 22 h 23 : pas de partage public ; son oui.
- 22 h 31 : accord sur les recommandations : présentation d'abord, puis documentation ; sons fournis et sons de l'auteur ; nom et surface automatiques plus texte libre facultatif ; défilement, doigt, boutons et clavier ; nombre de scènes libre avec avertissement au-delà de 20 ; 30 images/s sur téléphone moyen ; scène sautée et signalée si le modèle est incomplet.
