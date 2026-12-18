# Fadi Concept — Analyse de sites de projets

**Document lié :** [Concept Studio consolidé V3](Fadi-Concept-Studio-V3.md).

**Version :** 1.0 proposée — 7 décembre 2026.  
**Module :** Studio 05 — Analyse de sites de projets.  
**Statut :** concept fonctionnel et technique ; méthodes, interfaces et recettes cibles, sans déclaration d’implémentation complète.  
**Référence examinée :** dépôt `RachEma-ux/Fadi`, commit `a4353c4026164675ae3a827faa70233b55167b15`.  
**Sources :** évaluation fournie dans la conversation, concept Studio consolidé et fichiers explicitement référencés en fin de document. Les constats de code sont distingués des propositions. Aucun test applicatif n’a été exécuté pour ce document.

## 1. Finalité du module

Studio 05 permet de comprendre un site, d’examiner les conditions qui influencent un projet et de comparer les effets de plusieurs implantations. Il transforme des sources identifiées en résultats explicables, puis en un rapport d’analyse utilisable pour décider et poursuivre la conception.

Trois situations doivent être couvertes : examiner un terrain avant de définir un bâtiment ; comparer plusieurs terrains pour un programme donné ; réévaluer une implantation ou une maquette après une modification. Le travail peut rester autonome ou être rattaché volontairement à un projet Fadi.

Le module possède deux productions principales : **une étude de site versionnée**, avec ses entrées et calculs, et **un rapport analytique structuré**, avec ses preuves et limites. Le rapport est un livrable métier à part entière. Une composition graphique ou une capture d’écran ne le remplace pas.

La correspondance « une étape, un module indépendant » concerne la responsabilité du travail. Les seize familles d’étude proposées ci-dessous sont des capacités internes de 05, et les six onglets sont son organisation d’interface. Ils ne constituent pas de nouveaux modules à ajouter au décompte de Studio.

## 2. Place dans Fadi et responsabilités

L’organisation conserve **GeoData → Studio → Parcours**. GeoData acquiert, qualifie et prépare les données ; Studio conduit les études et les comparaisons ; Parcours compose le dossier du projet à partir des résultats retenus. Les 21 étapes de Parcours V5 gardent leurs numéros et libellés.

| Composant | Responsabilité dans ce concept |
|---|---|
| GeoData | Sources, objets et couches, versions, qualification, droits et préparation des données |
| 00 — Sandbox | Géométries et scénarios exploratoires, transmis volontairement |
| 01 — Dessin et modélisation | Objets architecturaux et variantes de conception |
| 02 — BIM et coordination | Exigences, fédérations, contrôles et observations de coordination |
| 05 — Analyses de sites | Définition des études, méthodes, hypothèses, résultats, comparaisons et rapport |
| 06 — Analyses économiques | Traduction économique des résultats utiles, avec ses données et hypothèses propres |
| 03 et 04 | Présentation des résultats, composition documentaire, métrés constructifs et livraison transversale |
| Parcours | Réception de résultats validés, décision de rattachement et portfolio |

05 dispose de son propre espace métier, accessible depuis la Console. Il peut analyser une zone GeoData sans ouvrir Sandbox ou la planche de dessin. Une implantation n’est exigée que par une méthode qui en a besoin. Les règles de navigation actuelles et leurs extensions devront respecter cette autonomie ; un simple paramètre supplémentaire du poste de dessin ne suffirait pas.

L’utilisateur doit pouvoir enregistrer une étude sans créer de projet fictif. Le mode autonome durable est une capacité à définir avec son propriétaire, ses droits et sa conservation. Le mode temporaire, l’étude autonome enregistrée, l’étude rattachée et la révision publiée ont des politiques distinctes.

## 3. Parcours d’utilisation

**Étudier directement un site.** L’utilisateur choisit une zone ou une parcelle, sélectionne ses sources GeoData et lit leur couverture. Le module propose les analyses compatibles avec les entrées disponibles. Il conserve les paramètres et explique les opérations bloquées.

**Évaluer une implantation exploratoire.** Un scénario de 00 apporte une géométrie, un repère, une révision et un statut expérimental. 05 examine ses incidences sans convertir automatiquement ses volumes en objets BIM ni modifier l’original.

**Réévaluer une conception.** Une révision issue de 01 apporte les bâtiments et éléments pertinents. L’analyse indique quels résultats sont nouveaux, reconduits ou à recalculer. Les corrections demandées rejoignent le propriétaire du modèle.

