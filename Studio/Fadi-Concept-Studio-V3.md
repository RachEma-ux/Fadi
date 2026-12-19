# Fadi — Concept Studio consolidé

**Version :** 3.0 — 7 décembre 2026, heure de Suisse.  
**Statut :** proposition fonctionnelle et architecturale, avec contrats et critères de recette à valider avant réalisation.  
**Principe :** un module autonome par étape métier, des entrées identifiées, des résultats versionnés et une responsabilité explicite pour chaque donnée.  
**Base :** évaluation fournie dans la conversation, concept Studio V2, consolidation ASP-L00 en français et lecture ciblée du dépôt au commit `a4353c4026164675ae3a827faa70233b55167b15`.  
**Vérification :** audit statique des sources citées et contrôle documentaire. Aucune recette applicative nouvelle n’est revendiquée ; la rédaction de ce concept ne constitue pas l’implémentation des modules 05 et 06.

## 1. Décision de conception et portée

Studio est l’environnement de Fadi dans lequel l’utilisateur explore des scénarios, analyse des sites et leur contexte économique, conçoit un bâtiment, coordonne ses informations puis prépare ses livrables. Il peut commencer avec une question, une zone géographique, un programme, un modèle ou des quantités, selon le module choisi.

L’architecture conserve **GeoData → Studio → Parcours V5**. GeoData acquiert et qualifie les sources, ainsi que leurs prétraitements. Studio produit les études et leurs résultats. Parcours organise les décisions et le portfolio du projet à partir de révisions choisies. Les 21 étapes de Parcours conservent leurs numéros et leurs libellés.

La V3 rend les modules **05 — Analyse de sites de projets** et **06 — Analyses économiques** aussi explicites que les autres postes de travail. Le premier transforme un contexte spatial en diagnostic et en comparaison. Le second étudie les conditions démographiques, le marché, le programme et les conséquences économiques des scénarios. Les rapports de ces deux modules sont des productions métier identifiées.

Cette version couvre le produit, les frontières, les contrats, les règles de calcul, la représentation, le cycle de vie, les échanges, les livrables, le phasage et la recette. Elle cadre la future maquette HTML. Les choix de nommage de contrats nouveaux, les six onglets et les catalogues d’études internes sont des propositions, à rapprocher des conventions du dépôt avant implémentation.

### 1.1 Lecture critique de l’évaluation

L’évaluation identifie correctement les risques de duplication, le besoin de contrats versionnés, le manque de profondeur de 06 et la nécessité d’une maquette bornée. La vérification apporte quatre précisions :

1. **Une matrice de qualification des 36 familles GDE existe déjà.** Il faut la compléter avec les dépendances, les consommateurs et les preuves d’intégration ; créer un second catalogue la rendrait difficile à maintenir [M04].
2. **La référence GeoData actuelle est un renvoi sans copie de valeurs métier.** La version 2 proposée enrichit les références spatiales ; les résultats Studio passent par un contrat distinct [M01].
3. **Le solaire possède déjà des calculs et des fonctions de masques.** Le travail est une mutualisation avec des adaptateurs et une qualification des usages [M06], [M07].
4. **Les nombres de modules, d’outils, de familles et de lots sont distincts.** Le décompte de 45 modules autonomes n’est pas établi par les sources examinées. Le concept ne reconstitue pas artificiellement cet inventaire [M10], [M11].

### 1.2 Documents complémentaires

- [Concept dédié — Analyse de sites de projets](Fadi-Concept-Analyse-de-Sites-de-Projets.md).
- [Concept dédié — Analyse économique](Fadi-Concept-Analyse-Economique.md).
- [Annexe — Contrats, calculs, droits et cycle de vie](Fadi-Studio-V3-Contrats-et-Cycle-de-Vie.md), avec un exemple structurel de contrat et ses essais.
- [Annexe — Matrice des 36 familles GDE et cartographie des outils](Fadi-Studio-V3-Matrice-GDE-et-Capacites.md), conservant les libellés du catalogue existant.
- [Matrice GDE au format CSV](Fadi-Studio-V3-Matrice-GDE.csv), pour filtrer les dépendances et niveaux de preuve.

## 2. Organisation des modules et cartographie

### 2.1 Catalogue fonctionnel cible

| Entrée | Module | Responsabilité | Production propre |
|---|---|---|---|
| 00 | Sandbox | Explorer librement des géométries et implantations | Scénario expérimental |
| 01 | Dessin et modélisation | Concevoir les objets, espaces, relations et représentations de travail | Modèle architectural et variantes |
| 02 | BIM et coordination | Définir les exigences, fédérer, contrôler et suivre les écarts | Fédération, contrôles et observations |
| 03 | Visualisation, rendu et immersion | Examiner et présenter des états identifiés | Scènes et présentations |
| 04 | Documentation, métrés et collaboration | Établir les métrés constructifs, feuilles, dossiers et publications | Quantités et livrables documentaires |
| 05 | Analyse de sites de projets | Évaluer les conditions du site et les effets des scénarios | Étude spatiale et environnementale |
| 06 | Analyses économiques | Évaluer contexte, demande, programme et conséquences économiques | Étude économique et comparaison |

La correspondance étape/module est contrôlée dans les deux sens. Chaque module possède une étape métier ; chaque étape possède un module responsable. Une famille d’études, un outil, un onglet ou un service partagé ne crée pas automatiquement un module supplémentaire.

La numérotation ne fixe pas la chronologie. 05 peut précéder 01, puis être repris après une modification. 06 peut commencer sur un programme sans site géolocalisé lorsque sa méthode le permet. Une étude 05 peut être ouverte dans Studio directement depuis une sélection GeoData, sans passer par Sandbox.

### 2.2 Accès et échanges

```mermaid
flowchart TB
  G["GeoData : sources et versions"]
  X["Programme, modèles, métrés et hypothèses"]
  subgraph S["Studio"]
    A["00 Sandbox"]
    B["05 Analyse de sites"]
    C["06 Analyses économiques"]
    A -. "Scénario retenu" .-> B
    B -. "Contraintes et résultats" .-> A
    B -. "Incidences du site" .-> C
    A -. "Surfaces préliminaires" .-> C
  end
  G --> A
  G --> B
  G --> C
  X --> B
  X --> C
  B --> R["Résultats contrôlés et publications"]
  C --> R
  R --> P["Parcours V5 : décisions et portfolio"]
```

