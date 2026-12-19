# Fadi Concept — Analyse économique

**Document lié :** [Concept Studio consolidé V3](Fadi-Concept-Studio-V3.md).

**Module Studio :** 06 — Analyses économiques.  
**Version :** 1.0 — 7 décembre 2026, heure de Suisse.  
**Statut :** proposition fonctionnelle et architecturale à intégrer au concept Studio consolidé.  
**Objet :** définir un module économique autonome, aussi précisément cadré que l’analyse de site 05.  
**Portée :** ce document spécifie une cible et ses critères de recette. Il ne constitue ni un bilan d’implémentation, ni une estimation d’un projet réel. Aucun prix, taux, rendement, observation de marché ou résultat de recette n’est inventé.

## 1. Mission et principes

Le module 06 transforme des données territoriales, un programme, des quantités et des hypothèses économiques en résultats explicables et comparables. Il doit permettre de comprendre une situation, de préparer plusieurs scénarios, d’évaluer leurs conséquences et de retrouver les éléments qui soutiennent une décision.

Son périmètre couvre le diagnostic territorial et économique, la lecture de la demande, le positionnement d’un programme, les estimations, la programmation des dépenses et recettes, ainsi que la comparaison des variantes. Chaque famille de calcul conserve ses données requises, sa méthode et ses limites. Un indicateur démographique peut éclairer une hypothèse de demande ; il ne devient pas automatiquement une prévision de ventes.

L’organisation générale reste **GeoData → Studio → Parcours**. GeoData acquiert, qualifie et prépare les sources. Studio produit les études. Parcours reçoit les résultats retenus et organise les décisions du projet. Les analyses économiques ne créent pas une nouvelle base concurrente de sources territoriales ou de prix.

06 est un seul module métier. Les familles d’analyse, onglets et outils internes présentés ici ne sont pas des modules supplémentaires. Le nombre annoncé de 45 modules à l’échelle de Studio doit être rapproché de son inventaire nominatif ; ce document ne le reconstitue pas artificiellement.

L’utilisateur peut ouvrir 06 directement avec un programme ou un métré admissible. Un site géolocalisé, un projet Fadi, une session Sandbox et une étude 05 ne sont requis que lorsque le traitement choisi en dépend. Les données manquantes sont expliquées au niveau de l’analyse concernée.

## 2. Responsabilités et échanges

| Composant | Responsabilité | Échange avec 06 |
|---|---|---|
| GeoData | Sources géographiques et territoriales qualifiées | Références versionnées, couverture, périodes et droits |
| 00 — Sandbox | Géométries et scénarios expérimentaux | Surfaces ou volumes préliminaires, avec leur méthode et leur statut |
| 01 — Dessin et modélisation | Programme développé, bâtiment et variantes | Révisions de conception et quantités disponibles identifiées |
| 02 — BIM et coordination | Exigences, fédération et contrôles de cohérence | Observations et qualification utiles au périmètre évalué |
| 03 — Visualisation | Scènes et présentations | Résultats économiques identifiés à représenter |
| 04 — Documentation et métrés | Métrés constructifs, dossiers et publications | Quantités sources vers 06 ; estimations et notes économiques vers 04 |
| 05 — Analyses de sites | Diagnostics et conséquences physiques des scénarios | Indicateurs à valoriser selon une règle économique explicite |
| 06 — Analyses économiques | Hypothèses, affectations économiques et résultats | Études et comparaisons versionnées |
| Parcours | Décisions et portfolio du projet | Références aux résultats validés pour un usage déterminé |

Une correction de quantité constructive rejoint son producteur. 06 peut conserver un ajustement propre au scénario, mais cet ajustement apparaît séparément avec sa justification. Une modification de prix ne modifie ni le bâtiment ni le terrain. Un volume de terrassement calculé par 05 reste attribué à 05 lorsque 06 le valorise et que 04 le publie.

L’indépendance des modules n’interdit pas les services communs : sélection des sources, droits, études, calcul, classification, observations et publication peuvent être mutualisés. Elle exige que les échanges passent par des contrats publics et que 06 n’accède pas à l’état privé des interfaces voisines.

