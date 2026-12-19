# Fadi — Concept de Studio organisé en modules autonomes par étape

**Version :** 2.0 — 7 décembre 2026, heure de Suisse.  
**Nature :** concept fonctionnel et architectural proposé, révisé selon l’hypothèse d’ajout de 05 « Analyses de sites de projets » et 06 « Analyses économiques ».  
**Principe directeur :** une étape métier de Studio possède un module autonome, un périmètre de données explicite et un contrat d’échange versionné.  
**Référence du dépôt :** `RachEma-ux/Fadi`, branche `main` observée au commit `a4353c4026164675ae3a827faa70233b55167b15`.  
**Document principal :** « Évaluation générale.docx », accompagné de la capture de la Console. L’ancien document « Réponse 1et 2(1).docx » constitue un contexte complémentaire.  
**Portée de la vérification :** lecture des documents, du routage, des registres et de sources représentatives. Les tests applicatifs et la recette de production n’ont pas été exécutés pour cette étude. Le dépôt n’a pas été modifié.

### Évolution de cette version

Cette version complète le concept initial par deux modules métier, l’alimentation directe de 00, 05 et 06 depuis GeoData et une chaîne facultative d’enrichissement entre eux. Elle détaille leurs responsabilités, les conventions de comparaison, la provenance des résultats, l’actualisation et les recettes attendues. Les modules 01–04 conservent leur identité. Les 21 étapes de Parcours restent inchangées.

**Convention de numérotation :** la liste de la demande attribue 06 aux Analyses économiques ; le schéma les numérote 02. Le concept retient **06**, puisque **02 reste BIM et coordination**. Cette convention concerne le scénario proposé, sans modifier le dépôt.

**Lecture du schéma :** GeoData alimente directement trois modules situés dans Studio : 00, 05 et 06. La succession 00 → 05 → 06 est également possible comme parcours guidé. Elle ne constitue pas une condition obligatoire d’accès à 05 ou 06.

## 1. La proposition

Studio doit devenir un ensemble de postes de travail spécialisés. Chaque module permet d’accomplir une étape métier complète : ouvrir ses entrées, travailler, contrôler son résultat, enregistrer une révision et transmettre un livrable exploitable. Les modules partagent les contrats du bâtiment, les services géométriques, les moteurs et les mécanismes de traçabilité.

La correspondance est univoque : **chaque étape métier possède exactement un module responsable ; chaque module métier correspond à une seule étape**. Les outils et activités internes ne sont pas comptés comme des modules supplémentaires. Les services communs ne portent pas d’étape métier.

La continuité entre eux repose sur des références explicites aux données et aux révisions. Studio couvre désormais, dans cette cible, l’exploration, les analyses de faisabilité du site et de l’économie, la conception, la coordination et les livrables. Une modification de conception conserve ainsi son sens lorsqu’elle se retrouve dans une analyse de site, une estimation, une coordination BIM, une présentation, un métré ou un document publié.

### 1.1 Clarification du nombre de modules

La demande mentionne **45 modules**. Le périmètre que la capture et le code permettent d’établir est le suivant :

| Élément vérifié | Constat au commit étudié | Conséquence pour le concept |
|---|---|---|
| Domaines métier de Studio | Quatre : dessin, BIM, visualisation et documentation | Leur évolution en modules autonomes est conservée ; deux modules supplémentaires sont proposés |
| Cartes de la Console | Cinq : Sandbox 00 et les quatre domaines 01–04 | La cible de cette version comporte sept entrées de premier niveau, 00–06 |
| Sandbox | Module autonome à l’adresse `/sandbox` | Son autonomie existante doit être préservée |
| Registre `STUDIO_TOOLS` | 64 identifiants d’outils, regroupés en 15 familles | Ce catalogue alimente les modules ; il ne constitue pas un décompte de modules autonomes |
| Chargement des quatre domaines | Même `PlancheDifferee` et espace de variante, avec un paramètre de domaine | L’indépendance fonctionnelle et technique doit être renforcée |
| Catalogue de 45 modules Studio | Non retrouvé dans les registres et documents examinés | Le nombre annoncé reste à rapprocher d’un inventaire nominatif |

Sources : [définition des domaines][G1], [cartes de la Console][G2], [enveloppe Studio][G3], [registre des outils][G4] et [manifeste des outils][G5]. Le décompte des 64 outils porte sur les identifiants déclarés, sans constituer une preuve de maturité de chacun.

Le concept est extensible à un catalogue de 45 modules. Chaque entrée supplémentaire devra conserver son identité réelle et déclarer son étape propriétaire, ses entrées et ses sorties. Aucun intitulé supplémentaire n’est présenté ici comme déjà existant sans preuve. La distinction entre module, famille d’outils et commande doit rester explicite.

### 1.2 Les trois niveaux de numérotation

| Niveau | Signification | Règle |
|---|---|---|
| Parcours V5, étapes 01–21 | Déroulement du projet et constitution de son portfolio | Conserver les numéros, libellés et phases existants |
| Studio, étapes 00–06 dans la cible | Exploration, conception, coordination, présentation, documentation et analyses | Une étape possède son module autonome ; son numéro ne fixe pas son ordre d’utilisation |
| Activités internes et outils | Actions nécessaires dans un module | Leur nombre ne crée pas automatiquement de nouvelles étapes |

Le module Studio 01 « Dessin et modélisation » ne remplace donc pas l’étape Parcours 01 « Parcelle/Site ». Une même production Studio peut servir plusieurs étapes du Parcours, au moyen de liens explicites. Cette conservation est demandée par les [règles du dépôt][G6].

### 1.3 Catalogue cible de premier niveau

| Module | Mission | Production dont il est responsable |
|---|---|---|
| 00 — Sandbox | Explorer librement un document vierge ou un contexte fourni par GeoData | Géométries et scénarios expérimentaux |
| 01 — Dessin et modélisation | Concevoir les objets, espaces et relations du bâtiment | Modèle architectural et représentations de conception |
| 02 — BIM et coordination | Structurer les exigences, fédérer et contrôler les modèles | Fédération, contrôles et observations de coordination |
| 03 — Visualisation, rendu et immersion | Examiner et présenter des états identifiés | Scènes et présentations |
| 04 — Documentation, métrés et collaboration | Établir quantités, feuilles, dossiers et publications | Métrés du bâtiment et livrables documentaires |
| 05 — Analyses de sites de projets | Évaluer des sites et les incidences des implantations | Études de site, indicateurs et comparaisons |
| 06 — Analyses économiques | Évaluer des scénarios sous des hypothèses explicites | Études économiques, estimations et sensibilités |

La cible comporte **six modules métier 01–06 et une Sandbox 00**. Ce décompte de sept entrées de premier niveau ne résout pas à lui seul l’inventaire initialement annoncé de 45 modules. Il n’ajoute pas 05 et 06 aux outils internes déjà comptés dans les registres.

La numérotation est une identité stable. On peut analyser un terrain dans 05 avant de dessiner dans 01, puis revenir dans 05 après une modification. Le principe « un module indépendant par étape » décrit la responsabilité métier ; il ne transforme pas Studio en assistant linéaire obligatoire.

## 2. Ce que le document fourni apporte au concept

L’évaluation fournie propose une base solide pour le module 01 et pour les échanges avec les modules suivants. Son apport principal est de transformer l’expression « 2D ⇄ 3D » en exigences vérifiables.

### 2.1 Les corrections à retenir

1. **L’information BIM commence pendant la conception.** Un objet a une identité, un type, des propriétés, des relations et une origine. La coordination enrichit et vérifie ces informations.
2. **Une représentation doit se rattacher à un état identifiable du modèle.** Un plan, une coupe ou une nomenclature précise sa révision et son état d’actualisation.
3. **Une annotation et une modification de bâtiment sont deux opérations distinctes.** Déplacer le texte d’une cote ne doit pas déplacer un mur. Une cote pilotante doit annoncer le paramètre qu’elle commande.
4. **Les espaces participent au modèle.** Une pièce possède une identité, des limites, un usage, des surfaces et des relations avec le programme.
5. **La conception est itérative.** Les espaces, la structure, les circulations, l’enveloppe et les ouvertures se développent ensemble.
6. **Les comportements paramétriques doivent être spécifiés.** Déclarer un niveau de développement géométrique ne décrit pas la réaction d’un objet à chaque modification.
7. **La responsabilité structurelle reste identifiable.** Une représentation de poteau ou de dalle ne démontre pas son dimensionnement.
8. **La recette doit modifier le bâtiment.** Une image correcte à un instant donné ne suffit pas ; annulation, réouverture, export et recalcul font partie de la preuve.

Ces points proviennent des sections 1 à 5, 8 et 9 du document fourni. Sa comparaison de logiciels sert à construire des critères d’évaluation. Elle n’établit pas de classement de performance mesuré sur Fadi.

### 2.2 Transformer les activités A–H en responsabilités de modules

| Activité du document | Module responsable proposé | Contributions et résultat |
|---|---|---|
| A. Définir le cadre de modélisation | 01 pour son cadrage ; 02 pour le référentiel de coordination partagé | Usages, responsabilités, informations requises et critères de réception |
| B. Établir le cadre spatial | 01 | Sources préparées par GeoData, repère local, unités, niveaux, axes et terrain |
| C. Développer programme et variantes | 01 | Espaces, surfaces, proximités et variantes liées aux besoins programmatiques |
| D. Développer les systèmes architecturaux | 01 | Objets architecturaux et intention structurelle identifiés |
| E. Résoudre les relations entre objets | 01 | Hôtes, percements, niveaux, assemblages et limites de pièces |
| F. Enrichir les informations | 01 et 02 selon le propriétaire de chaque donnée | Types et compositions produits en 01 ; règles, classifications et contrôles orchestrés en 02 |
| G. Développer les représentations | 01 et 04 ; 03 pour les présentations | Vues de conception, documents techniques et scènes de présentation |
| H. Valider et publier une révision | 01 pour son autocontrôle et sa révision candidate ; 02 pour la coordination ; 04 pour la livraison formelle | Décision humaine rattachée à un contenu et à un usage précis |

Ces activités restent accessibles au moment utile. Le cadrage et l’autocontrôle du module 01 fonctionnent dans son propre périmètre ; ouvrir 02 ou 04 n’est pas un préalable à la création d’une révision candidate. On peut préparer des plans avant la fin de la conception ou effectuer une coordination sur une variante intermédiaire.

## 3. Architecture fonctionnelle générale

L’organisation de responsabilité reste **GeoData → Studio → Parcours**. Dans Studio, 00, 05 et 06 disposent chacun d’un accès aux sources dont ils ont besoin. L’accès peut se faire dans un panneau commun intégré à leur espace de travail ; il conserve la responsabilité et les droits de GeoData.

| Composant | Responsabilité cible | Données produites ou consommées |
|---|---|---|
| GeoData | Acquisition originale, qualification, provenance et prétraitement des données géographiques ou territoriales admissibles | Sources versionnées, terrain, contexte, droits, précision et référentiels ; données économiques territorialisées lorsqu’elles existent dans son catalogue |
| Studio | Exploration, analyses, conception, contrôle et production dans des modules autonomes | Scénarios, études de site et économiques, maquettes, fédérations, scènes, métrés et livrables |
| Parcours | Organisation des décisions du projet et composition du portfolio | Références à des résultats acceptés, leurs révisions et leurs conditions d’utilisation |
| Atelier et Planche | Environnements natifs de création dans leur périmètre respectif | Commandes de conception et représentations utilisant les contrats autorisés |
| Sandbox 00 | Exploration libre accessible depuis Studio, avec son autonomie technique préservée | Scénarios expérimentaux, contexte sélectionné et documents selon les fonctions de sauvegarde disponibles |

Le schéma suivant se concentre sur les trois alimentations demandées. Les traits pointillés sont des échanges volontaires de résultats ; ils ne constituent pas des prérequis d’ouverture.

```mermaid
flowchart TB
  G["GeoData : sources choisies et versionnées"]
  subgraph ST["Studio"]
    S["00 Sandbox"]
    A["05 Analyses de sites"]
    E["06 Analyses économiques"]
    S -. "Scénario retenu" .-> A
    A -. "Résultats du site" .-> E
    S -. "Surfaces ou hypothèses" .-> E
  end
  G --> S
  G --> A
  G --> E
```

