# Fadi Concept — Analyse de Sites de Projets

**Studio 05 · Version 1.0 · 7 décembre 2026**  
**Statut :** concept fonctionnel, architecture et spécifications de recette proposés pour validation.  
**Référence :** audit GitHub `RachEma-ux/Fadi`, main `a4353c4026164675ae3a827faa70233b55167b15`.  
**Document associé :** `Fadi Concept - Analyse Economique.md` (Studio 06).  
**Périmètre :** autonome, sans modification de GeoData, Sandbox, Planche, Atelier ou Parcours en dehors de leurs interfaces publiques à faire évoluer explicitement.

## 1. Vision et finalité

Studio 05 transforme les données originales, sélectionnées et qualifiées dans GeoData, en connaissances directement exploitables pour décider de l'implantation, du programme et de la conception d'un projet. Il ne s'agit pas d'un second SIG ni d'un simple générateur de cartes : il doit permettre de comprendre **ce qui existe, ce qui contraint, ce qui est possible et ce que change une variante**.

L'objectif est la parité fonctionnelle ciblée avec les capacités d'analyse et de représentation d'ArchiMap décrites dans D2, puis leur dépassement par l'intégration native au processus immobilier Fadi : provenance, BIM, variantes, calcul reproductible, comparaison multisite et publication dans Parcours V5. La parité n'est pas déclarée acquise et ne signifie pas copier un logiciel tiers.

Trois profils métier : analyste territorial (diagnostic sans projet), architecte/urbaniste (site et implantation), maître d'ouvrage (comparaison et arbitrage). Quatre modes : session libre, étude autonome sauvegardée, étude rattachée à un projet/variante, révision publiée. Aucun projet fictif ni utilisation préalable de Sandbox n'est obligatoire.

## 2. Architecture fonctionnelle et propriété des données

```mermaid
flowchart TD
  GD[GeoData : sources, versions, droits] --> C[Contrats publics de lecture]
  C --> S00[00 Sandbox]
  C --> S05[05 Analyse de sites]
  C --> S06[06 Analyse économique]
  S00 -->|Scénario référencé| S05
  S01[01 Modèle architectural] -->|Variante référencée| S05
  S05 -->|Contraintes et opportunités| S00
  S05 -->|Indicateurs physiques versionnés| S06
  S05 --> P[Parcours V5 : portfolio]
  S05 --> S04[04 Dossier et publication]
  S05 --> S03[03 Présentation]
```

- GeoData acquiert, prépare, publie et gouverne les sources ; 05 ne possède aucun connecteur fournisseur concurrent.
- 05 possède la définition de ses études, emprises, variantes référencées, paramètres, méthodes, observations, résultats, interprétations et décisions.
- Sandbox/01 restent propriétaires de leurs géométries ; une correction proposée par 05 ne les modifie pas automatiquement.
- 06 valorise les effets économiques (terrassement, desserte, risques, capacité constructible) ; 05 ne fabrique pas de prix.
- 03 présente, 04 compose et diffuse ; 05 peut néanmoins consulter, sauvegarder et produire son propre rapport sans leur ouverture.

Le catalogue cible de la Console garde 00–04 et ajoute 05–06. Les 45 modules annoncés dans le contexte général ne sont pas un inventaire nominatif vérifié (D1 §1.1). Le numéro Studio 05 ne renumérote aucune des 21 étapes de Parcours.

## 3. Audit des entrées GeoData et stratégie d'exploitation

Voir l'annexe A pour l'inventaire des 33 familles, les 15 domaines métier, les natures et la distinction registre/disponibilité/publication. L'analyse de site nécessite plusieurs natures de données, et pas seulement une géométrie. Les priorités ci-dessous sont proposées pour 05.

| Priorité | Entrée | Capital repéré | Lacune bloquante éventuelle |
|---|---|---|---|
| P0 | Localisation, territoire, emprise | HCP, référentiels spatiaux, sites GeoData, `reference-site/1` | Version du polygone, précision et droits |
| P0 | Terrain | Copernicus, services MNT/MNS, GEDTM30 | Résolution compatible avec le besoin, datum vertical, relevé local si nécessaire |
| P0 | Parcelle | ANCFCC et relevé privé au registre | Plan/borne/servitude qualifiés, aucune opposabilité attestée par N01 |
| P1 | Occupation, bâtiments, voirie | WorldCover, OSM, pistes GHSL/Overture | Bâtiments/hauteurs et graphe de mobilité locaux à qualifier |
| P1 | Services et démographie | MTNRA/OSM, HCP RGPH 2024, WorldPop 2020 | Capacité réelle, heures d'ouverture, désagrégation validée |
| P1 | Soleil et climat | GSA, GWA 100 m, CHIRPS, pistes DGM/ERA5 | Données météorologiques horaires et obstacles adaptés à l'analyse |
| P2 | Urbanisme et risques | Taamir, ANCFCC, ABH, CEMS, GEM, etc. au registre | Documents opposables, règles locales, version et emprise |
| P2 | Sous-sol et hydrologie | SoilGrids, OSM eau, candidats géotechnique et hydrologie | Sondages, nappe, débits et études spécialisées |

En entrée, l'utilisateur choisit un site enregistré, un point/rayon, un polygone, un ensemble de parcelles ou une zone administrative. Le périmètre juridique, l'aire d'analyse et les zones d'influence sont distincts. Une parcelle commerciale, un secteur statistique et un quartier de marché ne sont pas assimilés sans correspondance vérifiée. Chaque analyse montre les sources utilisables, leur résolution, les exclusions et les acquisitions complémentaires à demander dans GeoData. Pas de requête fournisseur depuis l'interface Studio.

## 4. Échelles, référentiels et préparation analytique

