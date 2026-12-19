# Fadi Concept — Analyse Economique

**Studio 06 · Version 1.0 · 7 décembre 2026**  
**Statut :** concept fonctionnel, architecture, méthodes et spécifications de recette proposés pour validation.  
**Référence :** audit GitHub `RachEma-ux/Fadi`, main `a4353c4026164675ae3a827faa70233b55167b15`.  
**Document associé :** `Fadi Concept - Analyse de Sites de Projets.md` (Studio 05).  
**Périmètre :** analyse économique territoriale, analyse de marché immobilier et faisabilité économique/financière de projets. Ne constitue pas une comptabilité, un CRM, une plateforme de transactions ou un logiciel de gestion locative.

## 1. Vision et finalité

Studio 06 doit transformer le capital statistique, territorial, immobilier et économique de GeoData en études d'aide à la décision, depuis l'identification d'une opportunité jusqu'à l'évaluation chiffrée d'une variante architecturale. Il est le pendant économique de Studio 05 : **05 établit ce que le site permet et impose ; 06 établit ce que le territoire demande, ce que le marché peut absorber, ce que le projet coûte et ce que ses hypothèses de valorisation impliquent.**

Réduire 06 à un calculateur de coût de construction serait une erreur : l'intérêt de GeoData tient précisément à la possibilité de mettre en relation population, ménages, habitat, activité, emplois, équipements, accessibilité, immobilier et coûts. Trois niveaux de travail coexistent :

1. Intelligence économique territoriale, sans projet ni bâtiment : comprendre et comparer les territoires et leur évolution.
2. Étude de marché et programmation immobilière : identifier les segments de demande, l'offre, les prix, la concurrence, les usages et les hypothèses de commercialisation.
3. Faisabilité et arbitrage de projet : évaluer programme, coûts, revenus, trésorerie, financement, rentabilité, sensibilités et variantes.

Le module doit expliquer les conclusions, pas générer une note d'investissement opaque. Une donnée de population n'est pas une demande solvable ; un prix demandé n'est pas un prix de transaction ; un indice ne constitue pas un prix au m² ; une simulation de rentabilité n'est pas une garantie. La qualité des données et les limites de chaque méthode font partie du résultat.

Quatre modes : session libre, étude autonome durable, étude rattachée à un projet/variante, révision publiée. Aucun projet fictif, métré BIM ni passage préalable par 00/05 ne sont nécessaires pour analyser un territoire ou évaluer un programme hypothétique.

## 2. Architecture et indépendance

```mermaid
flowchart TD
 GD[GeoData : sources et versions] --> S06[06 Analyse économique]
 GD --> S05[05 Analyse de sites]
 GD --> S00[00 Sandbox]
 S05 -->|Contraintes, quantités de site, accessibilité| S06
 S00 -->|Hypothèses de surfaces et volumes| S06
 S01[01 Dessin et modélisation] -->|Programme et variante référencés| S06
 S04[04 Documentation et métrés] -->|Quantités qualifiées| S06
 EXT[Devis, enquêtes, prix, hypothèses déclarés] --> S06
 S06 -->|Objectifs et seuils| S00
 S06 -->|Arbitrages et programme proposé| S01
 S06 --> S03[03 Visualisation]
 S06 -->|Résultats et annexes| S04
 S06 --> P[Parcours V5]
```

La numérotation 06 est stable ; 02 reste BIM et coordination, et les 21 étapes de Parcours V5 ne changent pas. Les sept entrées 00–06 sont le catalogue de premier niveau cible ; les 45 modules annoncés ne constituent pas un inventaire nominatif vérifié (D1 §1.1). Les échanges sont volontaires, versionnés et non des dépendances de chargement des interfaces.

| Autorité | Information et responsabilité |
|---|---|
| GeoData | Sources originales, classification, qualité, droits, versions, référentiels, indicateurs et agrégats de prix source |
| 05 | Diagnostics spatiaux, incidences et quantités liées au site, scénarios étudiés |
| 00/01 | Géométrie expérimentale/architecturale et programmes dont ils sont auteurs |
| 04 ou producteur externe qualifié | Métrés constructifs et règles de quantité |
| 06 | Études de marché, périmètres économiques, hypothèses, affectation de prix, programme économique, valorisation, scénarios, résultats et interprétations |
| Compute Engine | Calculs déterministes, jobs, dépendances, cache et annulation |
| GDE / 3D Engine | Représentations géospatiales et spatiales des résultats, sans autorité sur les montants |
| Parcours | Décision humaine et référence à la révision acceptée ; assemblage du portfolio |

La saisie d'un coût propre à une étude relève de 06 ; un devis ou catalogue partagé doit être gouverné par un propriétaire désigné et référencé. Les données économiques territorialisées et réutilisables acquises auprès de fournisseurs relèvent de GeoData ; 06 ne doit pas créer de pipeline d'extraction concurrent. Les hypothèses propres au projet ne doivent pas remonter automatiquement comme des statistiques communes GeoData.

## 3. Capital de données GeoData : analyse spécifique à 06

Voir annexe A pour les 33 familles, les 15 domaines métier, les données concrètement repérées et les droits. Le registre universel permet une stratégie d'acquisition mais ne prouve pas une disponibilité locale. Le module doit afficher distinctement « jeu documentaire », « version publiée accessible », « couverture vérifiée », « adéquation à la méthode » et « exportable ».

| Donnée | Source identifiée dans le dépôt | Usage 06 | État et limite |
|---|---|---|---|
| Population, ménages, habitat, variables socioéconomiques | `MA-HCP-RGPH`, CSV/GeoJSON RGPH 2024, concepts HCP | Socle démographique, profils et besoins | Fichiers livrés ; vérifier publication, codes, dénominateurs et millésime ; pas de microdonnées individuelles |
| Population spatialisée | `worldpop-mar-population-2020` | Analyse de bassins et densités | Modèle 2020, pas équivalent au RGPH 2024 |
| Emplois et établissements | `MA-HCP-CEE`, `MA-HCP-BDS`, `MA-OMPIC` | Structure productive, emploi, créations d'entreprises | Références documentaires, acquisition et couverture à qualifier |
| Projections démographiques | `MA-HCP-PROJ` | Évolution prospective ménages et population | Référence documentaire ; projections à versionner, pas de croissance inventée |
| Activités et équipements | MTNRA 2022, OSM, OurAirports, USGS | Aménités, accessibilité, attractivité, filières | Inventaires présents ; pas de chiffre d'affaires, capacité ou effectifs déduits de points |
| Prix d'annonces immobilières | `MA-FEEN`, FeenWay Casablanca 30.10.2026 | Contexte de marché, médianes par segment | Agrégat publié livré ; vérifier accès ; pas de transaction ni couverture nationale |
| Valeurs vénales de référence | `MA-DGI` DGI/ANCFCC | Contexte fiscal/administratif si valide | Entrées bloquées dans registre prix ; validité/droits/géométrie à établir |
| Indice et volumes | `MA-IPAI`, BAM/ANCFCC | Évolution du marché et volume agrégé | Candidat dans registre prix ; série et droits à qualifier ; jamais prix au m² |
| Crédit et taux | `MA-BAM` | Hypothèses de financement contextualisées | Référence documentaire, pas d'offre ferme bancaire |
| Finances publiques, fiscalité, commerce | `MA-MEF`, `MA-OC`, HCP BDS | Contexte macro, scénarios de fiscalité et coûts | Références documentaires ; textes applicables et convention de date à établir |
| Coûts BTP | `MA-COST` MATNUHPV : indice du coût de construction des agglomérations | Actualisation de coûts si série et comparabilité qualifiées | Indice documentaire, pas de bordereau unitaire de travaux |
| Foncier et programme | ANCFCC, Taamir, 05 et relevés privés | Capacité, acquisitions, surfaces commercialisables | Pièces/règles/droits nécessaires ; pas de titre ni prix inventé |
| Énergie et ressources | GSA, GWA, OSM énergie/eau, candidats tarifs | Potentiel technique, OPEX et raccordements | Potentiel ≠ production de projet, tarif contractuel requis |
| Agriculture, tourisme, industrie | OSM, USGS, références MA-AGRI/TOUR/FISH | Études sectorielles selon programme | Inventaires et séries à qualifier ; pas de valeur ajoutée déduite de comptages |
| Références privées | `PRIVATE-STUDY`, devis, baux, enquêtes, notaires autorisés | Transactions comparables, coûts unitaires, recettes et hypothèses | Mandat, droits, représentativité et confidentialité explicites |