GeoData fournit à 06 uniquement les données pertinentes qu’il possède effectivement : localisation, contexte territorial ou données économiques géolocalisées disponibles et autorisées. Les prix de construction, ratios, calendriers, recettes et hypothèses peuvent provenir d’autres sources qualifiées ou d’une saisie déclarée. Une carte ou un terrain ne suffisent pas à produire une conclusion économique.

Le parcours guidé **GeoData → 00 → 05 → 06** est utile pour explorer une implantation, mesurer ses effets sur le site puis estimer ses conséquences économiques. D’autres entrées restent possibles : GeoData → 05 pour comparer des terrains ; programme + hypothèses → 06 pour cadrer une enveloppe ; 01 → 05/06 pour réévaluer une variante. La disponibilité d’une analyse dépend de ses données requises, pas du nombre d’écrans visités.

La circulation de résultats ne crée pas une dépendance de GeoData aux projets. Un module sélectionne explicitement les versions autorisées de ses sources. Le rattachement à un projet relève d’une action et d’un contrat distincts. La consultation d’un résultat dans Parcours ne change pas silencieusement son contenu.

Les résultats de 05 et 06 peuvent être présentés dans 03 et composés en dossier dans 04. Chaque module peut examiner et enregistrer ses propres résultats sans ouvrir 03 ou 04 ; ces derniers apportent les fonctions de présentation et de livraison transversales.

### 3.1 Un monolithe modulaire conservé

L’[architecture actuelle][G7] prévoit un monolithe modulaire et des calculs indépendants de l’interface. Le concept conserve cette forme. L’autonomie métier peut être obtenue dans une seule application, avec chargement différé et frontières contrôlées.

Chaque module doit pouvoir évoluer et être vérifié dans son périmètre. Les composants communs restent partagés : moteur de sélection, formats d’échange, commandes, contrôles géométriques, services d’enregistrement et mécanismes de droits. Le partage technique ne doit pas imposer le chargement de tous les postes de travail.

## 4. Définition concrète d’un module indépendant

Un module indépendant possède les caractéristiques suivantes.

| Dimension | Contrat attendu | Preuve de recette |
|---|---|---|
| Identité | Identifiant stable, étape propriétaire, libellé, version de contrat | Une entrée de catalogue sans doublon et une adresse directe |
| Mission | Entrées acceptées, décisions permises et sorties produites | Une fiche de responsabilité explicite |
| Interface | Espace de travail adapté au métier et état d’affichage propre | Ouverture directe sans passer par un autre éditeur |
| Données | Propriétaire explicite pour chaque donnée modifiable | Une commande ne modifie que les champs autorisés |
| Calcul | Demandes et résultats associés aux révisions | Un ancien résultat ne peut pas remplacer un résultat courant |
| Persistance | Politique annoncée pour brouillons, préférences, études et publications | Fermeture et réouverture conformes à cette politique |
| Dépendances | Interfaces publiques et bibliothèques communes | Absence d’import direct des composants privés d’un autre module |
| Autorisation | Droits vérifiés côté serveur | Les contrôles de l’interface ne remplacent jamais l’autorisation |
| Défaillance | Erreur localisée et reprise possible | Une panne de rendu ne bloque pas la consultation d’un rapport existant |
| Livraison | Versions et provenance de ses sorties | Le destinataire peut retrouver les entrées et contrôles utilisés |

### 4.1 L’autonomie vis-à-vis d’un projet

La Console peut ouvrir un module sans lire ni créer de projet. C’est un comportement déjà explicite dans le code actuel. Un écran vide doit permettre d’importer ou de sélectionner volontairement des entrées adaptées. Les actions qui exigent un projet indiquent cette condition au moment où l’utilisateur les choisit.

Dans le fonctionnement actuel, le dessin de cette Console reste dans la page et n’est pas conservé à sa fermeture. « Enregistrer dans un projet » crée une **nouvelle étude** et y transmet les commandes ; le rattachement à une étude existante n’est pas établi par ce mécanisme [G19]. Les fonctions BIM ou documentaires exigeant des données serveur ne sont donc pas toutes opérationnelles en session libre. Leur autonomie complète et la récupération des brouillons sont des objectifs de ce concept. Cette limite de la Console de dessin ne doit pas être généralisée à Sandbox, qui possède ses propres clients et fonctions de sauvegarde [G28].

Quatre modes sont utiles dans la cible :

- **Session libre :** travail temporaire clairement annoncé. Aucune sauvegarde serveur d’un projet n’est implicite.
- **Étude autonome enregistrée :** travail conservé durablement sous un propriétaire et des droits définis, sans rattachement obligatoire à un projet ; ce mode est à construire pour les nouveaux modules.
- **Étude rattachée :** après choix explicite, les données sont enregistrées dans une étude et une variante autorisées.
- **Révision publiée :** consultation d’un contenu figé avec ses conditions d’usage.

La récupération locale d’un brouillon de Console, si elle est ajoutée, doit apparaître dans la politique de la session. Elle ne doit pas être présentée comme une sauvegarde serveur. Les catalogues de référence et données métier continuent à être obtenus par les API et bases dédiées conformément à D-GD-29 ; un cache ou un brouillon n’en devient pas la source de référence.

Pour 05 et 06, il faut également définir la conservation durable d’une **étude autonome sans projet**. Cette capacité ne doit pas être présentée comme déjà acquise par le stockage actuel des études Studio. La cible prévoit un propriétaire de compte ou d’organisation, des droits et un identifiant d’étude ; le projet reste optionnel. Les tables et API correspondantes devront être conçues ou adaptées. Aucun projet fictif ne doit être créé pour contourner cette séparation.

### 4.2 L’autonomie entre modules

Le module 02 doit pouvoir contrôler un modèle importé sans que l’utilisateur ait dessiné ce modèle dans le module 01. Le module 03 doit pouvoir ouvrir une révision autorisée pour préparer une présentation. Le module 04 doit pouvoir produire un dossier depuis une révision choisie et des règles de publication connues.

Le module 05 doit pouvoir analyser une zone GeoData sans session Sandbox active. Le module 06 doit pouvoir évaluer un programme ou un métré importé sans exécuter 05 ni 04. Chaque analyse vérifie toutefois les entrées dont sa méthode a besoin. Une entrée absente produit une explication et un état incomplet.

En revanche, une correction géométrique demandée depuis un rapport doit rejoindre le propriétaire de la géométrie par une commande ou une demande de correction explicite. Elle ne doit pas passer par une modification directe de l’état privé de l’éditeur.

### 4.3 Un contrat commun de catalogue

Le manifeste cible complète le manifeste d’outils existant. Il déclare, pour chaque module :

| Champ | Utilité |
|---|---|
| `moduleId`, `studioStepId` | Identifier le module et son étape dans une correspondance un pour un, contrôlée dans les deux sens |
| `contractVersion` | Permettre la compatibilité et les migrations |
| `entryPoint`, `loader` | Ouvrir le module sans charger tous les autres |
| `acceptedInputs`, `producedOutputs` | Décrire les contrats documentaires et de données |
| `ownedData`, `commands` | Indiquer les données et modifications dont il est responsable |
| `requiredCapabilities` | Déclarer les services communs nécessaires |
| `projectPolicy` | Déclarer les modes temporaire, autonome enregistré, rattaché à un projet et publié effectivement supportés |
| `permissions`, `persistencePolicy` | Décrire les droits et les conditions de sauvegarde |
| `acceptanceEvidence` | Relier les capacités à des preuves de vérification |

Les liens vers Parcours sont conservés séparément de `studioStepId`. Ils peuvent être multiples sans modifier l’identité du module.

## 5. Module 00 — Sandbox

### 5.1 Mission et position dans le travail

**Explorer librement des idées, des formes et des variantes à partir d’un document vierge ou d’un contexte réel fourni par GeoData, puis transmettre volontairement les résultats retenus à un module métier de Studio.**

Sandbox est accessible avant ou pendant toute étude. Son utilisation n’est pas une condition d’accès aux analyses 05/06, à la conception 01 ou à Parcours. La carte de Console peut continuer à ouvrir le module autonome à `/sandbox`.

### 5.2 Liaison GeoData déjà partiellement présente

Le code audité dispose de lecteurs d’emplacements GeoData, de profils et de points altimétriques, ainsi que de la construction d’un terrain MNT ou MNS avec ses métadonnées de source [G24], [G25], [G26]. Le terrain chargé est regroupé et verrouillé. Le menu Sites commun offre également des opérations sur les sites [G27]. Ces éléments n’établissent pas une intégration complète de toutes les couches, parcelles, réseaux ou données économiques de GeoData.

Le client de terrain choisit actuellement un produit MNT/MNS ; ses requêtes ne fixent pas un identifiant de version source en entrée. Les réponses conservent des identifiants de version. Pour reproduire exactement une étude future, le contrat devra permettre de demander les versions retenues, ou de réutiliser un extrait figé autorisé, au lieu de relire implicitement le produit courant.

Les fonctions réseau admises et les clients propres à Sandbox incluent notamment les planches enregistrées, les présentations et les consultations [G28]. Il serait donc inexact de décrire toute Sandbox comme un document uniquement conservé dans la mémoire du navigateur. Chaque fonction conserve sa politique de session, de droits et d’enregistrement.

### 5.3 Trois couches de responsabilité

| Couche | Propriétaire | Comportement cible |
|---|---|---|
| Source géographique | GeoData | Version, métadonnées, qualité, droits et référentiels conservés |
| Contexte de travail | Session ou document Sandbox | Emprise, choix de source et transformation spatiale ; données de référence identifiables |
| Expérimentation | Sandbox | Volumes, implantations et hypothèses créés par l’utilisateur |

L’utilisateur peut dessiner une plateforme ou un terrassement hypothétique sans réécrire le terrain source. Un calcul de déblai/remblai compare des états explicitement identifiés. Les données manquantes restent manquantes ; une altitude inconnue ne devient pas zéro.

### 5.4 Échanges cibles

- **Vers 05 :** transmettre une implantation, des volumes, une emprise et leurs références pour évaluer le site et les effets du scénario.
- **Vers 06 :** transmettre des surfaces ou quantités préliminaires avec leur méthode et leur statut d’hypothèse.
- **Vers 01 :** transmettre une géométrie sélectionnée à qualifier pour la conception architecturale.
- **Depuis 05 ou 06 :** recevoir des contraintes, résultats et objectifs pour préparer un nouveau scénario, sans correction automatique de la géométrie.

Ces échanges sont des capacités cibles à qualifier. Le destinataire vérifie unités, repères, types, révisions et données manquantes. Une forme libre ne devient pas automatiquement un objet BIM. Le transfert conserve l’origine et le rapport des conversions ou pertes.

L’indépendance du modèle et les frontières d’import sont conservées. Le partage de capacités passe par des contrats publics, des adaptateurs et des services communs, sans importer les interfaces privées des autres modules.

## 6. Module 01 — Dessin et modélisation

### 6.1 Mission et livrable

Ce module prend en charge trois parcours : **dessin 2D indépendant**, **géométrie 3D libre** et **modélisation architecturale avec représentations associées 2D/3D**. Un dessin indépendant peut être livré sans maquette 3D. Une forme libre conserve son statut jusqu’à sa qualification éventuelle comme objet architectural.

Pour le parcours architectural étudié dans le document fourni, le module développe une maquette au moyen d’objets, d’espaces et de relations identifiables. Son livrable principal est une révision de modèle accompagnée de ses paramètres, sources et limites connues. Les plans de travail et vues 3D permettent de créer et de modifier cette maquette.

### 6.2 Organisation de l’espace

L’espace conserve les capacités natives de Planche 2D et Planche 3D, leur double vue lorsqu’elle est disponible et les conventions d’outillage de Fadi. Pour les représentations associées, la sélection ouvre les propriétés du même objet depuis chaque vue. Les panneaux de niveaux, objets, matières et contexte restent liés au modèle ; la caméra et les réglages de visibilité appartiennent à l’état de présentation.

Les extensions utilisent les outils et la scène de l’hôte. Leur carte porte leurs paramètres. Une capacité Escaliers destinée à Studio utilisera un adaptateur conforme aux contrats de cet hôte. La réalisation existante dans Planche conserve son périmètre et son interface. Un tel adaptateur ne doit pas importer les composants privés de Sandbox ou de l’Atelier.

