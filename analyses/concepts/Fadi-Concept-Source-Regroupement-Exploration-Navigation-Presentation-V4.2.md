# Fadi GeoData — Concept Source V4.2
## Regroupement, exploration, exploitation, navigation (UI) et présentation des données

**Date :** 7 décembre 2026  
**Version :** V4.2 — configuration fonctionnelle V4.1 validée, complétée par le design de l’onglet Source (maquette de référence, §6.8) ; révision du concept Source V3  
**Référence :** consolidation GeoData V2.1, matrices V2 et concept transversal consolidé V3 ; audit GitHub au commit `ceea5f49b4c45cc4ba58cd85a16cfa9cb3b997d0`.  
**Statut :** configuration des quatre blocs et périmètre Source confirmés par le maître d’ouvrage le 7 décembre 2026. Le design V4.2 (§6.8), le premier tri des références par nature (§4.3) et les référentiels logiques (§4.2) ont été validés par le maître d’ouvrage le 7 décembre 2026 ; ils appliquent la configuration V4.1 sans en modifier aucune décision. Les classifications détaillées, les contrats et la qualification opérationnelle restent à valider. Aucune modification du dépôt, activation de source ou publication en préproduction.

**Changements V4.1 → V4.2 :** ajout du design de l’onglet Source (§6.8 et précisions d’interface aux §6.3 à §6.7) ; liste proposée des référentiels logiques (§4.2) ; distinction affichée entre nature et niveau de preuve, avec un premier tri des 109 références par nature (§4.3) ; trois critères d’acceptation visuels (§13, n° 27 à 29) ; références de la maquette (§15). Les décisions V4.1 du §14 sont inchangées ; la décision V4.2 y est ajoutée.

---

## 1. Vision et périmètre

L’onglet **Source** a pour mission la sélection et la qualification des fournisseurs et des données, puis la présentation des données retenues. Il permet de croiser trois axes : **Familles / Nature / Fournisseurs**.

### 1.1. Décision impérative de périmètre

La configuration définie au §6 complète exclusivement **la carte déjà présente dans l’onglet Source**. La carte existante de cet onglet est conservée ; le panneau Source est enrichi par quatre blocs successifs. Ce n’est ni une modification de la carte générale de GeoData, ni une refonte de l’ensemble du module.

- Ne pas modifier, réorganiser, renommer ou supprimer les autres onglets de GeoData, leurs cartes, panneaux, outils, navigation, fonctionnalités ou comportements.
- Conserver la carte actuelle de Source, son emplacement, ses outils, ses fonds, ses contrôles et ses mécanismes existants. Ne pas introduire de seconde carte permanente.
- L’ajout des quatre blocs se fait dans le panneau de l’onglet Source. Ils appartiennent au même onglet et restent accessibles dans une interface continue ; ne pas les transformer en onglets concurrents.
- La présentation cartographique des données retenues utilise la carte déjà présente dans Source. Les autres présentations sont contextuelles au bloc Présentation, sans remplacer ou restructurer les autres onglets.
- Toute adaptation de composant partagé éventuellement nécessaire doit être isolée et compatible avec les autres consommateurs. Une modification affectant un autre onglet est hors mandat et doit faire l’objet d’une décision distincte.

### 1.2. Objectifs

- Regrouper les données sans supprimer leur identité, leurs fournisseurs, leurs versions, leur provenance ni leurs preuves.
- Permettre la sélection croisée par famille d’information, nature et fournisseur, avec territoire et période comme contexte complémentaire.
- Qualifier distinctement les fournisseurs et les produits ou versions de données.
- Distinguer références documentaires, données retenues, données effectivement disponibles et droits d’usage.
- Présenter les données retenues dans les modes compatibles et réellement disponibles.
- Mettre les références qualifiées à disposition des mécanismes natifs de GeoData, sans acquisition, export ou calcul non autorisé.

Les analyses architecturales, économiques, simulations métier et portfolios restent hors de l’onglet Source. Les interfaces des autres onglets de GeoData et des autres modules Fadi ne font pas partie du présent chantier. Les raccordements aux services existants sont des dépendances, non des autorisations de refonte.

## 2. Socle consolidé et limites résiduelles

| Élément | Résultat vérifié lors de la consolidation | Conséquence pour Source |
|---|---:|---|
| Références du registre | 109 identifiants uniques | Conserver un seul registre canonique |
| Taxonomie native | 7 domaines, 33 familles, 267 sous-familles | Conserver les codes et relations |
| Relations natives | 737, sans doublon ni code invalide détecté | Ne pas les remplacer |
| Projection métier | 15 domaines, 333 relations proposées | Vue métier, soumise à validation sémantique |
| Sous-familles transversales | 63 | Rattachements multiples sans double comptage |
| Correspondances de disponibilité | 63 fiches rattachées, 141 relations, 46 sous-familles | Afficher le lien vers les fiches existantes |
| Sous-familles sans correspondance dans ce fichier | 221 | Lacune de rattachement à instruire, pas absence certaine de données |
| Recouvrements | 376 paires partageant au moins un code natif | Comparaison à qualifier, pas dédoublonnage automatique |
| Niveau territorial Bloc | Ajout demandé en V2.1 | Intégration à la navigation urbaine et aux acquisitions |

Dans le registre figé : 86 références documentées, 6 à requalifier, 13 candidates, 3 voies privées, 1 producteur dérivé. Les 109 entrées ont un connecteur non testé, une couverture effective inconnue et aucune autorisation opérationnelle d’exploitation au niveau de ce registre. Cela n’invalide pas les fiches, versions, acquisitions et publications gérées ailleurs par Fadi. 35 références ont un droit commercial documentaire autorisé, 69 inconnu, 5 refusé ; 33 disposent des huit droits documentaires autorisés. Une licence documentée n’est pas une activation SU-5.

Les contrôles structurels sont acquis. La revue sémantique des 333 relations, la qualification indépendante des produits, les essais de connecteurs et la recette en instance restent à effectuer. Ne pas les présenter comme terminés. Les chiffres sont ceux du commit audité, non des compteurs à coder dans l’interface.

## 3. Architecture fonctionnelle

```mermaid
flowchart TD
    R[Registre natif et taxonomie] --> S[Source : Familles / Nature / Fournisseurs]
    T[Contexte territorial existant] --> S
    S --> Q[Qualification des fournisseurs et des données]
    Q --> D[Données retenues]
    D --> P[Présentation]
    P --> M[Carte déjà présente dans Source]
    P --> V[Tableau / Diagramme / Série temporelle / Profil ou coupe / 3D]
    D -. Références qualifiées .-> C[Services existants de GeoData]
```

Les quatre blocs constituent un flux de sélection et de présentation à l’intérieur de Source. Le Geo Spatial Diagram Engine est une capacité transversale du 3D Engine et du Compute Engine, non une troisième infrastructure autonome. Source réutilise les services existants, PostgreSQL/PostGIS, versions, droits, fichiers archivés, compositions et capacités de calcul partagées. Aucune base, file de jobs, cache, renderer ou registre concurrent n’est présumé nécessaire. Aucun changement d’interface hors Source n’est prévu.

## 4. Regroupement des données

### 4.1. Axe Familles : une taxonomie canonique, deux lectures

La taxonomie native demeure la référence sémantique et technique :

