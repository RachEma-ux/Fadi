# Fadi — Journal

Une ligne par session : date, sujet, résultat, lien. Les sessions Claude Code des fils de fusion sont consignées
dans le dépôt (STATUS.md des chantiers), pas ici.

| Date | Sujet | Résultat | Conversation |
|---|---|---|---|
| 05.10.2026 | Lot 118 et skills Maroc | Données P.118 retrouvées dans le dépôt (KMZ, règlement zone I5) ; emprise max 673 m², ~2 690 m² de plancher | [lien](https://claude.ai/chat/1a7a049e-7b21-427e-8abc-a7c82bcc090d) |
| 06.10.2026 | Cahier des charges Atelier architecture | Cahier « plan de dessin » à la SketchUp, 7 phases, non-régression | [lien](https://claude.ai/chat/0fc4b11a-967e-4371-8fba-7de3de1c4f0d) · [suite](https://claude.ai/chat/fadd601f-e62f-46a4-98a1-ffc197bcab36) |
| 10.10.2026 | Structure des outils de la Planche | Analyse V1 / V2 du cahier : garder la V1 comme référence | [lien](https://claude.ai/chat/8b1885a3-9787-4ce0-a93d-d356e9f55f86) |
| 20.10.2026 | Console du Studio | Console, Sandbox, enregistrement dans un projet ; PR #210 et #211 fusionnées | [lien](https://claude.ai/chat/c1420fef-c0b5-4d4c-ad9e-f8a881723018) |
| 22.10.2026 | Règles communes de collaboration | Plan C0 à C7 pour Claude Code | [lien](https://claude.ai/chat/241a550d-5410-456f-8159-801093b16f8f) |
| 22.10.2026 | Temps réel | Plan RTC-0 à RTC-7 ; faces blanches de la Planche du Sandbox (PR #254) | [lien](https://claude.ai/chat/490dbaf2-0552-4e62-a1e2-6ac3190b6a82) |
| 23.10.2026 | Gestion des comptes | Plan UM, décisions D-1 à D-7, amendement schémas et rôles | [lien](https://claude.ai/chat/135ea646-ed8d-4748-b2ab-70c434e34639) |
| 23.10.2026 | Outils SketchUp et menu de la Planche | Audit des écarts, corrections fusionnées | [lien](https://claude.ai/chat/f9359371-0c1c-4742-ae1a-264615be758b) |
| 26.10.2026 | GeoData et HCP | Analyse, droits CC BY 4.0, plan en 7 lots, 4 décisions | [lien](https://claude.ai/chat/e99e1105-162e-4e9e-884d-2d16e842f44b) |
| 30.10.2026 | Analyse FeenWay | Concurrent marocain ; recherche vocale en darija, indice de prix | [lien](https://claude.ai/chat/bf866aa1-5ee4-47bc-8c9d-0b3ee6fc1100) |
| 28.11.2026 | Organisation Claude HQ | Dossier Fadi complété dans Drive à partir du dépôt et des conversations | Cette conversation |
| 27-28.11.2026 | Capitaliser l'expérience GitHub | Bilan chiffré (411 PR, 2 539 CI), décisions ADR-GIT-01 à 15, fiches RB-01 à 10 ; skill refondu en fichier central neutre `Skills/github-skill.md` (instructions avec renvoi au cas source, ordre des tâches, détail des cas), alimenté par `00-Pilotage/GithubExpSkill.md` (E-FADI-01 à 23) ; skill du compte github-skill enregistré ; consolidation hebdomadaire le lundi 6 h 43 | Fil « Capitaliser l'expérience GitHub en un skill » (projet Planche) |

28.11 19 h 40 — Cas 3 clos côté livraison : protocole 1.8 et lots 4 et 5 fusionnés (main be72c61), six remarques de Codex corrigées ; la file de fusion passe au fil du cas 4 (#542, #543, #546). Cas 2 clos : 8 lots fusionnés (#530 dernier, 18 h 32).

28.11 22 h 30 — Fichiers de pilotage : le dépôt devient la source (`analyses/capitalisation/hq/00-Pilotage/`, règle 8 de Claude HQ) ; synchronisation Drive en fin de session pour les seuls projets modifiés (outil `diff-hq.sh`) ; grille de contrôle des règles de CLAUDE.md (`CONTROLE-CLAUDE-MD.md`). Fil « Automatiser la mise à jour des fichiers du projet ».

29.11 4 h 51 — Écart 8 de l'audit des extensions : bibliothèque d'éléments en base (tables `sandbox_bibliotheque_*`, import CSV sourcé jugé avant l'ajout, fichiers archivés, `GET /sandbox/bibliotheque`, panneau Maj+B, L, pose par les outils Mur et Baie), maquettes validées par Roch, PR #566. Écart 7 : option A retenue (Planches du compte sur le serveur). Fil « Vérifier côté serveur et cataloguer les éléments ».

29.11 9 h 05 — Lot C1 du cas 4, étapes 4 et 5 fusionnées : dalle (#569), toiture (#570), escalier droit (#571), variantes nommées (#572) ; main verte sur 638a2c7. Étape 7 « Raccord des murs » (couches, croix, nœuds signalés, suivi du mur déplacé) en PR. Fil « Faire évoluer le noyau ou l'hôte (cas 4) ».

29.11 12 h 50 — Écart 7 de l'audit des extensions (lot 7) : interface livrée selon les maquettes validées (Informations, conflit, refus), première synchronisation des Planches locales, reprise hors ligne, retrait du serveur à la suppression ; recette `planche-serveur.mjs` ajoutée à la tranche planche de la CI et à la liste du déployeur ; PR #568 sortie du brouillon.

29.11 14 h 00 — Lot C1 du cas 4, étape 8 « Élévations développées cotées » : modèle (déroulé, côté intérieur, objets jusqu'à la profondeur saisie, numéros de la numérotation en série, sans-numéro signalé, hauteurs depuis le sol fini), panneau et commande Maj+B, V, fenêtre d'élévation sur une feuille cotée au mm ; recette `planche-elevations.mjs` ajoutée à la tranche planche de la CI et à la liste du déployeur. PR après la fusion de #574. Fil « Faire évoluer le noyau ou l'hôte (cas 4) ».

29.11 16 h 45 — Suite C1, point 1 « Contrôle de la maquette bâtiment » : modèle `controle-batiment.ts` (cinq rubriques, relevé sans modification, tolérances `raccord` et `escalier`), section du panneau Contrôle et nettoyage, marques numérotées sur le dessin, parcours, recette `planche-controle-batiment.mjs` (18 contrôles verts en local) ajoutée à la CI et à la liste de la préproduction.

29.11 16 h 00 — Lot C1 du cas 4, étape 6 « Dessiner à plusieurs » : report d'opération dans le modèle, canal et routes des sessions de dessin, commande Maj+B, M, panneau des participants, bandeau de présence, curseurs nommés avec inférence et saisie, tracé en cours, envoi et réception des opérations, annuler / rétablir ses seules opérations ; recette à deux navigateurs `planche-a-plusieurs.mjs` ajoutée à la tranche planche de la CI (pas au déployeur : drapeau absent en préproduction). Fil « Faire évoluer le noyau ou l'hôte (cas 4) ».


29.11 17 h 15 — Suite du lot C1 du cas 4, point 2 « Types de murs en couches » : types dans la Planche (`annotations.typesMurs`), une couche changée reconstruit tous les murs du type en un pas (murs modifiés à la main listés, non reconstruits), remplacement du type d'un ou plusieurs murs dans Info entité (axe, côté de référence, baies, niveau gardés), champ Type dans la barre de l'outil Mur, export IFC en IfcWall + IfcWallType + IfcMaterialLayerSet ; recette `planche-types-murs.mjs` ajoutée à la tranche planche de la CI et à la liste du déployeur.


29.11 19 h 20 — Famille F23 « IA et assistants », lot 0 : catalogue fermé des actions qu'un assistant peut proposer (contrat `planche-actions/1`, dix fonctions de dessin des scripts, schémas typés en mètres et degrés), validation d'une proposition (références « $n », hypothèses), exécution à blanc sans toucher au modèle reçu, bilan créés / modifiés / effacés et portée (`packages/sandbox-planche-model/src/agents-planche.ts`). Modèle pur, aucune interface. Fil « F23 IA et assistants ».

29.11 17 h 35 — Suite du lot C1 du cas 4, point 3 « Scinder et joindre des murs » : modèle `murs-scinder.ts` (coupe à une distance, baies réaffectées à leur place, attributs et niveau gardés, coupe dans une baie refusée ; fusion de murs alignés, mur prolongé ou raccourci jusqu'à l'axe d'un autre, refus dits), rubrique « Cotes à réparer » du contrôle bâtiment, panneaux et commandes Maj+B, K et Maj+B, J, « Scinder… » dans Info entité, point de coupe cliqué sur l'axe ; recette `planche-scinder-joindre.mjs` (16 contrôles verts en local) ajoutée à la CI et à la liste de la préproduction. Branche empilée sur #584 et #582.

29.11 18 h 40 — Suite du lot C1 du cas 4, point 4 « Réduire le maillage » : modèle `maillage-reduction.ts` (contraction de demi-arêtes par quadriques, sommets des arêtes vives et des bords fixes, écart mesuré dans les deux sens, refus 18c), `remplacerContenuDefinition` (18a), travailleur 5 s, panneau et commande Ctrl+Maj+Espace, Maj+I, R ; recette `planche-reduire-maillage.mjs` verte en local ; écarts dans `docs/planche/reference/ecarts-fadi-reduire-maillage.md` (aperçu dessiné et entrée « objet lourd » de Contrôle et nettoyage non livrés). Branche empilée sur le point 3.

29.11 19 h 30 — Famille F04, lot 0 « socle du volume composé » : modèle seul (composer, ouvrir, fermer avec recalcul, recalculer, finaliser ; sources jamais purgées ; lecture et delta contrôlés), recette avec le vrai moteur (12 cas, dont les deux remarques Codex), écarts dans `docs/planche/reference/ecarts-fadi-volume-compose.md`. Maquettes du lot 1 envoyées au coordinateur. (PR #589)

29.11 19 h 40 — Famille F06 Réparation et nettoyage, lot 1 « Préparer un fond DAO : cote choisie, arêtes choisies » : `preparerFondDao` prend une cote (z = 0 par défaut) et un sous-ensemble d'arêtes ; `coteDuPoint` lit la cote d'un point désigné dans le repère de l'import ; outil de pointage `pointage-cote-fond-dao` ; panneau : ligne « Agit sur », champ de cote, commande « Désigner un point », case « Aplatir sur la cote ». Recette `planche-fond-dao-cote.mjs` dans la tranche planche de la CI et dans `E2E_DEFAUT` du déployeur. Fil « F06 Réparation et nettoyage ». (PR #590)

29.11 19 h 50 — F06 lot 1, remarques Codex sur #590 traitées : commande enregistrée `designer-cote-fond-dao` (icône propre, Ctrl+Maj+Espace, Maj+I, H) ; la cote suit le chemin de l'occurrence ouverte (`matriceChemin`) ; une extrémité choisie se soude aussi sur l'intérieur d'une arête non choisie, qui ne bouge pas. Fil « F06 Réparation et nettoyage ». (PR #590)

29.11 20 h 20 — F15 Import/export, lot 4b « Exporter en glTF binaire (.glb) » (demandé par F23, maquettes 4b-a et 4b-b) : `exporterGltf` sans dépendance (hiérarchie, composant écrit une fois, matières, Y vers le haut), commande Maj+I, B, entrée du menu Exporter, format glTF du panneau Exporter, lignes Matières et Composants du rapport ; recette `planche-gltf-export.mjs` (aller-retour par Formats des fabricants) dans la tranche planche de la CI et dans E2E_DEFAUT ; écarts dans `docs/planche/reference/ecarts-fadi-gltf-export.md`. Fil « F15 Import/export, interopérabilité ».

29.11 21 h 00 — Lot C3 du cas 4, étape 1 « Terrain du site » (point 50) : modèle `terrain-site.ts` (plan de lecture par rangs, conversion dessin ↔ WGS 84, contrôle de la référence verticale, triangulation avec lacunes en trous, groupe verrouillé en un pas, altitude au point, grille de cotes NGF), lecture des services de terrain publiés par GeoData sans rien y modifier, panneau et commandes Maj+T, G / A / N, emprise tracée dans la vue ; recette `planche-terrain.mjs` (GeoData simulé) ajoutée à la tranche planche de la CI et à la liste du déployeur ; écarts dans `ecarts-fadi-terrain-site.md`. Fil « Faire évoluer le noyau ou l'hôte (cas 4) ».

29.11 21 h 12 — #584 (types de murs, cas 4 C1) fusionnée, cea290a ; main rouge sur e2e (parcours), studio-espace : l'accueil Studio lisait une donnée en cache de moins de 30 s, étude archivée vue « valide » ; correctif #593 (refetchOnMount « always » et attente de l'état observable). (PR #584, #593)

29.11 21 h 20 — Famille F23 « IA et assistants », lot 1 (points 44 et 47) : jetons d'agent de la Planche (mot de passe redemandé, montrés une fois, portée une Planche ou toutes, 1 à 90 jours, révocables, révoqués avec ceux de Studio), serveur MCP `/mcp/planche` en lecture seule (`planche_lister`, `planche_lire` sur la version enregistrée), journal ; bouton « Agents » en bas à droite (Maj+L, A gardé), boîte plein écran au téléphone ; recette `planche-agents.mjs` verte en local et ajoutée à la CI (hors préproduction : lit les courriels d'inscription). Prêt en local, Ok de push demandé au coordinateur.

29.11 21 h 27 — F23 lot 1b, sans écran : la Planche se branche directement comme connecteur personnalisé de claude.ai (décision de Roch « connecte-le directement ») ; jeton fadi_pl_ en en-tête fixe, sans OAuth ni relais ; origines de Claude admises par /mcp/planche ; modèle Caddy de la préprod : /mcp/planche hors du basic_auth (procédure root pour Roch dans analyses/familles/F23-IA/preprod-connecteur-claude.txt, intervention groupée).

29.11 21 h 31 — Roch choisit l'option A du point 51 : JOURNAL et DECISIONS ne sont plus modifiés dans les PR des fils ; entrées déposées dans 00-Pilotage/entrees/<fil>.md, versées par la veille une à deux fois par jour (règle 10 de REGLES-VEILLE-GITHUB.md, CONTROLE-CLAUDE-MD règle 8).

29.11 21 h 40 — Fil « Discuter du projet avec Roch » : notes de spécification créées (analyses/specifications/, Drive Claude HQ/02-Specs) : Blender Note 1, Assistant Note 1 ; REA 6.10.1 essayé dans un fil cloud et ajouté au script de démarrage de l'environnement ; YouTube et openjarvis.stanford.edu autorisés dans le réseau de l'environnement. (PR #591 (+ branche locale specs/note-suite))

29.11 22 h 15 — Étude igloo.inc avec REA livrée (analyses/etudes/igloo-inc/RAPPORT.md) : Three.js r165, GSAP, défilement virtuel, Draco/KTX2, MSDF, post-effets ; leçons pour C2

29.11 22 h 17 — Igloo Note 1.md créée (Drive 02-Specs 1wv4D4llqW0uO8dfRdz1hV5UWBlgw0JZW ; GitHub en local a0508dc, PR au signal de la veille)

29.11 22 h 25 — C2 volet P repris par le fil « Construire le moteur de présentation 3D (C2) » (cas 4 garde C1 et C3) ; maquette de 6 images (plan de vol en story-board, aperçu, page publiée bureau et téléphone, publier) dans analyses/catalogue-extensions/cas-4/maquettes/c2/ ; lettres Maj+M F, J, U proposées ; aucun code avant accord

29.11 22 h 45 — C2 organisé comme les familles : analyses/familles/C2-Presentation/ (Mission.md, Feuille de Route) ; volet P en 7 étapes puis volet D en 8

29.11 23 h 05 — PR #596 notes de spécification (Igloo Note 1, C2 Note 1, suite Assistant Note 1) ouverte (#596)

29.11 23 h 10 — C2 étape P1 « Plan de vol » prête en local (Maj+M F, J, Maj+C, Maj+F) : modèle pur, panneau story-board, trajectoire et stations glissables, frise des durées, aperçu joué ; recette planche-plan-de-vol.mjs (21 contrôles) ajoutée à ci.yml ; écarts dans docs/planche/reference/ecarts-fadi-plan-de-vol.md ; push en attente de l'Ok du coordinateur

29.11 23 h 20 — C2 étape P1 : branche claude/project-thread-53ht6d poussée (74f2d89) sur Ok du coordinateur ; PR au signal de la veille (rang après #590). Étape P2 « Scène de présentation » : maquette posée (Maj+M, G)

29.11 23 h 35 — C2 étape P2 « Scène de présentation » prête en local (Maj+M G, Maj+G) : scène pure (caméras du plan accepté, étiquettes des locaux, versions complète et allégée 30 000 triangles / 2 cm), compression meshopt sans perte, .glb pour Blender ; recette planche-scene-presentation.mjs (14 contrôles) dans ci.yml ; écarts dans docs/planche/reference/ecarts-fadi-scene-presentation.md ; branche locale c2-scene-local (39b0d1c) posée sur F15 lot 4b et la réduction de maillage ; push en attente de l'Ok du coordinateur

29.11 23 h 55 — C2 étape P3 « Lecteur de présentation » (point 59, Maj+M A) prête en local : lecteur plein écran Three.js sur la scène préparée (.glb meshopt), progression lissée, étiquettes, coupe d'étage, clavier/molette/doigt/boutons, version complète ou allégée ; modèle pur lecteur-presentation.ts ; recette planche-lecteur-presentation.mjs (13 contrôles) dans ci.yml ; écarts dans docs/planche/reference/ecarts-fadi-lecteur-presentation.md ; branche locale c2-lecteur-local (357d7e4) au-dessus de l'étape 2 ; push en attente de l'Ok du coordinateur

30.11 0 h 24 — PR #596 notes de spécification fusionnée (#596)

30.11 0 h 25 — C2 étape 4 « Ambiance et son » codée en local (commit c2d1e93, branche c2-ambiance-local) : 5 interrupteurs, son par plan ≤ 2 Mo dans la Planche, ciel/ombres/halo/grain au lecteur ; recette 13/13 ; Ok de push demandé

30.11 0 h 50 — C2 étape 4 poussée (claude/project-thread-53ht6d-ambiance, c2d1e93, Ok coordinateur, veille prévenue) ; maquette P5 « Publier » posée (maquettes/p5 : panneau et lien sur téléphone)

30.11 0 h 55 — C2 étape 5 « Publier » (point 61) codée en local (commit 22ac54d, branche c2-publier-local) : lien réservé aux organisations du propriétaire, fichier .html hors ligne, table sandbox_presentations ; recette 12/12 ; Ok de push demandé. PR #597 (étape 1) ouverte au signal de la veille (#597)

30.11 1 h 05 — C2 étape 5 poussée (claude/project-thread-53ht6d-publier, 22ac54d, Ok coordinateur, veille prévenue ; table créée par db:migrate qui rejoue init.sql) ; maquette P6 « Assistant » posée (maquettes/p6)

30.11 1 h 05 — C2 étape 6 : partie pure de la proposition de l'assistant (proposition-presentation.ts, 7 tests), branche locale c2-assistant-local au-dessus de l'étape 5 ; Ok de push demandé

30.11 1 h 17 — F06 Réparation et nettoyage, lot 1 fusionné (#590) : cote et arêtes choisies du fond DAO, commande « Désigner un point » (Ctrl+Maj+Espace, Maj+I, H). Fil « F06 Réparation et nettoyage ». (PR #590)

30.11 1 h 40 — C2 : étape 6 partie pure poussée (claude/project-thread-53ht6d-assistant, 3cc4ea7) ; maquette P7 Rendus Blender (maquettes/p7) soumise au coordinateur ; lettre Maj+M, B proposée

30.11 1 h 43 — C2 D1a codé en local (c2-d1a-local) : série d'échelles 10:1 à 1:5000, hors série confirmée, titres générés, table des échelles du gabarit d'agence, textes ISO 3098, échelle graphique et nord vrai ; 1 641 tests modèle, 484 web, recette e2e 19 contrôles verts ; Ok de push demandé

30.11 1 h 46 — C2 D1a poussé (branche -d1a, 38a8da5a, inscrit par la veille après F23 1b) ; maquette D2 « Sorties de fichiers » posée (maquettes/d2/, point 65 proposé, lettres Maj+M X, H, T)

30.11 1 h 50 — C2 étape 7 (point 63) : partie pure rendu-presentation.ts (5 tests), branche locale c2-rendus-local (56d2169) au-dessus de l'étape 6 ; feuille de route corrigée (P7 dépend de F23 lot 3 bis) ; Ok de push demandé

30.11 1 h 53 — C2 D1b 1re partie codée en local (c2-d1b-local, db27ecdf, sur D1a) : mire de 100 mm, PDF 1.6 mesurable (Viewport, Measure), PrintScaling None ; Imprimer à l'échelle attend la porte Maj+M (#597) ; Ok de push demandé

30.11 2 h 05 — C2 D2a codé en local (c2-d2a-local, 86038638, sur D1b) : police Liberation Sans (OFL) incorporée en sous-ensemble, calques PDF par balise, SVG mm par calques ; Ok de push demandé

30.11 2 h 10 — C2 étape 7 poussée (claude/project-thread-53ht6d-rendus, 56d2169) ; volet D : maquette D1 « Échelle et planche à l'échelle » (maquettes/d1, 3 images) soumise ; lettres Maj+M K, W proposées

30.11 2 h 33 — C2 D2b en local : couleurs de sortie, table de plumes de l'agence, demi-teinte par fenêtre, styles Plan de permis et Croquis ; recette planche-feuilles-sorties.mjs

30.11 2 h 52 — F23 lot 1 (Agents de la Planche, serveur MCP, jetons fadi_pl_) fusionné ; report de main dans le lot 1b (connecteur claude.ai) (#598 14628b1, #600 4e56cba)

30.11 2 h 55 — C2 D2b poussé (a2ef2352) ; D2c en local : table des calques ISO 13567, lisibilité avant émission (Maj+M, T), SVG (Maj+M, X), fichier hors ligne (Maj+M, H)

30.11 3 h 20 — C2 D1b, seconde partie : « Imprimer à l'échelle » (Maj+M, K), dialogue posé sur l'aperçu (papier fixé, ajustement aucun, contrôles échelles / mire / cadre), page d'impression @page au format de la feuille, recette feuilles-echelle étendue (page imprimée A3 exacte) ; branche locale c2-d1b-imprimer-local, hors de la PR D1b+D2

30.11 3 h 21 — F23 lot 1b (connecteur direct claude.ai, /mcp/planche hors basic_auth) fusionné ; activation préprod par l'intervention root groupée de Roch (#600)

30.11 3 h 25 — #601 : remarques Codex P2 corrigées (débordement des symboles, format de cote d'une ligne ajoutée), nouvelle tête 34f5ad77 (#601)

30.11 3 h 50 — C2 D1c en local : échelle vraie (Maj+M, W), étalonnage par carte ID-1 gardé dans l'appareil (hors de la Planche), réglet en cm papier et m réels ; recette feuilles-echelle étendue

30.11 4 h 20 — Scinder-joindre : PR #603 ouverte ; remarque Codex P2 (baies de la seconde moitié percées depuis le pied au lieu du sol fini) corrigée f3e8a06 avec test (#603)

30.11 4 h 20 — C2 volet D : PR unique D1b (1re partie) + D2a + D2b + D2c ouverte depuis -d2c, après report unique de main 22c71b6 (f4e981b9 ; préprod à la version de main, JOURNAL et DECISIONS intacts) ; protocole Studio des quatre lots dans la description ; recettes feuilles, feuilles-echelle et feuilles-sorties vertes en local (#604)

30.11 4 h 25 — #603 : ci.yml invalide après le report (étape insérée entre nom et commande d'une autre étape, aucun job lancé) ; corrigé 31b93ba (#603)

30.11 4 h 30 — C2 D1d (1/3) en local : Proposer échelle et format (Maj+M, Maj+E), Lier les fenêtres (Maj+M, Maj+A) ; recette feuilles-echelle étendue

30.11 4 h 38 — C2 D1d (3/3) en local : formats allongés ISO 5457, rouleau à longueur calculée (≤ 5 000 mm), zones et repères de la feuille (centrage, repérage, pliage A4) ; pastilles de sortie : bouton radio masqué qui suit le défilement (défaut D2b révélé par la recette) ; recettes feuilles, feuilles-echelle, feuilles-sorties vertes

30.11 4 h 43 — Point 69 validé (coordinateur, délégation) : D3 « Vues dérivées », 15 propositions, lettres Maj+M C et N, 4 lots D3a-D3d

30.11 4 h 55 — C2 D1d poussé (-d1d a41c4ebe, sans PR ; PR unique d1b-imprimer + d1c + d1d au signal de la veille après #604) ; maquette D3 « Vues dérivées » (13 entrées, 4 lots, lettres Maj+M C et N) soumise au coordinateur

30.11 5 h 00 — #604 : remarques Codex P2 corrigées (balise de la matière coupée reportée sur contour et poché ; style propre d'un trait dans un calque d'agence partagé du DXF), tête cafe46ec (#604)

30.11 5 h 05 — Réduire le maillage : PR #605 ouverte, empilée sur #603 (report de main 5713a28 sans réécrire fe122b5) (#605)

30.11 5 h 08 — Rouge de main 5713a28 (e2e planche, planche-fonds) : interception du sélecteur de fichier de Playwright activée trop tard sous charge ; reproduit 3/14, correctif écouteur à la création de la page 22/22 ; PR #606 en tête de file (#606)

30.11 5 h 15 — C2 D3a codé en local (c2-d3a-local fff541ad, sur -d1d + correctif Codex de #604) : nature de la vue, plan d'étage par niveau, hauteurs locales, sections ouvertes, selon l'échelle ; modèle 1 710 tests verts, recette planche-vues-derivees verte (21 contrôles), recettes Feuilles, Échelle et Sorties vertes ; Ok de push demandé au coordinateur

30.11 5 h 40 — #606 fusionnée (08cf866) ; #603 reportée sur main 08cf866 (75771c6) ; #605 : 3 remarques Codex corrigées (acac0c7 : géométrie libre refusée, écart à l'échelle du dessin, aperçu lié au contenu), report 21e06ab (#603 #605 #606)

30.11 5 h 40 — C2 D3a poussé (branche -d3a fff541ad, sans PR) ; maquette D4 « Cotation et annotation » soumise (maquettes/d4, 15 propositions, lots D4a-D4c, lettres Maj+M Q, Y, Z, Maj+D, Maj+K, Maj+H, Maj+S)

30.11 5 h 53 — C2 D3b prêt en local (d6f1f25b, sur c2-d3a-local) : nature Coupe, décrochement, terrain TN/TF, gabarit sourcé ou « non évaluée », détail lié Maj+M, C ; recette planche-coupes-details.mjs verte ; recettes vues dérivées, feuilles, échelle, sorties vertes ; 1 715 + 484 tests. Ok de push demandé.

30.11 5 h 55 — #603 : recette du contrôle bâtiment portée à six rubriques (« Cotes à réparer »), 170dbb5 ; reportée dans #605 (#603 #605)

30.11 5 h 56 — C2 D3b poussé (branche -d3b d6f1f25b, sans PR, sur -d3a) ; veille prévenue ; D3c engagé en local

30.11 6 h 03 — Main verte sur 08cf866 : rouge de 5713a28 clos (#606) (#606)

30.11 6 h 06 — Fusion de #604 (C2 D1b + D2a-c) en E-28, 881592f, fils Codex résolus (#604)

30.11 6 h 15 — C2 : PR #607 ouverte (d1b-imprimer + d1c + d1d, main 881592f reporté, filechooser dès newPage) ; D3c prêt en local (3f55f382 : axonométries, coupe perspective pochée), Ok de push demandé, PR groupée d3a+d3b+d3c au signal de la veille (#607)

30.11 6 h 17 — C2 D3c poussé (branche -d3c 3f55f382, sans PR) ; PR groupée d3a+d3b+d3c au signal de la veille après #607 ; D3d engagé

30.11 6 h 27 — Intermittent studio-navigation (Enregistrement partiel) non reproduit en 20 essais ; PR E-16 #608 (attente de l'état observable + diagnostic) (#608)

30.11 6 h 36 — Fusion de #605 (réduire-maillage, contient #603 scinder-joindre) en E-28, 307fb78 ; main verte sur 881592f (#605 #603)

30.11 6 h 45 — C2 D3d (profil en long, profils en travers, plan de toiture) prêt en local, recette planche-profils-toiture verte, recettes D3a-D3c vertes ; Ok de push demandé

30.11 6 h 52 — E-FADI-32 reprise dans github-skill (Fusionner) : « une fusion à la fois, après la CI verte de main » remplace l'instruction de E-21 (décision du coordinateur sous délégation de Roch).

30.11 6 h 55 — Consolidation hebdomadaire github-skill : E-FADI-32 à 41 ajoutées à GithubExpSkill (fusions plus rapides que la CI de main, poussée automatique qui annule une CI, cache applicatif, écouteur de test tardif, workflow invalide après report, filtre de relecture mal nommé, liste en double E2E_DEFAUT, journal modifié par toutes les PR, test aléatoire 1/256, PR ouverte trop tôt) ; E-24 à 31 et 33 à 41 reprises dans Skills/github-skill.md ; E-32 soumise à Roch (contredit E-21). Fichier à verser dans le dépôt : /mnt/project-files/analyses/capitalisation/hq/00-Pilotage/GithubExpSkill.md (remplace celui du dépôt tel quel).

30.11 6 h 55 — C2 étape 2 « Scène » : main 307fb78 reporté, PR ouverte au signal de la veille (#610)

30.11 7 h 04 — Fusion de #608 (E-16 studio-navigation), 80685a1 ; main verte sur 307fb78 (#608)

30.11 7 h 40 — Règle 7 #607 : impression par window.open (comme la fiche GeoData) au lieu de l'iframe, recette ARC-10 inchangée ; conflit main 80685a1 résolu ; 3 points Codex corrigés ; pictogramme de Lier les fenêtres changé (arrows-join pris par Joindre les murs sur main). Push unique 4a076bf5. Recette planche-feuilles-echelle non jouée en local (quota quotidien de 150 courriels de l'API locale atteint) ; suites API non jouées en local (pas de base de test) ; les deux tournent en CI. (#607)

30.11 7 h 48 — #610 : 2 points Codex corrigés (écart de la version allégée mesuré à l'échelle des poses, verso omis repris au rapport et affiché), push 6bee817f. (#610)

30.11 7 h 58 — E-16 : PR #611 ouverte sur main (recette planche-enveloppe.mjs : attendre la source affichée avant de lire la ligne r1 ; intermittent vu sur #607). (#611)

30.11 8 h 00 — PR unique D3a-D3d ouverte (#612), empilée sur #607, main 80685a1 reportée. (#612)

30.11 8 h 25 — Fusion de #611 (E-16 planche-enveloppe, fil C2), 8a494bb ; relance unique e2e (planche) de #607 (#611 #607)

30.11 8 h 35 — D4a prêt en local (318263bb) : cotes reprises, cotes de la feuille, chaîne des niveaux, hauteur depuis le TN non évaluée, cote de contrôle ; recette planche-cotes-feuille.mjs 16/16 et 8 recettes de feuilles vertes en local. Cause du blocage local des inscriptions : seconde API ancienne sur le port 3001 (corrigé).

30.11 8 h 53 — Fusion de #610 (C2 étape 2, scène, fil C2), 23004ef ; main verte sur 8a494bb (#610)

30.11 9 h 20 — C2 volet P : PR unique des étapes 3+4 (lecteur, ambiance) ouverte depuis -ambiance après report de main 23004ef (a648ce5d) ; recettes locales lecteur 13/13, ambiance 13/13 ; #607 relance verte, problème clos (#613)

30.11 9 h 25 — Fusion de #607 (C2 D1b-imprimer, D1c, D1d, fil C2) ; main verte sur 23004ef (#607)

30.11 9 h 45 — #613 : relectures Codex corrigées (lecteur en lecture seule au clavier, son relu avec source et licence typées ; cb10b7de), fils résolus. #612 : relectures Codex corrigées en local (lien rompu vers un détail retiré, rouleau mesuré avec les détails ; e09d84a6), poussées avec le report de main après la fusion de #607. (#613 #612)

30.11 9 h 45 — D4b prêt en local (4dcea518 + 3d7645db) : repères de coupe, étiquettes de baies avec repère, escalier en plan inversable, files de trame nommées, police / hauteur / alignement ; recette planche-annotations-vues.mjs 19/19 ; captures captures/d4b.

30.11 9 h 50 — PR #614 ouverte (C3 étape 1, terrain du site), report de main 881bd2a, recette 23/23 en local (#614)

30.11 9 h 50 — #614 : remarques Codex (P1 réponse liée à sa Planche, P2 limite de points avant allocation) corrigées en e807370 (#614)

30.11 9 h 54 — Fusion de #613 (C2 lecteur et ambiance, fil C2), 5622c95 ; main verte sur 881bd2a (#613)

30.11 10 h 05 — #614 : report de main 5622c95 (conflit créé par #613), recette 23/23 (#614)

30.11 10 h 22 — Fusion de #612 (C2 -d3d, fil C2), a2c6acb ; main verte sur 5622c95 (#612)

30.11 10 h 30 — D4c poussé (cb8fa7a8, 8a673a2c sur -d4c) : points coordonnés et tableau, carroyage, notes repérées et légende, surfaces hachurées, symboles du gabarit, flèches ; recette planche-reperage-feuille.mjs 21/21 ; captures captures/d4c. PR au signal de la veille.

30.11 10 h 50 — D4b+D4c préparés en une seule branche locale c2-d4bc-pr (3c13f071 : D4a #616 reporté, accolade CSS rétablie à la jointure) ; recettes cotes, annotations des vues et repérage vertes en local ; push sur -d4c et PR au signal de la veille.

30.11 10 h 55 — C2 volet P : PR unique des étapes 5+6+7 (publier, proposition de l'assistant, rendus) ouverte depuis -rendus après report de main 5622c95 ; recettes publier, lecteur, ambiance vertes en local. Restent bloqués : branchement assistant (F23 lots 1-3) et rendus Blender (F23 lot 3 bis). (#615)

30.11 10 h 56 — Fusion de #614 (C3 étape 1, terrain du site), dbce08d ; main verte sur a2c6acb (#614)

30.11 11 h 05 — Rouge de main dbce08d (règle 7) : #612 (profil en long) et #614 (altitude du terrain) partageaient tabler:chart-area-line, ce qui cassait le test d'unicité des pictogrammes. Correctif bcc92c28 (profil en long → chart-line) poussé sur -icone ; PR #617 ouverte par le fil cas 4, car l'ouverture était refusée dans les sessions C2 et veille. (#617)

30.11 11 h 05 — Main dbce08d rougit sur validate : #612 (profil-en-long) et #614 (altitude-terrain), vertes chacune, prennent le même pictogramme tabler:chart-area-line (test d'unicité du registre). Correctif E-16 de C2 (bcc92c28, profil en long → tabler:chart-line) en tête de file, fusionné par cas 4.

30.11 11 h 39 — Fusion #617 (pictogramme propre au profil en long, correctif du rouge dbce08d) (#617)