### 6.3 Les capacités à consolider

| Domaine de travail | Contenu attendu | Résultat exploitable |
|---|---|---|
| Cadre spatial | Unités, origine locale, nord, repères, terrain et transformations | Un positionnement reproductible |
| Organisation du bâtiment | Bâtiments, niveaux, axes, zones et noyaux | Une hiérarchie stable |
| Programme et espaces | Besoins, surfaces cibles, pièces, circulations et proximités | Un lien entre intention et espace dessiné |
| Systèmes architecturaux | Murs, planchers, toitures, cloisons et composants | Une géométrie sémantique mesurable |
| Accès et percements | Portes, fenêtres, escaliers, rampes, trémies et ascenseurs | Des relations cohérentes avec les hôtes et niveaux |
| Types et matières | Définitions, occurrences, compositions et propriétés | Une modification maîtrisée à l’échelle choisie |
| Variantes et rénovation | Variantes identifiées ; états existant, démoli et projeté si requis | Des scénarios comparables |
| Représentations | Plans, coupes, façades, symboles et annotations de conception | Des vues rattachées à la révision applicable |

Le programme fonctionnel et les pièces dessinées restent deux objets distincts reliés entre eux. Leur comparaison doit signaler les besoins non satisfaits, les pièces non affectées et les écarts de surface.

### 6.4 Le modèle canonique et ses représentations

Pour chaque objet, le contrat précise les champs applicables à son type :

- son identité stable ;
- son type partagé et ses propriétés d’occurrence ;
- sa définition géométrique de référence, libre, importée ou paramétrique selon le type pris en charge ;
- ses relations avec les niveaux, hôtes, matériaux et autres objets lorsqu’elles s’appliquent ;
- ses représentations dérivées et leur niveau d’actualisation ;
- sa provenance, son auteur et sa révision.

Une identité de maillage de rendu ne remplace pas une identité d’objet métier. Dans une fédération, la référence inclut également le modèle source : deux objets issus de modèles différents ne deviennent pas identiques parce qu’ils ont le même identifiant local.

Un dessin 2D libre ou une géométrie 3D libre n’est pas soumis à l’ensemble des relations exigées d’un composant architectural. La qualification BIM éventuelle ajoute les obligations du type retenu, avec un contrôle explicite.

### 6.5 Une modification cohérente

Exemple : élargir une fenêtre de 1 200 à 1 500 mm, valeurs d’essai.

1. Identifier l’occurrence et annoncer la portée de l’opération : occurrence seule ou type partagé.
2. Vérifier les droits, la révision de départ, la valeur et les contraintes prises en charge.
3. Appliquer la modification et les conséquences sur l’ouverture et l’hôte dans une opération cohérente.
4. Produire une nouvelle révision et enregistrer les informations nécessaires à l’annulation.
5. Actualiser les géométries et vues directement disponibles ; marquer les autres dérivés « à recalculer ».
6. Signaler aux modules consommateurs les références affectées.

Déplacer une annotation suit un autre contrat : la géométrie du bâtiment reste identique. Un élément non pris en charge produit un message et une représentation de substitution identifiée, avec son statut explicite.

### 6.6 Objectif architectural LOD 300

Le LOD 300 concerne le développement de la géométrie et sa fiabilité pour les usages convenus. La spécification BIMForum précise qu’il ne garantit ni l’absence de conflits ni un comportement paramétrique implicite [N1]. Les propriétés, relations, comportements et exigences d’échange de Fadi sont donc définis séparément.

La priorité porte sur les portes, fenêtres, escaliers, poteaux, noyaux d’ascenseur, trémies et espaces fermés, ainsi que sur les murs, niveaux et dalles dont ils dépendent. Un rendu détaillé ne peut pas tenir lieu de recette de ces familles.

### 6.7 Critère de sortie du module

Les critères de sortie dépendent du parcours :

| Parcours | Contrat minimal de sortie |
|---|---|
| Dessin 2D indépendant | Géométrie 2D, unités, calques, annotations et paramètres de feuille applicables, sans bâtiment 3D obligatoire |
| Géométrie 3D libre | Géométrie, unités, transformations, apparences et limites d’échange identifiées, sans hôte architectural obligatoire |
| Modélisation architecturale associée | Objets, propriétés et relations exigés, représentations concordantes et révision identifiable |

Dans les trois cas, les omissions sont signalées et les échanges prévus sont documentés. Pour le parcours architectural, cette sortie permet de commencer la coordination ; elle ne constitue pas à elle seule une validation structurelle ou une autorisation de construire.

## 7. Module 02 — BIM et coordination

### 7.1 Mission et autonomie

Le module transforme des modèles et des exigences identifiés en un ensemble coordonné, accompagné de résultats de contrôle et de décisions. Il accepte des maquettes produites dans Fadi ou des maquettes externes correspondant à un contrat d’import qualifié.

Sa première ouverture propose de choisir les modèles, leurs révisions et les règles à appliquer. Elle ne nécessite pas une session active de dessin. Les modèles externes restent attribués à leur auteur ; une correction est adressée au responsable du modèle concerné.

### 7.2 Quatre activités internes

| Activité | Contenu | Résultat |
|---|---|---|
| Définir les exigences | Usage, jalon, objets concernés, information nécessaire, responsable et preuve attendue | Jeu d’exigences versionné |
| Préparer la fédération | Versions, unités, repères, transformations, discipline et responsabilité | Manifeste de fédération reproductible |
| Contrôler et coordonner | Propriétés, géométrie, relations, interfaces et règles métier | Rapports et observations localisées |
| Décider et livrer | Affectation, correction, contre-vérification et décision sur les écarts | Révision coordonnée avec ses réserves et son aptitude à l’usage |

Ces activités s’appliquent à chaque jalon. Un modèle peut être suffisamment fiable pour une comparaison de variantes et insuffisant pour une livraison d’exécution ; le statut précise l’usage.

### 7.3 Fédération Architecture + Structure

Une fédération conserve la liste exacte des maquettes, des révisions et des transformations. L’alignement visuel est complété par des contrôles numériques de position et d’unités. Les coordonnées géographiques, cadastrales et locales restent identifiées.

Pour prévenir le double comptage, un élément représenté dans deux disciplines conserve ses deux provenances et une règle de responsabilité pour les quantités. L’agrégation peut, par exemple, retenir la version structurelle pour le volume d’un poteau et la version architecturale pour un habillage. Cette règle est déclarée dans le métré ; elle n’est pas déduite de la seule proximité géométrique.

Les premiers contrôles ciblent les trémies, les passages, les intersections pertinentes, les décalages de niveaux et les interfaces entre escaliers, dalles, poteaux et poutres. Chaque règle précise sa tolérance, son unité, son domaine d’application et ses exceptions autorisées. Aucune valeur réglementaire universelle n’est inventée.

### 7.4 IFC, IDS et BCF : trois responsabilités distinctes

| Standard ou mécanisme | Rôle dans le concept | Limite à conserver |
|---|---|---|
| IFC | Échanger les objets, propriétés et relations selon une version et un périmètre convenus | Un import peut conserver un objet sans lui donner un comportement paramétrique natif complet |
| IDS | Exprimer et vérifier les exigences d’information compatibles avec ce standard | Les contrôles géométriques et le dimensionnement demandent d’autres règles |
| BCF | Échanger les observations et leur contexte de coordination | Le niveau d’échange doit annoncer les points de vue, composants et pièces effectivement pris en charge |

Les définitions officielles de buildingSMART distinguent bien ces usages [N2–N4]. L’audit a identifié un échange BCF 2.1 minimal déjà codé, dont les limites déclarées comprennent l’absence de caméra exportée et de pièces jointes dans le paquet [G13]. Le concept prévoit de compléter ce contrat lorsque la recette l’exige. Une implémentation complète d’IDS n’a pas été établie par la présente lecture.

L’IFC doit être évalué selon les opérations proposées : lire, afficher, éditer, exporter et réimporter sont des capacités distinctes. Chaque import et export fournit un rapport indiquant les éléments traités, conservés sans édition, transformés ou non pris en charge. Un objet non traité ne doit pas disparaître silencieusement.

### 7.5 Une observation unique, plusieurs vues

Une anomalie comprend un identifiant stable, les modèles et objets concernés, leurs révisions, la règle, le constat, la gravité, le responsable, l’échéance éventuelle, la localisation et l’historique.

Le module 02 porte le travail de coordination. Le module 04 présente et diffuse les observations avec les dossiers. Ils consultent le même enregistrement par contrat ; ils ne créent pas deux listes indépendantes de conflits. Une résolution doit renvoyer à la correction et à la contre-vérification qui la justifient.

### 7.6 Séparer exécution et conclusion

Les statuts d’un traitement et ceux d’un contrôle doivent rester distincts. « Terminé » signifie que le traitement s’est achevé ; cela ne signifie pas « conforme ». Une erreur, un délai dépassé, un contrôle non exécuté ou des données insuffisantes ne peuvent pas devenir un succès de conformité. Fadi possède déjà cette séparation dans les [conclusions de contrôle][G11].

## 8. Module 03 — Visualisation, rendu et immersion

### 8.1 Mission et entrées

Le module permet d’examiner et de présenter une solution à partir d’une révision identifiée. Il consomme les géométries et propriétés autorisées, les données de contexte, les résultats d’analyse et les réglages d’une scène.

Son état propre comprend les caméras, éclairages, ambiances, vues enregistrées, séquences, masques, transparences, annotations de présentation et parcours de visite. Un changement de caméra ne crée pas de révision architecturale.

### 8.2 Trois usages

| Usage | Fonctions cibles | Livrable |
|---|---|---|
| Examiner | Coupes visuelles, isolement, transparence, comparaison de variantes et sélection | Vue enregistrée et référence aux objets |
| Présenter | Ambiances, cadrages, séquences et sorties graphiques | Scène ou image associée à sa révision |
| Immerger | Parcours de visite, points d’intérêt et navigation adaptée | Présentation interactive reproductible |

Les capacités immersives sont introduites selon les performances mesurées du navigateur et des appareils ciblés. Une trajectoire de caméra ou une animation ne démontre pas à elle seule une simulation physique ou une étude analytique.

### 8.3 Matière constructive et apparence

La matière constructive appartient au modèle et peut influencer les quantités, propriétés ou contrôles. Une apparence de présentation peut modifier la couleur ou le rendu sans modifier cette matière.

L’interface doit annoncer la portée de l’action. « Modifier l’apparence de cette scène » reste dans le module 03. « Remplacer le matériau constructif » ouvre une opération du propriétaire du modèle avec ses conséquences annoncées. Une palette graphique ne doit pas modifier implicitement un quantitatif.

### 8.4 Résultats scientifiques et contexte géographique

Le module affiche une étude solaire ou une analyse spatiale dont les paramètres et la révision sont accessibles. Le calcul reste attribué au service d’analyse compétent. Les réglages purement visuels peuvent être interactifs sans relancer un calcul scientifique à chaque mouvement.

Une scène doit distinguer une ombre illustrative d’un résultat d’étude qualifié. Lorsqu’une source ou le bâtiment change, l’utilisateur voit quelles couches sont à actualiser.

### 8.5 Preuve d’autonomie

On ferme l’éditeur du module 01, puis on ouvre le module 03 sur un paquet accepté. On retrouve la scène, sa caméra et sa révision source. On modifie son apparence, on enregistre et on vérifie que les paramètres constructifs sont restés identiques.

## 9. Module 04 — Documentation, métrés et collaboration

### 9.1 Mission

Le module produit une livraison organisée : plans, coupes, façades, nomenclatures, quantités, rapports, observations et pièces de publication. Il peut travailler depuis une révision choisie, même sans session de modélisation ouverte.

Le module 01 conserve les représentations de travail indispensables à la conception. Le module 04 assure leur organisation documentaire, leurs conventions de présentation, leur contrôle avant livraison et leur diffusion.

### 9.2 Documents et vues

Une définition de vue précise le modèle source, la révision, le plan de coupe, l’échelle, les filtres, les conventions graphiques et les annotations. Une feuille assemble des vues identifiées avec un cartouche et une révision de mise en page.

Le résultat graphique et les annotations propres à la vue restent distincts. Une annotation attachée à un objet supprimé devient une référence à réparer. Elle ne doit pas conserver une valeur devenue fausse en apparaissant comme une donnée actuelle.