Les flèches désignent des échanges admissibles. Elles ne rendent pas les modules producteurs obligatoires : un import externe conforme peut fournir les mêmes types d’entrée. La succession GeoData → 00 → 05 → 06 constitue un parcours guidé possible, pas une chaîne de dépendances d’interface.

01 développe la conception ; 02 coordonne les modèles ; 03 présente les résultats ; 04 compose le dossier. 05 et 06 peuvent examiner, enregistrer et exporter leur synthèse propre sans devoir monter l’interface de ces quatre modules.

### 2.3 Traitement de l’annonce « 45 modules »

Le registre Studio examiné contient **64 identifiants d’outils et 15 familles**, tandis que les cartes actuelles exposent Sandbox et quatre domaines [M10], [M11]. Le rapprochement avec les mentions historiques de 45 outils figure dans l’annexe de cartographie, avec ses sources propres. Ces décomptes ne constituent pas une liste actuelle de 45 modules indépendants.

La cartographie exploitable comporte donc trois niveaux : les sept entrées cibles 00–06 ; les familles et outils rattachés à leurs responsabilités ; les services transversaux. L’annexe distingue les affectations constatées des propositions d’hébergement métier.

Un registre de modules cible doit contenir identifiant stable, étape propriétaire, mission, contrats d’entrée et de sortie, données possédées, dépendances publiques, politique d’enregistrement et preuve de disponibilité. Si un catalogue de 45 modules distincts est fourni ultérieurement, il sera rapproché ligne par ligne de ce registre. Cette absence ne bloque pas les contrats déjà définis pour 00–06.

## 3. Autonomie, réutilisation et architecture technique

### 3.1 Un espace propre pour chaque module métier

05 et 06 disposent de leur route, contrôleur de session, modèle de définition, résultats et espace de travail. Ajouter une valeur à l’énumération des domaines de la Planche actuelle ne suffit pas à produire cette autonomie. Le code existant des domaines 01–04 réutilise un espace partagé ; cette situation doit être caractérisée avant toute extraction [M11].

L’autonomie n’impose pas des microservices. Le monolithe modulaire et les services partagés restent adaptés au concept. Les frontières interdisent les imports privés entre interfaces métier. Les échanges passent par les contrats publics, services autorisés et adaptateurs.

### 3.2 Matrice de réutilisation

| Capital technique | Décision V3 | Condition de réutilisation |
|---|---|---|
| Console, routes et gestion des études Studio | Étendre | Nouveaux espaces autonomes ; projet optionnel selon l’opération |
| Sources, sites, droits et versions GeoData | Réutiliser | Accès par API et usages autorisés ; acquisition conservée dans GeoData |
| `geodata.reference-site/1` | Conserver et compléter par `/2` | Compatibilité, schémas distincts et absence de perte silencieuse |
| Modèle de site du domaine | Mutualiser par DTO stable | Aucune sérialisation directe des objets internes ou des fonctions |
| Terrain, compositions et classification | Réutiliser | Méthode et couverture adaptées à l’usage annoncé |
| Solaire et navigation 3D | Mutualiser | Calculs neutres et adaptateurs d’hôtes séparés |
| Colorgram et styles | Raccorder | Réglages persistants, sémantique, verrous et historique conservés |
| GDE | Compléter le catalogue et ses preuves | Une seule matrice ; disponibilité déclarée par famille et par usage |
| C2 | Réutiliser pour le récit | Temps narratif distinct du temps physique ; lecteur commun |
| Comparaison | Étendre | Révisions, conventions et différences de base explicites |
| Orchestration de 05 et de 06 | Construire | Définition, suffisance, tâches, résultats, contrôles et publication |
| Rapports analytiques 05 et 06 | Construire | Livrables structurés, reproductibles et contrôlables |

Un composant nommé dans l’audit ne vaut pas intégration achevée. L’adaptateur, les droits, les modes de session et la recette restent à vérifier pour chaque consommateur.

### 3.3 Deux moteurs communs et une capacité de diagrammes

Le **Compute Engine** reçoit des entrées qualifiées et produit des calculs, géométries dérivées et métriques. Le **3D Engine** gère les primitives de scène, caméras, sélection, visibilité, styles et animations. Les hôtes résolvent les données et pilotent ces services.

Le **Geospatial Diagram Engine** est la capacité transversale qui organise la représentation de résultats géospatiaux à partir de ces deux moteurs. Il ne devient ni une troisième infrastructure de calcul, ni un second moteur de rendu, ni une base ou file de tâches concurrente [M03].

Les premières analyses et représentations 2D peuvent être réalisées avant la totalité des capacités 3D. L’absence de WebGL ne doit pas empêcher de consulter un tableau, une carte 2D admissible ou un rapport déjà enregistré.

## 4. Contrats versionnés et consommation des données privées

### 4.1 Contrat existant et extension proposée

`geodata.reference-site/1` contient des références de versions, empreintes, méthodes, paramètres, provenance et exclusions pour six rubriques : unités, indicateurs, services, prix, grilles et terrain. Son entrée est ponctuelle. Il ne transporte pas de valeurs d’indicateur, de prix ou d’altitude et exclut actuellement la transmission des imports personnels [M01].

La V3 propose **`geodata.reference-site/2`**, avec les sections suivantes :

| Section | Contenu cible |
|---|---|
| Identité | Format, version, référence et date de constitution |
| Périmètres | Point, Polygon ou MultiPolygon ; plusieurs périmètres avec rôle, identité et révision |
| Référentiels | CRS horizontal, ordre des axes, unités, référence verticale applicable et transformations |
| Sources et couches | Identifiants des jeux, versions, artefacts, empreintes et sélecteurs utiles |
| Qualification | Dates, couverture, résolution, précision connue et lacunes |
| Lecture | Méthode de préparation, version et paramètres de sélection |
| Politique d’usage | Références des décisions de droits et conditions d’export ; instant de vérification |
| Exclusions et intégrité | Portions exclues, motifs, canonicalisation et empreinte |

La version 1 reste inchangée et acceptée. Son adaptation conserve l’original et n’ajoute aucun droit. Une réduction de `/2` vers `/1` n’est permise que lorsque le contenu est représentable ; sinon le destinataire reçoit un refus ou un rapport explicite de perte.

**Les résultats d’analyse produits par Studio appartiennent à un contrat Studio distinct.** Le besoin de transmettre sources et résultats se résout dans la définition de l’étude, qui référence les deux. GeoData ne devient pas le propriétaire des calculs économiques ou des études de site de Studio.