**Comparer plusieurs sites.** Une étude définit des critères communs et les différences intentionnelles entre sites. Les sources et méthodes restent identifiables. Une différence de couverture ou de résolution apparaît avec le résultat ; elle ne disparaît pas dans un classement global.

## 4. Entrées, provenance et contrats

Le contrat existant `geodata.reference-site/1` est ponctuel et contient six rubriques : unités, indicateurs, services, prix, grilles et terrain. Il transmet des références, versions, méthodes et métadonnées ; aucune valeur d’indicateur, de prix ou d’altitude n’y figure. Les exclusions privées ou insuffisamment qualifiées sont motivées [S1].

La proposition `geodata.reference-site/2` ajoute les références de polygones et multipérimètres, les rôles des emprises, les couches sélectionnées, les référentiels et la qualification utile. Le format `/1` reste inchangé et bénéficie d’un adaptateur compatible. Une conversion incapable de préserver une information doit l’annoncer.

Le contrat GeoData conserve sa fonction de référence aux sources. Les résultats de Studio appartiennent à un contrat analytique distinct, rattaché à une définition d’étude. GeoData ne devient ni l’orchestrateur ni le registre des décisions de 05.

Chaque entrée précise sa version, son artefact, sa date pertinente, sa couverture, ses unités, son CRS et, lorsque nécessaire, sa référence verticale. Les transformations vers le repère local conservent leur méthode et leur version. Le périmètre juridique de la parcelle, l’emprise d’étude, le contexte retenu et une zone de comparaison peuvent être différents ; chacun possède une identité et un rôle.

Les structures existantes `SiteParcel`, `SiteGeographic`, `SiteContext`, `SiteObservations`, `SiteElevation` et `SiteOption` sont des bases de réutilisation [S2]. Un DTO stable extrait leurs données utiles, sans exposer une fonction interne de conversion ou les particularités du prototype. Une surface cadastrale déclarée et une aire calculée restent deux valeurs distinctes avec leur origine.

## 5. Données privées et droits

L’ACL de l’étude détermine les personnes autorisées à agir dans cet espace. Les droits des sources déterminent les usages autorisés pour les données. Les contrôles serveur doivent vérifier les deux, séparément pour consultation, calcul, stockage d’un dérivé, partage, téléchargement et export.

Le modèle actuel distingue déjà ces usages et refuse un usage dont le droit reste inconnu [S3]. Consommer une donnée personnelle dans une étude du même espace n’équivaut pas à la partager. La liaison privée doit être explicite et enregistrer le destinataire, l’usage demandé, les références et la décision serveur.

Une empreinte prouve l’intégrité du contenu comparé, sans accorder un accès. Les décisions historiques de droits accompagnent la provenance, tandis que la restitution et l’export sont contrôlés avec les droits courants. Les dérivés ne deviennent pas partageables automatiquement parce qu’ils sont agrégés.

Une révocation bloque les nouveaux accès concernés, y compris par cache ou téléchargement préparé. Le journal conserve les événements selon la politique autorisée. Une exportation déjà remise ne peut pas être rappelée techniquement : aucune fonction ne doit le laisser croire.

## 6. Les trois objets de l’étude

| Objet | Contenu | Effet d’une modification |
|---|---|---|
| **Définition** | Question, périmètres, références d’entrée, méthode, paramètres, hypothèses et scénario | Nouvelle révision et réévaluation des résultats dépendants |
| **Résultat** | Valeurs, unités, géométries dérivées, méthode exécutée, qualité, incertitudes et provenance | Nouveau résultat identifié ; ancien résultat conservé selon les règles de conservation |
| **Représentation** | Référence au résultat, caméra, styles, légende, annotations, narration et éclaté | Nouvelle présentation ; aucune modification des valeurs scientifiques |

La distinction s’applique aux coupes et filtres : déplacer un plan de coupe uniquement visuel modifie la représentation ; demander une nouvelle coupe mesurée modifie la définition de cette analyse. Masquer une couche ne supprime pas ses objets du calcul déjà établi.

Le cycle cible comprend cadrage, sélection et qualification des entrées, vérification de suffisance, calcul, résultat versionné, contrôle métier, publication et nouvelle révision éventuelle. Une révision publiée reste figée. L’étude de travail peut continuer en parallèle, avec une nouvelle définition.

