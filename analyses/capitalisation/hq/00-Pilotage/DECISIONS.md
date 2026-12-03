# Fadi — Index des décisions

Les décisions vivent dans le dépôt. Ce fichier dit **où** les trouver et rappelle les plus structurantes.
Ne pas les recopier ni les renuméroter : en cas de doute, le dépôt fait foi.

## Où sont les décisions

| Registre | Emplacement dans le dépôt | Contenu |
|---|---|---|
| Décisions D-001 à D-224 | `docs/atelier/decisions.md` | Décisions métier et produit (Atelier, Planche, interface…) |
| ADR | `docs/continuity/decisions/` | ADR-GEODATA-01 et 02, ADR-STUDIO-CONSOLE-01, ADR-STUDIO-NAV-01, ADR-STUDIO-PILOTE-01 |
| Décisions par chantier | `docs/workstreams/<chantier>/DECISIONS.md` | axes (AX-D), collaboration-rules (CR-D, CR-R), communication (COM-D), organisations-participation (OP), real-time-collaboration (RT-D), geodata/terrain |
| Pratiques GitHub | ADR-GIT-10 à 15 (fichiers du projet, `PRATIQUES-GITHUB.md`) | File de fusion, délégation, gel, intermittents |

## Décisions structurantes à garder en tête