## 3. Objets métier du module

L’**étude économique** identifie une question, un responsable, un périmètre, des conventions et les scénarios comparés. Elle peut être autonome ou rattachée explicitement à un projet.

Le **scénario** rassemble une définition de programme, des entrées et des hypothèses cohérentes. Il possède une identité stable et des révisions. Une variante architecturale, une implantation Sandbox et un scénario économique peuvent être reliés sans être confondus.

L’**hypothèse** décrit une valeur ou une règle retenue, son auteur, sa justification, son unité, sa période d’application et, lorsqu’elle existe, sa source. Elle reste distincte d’une observation ou d’une exigence. Une fourchette est accompagnée de son sens : valeurs exploratoires, incertitude de mesure ou distribution statistique effectivement justifiée.

Le **poste économique** décrit son périmètre, sa quantité, son mode de valorisation, son calendrier et ses éventuelles relations de couverture avec d’autres postes. Il peut relever d’un investissement initial, d’une dépense d’exploitation, d’une recette ou d’un ajustement déclaré.

Le **résultat** identifie les entrées exactes, la méthode et son exécution. Il conserve des valeurs, ventilations, avertissements et explications. Une **représentation** choisit ensuite comment montrer ce résultat : tableau, carte, graphique ou séquence de présentation.

## 4. Entrées et qualification des données

### 4.1 Sources admissibles

| Entrée | Origines possibles | Informations minimales |
|---|---|---|
| Périmètres territoriaux | GeoData ou import qualifié | Identité, géométrie, référentiel, version et dates pertinentes |
| Population, ménages et indicateurs territoriaux | GeoData et sources statistiques retenues | Définition, population couverte, période, unité et niveau géographique |
| Offre, prix et observations de marché | Sources autorisées, enquêtes ou imports | Nature de l’observation, date, segment, unité, couverture et provenance |
| Programme et surfaces | Saisie, 00, 01 ou document externe | Définition de surface, révision et niveau de précision |
| Métrés | 04 ou producteur externe identifié | Quantité, unité, règle, exclusions et objets concernés lorsque disponibles |
| Résultats de site | 05 | Indicateur, méthode, scénario, version et limites |
| Coûts unitaires et ratios | Référentiels, devis ou saisies sourcées | Devise, date de valeur, unité et prestations couvertes |
| Dépenses, recettes et calendrier | Hypothèses ou sources adaptées | Échéances, périodicité, conventions et statut prévisionnel |

Pour les statistiques marocaines concernées, la priorité donnée au HCP par le propriétaire de Fadi est conservée comme règle de sélection des sources. Elle ne dispense pas de vérifier la période, la définition de l’indicateur, la couverture et l’adéquation à la question. Une source prioritaire qui ne couvre pas le besoin doit être signalée ; une source complémentaire garde sa propre identité.

### 4.2 Compatibilité géographique et temporelle

Le module doit distinguer la zone du projet, la zone de chalandise étudiée et l’unité statistique disponible. Une valeur communale ne devient pas une observation de parcelle par simple rattachement spatial. Un découpage administratif révisé exige une correspondance documentée avant de comparer des séries.

Les agrégations portent leur méthode. Des effectifs peuvent être additionnés lorsque les populations sont disjointes et les définitions compatibles. Une moyenne ou un pourcentage exige son dénominateur et une pondération appropriée ; la moyenne simple de pourcentages territoriaux ne doit pas être choisie implicitement. Les interpolations, répartitions par surface ou projections temporelles sont affichées comme transformations, avec leurs hypothèses.

Les séries distinguent période d’observation, date de publication et date d’import. Une annonce, une transaction, un devis et une estimation constituent des observations de nature différente. Le module expose les écarts de couverture, les doublons identifiés et les exclusions au lieu de présenter leur mélange comme un marché homogène.

### 4.3 Valeurs absentes et qualité

Chaque entrée distingue **valeur observée**, **hypothèse**, **valeur calculée**, **manquante**, **non applicable** et **non accessible**. Zéro est une valeur explicite ; il ne remplace aucun de ces états.