**Priorité HCP.** Pour les statistiques territoriales marocaines, utiliser les codes, concepts, unités et valeurs HCP qualifiés comme référence ; OSM/WorldPop apportent une géométrie ou une estimation complémentaire, sans remplacer silencieusement une population officielle. RGPH 2024 date de référence 1.09.2024 ; distinguer population légale, municipale et comptée à part. Les agrégats régionaux et communaux ne sont pas des observations à la parcelle. Prévoir la hiérarchie région → province/préfecture → commune → fraction/douar, et les arrondissements/cercle/wilaya selon correspondances réelles. Le dépôt contient des fichiers de douars, mais ni l'ensemble de ces relations fines ni des microdonnées exhaustives ne sont déclarés disponibles. Ne jamais sommer parents et enfants ni reconstruire des ménages individuels à partir d'agrégats.

## 4. Les quatre échelles et les bassins de marché

| Échelle | Question | Méthodes et sorties |
|---|---|---|
| Macro : pays/région | Conjoncture, croissance, emploi, crédit, construction | Séries, ratios, tendances et comparaisons |
| Méso : province/commune/quartier | Structure du marché, équipements, typologies et offre | Cartes, benchmarks, densités et indicateurs HCP |
| Micro : zone de chalandise/site | Accessibilité, demande pertinente, concurrence, contraintes | Zones isochrones ou rayons clairement distincts, inventaire, scénarios de captation |
| Projet : programme/variante | Coûts, recettes, financement, arbitrage | Modèle économique et financier versionné |

L'utilisateur définit un territoire administratif, un polygone ou une zone de chalandise. Un bassin réseau exige graphe, mode, vitesses/temps et hypothèses ; à défaut, un rayon est une distance directe et ne doit pas s'appeler isochrone. Les bassins se recouvrant ne sont pas additionnés ; pour un total, union ou partition. Quand des données HCP n'existent qu'à l'unité administrative, proposer : (a) unités entières et exactes ; (b) estimation par intersection pondérée par surface, explicitement grossière ; (c) pondération spatialisée selon modèle de population qualifié. Conserver agrégat officiel, estimation, méthode et incertitude séparément ; ne pas publier une estimation fine comme recensement. Pas de cartographie de profils sensibles à l'échelle d'un ménage ; agrégation et suppression de cellules à risque selon règles de confidentialité à valider.

## 5. Catalogue fonctionnel : seize familles d'analyses économiques

Le découpage en 16 familles est une proposition nouvelle, symétrique au catalogue ASP de 05. Il approfondit les six fonctions économiques de D1 §13.2 sans confondre famille d'analyse et module indépendant. Chaque méthode porte identifiant, version, entrées requises, seuils, unité, qualification, résultat, domaine de validité et recette.

| ID | Famille et opérations | Résultat / condition |
|---|---|---|
| ECO-01 | Territoire économique : sélection de périmètre, unités, benchmarks, inventaire sources | Fiche de territoire et matrice de disponibilité |
| ECO-02 | Démographie : population, âge, croissance comparable, densité et projections | Pyramides, séries, cartes ; pas de projection sans hypothèse |
| ECO-03 | Ménages, habitat et logement : taille, typologies, occupation, conditions d'habitat | Segmentation et besoins observés ; besoin ≠ achat |
| ECO-04 | Emploi, entreprises, activités, filières : établissements, actifs, emplois, concentration | Structure productive, spécialisation, évolution si données suffisantes |
| ECO-05 | Revenus, solvabilité et accessibilité financière : revenu, effort locatif, capacité d'achat scénarisée | Distribution agrégée, scénarios ; ne pas imputer revenu à partir de l'adresse |
| ECO-06 | Équipements, accessibilité et attractivité : services, réseaux et temps d'accès | Bassins, densités de services et accessibilité ; pas de causalité prix supposée |
| ECO-07 | Offre, parc et concurrence : existant, annonces, neuf, projets et pipeline documenté | Inventaire par segment, stocks et lacunes ; pas de doublons |
| ECO-08 | Prix, transactions, loyers et tendances : comparables, médianes, indices | Observations/agrégats/transactions/références séparés, période et unité |
| ECO-09 | Demande, absorption et chalandise : besoins, solvabilité, captation, ventes/location | Scénarios quantifiés et hypothèses testables, non prévision garantie |
| ECO-10 | Opportunités et programmation : mix d'usages, surfaces, tailles, phases | Programme économique candidat et exigences vers 00/01 |
| ECO-11 | Foncier et incidences du site : acquisition, terrassement, accès, réseaux, mesures | Valorisation traçable des quantités 05 et coûts de site |
| ECO-12 | Coût de construction et CAPEX : ratios, métrés, prix, prestations, provisions | Estimation hiérarchisée, périmètre et couverture explicites |
| ECO-13 | Exploitation et cycle de vie : charges, entretien, renouvellements, énergie | OPEX, NOI et coût actualisé selon convention, exclusions déclarées |
| ECO-14 | Valorisation, revenus et commercialisation : vente, location, mix, rythme | Recettes prévisionnelles, calendrier et valeur résiduelle hypothétique |
| ECO-15 | Financement, trésorerie et rentabilité : dette, fonds propres, flux, VAN/TRI | Plan financier, liquidité et ratios ; pas de comptabilité ni engagement bancaire |
| ECO-16 | Risques, sensibilités et comparaison : variantes, stress, seuils, synthèse | Scénarios, diagrammes, dossier d'arbitrage et réserves |

Une famille peut être explorée sans les autres. Une étude sans projet s'arrête éventuellement à ECO-01–09 ; un projet avec un programme et un métré mais sans étude de marché peut réaliser ECO-11/12, tandis que sa valorisation restera incomplète. Pas de faux taux de complétude global obtenu en moyennant des familles non applicables.

## 6. Interface : six onglets et workspace propre à 06

| Onglet proposé | Actions et contenu | État sauvegardé |
|---|---|---|
| 1. Territoire & Sources | Choix de périmètre, référentiels, millésime, disponibilité, imports qualifiés | Sources et emprises |
| 2. Économie & Marché | ECO-01–09, tableaux de bord, segmentation, comparables, cartes, demande | Indicateurs, filtres analytiques, méthodes |
| 3. Programme & Valorisation | Mix, surfaces, vente/location, prix retenus, rythme, foncier | Scénarios et recettes |
| 4. Coûts & Exploitation | CAPEX/OPEX, métrés, affectation de prix, provisions, cycle de vie | Estimations et couverture |
| 5. Finances & Scénarios | Trésorerie, financement, rentabilité, sensibilités et comparateur | Conventions, flux, résultats et stress |
| 6. Synthèse & Publication | Conclusions, preuves, rapport, exports, transfert vers 00/01/03/04/Parcours | Rapport, validation, manifeste |