### 4.2 Registre des interfaces proposées

| Contrat | Responsabilité |
|---|---|
| `geodata.reference-site/2` | Références spatiales et sources enrichies |
| `fadi.site-context/1` | DTO commun de parcelle, périmètre, observations et transformations |
| `fadi.private-transfer/1` | Demande authentifiée de consommation ou transfert dans un espace destinataire |
| `studio.study-definition/1` | Question, scénarios, entrées, méthode, hypothèses et paramètres |
| `studio.analysis-result/1` | Résultat versionné, valeurs, unités, géométries, provenance et limites |
| `studio.representation/1` | Présentation attachée à un résultat |
| `studio.parcours-handoff/1` | Références validées, usage et décision de réception dans Parcours |

Ce registre désigne des responsabilités de contrat, sans imposer sept nouveaux services. Les enveloppes existantes doivent être adaptées lorsque leur sens est compatible. `geospatial-zone-plan/1`, déjà présent pour le contour de zone, reste distinct du contrat plus général `geospatial-diagram/1` proposé dans la spécification GDE [M03], [M05].

`SiteParcel`, `SiteGeographic`, `SiteContext`, `SiteObservations`, `SiteElevation`, `SiteOption` et `siteOptions()` constituent un capital de domaine. L’interface stable transmet les données utiles ; les fonctions de conversion et structures internes ne sont pas sérialisées telles quelles. Une option d’implantation reste une proposition et ne prouve pas une autorisation de construire [M09].

### 4.3 Autorisation et confidentialité

Une empreinte valide prouve une intégrité comparée ; elle n’accorde aucun droit. Le serveur vérifie l’identité, l’espace, l’ACL de l’étude, les droits d’usage de chaque source, le destinataire et la politique d’export. Ces contrôles sont réalisés pour l’action demandée : consulter, calculer, conserver, partager, télécharger ou exporter.

La consommation privée dans le même espace et le partage à un autre utilisateur sont deux opérations différentes. Le code distingue déjà les usages privés autorisés de certains imports et leur partage refusé [M02]. Le nouveau contrat ne doit pas transformer une permission de calcul en permission de diffusion.

La procédure cible est : sélectionner les références ; demander un usage et un destinataire ; faire évaluer les droits côté serveur ; créer une entrée d’étude autorisée ; journaliser la décision. Le client ne transmet aucune clé fournisseur ni permission faisant autorité.

Les dérivés conservent une politique issue de leurs sources. Une agrégation ne rend pas automatiquement un résultat public. Une exception éventuelle exige une règle et une transformation admissibles. Les droits inconnus produisent un état distinct d’un refus, mais bloquent l’opération concernée.

## 5. Modèle d’étude, sauvegarde et séparation des responsabilités

### 5.1 Trois objets indépendants

| Objet | Contenu | Modification |
|---|---|---|
| **Définition** | Question, site éventuel, sources, scénario, hypothèses, paramètres et méthode | Nouvelle révision de travail ; dépendances analytiques examinées |
| **Résultat** | Valeurs, géométries dérivées, méthode, sources exactes, qualité et limites | Résultat immuable d’une exécution identifiée |
| **Représentation** | Caméra, couleurs, légende, visibilité, espacement d’éclaté et récit | Révision de présentation ; calcul scientifique conservé |

Un filtre visuel masque une catégorie sans modifier le calcul. Un filtre analytique change la population ou les objets étudiés et fait partie de la définition. Une affectation sémantique qui modifie les classes de calcul est analytique ; un simple changement de palette est visuel.

Les coordonnées d’un éclaté servent à présenter les couches. Les altitudes du terrain et les quantités restent fondées sur la géométrie de référence. Le temps de présentation C2 ne devient pas implicitement la date physique d’une simulation.

### 5.2 Quatre modes de travail

1. **Session temporaire**, avec sa limite de conservation annoncée.
2. **Étude autonome enregistrée**, possédée par un compte ou un espace autorisé, sans projet fictif.
3. **Étude rattachée**, après choix explicite d’un projet et de son contexte.
4. **Révision publiée**, figée et consultable selon les droits courants.

La persistance durable des nouvelles études autonomes doit être construite ou adaptée ; elle ne découle pas automatiquement du stockage actuel des études rattachées. Les fonctions propres de sauvegarde Sandbox ne doivent pas être confondues avec le document temporaire de la Console actuelle.

### 5.3 Propriété des données

GeoData conserve les sources. 00 possède ses expérimentations ; 01 les objets de conception ; 02 les exigences et contrôles de coordination ; 03 les scènes ; 04 les définitions de métrés constructifs et dossiers ; 05 les paramètres et résultats spatiaux ; 06 les hypothèses, affectations et résultats économiques.

Les services de collaboration et publication sont communs, avec droits par action. Une correction adressée à un autre module passe par une demande explicite. Une estimation n’écrit pas directement dans le métré ou la maquette qui lui sert de source.

## 6. Module 05 — Analyse de sites de projets

### 6.1 Mission et productions

05 permet de comprendre un site, de comparer plusieurs sites ou d’évaluer des implantations. Il doit produire un diagnostic dont chaque indicateur peut être relié à sa source, son périmètre, sa méthode et ses limites.

Ses entrées sont les périmètres choisis, les versions GeoData, les observations et hypothèses, et, lorsque nécessaire, des scénarios Sandbox ou modèles architecturaux. Une maquette n’est pas une condition générale d’ouverture. Les analyses affichent leurs prérequis et les données manquantes.

Les sorties comprennent fiche de site, cartes, diagrammes, indicateurs, comparaisons, observations, recommandations et rapport analytique. Harmonie intervient dans les relations au paysage, au voisinage, aux accès, aux orientations et aux usages, avec des critères et justifications explicites.

### 6.2 Catalogue de seize familles proposé

La consolidation ASP-L00 mentionne seize familles sans les nommer. La V3 propose la nomenclature suivante pour couvrir le périmètre, sans la présenter comme un catalogue déjà implémenté :