La qualification comporte des dimensions séparées : nature de la donnée, échelle, méthode, résolution, incertitude connue, couverture, fraîcheur et droits. Un score synthétique éventuel ne remplace pas ces dimensions. Les contrôles de suffisance sont définis par méthode : un diagnostic territorial exploratoire et une estimation détaillée n’exigent pas le même jeu de données.

## 5. Catalogue fonctionnel proposé

Les familles suivantes définissent le périmètre cible de 06. Leur disponibilité sera déclarée individuellement ; ce tableau ne prétend pas décrire des fonctions déjà opérationnelles.

| Famille | Données requises | Production | Limite à expliciter |
|---|---|---|---|
| Diagnostic territorial | Territoires, périodes et indicateurs compatibles | Profil économique comparatif | Couverture et échelle des statistiques |
| Démographie et ménages | Effectifs, structures et définitions | Segments et évolutions observées | Observation distincte d’une prévision |
| Activités et emploi | Indicateurs économiques adaptés | Profil d’activité et facteurs de contexte | Absence de causalité automatique avec les prix |
| Offre et concurrence | Inventaire daté et segmenté | Typologies, disponibilité et positionnement | Échantillon, doublons et périmètre |
| Prix et références de marché | Observations qualifiées | Distributions et comparaisons | Nature des prix et représentativité |
| Demande potentielle | Segments, besoins et hypothèses explicites | Scénarios de demande | Aucune conversion automatique population → ventes |
| Programmation | Programme, usages et surfaces | Alternatives de composition du projet | Compatibilité avec les contraintes retenues |
| Estimation initiale | Surfaces ou unités de programme et ratios | Première enveloppe ventilée | Niveau de définition et prestations couvertes |
| Estimation par métrés | Quantités versionnées et prix compatibles | Estimation détaillée par postes | Exclusions, doublons et postes incomplets |
| Incidences du site | Résultats physiques de 05 et règles de valorisation | Effets économiques de l’implantation | Méthode de conversion et incertitudes |
| Dépenses d’exploitation | Usages, périodes et hypothèses de charges | Dépenses sur l’horizon choisi | Hypothèses d’usage et de renouvellement |
| Recettes prévisionnelles | Programme, prix, calendrier et hypothèses d’occupation ou de cession | Scénarios de recettes | Prévision distincte des recettes acquises |
| Phasage et trésorerie | Échéanciers cohérents des flux | Dépenses, recettes et besoin cumulé | Hypothèses de paiement et de financement |
| Comparaison de variantes | Scénarios et conventions explicites | Écarts attribués aux paramètres et postes | Bases non directement comparables signalées |
| Sensibilité et seuils | Paramètres variables, domaines et méthode | Effets des variations et seuils calculables | Plages exploratoires distinctes de probabilités |
| Synthèse argumentée | Résultats contrôlés et critères de décision | Note de choix, réserves et données à compléter | Décision humaine et usage annoncé |

Chaque famille déclare ses prérequis, sorties, règles de contrôle et preuves de qualification. Les mêmes résultats peuvent alimenter plusieurs représentations sans déclencher un nouveau calcul économique.

## 6. Conventions et méthodes de calcul

### 6.1 Conventions communes

Une étude fixe sa devise de restitution, sa date de référence, son traitement des taxes, ses unités, sa définition des surfaces et, lorsque nécessaire, son horizon et son pas temporel. Les conventions de montants courants ou de montants à une date de référence sont explicites. Toute conversion conserve valeur initiale, source, date et transformation.

L’utilisateur peut comparer des scénarios aux conventions différentes, mais l’interface doit montrer ces différences. Une vue harmonisée exige des transformations documentées et conserve les résultats d’origine. Aucun taux de conversion, coefficient d’évolution ou paramètre fiscal n’est choisi silencieusement.

### 6.2 Estimation et périmètre des postes

Pour un poste élémentaire compatible, la valorisation associe une quantité à un prix par unité. Les postes forfaitaires utilisent leur propre périmètre. Les provisions et ajustements apparaissent séparément, avec leur assiette de calcul et leur justification.