### 9.3 Métrés reproductibles

Chaque quantité conserve les objets concernés, la règle de calcul, les unités, la version de la règle, les hypothèses et la révision de modèle. Les surfaces brutes et nettes possèdent des définitions distinctes. Le traitement des vides, des trémies, des intersections et des doublons de fédération est documenté.

Les prix et la valorisation relèvent du module 06 ; le module 04 peut intégrer leurs résultats identifiés au dossier. Un prix unitaire est une donnée sourcée et datée, avec devise et conditions d’application. Un calcul économique ne doit pas déduire un prix de la seule apparence d’un matériau. Les données manquantes restent absentes ; elles ne deviennent pas des zéros.

### 9.4 Publication et collaboration

La collaboration s’appuie sur les commentaires, observations, décisions et révisions. La publication assemble un manifeste figé de ses sources, fichiers, contrôles, destinataires et conditions d’usage. Un commentaire ne réécrit pas une pièce publiée.

Le code actuel distingue déjà trois dimensions de statut [G10] :

| Dimension | Exemples d’états | Question traitée |
|---|---|---|
| Travail | Brouillon, en revue, approuvé, refusé | Le contenu a-t-il été examiné ? |
| Diffusion | Non diffusé, diffusé, retiré, remplacé | Le contenu est-il mis à disposition ? |
| Actualité | À jour, périmé | Correspond-il aux sources actuellement applicables ? |

Le concept réutilise cette séparation. Une publication approuvée sur la révision A conserve son approbation historique ; la modification B déclenche une nouvelle préparation et une nouvelle décision lorsque B doit être diffusée. On ne reporte pas automatiquement l’approbation de A sur B.

Cette organisation s’inscrit dans la logique d’un environnement commun de données, qui associe processus, métadonnées et solutions techniques [N5]. Elle ne permet pas d’annoncer une conformité globale à ISO 19650 sans vérifier l’ensemble des exigences applicables à l’organisation et au projet.

### 9.5 Lien avec Parcours

L’action de rattachement présente le dossier, sa version, son usage et l’étape Parcours destinataire. Parcours conserve la référence au contenu accepté. Lorsqu’un dossier plus récent apparaît, une proposition d’actualisation permet de comparer les différences avant de remplacer la référence utilisée par une décision.

## 10. Modèle partagé, propriété des données et échanges

### 10.1 Répartir les responsabilités sans dupliquer les objets

| Information | Autorité métier proposée | Consommateurs |
|---|---|---|
| Géométrie native, hôtes, niveaux et relations constructives | Auteur du modèle, au travers du module 01 ou de son environnement natif autorisé | 02–06 selon les données autorisées et utiles |
| Jeux d’exigences, règles de coordination et manifeste de fédération | Module 02 | 01 pour les alertes ; 03 et 04 pour les résultats |
| Classification et propriétés BIM partagées | Commandes explicites du noyau métier, selon la responsabilité de chaque champ | Tous les modules concernés |
| Scènes et apparences de présentation | Module 03 | 04 et Parcours |
| Définitions de métré du bâtiment, feuilles et dossiers | Module 04 | 01 pour les aperçus ; 06 pour la valorisation ; Parcours pour la livraison |
| Observations, commentaires et décisions | Service existant de collaboration, avec droits par action | 01–06 par interfaces adaptées et règles de propriété |
| Données géographiques originales | GeoData | Modules autorisés à consommer les versions sélectionnées |
| Scénarios expérimentaux et leurs géométries | Module 00 | 01, 05 et 06 par contrats adaptés |
| Périmètres d’étude, paramètres et résultats d’analyse de site | Module 05 | 00/01 pour les variantes ; 03/04 pour les livrables ; 06 pour leurs conséquences économiques |
| Hypothèses, affectations de prix et résultats économiques | Module 06 | 00/01 pour orienter les variantes ; 03/04 et Parcours pour les résultats |

Le modèle canonique peut rassembler plusieurs sous-domaines ou plusieurs maquettes. L’exigence est de connaître l’autorité et la révision de chaque information. Une base physique unique n’est pas imposée par cette définition.

### 10.2 Contrat d’un résultat transmis

Le résultat transmis comprend au minimum : identifiant, type, version de contrat, module producteur, révision, sources, paramètres, unités, référentiels spatiaux applicables, méthode, version du calcul, avertissements et statut d’actualité.

Les études 05 et 06 ajoutent les références du ou des sites lorsqu’elles sont applicables, ainsi que les identifiants des scénarios, de l’étude et de la révision de chaque entrée. Un périmètre spatial identifiable est requis pour une analyse de site ; un site géolocalisé reste facultatif dans 06 lorsque la méthode économique ne l’exige pas. Un lien de filiation distingue un scénario Sandbox d’une variante architecturalement qualifiée. Deux données représentant une même parcelle à des dates différentes ne sont pas assimilées sans correspondance explicite.

Le contexte de projet est optionnel en session libre et obligatoire seulement lorsque l’opération le nécessite. Les droits ne sont jamais accordés par une valeur reçue dans le paquet. Le serveur les vérifie au moment de l’accès, de l’écriture et de la restitution d’un fichier protégé.

Trois opérations d’interface ont des sens différents :

- **Ouvrir dans…** transmet une référence et ouvre le module destinataire sur les mêmes entrées autorisées.
- **Créer une étude à partir de…** crée une nouvelle production et conserve sa filiation.
- **Actualiser depuis…** compare les sources et demande au propriétaire d’appliquer les changements admissibles.

La provenance constitue un graphe de **révisions immuables**, même lorsque le travail comporte des allers-retours entre modules. Par exemple, 05/Site-A/r1 peut alimenter 06/Scénario-A/r1 ; une décision économique conduit ensuite à une nouvelle implantation et à 05/Site-A/r2. Ce nouvel état n’efface pas les entrées de r1 et ne crée pas une boucle de recalcul sur des objets mutables.

### 10.3 Commandes, concurrence et historique

Les mécanismes `requestId` et `baseRevisionId` existent déjà dans les commandes Studio [G9]. Ils permettent de reconnaître une demande rejouée et de refuser une modification basée sur une révision dépassée. Leur réutilisation évite les doubles applications et les écrasements silencieux.

Les changements de plusieurs objets liés doivent être cohérents : appliquer ou annuler un escalier avec ses relations ne doit pas laisser un demi-état. L’historique conserve les intentions, les révisions concernées et les résultats. Une restauration ou une annulation ne réécrit pas une publication historique.

La reprise d’une session conserve le document et les paramètres selon leur politique respective. L’historique d’édition disponible après réouverture doit être décrit et testé ; la seule présence d’une sauvegarde du document ne démontre pas une restauration complète d’Undo/Redo.

### 10.4 Résultats asynchrones et obsolescence

Lorsqu’une fenêtre, un niveau ou une source de terrain change, les résultats dépendants sont recalculés ou marqués « à recalculer ». Le consommateur conserve une explication de la cause : source remplacée, paramètre modifié, règle nouvelle ou modèle révisé.

Une nouvelle source disponible, une source choisie effectivement remplacée et un droit retiré sont trois événements distincts. La première annonce une mise à jour possible ; le deuxième rend les résultats dépendants à recalculer ; le troisième entraîne une réévaluation de l’accès. Une étude publiée reste décrite par ses versions d’origine, sans promesse d’accès perpétuel à des données dont les droits auraient changé.

Un résultat de calcul peut être conservé pour l’historique tout en étant refusé comme résultat courant. L’engagement dans l’état actif vérifie les références d’entrée ; terminer plus tard ne lui donne pas priorité sur une version plus récente.

## 11. Les moteurs communs et la capacité géospatiale

### 11.1 Responsabilités

| Couche | Responsabilité | État observé et évolution |
|---|---|---|
| Contrats du bâtiment | Identités, types, occurrences, propriétés, relations et commandes | Modèles purs existants à consolider et à adapter sans fusion implicite des ontologies |
| Services géométriques | Génération des formes, projections et opérations prises en charge | Réutiliser les fonctions qualifiées ; distinguer géométrie exacte et maillages de rendu |
| 3D Engine | Représentation, sélection, navigation, ressources graphiques et interaction visuelle | Noyau commun réel sous `lib/moteur-3d`, adoption progressive par les hôtes |
| Compute Engine | Ordonnancement, exécution, annulation, déduplication et gestion des résultats | Primitives communes réelles sous `lib/calcul`, déjà consommées par le pool Studio |
| Geo Spatial Diagram Engine | Transformation de données et résultats spatiaux en compositions explicables | Capacité transversale définie sur les moteurs existants ; incréments partiels, catalogue complet restant à qualifier |
| Hôte du module | Relier l’action métier, le calcul et l’affichage ; déclencher la commande appropriée | Vérifie le contexte de restitution ; le serveur autorise et engage la transaction persistante |

Les preuves du noyau 3D, du pool de calcul et de l’intégration géospatiale sont référencées en [G14–G18]. Le Geo Spatial Diagram Engine est défini dans le dépôt comme une capacité transversale reposant sur le 3D Engine et le Compute Engine. Il n’implique pas la création d’un troisième renderer, d’une nouvelle base ou d’une nouvelle file de traitements.

### 11.2 Règles d’intégration

Les moteurs reçoivent des contrats génériques ; ils ne connaissent pas les écrans, les routes ou les droits d’un projet. Les fonctions de géométrie pure restent indépendantes de React. Les hôtes coordonnent le rendu et le calcul sans faire importer les moteurs l’un par l’autre.

Le navigateur traite les interactions et calculs adaptés à ses ressources. Les tâches nécessitant des données protégées, une capacité serveur ou une production durable passent par les mécanismes serveur existants. Le choix s’établit selon la taille, le coût et les contraintes du traitement ; il ne doit pas créer un ordonnanceur métier supplémentaire dans chaque module.

### 11.3 Cache de session et résultats durables

L’empreinte actuelle des calculs locaux utilise un numéro de document de session et un hachage FNV-1a 32 bits [G16]. Ce mécanisme est explicitement destiné à reconnaître un calcul pendant la session. Il ne prouve pas l’intégrité d’une publication et ne suffit pas comme référence durable entre utilisateurs.

Pour un résultat durable, le contrat doit comprendre une empreinte adaptée de l’ensemble canonique des entrées, les versions de sources, les paramètres, les unités, les transformations, la méthode et sa version. La clé de cache comprend également sa portée d’autorisation : compte, projet ou jeu de données autorisé selon le traitement. Les droits sont revérifiés avant restitution : un cache ne doit pas permettre de contourner un retrait d’accès. Les mécanismes SHA-256 déjà employés par les publications constituent une fondation distincte à réutiliser pour leur usage approprié [G10].

## 12. Exploiter l’outillage existant

La mise en modules doit réaffecter les capacités existantes par leur mission. Le registre source et le manifeste demeurent les références des outils ; les nouvelles interfaces ne créent pas de copie concurrente de ces définitions.

| Famille actuellement déclarée | Nombre d’outils | Domaine attribué dans le code |
|---|---:|---|
| Dessin | 9 | 01 |
| Modification | 8 | 01 |
| Calques | 3 | 01 |
| Volume et extrusion | 2 | 01 |
| Volume libre | 15 | 01 |
| Architecture | 5 | 01 |
| Propriétés | 2 | 02 |
| Visualisation | 6 | 03 |
| Éléments non natifs | 2 | À définir |
| Graphismes | 2 | 01 |
| Repères | 1 | 01 |
| Sources | 1 | À définir |
| Bâtiment | 4 | 01 |
| Blocs | 3 | 01 |
| Contraintes | 1 | 01 |
| **Total du registre** | **64** | **15 familles** |

Le rattachement provient de [domaines.ts][G8]. Les feuilles, métrés, publications et observations possèdent aussi des commandes et panneaux en dehors de ce décompte d’outils. L’absence d’une famille dédiée à 04 dans ce tableau ne signifie donc pas que 04 est vide.

### 12.1 Affectations proposées pour les capacités encore « à définir »