Les statuts restent orthogonaux : admissibilité des entrées, exécution, couverture, actualité, contrôle métier, diffusion et disponibilité des droits. Un résultat peut être partiel et à recalculer. Une source devenue inaccessible n’est pas nécessairement scientifiquement fausse ; le problème d’accès doit être identifié séparément.

## 7. Catalogue proposé de seize familles d’études

Ce catalogue est une proposition V3 destinée à préciser le périmètre évoqué dans l’évaluation. Les intitulés ci-dessous ne sont pas présentés comme un inventaire historique retrouvé ni comme des fonctions déjà livrées.

| N° | Famille proposée | Entrées principales | Production attendue |
|---|---|---|---|
| 01 | Référencement et qualité | Périmètres, sources, dates et couverture | Fiche du site, provenance et lacunes |
| 02 | Parcellaire et géoréférencement | Contours, bornes et repères déclarés | Géométrie qualifiée et transformations |
| 03 | Relief, terrain et coupes | Terrain, référence verticale et pas d’échantillonnage | Altitudes, pentes et coupes documentées |
| 04 | Morphologie bâtie | Emprises, hauteurs et révisions du bâti | Plein/vide, formes et rapports spatiaux |
| 05 | Occupation, usages et paysage | Couches d’usage, végétation et observations | Répartition qualifiée et contexte paysager |
| 06 | Ratios spatiaux | Géométries, classifications et définitions applicables | Ratios, couverture et contrôles de cohérence |
| 07 | Mobilité et accessibilité | Voirie, modes, réseau et contraintes de parcours | Proximités, itinéraires ou isochrones selon méthode |
| 08 | Équipements et services | Objets, catégories, périodes et accessibilité | Offre documentée et relations au site |
| 09 | Trajectoires solaires | Lieu, date, heure, fuseau et nord | Positions et diagrammes astronomiques |
| 10 | Ombres et exposition géométrique | Trajectoires, obstacles, récepteurs et pas temporel | Masques, visibilité et durées potentielles |
| 11 | Champs environnementaux | Champs qualifiés, méthode, période et résolution | Résultats adaptés à l’échelle et limites d’usage |
| 12 | Eau et risques naturels | Sources hydrologiques, relief et documents qualifiés | Indicateurs et alertes dans le périmètre des méthodes |
| 13 | Réglementation et contraintes | Documents applicables, clauses et géométries | Contraintes sourcées, hypothèses et points à vérifier |
| 14 | Implantation et Harmonie | Programme, scénario, contexte et critères déclarés | Orientations argumentées et compromis |
| 15 | Scénarios et comparaison | Résultats comparables, critères et pondérations | Écarts expliqués et synthèse multicritère |
| 16 | Synthèse et rapport | Résultats contrôlés, preuves et observations | Rapport analytique et livrables versionnés |

La famille mobilité doit distinguer distance directe, distance sur réseau et durée estimée. Une couche de risque n’est pas une simulation hydrologique. Un croisement réglementaire conserve le document et la clause utilisés ; il ne transforme pas une interprétation de carte en autorisation administrative.

Les capacités disponibles dépendent des données et méthodes qualifiées. Une famille sans entrée suffisante reste visible avec son besoin de données et son motif d’indisponibilité. L’absence d’un résultat ne devient ni un zéro ni une conclusion favorable.

## 8. Six onglets pour un espace cohérent

| Onglet proposé | Travail de l’utilisateur | Résultat de l’action |
|---|---|---|
| **Cadrer** | Définir la question, les périmètres, les usages et le scénario | Définition d’étude explicite |
| **Données** | Choisir les sources et versions, examiner la qualité et les droits | Entrées sélectionnées et suffisance expliquée |
| **Analyser** | Choisir la famille, régler les paramètres, lancer et examiner | Résultats et contrôles propres à la méthode |
| **Comparer** | Aligner les conventions, choisir les critères et lire les écarts | Comparaison traçable |
| **Présenter** | Composer cartes, diagrammes, vues et récit | Représentation réutilisable et réversible |
| **Livrer** | Examiner le rapport, contrôler, publier et transmettre | Révision figée et remise identifiée |

Ces onglets restent accessibles selon le besoin. Ils ne forment pas six étapes obligatoires à parcourir à chaque ouverture. Le titre de l’étude, sa révision, le scénario, l’état d’enregistrement et les alertes de sources restent visibles dans un cadre commun.