| Code | Domaine natif | Familles | Sous-familles |
|---|---|---:|---:|
| A | Référentiels géographiques et observation | 4 | 28 |
| B | Foncier, urbanisme et cadre bâti | 4 | 33 |
| C | Milieux physiques et sous-sol | 5 | 39 |
| D | Climat, environnement et risques | 5 | 43 |
| E | Population, société et services | 5 | 41 |
| F | Économie, immobilier et production | 6 | 48 |
| G | Transport, réseaux et énergie | 4 | 35 |
| Total | | 33 | 267 |

La vue métier facilite le parcours des architectes, urbanistes, ingénieurs et analystes. Elle ne renumérote pas la taxonomie et ne copie pas les données. Les compteurs ci-dessous sont les résultats de la projection V2 à valider, non des engagements de disponibilité.

| Code | Domaine métier | Sous-familles | Sources distinctes | Fiches distinctes rattachées |
|---|---|---:|---:|---:|
| M01 | Territoire, cartographie et géodésie | 28 | 25 | 6 |
| M02 | Foncier, cadastre et réglementation | 16 | 12 | 0 |
| M03 | Topographie, géologie et géotechnique | 24 | 20 | 12 |
| M04 | Météorologie et climatologie | 9 | 9 | 1 |
| M05 | Hydrologie et océanographie | 17 | 22 | 3 |
| M06 | Environnement, végétation et biodiversité | 34 | 30 | 3 |
| M07 | Risques naturels et technologiques | 13 | 30 | 0 |
| M08 | Population, démographie et société | 26 | 20 | 8 |
| M09 | Urbanisation, habitat et bâti | 28 | 28 | 10 |
| M10 | Économie, emploi et activités | 17 | 13 | 6 |
| M11 | Marché immobilier et construction | 29 | 22 | 6 |
| M12 | Mobilité, transport et accessibilité | 20 | 19 | 8 |
| M13 | Énergie, réseaux et infrastructures techniques | 20 | 16 | 6 |
| M14 | Équipements, services et patrimoine | 16 | 17 | 21 |
| M15 | Agriculture et ressources naturelles | 36 | 30 | 19 |

Les colonnes ne sont pas additives : un même jeu peut servir plusieurs domaines. Une même variable conserve son code, son unité, ses modalités et ses versions dans toutes les vues. La matrice `matrice-metier.json` est la proposition de départ ; chaque relation doit pouvoir être justifiée et révisée. Après validation, son chargement doit suivre D-GD-29 (données en base, UI via API, aucun référentiel embarqué).

### 4.2. Niveaux de regroupement

1. Domaine métier : point d’entrée compréhensible.
2. Famille et sous-famille natives : concepts stables et références techniques.
3. Variable ou information : définition, unité, support et période ; lorsqu’elle n’est pas encore documentée, afficher la sous-famille sans inventer de variable.
4. Référentiel logique : ensemble des produits compatibles pour une information ou un groupe d’informations.
5. Jeu de données et édition : identité du produit réel, date, version et producteur.
6. Ressource publiée : fichier, couche, série, tableau ou service effectivement consultable selon ses droits.

**Référentiels logiques proposés (niveau 4).** Le design les présente dans l’axe Familles (écran 7). Chaque référentiel réunit des sous-familles natives sans les renuméroter ; ses produits ne sont pas interchangeables (résolution, méthode, date, couverture).

| Référentiel logique | Sous-familles natives | Références du registre (ordre des pistes) |
|---|---|---|
| Topographique (altitude MNT, MNS) | C01.01 · C01.02 · C01.03 | GEDTM30, levé de géomètre, ANCFCC cartographie, Copernicus DEM, NASADEM, IGN, swisstopo |
| Observation terrestre | A04.01 · A04.02 · A04.03 | ANCFCC, levé, Sentinel-2, Landsat, Sentinel-1 |
| Territorial | A03.01 · A03.02 · A03.03 | HCP RGPH, Intérieur, ANCFCC, geoBoundaries, OSM |
| Bâti | B03.01 · B03.08 | Levé, GHSL, Copernicus DEM, OSM, Overture, IGN, Compute Engine |
| Démographique | E01.01 · E01.02 · E01.07 | HCP RGPH, HCP projections, WorldPop, GHSL, ONU DESA, Compute Engine |
| Climatologique | D01.01 · D01.02 · D01.07 | DGM, ERA5, ERA5-Land, ECMWF, CHIRPS |
| Météorologique | D01.03 · D01.09 | DGM, ECMWF, NOAA GFS, DWD ICON, ERA5 |
| Végétal | D04.02 · D04.03 · D04.05 · D04.06 | ANEF, levé, WorldCover, Meta/WRI, GEDI, Hansen, Sentinel-2, Compute Engine |
| Hydrographique | C04.01 · C04.03 | ABH, HydroSHEDS, OSM |
| Sismique | D05.03 | ING, USGS, GEM |
| Immobilier | F03.01 à F03.05 | DGI, BAM-ANCFCC, ANCFCC, bureaux d’études, FeenWay, Mubawab, Avito |
| Équipements | E04.01 · E04.02 · E04.03 | Éducation, Santé, MTNRA, OSM |
| Mobilité | G01.01 · G01.04 · G02.01 | Direction des routes, ONCF, autorités de transport, OSM, Overture, flux GTFS |
| Économique | F01.02 · F02.01 · F02.03 | HCP CEE, HCP BDS, HCP RGPH, OMPIC, Banque mondiale, OIT, Overture |
| Énergétique | G04.04 · G04.05 | DGM, Global Solar Atlas, Global Wind Atlas, ERA5, Compute Engine |

Ces rattachements sont tirés des pistes ordonnées du registre au commit `4c2aaf8` et validés le 7 décembre 2026. Ils sont chargés en base avec la matrice métier et ne sont pas codés dans l’interface (D-GD-29).

Exemple : Topographie → Relief et altimétrie (C01) → Modèles numériques de surface (C01.02) → Altitude de surface → Copernicus DEM GLO-90, NASADEM et autres produits candidats selon leur nature → édition et couche publiée, si disponible. Le terrain nu (C01.01) et le modèle de surface (C01.02) sont séparés. Ne pas déduire l’équivalence de GEDTM30, NASADEM, Copernicus DEM ou levé topographique à partir de leur seule appartenance au domaine relief.

### 4.3. Trois axes principaux de sélection

**Familles** répond à « quelles données ? », **Nature** à « quel statut et quel mode de production ? », **Fournisseurs** à « par qui ? ». Ce sont des facettes combinables, non des catalogues mutuellement exclusifs. La lecture Métier / Native appartient à Familles : elle n’est pas un quatrième axe.

| Code proposé | Nature | Règle de qualification |
|---|---|---|
| N01 | Données officielles opposables | Valeur opposable établie pour le produit, la version, le territoire et l’usage |
| N02 | Données officielles — opposabilité non attestée | Publication officielle, sans présomption d’opposabilité |
| N03 | Mesures et relevés locaux qualifiés | Méthode, mandat et qualité documentés |
| N04 | Données scientifiques et institutionnelles | Producteur, méthode et validation documentés |
| N05 | Données collaboratives | Contributions et provenance documentées |
| N06 | Données commerciales et observations de marché | Méthode, conditions et restrictions documentées |
| N07 | Données dérivées, estimations et modélisations | Entrées, méthode et incertitude documentées |

Les sept natures et le rattachement initial des 109 références sont validés (V4.2, 7 décembre 2026) ; leurs définitions juridiques restent à confirmer. Une donnée peut relever de plusieurs natures ; aucune opposabilité ne doit être déduite du seul nom du fournisseur. Une nature non qualifiée reste explicitement inconnue.