| Famille proposée | Travail | Sortie principale |
|---|---|---|
| Référencement et qualité | Définir le site et examiner couverture et provenance | Fiche et lacunes |
| Parcellaire et géoréférencement | Qualifier limites, bornes et transformations | Périmètre exploitable |
| Relief, terrain et coupes | Examiner altitudes, relief et sections | Profils et indicateurs |
| Morphologie bâtie | Examiner plein/vide, volumes et hauteurs | Lecture du contexte bâti |
| Occupation, usages et paysage | Classer les occupations et relations paysagères | Composition territoriale |
| Ratios spatiaux | Appliquer les définitions retenues | Indicateurs et couverture |
| Mobilité et accessibilité | Étudier les réseaux et déplacements selon les données | Indicateurs d’accès |
| Équipements et services | Examiner proximités, couverture et usages | Fiche d’équipements |
| Trajectoires solaires | Calculer les positions et courses | Diagramme géométrique |
| Ombres et exposition géométrique | Étudier obstacles, récepteurs et périodes | Masques et durées qualifiées |
| Champs environnementaux | Examiner les champs disponibles selon leur aptitude | Résultats et limites scientifiques |
| Eau et risques naturels | Croiser sources et scénarios admissibles | Diagnostic documenté |
| Réglementation et contraintes | Relier pièces, exigences et périmètres applicables | Contraintes sourcées |
| Implantation et Harmonie | Évaluer orientations et relations au contexte | Recommandations argumentées |
| Scénarios et comparaison | Comparer sites et variantes | Écarts et compromis |
| Synthèse et rapport | Examiner, accepter et livrer les résultats | Rapport versionné |

Ces familles d’études ne sont pas les 36 familles de représentation GDE. Plusieurs diagrammes peuvent représenter une étude ; un diagramme peut servir plusieurs études. Les données et méthodes admissibles déterminent la disponibilité réelle.

### 6.3 Rapport analytique

Le rapport constitue une production autonome. Il contient question, périmètres, sources et versions, lacunes, méthodes, paramètres, hypothèses, résultats, comparaisons, limites, contrôles et décision. Les figures référencent les mêmes résultats que les tableaux.

La sélection d’une belle vue ne suffit pas à former une conclusion. Le rapport distingue résultat, interprétation et recommandation. Une carte réglementaire ou un zonage proposé ne constitue pas à lui seul une décision administrative. 04 peut assembler ce rapport avec les autres livrables sans en recalculer les indicateurs.

## 7. Module 06 — Analyses économiques

### 7.1 Mission et autonomie

06 étudie le contexte démographique et économique, la demande potentielle, le marché, le positionnement du programme, ses coûts et ses scénarios de réalisation. Son contenu dépasse la valorisation d’un métré.

Il peut commencer par un territoire, un programme ou des quantités importées. Un site, une étude 05 ou une maquette ne sont requis que par les méthodes qui en dépendent. La sortie conserve toujours la question étudiée, le périmètre et les hypothèses retenues.

### 7.2 Fonctions structurantes

| Groupe de fonctions | Entrées | Production et condition |
|---|---|---|
| Diagnostic territorial et démographique | Territoires, populations, ménages, activités et périodes compatibles | Profil et segments ; une observation ne devient pas automatiquement une prévision |
| Offre, prix et demande | Observations qualifiées, segments, besoins et hypothèses | Références de marché et scénarios de demande ; annonces, transactions et estimations restent distinguées |
| Programmation | Usages, surfaces, contraintes de site et objectifs | Alternatives de programme avec compromis explicites |
| Estimation initiale et détaillée | Ratios ou métrés, prix compatibles et périmètres | Estimation ventilée et couverture des postes |
| Incidences du site | Résultats 05 et règles de traduction économique | Effets économiques des implantations, avec méthode |
| Dépenses, recettes et calendrier | Hypothèses datées, échéances et conventions | Flux et besoins selon le périmètre de l’étude |
| Comparaison et sensibilité | Scénarios, paramètres et plages justifiées | Écarts expliqués, paramètres déterminants et seuils calculables |
| Synthèse et rapport | Résultats examinés et critères de choix | Note argumentée et réserves |

Le document dédié développe seize familles internes, des règles de calcul et vingt-deux critères de recette. Cette nomenclature est une proposition de 06, distincte des seize familles de 05 et des 36 familles GDE.

### 7.3 Sources et conventions

GeoData fournit les références territoriales et économiques qu’il possède effectivement. Les coûts de construction, devis, calendriers et hypothèses peuvent venir d’autres sources autorisées ou d’une saisie déclarée. La priorité HCP demandée pour les statistiques marocaines concernées est conservée ; la couverture et la définition de l’indicateur restent à vérifier.

L’étude fixe devise, date de référence, taxes incluses ou exclues, unités, définition des surfaces, périmètre des postes et horizon utile. Une conversion conserve la valeur initiale, la source et la transformation. Les moyennes, pourcentages et séries territoriales utilisent les dénominateurs et pondérations appropriés.

Une donnée communale ne devient pas une valeur de parcelle par simple proximité. Un indicateur démographique n’établit pas seul un volume de ventes. Les règles qui relient observation, besoin et scénario doivent être explicites.

### 7.4 Quantités, prix et calculs

04 reste responsable des métrés constructifs qu’il produit ; 05 des indicateurs physiques du site. 06 associe ses hypothèses de valorisation aux références reçues. Un ajustement économique demeure séparé de la quantité source.

Un ratio global et un détail couvrant la même prestation ne s’additionnent pas silencieusement. Chaque poste indique s’il est inclus, remplacé, exclu ou supplémentaire. Les valeurs manquantes restent visibles et les totaux partiels annoncent leur couverture.

Les dépenses initiales, les charges récurrentes et les recettes sont séparées. Les flux temporels déclarent leurs conventions. Une actualisation éventuelle exige un taux, une période et une méthode fournis explicitement ; aucun taux de rendement ou résultat de marché n’est inventé.

Les scénarios bas, central et haut sont des hypothèses, sans probabilité implicite. Une simulation probabiliste future exige distributions, dépendances et reproductibilité. L’utilisateur doit pouvoir examiner les compromis spatiaux et économiques sans qu’un score unique impose la décision.

## 8. Ratios : registre de définitions et calcul spatial

### 8.1 Définition complète d’un ratio

Un ratio possède un identifiant et une version, une question, une formule, la définition du numérateur et du dénominateur, des unités, un périmètre spatial et temporel, une méthode de mesure, des exclusions et une source. Lorsqu’il est réglementaire, il porte le document, l’article, la juridiction, la période et les conditions d’applicabilité.