Quatre échelles : macro (région/bassin), méso (commune/quartier), micro (parcelle et voisinage), projet (implantation et bâtiment). Chaque carte et indicateur expose l'échelle pertinente, le millésime et le référentiel. Conserver WGS84/CRS source pour l'échange et utiliser une projection métrique appropriée pour distances, aires et volumes. En 3D, origine locale de précision, axe vertical explicite, nord vrai/nord projet, transformation réversible ; jamais de calcul d'aire en degrés carrés. Un datum vertical incompatible bloque le calcul altimétrique.

Préparation : contrôle des géométries, découpage par emprise, suppression des doublons selon identité source, union des classes si nécessaire, traitement du NoData, contrôle des unités, estimation de la couverture. Le prétraitement réutilisable reste GeoData ; le traitement dépendant d'un scénario ou d'une emprise d'étude relève de Compute Engine orchestré par 05. Toute correction d'une source est remontée à son propriétaire, pas faite silencieusement dans le résultat.

## 5. Catalogue fonctionnel : seize familles d'études

Le nombre de 16 annoncé dans D2 est conservé. Le découpage détaillé ci-dessous est proposé pour rendre le catalogue implémentable ; il spécialise les huit familles générales de D1 §13.1. Les entrées et méthodes sont des préconditions, pas une promesse de disponibilité.

| ID | Famille, entrées et traitements | Livrables / garde-fou |
|---|---|---|
| ASP-01 | Situation et identification : codes HCP, cartes, emprise, versions | Fiche site, plans de situation, inventaire de couverture |
| ASP-02 | Parcellaire et foncier : limites, bornes, voiries riveraines, servitudes qualifiées | Contenance, limites, accès, conflits ; distinguer cadastral/mesuré/estimé |
| ASP-03 | Relief et topographie : MNT/MNS, profils, pentes, hypsométrie | Cartes de pentes, coupes, courbes, histogrammes et lacunes |
| ASP-04 | Morphologie urbaine : empreintes, hauteurs, usages, îlots | Plein/vide, densité bâtie, volumétrie, vues ; hauteurs inconnues non inventées |
| ASP-05 | Occupation du sol et paysage : classes, espaces verts, imperméabilisation | Ratios, trames paysagères, zones sensibles ; classification et date affichées |
| ASP-06 | Mobilité et accessibilité : réseaux, modes, coûts de déplacement | Distances, isochrones, accès ; pas d'isochrone sans graphe et vitesses qualifiés |
| ASP-07 | Équipements et services : points, types, capacités si connues | Cartes, distances, densités, déficits seulement si offre et besoin qualifiés |
| ASP-08 | Soleil et ombrage : coordonnées, nord, calendrier, obstacles, terrain | Trajectoire, ombres, durée géométrique, irradiation si données/méthode adaptées |
| ASP-09 | Vent et climat : champs, résolution, hauteurs, séries horaires | Rose des vents, cartes, animation qualifiée ; pas de CFD implicite |
| ASP-10 | Eau et hydrologie : bassin, relief, réseau, pluie, études | Écoulements potentiels, zones d'alerte ; débit/inondation uniquement selon modèle validé |
| ASP-11 | Sol et géotechnique : pédologie, géologie, sondages | Carte de contraintes, investigations requises ; aucune portance calculée depuis SoilGrids |
| ASP-12 | Environnement et nuisances : air, bruit, patrimoine naturel, biodiversité | Exposition, zones sensibles, incertitudes ; valeurs absentes non imputées |
| ASP-13 | Risques naturels et technologiques : cartes et périodes de retour, documents | Superposition exposition/aléas, alertes ; exposition ≠ dommage ni probabilité assurée |
| ASP-14 | Urbanisme et constructibilité : documents applicables, règles, parcelles | Enveloppe et surfaces selon règles déclarées, réserves et règles non interprétées |
| ASP-15 | Implantation, Harmonie et incidences : variantes, accès, terrassement, orientations | Comparaison avant/après, surfaces, volumes, recommandations motivées |
| ASP-16 | Synthèse et comparaison multisite : indicateurs, critères, contraintes, pondérations | Tableau multicritère, opportunités, réserves et rapport de décision |

Chaque famille possède une fiche de capacité : identifiant, version de méthode, entrées requises/facultatives, unité, domaine de validité, qualité minimale, calculateur, visualisations permises, tolérance de recette et niveau de maturité. Une méthode non livrée reste désactivée avec motif ; un résultat illustratif ne peut pas être promu en résultat scientifique.

## 6. Interface : six onglets, workspace propre à 05

| Onglet proposé | Actions principales | État sauvegardé |
|---|---|---|
| 1. Site & Sources | choisir site, périmètres, couches/version ; voir couverture et droits | Références, emprises, contexte |
| 2. Diagnostiquer | sélectionner une des 16 familles, paramétrer, lancer/annuler | Définitions, jobs, résultats |
| 3. Représenter | carte, 3D, coupe, axonométrie, éclaté, calques, Colorgram | Caméra, style, légende, visibilité |
| 4. Scénarios | importer implantation, définir terrain projeté, variantes et comparaisons | Références géométriques, hypothèses |
| 5. Synthétiser | critères, résultats, contraintes/opportunités, observations | Comparatifs, commentaires, décisions |
| 6. Documenter & transmettre | rapport, planches, exports, C2, vers 00/01/06/04/Parcours | Manifeste, publication et droits |

Disposition : bandeau site/étude/révision/sauvegarde ; panneau gauche catalogue et paramètres ; scène native centrale ; inspecteur droit indicateurs, légendes, origine, alertes ; tiroir de comparaison. Sur mobile, panneaux repliables, commandes clavier/tactile et accès aux tableaux sans scène 3D. Le sélecteur commun de sources exploite les API GeoData, pas son composant privé ni son seed. Aucun outil d'analyse ajouté à la Planche pour remplacer le workspace 05. Une maquette HTML interactive des six onglets sera la première preuve ergonomique (à réaliser, non incluse dans ce document).