**Nature et niveau de preuve.** La nature dit d’où vient la donnée et quel statut elle a ; le niveau de preuve documentaire du registre (D, R, C, V, X) dit ce qui a été vérifié sur la référence. L’interface les affiche côte à côte, sans fusion ni conversion de l’un vers l’autre. La nature devient un champ du registre chargé en base ; elle n’est jamais déduite ni codée dans l’interface.

**Premier tri des 109 références (validé le 7 décembre 2026).** Tri par producteur, retenu comme rattachement initial de chaque référence à une nature. Il est inscrit dans le registre (champ de nature) et chargé en base ; les comptes ci-dessous sont ceux du tri et restent lus via l’API dans l’interface. Une référence peut recevoir une nature supplémentaire ou corrigée, avec justification.

| Nature | Références | Exemples |
|---|---:|---|
| N01 | 0 attestée | Opposabilité à établir par produit, version, territoire et usage |
| N02 | 47 | HCP, ANCFCC, DGI, DGM, agences urbaines, ministères, ONCF, ONEE ; swisstopo, OFS, IGN, DVF |
| N03 | 3 | Géomètre ou topographe, bureau géotechnique, bureaux d’études |
| N04 | 47 | ESA Copernicus, NASA, USGS, ECMWF, NOAA, Banque mondiale, FAO, WorldPop, JRC |
| N05 | 6 | OpenStreetMap, Overture Maps, Nominatim, OurAirports, Natural Earth, PROJ |
| N06 | 4 | FeenWay, Mubawab, Avito, Climate Central |
| N07 | 1 | Compute Engine |
| Inconnue | 1 | Flux GTFS des opérateurs (producteurs variables) |

Tant qu’aucune opposabilité n’est attestée, le filtre N01 ne renvoie aucun résultat et l’interface l’explique.

L’axe Fournisseurs réutilise les identités du registre (producteurs, distributeurs, agrégateurs et collectifs déclarés). Il peut regrouper les institutions nationales, étrangères, internationales, scientifiques, collaboratives, commerciales, professionnels mandatés et producteurs internes, avec rattachements justifiés et sans fusion arbitraire d’identités. Un fournisseur peut proposer plusieurs produits ; un produit peut avoir plusieurs acteurs aux rôles distincts.

### 4.4. Dimensions complémentaires de filtrage

| Axe | Exemples | Règle |
|---|---|---|
| Thématique | population, topographie, prix, vent | Plusieurs rattachements permis |
| Sémantique | définition, unité, nomenclature, population de référence | Équivalence démontrée ou différence affichée |
| Spatial | territoire, emprise, bloc, parcelle | Intersection et références territoriales vérifiées |
| Temporel | millésime, observation, prévision, période | Ne pas confondre observation et publication |
| Technique | raster, vecteur, tableau, série, 3D | Capacité de rendu et traitement compatible |
| Qualitatif | précision, résolution, incertitude, preuve | Ne pas confondre résolution et exactitude |
| Juridique | consultation, stockage, calcul, tuiles, commercial, partage, téléchargement, export | Évaluation par usage et produit/version |
| Analytique | indicateurs et études compatibles | Recette et entrées explicites |

### 4.5. Comparaison et consolidation multisource

Les 376 paires partageant un code sont des candidats au rapprochement. Distinguer : identité exacte (empreinte et identité établies), redondance (représentations comparables), complémentarité, série historique, contradiction et dérivation. Ne jamais assimiler un recouvrement taxonomique à un doublon réel.

- Même fichier et mêmes droits : déduplication physique éventuelle, provenance et distributeurs conservés.
- Même phénomène : comparer définition, méthode, dates, échelle, unité, précision, droits ; sélectionner ou juxtaposer.
- Informations complémentaires : jointure explicite par code stable ou géométrie, validation de cardinalité et qualité.
- Contradiction : conserver les deux versions, expliquer l’arbitrage et son périmètre.
- Dérivation : conserver les entrées, l’algorithme, les paramètres, les révisions et l’incertitude.

Pour le Maroc, privilégier le HCP pour les statistiques officielles de son ressort. Les estimations WorldPop/GHSL ne remplacent pas la population légale. Les contours reconstruits via OSM ne deviennent pas opposables. En immobilier, distinguer prix affichés, agrégats d’annonces, transactions effectives et valeurs fiscales ; FeenWay n’est pas additionné à ses plateformes amont. Pour le risque sismique, distinguer événements observés et aléa probabiliste.

## 5. Exploration territoriale et multirésolution

### 5.1. Échelles territoriales

Pays → Région → Province/Préfecture → Commune → niveaux infra-communaux applicables → Quartier → **Bloc** → Parcelle.

Les niveaux existants (arrondissements, cercles, fractions, douars, etc.) restent accessibles selon la branche réelle. Ne pas créer artificiellement les niveaux absents ni réorganiser les hiérarchies rurales.

**Définition du Bloc :** Les blocs désignent les secteurs ou îlots urbains ainsi que les ensembles d’habitat et les lotissements du quartier. Un quartier est constitué de plusieurs blocs.

Le Bloc est une unité territoriale métier et non un bâtiment individuel ou une subdivision administrative officielle par défaut. Son identité stable, quartier parent, type, géométrie versionnée, provenance et précision doivent être documentés. Des lotissements et îlots peuvent se chevaucher ; les rattachements et agrégations doivent traiter les ambiguïtés et éviter les doubles comptes. En l’absence de découpage qualifié, afficher « Blocs non définis » ; ne jamais inventer de contours.

### 5.2. Sélection spatiale

L’utilisateur choisit un territoire par recherche, fil territorial, clic cartographique ou emprise autorisée. Les modes possibles à raccorder aux outils existants : territoire administratif, quartier, bloc, parcelle, zone libre, site de projet et périmètres déclarés. La zone d’étude est distincte du simple viewport. Panoramique et zoom ne changent pas automatiquement le territoire d’analyse ni ne déclenchent une acquisition. Afficher l’emprise active, son type, son statut et sa révision. Pour un site privé, appliquer les gardes SU-3/SU-7, y compris fond neutre et interdiction des sorties réseau non autorisées.

### 5.3. Acquisition et représentation multirésolution

| Échelle | Données recherchées | Usage indicatif |
|---|---|---|
| Nationale | Données généralisées | Comparaisons nationales |
| Régionale | Résolution intermédiaire | Dynamiques et disparités régionales |
| Provinciale/préfectorale | Données adaptées aux territoires intermédiaires | Équipements et flux |
| Communale | Données locales détaillées | Diagnostic communal |
| Quartier | Haute résolution si disponible | Morphologie et desserte |
| Bloc | Emprises, parcelles, bâti, voirie, espaces libres, réseaux, relief à échelle fine | Analyse des ensembles urbains et lotissements |
| Parcelle | Levés, cadastre et données qualifiées pour l’usage architectural | Étude du site, implantation et faisabilité |

La résolution requise est déterminée par variable, analyse et tolérance ; aucun seuil universel par niveau. Afficher séparément la résolution originale, la résolution effectivement importée et la précision connue. Le GLO-90 livré et WorldCover 10 m livré sont rééchantillonnés sur une grille Fadi de 0,01° (environ 1,1 km selon les fiches). Ils ne conviennent pas, en l’état, à une étude architecturale fine. Agrandir une image ou interpoler un raster ne crée pas de précision. Acquisition d’une meilleure édition seulement via une demande SU-5 autorisée, en distinguant version locale, consultation distante et cache permis.

## 6. Navigation UI — configuration validée et obligatoire de l’onglet Source

### 6.1. Disposition générale