Disposition proposée : bandeau étude, périmètre, scénario, date de valeur, devise, statut et sauvegarde ; panneau gauche familles, filtres, hypothèses ; espace central carte/tableau/graphique/flux ; inspecteur droit provenance de la cellule, règle de calcul, unité, alertes ; comparateur bascule A/B. Les valeurs sources en lecture seule sont distinguées des hypothèses éditables ; afficher l'ancienne valeur, la nouvelle valeur et l'auteur d'une substitution. Aucun glissement de curseur ne modifie une publication figée. Sur mobile, panneau accessible sans 3D, tableaux navigables au clavier, graphiques doublés de valeurs. Prévoir une maquette HTML interactive, équivalente à celle recommandée pour 05 ; non réalisée dans ce concept.

## 7. Dictionnaire d'indicateurs territoriaux et économiques

Les formules ci-dessous sont proposées, avec sources et conventions paramétrables. Chaque valeur possède une période, une unité, un territoire, un univers statistique, un dénominateur, une méthode et un statut. Les ratios de sous-groupes sont recomposés depuis leurs numérateurs/dénominateurs, pas moyennés sans pondération.

| Indicateur | Calcul / convention | Garde-fou |
|---|---|---|
| Densité | Population / km² | Même emprise et millésime explicités |
| Variation annuelle moyenne | (P1/P0)^(1/n) − 1 | P0 > 0, n > 0, contours harmonisés |
| Taille moyenne ménage | Population du champ ménage / nombre de ménages | Ne pas diviser automatiquement population légale par ménages |
| Part d'une classe d'âge | Effectif classe / population du champ | Classes exclusives et inconnues |
| Taux activité | Actifs / population de référence admissible | Définition HCP, âge et période |
| Taux chômage | Chômeurs / actifs | Ne pas diviser par population totale |
| Densité établissements | Nombre d'établissements / km² ou 1 000 habitants | Dénominateur et unité affichés ; couverture |
| Quotient de localisation | (emploi secteur/emploi local) / (emploi secteur/emploi référence) | Même classification et période ; effectifs disponibles |
| Taux de vacance | Logements vacants / parc de référence | Définition, date, unités et parc comparables |
| Services pour 1 000 habitants | Nombre d'objets qualifiés / population × 1 000 | Objets ≠ capacité, doublons évités |
| Effort locatif | Loyer + charges retenues / revenu disponible du ménage | Revenus observés/estimés séparés ; convention de charges |
| Prix/revenu | Prix d'un logement type / revenu annuel du ménage | Segment, surface et revenu comparables |
| Prix unitaire vente | Prix total / surface de base déclarée | Parcelle ≠ habitable ≠ construite ≠ vendable |
| Stock disponible / absorption | Stock comparable / ventes ou locations par période | Stock et flux qualifiés ; dénominateur positif |
| Taux d'absorption | Unités commercialisées sur période / stock de départ (cohorte définie) | Séparer nouveaux apports, retraits, doublons |
| Rendement brut | Loyer annuel potentiel / prix d'acquisition choisi | Frais et charges exclus explicitement ; rendement brut ≠ net |
| Rendement net opérationnel | NOI annuel / valeur ou coût défini | NOI et dénominateur compatibles |

Prévoir unités fraction/% distinctes dans les contrats. Pour une série monétaire, préciser prix nominaux/réels, devise et date de référence. Pour une donnée absente, conserver `null` et le motif. Un zéro mesuré, une donnée non publiée, une cellule supprimée et un territoire hors couverture ont des sens différents. Les seuils statistiques (minimum d'effectifs, confidentialité, robustesse) sont configurés par méthode et source ; aucun seuil universel arbitraire n'est imposé.

## 8. Analyse des prix immobiliers : capital natif à réutiliser

Le modèle `packages/geodata-model/src/prix/types.ts` sépare deux couches `officielle` et `annonces`. Il définit vente/location, dix types de biens (appartement, maison, villa, terrain, bureau, local-commercial, studio, immeuble, ferme, autre), états ancien/récent/neuf ou inconnus, bases de surface habitable/construite/vendable/parcelle/inconnue, périodes total/jour/semaine/mois/an, devise ISO 4217 et états d'indisponibilité. Les statistiques natives admettent actuellement MAD seulement. La conversion multi-devises serait une extension de 06 avec source datée, sans affaiblir les garde-fous GeoData. Le code contient également des modules de statistiques, déduplication, rattachement, agrégats publiés et comparaison (présence constatée dans l'arbre ; détail des algorithmes à vérifier en ECO-L00).

### 8.1 Registre prix et disponibilité réelle

| Référence du registre prix | État du fichier au 31.10.2026 | Décision 06 |
|---|---|---|
| FeenWay baromètre | Active | Consommer uniquement agrégats publiés autorisés |
| FeenWay API internes | Bloquée | Aucune extraction ni réutilisation d'annonces |
| Mubawab annonces | Bloquée | Attendre autorisation/licence |
| Avito annonces | Bloquée | Attendre API/licence autorisées |
| Sarouty, Masaken, Agenz, Yakeey, Wafa Immobilier | Candidate | Qualification préalable |
| DGI Casablanca | Bloquée | Ne pas traiter copies anciennes comme référence actuelle |
| Référentiel DGI–ANCFCC 2019 | Bloquée | Document, droits et validité à établir |
| IPAI BAM–ANCFCC | Candidate | Indices et volumes uniquement après qualification |
| Notaires–Yakeey | Bloquée | Pas de données accessibles/licence établies |

Les deux couches natives sont conservées. De futures séries de **transactions effectivement constatées** ou d'indices sont des produits distincts, soumis à contrat d'extension, et non injectés comme annonces ou comme valeurs administratives. Une estimation de 06 est une hypothèse ou un dérivé N07, jamais une transaction enregistrée.

### 8.2 Cas concret FeenWay — test d'intégration documentaire

Fiche `feenway-barometre-casablanca.json` : relevé du 30.10.2026, annonces du 28.02 au 30.10.2026, rattachement commune HCP 6141010. Elle indique pour les appartements une médiane publiée de vente de **14 000 MAD/m²**, 16 802 annonces ; tendance −9,8 % selon comparaison des fenêtres de 90 jours définies par le fournisseur ; loyer médian **8 500 MAD/mois**, 25 431 annonces. Ce sont des prix demandés, des agrégats de source unique et des effectifs d'annonces (doublons possibles), non des transactions/biens uniques. Ne pas utiliser ces montants comme prix par défaut de P.118, d'un autre segment ou d'une autre ville. Les valeurs de quartiers commerciaux sont servies en tableau sous la commune : la fiche qualifiée ne dispose pas de limites publiées pour ces quartiers. La couche provisoire séparée ne permet pas d'outrepasser cette limite.