Un ratio global et un métré détaillé couvrant la même prestation ne s’additionnent pas implicitement. Le modèle doit permettre de décrire qu’un poste est inclus dans un autre, remplacé par un détail ou exclu du total. Les postes sans prix restent visibles, et le total partiel indique la couverture effectivement valorisée.

Les coûts d’investissement initial et les dépenses récurrentes sont séparés. L’acquisition foncière, les travaux, les honoraires, les équipements, les renouvellements ou d’autres catégories ne sont ajoutés que si le périmètre de l’étude les prévoit. Le libellé « coût total » doit toujours renvoyer à une liste de postes et d’exclusions.

### 6.3 Demande et programmation

Une étude de demande expose la chaîne de raisonnement : population ou activité observée, segmentation, besoins retenus, hypothèses d’accès ou de comportement, puis scénarios. Chaque passage est une règle identifiable. Une donnée démographique ne suffit pas à prouver une capacité d’achat, une préférence de produit ou un rythme d’absorption.

Le programme économique compare des répartitions d’usages et de surfaces. Les contraintes physiques issues de 05 et les caractéristiques constructives de 01 restent visibles. Une optimisation éventuelle déclare fonction objectif, contraintes, domaines des variables et méthode. Son résultat conserve le statut de scénario proposé jusqu’à examen métier.

### 6.4 Flux et indicateurs temporels

Une analyse temporelle sépare engagement, paiement, recette attendue et encaissement selon la méthode choisie. Les flux indiquent période, sens, catégorie et règle d’affectation. Une dépense déjà comprise dans un poste d’investissement ne doit pas réapparaître comme une charge additionnelle non justifiée.

Si une actualisation est demandée, son taux, sa convention de période, sa date d’origine et son périmètre sont fournis explicitement. Les méthodes avec financement distinguent les flux du projet de ceux des apporteurs de fonds. Les indicateurs dont les conditions mathématiques ne sont pas remplies restent non calculables, avec la cause ; aucune valeur artificielle ne remplit la cellule.

Le premier périmètre peut se limiter à une estimation ventilée et à des flux non actualisés. Les méthodes temporelles avancées sont livrées avec leur corpus de référence propre, sans bloquer les autres usages de 06.

### 6.5 Sensibilités et incertitudes

Une sensibilité modifie des paramètres identifiés et montre les conséquences sur les résultats. Les variations de quantité, de prix, de calendrier et de programme restent distinguées. Une simulation combinée doit expliciter les dépendances retenues entre paramètres ; elle ne suppose pas leur indépendance par défaut.

Les scénarios bas, central et haut sont des configurations définies, sans probabilité implicite. Une fourchette exploratoire n’est pas un intervalle de confiance. Une méthode probabiliste éventuelle exige des distributions justifiées, leurs dépendances, les paramètres d’exécution et une règle de reproduction. Les résultats affichent une précision cohérente avec les entrées.

## 7. Architecture des études et calcul partagé

06 réutilise les services communs de Studio pour l’identité des études, les révisions, les droits, les tâches de calcul et les publications, après vérification de leur compatibilité avec ses contrats. Les mécanismes existants ne sont pas déclarés suffisants par simple réutilisation de leur nom.

Le raccordement aux sources conserve `geodata.reference-site/1`, décrit dans l’évaluation comme un contrat de renvois, sans valeurs embarquées et excluant les imports personnels. L’extension proposée `geodata.reference-site/2` devra ajouter les périmètres et références nécessaires sans changer silencieusement le sens de la version 1. Les transferts privés exigent une décision d’autorisation côté serveur ; un champ dans le document reçu ne peut pas accorder un droit.

Les données sont obtenues par les interfaces autorisées de leur producteur. Les résultats économiques relèvent d’un contrat de résultat Studio distinct : GeoData ne devient pas le propriétaire des scénarios et calculs de 06. Les adaptateurs exposent des objets de transfert stables ; les structures internes d’un modèle de site ou d’une interface ne deviennent pas le contrat public du module.

Trois objets restent séparés :