| Capacité | Affectation métier proposée | Service réutilisé |
|---|---|---|
| Import d’un dessin pour l’éditer | 01 | Adaptateur d’échange et rapport de fidélité |
| Import d’une maquette externe pour la fédérer | 02 | Même infrastructure d’échange, droits adaptés à la consultation |
| Export d’une scène ou d’une image | 03 | Exporteur qualifié et manifeste de scène |
| Export d’un dossier coordonné | 04 | Publication et exporteurs existants |
| Gestion des variantes | Service commun ; action présentée dans le module concerné | Révisions et comparaison existantes |
| Qualification des sources | Propriétaire de la source ; provenance accessible dans tous les modules | Contrat de référence et contrôle des usages |

Cette affectation est une proposition. Elle doit être consignée avant de modifier les tables de rattachement, dont certaines entrées sont actuellement laissées « à définir ».

### 12.2 Si le catalogue visé comporte effectivement 45 modules

Le même principe s’applique aux 45 entrées : un identifiant réel, une étape propriétaire, une responsabilité, des entrées et des livrables. Le rapprochement à produire comporte les colonnes : nom existant, chemin ou référence source, étape, données possédées, services consommés, sorties, statut et preuves.

Un module devient autonome par ce contrat et par sa recette. La création de 45 cartes visuelles ou de 45 dossiers vides ne démontre pas cette autonomie. L’extension du catalogue conserve les quatre domaines existants, destinés à devenir des modules autonomes, et ajoute les autres uniquement à partir de leur inventaire ou d’une décision explicite de création.

## 13. Les deux nouveaux modules : 05 et 06

Cette version attribue une identité explicite aux analyses de site et économiques. Elles disposent de leur propre espace, de leurs données métier et de leurs sorties. Elles peuvent utiliser les mêmes moteurs de rendu, de calcul, de diagrammes et de publication que les autres modules, sans posséder de copies privées de ces infrastructures.

### 13.1 Module 05 — Analyses de sites de projets

#### Mission

Transformer des données de site identifiées en diagnostics et comparaisons explicables, reproductibles et adaptés à une question de projet. Le module répond notamment à : **quelles conditions caractérisent ce site et quelles conséquences produisent les implantations étudiées ?**

Une étude peut porter sur un site, plusieurs sites candidats ou plusieurs variantes sur le même site. Le mot « projet » désigne ici la question étudiée ; il n’impose pas la création préalable d’un projet informatique dans Fadi.

#### Entrées

| Entrée | Origine possible | Conditions d’utilisation |
|---|---|---|
| Localisation, emprise et parcelle | GeoData, site sélectionné ou import déclaré | Identité, date, version et référentiel connus ; périmètre d’étude distinct de la parcelle juridique si nécessaire |
| Terrain et sursol | GeoData | Produit, précision, résolution, référence verticale, lacunes et version |
| Contexte bâti, voirie, réseaux, végétation ou couches thématiques | GeoData ou fournisseur autorisé | Disponibilité effective, couverture, droits et limites documentés |
| Volumes et implantation exploratoires | Sandbox | Révision, unités, transformation et statut expérimental |
| Maquette ou variante de conception | 01 ou modèle externe admissible | Révision, géoréférencement et éléments pertinents identifiés |
| Programme, critères et contraintes | Saisie ou documents sourcés | Distinguer observation, hypothèse, exigence et décision |

Le module doit montrer quelles analyses sont calculables avec les données présentes. Une maquette n’est requise que pour les analyses qui l’utilisent. Une qualification insuffisante peut permettre une visualisation exploratoire tout en empêchant une conclusion plus précise.

#### Familles d’analyse cibles

| Famille | Contenu proposé | Résultat et limite à afficher |
|---|---|---|
| Identification et qualité du site | Périmètre, couverture, dates et cohérence des sources | Fiche du site et carte des données manquantes |
| Terrain | Altitudes, pentes, coupes et relief | Valeurs, résolution et référence verticale |
| Implantation | Emprise, orientation, distances et rapports au contexte | Indicateurs géométriques rattachés à un scénario |
| Contexte et accessibilité | Proximités et, si les données le permettent, accessibilité par réseau | Distinguer distance directe, distance de réseau et temps calculé |
| Soleil et ombres | Scénarios selon lieu, date, heure, nord et contexte | Méthode et paramètres explicites ; une ombre affichée ne démontre pas une étude thermique |
| Contraintes et risques documentés | Croisement de couches et de pièces sourcées | Diagnostic et alertes ; une couche cartographique ne constitue pas à elle seule une décision administrative |
| Incidences des variantes | Surfaces, terrassements ou autres effets selon la méthode disponible | Écarts, incertitudes et données qui permettent le calcul |
| Comparaison de sites | Critères et pondérations choisis | Tableau multicritère ; classement éventuel explicable et sans valeurs inventées |

Ces familles décrivent la cible. Leur affichage comme capacité utilisable exige une qualification individuelle. Les études de sol, d’hydrologie, d’énergie ou d’autres domaines spécialisés demandent leurs propres données, méthodes et responsabilités ; le moteur de diagrammes ne les fournit pas par son seul affichage.

#### Données propriétaires et sorties

05 possède le dossier d’étude, ses emprises, choix de sources, paramètres, scénarios, résultats, interprétations et décisions. Il conserve des références aux données GeoData et aux géométries du producteur ; il ne les remplace pas.

Ses sorties comprennent une fiche de site, des indicateurs, cartes, diagrammes, une comparaison de scénarios, un rapport d’analyse et des résultats structurés destinés à 00/01, 03/04 ou 06. Une contrainte interprétée reste accompagnée de sa source et de son statut. Le même résultat alimente la valeur du tableau, la couleur de la carte et le rapport, afin d’éviter des divergences entre représentations.

05 peut produire un volume de terrassement issu de sa propre comparaison de terrains. Les métrés constructifs du bâtiment restent sous la responsabilité de 04 ou du producteur identifié d’un métré extérieur. Un résultat de site réutilisé dans un dossier 04 garde 05 comme producteur.

#### Première capacité à livrer

Ouvrir une zone GeoData, choisir une version de terrain, définir l’emprise, produire des pentes et coupes qualifiées, comparer deux implantations si elles sont fournies, puis enregistrer un rapport. Ce périmètre réduit permet de vérifier l’autonomie, la qualité des sources, les calculs et la reproductibilité avant de multiplier les familles d’analyse.

### 13.2 Module 06 — Analyses économiques

#### Mission

Évaluer les conséquences économiques d’un site, d’un programme ou d’une variante à partir de quantités, données économiques et hypothèses identifiées. Le module répond notamment à : **quels postes expliquent le résultat, sous quelles hypothèses, et comment varie-t-il lorsque ces hypothèses ou le projet changent ?**

L’étude peut commencer très tôt avec des surfaces envisagées et des ratios déclarés, puis être enrichie par des métrés détaillés. Ces niveaux de définition restent visibles. Le nombre de décimales ne doit pas masquer la précision réelle des entrées.

#### Sources et conventions

| Entrée | Origine possible | Qualification nécessaire |
|---|---|---|
| Localisation et données économiques territorialisées | GeoData lorsqu’elles y sont disponibles | Zone couverte, période, source, représentativité et droits |
| Programme et surfaces envisagées | Saisie, Sandbox ou 01 | Définition de la surface, unité et statut d’hypothèse ou de résultat |
| Incidences du site | 05 | Indicateur, méthode et révision ; règle explicite de traduction économique |
| Quantités du bâtiment | 04 ou métré extérieur | Version, objets, unités, périmètre, déductions et exclusions |
| Prix, ratios et coûts unitaires | Référentiel, import, devis ou saisie déclarée | Date de valeur, devise, unité, provenance et périmètre |
| Calendrier, recettes ou charges | Sources adaptées à la question d’analyse | Période, fréquence, statut prévisionnel et conventions cohérentes |

L’entrée directe depuis GeoData n’implique pas que son catalogue contient déjà les coûts nécessaires. Une étude peut associer plusieurs sources. Les rattachements spatiaux et temporels doivent être explicites : un indicateur régional d’une année donnée ne devient pas automatiquement le prix d’une parcelle à une autre date.

Les conventions communes comprennent devise, date de référence, taxes incluses ou exclues, unités, définition des surfaces, périmètre des postes et horizon temporel si utile. Les valeurs non disponibles restent signalées ; un poste inconnu n’est pas compté comme un poste nul.

#### Fonctions et périmètre progressif

1. **Estimation initiale :** évaluer un programme avec des surfaces et des ratios déclarés, en distinguant les postes couverts, incomplets et exclus.
2. **Estimation par quantités :** appliquer des prix compatibles aux métrés versionnés, avec traçabilité des affectations.
3. **Incidences du site :** valoriser les résultats pertinents de 05, par exemple un volume de terrassement, avec un prix et un périmètre adaptés.
4. **Comparaison de variantes :** expliquer les écarts par quantités, prix, postes et conventions.
5. **Sensibilités :** faire varier les paramètres choisis et présenter les résultats correspondants ; une fourchette de scénarios n’est pas un intervalle statistique de confiance par défaut.
6. **Extensions selon le besoin :** phasage des dépenses, coûts sur une période, recettes ou flux actualisés. Ces extensions nécessitent les hypothèses et méthodes adaptées ; elles ne sont pas une condition du premier périmètre.

Une estimation élémentaire peut additionner des quantités multipliées par leurs prix unitaires, puis des postes explicitement distincts. Le module doit vérifier la compatibilité des unités et éviter le double comptage. Un prix global qui comprend déjà une prestation ne doit pas être additionné à cette même prestation détaillée sans retrait ou justification.

Les approches par ratios et par métrés peuvent coexister pour des postes différents ou se comparer. Elles ne s’additionnent pas pour un même périmètre. Les provisions, aléas et ajustements de scénario restent des lignes identifiables avec leur justification.

#### Données propriétaires et sorties

06 possède ses scénarios économiques, conventions, choix et affectations de prix, hypothèses, méthodes, paramètres de sensibilité et résultats. Il référence les quantités d’origine. Une correction de quantité est adressée à son producteur ; un ajustement propre au scénario économique est conservé séparément.

Les sorties comprennent estimation, ventilation des postes, comparaison, sensibilités et note d’hypothèses. Elles distinguent trois dimensions indépendantes :

| Dimension | Exemples d’états | Signification |
|---|---|---|
| Couverture | Complète pour le périmètre annoncé, partielle | Quels postes sont effectivement couverts ? |
| Exécution | Non lancé, en cours, terminé, échoué, interrompu | Le calcul a-t-il été exécuté correctement ? |
| Actualité | À jour, à recalculer | Le résultat correspond-il aux entrées retenues de l’étude ? |

Une entrée insuffisante explique pourquoi un calcul ne peut pas être lancé. Un résultat peut être partiel et à recalculer simultanément. Une conclusion favorable n’est jamais déduite de l’absence de données ; l’état d’exécution ne vaut pas acceptation métier.

Le module reste une analyse de projet. Le dépôt exclut actuellement plusieurs commandes de comptabilité, de commerce et d’exploitation du périmètre des commandes Studio [G9]. La création de 06 exige des contrats d’analyse appropriés ; elle ne doit pas supprimer ces frontières pour ajouter une comptabilité ou une gestion commerciale implicite.

#### Première capacité à livrer

Ouvrir un programme ou un métré admissible, associer des prix sourcés, produire une estimation explicable et comparer deux scénarios aux mêmes conventions. La recette inclut un prix absent, une unité incompatible, un poste déjà couvert par un prix global et la modification d’une quantité source.

### 13.3 Frontières entre les modules

| Question | Responsable | Échange utile |
|---|---|---|
| Quelle est la source géographique disponible ? | GeoData | Référence autorisée et versionnée |
| Quelle implantation explorer ? | 00, ou 01 pour une conception qualifiée | Scénario ou variante identifiable |
| Que révèle le site et quel est l’effet de cette implantation ? | 05 | Diagnostic, indicateurs et observations |
| Le modèle satisfait-il les contrôles de coordination retenus ? | 02 | Rapport, observations et décisions |
| Quelle quantité constructive résulte de cette règle de métré ? | 04, ou producteur extérieur identifié | Métré et provenance |
| Quelle valeur économique attribuer à cette quantité ? | 06 | Valorisation et hypothèses |
| Comment présenter les résultats ? | 03 | Scènes et vues |
| Comment composer et diffuser le dossier complet ? | 04 | Publication identifiée |
| Quelle révision soutient une décision du projet ? | Parcours | Référence au résultat accepté |