La carte **déjà présente dans l’onglet Source** reste à son emplacement actuel. Le panneau Source est complété selon la configuration ci-dessous, validée par le maître d’ouvrage. Sur ordinateur, conserver l’organisation actuelle carte/panneau. Sur smartphone, adapter uniquement le panneau de Source pour rendre les quatre blocs accessibles dans l’ordre, sans introduire d’onglets Source/Présentation séparés. Les dimensions et comportements responsifs précis restent à vérifier sur l’interface native.

### 6.2. Configuration de référence (exigence validée)

```text
┌──────────────────────────────────────────────────────┐
│                       Source                         │
│ ┌─────────────┐ ┌─────────────┐ ┌─────────────────┐   │
│ │  Familles   │ │   Nature    │ │  Fournisseurs   │   │
│ └─────────────┘ └─────────────┘ └─────────────────┘   │
│          Sélection croisée des trois axes            │
└──────────────────────────────────────────────────────┘
                           ↓
┌──────────────────────────────────────────────────────┐
│ Qualification des fournisseurs et des données        │
└──────────────────────────────────────────────────────┘
                           ↓
┌──────────────────────────────────────────────────────┐
│                  Données retenues                    │
└──────────────────────────────────────────────────────┘
                           ↓
┌──────────────────────────────────────────────────────┐
│                    Présentation                      │
│ ┌─────────────┐ ┌─────────────┐ ┌─────────────────┐   │
│ │    Carte    │ │   Tableau   │ │   Diagramme     │   │
│ └─────────────┘ └─────────────┘ └─────────────────┘   │
│ ┌─────────────┐ ┌─────────────┐ ┌─────────────────┐   │
│ │   Série     │ │   Profil /  │ │       3D        │   │
│ │ temporelle  │ │    Coupe    │ │                 │   │
│ └─────────────┘ └─────────────┘ └─────────────────┘   │
└──────────────────────────────────────────────────────┘
```

**Ce schéma est la configuration du panneau de l’onglet Source, en plus de sa propre carte actuelle.** Il ne représente ni une nouvelle page GeoData ni une navigation globale. Les quatre blocs, leurs intitulés, leur ordre et les six modes de présentation constituent le référentiel d’acceptation UI. Les flèches matérialisent la dépendance fonctionnelle ; leur traitement graphique peut être adapté aux composants natifs sans supprimer les blocs.

### 6.3. Bloc 1 — Source : sélection croisée

Les trois commandes **Familles / Nature / Fournisseurs** sont placées au même niveau. Chacune ouvre la liste correspondante, avec recherche, dépliage et sélection multiple. Les choix sont conservés lors du passage d’un axe à l’autre. La liste des familles peut être parcourue selon la projection métier ou la taxonomie native. La liste des fournisseurs donne accès à leurs produits et identités réelles.

Logique : OU entre plusieurs valeurs d’un même axe ; ET entre les axes. Un axe sans sélection ne restreint pas les résultats. L’ordre de sélection est libre et ne change pas le résultat. Exemple : Démographie + données officielles opposables + fournisseurs X, Y ou Z → produits démographiques dont l’opposabilité est effectivement établie et qui sont liés à l’un des fournisseurs sélectionnés. Une publication officielle ne suffit pas à satisfaire un filtre d’opposabilité.

**Interface (écrans 1, 2, 6, 7, 8 de la maquette).**

- Trois boutons d’axe de même largeur, côte à côte : l’axe ouvert est plein (vert forêt), un axe filtré est cerclé, un axe sans sélection porte la mention « tous ». Chaque bouton affiche le nombre de valeurs choisies.
- Sous les boutons, la sélection courante en pastilles retirables (code puis libellé, par exemple « C01.02 Modèles numériques de surface × »), puis une ligne de synthèse : « 3 références · 3 fournisseurs · 2 sous-familles — résultats non qualifiés ».
- **Liste Familles** : recherche, bascule de lecture « métier / native ». En lecture native, domaine → famille → sous-famille, repliables ; chaque domaine affiche le nom de ses familles (« C01 Topographie · C02 Géologie · C03 Sols · C04 Hydrologie · C05 Littoral ») ; chaque sous-famille affiche son code, son nom, ses exemples d’attributs, son état SU-4 et son nombre de références. Les compteurs par état sont des nombres de sous-familles, jamais des pourcentages ; une barre proportionnelle sans pourcentage peut les accompagner. La lecture métier (M01–M15) et les référentiels logiques (§4.2) sont des entrées de la même liste.
- **Liste Nature** : les sept natures avec leur définition et leur nombre de références, lu via l’API ; « inconnue » est une valeur sélectionnable.
- **Liste Fournisseurs** : identités du registre, filtrables par niveau de preuve (D, R, C, V, X), chacune donnant accès à sa fiche (§6.4).
- Au survol ou à la sélection d’une famille, la carte de Source montre l’emprise des couches publiées concernées ; un territoire déclaré n’est jamais dessiné comme une couverture.

Le territoire, l’emprise, la période, l’usage, la résolution, la disponibilité et les droits sont des critères complémentaires, accessibles sans multiplier les axes principaux. Réutiliser le contexte territorial déjà présent dans Source, dont le niveau Bloc si qualifié. Les 109 références et les compteurs sont lus via l’API, non codés en dur. Les résultats sont les produits ou références correspondant aux critères, sans les qualifier automatiquement.

### 6.4. Bloc 2 — Qualification des fournisseurs et des données

Les résultats de sélection sont examinés à l’aide de deux fiches complémentaires, accessibles l’une depuis l’autre :

| Qualification du fournisseur | Qualification du jeu de données / version |
|---|---|
| Identité, statut, rôle, autorité, compétence | Définition, variable, unité, méthode, nature |
| Fiabilité et provenance documentaire | Opposabilité établie ou non, preuve et périmètre |
| Catalogue, domaines et couverture déclarée | Couverture effective, période, résolution, précision |
| Accessibilité et continuité de publication | Exhaustivité, disponibilité SU-4, échantillon ou version |
| Conditions d’accès et de distribution | Droits par usage, limites, compatibilité et aptitude |

**Interface (écrans 1, 3 et 4).** Le bloc liste les résultats du bloc 1 : pastille d’état SU-4, produit et fournisseur, puis une ligne « sous-famille · nature · preuve · état » (par exemple « C01.02 · N04 · preuve D · publié au Maroc »), un bouton « Fiches » et un bouton « Retenir » qui devient « Retenue ».

- **Fiche de donnée** (écran 3, exemple C01.02) : fil d’Ariane vers l’axe Familles ; code, nom et attributs ; encadré d’état (« Publié et consultable au Maroc — Altitude du Maroc, Copernicus DEM GLO-90, lu le 25 octobre 2026 ») ; tableau des pistes dans l’ordre du registre (rang, produit et fournisseur, formats, nature, preuve, territoire déclaré, droits documentés), avec la mention « l’ordre est celui du registre ; il ne classe ni la qualité ni la précision » ; limite propre à la sous-famille ; qualification à faire ; règle de priorité contextuelle (un levé de géomètre prévaut sur un modèle mondial pour une parcelle).
- **Fiche fournisseur et produit** (écran 4, exemple Sentinel-2) : identifiant, nature et preuve ; territoire déclaré, formats, politique candidate, licence indicative, connecteur, couverture effective ; droits documentés par usage en huit pastilles (« autorisé », « refusé », « non qualifié ») ; liste des sous-familles rattachées, groupées par domaine (« Rattachée à 16 sous-familles dans 5 domaines — un seul import, plusieurs usages ») ; limites ; actions existantes « Diagnostiquer les conditions d’acquisition », « Plans d’acquisition », « Documentation », « Retenir ».