## 7. Geospatial Diagram Engine : catalogue et contrat de représentation

Les 36 familles de D2 §25 sont conservées, avec représentation 2D/3D selon disponibilité et pertinence, sans créer de renderer parallèle.

| Groupe | Familles |
|---|---|
| Territoire et urbanisme (8) | Situation, localisation, parcellaire, plein/vide, morphologie, hauteur, usage des bâtiments, occupation du sol |
| Mobilité (6) | Voirie, hiérarchie routière, transports, accessibilité, isochrones, équipements |
| Environnement (12) | Topographie, courbes de niveau, pentes, hydrographie, végétation, ensoleillement, ombres, vent, bruit, risques naturels, visibilité, confort thermique |
| Démographie et économie (5) | Population, densité, activités, prix immobiliers, demande immobilière |
| Projet (5) | Implantation, contraintes, opportunités, synthèse multicritère, superposition |

Chaque diagramme référence un résultat et sa méthode ; il ne calcule pas lui-même un indicateur différent du tableau. Les 5 familles économiques sont partagées avec 06. Les cartes choroplèthes utilisent une légende et des classes explicites ; les valeurs nulles ont une classe distincte. Les vues éclatées séparent graphiquement les couches sans déformer le référentiel analytique. Les coupes sont géoréférencées, l'exagération verticale est affichée. Colorgram conserve palettes personnelles, affectations sémantiques, verrous, historique et styles par révision ; modifier une couleur ne modifie jamais une valeur. Les fonds soumis à restriction ne sont ni exportés, ni incorporés dans les maquettes sans droit (D-GD-32 et règles GeoData à vérifier dans l'implémentation).

## 8. Indicateurs et ratios : dictionnaire minimal

| Indicateur | Définition | Contrôle |
|---|---|---|
| Surface parcellaire | Aire de l'union des polygones sélectionnés en projection métrique | Confronter contenance déclarée ; conserver les deux |
| Emprise bâtie | Aire de l'union des empreintes intersectées avec l'emprise | Éviter chevauchement et double comptage |
| CES/BCR | Emprise admissible / surface réglementaire de référence | Règle locale, exclusions et source obligatoires |
| COS/FAR | Surface de plancher admissible / surface de référence | Différencier brut, net, plancher réglementaire |
| Végétation / voirie / imperméabilisation | Aire de la classe / aire d'étude | Classes exclusives si somme à 100 %, sinon overlaps affichés |
| Densité de population | Population / km² d'unité compatible | Millésime, source et unité territoriale |
| Mixité | Distribution des surfaces/usages connus | Part inconnue affichée ; indice optionnel explicite |
| Hauteurs et pentes | Distribution pondérée selon bâtiment/surface/cellule | Seuils et résolution configurables |
| Couverture | Aire valide / aire étudiée (pour une méthode raster) | Pas de score global de disponibilité universel |
| Accessibilité | Distance réseau, temps modélisé ou distance euclidienne | Mode et méthode indiqués séparément |
| Terrassement | Intégrale de la différence terrain projeté/existant, séparant déblai/remblai | Même référentiel, limites et précision ; foisonnement hors géométrie brute |

Exemple de recette fictive : 10 ha avec classes exclusives bâti 0,4 ha, végétation 3 ha, voirie 1,5 ha, autres 5,1 ha. Ratios 4 %, 30 %, 15 %, 51 %. Si 2 ha n'ont aucune donnée, la part inconnue doit être affichée, et le dénominateur ne peut pas être modifié silencieusement. Une règle CES/COS ne doit pas déduire des droits à construire à partir du seul ratio géométrique.

## 9. Étude solaire : sous-système mutualisé

D2 §27 identifie `heuresEtude`, `planEtudeSolaire`, `diagrammeSolaire3D`, `segmentsDiagramme`, `positionSoleil`, `poserDiagrammeSolaire` dans `packages/sandbox-planche-model/src/etude-solaire.ts`. Cette lecture est héritée de D2 ; elle ne constitue pas une nouvelle exécution de tests. Extraire fonctions pures et primitives neutres dans le service commun, conserver `poserDiagrammeSolaire` comme adaptateur Planche. Ajouter adaptateur 05. Aucun changement d'interface Planche.

Entrées : latitude/longitude, altitude si méthode, date/instant UTC + fuseau IANA, orientation/nord, géométrie obstacle, périmètre et grille d'échantillonnage. Sorties indépendantes : azimut/élévation, trajectoires, intersection d'ombres, fraction d'ensoleillement géométrique, heures potentielles par point/face, irradiation si modèle météorologique adapté. Global Solar Atlas productible PV n'est pas une irradiance horaire de façade. Une étude énergétique ou de confort requiert d'autres modèles.

Contrôles : équinoxe/solstice et référentiel de comparaison indépendant, cas soleil sous horizon, passage heure d'été, scène vide, mur vertical de hauteur connue (longueur d'ombre sur plan horizontal H/tan(élévation)), changement de nord, convergence au raffinement temporel/spatial. Tolérances à fixer sur le corpus, pas après observation des résultats. Une animation d'ombre peut être un aperçu ; le rapport doit renvoyer au calcul qualifié.

## 10. Champs environnementaux, hydrologie et simulations