Un accès « Origine de cette valeur » doit relier un chiffre à sa méthode, ses entrées et ses paramètres. L’interface utilise des termes métier ; les noms techniques de contrats et de travailleurs restent dans les diagnostics.

## 9. Ratios spatiaux et géométrie de référence

Chaque ratio est défini dans un registre versionné : nom, usage, numérateur, dénominateur, catégories incluses et exclues, unités, méthode, règle d’arrondi, source documentaire, clause, territoire et période d’application. Les dénominations CES, COS ou FAR ne suffisent pas à déterminer une formule universelle.

La définition précise notamment si le dénominateur utilise une surface déclarée, une aire calculée ou un périmètre particulier. Les écarts entre ces bases sont affichés. Un dénominateur absent ou nul empêche le calcul. Les surfaces sont mesurées dans un référentiel et selon une méthode adaptés, avec conversion explicite depuis les coordonnées géographiques.

Les recouvrements sont traités avant agrégation : union, déduplication ou règle de priorité selon la définition retenue. Une couche de bâti et une couche d’imperméabilisation peuvent se recouvrir intentionnellement ; leurs catégories ne deviennent une partition que si le modèle le prévoit. Les couches indépendantes ne doivent pas être forcées à totaliser cent pour cent.

Le résultat porte la surface effectivement couverte, les portions non classées, les géométries refusées, les tolérances et la version de classification. Une aire inconnue reste une lacune. Le diagramme montre ce défaut de couverture au lieu de redistribuer artificiellement l’ensemble des surfaces entre les seules catégories connues.

Un premier cas synthétique peut vérifier ces règles avec trous, recouvrements et zones non classées. Il ne devient pas un référentiel réglementaire. Toute capacité théorique déduite d’un ratio reste liée à ses hypothèses et aux autres conditions non évaluées.

## 10. Quatre périmètres pour l’étude solaire

Les sources actuelles contiennent déjà des fonctions de dates, positions, diagrammes, masques et courses solaires [S4], [S5]. Elles constituent des capacités à caractériser et mutualiser, sans réécriture automatique.

| Périmètre | Objet du calcul | Données complémentaires nécessaires |
|---|---|---|
| Trajectoire astronomique | Direction, hauteur et azimut du soleil | Localisation, date, heure, nord et convention temporelle |
| Masques et ombres | Visibilité géométrique et occultations | Obstacles, révisions, récepteurs et tolérances |
| Durée d’exposition géométrique | Intégration de la visibilité sur une période | Pas temporel, période, surfaces ou points étudiés |
| Rayonnement énergétique | Quantités énergétiques suivant une méthode qualifiée | Données météorologiques et physiques requises par cette méthode |

Une durée potentielle géométrique ne représente pas la durée réellement observée sous les conditions météorologiques. Une animation d’ombres ne constitue pas un calcul énergétique ou thermique.

`positionSoleil()` se trouve dans `soleil-l5.ts`, dont la documentation se réfère à l’algorithme NOAA. Le même fichier contient déjà `silhouetteMasques()`, `estMasque()` et `courseSolaire()`. Leur présence ne constitue pas une validation indépendante de précision [S5].

La cible extrait ou expose les fonctions neutres par un contrat stable utilisant le Compute Engine. L’écriture dans les objets Planche, notamment `poserDiagrammeSolaire()`, reste dans son adaptateur. Studio 05 possède son adaptateur de paramètres et de résultats, puis GDE prépare les représentations utiles. Date, fuseau, décalage, révisions des obstacles et pas de calcul sont conservés pour la reproduction.

## 11. Champs environnementaux et aptitude à l’usage

Les niveaux E0–E3 existent dans le code et se déduisent de la nature et de la complétude de la preuve [S6] : E0 illustratif, E1 indicatif, E2 modélisé, E3 observé ou officiel. Ils ne sont pas choisis librement dans une liste par l’auteur d’une carte.

Leur politique de rendu est conservée : E0 présente un schéma sans valeurs, légende chiffrée ni animation ; E1 autorise valeurs et légende ; E2/E3 peuvent également permettre l’animation selon les données disponibles [S6], [S7]. Les restrictions ne sont pas levées par un style plus convaincant.

Le niveau doit être accompagné de dimensions indépendantes : nature du phénomène, échelle spatiale et temporelle, méthode, résolution, incertitude et couverture. Une observation officielle reste caractérisée par son lieu et son échelle ; elle ne décrit pas automatiquement les effets entre deux bâtiments.