Attribution exacte selon la fiche : Source : FeenWay — https://www.feenway.com/prix-immobilier/casablanca ; date, ville, segment, effectif et modifications ; droits de la fiche sur le baromètre uniquement. Vérifier les droits courants au moment du calcul/export. Ne pas cumuler agrégat et portails amont. Ne jamais recalculer une médiane globale à partir de médianes locales sans observations ou méthode justifiée, ni déduire un rendement fiable en divisant deux médianes de populations différentes sans surface et appariement cohérents.

### 8.3 Méthode des comparables et prix d'étude

Filtres : géographie qualifiée, date, usage, état, transaction, base de surface, devise, période, qualité. Si données d'observation autorisées : déduplication, contrôles d'unités, dispersion, médiane/quartiles, effectif et exclusions. Utiliser la méthode existante lorsqu'elle est applicable ; ne pas recoder un pipeline GeoData. Si uniquement agrégat publié : conserver ses chiffres et ses limites. Une valeur officielle à fourchette, conditionnelle ou terrain + construction reste structurée conformément au modèle source ; ne pas la réduire arbitrairement à un point.

Le prix retenu pour un scénario est une hypothèse distincte : origine, valeur source, ajustement, raison, date et auteur. Ajustements de surface, état, localisation ou période nécessitent preuve et méthode. Une remise de négociation est un paramètre de scénario, pas un fait. Une analyse par capitalisation, comparables ajustés ou résiduel foncier peut être proposée ultérieurement, sans prétendre remplacer une expertise réglementée.

## 9. Demande immobilière et programmation : modèle explicable

La demande comporte quatre notions différentes : besoin démographique, préférence/usage, capacité financière, décision d'achat/location. Le modèle n'en confond aucune. Un marché cible est défini par type de produit, zone, horizon, ménages/entreprises pertinents et hypothèses sourcées. Les segments commerciaux ne doivent pas être inférés à partir de catégories sensibles ou d'informations individuelles.

Pipeline de scénario résidentiel : stock actuel qualifié → variation de ménages → besoin additionnel éventuel (renouvellement/déficit/relocalisation, sans recouvrement) → part correspondant au segment → part solvable selon méthode et données → part de captation proposée → calendrier d'absorption et contraintes de capacité. En l'absence de revenu ou transactions, ne pas annoncer une demande solvable observée. Le modèle de demande peut rester partiel.

Exemple synthétique, non données réelles : 1 000 ménages supplémentaires sur une période, 30 % correspondant au segment, 40 % solvables selon une hypothèse, captation 10 % : 1 000 × 0,30 × 0,40 × 0,10 = 12 unités potentielles sur la période. Les taux conditionnels et leur ordre sont explicites. Vérifier qu'un même ménage ne se retrouve pas dans deux segments exclusifs. Comparer 5/10/15 % de captation, non présenter 12 comme prévente certaine.

Pour commerces/bureaux/logistique/hôtels, adapter l'unité et le modèle : emploi sectoriel et surface par poste, dépenses/zone et taux de captation, capacité hôtelière/nuitées, flux de transport et clientèle, contraintes de desserte. Chaque modèle demande ses propres données ; pas de transposition mécanique du modèle résidentiel.

Sortie ECO-10 : programme économique proposé (typologies, nombre d'unités, surfaces brutes/utiles/vendables, mix, phases, prix hypothétiques, exigences et limites). Le modèle 01 reste propriétaire du programme architectural adopté ; l'acceptation du programme 06 est un acte explicite. Les métrés réels remplacent les hypothèses seulement après comparaison de versions.

## 10. Foncier, métrés, estimation CAPEX et coûts de site

### 10.1 Les quatre niveaux d'estimation proposés

| Niveau | Base | Usage et limite |
|---|---|---|
| E-Est 0 | Enveloppe globale déclarée | Cadrage grossier, postes non décomposés |
| E-Est 1 | Surfaces/programme × ratios | Faisabilité préliminaire, base de surface explicite |
| E-Est 2 | Quantités par élément/lot | Estimation affinée, méthodes de métrés et exclusions |
| E-Est 3 | Métrés détaillés, devis, offres qualifiées | Comparaison de coûts documentés, aucune garantie de prix final |

Cette échelle d'estimation proposée est indépendante des niveaux E0–E3 de SU-6. Un modèle LOD 300 n'implique pas automatiquement une estimation E-Est 3. La maturité dépend de la couverture des quantités, des prix et du périmètre.

### 10.2 Dictionnaire et calcul de coûts

Postes proposés : acquisition foncière et frais ; études et honoraires ; préparation, démolition, dépollution et terrassement ; structure ; enveloppe ; second œuvre ; équipements techniques ; réseaux et raccordements ; aménagement extérieur ; taxes et frais ; provisions et aléas ; commercialisation et financement. La nomenclature et la fiscalité sont configurables selon le pays et le projet, sans imposer un standard non validé. Chaque poste dispose d'un code, d'une catégorie, d'une règle d'inclusion/exclusion, d'une quantité, unité, prix, date, devise, source, régime de taxes et qualité.

`Coût direct poste = quantité × prix unitaire` si les dimensions sont compatibles. Le coût global additionne des périmètres disjoints et les provisions explicites. Une prestation incluse dans un ratio global ne doit pas être ajoutée une seconde fois comme ligne détaillée. Une ligne de métré peut provenir de 04 ou d'un import qualifié ; 06 ne réécrit pas sa quantité. Un ajustement propre au scénario conserve la quantité d'origine, l'ajustement, le motif et la portée. Les éléments de fédération Arch/Structure suivent la règle de responsabilité de 04.

Les quantités de site issues de 05 (m³ déblai/remblai, m² revêtement, distances réseau, surfaces affectées) sont valorisées uniquement avec règle compatible, prix et hypothèses (foisonnement, évacuation, transport, traitement, réemploi séparés). Le déblai n'est pas automatiquement réutilisable en remblai ; coût d'une mesure environnementale dépend d'une solution définie. Une estimation par surface ne fournit pas un métré détaillé fictif.

Prix historiques : `Prix à date cible = prix de base × indice cible / indice de base` uniquement pour une série pertinente, même base et périmètre, indice positif. Convertir une devise par taux daté et sens de cotation documenté. Conserver montant original et transformé. TVA récupérable/non récupérable, taxes incluses/exclues, frais de vente et financement doivent être traités selon convention explicite ; aucune règle fiscale supposée universelle.

## 11. OPEX, énergie et coût du cycle de vie

Pour une stratégie de détention : exploitation, maintenance, gestion, assurances, énergie, eau, taxes, vacance, impayés et renouvellements selon responsabilité contractuelle. Distinguer charges payées par propriétaire, récupérables et payées par locataire ; éviter de compter simultanément une refacturation et une réduction de charge. Les provisions de renouvellement ont une temporalité et ne sont pas automatiquement des charges NOI.

Un potentiel photovoltaïque issu de GeoData ne suffit pas à produire une facture d'énergie : besoin énergétique, surface, rendement, contraintes, production de projet, profil de consommation, tarif, dégradation et règles d'autoconsommation doivent être qualifiés. Les résultats 05 peuvent alimenter l'analyse, sans transformer une étude solaire géométrique en simulation énergétique.

`NOI = recettes opérationnelles effectives − charges opérationnelles du propriétaire`, périmètre défini ; hors service de dette et dépenses de capital selon convention choisie. `LCC = investissement initial + somme des coûts futurs actualisés − valeur résiduelle actualisée` pour horizon et taux annoncés. Distinguer CAPEX de construction, CAPEX de renouvellement, OPEX, coût financier. Comparer deux variantes à même horizon, qualité de service et convention réelle/nominale. Aucun double comptage d'économies d'énergie entre une charge réduite et une recette séparée.

## 12. Recettes, valorisation et commercialisation

Trois stratégies : vente, détention locative et mixte. Pour la vente : surfaces vendables ou unités × prix retenus, rythme de vente et encaissements, remises, frais et taxes explicitement affectés. Pour la location : unités × loyers et périodes, calendrier de mise en service, occupation, franchises, impayés et indexation ; loyer au m²/mois exige surface compatible. Les ventes prévues ne peuvent excéder le stock disponible par phase. Ne pas comptabiliser à la fois un bien vendu et ses loyers après transfert. Une valeur terminale doit correspondre aux seuls actifs encore détenus, et à des hypothèses cohérentes de sortie.

Valorisation indicative par capitalisation : `Valeur = NOI stabilisé / taux de capitalisation`, taux > 0, avec convention et comparables sourcés ; alternative par flux actualisés. Valeur résiduelle foncière : résoudre le prix d'acquisition maximum satisfaisant une contrainte de résultat ou de VAN, en incluant tous les frais dépendants du prix et le calendrier. Le « prix du terrain acceptable » est un résultat de scénario, pas une valeur de marché observée. La marge sur coût et sur chiffre d'affaires sont deux ratios différents.

## 13. Compute Engine financier : méthodes et conventions

Le moteur reçoit des flux neutres et des paramètres, indépendamment de React et de l'interface 06. Implémenter des calculs purs, versionnés et testables ; réutiliser le Compute Engine pour ordonnancement, annulation et cache. Tous les montants persistés suivent une stratégie décimale contrôlée (précision métier, arrondi à l'affichage et politique monétaire), sans multiplier des erreurs binaires de flottants. Calendrier mensuel ou daté, convention de fin/début de période explicite ; mêmes conventions dans le tableau et les graphiques.