Un fournisseur reconnu ne rend pas automatiquement ses produits qualifiés. Le niveau de preuve documentaire, l’état de disponibilité, l’autorisation opérationnelle SU-5 et le droit d’usage demeurent distincts. Les preuves manquantes et les refus sont visibles. Les actions existantes du registre documentaire, de disponibilité, des données publiées et des plans d’acquisition restent accessibles contextuellement dans Source ; elles ne constituent pas quatre onglets principaux parallèles à la configuration validée.

### 6.5. Bloc 3 — Données retenues

Ce bloc, distinct des résultats de recherche, liste les données explicitement retenues avec leur fournisseur, version, territoire, période, nature, état de qualification et droits. Une référence documentaire retenue pour instruction est distinguée d’une ressource effectivement consultable. L’utilisateur peut retirer, comparer, réexaminer ou retrouver une fiche sans perdre les trois critères. Aucun clic de sélection ou de qualification documentaire n’active un connecteur ni ne publie une donnée.

**Interface (écrans 1 et 5).** Une ligne par donnée retenue, avec une commande « Retirer » de 44 px. Une ressource consultable s’affiche sur fond vert pâle avec sa version, sa date de lecture, sa résolution effective et ses droits non qualifiés (« Consultable · grille 0,01° (≈ 1,1 km) · usage commercial non qualifié »). Une référence retenue pour instruction s’affiche sur fond doré pâle avec son motif (« Non consultable : aucune version publiée, connecteur non testé »). La couleur ne porte jamais seule l’information : chaque ligne dit son état en toutes lettres.

### 6.6. Bloc 4 — Présentation

Les six commandes sont disposées dans l’ordre de la configuration de référence, sur deux rangées de trois lorsque la largeur le permet : **Carte / Tableau / Diagramme**, puis **Série temporelle / Profil–Coupe / 3D**. La présentation est alimentée exclusivement par les données retenues et consultables pour l’usage concerné. Les modes incompatibles restent désactivés avec motif ; aucune valeur, géométrie ou courbe fictive n’est affichée en production. La commande Carte affiche les données autorisées sur **la carte actuelle de l’onglet Source**, et non sur une autre carte de GeoData. Les autres modes réutilisent les représentations natives adaptées dans le contexte de Source.

**Interface (écrans 1 et 5).** Grille de trois colonnes sur deux rangées, y compris sur téléphone. Le mode affiché est plein ; un mode disponible est cerclé avec une ligne d’aide (« tracer une ligne sur la carte ») ; un mode indisponible est grisé, désactivé, et affiche son motif en clair sous son nom, pas seulement dans une info-bulle (« une seule date : indisponible », « grille 1,1 km : inadaptée au site »).

### 6.7. Règles ergonomiques et non-régression

Les quatre blocs demeurent visibles ou identifiables même lorsque leurs contenus sont repliés ou vides. L’interface conserve territoire, filtres, sélection et état de consultation lors des transitions. Les compteurs distinguent produits, références, fournisseurs, sous-familles, versions et ressources publiées. Les états vides et indisponibles sont explicites. FR/EN, clavier, navigation tactile et lisibilité sont vérifiés. Aucun changement de la navigation globale ou d’un autre onglet de GeoData n’est autorisé par cette spécification.

Les vues de l’onglet Source actuel (« Registre documentaire », « Disponibilité », « Données publiées ») cessent d’être des commandes parallèles : leur contenu reste accessible dans l’axe Fournisseurs, dans la fiche de donnée (état SU-4) et dans le bloc Données retenues.

### 6.8. Design de l’onglet Source (maquette de référence V4.2)

La maquette applique le §6.2 avec le système de conception Fadi ; elle a été validée par le maître d’ouvrage le 7 décembre 2026 comme référence visuelle de l’onglet Source. Elle illustre la configuration et ses états ; elle ne prouve pas l’intégration dans Fadi. Les valeurs affichées viennent du registre et des fiches du dépôt au commit `4c2aaf8` ; dans l’application, elles sont lues via l’API.

| Écran | Contenu | Section |
|---|---|---|
| 1 | Panneau Source sur ordinateur : carte existante à gauche (environ 54 %), panneau à droite (environ 46 %) avec les quatre blocs numérotés | §6.2 à §6.6 |
| 2 | Axe Familles déplié en lecture native : domaine C, famille C01 et ses huit sous-familles | §6.3 |
| 3 | Fiche de donnée C01.02 et ses pistes ordonnées | §6.4, §7.1 |
| 4 | Fiche fournisseur et produit Sentinel-2, avec ses rattachements multiples | §6.4 |
| 5 | Téléphone (390 px) : carte réduite en tête, quatre blocs dans la même page | §6.1, §13 n° 26 |
| 6 | Lecture métier M01–M15 et familles natives correspondantes | §4.1 |
| 7 | Référentiels logiques, sources colorées par nature | §4.2 |
| 8 | Axe Nature N01 à N07 et priorités contextuelles | §4.3, §4.5 |

**Fondations visuelles.** Une seule famille de caractères (Arial) ; texte vert forêt `#183d32`, texte secondaire `#5b7468` ; fond de page `#f4f6f2`, panneaux blancs, filets `#dce5df`, bordures de contrôle `#b7c9c0` ; action principale pleine `#173f35` ; accent doré réservé aux repères (codes de domaine et de famille en `#895f24`) ; rayons 8 px (blocs, boutons), 6 px (champs), pastilles arrondies ; cibles de 44 px au toucher, 36 px à la souris pour les barres denses ; anneau de focus de 3 px ; un seul thème clair ; aucun emoji ni bibliothèque d’icônes.

**États SU-4.** Pastille de 12 px à double codage, motif et couleur, toujours suivie d’un mot : publié (plein vert), vérifié (hachures vertes), déclaré, non vérifié (rayures dorées), candidat (points gris), inconnu (contour pointillé avec « ? »), hors territoire (contour en pointillés atténué). Ces motifs reprennent ceux de la vue Disponibilité actuelle.

**Règles de rédaction.** Français, phrases courtes ; nombres à la française ; une valeur absente s’écrit « non évaluée » ou « non qualifié » ; « inconnu » n’est jamais présenté comme « absent » ; « déclaré » ne veut pas dire disponible ; chaque bloc garde son titre numéroté même replié ou vide (« Aucune donnée retenue. Retenez une donnée depuis la qualification. »).

**Téléphone.** Les trois axes restent côte à côte (trois colonnes) ; le bloc 2 montre le premier résultat et un lien vers les suivants ; les six modes restent sur deux rangées de trois ; aucun défilement horizontal.

## 7. Présentation des données

### 7.1. Fiche d’information (dans la qualification)

La fiche présente en premier l’information recherchée, puis les sources qui la décrivent. Structure proposée :

| Section | Contenu |
|---|---|
| Identité | Nom, définition, code natif, domaines métier, unité, modalités |
| Contexte | Territoire actif, emprise réelle, période, édition |
| Disponibilité | État calculé SU-4, fiches/versions, preuve et date |
| Aperçu | Carte/tableau/diagramme si ressource et droits disponibles |
| Comparaison | Produits candidats et qualifiés, résolution, précision, méthode, couverture |
| Provenance | Producteur, distributeur, version, transformations, liens d’origine |
| Qualité | Valeurs manquantes, biais, incertitude, tolérance, limites |
| Droits | Huit usages, conditions, justification et statut effectif de l’action |
| Actions Source | Retenir, comparer, vérifier, consulter un aperçu ; accéder aux mécanismes existants d’acquisition ou de préparation selon droits, sans modifier les autres onglets |