| Objet | Contenu | Effet d’une modification |
|---|---|---|
| Définition | Question, sources, paramètres, conventions et hypothèses | Nouvelle révision ; recalcul des résultats dépendants |
| Résultat | Valeurs, ventilations, méthode, provenance et avertissements | Immuable une fois enregistré pour une exécution identifiée |
| Représentation | Colonnes, couleurs, légendes, caméra et animation | Nouvelle présentation ; aucun recalcul scientifique |

Le Compute Engine exécute des fonctions neutres. Les adaptateurs Studio préparent leurs entrées et interprètent leurs sorties. Le GDE fournit les familles de représentation pertinentes à partir de son catalogue commun ; il ne crée pas un second catalogue économique concurrent. Le 3D Engine intervient lorsque la représentation spatiale apporte une information utile.

Une clé de calcul inclut les versions d’entrées, la méthode et sa version, les paramètres, unités et conventions applicables. Le cache est séparé selon le propriétaire et la portée des données autorisées. Une clé correcte ne remplace pas un contrôle d’accès actuel. Un calcul terminé tardivement ne peut engager son résultat dans une révision d’étude plus récente.

## 8. Six onglets de travail proposés

Ces six onglets constituent une proposition d’interface commune avec 05 ; ils ne sont pas présentés comme une navigation déjà implémentée.

| Onglet | Contenu et actions | Critère de sortie |
|---|---|---|
| **Cadrer** | Question, responsable, périmètre, programme, conventions et usage attendu | Étude identifiable et méthode de départ choisie |
| **Données** | Sources, quantités, prix, périodes, hypothèses et qualité | Entrées nécessaires disponibles ou manques expliqués |
| **Analyser** | Méthodes, paramètres, lancement, résultats et explications | Résultats liés à leurs entrées exactes |
| **Comparer** | Sites ou variantes, écarts, harmonisation et sensibilités | Comparaison interprétable et différences de base visibles |
| **Présenter** | Tableaux, graphiques, cartes et scènes autorisées | Représentations cohérentes avec le résultat sélectionné |
| **Livrer** | Contrôles, synthèse, validation, exports et transmission | Livraison identifiée pour un usage explicite |

L’action **« Origine de cette valeur »** ouvre la quantité ou l’hypothèse, sa source, ses transformations et la méthode. Le changement de scénario reste visible dans tous les panneaux. Les tableaux doivent permettre de filtrer les postes incomplets et les données devenues inaccessibles.

L’ouverture d’une étude ne lance pas implicitement une acquisition de données ni un recalcul. Les actions qui chargent une source, adoptent une nouvelle version ou produisent un export annoncent leur portée. Le mode d’enregistrement est toujours visible.

## 9. Persistance, révisions et droits

Le module prévoit une session temporaire, une étude autonome enregistrée, une étude rattachée à un projet et une révision publiée. La conservation durable sans projet demande un propriétaire, des droits et un stockage définis ; elle ne doit pas être simulée par la création d’un projet fictif.

Le cycle d’étude est : cadrage, sélection des entrées, qualification, contrôle de suffisance, calcul, résultat versionné, contrôle métier, validation et publication. Une révision publiée est figée. La mise à disposition d’une nouvelle source déclenche une proposition d’actualisation ; son adoption crée une révision et invalide uniquement les résultats qui en dépendent.

Les statuts sont indépendants : couverture du périmètre, exécution du calcul, actualité, examen métier et diffusion. Un résultat peut être partiel, calculé correctement, approuvé pour un usage limité et remplacé ensuite. Une exécution réussie ne vaut pas validation des hypothèses.

Les sources privées sont transmises par références autorisées. Les règles d’accès et d’export sont vérifiées côté serveur au chargement, au calcul, à la lecture du résultat et à la génération ou remise d’un export. Une agrégation n’annule pas automatiquement les restrictions de sa source. Les résultats dérivés conservent les règles applicables à leur diffusion.

Une révocation de droits empêche les accès ou exports désormais interdits, y compris via un cache. Le système conserve une trace admissible de la provenance et de la décision d’accès. Il ne promet pas de retirer les copies déjà exportées hors de son contrôle. Le journal d’audit enregistre les changements de définition, les exécutions, les validations, les diffusions et les événements de droits utiles.