| Mesure | Définition | Contrôle |
|---|---|---|
| Résultat projet | Recettes − coûts du périmètre retenu | Inclure/exclure financement et fiscalité explicitement |
| Marge sur CA | Résultat / recettes | Recettes > 0 |
| Marge sur coût | Résultat / coûts | Coûts > 0 |
| VAN | Somme CF_t/(1+r)^t, y compris t=0 | Taux et périodicité cohérents, r > −1 |
| TRI | Taux annulant la VAN des flux | Détecter absence ou multiplicité de racines ; pas de taux forcé |
| TRI daté | Taux annulant VAN selon dates et convention annuelle | Jours et convention annoncés ; même base pour tous scénarios |
| Retour sur fonds propres | Résultat ou distribution / fonds propres selon convention | Distinguer multiple de capital et taux annualisé |
| Multiple de capital | Distributions cumulées / apports cumulés | Apports > 0, horizon déclaré |
| Payback | Première date où flux cumulés atteignent le seuil | Préciser actualisé/non et absence si jamais atteint |
| DSCR | Flux disponible pour service dette / service de dette | Définition CFADS et période ; non applicable si dette nulle |
| LTV | Dette / valeur de référence | Valeur et date de référence identifiées |
| LTC | Dette / coût de référence | Coûts retenus et exclusions |
| Besoin maximal de liquidité | Déficit maximal du cumul avant financement, selon convention | Calendrier et sources de financement distincts |
| Seuil de rentabilité | Prix, occupation ou quantité rendant le résultat/objectif égal à zéro | Préciser objectif, contraintes et non-linéarité |

Séparer flux projet sans levier et flux fonds propres après financement. Financement : tirages, intérêt sur encours selon convention, commissions, amortissement, maturité, solde et refinancement éventuel. Identité de contrôle : encours fin = encours début + tirages − remboursements de principal ; intérêts séparés sauf capitalisation explicite. Trésorerie : solde début + encaissements − décaissements = solde fin. Détecter déficit non financé, dépassement de plafond de crédit, incompatibilité maturité/calendrier. Ne pas déduire une offre bancaire à partir d'un taux macro BAM. Un taux nominal annuel converti en taux mensuel selon convention ; pour taux effectif annuel, `(1+r)^(1/12)−1`. Ne pas mélanger flux réels et taux nominaux ; préciser inflation et escalade de prix.

## 14. Démonstrateurs chiffrés de recette

Les valeurs suivantes sont **entièrement synthétiques** : fixtures de test, pas estimation de projet ou prix recommandé.

### 14.1 Comparaison de deux programmes

| Poste | Variante A (MAD) | Variante B (MAD) |
|---|---:|---:|
| Foncier + frais | 3 000 000 | 3 000 000 |
| Construction | 6 000 000 | 5 600 000 |
| Site et raccordements | 600 000 | 400 000 |
| Études et autres frais | 400 000 | 400 000 |
| Provision | 500 000 | 500 000 |
| Total hors financement/taxes supplémentaires | 10 500 000 | 9 900 000 |
| Recettes (1 000 m² × 13 000 ; 900 m² × 13 000) | 13 000 000 | 11 700 000 |
| Résultat du périmètre | 2 500 000 | 1 800 000 |
| Marge sur CA | 19,23 % | 15,38 % |
| Prix de vente d'équilibre, à coûts constants | 10 500 MAD/m² | 11 000 MAD/m² |

B économise 600 000 MAD mais perd 1 300 000 MAD de recettes, d'où une baisse de résultat de 700 000 MAD. Ne pas assimiler l'économie de construction à une meilleure faisabilité. Si un coût manquant est obligatoire, afficher total partiel et résultat incomplet plutôt qu'une marge favorable. Pour A, stress prix −10 % et construction +10 %, toutes autres hypothèses constantes : recettes 11,7 M, coût 11,1 M, résultat 0,6 M. La provision est fixe dans cette fixture ; une règle proportionnelle produirait un autre résultat.

### 14.2 Flux simplifiés

Investissement t0 = −100 ; flux t1 = 60 ; flux t2 = 60 ; taux annuel 10 %. VAN = −100 + 60/1,1 + 60/1,1² ≈ 4,13 ; TRI ≈ 13,07 %. Avec flux tous négatifs, TRI non défini. Avec flux −100, +230, −132, deux TRI positifs (10 % et 20 %) : afficher ambiguïté, pas un résultat choisi arbitrairement. Tester aussi période nulle, taux −100 %, montants manquants, calendrier irrégulier et absence de dette.

### 14.3 Liaison site et économie

Jeu synthétique : 05 fournit 1 000 m³ de déblai A et 600 m³ B ; tarif d'une prestation précisément définie 100 MAD/m³. Coûts 100 000 et 60 000 MAD, différence 40 000 MAD. Si un prix de terrassement global couvre déjà la prestation, le calcul refuse l'addition ou demande son remplacement explicite. Le prix est hypothétique, aucun volume P.118 n'en est inféré.

## 15. GDE, graphiques, Colorgram et cartographie économique

06 exploite les cinq familles économiques du catalogue GDE de 05 (population, densité, activités, prix immobiliers, demande immobilière), ainsi que situation, localisation, usage des bâtiments, occupation du sol, accessibilité, isochrones, équipements et synthèse multicritère. Le catalogue GDE de 36 familles reste commun ; les graphiques économiques non spatiaux sont des composants de représentation, pas un GDE concurrent.