05 et 02 peuvent partager le service d’observations. Ils ne créent pas deux copies concurrentes d’un même problème. L’observation précise son auteur, son analyse d’origine et le module responsable de l’action attendue.

Le module 04 ne devient pas un prérequis de l’analyse économique : 06 peut utiliser un métré importé ou une hypothèse déclarée. De même, 04 peut produire un dossier sans analyse économique si celle-ci n’est pas requise pour son usage.

### 13.4 Comparabilité des sites et scénarios

Une comparaison décrit ce qui est maintenu commun et ce qui varie. Pour 05, le cadre inclut les sources, emprises, périodes pertinentes, référentiels, méthodes, résolutions et paramètres. Pour 06, il inclut les devises, dates de valeur, conventions de taxes, surfaces, périodes, postes et méthodes.

Des données différentes peuvent être précisément l’objet de la comparaison, par exemple deux sites distincts. Elles doivent alors être documentées au lieu d’être artificiellement rendues identiques. Les autres conventions doivent permettre une comparaison interprétable.

Lorsque les bases diffèrent, le module montre les écarts, propose une harmonisation documentée si la méthode le permet et conserve les valeurs initiales. Une conversion monétaire ou une mise à une date commune exige une source et une méthode ; elle ne peut pas être implicite.

Un score multicritère éventuel expose critères, pondérations, normalisation, données manquantes et effets des hypothèses. L’interface doit également laisser consulter les indicateurs séparément. La disponibilité d’un score n’oblige pas à désigner automatiquement un « meilleur » terrain ou une variante à retenir.

### 13.5 Révisions, actualisation et preuve

Chaque résultat conserve les versions de ses sources, le scénario, les paramètres, la méthode, sa version et le statut d’exécution. Un échec, une absence de couverture ou un calcul non exécuté ne produit pas un résultat favorable par défaut.

Une nouvelle version GeoData est d’abord une possibilité d’actualisation. Si l’utilisateur l’adopte dans une étude, les dépendances concernées sont réévaluées. Une nouvelle hypothèse économique dans 06 ne modifie pas la géométrie de 00/01 ni le terrain de GeoData. L’adoption d’une nouvelle implantation peut, en revanche, conduire à une nouvelle analyse 05 puis à une nouvelle étude 06.

L’utilisateur peut conserver une révision historique, comparer les changements ou créer une nouvelle révision calculée. L’approbation reste liée au contenu examiné. Un recalcul tardif n’écrase pas un résultat plus récent. La reproduction historique reste soumise aux droits d’accès et aux conditions de conservation des sources.

### 13.6 Exemple de travail

Un utilisateur veut comparer deux implantations sur un terrain en pente. GeoData fournit les sources disponibles. Il peut commencer dans 05 pour lire le relief, ou dans 00 pour placer deux volumes A et B. Les géométries choisies sont ensuite transmises à 05 avec leurs révisions.

05 compare les effets calculables : implantation, pentes, ombres si les entrées sont suffisantes, terrassements si la méthode est qualifiée. 06 reçoit les indicateurs utiles, le programme ou les métrés disponibles, puis applique des hypothèses économiques déclarées. Les différences sont expliquées par poste ; les critères spatiaux restent visibles à côté des résultats économiques.

Si B demande moins de terrassement mais réduit une surface utile, l’utilisateur peut examiner ce compromis. Le logiciel ne transforme pas cette seule observation en décision automatique. L’implantation choisie peut être développée dans 01, contrôlée dans 02 puis réanalysée dans 05 et 06 à un niveau de définition supérieur. 03 présente la variante et 04 compose le dossier, dont Parcours référence la révision acceptée.

## 14. Interface et parcours d’utilisation

### 14.1 Console

La Console cible affiche les sept entrées 00–06. Chaque carte indique le nom du module, sa mission et les types de travaux qu’il accepte. L’ouverture n’exige pas la création préalable d’un projet. Un regroupement visuel peut distinguer l’exploration 00, les analyses 05/06, la conception et coordination 01/02, puis les restitutions 03/04, tout en conservant les identifiants.

Les cartes supplémentaires peuvent porter ces textes :

- **05 — Analyses de sites de projets :** « Évaluer un site, ses contraintes et les effets de vos implantations à partir de sources identifiées. »
- **06 — Analyses économiques :** « Estimer et comparer les conséquences économiques de vos scénarios à partir de quantités et d’hypothèses explicites. »

La phrase générale de la Console doit distinguer l’absence de lecture implicite d’un projet de la lecture volontaire de données GeoData. Une formulation cible possible est : « Ouvrez un module librement. Choisissez les sources à utiliser. Le mode d’enregistrement est indiqué dans chaque espace. » Une promesse générale selon laquelle rien n’est lu ne convient plus lorsqu’un utilisateur sélectionne une source distante.

Les éléments communs doivent être accessibles sans surcharger la carte : ouvrir un travail, importer une entrée, reprendre une session admissible et voir les capacités disponibles. Lorsqu’une fonction n’a pas de données, le message indique les données nécessaires et leur origine attendue.

Le catalogue indique séparément la disponibilité technique et la maturité métier. Une capacité présente en développement ne doit pas être affichée comme acceptée pour un usage professionnel sans sa preuve.

### 14.2 Espace de travail de chaque module

Un cadre visuel commun peut réunir le titre, les entrées, la révision, l’état de sauvegarde, la sélection, les résultats et les actions de livraison. Le contenu central dépend du module : édition pour 01, fédération et contrôles pour 02, scène pour 03, dossier et feuilles pour 04, carte et analyses pour 05, scénarios et tableaux pour 06.

Les noms techniques de contrats, tables et workers restent dans les outils de diagnostic. L’utilisateur voit des actions métier : « Contrôler cette révision », « Ouvrir l’objet concerné », « Actualiser le métré » ou « Préparer le dossier ».

Les commandes possèdent un intitulé clair et des accès adaptés au clavier et au tactile. La sélection et le contexte se transmettent entre modules au moyen de références stables. Le retour au module précédent retrouve son travail et annonce les changements intervenus sur les sources.

Dans 05, les zones de travail regroupent le périmètre et les sources, les analyses disponibles, les paramètres, la carte ou vue 3D, puis les résultats et comparaisons. Dans 06, elles regroupent les scénarios, les conventions, les quantités et prix, puis les résultats et sensibilités. Un accès « Origine de cette valeur » relie chaque résultat à son entrée et à sa méthode.

Un panneau commun « Sources GeoData » permet de choisir le site, l’emprise, les couches et leurs versions, de lire leurs limites, puis de les charger volontairement. Il n’a pas à charger l’application privée GeoData ni à copier sa base. Les données économiques non géographiques utilisent les sources adaptées, accessibles dans le même cadre de provenance.

Les actions de transfert sont explicites : « Analyser cette implantation », « Évaluer ce scénario », « Ouvrir dans Dessin », « Préparer un dossier » ou « Rattacher ce résultat au Parcours ». Chacune présente les entrées transmises et conserve la révision source.

### 14.3 Persistance annoncée à l’utilisateur

| État affiché | Signification |
|---|---|
| Session temporaire | Le travail n’est pas encore enregistré durablement |
| Brouillon conservé sur cet appareil | Une récupération locale est disponible, si cette capacité a été mise en œuvre |
| Synchronisation en cours | Le serveur n’a pas encore confirmé les dernières modifications |
| Enregistré sur le serveur | Le contenu a été confirmé pour une révision identifiée |
| Conflit à résoudre | Une modification concurrente empêche une application automatique |
| Révision publiée | Le contenu diffusé correspond à un manifeste figé |

Ces états ne décrivent pas tous le fonctionnement actuel de la Console. Ils constituent la politique cible à appliquer aux modes qui les prennent effectivement en charge.

## 15. Pilotage du cycle de vie des données et des livrables

### 15.1 Quatre opérations répétées

Chaque module sait **définir**, **produire**, **vérifier** et **livrer** dans son périmètre. Ces opérations s’appliquent à chaque module et ne créent pas de modules supplémentaires. Elles décrivent un cycle de travail interne, qui peut être répété sur une nouvelle variante ou après une correction.

Une exigence comprend l’usage, le jalon, le responsable, l’information attendue et la méthode de vérification. Le cadre du niveau de besoin d’information décrit par ISO 7817-1 aide à formaliser ce contenu [N6]. Le concept en fait une donnée utilisable par les modules, sans supposer que le simple nom d’une norme définit toutes les exigences d’un projet.

### 15.2 Responsabilités humaines

| Responsabilité | Action |
|---|---|
| Producteur | Créer et corriger dans le périmètre dont il est auteur |
| Vérificateur | Examiner les résultats selon des critères définis |
| Coordinateur | Répartir les observations et arbitrer les interfaces selon son mandat |
| Approbateur habilité | Accepter ou refuser une livraison pour l’usage prévu |
| Destinataire | Utiliser la révision mise à disposition dans ses conditions annoncées |

Ces responsabilités métier doivent être rapprochées des droits réellement disponibles. Elles ne créent pas, par leur présence dans le concept, de nouveaux rôles serveur. Toute délégation ou séparation de responsabilités réutilise les mécanismes d’autorisation existants ou fait l’objet d’une extension explicite.

### 15.3 Dépendances et mises à jour

Le graphe de dépendances relie les sources aux résultats et aux décisions. Pour une publication donnée, on doit pouvoir retrouver les versions du modèle, des exigences, des catalogues et des règles utilisées.

Une source remplacée peut rester utile pour reproduire une ancienne étude, selon ses droits. Une source retirée ou devenue inaccessible ne doit pas être servie en contournant les contrôles d’accès. Fadi possède déjà une revalidation des droits de la source au téléchargement de certains exports terrain ; ce principe doit rester cohérent dans les nouvelles liaisons [G21].

## 16. Cas pilote de bout en bout

### 16.1 Composition

Le pilote reprend le petit bâtiment demandé par l’évaluation : deux niveaux, une pièce fermée, des murs, une dalle, une porte et une fenêtre hébergées, un escalier, un plan, une coupe, une vue 3D et une nomenclature.

On y ajoute une trémie et un petit modèle structurel externe pour la coordination. Les paramètres sont ceux d’un jeu d’essai identifié ; ils ne constituent pas des dimensions réglementaires ni des valeurs par défaut pour tous les projets. P.118 peut servir ensuite de scénario d’intégration plus large avec ses données qualifiées.

### 16.2 Première livraison

1. GeoData fournit une source de contexte autorisée et versionnée, si elle est nécessaire au test.
2. Le module 01 crée les objets et leurs relations, puis une révision A.
3. Le module 02 charge A et la révision structurelle choisie, vérifie les coordonnées et produit son rapport.
4. Le module 03 enregistre une scène de présentation associée à A.
5. Le module 04 produit les plans, coupe, nomenclature et métré, puis prépare un dossier.
6. Le responsable habilité accepte le dossier pour l’usage d’essai annoncé ; Parcours en conserve la référence.

### 16.3 Modification décisive

On change ensuite l’altitude d’arrivée de l’escalier et la largeur de la fenêtre. Le système doit produire une révision B cohérente, actualiser ou invalider les dérivés, conserver la publication A et préparer une livraison B sans lui transférer automatiquement l’approbation de A.

On lance volontairement un calcul sur A, puis un autre sur B. On fait terminer celui de A après celui de B. La vue courante doit conserver B ; le résultat de A ne peut être utilisé que dans son contexte historique.

### 16.4 Pilote supplémentaire GeoData → analyses

Le pilote architectural reste prioritaire pour la maturité du modèle. Un pilote complémentaire vérifie les liaisons 00/05/06 :

1. Ouvrir 05 directement depuis une zone GeoData, sans utiliser 00 ou 01.
2. Choisir les versions, produire un résultat de site qualifié et enregistrer l’étude.
3. Ouvrir 06 avec ce résultat, un programme et des hypothèses économiques sourcées ; comparer deux scénarios.
4. Réaliser aussi une estimation 06 indépendante, à partir d’un métré importé, sans 05 actif.
5. Ajouter une implantation Sandbox et vérifier son origine, son repère et son statut expérimental dans les analyses.
6. Modifier séparément une source terrain, une quantité et un prix : identifier chaque dépendance concernée, conserver les révisions antérieures et recalculer une nouvelle révision.
7. Fermer puis rouvrir les études dans leur mode d’enregistrement déclaré.
8. Composer un dossier avec 04 et le rattacher explicitement à Parcours.