Le module vérifie donc l’aptitude des entrées à la question posée. Une méthode spécialisée absente produit un état non calculable, même si la couche peut être visualisée. Une cellule ou une période sans donnée reste absente. Les primitives existantes refusent déjà extrapolation et substitution par zéro dans leur périmètre [S8].

## 12. GDE, Colorgram et présentation

GDE est une capacité transversale du 3D Engine et du Compute Engine. La spécification actuelle contient 36 familles cibles, sans les déclarer toutes livrées. Elle prévoit la réutilisation des compositions, classifications, couches, sources et du lecteur C2, sans renderer, base ou file de tâches concurrente [S9].

05 doit utiliser ce catalogue partagé avec 06. Pour chaque famille, une matrice précise les données requises, les traitements, les capacités 2D/3D, le statut et la preuve de fonctionnement. « Spécifiée », « implémentée », « vérifiée » et « acceptée » restent des états distincts.

Carte, axonométrie, coupe et éclaté présentent les mêmes objets ou résultats identifiés. L’espacement d’un éclaté modifie seulement les transformations de présentation ; les altitudes et mesures de référence restent identiques. Le repli 2D doit permettre de consulter les résultats admissibles sans attendre la disponibilité de toutes les fonctions 3D.

Colorgram doit gérer palettes, affectations sémantiques, styles, verrous et historique dans le périmètre de représentation retenu. Changer une couleur, une caméra ou un espacement entraîne **zéro nouveau calcul analytique**. Changer une règle de classement qui modifie les résultats constitue une modification d’analyse clairement annoncée.

La narration distingue le temps du phénomène et la progression du récit. C2 est réutilisé pour la présentation lorsque ses contrats sont adaptés ; aucun lecteur concurrent n’est ajouté. Retour arrière, accès direct, clavier, tactile et mouvement réduit font partie de la recette.

## 13. Comparaison et Harmonie

Une comparaison indique les conventions communes, les variables étudiées et les limites de comparabilité. Changer de site peut justifier des sources différentes ; méthodes, périodes et résolutions doivent toutefois permettre d’interpréter les écarts. Une harmonisation conserve les valeurs originales et décrit ses transformations.

Un score synthétique éventuel expose critères, pondérations et règles de normalisation. Il ne remplace pas le tableau des indicateurs ni les données manquantes. Une sensibilité aux pondérations permet d’examiner un classement fragile au lieu de lui attribuer une précision artificielle.

Harmonie est transversale aux familles : elle relie programme, contexte, usages et intentions, formule des orientations et rend leurs compromis explicites. Les options existantes de site distinguent déjà observation et hypothèse [S2]. Une recommandation Harmonie conserve ses raisons, conditions et sources ; elle ne devient pas une preuve de conformité, de confort acoustique ou de faisabilité structurelle.

## 14. Rapport analytique et échanges

Le rapport rassemble question, périmètres, sources et versions, qualification, méthodes, paramètres, résultats, comparaisons, observations, limites et synthèse argumentée. Les tableaux et figures référencent les mêmes résultats. Une valeur citée dans le texte doit pouvoir être retrouvée dans son résultat d’origine.

05 produit ce rapport dans son propre périmètre. Le module 04 peut ensuite composer un dossier plus large et appliquer les règles de livraison transversales. Les exports PNG, SVG, PDF, DXF ou 3D sont proposés uniquement selon les capacités qualifiées ; une image encapsulée ne constitue pas un export vectoriel éditable.

Les échanges vers 00/01 transmettent résultats, contraintes et demandes de modification. Vers 06, ils transmettent des indicateurs et quantités d’analyse identifiés : par exemple, un volume de terrassement conserve 05 comme producteur, tandis que 06 possède sa valorisation. Les métrés constructifs du bâtiment restent attribués à 04 ou au producteur extérieur identifié.

La remise vers Parcours référence une révision publiée validée pour un usage précis, son manifeste, les pièces, preuves et limites. Parcours contrôle la réception et l’accès ; il ne relance pas le calcul Studio. Une mise à jour propose une nouvelle pièce et conserve la décision antérieure dans son contexte.

## 15. Persistance, calcul et actualisation

Chaque étude conserve ses définitions, références d’entrée, résultats et représentations selon la politique annoncée. La restauration après fermeture doit rétablir ce qui a réellement été enregistré. Les états de synchronisation et conflits restent visibles.