| Représentation proposée | Utilité et règle |
|---|---|
| Choroplèthes | Densités, taux, valeurs normalisées ; pas de comparaison trompeuse de totaux sur surfaces inégales |
| Symboles proportionnels / points | Effectifs et établissements ; clusters explicites, pas de heatmap interprétée comme observation exhaustive |
| Isochrones et zones de chalandise | Concurrence et bassins ; mode, graphe et coût de déplacement documentés |
| Pyramide et barres empilées | Âges, ménages, segments et mix ; valeurs inconnues identifiées |
| Séries temporelles | Indices, démographie, prix ; ruptures de séries et bases explicites |
| Boxplots / histogrammes | Distribution de prix si observations autorisées ; pas de quartiles inventés depuis une médiane |
| Cascade coûts/recettes | Expliquer écarts et postes, rapprocher exactement du total |
| Flux de trésorerie et dette | Encaissements/décaissements, cumul, tirages, déficits |
| Tornado / matrice de stress | Sensibilités selon bornes choisies et hypothèses |
| Pareto et comparateur | Variantes coût/recettes/risques et contraintes non satisfaites |
| Vue 3D économique facultative | Affecter couleurs de résultat aux zones/objets autorisés, sans modifier matière ni géométrie |

Colorgram natif : palettes persistantes, verrous, légendes, classes et affectations sémantiques. Changer une couleur ne déclenche pas de calcul. La couleur de risque ou de prix doit rester lisible et doublée d'un texte ; fond sous restriction non exporté. Une carte/tableau/graphique/rapport utilisent exactement le même résultat versionné. Afficher dates, unités, dénominateurs et lacunes dans chaque restitution.

## 16. Risque, scénarios et comparaison multicritère

Scénarios déterministes de base : prudent, central, favorable, définis par l'utilisateur (pas de taux de marché présupposé), et variantes d'implantation/programme. Paramètres : prix, absorption, vacance, coût, délais, taux, inflation, raccordements et coûts d'adaptation. Matrice à deux variables et analyse univariée ; tester rupture de financement et durée de chantier. Le classement doit distinguer rentabilité, besoin en capital, risque, contraintes physiques/réglementaires et adéquation à la demande.

Scénarios probabilistes ultérieurs : distributions justifiées, dépendances/corrélations, graine, nombre d'itérations, méthode et convergence ; résultats P10/P50/P90 clairement définis selon variable et sens favorable. Ne pas appeler une fourchette de trois hypothèses « intervalle de confiance ». Ne jamais attribuer une probabilité arbitraire à un risque géotechnique ou administratif faute de source. Une contrainte réglementaire non levée ne doit pas être compensée par un TRI élevé. Une donnée inconnue bloque ou rend partielle la méthode ; pas d'imputation silencieuse.

Comparaison A/B : même devise/date, fiscalité, surface, horizon, périmètre coûts/recettes, méthode, convention financement ; les différences volontaires sont affichées. Décomposition de l'écart par prix, quantité, mix, calendrier et autres hypothèses, avec ordre de décomposition ou méthode symétrique déclaré (terme d'interaction non occulté). Le score éventuel documente normalisation, poids, données manquantes, critères éliminatoires et sensibilité. Aucune recommandation automatique si comparabilité insuffisante.

## 17. Contrats de données, modèle métier et API cibles

Réutiliser l'évolution de `geodata.reference-site/1` définie conjointement avec 05. La version existante est un renvoi ponctuel avec six rubriques, versions/empreintes et exclusions ; elle ne transporte pas les valeurs privées et exige droits de partage/export, notamment la capacité prix-exporter (S11). Ne pas modifier ces exclusions pour faciliter 06. Prévoir lecture autorisée de données territoriales par version et référence privée à portée contrôlée ; une étude économique sans site n'a pas besoin de géoréférence fictive.

Modèle illustratif, identifiants proposés, à valider avec les contrats Studio :

```ts
type EconomicStudy = {
  id: string; ownerId: string; projectId?: string; revisionId: string;
  territoryRefs: RevisionRef[]; siteStudyRefs: RevisionRef[];
  sourceRefs: QualifiedSourceRef[]; scenarios: EconomicScenario[];
};
type EconomicScenario = {
  id: string; revisionId: string; programRef?: RevisionRef;
  quantityRefs: RevisionRef[]; priceAssignments: PriceAssignment[];
  assumptions: EconomicAssumption[]; conventions: EconomicConventions;
  costLines: CostLine[]; revenueLines: RevenueLine[]; finance?: FinancePlan;
};
type EconomicAssumption = {
  id: string; variable: string; value: string | null; unit: string;
  sourceRef?: RevisionRef; nature: 'observed' | 'published' | 'estimated' | 'scenario';
  rationale: string; asOf: string; range?: [string, string];
};
type EconomicResult = {
  id: string; revisionId: string; methodVersion: string; inputHash: string;
  indicators: IndicatorValue[]; cashflowRefs: string[]; artifactRefs: string[];
  coverage: Coverage; warnings: string[]; executionState: string;
  freshness: string; reviewState: string;
};
```

`EconomicConventions` : devise, date de valeur, nominal/réel, bases de surfaces, taxes, périmètre des coûts, horizon, périodicité, taux et méthode d'arrondi. `PriceAssignment` : source, version, unité, date, valeur d'origine, valeur retenue, ajustement, justification ; `CostLine` : code, quantité référencée, prix, inclusions/exclusions, statut et couverture. `RevenueLine` : unité de commercialisation, calendrier et quantité disponible. `IndicatorValue` : valeur décimale ou null, unité, numérateur/dénominateur si applicable, méthode, précision et statut.

Flux d'entrée 05→06 : `siteStudyRef`, `scenarioRef`, quantités physiques, méthode, unité, périmètre, qualité et réserves. 04→06 : `quantitySetRef`, modèle/révision, règles de calcul, objets, unités, exclusions et règles de dédoublement. 00/01→06 : `programRef`, surfaces par définition et statut exploratoire/qualifié. Sortie 06 : rapport et résultats référencés, programme candidat, coûts par périmètre, hypothèses, valeurs unitaires, flux, risques et décision de revue ; aucune réécriture automatique du modèle source.

API cibles (noms logiques, pas routes déjà existantes) : créer/ouvrir étude autonome, qualifier sources, importer quantités/prix en zone de préparation, réviser scénario avec `requestId`/`baseRevisionId`, lancer/annuler calcul, consulter provenance d'une cellule, comparer, publier et transférer. Imports CSV/XLSX : mapping explicite de colonnes, devise, séparateur décimal, unité, période, prévisualisation, validation ligne à ligne, rejet des unités ambiguës, rapport de pertes et doublons ; pas de formule exécutable arbitraire issue d'un tableur.

## 18. Architecture technique, stockage et sécurité

Monolithe modulaire, workspace chargé à la demande, modèle économique pur indépendant du DOM. Mutualiser bibliothèques GeoData pour classifications, codes, droits et agrégats prix ; module 06 pour méthodes économiques propres. PostGIS pour intersections, bassins, rattachements et agrégations spatiales ; calculs financiers et statistiques dans fonctions pures, workers ou traitements serveur selon taille et confidentialité. Ne pas transférer un corpus de recensement complet ou des observations privées vers le navigateur pour une simple médiane. Pas de troisième file de jobs, cache ou moteur cartographique. Les services communs ne connaissent pas les écrans métier.

