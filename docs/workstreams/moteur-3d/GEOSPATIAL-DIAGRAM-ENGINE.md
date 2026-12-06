# Fadi — Geospatial Diagram Engine V1

Version 1.0 — 4 décembre 2026. Statut : spécification d'intégration prioritaire proposée à la revue, mandat de réalisation demandé. Issue [#682](https://github.com/RachEma-ux/Fadi/issues/682). Baseline documentaire : `main@a3504a08`. Ne vaut pas recette ni autorisation de fusion/déploiement.

## 1. Finalité et décision de rattachement

Transformer les couches SIG et résultats d'analyses qualifiés en diagrammes architecturaux natifs, paramétriques, éditables, traçables, exportables et animés en temps réel. Supprimer le workflow manuel SVG → Illustrator → Photoshop pour la composition de cartes et d'éclatés, sans supprimer les exports éditables. Référence : [LAND.SPACE](https://youtu.be/mjQ0FkH6l-Y), complétée par archiMap (diagrammes, Explode/Stacking), Aino (calques sémantiques) et igloo.inc (présentation immersive). Ces références ne prouvent ni leurs algorithmes internes ni les performances de Fadi.

Option retenue : capacité fonctionnelle **transversale** du 3D Engine et du Compute Engine, développement prioritaire de l'étape 8 (diagrammes interactifs), avec dépendance à l'étape 7 (SIG/terrain) et aux contrats CE. Ni troisième moteur, ni application autonome, ni base, file de jobs ou renderer concurrent. Préserver ADR-MOTEUR3D-01, étapes 1–6, indépendance GeoData, Parcours V5 (21 étapes), outils et interfaces existants. La priorité ne supprime pas les dépendances ni les validations.

## 2. Responsabilités et flux

| Couche | Responsabilité |
|---|---|
| GeoData | Acquisition, normalisation, registre des sources et droits, objets, attributs, couches et versions, zones, composition cartographique, accès par API existante |
| Compute Engine | Préparation des résultats déterministes : extraction, projection, intersection/découpage, classification, agrégation, géométrie dérivée, triangulation si nécessaire, métriques, cache et orchestration selon charge |
| 3D Engine | Primitives neutres de scène, projection, caméra, picking, visibilité, styles, groupes, transformations, animation, capture ; ne connaît pas les données métier ni leurs API |
| Adaptateurs hôtes | Résolvent les références autorisées, convertissent résultats vers primitives neutres, gèrent UI et persistance |
| Studio | Études « Analyse du Site de Projet » et « Analyse Économique », scénarios, compositions contextualisées ; ne réacquiert pas les données brutes |
| Parcours | Assemble le Portfolio à partir de résultats et révisions validés, sans recalcul |
| C2 | Lecteur et narration existants : progression continue et réversible, publication privée par défaut, sans nouveau lecteur |

Flux : sources → GeoData (versions et droits) → opérations qualifiées du Compute Engine → résultat analytique + définition → adaptateur → rendu cartographique 2D / lecteur 3D commun → Studio → Portfolio. Les hôtes pilotent les deux moteurs, aucun import inverse. Les interactions légères restent directes ; l'animation ne relance pas le calcul SIG.

## 3. Exigences fonctionnelles

| ID | Exigence |
|---|---|
| GDE-01 | Référencer une zone versionnée et des couches versionnées ; sélectionner cercle, rectangle ou polygone, y compris trous et multipolygones, sans confondre masque graphique et découpage analytique |
| GDE-02 | Conserver identifiants stables, nature des objets, attributs, provenance, droits, unité, CRS et état de qualité ; sélection par sémantique, jamais par seule apparence |
| GDE-03 | Calques ordonnables, visibles/masqués, styles par catégorie/valeur, remplissage, contour, opacité, légendes, étiquettes, filtres et palettes ; masquage non destructif, édition réversible |
| GDE-04 | Plans circulaires, rectangulaires et polygonaux ; composition 2D vectorielle avec nord, échelle, légende et attribution |
| GDE-05 | Axonométrie réelle, caméra orthographique, rotation, zoom, cadrage, picking, passage 2D/3D cohérent |
| GDE-06 | Explode et Stacking : ordre, espacement, translation verticale et animation réversible ; même base géométrique, pas de modification de l'altitude ou des mesures scientifiques |
| GDE-07 | Catalogue extensible de gabarits thématiques, disponibilité conditionnée par sources et résultats qualifiés ; aucune simulation de données manquantes |
| GDE-08 | Symboles, annotations et repères paramétriques ; distinguer illustratif, estimé, mesuré et calculé. Pas de CFD, acoustique ou énergie prétendument validées par de simples animations |
| GDE-09 | Réutiliser C2 pour progression de 0 à 1, caméra, visibilité et éclatement, accès direct aux chapitres et retour arrière, clavier/tactile et mouvement réduit. Distinguer temps physique et narratif |
| GDE-10 | Enregistrer/réouvrir des compositions et leurs révisions ; brouillon distinct de publication, conflit explicite, actualisation volontaire ; pas de modification silencieuse de l'étude validée |
| GDE-11 | Export PNG, SVG vectoriel structuré en groupes par calque, export de calques individuels, PDF et DXF via capacités vérifiées ; sorties 3D GLB si qualifiées. Respect des licences et attributions, droits contrôlés au serveur ; pas de screenshot déguisé en SVG |
| GDE-12 | Interface GeoData native et réutilisation dans Studio ; les extensions s'adaptent à l'interface, non l'inverse ; FR/EN, mobile et repli sans WebGL |
| GDE-13 | Cas intégré P.118 à partir de versions autorisées et réelles disponibles ; si une donnée est indisponible, signaler l'absence ; cas de test synthétiques explicitement séparés |
| GDE-14 | Réutiliser les mécanismes existants de calcul, cache, jobs, stockage et publication ; mesurer les performances, les budgets et les régressions avant toute adoption de nouvelle dépendance |

### Catalogue initial de 36 familles (cibles, non livrées par la présente documentation)

- Territoire/urbanisme : situation, localisation, parcellaire, plein/vide, morphologie, hauteur, usages des bâtiments, occupation du sol.
- Mobilité : voirie, hiérarchie routière, transports, accessibilité, isochrones, équipements.
- Environnement : topographie, courbes de niveau, pentes, hydrographie, végétation, ensoleillement, ombres, vent, bruit, risques naturels, visibilité, confort thermique.
- Démographie/économie : population, densité, activités, prix immobiliers, demande immobilière.
- Projet : implantation, contraintes, opportunités, synthèse multicritère, superposition.

Le catalogue est extensible par des gabarits déclaratifs, pas par ajout de conditions métier au renderer. Respecter D-GD-29 : les référentiels/données vivent en base et non dans le bundle. Une famille non alimentée est explicitement indisponible, non comptée comme fonction acceptée.

## 4. Contrats : proposition à qualifier CE-01 et étape 8

Le [contrat d’entrée du pilote CE‑01](CE-01-CONTRAT-PILOTE.md) valide les références et leur provenance ; il ne remplace ni la composition GeoData ni la future définition de présentation de cette section.

Ne pas figer un second modèle cartographique. Réutiliser `geodata-composition/1` et référencer sa révision. Étudier un contrat `geospatial-diagram/1` additif, pur (sans React, DOM, Three, API), validé et versionné. Le document contient au minimum :
- id et version de schéma, type/gabarit, zone id/révision, composition id/révision, références de couches et résultats analytiques, état de disponibilité et provenance ;
- CRS source explicite, référentiel vertical, repère local, unité et transformations documentées ; paramètres de découpage et tolérances ;
- ordre, visibilité, filtres, styles, légende, masque graphique, projection/caméra, espacement de présentation, annotations et timeline facultative ;
- empreintes d'entrée, méthode/version, références d'artefacts, droits évalués côté serveur ; la définition n'est pas une autorisation.
Séparer définition éditable, résultat analytique immuable et état de rendu temporaire. Les identifiants restent stables. Un changement d'apparence ne change ni la source ni les valeurs ni les empreintes du calcul. Les valeurs absentes ne sont jamais zéro. Pas de conversion implicite WGS84/CRS local/BIM. Ne pas stocker de clés ni URL de fournisseur.

## 5. Réutilisation impérative

Auditer et caractériser avant extraction : `packages/geodata-model/src/composition.ts`, classification, categories, geojson, droits, mesures ; `apps/api/src/routes/geodata/etudes.ts` (PostGIS, analyse V1 géométrique) et exports.ts (droits et attribution) ; `apps/web/src/modules/geodata/` (MapLibre, composition-ops, export-png) ; scène Atelier et Studio, `vue-planche.ts`, `lecteur-presentation.tsx`, F14/F17/C2 ; ordonnanceur, hote-worker, pool-studio et services terrain. Vérifier les fichiers et signatures au HEAD. Ne pas réécrire l'algorithme solaire NOAA de F17. Ne pas remplacer MapLibre par Three pour le SIG 2D.

Le noyau autorisé reste `apps/web/src/lib/moteur-3d/` (Three seulement, chargé à la demande, pas de modules métier). Les contrats purs et adaptateurs restent hors renderer. Le choix exact des nouveaux chemins et schémas dépend de l'audit et des ADR complémentaires. Ne pas dupliquer la scène incrémentale de Studio ni introduire Three dans packages/*. 

## 6. Lots et dépendances

| Lot | Livrable | Dépendance / ordre |
|---|---|---|
| 8.0 | Audit exhaustif, matrice des écarts, preuves HEAD, maquettes FR/EN | Maintenant, en parallèle des étapes 2–5 et CE-00 |
| 8.1 | Contrat et frontières ; validation pure, versionnement | CE-01 / décision complémentaire |
| 8.2 | Calques sémantiques, sélection, styles, légendes, sauvegarde | GeoData, contrats et données autorisés |
| 8.3 | Plans 2D et gabarits, premier SVG éditable | Contrats ; travail indépendant du lecteur 3D |
| 8.4 | Adaptateur SIG/local et axonométrie réelle | Étapes 3–5, 7 |
| 8.5 | Explode/Stacking, sélection et transformations réversibles | 8.4 |
| 8.6 | Styles avancés, annotations et symboles | 8.2/8.4 selon rendu |
| 8.7 | Catalogue thématique et résultats analytiques qualifiés | CE et lots GeoData concernés |
| 8.8 | Timeline C2, animation et présentation | Étape 6 portée, 8.5 ; sans nouveau lecteur |
| 8.9 | Exports vectoriels/3D, droits, attribution, échelles | 8.3/8.5, C2 D, CE-06 selon charge |
| 8.10 | Intégration GeoData, Studio ; transfert de résultats vers Parcours | Contrats GD→Studio et S01/S02 |
| 8.11 | Recette transversale, performance, démonstrateur P.118 | Incréments précédents, sources autorisées |

P0 immédiat : 8.0, contrat, gabarits et premier flux 2D dès autorisation des dépendances. P0 fonctionnel ne permet pas de sauter les étapes 2–5 ou d'introduire du SIG dans leurs PR. Poursuivre les sous-lots indépendants autorisés sans attendre la totalité des moteurs. Ne pas renuméroter les étapes ni les lots GeoData existants ; coordonner G17–G19, G20 (exports), S01/S02 et D09. L'étape 6 doit porter C2 existant conformément à la décision complémentaire à faire vérifier, non le réécrire.

## 7. Acceptation et preuves

| Test | Attendu |
|---|---|
| T01 | Validation du contrat, id/révision, rejet de CRS/unités invalides et de données non autorisées |
| T02 | Découpage réel avec cas limite, trous, géométries invalides, provenance et tolérance ; distinction masque visuel |
| T03 | Plan 2D fidèle, calques et attributs intacts ; sauvegarde/relecture, révision figée |
| T04 | SVG inspectable et éditable : groupes/paths sémantiques, échelle/attribution ; PDF/DXF selon capacités vérifiées |
| T05 | Axonométrie et éclatés réels, picking stable, espacement 0 → maximal → 0 réversible ; géométrie et mesures invariantes |
| T06 | Timeline C2 et retour arrière reproductibles, sans relancer calcul scientifique ; contrôle tactile/clavier |
| T07 | Source absente, obsolète ou droits révoqués : état explicite ; export interdit si droit refusé |
| T08 | Annulation, résultat périmé, erreur Worker, concurrence et cache par révision/portée testés selon traitement |
| T09 | Frontières, chargement différé Three, repli sans WebGL, FR/EN, mobile, absence de fuite GPU |
| T10 | Baselines avant/après : appels de dessin P.118, window.fadiMesures3D, mémoire, temps de trame et réactivité ; préservation Atelier/Planche/Studio |
| T11 | E2E GeoData → diagramme → Studio → Portfolio, sans projet requis dans GeoData et sans duplication de calcul |
| T12 | CI, tests unitaires/intégration/E2E et build ; distinguer exécuté, vérifié, accepté, déployé |

La réception exige des preuves concrètes par exigence, pas une maquette, un catalogue de fonctions ou une CI verte seule. Les chiffres de performance doivent être mesurés et les fonctionnalités bloquées restent visibles.

## 8. Gouvernance

Issue mère #682 ; sous-Issues/branches courtes et PR par lot, vérifier conflits et HEAD avant écriture. Maintenir CONTEXT/TASKS/STATUS/HANDOFF, la documentation du 3D Engine et du Compute Engine, et les concepts GeoData/Studio correspondants à chaque évolution. Les documents de référence privés ne sont pas publiés intégralement par défaut. Pour tout concept officiel de Fadi Concept/, respecter la paire MD/DOCX, l'archive et l'index. Ne modifier une ADR acceptée que par décision complémentaire. Aucun déploiement, fusion, administration ou migration destructive implicite. 

## Incrément 2D des zones GeoData

Le panneau Études ouvre le contour d’une zone enregistrée. Il conserve son identifiant, sa révision, ses trous et ses parties disjointes. Le test de recette utilise les quatre bornes géographiques du fichier p118-parcel.json, dans l’ordre prescrit par la source. Voir [l’audit 8.0](AUDIT-8-0.md).

Le contrat de vue geospatial-zone-plan/1 rattache le contour au couple identifiant/révision. Le validateur contrôle le couple, le format, le CRS source et la projection. L’échelle graphique est indicative au centre du plan.