Les calculs réutilisent les services communs. Une clé de résultat inclut versions et empreintes d’entrée, méthode, paramètres, unités, repères, transformation et résolution ; les styles restent hors de cette clé. Le cache est cloisonné selon la portée des données et ne dispense jamais du contrôle d’accès.

Un résultat devient courant uniquement si sa révision attendue, son empreinte d’entrée et sa tentative active correspondent encore. Une tâche ancienne terminée tardivement n’écrase pas une tâche récente. L’annulation de l’exécution est souhaitable ; le refus d’engager un résultat obsolète reste obligatoire.

Une nouvelle source disponible donne lieu à une proposition d’actualisation. Son adoption explicite crée une nouvelle définition et invalide les dépendances concernées. Les publications anciennes restent liées à leurs sources d’origine, dans les limites des droits et de la conservation.

## 16. Maquette HTML : périmètre et limites

La maquette suivante doit éprouver les contrats et usages avant le travail React/TypeScript. Elle est autonome, avec des données fictives clairement signalées, sans identifiants privés, appels de production ou copie d’une base métier.

Elle couvre les six onglets, les seize familles d’étude et les 36 familles GDE par une navigation et des états explicites. Cela ne signifie pas que seize méthodes scientifiques et 36 représentations doivent être calculées intégralement dans le prototype. Chaque entrée expose les données requises, le niveau de disponibilité et ce que la démonstration exécute ou simule.

Trois parcours détaillés suffisent à éprouver les mécanismes initiaux : ratios sur géométries synthétiques avec trous et recouvrements ; trajectoire et masques selon les capacités effectivement raccordées ; représentation d’un champ avec lacunes et règles E0–E3. Les états de qualification simulés sont marqués comme tels et ne peuvent être confondus avec des sources réelles.

Carte/axonométrie/coupe/éclaté, Colorgram, comparaison, rapport et transmissions doivent être observables. Un compteur ou journal de tâches vérifie que les styles ne déclenchent pas de calcul analytique. Les changements d’emprise, erreurs, refus de droits et résultats tardifs sont testables par des scénarios de démonstration.

La maquette peut vérifier sa propre navigation, ses calculs synthétiques, sa conservation locale déclarée et ses états. Elle ne prouve ni les ACL serveur, ni les migrations, ni la précision des méthodes réelles, ni la performance sur P.118. Ces preuves appartiennent à l’implémentation et à sa recette. Une validation de la maquette ne vaut pas acceptation générale du module.

## 17. Plan proposé : seize lots et sept jalons

Les numéros ASP et le regroupement J0–J6 sont conservés selon le plan de consolidation fourni. Les livrables détaillés ci-dessous précisent cette proposition ; ils ne constituent pas des réalisations déclarées.

| Lot | Jalon | Livrable proposé |
|---|---|---|
| ASP-L00 | J0 | Audit, cartographie et preuves de réutilisation |
| ASP-L01 | J0 | Carte Console, espace autonome et six onglets |
| ASP-L02 | J0 | Contrats versionnés, DTO et droits de transfert |
| ASP-L03 | J0 | Modèle d’étude, révisions et persistance |
| ASP-L04 | J1 | Terrain, contexte, repères et coupes |
| ASP-L05 | J1 | Registre de ratios et calculs géométriques qualifiés |
| ASP-L06 | J2 | Adaptateurs GDE, catalogue et Colorgram |
| ASP-L07 | J2 | Solaire mutualisé et méthodes explicitement séparées |
| ASP-L08 | J3 | Mobilité, accessibilité, équipements et services |
| ASP-L09 | J3 | Champs environnementaux et aptitude à l’usage |
| ASP-L10 | J3 | Réglementation, contraintes, eau et risques selon sources |
| ASP-L11 | J4 | Échanges Sandbox et variantes |
| ASP-L12 | J4 | Comparateurs de sites/scénarios et Harmonie argumentée |
| ASP-L13 | J5 | Présentation C2 et narration |
| ASP-L14 | J5 | Rapport, exports et remise vers les destinataires |
| ASP-L15 | J6 | Recette transversale et cas P.118 privé autorisé |

Après stabilisation des contrats, ratios, analyses initiales et premiers diagrammes 2D peuvent progresser sans attendre tout le moteur 3D. Les traitements spécialisés n’exigent pas que toutes les autres familles soient terminées. La priorité architecturale de Fadi et la coordination Architecture + Structure conservent leur propre feuille de route.