Persistance : étude autonome avec owner/ACL et projet optionnel ; scénarios et révisions immuables, résultats référencés, styles séparés, import original et mapping sous droits ; historique et conflits explicites. Cache durable par SHA-256 sur entrées canonisées, version/méthode, devise/date, paramètres, géographie et portée d'autorisation. La clé locale FNV-1a de session décrite dans D1 n'est pas une preuve durable. Recalcul ciblé par dépendance : modifier palette ≠ calcul ; prix modifié ≠ modification du métré ; métré ou taux adopté ≠ réécriture d'une publication historique. Terminaison tardive d'un ancien job ne remplace jamais le résultat courant.

Droits d'usage revérifiés côté serveur à chaque lecture, calcul, export, partage et accès au cache. Respect D-GD-29 et restrictions des fonds D-GD-32. Isoler les devis privés, données de transactions et hypothèses sensibles par compte/organisation/projet ; ne pas injecter dans la base commune. Minimiser les informations personnelles ; données agrégées et contrôles de cellules rares selon politique documentée. Retrait de droit invalide accès au résultat dérivé lorsque nécessaire. Le droit de calcul ne présume pas droit de publication. Import de CSV protégé contre injection de formules à l'export et tailles excessives. Mécanismes de revue et décisions réutilisés, pas de nouveaux rôles accordés par une valeur client.

Performance : benchmark sur corpus HCP, séries temporelles, scénarios et métrés synthétiques puis réels autorisés ; requêtes agrégées côté serveur, pagination, budgets, annulation et déduplication. Mesurer latence d'ouverture, recalcul, mémoire, exactitude et parallélisme avant de fixer les seuils. Les estimations simples fonctionnent sans moteur 3D complet. L'exploitation du VPS doit respecter les limites des services existants.

## 19. Cycle de vie, rapport et publication

```mermaid
flowchart LR
 A[Brouillon] --> B[Sources, périmètre et conventions]
 B --> C{Entrées suffisantes ?}
 C -->|Non| D[Partiel ou bloqué]
 D --> B
 C -->|Oui| E[Calcul versionné]
 E --> F[Comparaison et revue]
 F -->|Correction| A
 F -->|Acceptation| G[Publication autorisée]
 G --> H[Nouveau prix, source ou métré]
 H -->|Adoption explicite| A
```

États indépendants : couverture, exécution, actualité, revue, diffusion. Un calcul terminé n'est pas une étude validée. Un nouveau jeu de prix disponible annonce une actualisation possible ; son adoption explicite invalide les dépendants. Une révision publiée reste figée, sous réserve des droits de restitution. L'approbation d'une révision ne s'étend pas à la suivante.

Rapport autonome : (1) mission, territoire, programme et horizon ; (2) sources, qualité et lacunes ; (3) démographie, ménages, économie/emploi ; (4) marché, prix, offre, demande et concurrence ; (5) programme proposé ; (6) foncier, CAPEX/OPEX, coûts de site ; (7) hypothèses de recettes ; (8) trésorerie et financement ; (9) résultats et sensibilités ; (10) comparaison, limites, recommandation conditionnelle et décisions ; (11) annexes de provenance, unités, méthodes, révisions et attributions. Les sections non applicables ou non calculables sont identifiées. Aucun rapport chiffré ne masque une entrée obligatoire absente.

Exports cibles : PDF avec tableaux et graphiques, CSV des indicateurs/flux avec unités et statuts, XLSX avec hypothèses et calculs contrôlables (recalcul indépendant à tester), JSON du manifeste et résultats admissibles, GeoJSON des résultats agrégés autorisés, SVG/PNG de diagrammes. 04 compose le dossier officiel ; 03/C2 présente les résultats. Les fichiers exportés ne doivent contenir ni données privées interdites, ni formules dangereuses, ni arrière-plan cartographique non autorisé.

## 20. Correspondance avec Parcours V5

| Étape Parcours inchangée | Contribution du module 06 |
|---|---|
| 01 Parcelle/Site | Données foncières et contexte économique du site |
| 02 Réglementation | Conséquences économiques des contraintes qualifiées, aucune interprétation juridique autonome |
| 03 Marché/Demande | Étude économique et immobilière territoriale, segments, concurrence, demande et limites |
| 04 Idée/Stratégie | Programme économique, mix, cible, positionnement et hypothèses |
| 05 PMO | Budget d'études, données et devis à obtenir, dépendances |
| 06 Atelier architectural | Objectifs de surface, coût, programme et contraintes économiques |
| 07 Esquisser | Estimations sur hypothèses de volumes et surfaces |
| 08 Faisabilité | Foncier, CAPEX/OPEX, recettes et scénarios de financement |
| 09 Évaluation | Comparatifs, VAN/TRI si calculables, risques et seuils |
| 10 Vérifications | Provenance, couverture, cohérence des unités, contrôles et réserves |
| 11 Go/No Go | Dossier argumenté, arbitrage humain ; aucun feu vert automatique |
| 12–21 | Références aux estimations et révisions selon usages réels ; aucun changement de numérotation, ni extension de 06 vers comptabilité/chantier sans décision distincte |

La contribution est un livrable, non la reproduction d'une étape de Parcours. Une référence acceptée par Parcours ne dépend pas du brouillon courant de 06. Les modifications de prix et de programme sont signalées avant substitution du dossier historique.

## 21. Plan d'implémentation ECO — 16 lots en sept jalons

Plan proposé en miroir de ASP-L00–L15 ; identifiants ECO à valider. Les contrats GeoData, propriétaire d'étude, droits, cache et publication communs sont définis une seule fois avec 05. Les lots 06 ne dépendent de 05 que pour les résultats physiques qu'ils consomment ; la priorité générale LOD 300 puis coordination reste inchangée.

| Lot / jalon | Livrable concret | Dépendances | Réception |
|---|---|---|---|
| ECO-L00 / J0 | Audit des sources économiques, code prix/statistiques, inventaire des indicateurs et maquette HTML | D1/D2/S1–S21 | Matrice réel/cible, disponibilité et droits vérifiés sur corpus |
| ECO-L01 / J0 | Carte Console 06, route et workspace autonome | L00 | Ouverture directe sans 00/05 ni projet |
| ECO-L02 / J0 | Contrats GeoData, 05, programme, métré, imports et conventions | L00, contrat commun ASP-L02 | Versions, unités, provenance et droits validés |
| ECO-L03 / J0 | Modèle étude/scénario, API, persistance, calcul commun | L01/L02 | Réouverture, concurrence et isolation |
| ECO-L04 / J1 | Profil territorial HCP, agrégation, démographie/ménages/habitat | L02/L03 | Dénominateurs, codes, lacunes, millésimes |
| ECO-L05 / J1 | Activité, emploi, équipements, bassins et benchmarks | L04 | Pas de fausse couverture ni somme de territoires imbriqués |
| ECO-L06 / J2 | Marché/prix et comparables : réutilisation modèle GeoData | L02/L04 | FeenWay, unités, sources bloquées, attribution |
| ECO-L07 / J2 | GDE, Colorgram, tableaux et graphiques économiques | L04/L06 | Même résultat partout, style sans recalcul |
| ECO-L08 / J3 | Demande, solvabilité et chalandise, scénarios documentés | L04/L05/L06 | Besoin ≠ demande solvable, méthode contrôlée |
| ECO-L09 / J3 | Programme/mix et valorisation des recettes | L06/L08 ou hypothèses déclarées | Stock, surfaces et calendrier cohérents |
| ECO-L10 / J3 | Foncier, site, CAPEX, imports métrés et affectation des prix | L02/L03 ; ASP résultats facultatifs | Estimation autonome, unités et doubles comptes |
| ECO-L11 / J4 | OPEX, maintenance, LCC et scénarios vente/location/mix | L09/L10 | Flux et périmètres cohérents |
| ECO-L12 / J4 | Trésorerie, dette, VAN/TRI et seuils | L09–L11 selon stratégie | Identités de contrôle, fixtures, cas TRI ambigu |
| ECO-L13 / J5 | Sensibilités, risques, comparateur et récits | L10/L12 | Stress déterministe, comparabilité, transparence |
| ECO-L14 / J5 | Rapports, exports, échanges 00/01/04/05 et Parcours | L07/L13 | Reproductibilité, attributions et droits |
| ECO-L15 / J6 | Recette privée P.118 et réception transversale | Lots livrés dans périmètre convenu | Validation utilisateur et tests indépendants |