## 10. Rapport économique et transmission à Parcours

06 produit son propre rapport d’étude : question, périmètre, programme, sources, conventions, hypothèses, méthodes, résultats, comparaisons, sensibilités, limites et conclusion argumentée. Chaque tableau et graphique désigne le même résultat que celui examiné dans l’interface.

Le rapport est un livrable métier à construire, avec une composition reproductible. Il ne doit pas dépendre de la présence d’une scène 3D. Le module 04 peut ensuite intégrer ce rapport et ses données identifiées à un dossier multidisciplinaire, sans recalculer les montants.

Le transfert vers Parcours comprend l’identifiant de l’étude, sa révision publiée, les résultats sélectionnés, le manifeste des sources, les limites d’usage, la validation et les conditions d’accès. Le destinataire choisit explicitement l’étape et l’usage. La numérotation de Parcours V5 reste inchangée ; 06 Studio ne remplace pas l’étape 06 du Parcours.

Parcours conserve la référence au contenu accepté. Une étude révisée apparaît comme une nouvelle proposition, avec ses différences. Une décision antérieure reste associée à la révision effectivement examinée.

## 11. Exemple de travail sans données de marché inventées

Une étude compare deux programmes sur un même site. GeoData fournit les sources territoriales disponibles. L’utilisateur définit les segments étudiés et indique les observations de marché dont il dispose. Les manques sont conservés dans la fiche de qualification.

Le programme A privilégie un usage ; le programme B répartit autrement les surfaces. 05 fournit les conséquences physiques calculables des implantations. 06 utilise des quantités préliminaires, puis les remplace volontairement par un métré détaillé lorsque celui-ci est disponible. Les prix proviennent des sources choisies ou d’hypothèses déclarées.

La comparaison montre quelles différences proviennent du programme, des quantités, des prix et du calendrier. Si B réduit un poste de travaux mais modifie les recettes envisagées, le module présente les deux effets et leurs hypothèses. L’utilisateur peut tester un autre calendrier ou une autre référence de prix sans modifier la géométrie source.

La variante retenue est enregistrée avec sa justification et ses réserves. Une nouvelle donnée reçue ultérieurement conduit à une nouvelle révision. L’ancienne décision reste lisible dans son contexte.

## 12. Réalisation progressive

| Lot proposé | Livrable | Dépendance principale | Preuve attendue |
|---|---|---|---|
| ECO-L00 | Inventaire, périmètre et contrats | Concept Studio et sources vérifiées | Responsabilités, formats et exclusions explicites |
| ECO-L01 | Étude autonome, conventions et hypothèses | Contrats stables | Sauvegarde et réouverture sans projet fictif |
| ECO-L02 | Sources et qualification | Adaptateurs GeoData et imports autorisés | Provenance, périodes et manques restitués |
| ECO-L03 | Programme et estimation initiale | Unités, surfaces et ratios sourcés | Couverture et hypothèses visibles |
| ECO-L04 | Métrés, prix et couverture des postes | Contrats de quantités et de valorisation | Aucun double comptage silencieux |
| ECO-L05 | Diagnostic territorial et demande | Données compatibles et méthodes qualifiées | Agrégations et hypothèses explicables |
| ECO-L06 | Variantes, comparaisons et sensibilités | Résultats versionnés | Différences de conventions et dépendances visibles |
| ECO-L07 | Flux et méthodes temporelles | Calendriers et méthodes retenues | Corpus numérique de référence et conventions vérifiés |
| ECO-L08 | Rapport, publication et Parcours | Résultats contrôlés et règles de droits | Dossier figé et transmission traçable |
| ECO-L09 | Recette transversale | Lots du premier périmètre | Autonomie, concurrence, révocation et reprise vérifiées |