## 18. Critères d’acceptation

Ces essais sont à réaliser. Les contrôles de maquette et les preuves applicatives doivent être consignés séparément.

| ID | Essai | Résultat attendu |
|---|---|---|
| ASP-A01 | Ouvrir 05 depuis une zone GeoData | Aucun passage obligatoire par 00/01 ni création implicite de projet |
| ASP-A02 | Consommer `/1` après introduction de `/2` | Compatibilité conservée, original inchangé |
| ASP-A03 | Utiliser un polygone à trous ou multipérimètres | Géométrie et rôles préservés, pertes refusées explicitement |
| ASP-A04 | Introduire des unités ou CRS incompatibles | Conversion qualifiée ou refus motivé |
| ASP-A05 | Utiliser une donnée privée sans droit de partage | Consommation et partage évalués séparément |
| ASP-A06 | Révoquer un droit après publication | Accès et export concernés réévalués, cache inclus |
| ASP-A07 | Retrouver l’origine d’une valeur | Sources, versions, méthode et paramètres accessibles |
| ASP-A08 | Calculer un ratio avec dénominateur absent | Résultat indisponible, aucun zéro implicite |
| ASP-A09 | Fournir surfaces recouvrantes et non classées | Règle de traitement et couverture visibles |
| ASP-A10 | Modifier la définition réglementaire d’un ratio | Nouvelle version, résultats dépendants à recalculer |
| ASP-A11 | Changer uniquement une couleur ou caméra | Zéro nouveau calcul analytique |
| ASP-A12 | Passer éclaté de zéro au maximum puis à zéro | Retour reproductible, mesures scientifiques invariantes |
| ASP-A13 | Changer une emprise d’analyse | Invalidation des dépendances réellement concernées |
| ASP-A14 | Terminer une ancienne tâche après la tâche active | Aucun écrasement du résultat courant |
| ASP-A15 | Tester heure légale et changement de décalage | Convention temporelle et paramètres conservés |
| ASP-A16 | Présenter ombres, durée et rayonnement | Méthodes et limites distinguées, aucune conclusion énergétique implicite |
| ASP-A17 | Afficher E0 puis une preuve incomplète | Restrictions de valeur, légende et animation respectées |
| ASP-A18 | Employer une source E3 hors échelle utile | Limite d’aptitude explicitée sans qualification artificielle |
| ASP-A19 | Échantillonner hors couverture ou période | Absence visible, aucune extrapolation ou valeur fabriquée |
| ASP-A20 | Comparer deux scénarios aux bases différentes | Écarts de conventions visibles et harmonisation traçable |
| ASP-A21 | Enregistrer, fermer et rouvrir l’étude | Données et état restaurés selon la politique annoncée |
| ASP-A22 | Modifier après publication | Révision publiée intacte, nouvelle révision distincte |
| ASP-A23 | Produire le rapport et lire un chiffre de synthèse | Concordance avec le résultat source identifié |
| ASP-A24 | Transmettre un résultat à 06 puis Parcours | Provenance conservée, aucun recalcul implicite dans Parcours |
| ASP-A25 | Parcourir seize familles, six onglets et 36 diagrammes | État réel ou simulé explicite pour chaque entrée |
| ASP-A26 | Utiliser clavier, tactile et mode sans WebGL | Fonctions essentielles accessibles selon le repli annoncé |
| ASP-A27 | Jouer le cas P.118 privé | Sources autorisées, preuves isolées, aucune donnée privée publiée sans autorisation |

## Sources

[S1]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/reference-site.ts
[S2]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/domain-model/src/site.ts
[S3]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/droits.ts
[S4]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/sandbox-planche-model/src/etude-solaire.ts
[S5]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/sandbox-planche-model/src/soleil-l5.ts
[S6]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/champs-recit.ts
[S7]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/geodata/champs-ops.ts
[S8]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/analytique-environnement.ts
[S9]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/workstreams/moteur-3d/GEOSPATIAL-DIAGRAM-ENGINE.md

- [Référence GeoData actuelle][S1]
- [Modèle de site et hypothèses][S2]
- [Droits par usage][S3]
- [Étude solaire et adaptateur Planche][S4]
- [Positions, courses et masques solaires][S5]
- [Qualification et récits environnementaux][S6]
- [Rendu des champs][S7]
- [Preuve analytique et échantillonnage][S8]
- [Spécification GDE et catalogue de 36 familles][S9]