Dans la maquette, l’écran 3 illustre les sections Identité, Disponibilité, Comparaison et Actions ; l’écran 4 illustre Provenance et Droits. Aperçu et Qualité restent à dessiner avec une donnée publiée réelle.

Une fiche de source documentaire affiche les métadonnées, pas des valeurs fictives. Une fiche de donnée publiée permet un aperçu. La fiche de donnée dérivée distingue méthode, hypothèses, révisions et preuve scientifique SU-6 si applicable. L’interface ne doit pas proposer une action qu’un droit inconnu/refusé ou une capacité manquante rend impossible ; expliquer le motif et le chemin autorisé.

### 7.2. Modes de représentation — six commandes du bloc Présentation

| Commande | Usage | Exemples de données |
|---|---|---|
| Carte | Répartition, densité, classes, localisation, superposition compatible sur la carte existante de Source | Population, occupation des sols, équipements |
| Tableau | Valeurs exactes, unités, tri, comparaison | HCP, prix, données d’établissements |
| Diagramme | Distribution et comparaison | Âges, ménages, prix |
| Série temporelle | Évolution par période ou instant | Climat, vent, précipitations, séries statistiques |
| Profil / Coupe | Variation spatiale sur une ligne | Relief, altitude, données qualifiées |
| 3D | Terrain, volumes, contexte urbain | MNT/MNS, bâti et hauteurs disponibles |

La documentation et les preuves sont consultées dans le bloc Qualification, pas comme septième mode principal. Une carte multicouche est une capacité de Carte, pas un mode supplémentaire.

Ne pas imposer tous les modes à tous les jeux. Carte de taux : normaliser selon le bon dénominateur ; effectifs : symboles ou agrégation appropriée ; séries : dates et valeurs manquantes visibles ; raster : résolution et unités explicites. Pas d’extrapolation, de fausse 3D ni de précision visuelle supérieure à la donnée réelle. Réutiliser les fonctions de représentation natives et le Geo Spatial Diagram Engine. Si une capacité n’est pas disponible dans le périmètre autorisé, afficher le motif au lieu de créer un moteur parallèle.

### 7.3. Composition visuelle et Colorgram

Conserver les contrôles natifs de calques : ordre, visibilité, opacité, légende et attribution. Raccorder les capacités Colorgram lorsqu’elles sont disponibles, sans réécrire ses palettes, verrous ou historique. Respecter D-GD-32 : les fonds cartographiques restent soumis à leurs restrictions, aucune recoloration, extraction ou export interdit. Les couleurs sémantiques et classes sont attachées à la donnée ou à la composition ; un changement de couleur ou de caméra ne relance pas un calcul SIG. Enregistrer une composition par référence aux versions et paramètres, jamais par copie intégrale des jeux. Prévoir une légende lisible et des alternatives aux couleurs seules.

### 7.4. Synchronisation

Un clic sur un territoire, une ligne de tableau ou un objet cartographique peut sélectionner la même entité si la relation est établie. Un changement de filtre actualise les résultats candidats ; seuls les changements des données retenues et des paramètres de présentation actualisent les représentations correspondantes. Les calques existants non concernés restent intacts sans action explicite. Le mode comparaison distingue juxtaposition, superposition et séries alignées ; signaler l’impossibilité d’aligner des unités, périodes ou supports différents.

## 8. Exploitation dans Source : sélection qualifiée et présentation

### 8.1. Séquence utilisateur obligatoire

Sélection croisée (Familles / Nature / Fournisseurs) → qualification des fournisseurs et des données → données retenues → présentation des données retenues.

Cette séquence organise le panneau, sans contraindre l’utilisateur à un assistant rigide : il peut revenir sur une fiche, retirer une donnée ou changer un critère. La présentation ne précède pas la sélection ; elle ne constitue pas un axe supplémentaire.

### 8.2. Conservation des données retenues

La sélection conserve les identifiants et versions, territoire/emprise, période, usage, variables, droits, limites et état de qualification. Elle ne duplique pas les ressources et ne constitue pas une autorisation d’acquisition, d’exploitation ou de publication. Réutiliser les mécanismes de persistance existants de Source après audit. Distinguer une référence retenue pour vérification et une version effectivement présentable ; signaler révocation et obsolescence.

### 8.3. Frontière avec les autres fonctions

Les prétraitements requis pour une présentation autorisée (filtrage, découpage, reprojection, agrégation descriptive, profils) s’appuient sur les mécanismes natifs de GeoData et les moteurs existants. Les opérations doivent rester justifiées et traçables, sans modifier les originaux.

Les services existants peuvent consommer les références qualifiées selon leurs contrats actuels. Les études métier, simulations, les deux cartes Studio et le portfolio Parcours restent hors du chantier UI Source. Aucun développement ou réaménagement des autres onglets GeoData, ni des interfaces Studio/Parcours, n’est prescrit par ce concept. Toute nouvelle interface de transmission nécessitant de modifier un autre onglet ou module fait l’objet d’un mandat séparé.

## 9. Disponibilité, acquisition et qualité dans l’interface

Conserver la sémantique SU-4 (`publie`, `verifie`, `declare`, `candidat`, `aucun`, et hors-territoire au niveau source). Le statut global n’est pas un feu vert juridique. Afficher séparément la disponibilité dans l’emprise, la qualité, la résolution, les droits et l’autorisation d’action. Une couverture mondiale déclarée ne prouve pas l’existence d’une donnée locale. Une version publiée ne prouve pas qu’elle convient à toute analyse.

Utiliser les plans SU-5 : fiche et version précises, évaluation, autorisation par rôle, exécution contrôlée, journalisation, annulation, reprise et révocation. La consultation de Source ne déclenche aucune acquisition automatique. Une action de préparation ne contourne ni les droits, ni les restrictions de cache/stockage, ni les gardes privées. Les données privées sont isolées selon leur portée ; aucune sortie de géométrie vers un fournisseur sans autorisation applicable.

## 10. Scénarios d’usage de référence

### 10.1. Altimétrie du Bloc et de la Parcelle

L’utilisateur choisit le Bloc puis la Parcelle si un rattachement qualifié existe. Il ouvre Topographie, distingue MNT et MNS, compare les produits et leurs versions. La fiche GLO-90 indique la grille effectivement livrée d’environ 1,1 km ; la visualisation territoriale peut être autorisée mais le calcul parcellaire exige une précision différente. Source affiche le besoin d’une acquisition qualifiée ou d’un levé. Aucun zoom ne déclenche une amélioration fictive. Le terrain 3D n’est produit que sur entrées appropriées et autorisées.

### 10.2. Population et habitat

L’utilisateur sélectionne Familles : Population et démographie, Nature : officielle (opposabilité à établir pour l’usage), Fournisseurs : HCP, puis qualifie les résultats du RGPH 2024 dans le contexte de la commune. Il retient les versions appropriées et choisit Carte, Tableau ou Diagramme selon les données disponibles. Il peut consulter les effectifs officiels, ménages et modalités publiées, puis comparer une estimation spatiale WorldPop distincte. Pour un Bloc sans statistique officielle, ne pas afficher un total fabriqué. Une estimation éventuelle est un résultat dérivé avec méthode, incertitude et validation ; ne pas sommer des taux ni compter deux fois une population. La population légale HCP conserve sa priorité dans son champ.

### 10.3. Marché immobilier