Ce pilote vérifie des contrats et des comportements ; il ne prouve pas toutes les méthodes physiques, réglementaires ou économiques envisagées dans le catalogue.

### 16.5 Matrice des objets architecturaux prioritaires

| Famille | Exigence cible | Essai déterminant |
|---|---|---|
| Murs et cloisons | Types, géométrie, jonctions, hôtes et niveaux | Déplacer un mur et vérifier les dépendances prévues |
| Portes | Identité, type, ouverture et représentation conventionnelle | Modifier l’occurrence puis le type, avec portées différentes |
| Fenêtres | Dimensions, allège, hôte et propriétés nécessaires | Élargir une fenêtre et vérifier coupe, façade, nomenclature et métré |
| Escaliers | Niveaux de départ/arrivée, volées, paliers, matière et contexte | Modifier la hauteur entre niveaux et examiner les règles et avertissements |
| Dalles et trémies | Contours, épaisseur, vides et relations | Déplacer une trémie et recalculer les surfaces/volumes concernés |
| Poteaux | Position, section, niveaux et discipline auteur | Comparer l’intention architecturale au modèle structurel lié |
| Noyaux d’ascenseur | Identité, volume réservé et relations aux niveaux | Modifier un niveau et vérifier les réservations concernées |
| Espaces fermés | Limites, usage, surface et lien au programme | Ouvrir un contour de pièce et obtenir une alerte explicite |

Les règles d’échappée, d’accessibilité, de résistance au feu ou de dimensionnement sont fournies par les exigences du projet et leur source. Le pilote teste leur application seulement lorsque ces règles et leur moteur ont été définis.

## 17. Critères d’acceptation transversaux

Les essais ci-dessous sont **à réaliser**. Ils ne sont pas présentés comme exécutés au cours de cette étude.

| ID | Essai | Résultat attendu |
|---|---|---|
| CAT-01 | Vérifier le catalogue des modules métier | Une seule étape par module et un seul module par étape, sans compter les outils ou services communs |
| AUT-01 | Ouvrir directement 02 avec une maquette externe admissible | Contrôle possible sans session de dessin 01 active |
| AUT-02 | Ouvrir directement 03 avec une révision admissible | Présentation possible sans monter l’éditeur 01 |
| AUT-03 | Ouvrir directement 04 avec les révisions nécessaires | Production du dossier sans session de conception active |
| AUT-04 | Ouvrir les modules en Console | Aucune lecture ou création implicite de projet ; limites explicites |
| AUT-05 | Contrôler les imports et le chargement | Aucun import privé entre modules métier ; services communs uniquement |
| MOD-01 | Créer puis publier un dessin 2D indépendant | Aucun modèle 3D obligatoire et aucune fausse conversion BIM |
| MOD-02 | Déplacer un mur dans une vue associée en plan puis en 3D | Même identité et dépendances cohérentes |
| MOD-03 | Modifier un type, puis une occurrence de fenêtre | Portée explicite et résultats différents conformes au contrat |
| MOD-04 | Déplacer le texte d’une cote | Aucune modification involontaire de la géométrie |
| MOD-05 | Supprimer un hôte puis annuler | Dépendants traités explicitement et restauration cohérente |
| MOD-06 | Modifier un niveau | Mise à jour des objets dépendants ; situations non prises en charge signalées |
| MOD-07 | Rompre le contour d’une pièce | Alerte, statut et quantité indisponible ou périmée clairement indiqués |
| MOD-08 | Créer, modifier, enregistrer, rouvrir et échanger une géométrie 3D libre | Géométrie, identités, unités et transformations conservées sans hôte BIM ; qualification architecturale éventuelle contrôlée séparément |
| REV-01 | Enregistrer puis rouvrir une étude | Identités, paramètres, relations et réglages prévus conservés |
| REV-02 | Rejouer une demande confirmée avec le même identifiant | Aucun doublon ni double modification |
| REV-03 | Écrire depuis une révision dépassée | Refus explicite ou résolution prévue, sans écrasement silencieux |
| CAL-01 | Faire terminer un calcul ancien après un calcul récent | Le résultat ancien ne remplace pas le résultat courant |
| CAL-02 | Faire échouer ou interrompre un contrôle | Aucune conclusion de conformité produite par défaut |
| FED-01 | Lier des modèles avec des unités ou repères différents | Transformation déclarée et contrôlable ; absence de mélange silencieux |
| FED-02 | Représenter un même élément dans deux disciplines | Métré conforme à une règle de responsabilité explicite |
| VIS-01 | Modifier une apparence et une caméra | Révision constructive et quantités inchangées |
| DOC-01 | Modifier une source après approbation d’un dossier | Historique conservé et diffusion nouvelle soumise au contrôle approprié |
| EXC-01 | Exporter puis examiner dans un outil indépendant | Géométrie, objets et données conformes au contrat ; pertes signalées |
| EXC-02 | Exporter/réimporter une observation BCF | Sujet et références conservés dans le périmètre annoncé ; limites visibles |
| DRO-01 | Retirer un droit puis demander un livrable protégé | Accès réévalué côté serveur, y compris en présence d’un cache |
| UX-01 | Utiliser clavier et interface tactile | Actions nommées, focus cohérent et commandes essentielles accessibles |

### 17.1 Critères supplémentaires pour 00, 05 et 06

| ID | Essai | Résultat attendu |
|---|---|---|
| GEO-01 | Charger des données GeoData dans 00, 05 et 06 selon leurs entrées admissibles | Lecture volontaire, origine conservée et aucune écriture des données originales |
| GEO-02 | Reprendre une étude fondée sur une version de terrain précise | Version retrouvée ou indisponibilité expliquée ; aucun remplacement silencieux par le produit courant |
| GEO-03 | Fournir des référentiels ou unités incompatibles | Transformation documentée ou calcul bloqué avec une explication |
| SIT-01 | Ouvrir 05 directement depuis GeoData | Analyse admissible possible sans 00, 01 ni projet implicite |
| SIT-02 | Lancer une analyse sans une entrée requise | Résultat non calculable expliqué, sans donnée inventée |
| SIT-03 | Transmettre un scénario Sandbox à 05 | Identités, révisions, repères et statut expérimental conservés |
| SIT-04 | Modifier uniquement le périmètre d’étude ou une implantation | Nouvelle révision 05 ; source GeoData inchangée |
| ECO-01 | Ouvrir 06 avec un programme ou un métré importé | Étude possible sans session 00, 04 ou 05 active |
| ECO-02 | Modifier un prix, une provision ou une affectation | Résultat économique révisé ; quantité source inchangée |
| ECO-03 | Réviser un métré utilisé par 06 | Nouvelle version signalée ; adoption explicite puis résultat à recalculer |
| ECO-04 | Utiliser un prix manquant ou une unité incompatible | Poste incomplet ou calcul refusé ; aucun zéro implicite |
| ECO-05 | Combiner un ratio global et un poste détaillé couvrant la même prestation | Chevauchement détectable, règle explicite et absence de double comptage silencieux |
| ANA-01 | Comparer deux scénarios aux conventions différentes | Différences affichées ; harmonisation documentée ou limite de comparaison |
| ANA-02 | Recalculer avec les mêmes données et la même méthode | Résultat reproductible selon la tolérance annoncée |
| ANA-03 | Retrouver l’origine d’un indicateur ou montant | Source, révision, méthode, paramètres et transformations accessibles |
| ANA-04 | Enregistrer puis rouvrir une étude autonome | Sources, hypothèses et résultats restitués selon la politique annoncée, sans projet fictif |
| ANA-05 | Retirer un droit sur une source protégée | Accès et export réévalués, y compris depuis cache ou résultat dérivé protégé |
| ANA-06 | Publier une nouvelle révision vers un dossier 04 puis Parcours | Révision et approbation précédentes conservées ; nouveau contenu identifiable |

### 17.2 Mesurer la performance sur un corpus défini

Le corpus de recette précise taille des maquettes, nombre d’objets, complexité géométrique, formats, matériel, navigateur et connexion. Les mesures couvrent l’ouverture, le déplacement interactif, la régénération, le contrôle, l’export et la consommation de mémoire.

Les cibles chiffrées sont fixées après une mesure de référence et selon les usages. Une promesse universelle de fluidité ou de gain de délai ne peut pas être déduite du nombre de modules ou de l’existence d’un moteur commun.

## 18. Écarts et décisions d’architecture

| Sujet | État établi dans cette étude | Décision proposée |
|---|---|---|
| Accès aux domaines | Quatre domaines et cinq cartes visibles | Catalogue cible de sept entrées 00–06 ; autonomie à renforcer ou à construire |
| Poste de travail des domaines | Espace partagé paramétré par domaine | Extraire progressivement les contrôleurs et états métier |
| Registre d’outils | Manifeste et 64 identifiants existants | Réutiliser le registre ; ajouter le contrat de module au niveau approprié |
| Outils 01–04 ouverts depuis la Console | Mode existant, document en mémoire et fonctions serveur limitées | Définir les entrées libres et la politique de récupération de chaque module ; distinguer les fonctions propres à Sandbox |
| Commandes et révisions | Idempotence, contrôle de révision et transactions existants | Étendre ces contrats au découpage, sans écrivains concurrents non coordonnés |
| Publication | Manifeste figé et statuts distincts existants | Réutiliser et compléter les dépendances transversales |
| Noyau 3D | Extraction commune réelle, adoption progressive | Poursuivre les adaptateurs des hôtes |
| Calcul partagé | Primitives et consommateur Studio existants | Consolider contrats durables et distinction navigateur/serveur |
| Diagrammes géospatiaux | Spécification et incréments partiels | Développer des usages complets avec preuves de sources et résultats |
| IFC | Matrice de capacités et exporteurs présents | Qualifier le périmètre réellement accepté, format par format |
| BCF | Échange minimal déclaré | Étendre vues et références selon le besoin de coordination |
| IDS | Implémentation complète non établie | Décider du périmètre et ajouter un corpus d’interopérabilité |
| LOD 300 | Objectif métier, non démontré globalement par la présente lecture | Recette par famille puis par scénario complet |
| GeoData → Sandbox | Emplacements et terrain MNT/MNS intégrés dans les sources lues | Consolider les versions en entrée et qualifier chaque type de donnée supplémentaire |
| Analyse de site 05 | Nouveau module demandé dans le scénario cible | Espace, contrats, méthodes, persistance et recettes propres |
| Analyse économique 06 | Nouveau module demandé dans le scénario cible | Conventions, quantités référencées, prix sourcés et comparaison ; 02 conserve le BIM |
| Études autonomes 05/06 | Persistance durable hors projet non démontrée par le stockage des études actuel | Définir propriétaire, droits et stockage sans projet implicite |
| 45 modules | Inventaire nominatif non trouvé | Conserver la distinction entre inventaire historique, sept entrées cibles et outils |

## 19. Plan d’implémentation proposé

Les lots ci-dessous désignent le travail recommandé. Ils ne constituent pas une réalisation ni une autorisation de modification du dépôt dans cette demande de concept.

