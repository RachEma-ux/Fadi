# Plan d’implémentation — Fadi → GeoData → Source

**Référence d’interface** — [Fadi-GeoData-Source-Maquette-Validee.html](https://chatgpt.com/library?file_id=libfile_fde3_f-674afb3154188191a0777ef34673dd9f_0067053bf98481918b67efead01e7feb&account_id=personal), dix planches et guide contextuel, validés le 9 décembre 2026. Empreinte SHA-256 : `96233bad01614615dbd061272ebafcd6b6f8fb6590f94ff9a53f630f64d1ab0b`.  
**Point d’entrée** — `/geodata` → **Source**.  
**Livraison** — intégration dans l’application React de Fadi, avec données et autorisations servies par GeoData.

## 1. Résultat attendu

Le panneau **Source** propose quatre vues dans cet ordre **Données | Sources (registre) | Couches publiées | Fournisseurs**. La vue **Données** est l’entrée de Source. Le globe occupe le panneau cartographique à gauche sur ordinateur. Sur téléphone, la carte et le panneau s’empilent, avec la barre de navigation accessible. Reprendre les libellés, la palette, la hiérarchie et les densités de la maquette à l’aide des composants et styles de Fadi.

Les dix planches deviennent des états d’une même interface. Le territoire sélectionné, les filtres, le sous-onglet actif et la sélection cartographique sont gérés par l’application. Le registre et les publications conservent leurs identifiants et leurs règles de sécurité. L’intégration est circonscrite à GeoData → Source.

L’en-tête présente **Source** à gauche et **Guide utilisateur** à droite. Sous le titre, trois lignes distinctes affichent **Territoire**, **Source** et **Couverture vérifiée**. Les valeurs de la maquette (Maroc, 109, aucune) servent à la comparaison visuelle. Fadi affiche les valeurs issues du territoire courant et des services GeoData, avec un état distinct si le calcul de couverture est indisponible.

## 2. Existant à réutiliser

| Élément Fadi | Décision d’intégration |
|---|---|
| `PageGeoData.tsx` | Réutiliser le territoire courant, le moteur MapLibre chargé à la demande, le catalogue et le cadrage. Raccorder Source à ces états et commandes. |
| `panneaux/SourcePanel.tsx` | Faire évoluer les modes actuels **Registre documentaire / Disponibilité / Données publiées**. Renommer le registre et les publications selon la maquette. Intégrer la disponibilité territoriale dans **Données**. |
| `panneaux/Disponibilite.tsx` | Réutiliser la matrice territoire × sous-famille et les emprises réelles. Extraire ses composants de détail au besoin après vérification des appelants. |
| `client.ts` | Réutiliser la recherche du registre, la disponibilité et les métadonnées des couches. Étendre les réponses pour les agrégats et préférences si les contrats actuels sont insuffisants. |
| `panneaux/PlansAcquisition.tsx` + services SU‑5 | Conserver diagnostic, préparation, autorisation, lancement et reprise selon les capacités. La décision d’exécution reste côté serveur et fait l’objet d’une réévaluation au moment du traitement. |

Références du dépôt consultées le 9 décembre 2026. [Page GeoData](https://github.com/RachEma-ux/Fadi/blob/main/apps/web/src/modules/geodata/PageGeoData.tsx) · [Panneau Source](https://github.com/RachEma-ux/Fadi/blob/main/apps/web/src/modules/geodata/panneaux/SourcePanel.tsx) · [Client GeoData](https://github.com/RachEma-ux/Fadi/blob/main/apps/web/src/modules/geodata/client.ts) · [Exécution SU‑5](https://github.com/RachEma-ux/Fadi/blob/main/apps/api/src/lib/geodata/acquisitions/execution.ts)

## 3. Correspondance des dix planches

| Planche | État à livrer | Lot |
|---|---|---|
| 1. Accueil Données sur ordinateur | Globe, territoire, recherche, filtres, synthèse A–G | L1 à L3 |
| 2. Domaine C ouvert | Familles et sous-familles, synthèse par état, aperçu cartographique | L3 |
| 3. Sous-famille C01.02 | Fiche, pistes ordonnées, provenance et états territoriaux | L3 |
| 4. Registre Sentinel‑2 | Référence unique, rattachements multiples, droits et diagnostic | L4 |
| 5. Téléphone | Quatre onglets, commandes tactiles et disposition verticale | L1, L2, L7, L8 |
| 6. Correspondance 15 domaines | Vue de correspondance basée sur la matrice métier validée. Les codes natifs restent canoniques. | L3 |
| 7. Famille de données | Regroupement par référentiel et navigation vers les sous-familles | L3 |
| 8. Nature de la source | Regroupement par nature, avec niveau de preuve affiché séparément | L3 |
| 9. Couches publiées | Catalogue réel, filtre, fiche versionnée, état vide et cadrage | L4 |
| 10. Fournisseurs | Trois catégories, activation générale, choix des types et persistance | L5 et L6 |

## 4. Lots d’implémentation

### L0 — Figer les références et les contrats

Relever le commit de départ, la version MapLibre installée, les composants, les routes, les contrôles de rôles et la version du registre utilisée sur l’instance de recette. Comparer la fixture du registre, la table des correspondances et le catalogue publié. Relever les écrans réels sur ordinateur et téléphone avec les mêmes dimensions que la maquette.

Livrer une table « écran → composant → requête → capacité → état vide/erreur » et les références des captures. La recette joue avec des données déterministes et des emprises explicitement identifiées. Les 109 références et les exemples de couches de la maquette ne sont pas des constantes produit.

### L1 — Installer la navigation commune

Créer une barre partagée pour les quatre vues. Conserver le contexte territorial lors des changements de vue et permettre à une fiche de renvoyer au registre ou à une publication par identifiant. Prévoir le retour au résultat précédent après fermeture d’une fiche. Appliquer les styles du module GeoData et conserver les chaînes FR/EN.

**Acceptation** — les quatre vues sont utilisables à la souris, au clavier et sur téléphone. Le focus est visible. La sélection d’une vue annonce correctement son état. La barre reste cohérente sur les fiches de détail. Les autres onglets de GeoData conservent leurs parcours.

### L2 — Ajouter le globe à la carte GeoData

Évaluer d’abord la projection globe dans l’adaptateur MapLibre déjà utilisé par Fadi. Réutiliser l’instance existante si la projection est compatible avec ses couches et ses commandes. Si une vue de repli est nécessaire, la raccorder aux mêmes états et à la même sélection territoriale. Charger le fond et les frontières autorisés de Fadi avec attribution et identifiants territoriaux stables.

À l’ouverture, cadrer le territoire courant. Supporter glissement, zoom, sélection d’un pays, recentrage et sélection par commande accessible. La rotation lente est suspendue lors de l’interaction ou du focus, en arrière-plan et avec la préférence de mouvement réduit. Prévoir un bouton pause/reprise et restaurer la vue antérieure en quittant Source. En cas de perte WebGL, maintenir le sélecteur, les fiches et la liste de couches.

**Acceptation** — sélectionner un pays met à jour le même état territorial que la navigation GeoData. Un filtre ou un changement rapide de territoire ne laisse pas paraître les emprises d’une réponse obsolète. Un territoire déclaré situe une référence documentaire. L’emprise d’une couche provient de sa version publiée et accessible.

### L3 — Construire la vue Données

Présenter les sept domaines natifs, les 33 familles et les sous-familles du registre chargé. Mettre en œuvre recherche et filtres **Domaine**, **Famille**, **Nature**, **Preuve**. Les regroupements **Domaine et famille**, **Famille de données** et **Nature de la source** sont des projections du même registre et de la matrice de disponibilité. Les types et relations utilisent des identifiants stables. Une source rattachée à plusieurs domaines conserve le même identifiant.

Afficher la disponibilité sur le territoire par sous-famille. Les états de couverture réelle, de publication, de preuve documentaire et de candidature sont évalués séparément. Prévoir **Inconnu**, chargement, absence de correspondance et erreur API, avec relance. Afficher les emprises au survol et à la sélection, avec équivalent clavier et tactile.

**Acceptation** — la même recherche peut changer de regroupement sans perdre le territoire ni les critères compatibles. Les compteurs de références distinctes, de sous-familles et de publications correspondent aux agrégats serveur pour le périmètre prévu. Le document des 15 domaines utilise la correspondance métier approuvée. Si cette validation reste ouverte, conserver le classement natif et signaler la correspondance comme proposition dans la documentation.

### L4 — Adapter le registre et les couches publiées

- **Sources (registre)** — reprendre recherche, filtres et fiche existants. Afficher producteur, code, preuve, licence, droits par usage, formats, disponibilité et rattachements. Maintenir le diagnostic et les plans SU‑5. Une fiche référencée dans plusieurs familles présente ses liens sans duplication d’import.
- **Couches publiées** — alimenter la planche par le catalogue réel autorisé. Ajouter le filtre par famille d’après les correspondances disponibles. Exposer fiche, version, provenance, licence, droits et couverture, puis **Centrer sur l’emprise** lorsque la géométrie existe. Traiter les publications sans rattachement, les états vides et les erreurs.

**Acceptation** — une source déclarée seule ne figure pas comme couche publiée. Une version retirée ou inaccessible n’est plus proposée. Une couche sans emprise reste consultable avec le cadrage désactivé.

### L5 — Modéliser le catalogue Fournisseurs

Distinguer l’organisation ou le portail, le producteur du jeu, la référence du registre, le type proposé et la fiche/version qualifiée. Créer une projection serveur du catalogue à partir des relations existantes et compléter par des correspondances validées lorsque nécessaire. Un portail hébergeant plusieurs jeux conserve la provenance de chaque producteur. L’offre d’un type et sa disponibilité locale sont deux champs distincts.

Reprendre les 13 entrées de la maquette pour le premier catalogue à valider, dans les catégories suivantes.

| Catégorie | Entrées |
|---|---|
| Cartographie générale et adresses | OpenStreetMap, Natural Earth, OpenAddresses |
| Imagerie satellite, aérienne et relief | USGS EarthExplorer, OpenTopography, OpenAerialMap, Microsoft Planetary Computer, Google Earth Engine, AWS Open Data Registry |
| Données thématiques, environnementales et institutionnelles | NASA SEDAC, NASA NEO, INSPIRE, portail européen des données ouvertes |

**Acceptation** — chaque type porte un ID stable, un libellé et des références traçables lorsque connues. Les types illustratifs encore sans correspondance sont identifiés comme documentaires. L’ajout d’une entrée au catalogue ne déclenche aucun connecteur.

### L6 — Raccorder les réglages fournisseurs et SU‑5

Livrer le filtre par catégorie, une case générale par fournisseur et des cases par type. La case générale suspend l’éligibilité des types tout en conservant les choix. Un fournisseur coché avec zéro type sélectionné rend zéro type éligible. Afficher séparément les préférences, le niveau de qualification et le statut d’activation opérationnelle.

**Décision proposée à valider au L0** — réglages opérationnels persistés côté serveur par espace GeoData, éditables selon une capacité explicite et journalisés. La consultation respecte la portée de l’espace. L’initialisation est neutre pour les acquisitions et publications existantes. Un réglage explicite prend effet sur les nouveaux usages pilotés par ce dispositif. Toute extension de cette règle aux publications ou aux processus existants fait l’objet d’une décision de migration.

L’éligibilité d’un nouvel usage exige le fournisseur actif, le type sélectionné, un rattachement à une fiche/version, les droits nécessaires et la validation SU‑5 applicable. Réévaluer la décision à l’autorisation, au lancement et côté travailleur. Un changement de réglage ne retire pas une publication existante. Lors d’une désactivation, refuser les nouveaux lancements et contrôler les tâches en attente avant leur prise. Pour un traitement déjà démarré, appliquer les capacités réelles d’annulation et consigner son issue.

API à définir dans le client GeoData avec lecture du catalogue et mise à jour atomique d’un fournisseur et de ses types. Valider les IDs et la révision côté serveur, renvoyer les motifs de refus et journaliser acteur, portée et changement. Si le schéma actuel ne permet pas ces réglages, introduire une migration additive versionnée. Réutiliser la résolution de cibles approuvées, les gardes de sortie réseau et le journal SU‑5.

**Acceptation** — gérer activation, désactivation, réactivation, sélection vide, enregistrement concurrent, refus de rôle, isolement entre espaces et révocation avant exécution. Un type sélectionné pour un jeu non qualifié reste sans acquisition possible. Les restrictions applicables à un site privé restent effectives quelle que soit la préférence.

### L7 — Intégrer le Guide utilisateur contextuel

Raccorder **Guide utilisateur** dans l’en-tête commun de Source. Ouvrir un panneau à droite sur ordinateur et une vue adaptée à la largeur de l’écran sur téléphone. Le panneau s’affiche au-dessus du contenu existant. À la fermeture, conserver le territoire, les filtres, la sélection et la position courante, puis rendre le focus au bouton. Prévoir un bouton de fermeture explicite et la touche Échap.

| Onglet actif | Section ouverte | Contenu |
|---|---|---|
| Données | Rechercher une information | Territoire, globe, regroupements et disponibilité |
| Sources (registre) | Lire une fiche de source | Provenance, preuve, droits par usage et diagnostic |
| Couches publiées | Trouver une couche et sa version | Filtre, version, couverture et cadrage |
| Fournisseurs | Activer un fournisseur | Catégorie, activation, choix des types et conditions d’usage |

Le sommaire donne accès à **Prise en main**, **Données**, **Sources (registre)**, **Couches publiées** et **Fournisseurs**, dans cet ordre. À l’ouverture, sélectionner la rubrique de l’onglet actif. Si l’onglet change avec le panneau visible, ouvrir l’aide du nouvel onglet. Une sélection dans le sommaire change uniquement la rubrique d’aide.

Réviser `Fadi-GeoData-Source-Guide-Utilisateur.md` pour décrire les fonctions réellement livrées dans Fadi. Proposition de chemin canonique dans le dépôt : `docs/geodata/Fadi-GeoData-Source-Guide-Utilisateur.md`. Identifier les rubriques par des ancres stables. Servir le Markdown avec l’application et réutiliser le rendu Markdown sécurisé de Fadi s’il est disponible. Désactiver le HTML brut dans le rendu. Le bouton **Télécharger le guide (.md)** livre le même document, avec son nom et son encodage UTF‑8. Garder le guide et le produit synchronisés dans la même livraison.

**Acceptation** — vérifier l’ouverture depuis chacun des quatre onglets, l’entrée **Sources (registre)**, la navigation au clavier, le changement d’onglet avec aide ouverte, la fermeture et le retour du focus, le mode mobile et l’intégrité du Markdown téléchargé. Aucun changement de filtre ou de territoire ne résulte de la consultation du guide.

### L8 — Recette et livraison

1. **Composants** — vérifier barres, états actifs, filtrage, repli mobile, clavier, tactiles, mouvement réduit et messages.
2. **Métier/API** — vérifier compteurs distincts, emprises publiées, données historiques et inconnues, portée des réglages, concurrence, persistance et journal.
3. **Parcours de référence** — exécuter les scénarios L8‑A et L8‑B ci-dessous en préproduction avec les données et droits de recette consignés.
4. **Guide contextuel** — exécuter les critères L7 et vérifier que le téléchargement contient la documentation de la version livrée.
5. **Non-régression** — vérifier les recherches GeoData, les couches et fonds existants, les cartes enregistrées, la navigation hors Source, le repli sans WebGL et les capacités de publication/retrait.
6. **Revue visuelle** — comparer les dix états aux planches. Documenter les écarts dus aux états réels ou aux adaptations mobiles et d’accessibilité. Exécuter le contrôle de types, les suites ciblées et la CI de la branche. Fournir résultats et captures au moment de la recette préproduction.

#### L8‑A — Maroc, de la topographie à l’emprise vérifiée

**Préconditions** — en préproduction, disposer d’une couche topographique réelle, publiée et accessible, rattachée à C01, avec une version identifiée et une emprise vérifiée au Maroc. Consigner l’identifiant de la couche, sa version, l’identifiant de la source et la géométrie attendue. Une couche fictive valide un test automatisé complémentaire. Pour la recette de référence, l’absence de couche réelle admissible bloque le scénario.

1. Dans **Source → Données**, sélectionner **Maroc** sur le globe, rechercher « topographie » et ouvrir **C · Milieux physiques et sous-sol → C01 Topographie**, puis la sous-famille du jeu retenu.
2. Ouvrir la fiche dans **Sources (registre)**. Vérifier l’identifiant, la provenance et le rattachement au jeu.
3. Passer à **Couches publiées**, ouvrir la version correspondante et cliquer sur **Centrer sur l’emprise**.

**Réussite** — le territoire **Maroc** reste sélectionné. La référence du registre, la couche et sa version concordent. L’emprise affichée sur le globe correspond à la géométrie vérifiée de cette version et le cadrage la rend visible. Le territoire déclaré par la source ne sert jamais de géométrie de substitution. Archiver une capture du résultat et les identifiants vérifiés.

#### L8‑B — Fournisseur activé, jeu inutilisable et motif affiché

**Préconditions** — utiliser un compte habilité à modifier les préférences dans un espace de recette. Préparer un jeu rattaché au fournisseur et au type retenus, avec un seul motif bloquant contrôlé. Exemple : droit de téléchargement absent alors que les autres conditions sont réunies. Rejouer le scénario avec une couverture locale non vérifiée pour contrôler le libellé correspondant.

1. Ouvrir **Fournisseurs**, cocher le fournisseur et sélectionner le type du jeu. Vérifier la persistance après rechargement.
2. Consulter l’état opérationnel du jeu et ouvrir son détail ou son diagnostic. Vérifier que le motif émis par le serveur est présenté à côté du jeu, ou accessible directement depuis son état.
3. Vérifier que l’action d’acquisition est bloquée pour ce jeu. Si le serveur est sollicité par une requête devenue obsolète, vérifier le refus et l’absence d’exécution.

**Réussite** — les cases du fournisseur et du type restent cochées. Le jeu affiche **Inutilisable** avec un motif précis, par exemple « Droit de téléchargement absent » ou « Couverture non vérifiée pour le territoire sélectionné ». La formulation distingue la préférence enregistrée de l’autorisation effective. Aucune acquisition n’est lancée. Archiver une capture du motif et la trace du contrôle côté serveur.

## 5. Ordonnancement et critères de livraison

| Jalon | Dépendances | Critère de passage |
|---|---|---|
| Navigation et globe | L0 → L1 → L2 | Quatre vues navigables, globe synchronisé et repli opérationnel |
| Consultation du registre et des données | L0 → L3 et L4, intégrés après L1 | Recherche, disponibilité et publications sur les données réelles de recette |
| Fournisseurs | L0 → L5 → L6, avec L4 pour la recette métier | Préférences persistées et acquisition contrôlée côté serveur |
| Guide utilisateur | L1 et contenu aligné sur L2 à L6 → L7 | Quatre aides contextuelles, sommaire complet et téléchargement Markdown |
| Réception | L1 à L7 → L8 | Dix planches et guide couverts, L8‑A et L8‑B réussis, écarts consignés |

Les décisions qui conditionnent le démarrage sont la portée des réglages fournisseurs, la matrice des droits par espace, le jeu de frontières autorisé et la correspondance des types avec les fiches qualifiées. La validation de la vue à 15 domaines peut avancer indépendamment du parcours natif. La livraison se prépare sur branche de travail avec PR et recette en préproduction selon le processus de validation Fadi.