L’utilisateur ouvre Marché immobilier, filtre Casablanca puis compare les éditions, types de biens, période et unité. Le baromètre FeenWay reste un agrégat de prix demandés ; les quartiers commerciaux sans limites publiées sont tabulaires, non spatialisés fictivement. Les annonces amont ne sont pas cumulées. Les prix de transaction et valeurs fiscales restent des informations distinctes. Les entrées compatibles peuvent alimenter l’Analyse Économique dans Studio.

### 10.4. Équipements et mobilité

L’utilisateur sélectionne un quartier ou bloc, croise les axes Équipements/Mobilité, Nature et Fournisseurs, qualifie et retient les produits, puis les superpose sur la carte existante de Source si autorisé. L’analyse d’accessibilité métier reste hors Source. Les doublons éventuels sont rapprochés par identité et critères contrôlés, pas seulement par nom ou proximité. Les données horaires, réseaux et géométries requises sont distinguées. L’absence de point dans une base collaborative ne prouve pas l’absence d’un service réel.

## 11. Intégration technique et réutilisation

| Socle | Adaptation ciblée |
|---|---|
| SU-1, `geodata_registre_*`, 0023/0024 | Projection métier versionnée, codes natifs et compteurs via API |
| SU-2 | Qualification par produit, version, attribut, territoire et usage |
| SU-3/SU-7 | Contextes privés, garde réseau, recette avec fichier autorisé |
| SU-4, 0026, `matrice-disponibilite.ts` | Vue agrégée métier et filtrage contextualisé ; pas de nouveaux états contradictoires |
| SU-5, 0027, `acquisitions/*` | Actions depuis les fiches et plans d’acquisition existants |
| SU-6, `champs-recit.ts`, `analytique-environnement.ts` | Preuves analytiques, échantillonnage, champs et résultats autorisés |
| `SourcePanel.tsx`, `Disponibilite.tsx`, `PlansAcquisition.tsx` | Quatre blocs dans le panneau Source, intégration contextuelle, sans copie de la carte de Source ni modification des autres onglets |
| `geodata-reference.ts`, `import-auto.ts` | Chargement/archivage et publication existants, import idempotent |
| `cache-tuiles.ts`, services distants | Réutiliser les clés de version et portées, respecter les TTL et droits |
| CE-00/CE-01 et GDE 8.1 | Contrats purs, révisions et résultats, sans infrastructure concurrente |

Respecter D-GD-29 : aucune donnée de référence embarquée dans le frontend ; API et base dédiées ; fichier de mapping archivé et importé. Toute migration éventuelle est additive et versionnée (ne pas modifier `init.sql` gelé). D-GD-32 et restrictions des fonds inchangées. Préserver les contrats de composition et vérifier les frontières de modules. Les nouvelles routes ou tables ne sont décidées qu’après constat d’une lacune réelle.

Le contrat logique de consommation doit porter au minimum : identifiants/version de produit et variable, emprise et révision, CRS/datum/unité, période, résolution/qualité, usage/portée, droits, provenance, paramètres et méthode/version de prétraitement, état et motif d’indisponibilité. Ce n’est pas un nouveau contrat d’API figé : aligner avec CE-01 et contrats GeoData existants.

## 12. Plan d’implémentation proposé — Source uniquement

Lots à intégrer aux chantiers existants, sans programme concurrent. Les adaptations des services partagés sont limitées aux besoins de Source et sans régression des autres consommateurs.

| Lot | Contenu | Acceptation principale |
|---|---|---|
| SRC-0 | Revue de la matrice métier et audit de l’onglet Source actuel | 267 codes, 333 propositions, carte et composants existants inventoriés ; périmètre gelé |
| SRC-1 | Configuration UI des quatre blocs et trois axes croisés | Ordre exact, pas d’onglets Source/Présentation, aucune modification des autres onglets ; conformité aux écrans 1, 2 et 5 de la maquette (§6.8) |
| SRC-2 | Qualification distincte fournisseur/donnée et résultats | Preuves, droits, disponibilité et motifs de blocage ; conformité aux écrans 3 et 4 |
| SRC-3 | Contexte territorial dans Source incluant Bloc quand qualifié | Réutilisation du contexte existant, cas sans blocs explicites, pas de refonte territoriale globale |
| SRC-4 | Bloc Données retenues et six modes de présentation | Sélection versionnée, carte de Source conservée, FR/EN, desktop/mobile |
| SRC-5 | Réutilisation des mécanismes existants de préparation et acquisition | Pas d’acquisition implicite, droits et confidentialité, pas d’infrastructure concurrente |
| SRC-6 | Qualification ciblée et essais de données réelles | SU-2/SU-4/SU-5, preuves et échantillons autorisés |
| SRC-7 | Recette de l’onglet Source et contrôle de non-régression | Quatre blocs, trois axes, six modes, carte existante, autres onglets inchangés |

Les développements indépendants de l’activation des sources peuvent avancer après revue des contrats. Les modifications d’autres onglets, de Studio ou de Parcours ne font pas partie de ces lots.

## 13. Critères d’acceptation

1. Les 109 identifiants et 737 relations du snapshot natif sont préservés ou corrigés avec justification ; pas de rupture d’identifiants historiques.
2. Les 267 sous-familles disposent d’une projection métier revue ; rattachements multiples et compteurs uniques corrects.
3. Recherche par donnée, producteur, code et territoire avec navigation bidirectionnelle et retour contextuel.
4. Les fonctionnalités documentaires, disponibilité, données publiées et plans d’acquisition restent accessibles contextuellement dans Source ; elles ne remplacent pas les quatre blocs validés.
5. Niveau Bloc entre Quartier et Parcelle quand qualifié ; cas sans bloc explicite ; rural et administratif inchangés.
6. Aucun agrandissement de raster ne prétend améliorer sa précision ; résolution effective affichée et usage inadéquat signalé.
7. Distinction entre source documentée, couverture déclarée, donnée publiée, droit et autorisation opérationnelle.
8. Aucune acquisition déclenchée par consultation ou déplacement de carte ; action SU-5 contrôlée.
9. Les données non disponibles ne sont ni remplacées par du zéro ni fabriquées ; cause explicite.
10. Une ressource transverse n’est importée ni comptée plusieurs fois uniquement à cause de son classement.
11. Une comparaison incompatible ne fusionne pas les valeurs ; arbitrage et provenance consultables.
12. Les cartes, tableaux et diagrammes utilisent des ressources et capacités réellement disponibles ; unités, périodes, légendes et attribution présentes.
13. Rendu 3D/diagramme natif, pas de moteur concurrent ; aucune recomputation due à une couleur ou caméra.
14. Restrictions de fonds, droits d’export et Colorgram préservés ; pas de contournement des permissions.
15. Sélection d’étude référencée par versions ; droits réévalués et obsolescence signalée avant réutilisation.
16. Aucune sortie réseau privée interdite ; recette SU-7 sur fixture synthétique et sur site réel autorisé si fourni.
17. Interface Source FR/EN, clavier, desktop et mobile ; carte déjà présente dans Source et outils existants sans régression.
18. Tests des validateurs purs, API/DB sur cible attestée, UI/e2e, typecheck, tests et build ; preuves réelles consignées, pas de succès présumé.
19. Études métier dans Studio ; aucune modification de Studio ou Parcours dans ce chantier ; Parcours conserve ses 21 étapes.
20. Les compteurs et la qualification sont lus depuis le socle, aucun catalogue ou chiffre d’audit codé en dur comme donnée de production.
21. Les quatre blocs Source → Qualification des fournisseurs et des données → Données retenues → Présentation sont présents dans cet ordre dans le panneau de Source ; aucun onglet concurrent Source/Présentation.
22. Les trois axes Familles / Nature / Fournisseurs fonctionnent ensemble, en sélection multiple, avec OU intra-axe et ET inter-axes. Aucun filtre opposable ne retourne une donnée dont l’opposabilité n’est pas attestée.
23. Les six commandes Carte, Tableau, Diagramme, Série temporelle, Profil / Coupe et 3D appartiennent au bloc Présentation ; seuls les modes réellement utilisables sont actifs.
24. La commande Carte utilise la carte déjà présente dans l’onglet Source ; aucun remplacement, déplacement imposé, ni seconde carte permanente.
25. Les autres onglets de GeoData conservent leur interface, navigation, cartes, fonctionnalités et comportement. Vérifier les changements de fichiers et les tests de non-régression des consommateurs partagés ; toute modification hors périmètre impose une décision séparée.
26. Sur mobile, les quatre blocs restent accessibles dans la même page, avec les trois axes côte à côte lorsque possible et les six modes sur deux rangées lorsque la largeur le permet ; pas de défilement horizontal imposé.
27. Chaque état (SU-4, droits, donnée retenue, mode de présentation) est porté par un mot en plus de la couleur et du motif ; contrastes de texte d’au moins 4,5:1.
28. Nature et niveau de preuve s’affichent séparément sur chaque résultat et chaque fiche ; aucun pourcentage de disponibilité n’est affiché.
29. Un mode de présentation indisponible affiche son motif en clair dans le bloc Présentation.