Les sigles CES, BCR, COS et FAR ne sont pas traités comme des synonymes universels. Une famille géométrique commune peut servir plusieurs règles ; chacune conserve sa définition. L’absence d’une règle applicable permet éventuellement un ratio géométrique descriptif clairement nommé, sans conclusion de conformité.

### 8.2 Registre initial proposé

| Indicateur | Définition à fixer | Contrôle déterminant |
|---|---|---|
| Emprise géométrique | Union des emprises retenues, découpée par l’emprise d’étude / surface de référence | Recouvrements et trous |
| CES ou BCR applicable | Emprise admissible et surface de référence selon la pièce applicable | Inclusion des objets et provenance de la règle |
| COS ou FAR applicable | Surface de plancher pertinente / surface de référence selon la définition | Déductions, niveaux et conventions de surface |
| Végétalisation | Surface végétalisée définie / surface du périmètre d’étude retenu | Couvert végétal, sols et superpositions distingués |
| Imperméabilisation | Surface imperméable définie / surface de référence | Nature des matériaux et surfaces inconnues |
| Voirie | Surface ou longueur de réseau selon l’indicateur | Ne pas mélanger indicateurs surfaciques et linéaires |
| Densité de population | Effectif compatible / surface territoriale choisie | Période, unités et couverture |
| Mixité des usages | Distribution ou indice explicitement choisi | Catégories et pondérations |
| Distribution des hauteurs | Effectifs ou surfaces par classe définie | Hauteurs manquantes et base de pondération |
| Distribution des pentes | Surfaces par classe selon le terrain retenu | Résolution, unité et zones sans altitude |
| Couverture classée | Surface classée de façon admissible / surface étudiée | Séparer « autre classe » de « non classé » |

### 8.3 Règles de calcul

Le calcul résout les versions, valide les géométries et choisit un référentiel de mesure adapté. Il découpe les objets au périmètre réel, traite trous et parties disjointes, puis applique unions, intersections ou priorités de classe selon la définition. Les transformations et tolérances sont conservées.

Deux modes sont distincts : une partition de classes exclusives, dont les règles d’arbitrage sont connues ; des couches thématiques superposables, dont les pourcentages ne sont pas nécessairement additifs. Les surfaces non couvertes et non classées restent explicites. Aucune correction ne force artificiellement une somme à 100 %.

Un dénominateur nul ou incompatible rend le ratio non calculable. Une donnée partielle produit un résultat partiel seulement si la méthode l’autorise, avec couverture et sens exact de la valeur. Le démonstrateur fictif de 10 hectares reste un exercice de partition simplifiée, jamais une preuve de complétude d’un site réel.

## 9. Solaire et environnement

### 9.1 Réutilisation des calculs solaires

Les sources contiennent `heuresEtude()`, `planEtudeSolaire()`, `diagrammeSolaire3D()`, `segmentsDiagramme()` et `poserDiagrammeSolaire()`. Le dernier crée des objets Planche ; il reste dans l’adaptateur de cet hôte. Les calculs neutres sont mutualisés pour les adaptateurs Planche et Studio 05 [M06].

`positionSoleil()` provient de `soleil-l5.ts`, qui se réfère à un algorithme NOAA et contient aussi `silhouetteMasques()`, `estMasque()` et `courseSolaire()`. Le concept ne présente pas ces fonctions comme absentes. Leur présence ne démontre pas une précision indépendamment validée pour tous les usages [M07].

La cible distingue quatre niveaux : trajectoire astronomique ; visibilité géométrique avec obstacles ; durée potentielle d’exposition de récepteurs ; rayonnement énergétique. Chaque niveau ajoute ses données et sa méthode. L’ensoleillement observé, les heures potentielles d’exposition et le rayonnement ne sont pas fusionnés dans un bouton aux résultats indifférenciés.

Les entrées incluent localisation, nord, dates, référence horaire, fuseau et décalage pertinent, révisions des obstacles, récepteurs, pas, tolérances et méthode. Une série qui traverse un changement d’heure conserve les instants corrects. Les contextes absents sont signalés ; les obstacles non fournis ne sont pas supposés pris en compte.

### 9.2 Qualification environnementale

E0–E3 sont déjà déduits de la nature et de la preuve : illustratif, indicatif, modélisé, observé ou officiel selon les règles existantes. Ils ne deviennent pas des niveaux choisis librement par un utilisateur [M08].

Le concept ajoute ou conserve séparément nature, échelle, méthode, résolution spatiale et temporelle, couverture, incertitude et aptitude à la question étudiée. Une mesure de station ne représente pas automatiquement les conditions entre deux bâtiments. Un rendu animé n’ajoute aucune précision aux données.

Les restrictions actuelles des champs environnementaux sont conservées : E0 sans valeurs, légende chiffrée ni animation ; E1 avec valeurs et légende ; E2/E3 avec animation admissible. Cette politique s’applique au rendu scientifique des champs concernés, sans confondre une hypothèse économique explicitement chiffrée avec une observation environnementale.

Les interpolations admises ne remplacent pas les valeurs manquantes par zéro. L’extrapolation hors domaine ne devient pas implicite. Les simulations spécialisées, notamment le vent local ou le confort, exigent un solveur, des données et une qualification propres.

## 10. GDE, Colorgram et représentations

Le catalogue conserve ses **36 familles** : huit de territoire/urbanisme, six de mobilité, douze d’environnement, cinq de démographie/économie et cinq de projet [M03]. La matrice détaillée figure en annexe.

La matrice existante de qualification distingue des possibilités et besoins par famille. La V3 lui ajoute les données nécessaires, l’opération Compute, les capacités 2D/3D, le consommateur métier et la preuve d’intégration. Aucun identifiant d’exigence `GDE-01` à `GDE-14` n’est réutilisé comme identifiant d’une des 36 familles [M03], [M04].

Trois états sont séparés : capacité technique du gabarit ; suffisance des données de l’étude ouverte ; acceptation pour l’usage annoncé. Un gabarit peut exister et rester indisponible faute de sources. Une primitive de terrain ne démontre pas une chaîne complète d’analyse, de représentation et de publication.

Colorgram conserve les palettes personnelles, affectations sémantiques, verrous, historique et réglages de reprise. Les catégories de données restent identifiables indépendamment de la couleur. Un changement de palette est visuel ; une modification de la classification utilisée dans un calcul produit une nouvelle définition analytique.