SU-6 fournit les contrats de champs scalaires/vectoriels, pas temporels, validation de repère, échantillonnage et preuve (`champs-recit.ts`, S16). Le niveau scientifique est déduit, non sélectionné : E0 illustratif sans valeurs ni légende chiffrée ; E1 indicatif (estimé/dérivé, preuve complète, pas d'animation) ; E2 modélisé ; E3 observé/officiel, preuves complètes. Le niveau d'un récit est celui de sa référence la plus faible ; référence périmée ou inconnue ramène à E0. Ces règles concernent les champs/récits, non un classement juridique des sources. Ajouter échelle, résolution, méthode et incertitude sans modifier E0–E3. Une mesure E3 à 100 m n'est pas une vitesse du vent au niveau piéton.

Progression : (1) import qualifié de grilles et séries ; (2) interpolation compatible avec repère et unités ; (3) résultats simplifiés explicitement modélisés ; (4) adaptateurs à des solveurs spécialisés (CFD, hydraulique, acoustique) après qualification des entrées, maillage, conditions limites et validation indépendante. Pas de prétention CFD à partir d'un champ 2D ou d'une animation. Les données de pluie annuelle ne donnent pas une crue de période de retour. Une carte de susceptibilité n'est pas une étude de fondation.

## 11. Harmonie, réglementation et scénarios

Harmonie traverse les familles ASP-04/05/06/08/14/15/16 : orientation, vues, voisinage, accès, gabarits, continuités végétales, rapport au relief. D2 identifie les structures `SiteParcel`, `SiteGeographic`, `SiteContext`, `SiteObservations`, `SiteElevation`, `SiteOption`, `siteOptions()` dans le modèle site. Réutiliser ces contrats après vérification d'usage ; ne pas assimiler une recommandation à un fait.

Une règle urbanistique porte document, édition, article, territoire, date d'effet, unité, formule, exceptions, auteur de l'interprétation. Le moteur peut produire retraits, hauteur maximale, enveloppe, emprise et surface indicative uniquement lorsque les règles sont qualifiées ; règle manquante/ambiguë = réserve. L'autorité compétente reste décisionnaire. Comparer les scénarios à référentiels et méthodes compatibles, conserver l'original, les transformations et les écarts. Les variantes 00 exploratoires et 01 qualifiées sont identifiées. 05 peut modifier des hypothèses d'étude, mais une édition du bâtiment se fait dans son module propriétaire.

## 12. Comparateur multicritère et rapport d'analyse

Deux modes : plusieurs sites pour un même programme ; plusieurs implantations sur un site. Les contraintes éliminatoires documentées sont traitées séparément des critères compensatoires. Une donnée absente n'est ni zéro ni conformité. Normalisation min/max sur bornes métier déclarées, sens favorable/défavorable, pondérations totalisant 100 %, score facultatif et couverture des critères distincte. Ne classer que les scénarios comparables selon une règle explicite ; tester la stabilité aux pondérations et montrer les critères bruts. Le rapport contient contexte, périmètre, méthodes, données/qualité, cartes, ratios, variantes, contraintes, opportunités, réserves, études complémentaires, conclusions, auteur, versions et annexes. C2 peut présenter les résultats ; 04 compose la livraison officielle.

Exports cibles : PDF/SVG/PNG (légendes et attributions), GeoJSON avec CRS d'échange déclaré, CSV avec unités et états, glTF pour scènes autorisées, JSON pour contrat, DXF/SVG de découpe laser à échelle/épaisseur et couches documentées. Pour la fabrication, contrôler unités, contours fermés, intersections, dimensions et droits ; un fichier de découpe ne garantit pas une maquette fabricable sans vérification. Aucune texture ou couche protégée ne doit être incorporée via capture.

## 13. Contrats, modèle et API cibles

Le contrat existant `geodata.reference-site/1` est un renvoi et non une copie des valeurs : point, versions, empreinte SHA-256, méthodes, paramètres, provenance et exclusions ; rubriques unités, indicateurs, services, prix, grilles, terrain. Il exclut données privées, provisoires, droits de partage/export inconnus et prix sans capacité d'export (S11). **Ne pas contourner ces exclusions.** Étendre par évolution rétrocompatible ou nouveau format versionné du même contrat pour polygones, multi-emprises et couches. Pour une utilisation privée, concevoir une référence d'accès serveur à portée limitée, non exportable par défaut, avec contrôle du propriétaire et des droits ; la version publique existante reste intacte.

Schéma illustratif, noms proposés à valider avec le contrat commun (pas des fichiers existants) :

```ts
type Study05 = {
  id: string; ownerId: string; projectId?: string; revisionId: string;
  siteRefs: string[]; areas: AreaRef[]; scenarioRefs: RevisionRef[];
  sourceRefs: QualifiedSourceRef[]; analyses: AnalysisDefinition[];
};
type AnalysisDefinition = {
  id: string; familyId: string; methodId: string; methodVersion: string;
  inputRefs: RevisionRef[]; areaId: string; parameters: Record<string, unknown>;
};
type AnalysisResult = {
  id: string; revisionId: string; definitionHash: string; inputHash: string;
  indicators: IndicatorValue[]; artifactRefs: string[]; coverage: Coverage;
  warnings: string[]; executionState: string; freshness: string; reviewState: string;
};
```

`QualifiedSourceRef` conserve sourceId/versionId/empreinte/portée/licence/référentiel/période/méthode et droits revérifiés côté serveur. `IndicatorValue` contient définition, valeur ou null, unité, périmètre, qualité, cause de null et méthode. Définition, résultat et représentation sont trois entités distinctes. API conceptuelles : créer/charger une étude autonome, réviser avec `requestId`/`baseRevisionId`, qualifier les entrées, lancer/annuler un calcul, consulter résultat, comparer, publier, transférer. Les chemins sont à stabiliser après audit du routage ; pas d'API annoncée existante.

## 14. Engines, persistance, sécurité et performance

Conserver monolithe modulaire. Modèle pur sans React ; adaptateur hôte 05 ; 3D Engine partagé pour navigation, sélection, scène, coupes, caméra ; Compute Engine pour calculs, annulation, cache, déduplication, workers ; GDE comme capacité transversale, pas une nouvelle base/queue/renderer. PostGIS pour intersections/agrégations spatiales, services terrain et GDAL existants pour rasters, calcul navigateur limité aux interactions et tâches mesurées. D1 distingue cache de session FNV-1a 32 bits d'une empreinte durable SHA-256. Clé de calcul durable = méthode/version + entrées canonisées + révisions + paramètres + repères + portée d'autorisation. Vérifier les droits à la lecture, à la restitution, à l'export ; invalidation par droit retiré. Ne jamais renvoyer un cache privé à un autre compte.

Persistance autonome : étude et révisions avec propriétaire/ACL ; projet optionnel. État visuel indépendant. Résultat stocké immuablement, jobs bornés en mémoire/temps, annulation, reprise, progression et limites. Les seuils de performance seront fixés après benchmark sur corpus terrain/bâti réaliste ; tester notamment rasters volumineux, faible mémoire mobile et concurrence sur le VPS. Une tâche ancienne terminée tardivement ne devient pas le résultat courant. Les rôles GeoData restent distincts des rôles Studio. Les changements de source disponibles sont signalés ; l'adoption explicite rend le résultat dépendant périmé. Aucun résultat publié n'est réécrit.

## 15. Cycle de vie

```mermaid
flowchart LR
  A[Brouillon] --> B[Entrées et qualification]
  B --> C{Suffisant ?}
  C -->|Non| D[Partiel ou bloqué]
  D --> B
  C -->|Oui| E[Calcul versionné]
  E --> F[Contrôle et revue]
  F -->|Correction| A
  F -->|Acceptation| G[Publication autorisée]
  G --> H[Nouvelle source ou variante]
  H -->|Adoption explicite| A
```

Statuts indépendants : exécution, couverture, actualité, revue métier, diffusion. Une publication historique demeure figée mais peut être retirée de l'accès si droits révoqués. La provenance est un graphe de révisions immuables ; les échanges aller-retour entre 05/06/01 ne créent pas de cycle sur des états mutables.

## 16. Liaisons vers Studio et Parcours V5

| Étape Parcours inchangée | Contribution 05 |
|---|---|
| 01 Parcelle/Site | Fiche parcellaire, contexte, terrain |
| 02 Réglementation | Contraintes, enveloppe indicative et pièces |
| 03 Marché/Demande | Bassin et indicateurs spatiaux transmis à 06 |
| 04 Idée/Stratégie | Comparaison, opportunités, scénarios |
| 05 PMO | Études complémentaires et responsables |
| 06 Atelier architectural | Contexte géoréférencé et contraintes |
| 07 Esquisser | Implantations et orientations |
| 08 Faisabilité | Résultats physiques et limites |
| 09 Évaluation | Comparatifs et données pour valorisation 06 |
| 10 Vérifications | Preuves, réserves, contrôles |
| 11 Go/No Go | Synthèse, contraintes non levées et résultats acceptés |
| 12–21 | Références historiques et actualisations selon les usages réels ; aucun changement de numérotation |

Paquet vers 06 : `siteStudyRef`, `scenarioRef`, surface de parcelle, emprise, enveloppe réglementaire sous réserves, surfaces par catégorie si disponibles, déblais/remblais m³ séparés, accès/réseaux/contraintes/risques, méthode, unité, incertitude, couverture et révision. 06 ne convertit en coût que par règle et prix explicites. Retour de 06 : objectifs et seuils économiques référencés ; pas de réécriture d'une géométrie 05.

## 17. Plan d'implémentation ASP — 16 lots conservés

D2 §32 fixe ASP-L00–L15 et sept jalons ; le tableau détaille les livrables proposés. Les lots d'économie peuvent avancer en parallèle sur contrats communs. Pas de blocage du programme prioritaire LOD 300 / coordination.

| Lot | Livrable | Dépendance | Réception |
|---|---|---|---|
| L00 / J0 | Audit inventaire, droits, interfaces, maquette HTML de référence | D1/D2/S1–S21 | Matrice réel/cible et décisions signées |
| L01 / J0 | Carte Console, route et hôte autonome | L00 | Ouverture directe sans projet |
| L02 / J0 | Contrat d'entrées GeoData/variantes | L00 | Point/polygone, droits, versions |
| L03 / J0 | Modèle, API et persistance autonome | L01/L02 | Fermer/rouvrir et concurrence |
| L04 / J1 | Site, terrain, profils, pentes | L02/L03 | Corpus métrique/NoData |
| L05 / J1 | Bâti, occupation et ratios | L04 | Aires, classes et doublons |
| L06 / J2 | GDE, Colorgram, coupes et éclatés | L04/L05 | Même valeur tableau/carte/rapport |
| L07 / J2 | Soleil mutualisé et ombres | L04 | Cas analytiques et référence indépendante |
| L08 / J3 | Mobilité et équipements | L02 | Graphe qualifié ou limite explicite |
| L09 / J3 | Champs, climat, eau, environnement | L02/L04 | E0–E3, données manquantes |
| L10 / J3 | Réglementation, risques et sous-sol | L02/L05 | Article, limites, aucun faux conforme |
| L11 / J4 | Échanges Sandbox/01, incidences | L04/L05 | Origine et repère préservés |
| L12 / J4 | Comparateur multi-sites/variantes | L11 | Comparabilité et sensibilité critères |
| L13 / J5 | Récits, C2 et scènes | L06/L09 | Niveaux/versions conservés |
| L14 / J5 | Rapports et exports, contrat 06/04 | L12 | Manifeste, droits et reproductibilité |
| L15 / J6 | Recette privée P.118 et transversale | L00–L14 livrés dans le périmètre convenu | Contrôles et validation utilisateur |

## 18. Critères d'acceptation et pilote

| ID | Essai déterminant | Attendu |
|---|---|---|
| ASP-T01 | Ouvrir 05 sur une zone GeoData, sans 00/01 | Étude autonome, sans projet créé |
| ASP-T02 | Source documentaire sans publication/qualité | Analyse bloquée avec motif ; pas d'appel fournisseur |
| ASP-T03 | Polygone invalide ou CRS/datum incompatible | Refus ou transformation qualifiée et tracée |
| ASP-T04 | Terrain troué par NoData | Lacunes affichées, pas d'altitude zéro |
| ASP-T05 | Aires avec géométries recouvrantes | Union correcte, pas de double comptage |
| ASP-T06 | Pente d'un plan synthétique de gradient 0,1 | Pente 10 %, angle arctan(0,1) ≈ 5,71° |
| ASP-T07 | Ombre d'obstacle et changement de nord/fuseau | Résultat conforme au corpus, et géométrie cohérente |
| ASP-T08 | Champ E0 puis E1, récit avec référence périmée | Restrictions SU-6 appliquées, sans promotion scientifique |
| ASP-T09 | Route absente/fermée dans graphe | Pas d'isochrone inventée ; accessibilité recalculée si possible |
| ASP-T10 | Document réglementaire non opposable ou incomplet | Réserve explicite, pas d'autorisation déduite |
| ASP-T11 | Modifier Colorgram, caméra, éclaté | Aucun recalcul scientifique ; paramètres récupérés |
| ASP-T12 | Modifier source, emprise ou variante | Nouvelle révision, invalidation ciblée |
| ASP-T13 | Résultat ancien termine après le nouveau | Résultat courant inchangé |
| ASP-T14 | Comparer deux sites, donnée manquante | Valeur nulle, comparabilité et sensibilité visibles |
| ASP-T15 | Retrait droit ou accès d'un autre compte | Refus de restitution/cache/export non autorisé |
| ASP-T16 | Transfert 05→06, 04 et Parcours | Unités, méthodes, révisions et réserves préservées |
| ASP-T17 | Fermer puis rouvrir et relire une publication ancienne | Persistance, historique et droits conformes |
| ASP-T18 | Export terrain/coupe/maquette | Échelle, CRS, droits, unités et attribution corrects |

Pilote géométrique synthétique pour J1 : terrain plan, polygone d'aire connue, deux plateformes, un bâtiment obstacle, réseau simple, données volontairement manquantes. Pilote P.118 privé ensuite : reprendre le site et la variante autorisés ; ne pas publier de données privées. Vérifier terrain, contraintes, potentiel, implantation, ombres, accès et dossier vers 06. Les valeurs réelles ne sont pas déduites de la seule documentation fournie ; une recette physique doit disposer des sources et relevés qualifiés. Les tests listés sont à implémenter/exécuter.

## 19. Décisions et points de validation

1. Confirmer la nomenclature interne des 16 familles et les six onglets (proposés ; D2 indiquait les nombres sans inventaire détaillé des onglets).
2. Valider l'extension du contrat GeoData polygonal et le transfert privé distinct, avec maintien des exclusions actuelles.
3. Valider le dictionnaire des méthodes, les tolérances et la politique de stockage autonome ; vérifier le déploiement du registre et les sources sur les emprises pilotes.
4. Produire la maquette HTML puis réaliser les lots J0–J1 avant les simulations spécialisées. Les données officielles opposables, géotechniques, réglementaires et certaines couches de mobilité restent des dépendances, pas des fonctionnalités garanties.
5. Préserver D-GD-29, D-GD-32, les frontières des modules et les contrats communs ; éviter toute seconde infrastructure de calcul. Aucun changement GitHub n'a été effectué.

**Définition finale :** Studio 05 est le poste d'analyse spatiale, physique, environnementale et réglementaire de Fadi. Il transforme des entrées GeoData et des variantes identifiées en diagnostics comparables, géométriquement et scientifiquement qualifiés, puis transmet des preuves et résultats versionnés aux autres modules et au portfolio.

## Annexe A — Socle GeoData audité et règles impératives communes

**Audit statique du 7 décembre 2026.** Branche `main`, SHA `a4353c4026164675ae3a827faa70233b55167b15` (confirmé par GitHub). Les nombres ci-dessous concernent les fichiers versionnés, non un comptage de la base de production. L'application déployée, ses droits effectifs et les traitements n'ont pas été testés.

### A.1 Onglet Source : ce que le code expose réellement

`SourcePanel.tsx` propose trois vues : **Registre documentaire**, **Disponibilité**, **Données publiées**. La carte reste à gauche et le catalogue à droite (sous la carte sur mobile). Le registre est lu en base via l'API, avec filtres serveur domaine, famille, sous-famille, preuve, texte. Il présente le producteur, la référence, les formats, le territoire déclaré, la licence indicative, les droits par usage, la couverture, le stockage, le connecteur et les limites. Il propose un diagnostic et des plans d'acquisition ; le diagnostic n'exécute rien. D-GD-29 interdit une copie du catalogue dans le code ou dans un module consommateur. La vue publiée consulte les couches serveur accessibles ; aucune couverture n'est déduite de la seule présence au catalogue.

| Objet audité | Résultat dans le dépôt | Portée |
|---|---|---|
| Registre universel V2, daté du 05.12 | 109 références, 737 liens taxonomiques ; D 86, R 6, C 13, V 3, X 1 | Documentaire ; codes de preuve du registre, à lire avec sa légende |
| Taxonomie universelle | 7 domaines, 33 familles, 267 sous-familles | Classification de référence |
| Matrice métier | 15 domaines, 267 rattachements de sous-familles | Fichier marqué `proposition_soumise_validation` ; pas une taxonomie concurrente ni preuve de déploiement |
| Natures | N01 0, N02 47, N03 3, N04 47, N05 6, N06 4, N07 1, inconnue 1 | 109 natures principales ; N07 touche 30 références avec les natures supplémentaires |
| Référentiels logiques | 15 référentiels déclarés validés dans le fichier | Hiérarchie de pistes, non autorisation d'acquisition |
| Correspondances de disponibilité SU-4 | 63 fiches, 141 liens, 21 territoires déclarés | Fiches associées à la taxonomie ; ne signifie pas 63 couches en production |
| Registre prix, 31.10.2026 | 9 entrées : 1 active, 6 bloquées, 2 candidates | État du fichier, pas vérification de la base |
| Champs environnementaux | Contrats et calculs présents ; seed `champs.json` : 0 couche, 0 récit | Ne pas annoncer de champs opérationnels sur ce seul fondement |

### A.2 Les 33 familles : inventaire des types de données

| Domaine | Familles présentes |
|---|---|
| A — Référentiels géographiques et observation | A01 géodésie et référentiels spatiaux ; A02 adresses, toponymie, localisation ; A03 territoires et unités ; A04 imagerie et télédétection |
| B — Foncier, urbanisme et cadre bâti | B01 cadastre, propriété et foncier ; B02 urbanisme et réglementation ; B03 bâtiments et morphologie ; B04 occupation/utilisation des sols |
| C — Milieux physiques et sous-sol | C01 topographie, relief, altimétrie ; C02 géologie et géotechnique ; C03 sols et pédologie ; C04 hydrologie et eau ; C05 milieux marins, littoral, bathymétrie |
| D — Climat, environnement et risques | D01 climat, météo, rayonnement ; D02 qualité environnementale et nuisances ; D03 biodiversité et protection ; D04 végétation, forêts et espaces verts ; D05 risques et résilience |
| E — Population, société et services | E01 population et démographie ; E02 ménages, logements et habitat ; E03 conditions sociales, santé, sécurité ; E04 équipements et services ; E05 culture, patrimoine, tourisme |
| F — Économie, immobilier et production | F01 économie territoriale et finances ; F02 emploi, entreprises et activités ; F03 marchés immobiliers et fonciers ; F04 agriculture, élevage, pêche, aquaculture ; F05 ressources minérales et extraction ; F06 construction, coûts, faisabilité économique |
| G — Transport, réseaux et énergie | G01 infrastructures de transport ; G02 mobilité, circulation, accessibilité ; G03 réseaux techniques et services urbains ; G04 énergie, ressources et performance territoriale |

### A.3 Matrice métier 05/06

Légende : P = usage principal ; C = contribution contextuelle ; — = non requis dans le cas courant. Le nombre est celui des rattachements dans `matrice-metier.json` (une sous-famille peut apparaître dans plusieurs domaines ; ne pas additionner comme des types distincts). Les affectations P/C sont des propositions de ce concept, non des modifications de la matrice source.

| Domaine métier | Rattachements | 05 | 06 | Exploitation indicative |
|---|---:|:---:|:---:|---|
| M01 Territoire et cartographie | 28 | P | P | Emprises, comparaisons territoriales, référentiels |
| M02 Foncier et réglementation | 16 | P | P | Contraintes, droits à bâtir, foncier, coûts et risques |
| M03 Topographie et géotechnique | 24 | P | C | Pentes, terrassements, contraintes constructives |
| M04 Météorologie et climat | 9 | P | C | Confort, exposition, énergie et aléas |
| M05 Hydrologie et océanographie | 17 | P | C | Eau, inondation, desserte, adaptation |
| M06 Environnement et biodiversité | 34 | P | C | Sensibilité, espaces verts, coûts de mesures |
| M07 Risques naturels et technologiques | 13 | P | P | Exposition et scénarios de risque |
| M08 Population et société | 26 | C | P | Besoins, ménages, habitat, services |
| M09 Urbanisation et bâti | 28 | P | P | Morphologie, capacité, parc immobilier |
| M10 Économie et emploi | 17 | C | P | Activités, emploi, solvabilité si données admissibles |
| M11 Immobilier et construction | 29 | C | P | Prix, offre, coûts, faisabilité |
| M12 Mobilité et transport | 20 | P | P | Accessibilité et bassins de marché |
| M13 Énergie et réseaux | 20 | P | P | Desserte, potentiel, charges |
| M14 Équipements et patrimoine | 16 | P | P | Aménités, attractivité et besoins |
| M15 Agriculture et ressources naturelles | 36 | P | C/P selon programme | Sols, filières, activités et contraintes |

### A.4 Natures, preuve, accès et qualité : axes indépendants

N01 données officielles opposables (aucune référence attestée dans le fichier) ; N02 officielles sans opposabilité attestée ; N03 mesures/relevés locaux qualifiés ; N04 scientifiques/institutionnelles ; N05 collaboratives ; N06 commerciales/observations de marché ; N07 dérivées/estimations/modélisations. Une nature n'établit ni droit, ni résolution, ni qualité, ni couverture. Les codes documentaires D/R/C/V/X, les états SU-4 (`publie`, `verifie`, `declare`, `candidat`, `aucun`) et les niveaux scientifiques E0–E3 de SU-6 ne sont pas interchangeables.

Une donnée est sélectionnable pour un calcul seulement si les contrôles de version, droits, couverture, qualité et exigences méthodologiques sont satisfaits. Distinguer « publiée », « accessible par ce compte », « adaptée à cette méthode » et « exportable ». Les huit usages du modèle sont consultation, stockage, calcul, tuiles, commercial, partage, téléchargement, export. Un droit inconnu bloque l'action correspondante, comme un refus. La porte d'acquisition exige source activée, version qualifiée, couverture et qualité vérifiées ; connecteur vérifié si appel distant ; autorisation de divulgation pour une géométrie privée transmise à un fournisseur ; portée de stockage identique à la demande. Plans : budgets d'octets/requêtes et TTL si hybride. Permanent, distant et hybride sont trois modalités ; à-la-demande est un mode combinable ; commun/privé sont des portées. Une autorisation de calcul ne vaut pas autorisation de partager un résultat contenant une donnée protégée.

### A.5 Inventaire concret des données présentes dans le dépôt

| Famille de données | Fiches/fichiers effectivement repérés | Limites et prochaines vérifications |
|---|---|---|
| Administratif et statistiques | RGPH 2024 : royaume, régions, provinces, communes, préfectures-arrondissements, arrondissements, villes ; douars TSV/XLSX d'origine ; CSV/GeoJSON, concepts et tableau de bord | HCP prioritaire pour codes/agrégats ; contour et millésime distincts ; vérifier rattachement et publication ; pas de microdonnées exhaustives individuelles |
| Services publics | MTNRA 2022, 13 fiches régionales (Casablanca-Settat scindée) ; fusion OSM administrations, santé, gares documentée | Date, dédoublonnage, couverture, statut réel ; pas de capacité ou horaires déduits du seul point |
| Relief/occupation | Copernicus DEM altitude et pente, ESA WorldCover ; services MNT/MNS et terrain GEDTM30 documentés | Résolution, datum vertical, NoData ; pas de levé cadastral ou géotechnique |
| Climat/énergie | CHIRPS précipitations 2024 ; Global Solar Atlas productible PV ; Global Wind Atlas vent à 100 m | Pas de rayonnement sur façade, rafales locales, confort piéton ou simulation microclimatique déduits directement |
| Sols | SoilGrids : bdod, cec, cfvo, clay, nitrogen, ocd, phh2o, sand, silt, soc | Pédologie indicative ; pas de portance de fondation |
| Activités et infrastructures | OSM hôtels, campings, tourisme, musées, patrimoine, plages, ports, marinas, barrages, canaux, puits, réservoirs, postes/centrales électriques, éoliennes, agriculture ; OurAirports ; USGS sites minéraux | Points/objets d'inventaire ; absence d'objet ≠ absence de service ; pas de chiffre d'affaires ni d'emploi estimé automatiquement |
| Population spatialisée | WorldPop 2020 raster | Modèle et millésime distincts du RGPH 2024 ; éventuelle désagrégation modélisée signalée |
| Immobilier | FeenWay Casablanca 30.10.2026 CSV/GeoJSON/indicateurs ; fichier provisoire de quartiers distinct | Agrégat de prix demandés, non transactions ; quartiers commerciaux sans limites publiées dans la fiche qualifiée ; ne jamais utiliser la couche provisoire comme référence validée |
| Sources à qualifier | Cadastre ANCFCC, Taamir, HCP CEE/BDS/projections, DGI/IPAI/BAM, OMPIC, MATNUHPV coûts BTP, météo, transports, réseaux, données privées | Présence au registre documentaire uniquement, sauf preuve spécifique ; pas d'acquisition automatique |

### A.6 Sources GitHub (liens figés au SHA audité)

- [S1 — SourcePanel.tsx](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/geodata/panneaux/SourcePanel.tsx)
- [S2 — Registre universel V2](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/registre/registre-universel-v2.json)
- [S3 — Matrice métier](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/registre/matrice-metier.json)
- [S4 — Natures](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/registre/natures.json)
- [S5 — Disponibilité et correspondances](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/registre/disponibilite-correspondances.json)
- [S6 — Référentiels logiques](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/registre/referentiels-logiques.json)
- [S7 — Exploitation GeoData](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/README.md)
- [S8 — Porte d'acquisition](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/registre/acquisition.ts)
- [S9 — Modalités](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/registre/disponibilite.ts)
- [S10 — Matrice de disponibilité](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/registre/matrice-disponibilite.ts)
- [S11 — Contrat reference-site/1](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/reference-site.ts)
- [S12 — Registre prix](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/prix/prix-sources.json)
- [S13 — Types prix](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/prix/types.ts)
- [S14 — Fiche FeenWay](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/feenway-barometre-casablanca.json)
- [S15 — Concepts HCP](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/donnees/hcp-rgph2024-concepts.json)
- [S16 — Champs/récits](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/champs-recit.ts)
- [S17 — Seed champs](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/champs/champs.json)
- [S18 — Fichiers des données](https://github.com/RachEma-ux/Fadi/tree/a4353c4026164675ae3a827faa70233b55167b15/docs/geodata/sources/donnees)
- [S19 — Architecture](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/architecture.md)
- [S20 — 3D Engine et Compute Engine](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/workstreams/moteur-3d/3D-ENGINE-ET-COMPUTE-ENGINE.md)
- [S21 — Geospatial Diagram Engine](https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/docs/workstreams/moteur-3d/GEOSPATIAL-DIAGRAM-ENGINE.md)

**Pièces fournies :** D1 `Fadi-Concept-Studio-Modules-Autonomes-V2.md`, notamment §§ 3–5, 10–11, 13–19 ; D2 `Fadi-Studio-05-06-Consolidation-ASP-L00-FR.md`, §§ 21–34 et consolidation. Les informations de code complémentaires reprises de D1/D2 sont identifiées comme telles, et non comme de nouvelles vérifications. Les propositions fonctionnelles, méthodes, seuils et lots du présent concept sont des cibles à valider, non des capacités constatées.