## 14. Décisions validées et réserves

### Décision du maître d’ouvrage — 7 décembre 2026

- **Périmètre exclusif : l’onglet Source.** Conserver sa carte déjà présente et compléter son panneau avec la configuration du §6.2. Ne toucher à aucun autre onglet de GeoData.
- **Trois axes : Familles / Nature / Fournisseurs.** Ils permettent la sélection croisée des données et des fournisseurs.
- **Quatre blocs successifs : Source, Qualification des fournisseurs et des données, Données retenues, Présentation.** Les six commandes de présentation figurent dans le dernier bloc, dans l’ordre indiqué.
- Cette décision remplace l’ancienne proposition V3 de quatre vues principales parallèles ainsi que la séparation Source/Présentation de la première maquette V4. La maquette V4.1 illustre le principe, sans constituer une preuve d’intégration dans Fadi.

### Décision du maître d’ouvrage — 7 décembre 2026 (V4.2)

- **Design de l’onglet Source validé** (§6.8 et précisions d’interface des §6.3 à §6.6) : la maquette V4.2 en huit écrans remplace le prototype V4.1 comme référence visuelle et sert de référence d’acceptation des lots SRC-1 et SRC-2.
- **Premier tri des 109 références par nature validé** (§4.3) : rattachement initial N01 à N07, N01 restant vide tant qu’aucune opposabilité n’est attestée.
- **Quinze référentiels logiques validés** (§4.2) comme niveau 4 du regroupement.
- Critères d’acceptation 27 à 29 ajoutés.

### Réserves et validations restantes

- Les définitions des sept natures, leur qualification juridique et les 333 rattachements métier restent à valider sémantiquement et juridiquement ; le tri initial par nature est validé (V4.2). La matrice 15 × 267 est structurellement complète ; les 221 sous-familles sans fiche rattachée ne sont pas déclarées vides.
- Le niveau Bloc est demandé par le maître d’ouvrage ; son schéma technique et ses géométries doivent être audités et validés dans le périmètre autorisé. Les autres onglets ne doivent pas être modifiés par ce chantier.
- La disponibilité opérationnelle des références, la CI actuelle et la préproduction ne sont pas revalidées par cette révision documentaire. La recette P.118 réelle reste conditionnée au fichier privé original.
- L’intégration exacte du panneau à la carte de Source, ses dimensions responsives et la réutilisation des contrôles natifs devront être vérifiées lors de l’implémentation ; les autres onglets doivent rester inchangés.
- La configuration fonctionnelle est validée ; elle ne vaut ni qualification opérationnelle des données, ni autorisation de fusion, de déploiement ou de modification hors Source.
- La validation V4.2 porte sur le design, le tri initial par nature et les référentiels logiques ; elle ne vaut ni qualification opérationnelle, ni preuve d’opposabilité, ni autorisation d’implémentation hors des lots SRC.

## 15. Références et annexes

Documents de travail : `Fadi-Concept-GeoData-Consolidation-V2.1.md`, `Fadi-Concept-GeoData-Consolidation-V3.md`, `Fadi-GeoData-Matrices-Consolidation-V2.xlsx`, `matrice-metier.json` (333 relations proposées). Ce concept Source V4.1 remplace la configuration UI de la V3 dans le seul onglet Source ; il complète, sans remplacer, les prescriptions transversales de la consolidation. Référence visuelle : schéma des quatre blocs confirmé par le maître d’ouvrage le 7 décembre 2026 (reproduit au §6.2) ; prototype `Fadi-GeoData-Source-V4.1.html` ; maquette V4.2 validée « GeoData — Onglet Source », huit écrans, système de conception Fadi : https://claude.ai/artifact/2stzkhsugkvKbpJEqBYdbd (privée tant qu’elle n’est pas partagée).

Les valeurs de la maquette ont été relevées au commit `4c2aaf852fc35ae1115ab864d01e04f892e93138` (7 décembre 2026) : 109 références, 7 domaines, 33 familles, 267 sous-familles, 737 relations, 63 fiches rattachées à 46 sous-familles ; elles concordent avec celles du commit audité.

Sources canoniques du commit audité :

- [Registre universel](https://github.com/RachEma-ux/Fadi/blob/ceea5f49b4c45cc4ba58cd85a16cfa9cb3b997d0/docs/geodata/sources/registre/registre-universel-v2.json)
- [Correspondances de disponibilité](https://github.com/RachEma-ux/Fadi/blob/ceea5f49b4c45cc4ba58cd85a16cfa9cb3b997d0/docs/geodata/sources/registre/disponibilite-correspondances.json)
- [Documentation GeoData](https://github.com/RachEma-ux/Fadi/blob/ceea5f49b4c45cc4ba58cd85a16cfa9cb3b997d0/docs/geodata/README.md)
- [SourcePanel](https://github.com/RachEma-ux/Fadi/blob/ceea5f49b4c45cc4ba58cd85a16cfa9cb3b997d0/apps/web/src/modules/geodata/panneaux/SourcePanel.tsx)
- [Qualification SU-2](https://github.com/RachEma-ux/Fadi/blob/ceea5f49b4c45cc4ba58cd85a16cfa9cb3b997d0/docs/workstreams/geodata/source-universelle/SU-2/QUALIFICATION.md)
- [3D Engine et Compute Engine](https://github.com/RachEma-ux/Fadi/blob/ceea5f49b4c45cc4ba58cd85a16cfa9cb3b997d0/docs/workstreams/moteur-3d/3D-ENGINE-ET-COMPUTE-ENGINE.md)
- [Geo Spatial Diagram Engine](https://github.com/RachEma-ux/Fadi/blob/ceea5f49b4c45cc4ba58cd85a16cfa9cb3b997d0/docs/workstreams/moteur-3d/GEOSPATIAL-DIAGRAM-ENGINE.md)

**Principe final : trois axes de sélection, quatre blocs dans le panneau Source, six modes de présentation des données retenues ; la carte existante de Source est conservée et tous les autres onglets de GeoData restent inchangés. Le design V4.2, validé, en est l’application visuelle.**