Carte, axonométrie, coupe et éclaté utilisent les mêmes identités d’objets et références de résultats. La sélection reste stable. Une coupe peut être une opération géométrique dérivée ; son déplacement purement visuel ne change pas les valeurs sources. Toute nouvelle section calculée possède les entrées dont elle dépend.

03 fournit la présentation avancée et C2 le récit existant. 05 et 06 disposent néanmoins d’un aperçu autonome. Le mouvement réduit, le clavier, le tactile, les légendes et le repli 2D font partie de la recette.

## 11. Cycle de vie, calcul, cache et publication

### 11.1 Cycle d’une étude

```mermaid
flowchart TB
  D["Définition et entrées"] --> Q{"Données suffisantes et autorisées ?"}
  Q -->|Non| L["Lacunes expliquées"]
  L --> D
  Q -->|Oui| C["Calcul identifié"]
  C --> R["Résultat versionné"]
  R --> V{"Contrôle métier"}
  V -->|Correction| D
  V -->|Acceptation| P["Publication figée"]
  P --> N["Nouvelle révision proposée"]
  N --> D
```

Une analyse partielle n’est exécutée que si la méthode le permet. Le contrôle explique sa couverture. La validation porte sur un résultat, une révision et un usage déterminés ; elle ne vaut pas autorisation générale pour tous les usages futurs.

### 11.2 Statuts orthogonaux

| Dimension | États proposés |
|---|---|
| Admissibilité | Brouillon, prête, entrées insuffisantes |
| Exécution | Non lancée, en file, en cours, terminée, échouée, annulée |
| Couverture | Complète pour le périmètre, partielle |
| Actualité analytique | Conforme aux entrées retenues, à recalculer |
| Contrôle métier | Non examiné, en revue, accepté, refusé |
| Diffusion | Non publié, publié, retiré, remplacé |
| Accès | Accessible, limité, refusé, source indisponible |

Une estimation peut être partielle et à recalculer. Une révocation peut rendre un résultat inaccessible sans changer la validité mathématique du calcul historique. Une nouvelle version disponible annonce une actualisation possible ; seule son adoption change les entrées retenues.

### 11.3 Cache et concurrence

La clé analytique durable inclut le format, la méthode et sa version, les sources et leurs empreintes, le scénario, les paramètres, les unités et les conventions utilisées par le calcul. Les références spatiales, transformations, résolutions et tolérances sont incluses lorsqu’elles sont applicables ; les conventions économiques comprennent notamment la devise, la date de référence, le traitement des taxes et l’horizon lorsqu’ils influencent le résultat. Les styles et caméras utilisent une clé de représentation distincte. La canonicalisation conserve l’ordre des séquences significatives et ne crée pas de collisions par arrondi arbitraire.

Le cache est cloisonné selon l’espace de sécurité et les sources autorisées. Les droits sont revérifiés avant restitution, même lors d’un succès de cache. Les résultats publics réutilisables ne sont partagés que lorsque leur politique le permet.

Chaque exécution porte son identifiant, la révision attendue, l’empreinte d’entrée et la tentative active. L’engagement d’un résultat courant est conditionnel côté serveur. Un ancien calcul terminé tardivement ne remplace pas un résultat nouveau. L’annulation ne suffit pas : l’écriture d’un résultat devenu périmé doit également être empêchée.

### 11.4 Gel et droits courants

Une publication fige son manifeste, ses résultats et les entrées utilisées. La nouvelle version est une nouvelle livraison. Les approbations ne sont pas transférées automatiquement.

La révocation d’un droit bloque les accès et exports concernés, invalide les décisions de droits en cache et empêche une tâche d’engager ou diffuser un résultat non autorisé. Le journal conserve acteur, action, références, décision, motif et date. Les contrôles d’accès ne promettent pas de rappeler les fichiers déjà téléchargés.

## 12. Remise vers Parcours V5

Le contrat `studio.parcours-handoff/1` référence module, étude, scénario, révision, résultats et pièces, empreinte du manifeste, contrôle métier, usage attendu, limites et destination Parcours. Le serveur vérifie les droits courants avant réception et consultation.

Parcours conserve la référence et la décision de rattachement. Il ne relance pas les calculs Studio. Une nouvelle livraison est proposée au responsable, avec comparaison des changements. L’ancienne référence demeure identifiable selon les règles de conservation.

| Étape Parcours conservée | Contribution possible de 05 | Contribution possible de 06 |
|---|---|---|
| 01 — Parcelle / Site | Dossier parcellaire et contexte | Données économiques territoriales pertinentes |
| 02 — Réglementation | Contraintes et sources applicables | Incidences économiques documentées des hypothèses retenues |
| 03 — Marché / Demande | Contexte et indicateurs territoriaux | Analyse de l’offre, de la demande et des références de marché |
| 04 — Idée / Stratégie | Opportunités et comparaison des sites | Positionnement et scénarios de programme |
| 05 — PMO | Études complémentaires nécessaires | Postes, données et expertises économiques à prévoir |
| 06 — Atelier architectural | Contexte et contraintes de conception | Objectifs et incidences économiques des options |
| 07 — Esquisser | Orientations et variantes d’implantation | Premières estimations et comparaisons |
| 08 — Faisabilité | Analyses physiques et spatiales | Faisabilité économique selon les hypothèses |
| 09 — Évaluation | Comparaison multicritère | Sensibilités et compromis |
| 10 — Vérifications | Preuves, limites et contrôles | Contrôle des conventions, sources et calculs |
| 11 — Go / No Go | Synthèse spatiale argumentée | Synthèse économique et réserves |

Cette matrice reprend les destinations de la consolidation ASP-L00. Elle ne remplace pas le registre des 21 étapes et ne crée pas de nouvelle numérotation. Une même étude peut servir plusieurs étapes, avec un usage et un rattachement explicites.

## 13. Interface et cahier de la maquette HTML

### 13.0 Console d’entrée et continuité du travail

La capture fournie montre cinq cartes : Sandbox et les quatre domaines 01–04. La Console cible conserve cette lisibilité et ajoute les accès autonomes 05 et 06. Chaque carte expose sa mission, son action principale et sa disponibilité. Les études récentes, les éléments favoris et la recherche donnent un accès direct aux travaux ; les 64 outils ne deviennent pas 64 cartes d’accueil.

Le contexte courant reste visible : session temporaire ou étude enregistrée, projet éventuel, scénario, sources retenues, révision et état des résultats. Le sélecteur de références GeoData est disponible dans 00, 05 et 06 selon leurs besoins. Une acquisition ou un chargement de données est annoncé au moment de l’action ; l’ouverture de la Console ne sélectionne pas implicitement les données d’un projet.