| Réf. | Date | Décision |
|---|---|---|
| D-163 | 07.10.2026 | Interface bilingue français / anglais, le français reste la langue source |
| D-202 | 10.10.2026 | Règle d'or de la Planche : icône propre, barre d'outils, raccourci pour chaque outil |
| ADR-STUDIO-CONSOLE-01 | 20.10.2026 | Console du Studio, outils sans projet, Sandbox copie indépendante de la Planche |
| UM D-1 à D-7 | 23.10.2026 | Comptes : SMTP Infomaniak provisoire, accès support admin accordé par le propriétaire (≤ 72 h, journalisé), suppression avec 30 jours de grâce, mots de passe 12 caractères et TOTP admin, schémas `public` / `auth` / `admin` et rôles à moindre privilège |
| Consigne | 23.10.2026 | Pendant le développement, tout se déploie sur la préprod ; la production attend l'accord explicite de Roch |
| COM-D1 à D14 | 24.10.2026 | Décisions du module Communication, acceptées |
| CR-D1 à D10 | 24.10.2026 | Règles communes de collaboration, répondues (CR-R1, CR-R2) |
| RT-D1 à D8 | 25.10.2026 | Temps réel : Studio seul, canal propre ; lots RTC-1 à RTC-5 acceptés |
| OP-5 | 25.10.2026 | Organisations et revue externe acceptées par Roch |
| D-GD-29 | 26.10.2026 | Interface et base de données toujours distinctes |
| HCP | 26.10.2026 | Données HCP réutilisables sous CC BY 4.0 (fichiers seulement, pas d'aspiration de la plateforme RGPH) — à consigner en ADR si ce n'est pas fait |
| Consigne GeoData | 27.11.2026 17 h 29 | Aucune fusion des améliorations GeoData avant le déploiement complet |
| ADR-GIT-11 | 28.11.2026 4 h 06 | « Fusionne moi tout ça d'abord » : la PR suivante n'attend plus la CI de main de la précédente |
| ADR-GIT-10 | 28.11.2026 2 h 26 | Délégation des validations au coordinateur, sauf production, réinstallation serveur et choix produit |
| Capitalisation GitHub | 28.11.2026 13 h 07 à 14 h 55 | Un fichier central `Claude HQ/Skills/github-skill.md`, du nom du skill du compte, pour TOUS les projets : directement les instructions (règle pure + renvoi [Projet E-NN]), puis Ordre des tâches, Description, Consolidation, Contrôle final, Détail des cas ; ni version ni historique ; aucun projet privilégié. Chaque projet tient `00-Pilotage/GithubExpSkill.md` ; consolidation chaque semaine, contradiction soumise à Roch avec les deux cas |
| GeoData barre | 28.11.2026 20 h 34 | Colonne complète de la barre latérale GeoData remise (maquette v2, PR #548) ; Plan et Satellite rangés dans la liste Fonds et calques ; décisions D3/D4 du lot P5 GeoData annulées |
| Extensions : conformité | 28.11.2026 21 h 43 | Audit contre la proposition du 25.11 (`analyses/conformite-extensions/rapport-conformite-proposition.md`). A) Les 15 paquets d'extension du dépôt sont déposés automatiquement au déploiement : plus rien à importer par l'administrateur. B) L'administration n'accepte que les paquets dont l'empreinte vient du dépôt (pas de code tiers) |
| Extensions : petits écarts | 28.11.2026 21 h 48 | Validés : 1 chargement à la demande du code des 6 extensions livrées ; 2 Maj+S active l'extension d'un clic et couvre les extensions ajoutées ; 3 DXF dans ☰ Importer / Exporter ; 4 page Extensions : bascule immédiate, « Activer / Désactiver » ; 5 angle du nord dans le panneau Ombres (maquettes d'abord pour 2 à 5). 6 Pas d'épingle de localisation : le point de base en tient lieu (écart assumé). 7 Vérification serveur des opérations et 8 catalogue d'éléments en base : à faire dès que possible |
| Extensions : écarts 7 et 8 | 29.11.2026 4 h 51 | « Ok » de Roch à la liste consolidée. 7 : option A, les Planches du compte sont enregistrées sur le serveur (privées, copie locale gardée, enregistrements versionnés, relecture serveur avec les règles du navigateur). 8 : maquettes de la bibliothèque d'éléments validées telles quelles (panneau Maj+B, L ; « Poser » remplit l'outil Mur ou Baie, élément nommé dans la barre ; import CSV sourcé jugé avant l'ajout dans Extensions › Administration ; table livrée vide) |

## Décisions en attente de Roch (relevées dans le dépôt)
- **Méthode de gestion de projet** : proposition du 28.11.2026 (Kanban avec limite de 3 lots en cours, un seul fil dans la file de fusion, acceptation humaine lot par lot) — voir `00-Pilotage/METHODE.md`.
- Bases de données : BD-7 à BD-9 attendent le maître d'ouvrage (`docs/workstreams/bases-de-donnees/`).
- Architecture WebApp : périmètre « à définir ».
- Purge DrawAll : arbitrage en cours (Issue #147).
- Garde-fous d'architecture : activation du ruleset de `main` (connexion administrateur requise).

28.11 — Les commandes d'extension passent par le menu par familles (protocole 1.8, option A de Roch) ; lot 5 rangé dans Bâtiment (Maj+B : C, V, P, S et U, G, H, T), choix délégué au fil. Règle 7 de Claude HQ : un problème dans un fil est signalé de suite, analysé, puis suivi toutes les 20 min par le coordinateur.

28.11 soir — Lot C1 du cas 4 entièrement fusionné (#541 à #543, #546) ; correctif intermittent planche-etage #549. Cas 2 et cas 3 clos.

28.11 22 h 06 — Décision de Roch : les fichiers de pilotage ont pour source le dépôt (`analyses/capitalisation/hq/00-Pilotage/`), mis à jour par les fils dans la PR de leur travail ; Drive est synchronisé à la fin de chaque session, pour les seuls projets modifiés ; un projet non modifié n'est jamais réécrit (règle 8 de Claude HQ, `SYNCHRONISATION.md`). 22 h 09 : contrôle de l'exécution des règles de CLAUDE.md en fin de session et à la clôture de chaque fil (`CONTROLE-CLAUDE-MD.md`).

29.11 7 h 00 — Sous délégation (fil du cas 4) : l'outil Dalle passe de Maj+B, L à Maj+B, F, L étant pris par la bibliothèque d'éléments (#566) et S par l'extension Coordination et structure (#569, `ecarts-fadi-dalles.md`).

29.11 12 h 27 — Roch valide les maquettes du point 10 (« Ok », option 10a telle quelle) : Planches enregistrées sur le serveur, état et version dans Informations › Gérer, dialogue de conflit « Garder les deux / Garder la mienne / Prendre celle du serveur », bandeau de refus avec « Détails ». Choix du fil sous délégation : le même dessin renvoyé ne change pas la version du serveur ; une Planche retirée du serveur ailleurs y repart comme nouvelle ; les Planches présentes seulement sur le serveur ne sont pas encore ajoutées à la liste de ce navigateur (hors maquette).

29.11 12 h 44 — « Ok » de Roch : étape 6 « Dessiner à plusieurs », option 11a (le projet se choisit à l'ouverture de la session, seuls ses membres rejoignent, rattachement enregistré avec la Planche sur le serveur ; code après #568) ; étape 7 « Raccord des murs » (D4-F5-027) telle que les maquettes 7a et 7b.

29.11 13 h 29 — Roch change son choix pour l'étape 8 « Élévations développées cotées » (D5-F6-032) : option 13b, objets montrés jusqu'à une profondeur saisie dans le panneau, 0,05 m par défaut (« Changement de choix 13b avec 0.05 comme valeur par défaut ») ; maquettes 8a et 8b accordées (« Ok », 13 h 27). Écarts déclarés dans `ecarts-fadi-elevations.md`.

29.11 14 h 05 — Sous délégation (fil du cas 4) : la commande Élévations développées prend Maj+B, N au lieu de Maj+B, V (maquette 8a), V étant pris par « Collisions » de l'extension Coordination et structure (`ecarts-fadi-elevations.md`).

29.11 16 h 10 — « Ok » de Roch (point 15) : contrôle de la maquette bâtiment (suite C1, point 1, D4-F5-039) tel que maquetté ; escaliers contrôlés contre les hauteurs des niveaux finis à 0,02 m ; tolérance des murs non raccordés 0,10 m réglable dans le panneau, gardée avec la Planche. Écarts déclarés : `docs/planche/reference/ecarts-fadi-controle-batiment.md`.

29.11 16 h 10 — « Ok » de Roch (point 14 = 14a) : le temps réel (Studio, sessions de dessin de la Planche) est activé en préproduction seulement, pas en production. `deploy/preprod/compose.yml` pose `FADI_TEMPS_REEL=${PREPROD_FADI_TEMPS_REEL:-1}` sur le service app ; actif au premier déploiement qui contient ce commit, sans commande sur le serveur ; `PREPROD_FADI_TEMPS_REEL=0` dans `.env.preprod` le coupe.

29.11 15 h 55 — Sous délégation (fil du cas 4), étape 6 « Dessiner à plusieurs » : canal séparé `/temps-reel-dessin` sur le socle du temps réel du Studio (drapeau `FADI_TEMPS_REEL`, absent en préproduction et en production : son activation revient à Roch) ; opérations enregistrées par le serveur dans l'ordre d'arrivée, reportées ou refusées en conflit ; annuler = opération inverse de ses propres opérations, rétablir = annuler son annulation ; rattachement au projet enregistré avec la session ; un invité reçoit le dessin dans une Planche à part (`ecarts-fadi-a-plusieurs.md`).

29.11 15 h 50 — Roch valide la suite du lot C1 après l'étape 6 : contrôle de la maquette bâtiment, types de murs en couches (et remplacement), scinder / joindre un mur en gardant ses baies, réduction de maillage, volume ou plan scanné vers murs et dalles ; le coordinateur ajoute le congé / chanfrein d'arête en 6e point et reporte le chiffrage après C3.


29.11 16 h 51 — Roch accorde le point 16 « Types de murs en couches et remplacement » (D4-F5-004, D4-F5-123, D4-R-001) tel que maquetté (`c1-suite-2a-types-murs.png`, `c1-suite-2b-remplacer-type.png`), avec les deux propositions : types gardés dans la Planche (copie par la bibliothèque du serveur plus tard) ; types de baies dans un point à part, plus tard. Commande Maj+B, Y. Écarts déclarés dans `ecarts-fadi-types-murs.md`.


29.11 19 h 10 — Roch valide la feuille de route de la famille F23 « IA et assistants » (« Ok, que tous les threads commence le travail ») : l'assistant de la personne branché par jeton d'abord, l'assistant intégré plus tard sur décision à part ; commandes dans la porte Collaboration Maj+L (A « Agents », P « Propositions », règle des portes 21a) ; toute proposition confirmée par la personne, en un pas d'annulation ; code de l'agent seulement en script lisible exécuté après accord ; lots 0 à 6, le 6 conditionnel. Règle adoptée pour toutes les familles : une commande livrée entre au catalogue de l'agent dans la même PR.

29.11 17 h 09 — « Ok » de Roch (point 17) : scinder et joindre des murs (suite C1, point 3, D4-F5-073) tel que maquetté (`c1-suite-3a-scinder.png`, `c1-suite-3b-joindre.png`) ; 17a : un point de coupe dans une baie est refusé ; 17c : les cotes qui ne suivent pas sont listées dans une rubrique « Cotes à réparer » de Contrôle et nettoyage (Maj+F8). Commandes Maj+B, K et Maj+B, J. Écarts déclarés dans `ecarts-fadi-scinder-joindre.md`.

29.11 18 h 17 — « Ok pour tout » de Roch (point 23, F02 lots 0 et 1, tel que recommandé) : outil dédié « Lire la pente » ; dans Ligne, Tab bascule le second champ entre hauteur et longueur ; longueur comptée le long de la ligne ; Rendre coplanaire plie les faces voisines qui ne restent pas planes. Écarts acceptés sous délégation par le coordinateur (29.11 19 h 55) : sommets alignés non retirés, contour du plan en gris, note de Ligne dans la zone de note, encart composant seulement s'il y a lieu.

29.11 18 h 21 — « Ok » de Roch (point 18) : réduire le maillage (suite C1, point 4, D3-F15b-001) tel que maquetté (`c1-suite-4a-reduire.png`, `c1-suite-4b-refus.png`) ; 18a : un composant posé plusieurs fois change dans toutes ses occurrences (une seule définition) ; 18c : la réduction est refusée quand l'écart réel mesuré dépasse l'écart maximal admis.

29.11 19 h 10 — Roch valide la famille F04 « Solides et booléens » (point 21a et recommandations) : volume composé repris (booléen qui garde ses sources, D2-F1-015) ; retouche directe du résultat refusée avec l'offre de « Finaliser » ; liste des opérations dans Info entité ; option « Garder les volumes modifiables » décochée par défaut ; voisines d'intérêt moyen hors F04 ; commandes sous la porte Maj+Q (Maj+Y en réserve). Feu vert lot par lot ; Ok du coordinateur avant chaque PR. (PR #589)

29.11 19 h 10 — F19 : les entrées D11-F18-053, D11-F18-055 et D11-F18-047 passent du lot C5 du cas 4 à F19 ; réservation d'un groupe, d'un composant ou d'une balise ; référence liée limitée aux Planches du compte ; ordre des lots 1 à 4 ; commandes dans la porte Collaboration Maj+L (règle 21a) — accord de Roch (« Ok, que tous les threads commencent le travail », 19 h 10).

29.11 19 h 17 — Roch valide le point 24, famille F06 Réparation et nettoyage, lot 1 (« Ok pour tout ») : maquettes `analyses/familles/F06-Reparation/maquettes/f06-lot1a-cote.png` et `f06-lot1b-aretes-choisies.png` ; cote d'aplatissement retenue pour la séance (comme la tolérance de soudure) ; avec des arêtes choisies, une extrémité choisie peut se souder sur une arête non choisie, qui ne bouge pas. (PR #590)

29.11 19 h 17 — Roch valide la mission et la feuille de route de la famille F10 (« Ok, que tous les threads commencent le travail ») : commandes F10 sous la porte « Mise en page » (Maj+S : C, A, N, F), fiche cotée d'un objet en attente du lot C2, faces de coupe liées à leur plan, passes image des façades gardées, ordre des lots tel quel.

29.11 19 h 17 — Roch valide le point 30 (F10, lot 1) tel que recommandé (« Ok pour tout ») : boîte hors-tout dans les axes du modèle par défaut, bascule mémorisée par appareil ; un clic garde la mesure, Échap l'efface ; longueur d'arête au survol ; 72 ppp lus affichés avec un avertissement ; le calage par résolution pose l'échelle seule.

29.11 19 h 17 — F12 lot 1 validé par Roch (point 31, « Ok pour tout ») : panneau Matériaux, Maj+M M/E/S, remplacement dans la définition des composants, suppression avec report, 1d après #584 ; ordre F14 puis F12 donné par le coordinateur (20 h 10)

29.11 19 h 23 — Roch valide le point 33 (F03, lots 0 et 1) : segments donnés par un nombre et répartis selon la courbure ; courbe fermée et plane avec sa face ; plan de tracé fixé au premier clic ; au téléphone, point visé au-dessus du doigt. Lettres B (Courbe de Bézier), T (Courbe par points), K réservée (lot 2) dans la porte Modification Maj+Q (règle 21a). Écarts dans `docs/planche/reference/ecarts-fadi-courbes-libres.md`.

29.11 19 h 23 — « Ok pour tout » de Roch (point 37, F05 lots 0 et 1) : règle des portes 21a appliquée, porte « Modification » Maj+Q au menu par familles (Maj+Y en réserve) ; « Filtrer la sélection » (Ctrl+Maj+Espace, Maj+Q, N) en encadré sur la vue, lignes à zéro masquées, effet immédiat (Ctrl+Z dans l'encadré revient au geste précédent), icône filtre dans la barre d'actions seulement quand la sélection mêle deux types, entrée au clic droit sous « Sélectionner ». Maquettes : `analyses/familles/F05-Selection-composants/maquettes-lot-1/` (dossier partagé du projet).

29.11 19 h 33 — F18 lots 0-1 (point 39) validés par Roch (« Excellent », 19 h 33) tels que recommandés : lettres Maj+Q I, V, Y, A ; syntaxe « Projet!module » ; redessin immédiat des lecteurs d'un paramètre du projet ; édition groupée ; unités dans l'unité du projet. Écart de texte 1c accepté par le coordinateur (19 h 57).

29.11 19 h 33 — F21 Réseaux, lot 0 : point 42 validé par Roch (« Excellent👍 », 19 h 33) : commande « Nomenclature électrique » sous la porte Bâtiment (Ctrl+Maj+Espace, Maj+B, Maj+O), panneau Réseaux électriques (Circuits, Appareils, Nomenclature) ; tables circuits, appareils, câbles ; balise « Électricité » posée d'office ; aucune hauteur, section ni norme dans le code (D-180) ; Maj+E, Maj+G, Maj+J, Maj+P réservées aux lots 1 à 3.

29.11 19 h 50 — Le coordinateur confirme sous délégation (écart à la maquette du point 24, écran inchangé) : « Désigner un point » devient la commande enregistrée `designer-cote-fond-dao`, icône propre, panneau Contrôle, raccourci Ctrl+Maj+Espace, Maj+I, H (règle d'or, remarque Codex). (PR #590)

29.11 20 h 00 — F22 lots 0-1 : maquettes validées (point 29, Roch « Ok pour tout » 19 h 17) ; écarts acceptés par le coordinateur sous délégation (19 h 54) : D et Maj+D non inscrites avant les lots 2 et 3, textes de gravure non générés (outil Texte) ; recette ajoutée au déployeur sur demande du coordinateur.

29.11 20 h 27 — Roch valide les points 45 à 50 (« Ok 45 à 50 continue ») ; pour F15 : point 46 (lot 2 « Alléger à l'import » : pourcentage de faces plafonné par un écart admis, case décochée par défaut, seul le maillage allégé est posé) et point 48 (lot 4b « Exporter en glTF (.glb) » : Ctrl+Maj+Espace, Maj+I, B ; textures non écrites ; un maillage partagé par composant ; arêtes libres et annotations omises et comptées). F15 est le seul à écrire le glTF (F23 et F14 s'appuient dessus).

29.11 21 h 20 — F23 lot 1 : un jeton de la Planche (`fadi_pl_`) n'ouvre que `/mcp/planche`, jamais une session ; une Planche hors de la portée est « introuvable » pour l'agent, et le journal ne la nomme que si la lecture a réussi ; le relais local de Studio sert aussi à la Planche (deux préfixes). Écarts déclarés à la maquette : croix de fermeture dans l'en-tête de la boîte (nécessaire au téléphone) et libellé « relais local, mode d'emploi ».

29.11 21 h 27 — F23 lot 1b : le connecteur de claude.ai utilise le jeton d'agent de la Planche en en-tête fixe (le connecteur personnalisé accepte des en-têtes, OAuth non nécessaire) ; /mcp/planche sort du basic_auth de la préprod, sa propre authentification par jeton suffisant ; OAuth reste une option ultérieure.

29.11 21 h 31 — Point 51, option A (Roch) : entrées de JOURNAL / DECISIONS par fichier de fil dans le dossier partagé, versées par la veille dans une PR de pilotage ; PR déjà ouvertes inchangées.

29.11 21 h 40 — Boîte « Agents » ouverte par un bouton en bas à droite au lieu de Maj+L,A (Roch, 20 h 53) ; panneau Blender détachable, côte à côte ou 2e écran (Roch, 21 h 00) ; but suivant : Blender sur serveur GPU diffusé (Roch, 21 h 03). (PR #591)

29.11 21 h 40 — Notes de spécification « <Sujet> Note <n>.md » dans le dépôt (analyses/specifications/) et dans Drive 02-Specs, pour retracer l'évolution des spécifications (Roch, 21 h 11 et 21 h 04). (PR #591)

29.11 21 h 40 — Objectif de l'assistant : capacités « Jarvis » (voir la vue de la Planche) au service d'une présentation 3D du niveau d'igloo.inc (Roch, 20 h 49) ; serveur MCP de la Planche branché directement comme connecteur du compte claude.ai (Roch, 21 h 23) ; REA dans les fils cloud via le script de démarrage (Roch, 21 h 28).

29.11 22 h 00 — Lettres F08 dans la porte Bâtiment : Panneau = Maj+B, 1 ; Déclarer en panneau = Maj+B, 2 ; chiffres 3 à 9 réservés aux lots 3 à 7 (G et T, validés au point 26, étaient déjà pris par l'extension « Sécurité et accessibilité ») ; retenu par le coordinateur sous délégation, Ok de Roch 19 h 37

29.11 22 h 23 — C2 présentation 3D : pas de partage public ; son oui, une ambiance par scène (Roch, fil de discussion)

29.11 22 h 31 — C2 : présentation 3D avant documentation ; sons fournis + de l'auteur ; nom/surface + texte libre ; boutons et clavier ; scènes libres (alerte >20) ; 30 i/s téléphone ; scène sautée si modèle incomplet ; C2 Note 1 figée (volet D en 8 étapes)

30.11 2 h 25 — Point 68 validé par le coordinateur sous la délégation totale de Roch (29.11 22 h 44) : F06 lots 4 « Objets les plus lourds » (Maj+I, W ; classement au total occurrences comprises avec bascule « par définition » ; un toucher sélectionne et cadre toutes les occurrences ; « Réduire le maillage » ouvre le panneau du cas 4) et 5 (matière = couple recto/verso ; frontière toujours gardée comme arête vive) ; codés après la réduction de maillage du cas 4 pour ce qui en dépend.

30.11 3 h 27 — Arbitrage du coordinateur (délégation totale de Roch) sur la remarque Codex P1 de #601 : série des échelles (10:1 à 1:5000) et hauteurs ISO 3098 restent des constantes de dessin normalisées dans le modèle (comme FORMATS_A, CADRE), pas un référentiel de données ; leur mise en base serait un lot à part, non demandé. (#601)

30.11 11 h 05 — E-FADI-42 (coordinateur, sur proposition de la veille) : à l'ouverture d'une PR, le fil vérifie que ses nouveaux pictogrammes ne sont pris ni sur main ni dans une PR ouverte ; avec la validité de ci.yml après report et le filechooser posé dès newPage (règle 11 de REGLES-VEILLE-GITHUB.md).
