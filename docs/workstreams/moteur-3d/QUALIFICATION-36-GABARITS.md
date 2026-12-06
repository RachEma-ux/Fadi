<!-- Versé depuis l'issue #692 (commentaire de Dot du 6.12.2026, 02:48 UTC, inventaire comparé à la spécification #682). -->

# Mission Dot lot 07 · GDE-8.7 · qualification des 36 gabarits

Sources : #682, MISSION-DOT-FADI.md, GEOSPATIAL-DIAGRAM-ENGINE.md et code natif. Inventaire de préparabilité, pas un relevé des droits ni des versions actives en production. Aucun exemple P.118 réel et autorisé n’est attesté ici.
N = réemploi natif observable ; I = import natif possible, jeu thématique non vérifié ; M = méthode ou résultat qualifié manquant. Aucun code n’équivaut à « fonction livrée ».

| Domaine | Famille | Entrée / réemploi | Condition d’activation |
|---|---|---|---|
| Territoire | situation | N : zone GeoData et contour 2D | Zone à révision exacte, contexte versionné, attribution et échelle lisibles. |
| Territoire | localisation | N : emplacements et limites GeoData | Emplacement référencé et fond autorisé ; ne pas substituer un témoin à P.118. |
| Territoire | parcellaire | I : couche polygonale | Version et provenance cadastrales ; distinguer une zone dessinée d’une parcelle officielle. |
| Territoire | plein/vide | I/M : empreintes et PostGIS | Soustraction qualifiée, trous et couverture ; ne pas assimiler l’absence de données au vide. |
| Territoire | morphologie | I/M : empreintes, réseau, îlots | Méthode d’emprise/continuité et unité spatiale ; la palette ne suffit pas. |
| Territoire | hauteur | I/M : attribut observé ou MNS−MNT | Dates, unités et datum compatibles ; pas d’estimation arbitraire depuis le nombre d’étages. |
| Territoire | usages des bâtiments | I/N : catégories existantes | Nomenclature et valeur réellement observée ; gérer la catégorie inconnue. |
| Territoire | occupation du sol | I/N : classes raster/vecteur | Millésime, nomenclature et masque de couverture ; indiquer la méthode des superficies. |
| Mobilité | voirie | I/N : lignes dans composition GeoData | Version, date, droit et attribution ; contrôler découpe et limites. |
| Mobilité | hiérarchie routière | I/N : classes de lignes | Nomenclature de source ; ne pas inférer la classe de la largeur graphique. |
| Mobilité | transports | I/M : lignes, arrêts, horaires | Période, sens et fréquences qualifiés ; distinguer un tracé d’un service réel. |
| Mobilité | accessibilité | I/M : équipements et réseau | Mode, obstacles, traversées, période et métrique définis ; un cercle n’est pas une preuve. |
| Mobilité | isochrones | M : graphe et producteur d’itinéraires | Réseau, profil et pénalités versionnés ; tests de barrière et de réseau déconnecté. |
| Mobilité | équipements | I/N : points et catégories | Source datée et catégories ; distinguer existant, en service et projeté. |
| Environnement | topographie | N : GeoData terrain, profil et extraction | Version publiée, datum, pas, couverture et droit requis ; conserver les lacunes. |
| Environnement | courbes de niveau | N : service courbes GeoData | Équidistance admissible au regard de la précision, datum, bords de tuiles et attribution. |
| Environnement | pentes | N : service et style terrain | Séparer tuiles d’aperçu et mesure ; unité %, degrés et pas de dérivation déclarés. |
| Environnement | hydrographie | I : lignes, polygones | Date et provenance des cours d’eau, pas de simulation d’inondation implicite. |
| Environnement | végétation | I : couche de végétation/classification | Date et saison ; distinguer essence, couverture et indices ; gérer les données manquantes. |
| Environnement | ensoleillement | N : F17 et calcul solaire natif | Date, timezone ou heure solaire déclarée ; site/repère versionnés et statut du résultat. |
| Environnement | ombres | N : Planche F17 | Géométrie et heure qualifiées ; test jour/nuit, conservation des entrées et preuve du calcul. |
| Environnement | vent | N/M : ChampVectoriel n’est qu’un échantillonneur | Champ u/v qualifié, repère, altitude, unité, période et incertitude ; aucune simulation CFD présumée. |
| Environnement | bruit | I/M : couche externe éventuelle | Indicateur, période, unité, méthode et droit ; le rendu n’invente aucune valeur. |
| Environnement | risques naturels | I/M : zonages, pas de modèle prouvé | Scénario et portée du zonage ; distinguer aléa, exposition et risque. |
| Environnement | visibilité | N/M : terrain et géométrie d’hôte | Hauteurs observateur/cible, obstacles, emprise utile et tolérances versionnés. |
| Environnement | confort thermique | M : résultats externes qualifiés | Indice, météo, rayonnement et scénario d’usage documentés ; aucune conformité déduite. |
| Économie | population | N/I : territoires et indicateurs | Millésime, code géographique aligné et source statistique ; HCP prioritaire si applicable. |
| Économie | densité | N/M : population et surfaces | Même unité/révision du territoire, dénominateur et unité explicites ; absence ≠ 0. |
| Économie | activités | I : imports de séries/classification | Nomenclature, millésime et confidentialité (cellules peu peuplées). |
| Économie | prix immobiliers | N : GeoData prix, cellules/agrégats | Segment, période, méthode, prix/unité et droit ; aucune extrapolation aux zones sans données. |
| Économie | demande immobilière | M : étude Studio économique prévue | Méthode séparant besoin et demande solvable, scénario, hypothèses et intervalle. |
| Projet | implantation | N/I : emplacement, Planche et pont C3 | Révisions du projet et de l’emprise, repère/unité partagés ; aucun jeu fabriqué pour une zone réelle. |
| Projet | contraintes | I/M : zonages et règles | Date, portée et source ; l’alerte graphique ne vaut pas contrôle réglementaire. |
| Projet | opportunités | I/M : données et critères décisionnels | Méthode et pondérations versionnées ; distinguer opportunité saisie et conclusion calculée. |
| Projet | synthèse multicritère | N/M : tableau croisé, classification et preuves | Normalisation, poids, seuils et traitement des absences ; vérifier la sensibilité. |
| Projet | superposition | N : composition et export natifs | Identités 2D/3D, compatibilité des CRS, droits couche par couche ; aucun recalcul par masquage. |

## Contrôles de qualification
- Composition, GeoJSON, catégories, classification, qualification et droits : packages/geodata-model/src. Les mesures de mesures.ts sont indicatives ; ne pas les qualifier de mesure cadastrale.
- Routes etudes, emplacements, terrain, prix, registre-sources et exports : apps/api/src/routes/geodata. Consultation, calcul, export et partage sont des droits distincts.
- analytique-environnement.ts reçoit des résultats référencés et échantillonne des champs : il ne produit ni CFD ni analyse de confort. Réutiliser terrain-site, analyse-solaire, etude-solaire, soleil-l5 et ensoleillement du paquet Planche.
- Chaque gabarit référence par rôle les versions exactes, et pour un calcul une méthode versionnée, un résultat immuable, un rapport qualité et une unité. Distinguer couvert, partiellement couvert et non établi. Révocation ou droit inconnu ferment strictement l’usage demandé sans fuite de métadonnées. Aucun lot de données ajouté au bundle.
- Première recette recommandée : situation → topographie → ensoleillement/ombres → superposition. D’abord un témoin synthétique étiqueté, puis P.118 seulement si sources et droits démontrés. Les isochrones, le confort, le calcul de vent ou de demande ne s’activent pas sur la seule présence d’une couche.