Le texte de la capture « rien n’est lu ni enregistré » doit être remplacé pour rester exact dès qu’une session lit GeoData. Texte cible proposé : **« Ouvrez un module pour explorer ou analyser. Choisissez les données à utiliser. Vous pouvez enregistrer une étude autonome ou la rattacher à un projet. »** La durée de conservation d’une session temporaire est indiquée dans son espace de travail. « Enregistrer une étude », « Rattacher à un projet », « Exporter » et « Publier » correspondent à des actions et des droits distincts.

Sandbox conserve sa route et son espace indépendant. Un envoi vers 05 transmet la révision choisie d’un scénario ; il ne rattache pas automatiquement l’expérience à une étape Parcours. L’étape 00 désigne ici l’exploration libre de Studio, sans créer une étape 00 dans le Parcours V5.

### 13.1 Six onglets proposés

La consolidation mentionne six onglets sans fournir leurs libellés. La V3 propose une structure commune, adaptée au contenu de chaque module :

| Onglet | Studio 05 | Studio 06 |
|---|---|---|
| Cadrer | Question, site, scénarios et critères | Question économique, programme et conventions |
| Données | Périmètres, sources, versions et lacunes | Territoires, observations, quantités, prix et hypothèses |
| Analyser | Méthodes spatiales et paramètres | Méthodes économiques et postes |
| Comparer | Sites, implantations et indicateurs | Scénarios, écarts et sensibilités |
| Présenter | Cartes, GDE, Colorgram et récit | Tableaux, graphiques et représentations pertinentes |
| Livrer | Contrôles, rapport et remise | Contrôles, note économique et remise |

Ce sont des vues de travail, accessibles au moment utile. Elles n’imposent pas un assistant linéaire. Chaque analyse déclare ses prérequis et explique une indisponibilité.

### 13.2 Périmètre borné de la maquette

La prochaine réalisation proposée est une maquette HTML interactive de 05, accompagnée d’un parcours économique représentatif dans 06. Elle vérifie l’ergonomie, les états et les échanges. Les scènes et données de démonstration sont explicitement synthétiques. Les 36 familles sont consultables dans le catalogue avec leurs états réels de démonstration ; la maquette ne simule pas 36 solveurs opérationnels.

Le corpus comprend un site simple, un périmètre avec trou ou parties disjointes, deux implantations, un jeu incomplet et un jeu dont un droit est retiré. Les transitions scientifiques simulées portent une mention explicite. Les calculs purs éventuellement réellement exécutés dans le prototype sont nommés et vérifiés séparément.

### 13.3 Matrice de validation de la maquette

| Essai proposé | Critère observable |
|---|---|
| Accès direct | Ouvrir 05 sans projet, Sandbox ou session 01 ; ouvrir le parcours 06 sans étude 05 |
| Seize familles d’études | Retrouver les 16 entrées de 05, leur mission, leurs données requises et leur état |
| Six onglets | Naviguer sans perdre les paramètres de l’étude ; aucune étape artificiellement obligatoire |
| Catalogue GDE | Retrouver les 36 libellés, la disponibilité et l’explication des blocages |
| Vues spatiales | Passer carte/axon/coupe/éclaté en conservant sélection et identité des données |
| Styles | Changer palette, caméra ou espacement sans nouvelle requête de calcul analytique |
| Ratios | Montrer recouvrements, surfaces non classées, dénominateur nul et couverture partielle |
| Solaire | Distinguer trajectoire, masques, exposition et rayonnement ; afficher les entrées manquantes |
| Environnement | Montrer niveau E0–E3, échelle, résolution et limites ; respecter les restrictions de rendu |
| Comparaison | Afficher les différences de sources, périodes et conventions avant un classement |
| Transmission | Prévisualiser les références remises à 00, 01, 06, 04 ou Parcours |
| Enregistrement | Fermer et rouvrir selon la politique annoncée, sans faire passer un brouillon local pour une sauvegarde serveur |
| Droits | Refuser l’export simulé d’une source non autorisée et conserver un motif lisible |
| Rapport | Relier chaque figure et indicateur à un résultat et à ses sources |
| Accessibilité | Actions nommées, clavier, tactile, mouvement réduit et repli lisible |

La recette de la maquette ne vaut ni qualification scientifique, ni validation de sécurité serveur, ni performance de production. Chaque écart retenu renvoie à une exigence du concept ; une nouvelle fonction hors périmètre fait l’objet d’une modification de version documentée.

## 14. Plan de réalisation et dépendances

### 14.1 Lots 05 et jalons conservés

Les numéros et regroupements de la consolidation ASP-L00 sont conservés. Le détail d’intitulé ci-dessous est proposé pour rendre chaque lot vérifiable.

| Jalon | Lot | Livraison attendue |
|---|---|---|
| J0 — Fondations | ASP-L00 | Audit, inventaires, écarts et preuves |
| J0 | ASP-L01 | Carte Console et espace autonome 05 |
| J0 | ASP-L02 | Contrats, compatibilité et consommation privée |
| J0 | ASP-L03 | Modèle d’étude, droits, révisions et persistance |
| J1 — Contexte spatial | ASP-L04 | Site, terrain, contexte bâti et géoréférencement |
| J1 | ASP-L05 | Ratios et opérations géométriques qualifiées |
| J2 — Représentation et soleil | ASP-L06 | GDE, Colorgram, coupes et éclatés selon capacités |
| J2 | ASP-L07 | Solaire mutualisé et adaptateurs |
| J3 — Analyses spécialisées | ASP-L08 | Mobilité et accessibilité |
| J3 | ASP-L09 | Champs environnementaux et qualification |
| J3 | ASP-L10 | Réglementation, contraintes et risques documentés |
| J4 — Expérimentation | ASP-L11 | Échanges Sandbox et variantes |
| J4 | ASP-L12 | Comparaison de sites et de scénarios |
| J5 — Communication | ASP-L13 | Présentation, narration et lecteur C2 |
| J5 | ASP-L14 | Rapport, exports et remise |
| J6 — Réception | ASP-L15 | Recette privée P.118 et validation transversale |

### 14.2 Réalisation de 06