| Lot | Livrable concret | Dépendances | Critère de sortie |
|---|---|---|---|
| L0 — Périmètre et responsabilités | Catalogue vérifié, correspondance étape/module, propriété des données et état initial des capacités | Sources actuelles et arbitrage sur le total de modules | Aucun module, outil ou écran compté dans deux catégories |
| L1 — Contrat d’autonomie | Manifeste de modules, façade d’hôte, entrées/sorties, erreurs et politiques de session | L0 | Chaque module s’ouvre directement ; tests de frontières et de droits |
| L2 — Pilote architectural | Cas compact, types/occurrences, relations et modifications cohérentes | L1 et noyau métier existant | Tests de modification, sauvegarde, réouverture et dérivés réussis |
| L3 — Couverture LOD 300 | Recettes des familles prioritaires et rapports d’échange | L2 | Preuve par famille et par livrable, limites restantes explicites |
| L4 — Coordination Architecture + Structure | Fédération versionnée, contrôles, observation et contre-vérification | L2/L3 selon les objets utilisés | Correction traçable d’une interface réelle, sans double comptage |
| L5 — Dossiers et publication | Vues coordonnées, règles de métré, manifeste multi-sources et lien Parcours | Une révision pilote stable ; publication existante | Une modification invalide exactement les pièces concernées |
| L6 — Présentation autonome | Scènes persistantes, lecteur commun et sorties qualifiées | Contrat d’entrées stable ; noyau 3D | Présentation réouvrable sans modifier la maquette |
| L7a — Entrées GeoData et études autonomes | Sélection de versions, contrats de sources, scénarios et politique de sauvegarde | L0/L1 et contrats GeoData | Ouvrir une étude autonome et retrouver ses entrées exactes |
| L7b — Analyse de site 05 | Première méthode qualifiée, carte, indicateurs et rapport | L7a et calcul commun | Étude directe depuis GeoData, répétable et explicable |
| L7c — Analyse économique 06 | Estimation, postes, hypothèses et comparaison | L7a ; programme ou métré admissible ; L7b seulement pour ses résultats utilisés | Estimation directe, conventions cohérentes et double comptage maîtrisé |
| L7d — Échanges et dossier d’analyse | Scénarios Sandbox, variantes 01, résultats 05/06, présentation et publication | Contrats des capacités retenues | Actualisation ciblée et livraison traçable vers Parcours |

Les contrats de 05/06 et un premier périmètre d’analyse peuvent avancer en parallèle du pilote architectural, dès stabilisation de leurs entrées et du calcul commun. La conception de 06 n’attend pas toute la couverture de 05 : une estimation sur programme ou métré importé constitue une capacité autonome. Les besoins minimaux de 04 et de 03 peuvent également avancer en parallèle du pilote dès que leurs contrats sont stables. La priorité de livraison demeure **LOD 300 architectural, puis coordination Architecture + Structure**. L’autonomie évite qu’une fonction immersive inachevée bloque la production d’un plan ou d’un contrôle déjà prêt.

### 19.1 Migration de l’espace actuel

1. Caractériser les comportements utiles du `VariantWorkspace` actuel et les routes qui doivent rester compatibles.
2. Définir les interfaces publiques et les responsabilités, avant tout déplacement massif de fichiers.
3. Extraire un premier poste de travail consommateur, par exemple 03 ou un flux limité de 04, sans réécrire les moteurs.
4. Préserver les brouillons lors de la navigation au moyen d’un détenteur de session défini et de références de document explicites.
5. Extraire 02, puis consolider 01 comme propriétaire des commandes de conception appropriées.
6. Supprimer les dépendances privées devenues inutiles seulement après les recettes des nouveaux parcours.

La granularité des lots doit permettre une revue des contrats, des migrations de données et des effets sur les interfaces. Une amélioration de structure ne doit pas supprimer les capacités industrielles, la 2D indépendante ou les commandes natives déjà prévues.

### 19.2 Organisation du travail

Un responsable maintient le contrat commun et les fichiers partagés. Des travaux parallèles peuvent porter sur les postes de travail 01–06, les adaptations de 00 et leurs corpus de recette, une fois les contrats stabilisés. Les évolutions de schéma, de commandes ou de référence d’objet sont coordonnées avant intégration.

Pour chaque capacité, le suivi distingue **à définir**, **implémenté**, **vérifié**, **accepté** et **bloqué**. La preuve doit être reliée à un commit, un test, une revue ou un rapport identifiable. Les résultats de cette analyse documentaire ne sont pas assimilés à des tests applicatifs exécutés.

## 20. Extensions ultérieures : terrain–bureau et 4D

La pièce principale fournie porte sur le dessin et la modélisation. La liaison terrain–bureau et la 4D sont donc traitées ici comme une perspective d’extension, cohérente avec les échanges antérieurs, sans leur attribuer une présence dans cette pièce.

Un module de suivi de chantier autonome pourrait consommer les publications approuvées, enregistrer des constats datés, les relier aux objets et adresser des demandes de correction. Une preuve terrain conserve l’auteur, la date d’observation, la date de synchronisation, la localisation, les pièces et la révision observée.

Une 4D de construction doit associer tâches, objets, versions, dates prévues/réelles, dépendances et états d’avancement. Le module 03 peut présenter cette séquence ; le propriétaire du planning conserve l’autorité sur les tâches et les dates. Une observation de terrain ne modifie pas automatiquement une géométrie approuvée.

Le dépôt comporte des mécanismes de planning, de feuille chantier et de temps réel, mais la présente étude n’établit pas une chaîne 4D complète. Les commandes Studio refusent explicitement certaines opérations de chantier et d’exploitation [G9]. Une extension exige donc un périmètre et des contrats métier appropriés, tout en réutilisant les révisions, observations, droits et moteurs disponibles.

## 21. Indicateurs de réussite et décision recommandée

| Indicateur | Ce qu’il permet d’évaluer |
|---|---|
| Temps entre modification et livraison acceptée | Continuité effective entre modules |
| Nombre de ressaisies | Qualité des contrats d’échange |
| Taux d’acceptation au premier contrôle | Qualité des données et de la production |
| Délai de résolution d’une observation | Efficacité de la coordination |
| Résultats périmés encore présentés comme actuels | Fiabilité des dépendances et de la publication |
| Temps d’ouverture et ressources par module | Effet du découpage sur l’usage réel |
| Écarts après export et réimport | Fidélité du périmètre d’interopérabilité |
| Réussite des réouvertures de travaux | Qualité de la persistance et de la récupération |

La décision recommandée est d’adopter **un module autonome par étape métier, relié aux autres par des livrables versionnés, avec réutilisation des moteurs et services existants**. La première preuve attendue est une modification architecturale qui reste cohérente jusqu’à son contrôle, sa présentation, son métré et sa publication.

L’évolution 05/06 ajoute deux preuves : une analyse de site reproductible depuis GeoData sans passage obligatoire par Sandbox, et une analyse économique dont chaque montant remonte à une quantité ou une hypothèse identifiée. Ces deux modules enrichissent les décisions de conception puis se mettent à jour lorsque les entrées retenues changent.

Le premier travail concret est la formalisation des contrats et des pilotes, suivie des recettes architecturales et analytiques. Le rapprochement du nombre de 45 modules reste une question d’inventaire ; il ne doit conduire ni à inventer des capacités existantes ni à retarder les travaux définis pour les quatre domaines actuels et les deux modules supplémentaires.

**Définition révisée de Studio :** un ensemble de modules autonomes pour explorer, analyser un site, évaluer des scénarios économiques, concevoir, coordonner et livrer un projet, en utilisant des sources identifiées, des résultats versionnés et des échanges choisis par l’utilisateur.

## Sources et traçabilité

### Pièces utilisateur

- **D1 — Évaluation générale.docx.** Document principal fourni dans cette conversation, sections 1–5 et 8–9 pour les exigences ; sections 6–7 pour les références de comparaison. Il couvre le module « Dessin et modélisation ».
- **D2 — Capture de la Console Studio.** Cinq cartes visibles, numérotées 00–04.
- **D3 — Réponse 1et 2(1).docx.** Pièce précédente, conservée comme contexte complémentaire. D1 reprend sa première section ; les autres développements ne sont pas attribués à D1.
- **D4 — Précisions de la conversation.** Demande de liaison GeoData → Sandbox, puis proposition de 05 « Analyses de sites de projets » et 06 « Analyses économiques » avec alimentation depuis GeoData. Les éléments de cette version décrits comme cibles constituent la réponse à ces précisions.

### Dépôt Fadi

Tous les liens G ci-dessous sont figés sur le commit audité. Les éléments « existants » du document désignent du code lu, sauf précision ; ils ne constituent pas une déclaration de recette globale.

- [G1 — Définitions des quatre domaines][G1]
- [G2 — Cartes de la Console][G2]
- [G3 — StudioShell et espace partagé][G3]
- [G4 — Registre des outils][G4]
- [G5 — Manifeste des outils][G5]
- [G6 — Règles du dépôt][G6]
- [G7 — Architecture générale][G7]
- [G8 — Affectation des fonctions et outils][G8]
- [G9 — Commandes Studio et contrôles de révision][G9]
- [G10 — Publication et manifeste figé][G10]
- [G11 — Conclusions des contrôles][G11]
- [G12 — Jeux d’exigences][G12]
- [G13 — Échanges BCF et limites déclarées][G13]
- [G14 — Lecteur 3D commun][G14]
- [G15 — Pool Studio consommant le calcul commun][G15]
- [G16 — Empreinte de session][G16]
- [G17 — Spécification Geo Spatial Diagram Engine][G17]
- [G18 — Contrat de diagramme de zone][G18]
- [G19 — Transfert de Console vers une nouvelle étude][G19]
- [G20 — Matrice des échanges][G20]
- [G21 — Revalidation des droits des exports terrain][G21]
- [G22 — Frontières des modules][G22]
- [G23 — VariantWorkspace et mode autonome][G23]
- [G24 — Lecteur d’emplacements GeoData de Sandbox][G24]
- [G25 — Client terrain GeoData de Sandbox][G25]
- [G26 — Modèle de terrain et métadonnées de source][G26]
- [G27 — Menu Sites partagé][G27]
- [G28 — Frontières et clients autorisés de Sandbox][G28]

### Références techniques externes

- [N1 — BIMForum, Level of Development Specification 2025, Part I][N1] : définition du LOD 300 et distinction avec les interfaces de coordination.
- [N2 — buildingSMART, Industry Foundation Classes][N2] : schéma et périmètres d’échange IFC.
- [N3 — buildingSMART, Information Delivery Specification][N3] : exigences d’information contrôlables ; limites géométriques.
- [N4 — buildingSMART, BIM Collaboration Format][N4] : échanges d’observations et contexte de coordination.
- [N5 — UK BIM Framework, Guidance Part C][N5] : environnement commun de données, processus et métadonnées. Le fichier consulté, malgré son nom d’URL, affiche « Edition 1 — September 2020 » dans son contenu.
- [N6 — ISO 7817-1:2024, présentation officielle][N6] : concepts et principes du niveau de besoin d’information. La référence porte sur la présentation publique, sans prétendre reproduire le texte intégral de la norme.

[G1]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/studio/domaines/definitions.ts
[G2]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/studio/console/cartes.ts
[G3]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/studio/StudioShell.tsx
[G4]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/atelier-model/src/studio/registry.ts
[G5]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/atelier-model/src/studio/manifeste-outils.ts
[G6]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/AGENTS.md
[G7]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/architecture.md
[G8]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/studio/domaines/domaines.ts
[G9]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/api/src/lib/studio-commands.ts
[G10]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/api/src/lib/studio-publications.ts
[G11]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/atelier-model/src/studio/conclusions-controle.ts
[G12]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/atelier-model/src/studio/exigences/exigences.ts
[G13]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/atelier-model/src/studio/echanges/bcf-observations.ts
[G14]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/lib/moteur-3d/lecteur.ts
[G15]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/studio/taches/pool-studio.ts
[G16]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/lib/calcul/empreinte.ts
[G17]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/workstreams/moteur-3d/GEOSPATIAL-DIAGRAM-ENGINE.md
[G18]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/diagramme-zone.ts
[G19]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/studio/console/transfert.ts
[G20]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/atelier-model/src/studio/echanges/matrice-echanges.ts
[G21]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/api/src/routes/geodata/terrain.ts
[G22]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/scripts/frontieres.json
[G23]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/studio/VariantWorkspace.tsx
[G24]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/sandbox/planche/emplacements-geodata.ts
[G25]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/sandbox/planche/terrain-geodata.ts
[G26]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/sandbox-planche-model/src/terrain-site.ts
[G27]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/lib/sites/menu-sites.tsx
[G28]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/sandbox/independance.test.ts
[N1]: https://bimforum.org/wp-content/uploads/2026/01/LOD-Spec-2025-Part-I-Official.pdf
[N2]: https://www.buildingsmart.org/standards/bsi-standards/industry-foundation-classes/
[N3]: https://www.buildingsmart.org/standards/bsi-standards/information-delivery-specification-ids/
[N4]: https://www.buildingsmart.org/standards/bsi-standards/bim-collaboration-format/
[N5]: https://www.ukbimframework.org/wp-content/uploads/2021/02/Guidance-Part-C_Facilitating-the-common-data-environment-workflow-and-technical-solutions_Edition-2.pdf
[N6]: https://www.iso.org/standard/82914.html