Les identifiants ECO-L00 à ECO-L09 sont proposés pour ce document, à rapprocher du suivi canonique avant création de tâches. Ils ne renumérotent pas les lots ASP. Les lots indépendants peuvent avancer en parallèle après validation de leurs contrats. Le premier parcours complet peut couvrir programme, estimation, comparaison et rapport ; il n’attend pas toutes les méthodes économiques ni la totalité du rendu 3D.

## 13. Critères d’acceptation

Les essais suivants sont à réaliser ; aucun n’est présenté comme exécuté pour cette rédaction.

| ID | Essai | Résultat attendu |
|---|---|---|
| ECO-A01 | Ouvrir 06 avec un programme sans site ni projet | Estimation admissible possible, sans création implicite |
| ECO-A02 | Importer un métré sans session 04 active | Quantités utilisables avec origine et limites conservées |
| ECO-A03 | Enregistrer puis rouvrir une étude autonome | Scénarios, sources, conventions et résultats retrouvés |
| ECO-A04 | Fournir un prix absent, nul et non applicable | Trois situations distinctes ; aucun remplacement implicite |
| ECO-A05 | Associer des unités incompatibles | Calcul bloqué ou conversion documentée |
| ECO-A06 | Valoriser une prestation déjà incluse dans un prix global | Chevauchement signalé et total conforme à la règle choisie |
| ECO-A07 | Modifier un prix | Nouvelle révision économique ; quantité source inchangée |
| ECO-A08 | Recevoir un nouveau métré | Actualisation proposée ; adoption explicite et recalcul ciblé |
| ECO-A09 | Comparer des devises ou traitements de taxes différents | Écarts visibles ; harmonisation sourcée ou limite de comparaison |
| ECO-A10 | Agréger des pourcentages territoriaux | Dénominateurs et pondération appropriés exigés |
| ECO-A11 | Mélanger territoires ou périodes incompatibles | Écart détecté et transformation éventuelle traçable |
| ECO-A12 | Déduire une demande d’une statistique de population | Hypothèses intermédiaires obligatoires et explicites |
| ECO-A13 | Changer couleur, colonnes ou caméra | Aucun recalcul économique ; résultat de référence inchangé |
| ECO-A14 | Faire terminer un ancien calcul après un nouveau | Aucun écrasement du résultat courant |
| ECO-A15 | Réexécuter les mêmes entrées et méthode | Résultats identiques selon la tolérance déclarée |
| ECO-A16 | Rechercher l’origine d’un montant | Quantité, prix, transformation, méthode et version accessibles |
| ECO-A17 | Révoquer l’accès à une source privée | Accès et exports concernés réévalués, cache compris |
| ECO-A18 | Publier puis modifier l’étude | Publication historique figée ; nouvelle révision distincte |
| ECO-A19 | Composer un dossier 04 puis transmettre à Parcours | Même résultat et mêmes limites, sans ressaisie ni recalcul |
| ECO-A20 | Comparer une fourchette exploratoire et une simulation probabiliste | Nature, hypothèses et portée statistique clairement distinguées |
| ECO-A21 | Changer un calendrier de paiement | Flux concernés révisés et convention temporelle conservée |
| ECO-A22 | Calculer avec un poste incomplet | Couverture partielle affichée indépendamment du succès du calcul |

## 14. Décisions à formaliser et référence documentaire

Le concept retient la séparation des responsabilités, l’autonomie, les sources versionnées, les statuts indépendants, le calcul partagé et la livraison par références. Le cadrage d’implémentation devra préciser les méthodes du premier périmètre, les sources admissibles, la politique de conservation, les conventions par projet et les rôles habilités à valider.

Cette proposition s’appuie sur l’évaluation fournie par l’utilisateur et sur la V2 du concept Studio déjà rédigée. Les contrats et fonctions décrits comme cibles ne deviennent pas des capacités existantes par leur présence dans ce document. Toute référence à une disponibilité applicative devra être rattachée à un commit, à une preuve technique et à la recette correspondant à l’usage annoncé.

**Définition du module 06 :** un espace autonome pour comprendre les données économiques pertinentes, formuler des hypothèses, évaluer des programmes et comparer des scénarios, avec des résultats dont chaque valeur, transformation et limite peuvent être expliquées.