Le document économique propose ECO-L00 — Inventaire, périmètre et contrats ; ECO-L01 — Étude autonome, conventions et hypothèses ; ECO-L02 — Sources et qualification ; ECO-L03 — Programme et estimation initiale ; ECO-L04 — Métrés, prix et couverture des postes ; ECO-L05 — Diagnostic territorial et demande ; ECO-L06 — Variantes, comparaisons et sensibilités ; ECO-L07 — Flux et méthodes temporelles ; ECO-L08 — Rapport, publication et Parcours ; ECO-L09 — Recette transversale. Ces identifiants sont proposés et doivent être rapprochés du suivi canonique avant création de tâches.

Les contrats, jeux d’essai et interfaces sont préparés avant l’intégration métier. Les premières estimations de 06 peuvent utiliser un programme ou un métré importé ; elles n’attendent pas toute la couverture de 05. Les premiers ratios et plans 2D n’attendent pas la totalité du 3D Engine.

Les priorités du modèle architectural restent le LOD 300 architectural puis la coordination Architecture + Structure. Les analyses enrichissent ce travail avec des contrats stables ; elles ne réclament pas une réécriture préalable de tous les outils.

### 14.3 Ordre de preuve

1. Contrats, droits et modes de conservation spécifiés avec cas de compatibilité.
2. Maquette HTML validée sur les parcours et états annoncés.
3. Première chaîne 05 : sources → analyse réelle limitée → résultat → rapport → remise.
4. Première chaîne 06 : programme ou métré → hypothèses → estimation réelle → comparaison → rapport.
5. Échanges entre modules et révisions contrôlées.
6. Qualification progressive des familles, exports, performances et usages privés.

## 15. Validation, risques résiduels et décisions

### 15.1 Recette transversale minimale

| ID proposé | Essai | Attendu |
|---|---|---|
| STV3-01 | Ouvrir 05 et 06 directement | Aucun projet fictif ni session d’un autre module requise |
| STV3-02 | Consommer `/1` après introduction de `/2` | Compatibilité conservée et original intact |
| STV3-03 | Présenter un périmètre ou CRS invalide | Refus de l’opération concernée avec motif |
| STV3-04 | Envoyer une empreinte valide sans droit suffisant | Accès refusé ; intégrité distincte de l’autorisation |
| STV3-05 | Utiliser une source privée puis tenter son partage | Usages évalués séparément |
| STV3-06 | Modifier un style, une caméra ou un éclaté | Aucune nouvelle requête de calcul analytique et valeurs inchangées |
| STV3-07 | Modifier une entrée analytique retenue | Nouveau résultat ou état à recalculer ciblé |
| STV3-08 | Terminer une ancienne tâche après une nouvelle | Aucun écrasement du résultat courant |
| STV3-09 | Révoquer un droit avant lecture depuis le cache ou export | Nouvelle action bloquée et journalisée |
| STV3-10 | Calculer un ratio avec trous, doublons et inconnues | Méthode, couverture et exclusions correctes |
| STV3-11 | Changer une règle réglementaire de ratio | Nouvelle définition et provenance explicite |
| STV3-12 | Évaluer un scénario solaire avec contexte incomplet | Limites visibles et qualification adaptée |
| STV3-13 | Représenter un champ E0 ou E1 | Capacités de rendu conformes à sa qualification |
| STV3-14 | Modifier un prix ou un métré | Autorité des quantités conservée ; dépendances économiques correctes |
| STV3-15 | Combiner des postes économiques recouvrants | Double comptage empêché ou explicitement résolu |
| STV3-16 | Comparer des périodes, devises ou définitions incompatibles | Différences visibles ; harmonisation documentée si possible |
| STV3-17 | Publier, puis réviser les entrées | Publication historique figée et nouvelle approbation distincte |
| STV3-18 | Recevoir un résultat dans Parcours | Référence exacte, accès contrôlé et aucun recalcul métier |
| STV3-19 | Enregistrer et rouvrir les études | Entrées, paramètres, résultats et représentations récupérés |
| STV3-20 | Exécuter le pilote privé P.118 | Données autorisées, preuves rattachées aux versions et limites restantes explicites |

Les tests numériques utilisent des corpus et tolérances justifiés, avec références indépendantes lorsque la méthode le demande. Les performances sont mesurées sur des tailles de données et appareils identifiés. L’invariance visuelle impose notamment zéro requête analytique supplémentaire pour les changements exclusivement graphiques ; les budgets de temps et de mémoire seront fixés à partir de baselines mesurées.

### 15.2 État à la remise de ce concept

L’architecture, les responsabilités, les catalogues proposés, les règles de contrat, les cycles de vie, la recette de maquette et le phasage sont définis documentairement. La matrice GDE rapproche les cibles des réemplois visibles. Les fonctions 05/06 et les méthodes spécialisées restent à réaliser ou à qualifier selon leur état réel.

L’inventaire nominatif de 45 modules indépendants demeure non établi. Les noms exacts historiques des seize familles d’études et des six onglets ne figurent pas dans la consolidation fournie ; la V3 propose leur nomenclature sans l’attribuer au code existant.

L’adoption du concept doit fixer ses contrats et le périmètre de la première maquette. La réalisation pourra ensuite avancer par incréments vérifiables, avec un rapport d’étude complet comme première preuve de continuité.

## Sources

**Pièces de départ :** évaluation collée dans la conversation ; concept Studio V2 produit précédemment ; [consolidation ASP-L00 en français](https://chatgpt.com/library?file_id=libfile_fde3_f-d05941536d988191b75a0afd780145b9_0067053bf98481918b67efead01e7feb&account_id=personal), lue intégralement. Les propositions de cette V3 ne sont pas attribuées à ces pièces lorsqu’elles les complètent.

Les liens de dépôt ci-dessous sont figés au commit examiné. Un fichier de code ou un test présent n’est pas une preuve d’exécution de sa recette dans cette étude.

[M01]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/reference-site.ts
[M02]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/droits.ts
[M03]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/workstreams/moteur-3d/GEOSPATIAL-DIAGRAM-ENGINE.md
[M04]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/workstreams/moteur-3d/QUALIFICATION-36-GABARITS.md
[M05]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/diagramme-zone.ts
[M06]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/sandbox-planche-model/src/etude-solaire.ts
[M07]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/sandbox-planche-model/src/soleil-l5.ts
[M08]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/champs-recit.ts
[M09]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/domain-model/src/site.ts
[M10]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/atelier-model/src/studio/registry.ts
[M11]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/studio/StudioShell.tsx