Chemin de première valeur : L00–L03 → L04/L06 et L10 en parallèle → première fiche territoire/marché et première estimation autonome. Ne pas attendre L08, L09 ou un solveur financier complet pour livrer un calcul de coûts reproductible. L11–L13 approfondissent ensuite la faisabilité. Maquette et décisions de contrat précèdent tout changement de route ou base. Chaque lot possède état à définir/implémenté/vérifié/accepté/bloqué, preuve commit/test et critères mesurables.

## 22. Matrice de recette et pilote

| ID | Essai | Attendu |
|---|---|---|
| ECO-T01 | Étude d'une commune directement depuis GeoData | Aucun projet ou 05 imposé, sources identifiées |
| ECO-T02 | Estimation à partir d'un programme ou métré importé uniquement | 06 indépendant, hypothèses clairement déclarées |
| ECO-T03 | Source HCP 2024 et raster WorldPop 2020 combinés | Millésimes, méthode et statut distincts ; pas de fausse population officielle fine |
| ECO-T04 | Agrégation parent/enfants et bassins qui se recouvrent | Aucun double comptage ; union/partition |
| ECO-T05 | Calcul taux d'activité/chômage sur données synthétiques | Dénominateurs conformes, zéro interdit si inconnu |
| ECO-T06 | Source documentaire sans couverture/droit | Aucun calcul/extraction non autorisés ; motif |
| ECO-T07 | Agrégat FeenWay daté et quartiers sans polygones | Valeurs d'origine, attribution, tableau et pas de géométrie inventée |
| ECO-T08 | Agrégat + source amont ; annonces vs transactions | Pas de cumul ni mélange ; produit et période distincts |
| ECO-T09 | Prix MAD/m² parcelle appliqué à surface vendable | Incompatibilité bloquée ou règle d'affectation justifiée |
| ECO-T10 | Prix absent et poste obligatoire | Total partiel et résultat incomplet, jamais zéro par défaut |
| ECO-T11 | Ratio global et poste déjà inclus | Refus ou exclusion explicite, pas de double comptage |
| ECO-T12 | Modification d'un prix d'étude | Quantité source inchangée, provenance de l'ajustement |
| ECO-T13 | Nouvelle quantité 04 ou résultat 05 | Mise à jour proposée, adoption et invalidation ciblée |
| ECO-T14 | Simulation résidentielle synthétique §9 | 12 unités sous les hypothèses, variations et limites visibles |
| ECO-T15 | Comparatif et stress §14 | Résultats 2,5 M/1,8 M, stress A 0,6 M ; écart expliqué |
| ECO-T16 | Flux −100, 60, 60 à 10 % | VAN ≈4,13, TRI ≈13,07 %, tolérance documentée |
| ECO-T17 | Flux −100, 230, −132 ; flux tous négatifs | Deux TRI ou non défini, aucun choix arbitraire |
| ECO-T18 | Simulation de dette | Identités encours/trésorerie respectées, déficit signalé |
| ECO-T19 | Vente d'une unité déjà louée ou vendue | Pas de recette double après cession, stock non négatif |
| ECO-T20 | Devises/taxes/dates de valeur incompatibles | Harmonisation sourcée ou comparaison refusée |
| ECO-T21 | Modifier palette/caméra puis rouvrir | Même empreinte de calcul, style persistant |
| ECO-T22 | Ancien job termine après le nouveau | Résultat courant inchangé |
| ECO-T23 | Réutiliser cache privé depuis autre compte ou droit retiré | Refus, y compris export dérivé non autorisé |
| ECO-T24 | Export CSV/XLSX/JSON puis vérification indépendante | Unités, arrondis, flux, sources, statuts et protections conformes |
| ECO-T25 | Publier r1, modifier hypothèse et publier r2 | r1 figée, nouvelle revue ; Parcours référence choisie |
| ECO-T26 | Comparer programme sans 05 puis avec 05 | Seules dépendances physiques ajoutées, pas de projet fictif |

Pilote 1 : corpus synthétique complet, y compris données manquantes, postes doubles et flux ambigus. Pilote 2 : HCP sur une commune et agrégat FeenWay à Casablanca, seulement si données accessibles et adéquates au cas ; aucun prix automatiquement repris pour une autre ville. Pilote 3 : P.118 privé, site et variante autorisés, programme et métrés effectivement fournis, coûts de site 05 et devis/ratios qualifiés, comparaison de variantes de programme, flux et sensibilités, dossier de décision. Ne pas fabriquer des coûts ou recettes P.118 faute de pièces. Toutes les recettes sont à exécuter ; aucun test applicatif n'a été exécuté dans cette rédaction.

## 23. Décisions, lacunes et conditions d'acceptation

- Valider le catalogue ECO-01–16, les six onglets, les seize lots, le périmètre financier et les définitions d'estimation (choix proposés, pas des composants déjà présents).
- Qualifier prioritairement HCP CEE/BDS/projections, IPAI, BAM, coûts BTP et transactions autorisées. Les annonces bloquées ne sont pas une voie d'approvisionnement. Les revenus/solvabilité, devis, coûts unitaires, fiscalité et taux de financement locaux exigent des sources propres ; une référence documentaire ne suffit pas.
- Vérifier la base GeoData de production, les droits effectifs et les versions disponibles sur le territoire pilote. La matrice métier est encore marquée proposition dans le dépôt. Les 109 références ne sont pas 109 jeux exploitables.
- Définir méthodes statistiques, règles fiscales, nomenclatures de coûts, conventions monétaires et tolérances de recette par pays/usage. Le présent document fournit des méthodes générales et des fixtures, pas des avis fiscaux, bancaires ou d'investissement individualisés.
- Stabiliser avec 05 le contrat d'étude autonome, les références polygonales et privées, le manifeste de résultats et la politique de cache. Auditer en ECO-L00 les algorithmes existants de prix et les mécanismes financiers éventuellement réutilisables avant d'ajouter des fonctions.
- Livrer une maquette puis la première estimation autonome et le profil territorial, avant analyses avancées. Ne pas modifier GitHub sans validation du concept ; aucune mutation n'a été effectuée dans cette étude.

**Définition finale :** Studio 06 est le poste d'intelligence économique territoriale, de marché immobilier et de faisabilité économique/financière de Fadi. Il convertit les sources qualifiées de GeoData et les hypothèses ou quantités de projet en indicateurs, scénarios et arbitrages traçables ; il fonctionne indépendamment de 05 tout en valorisant ses résultats lorsqu'ils existent. Avec Studio 05, il constitue un dispositif d'analyse en amont de la conception, mais également de réévaluation continue des variantes.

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
