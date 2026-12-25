# GDE-L13a · Jeu P.118 du diagramme et recette transversale des lots livrés

Partie de GDE-L13 (jalon J6, démonstrateur P.118). Base : tête gde-l05 après correctif de remise (`f5d7e0ba`, sur
`4f615d94`, avec L04 `gabarits-plan`). Plan visé par le coordinateur, avec une correction : recette inscrite en `E2E_HORS`.

## Jeu P.118 (`apps/web/e2e/donnees/gde-p118.json`)

Le manifeste ne contient que des références et des empreintes. Aucune donnée n'est copiée dans l'application (D-GD-29).

- **Zone** :
  - contour S01 tiré des quatre bornes de `apps/api/src/data/examples/p118-parcel.json` (empreinte contrôlée) ;
  - repère `geographic`, provenance `import`, note CRS de la fiche (Merchich EPSG:26191, précision annoncée de 7 m) ;
  - aire PostGIS comparée à l'aire Lambert, avec un écart relatif borné à 0,5 %. Ce n'est jamais une égalité.
- **Calques** : uniquement des fiches qualifiées du dépôt, réelles (`synthetique: false`) et dont l'export est autorisé. Chaque
  fichier livré est relu et son SHA-256 comparé au manifeste et à la fiche avant l'import (`geodata:import-reference`).
  - `copernicus-dem-mar-altitude` (raster) : sert à vérifier le refus motivé de L05 sur une vraie source.
  - `hcp-rgph2024-population-provinces` (polygone, style simple) : sert à vérifier l'ordre des calques.
  - `hcp-rgph2024-population-communes` (polygone, catégories) : sert au découpage (L02) et à l'export (L05).
  - Mesure faite sur les fichiers : aucune couche ponctuelle OSM n'est à moins de 1 km de la parcelle. Le cadre du diagramme
    ne contient donc que des polygones englobants et des rasters.
- **Attendu** : la commune 44410111. La parcelle d'exemple étant en mer, la recette la pose un degré plus à l'est. La commune a été établie par un contrôle point dans polygone sur les contours
  HCP de la fiche. La recette la vérifie par l'intersection PostGIS, sans repli.
- **Style des communes** : catégories, et non thématique comme le plan le prévoyait. Des seuils thématiques choisis par la
  recette seraient des valeurs posées à la main.

## Recette `apps/web/e2e/gde-p118.mjs`

API réelle, base jetable, `GEODATA_AMORCAGE=1`, `DATABASE_URL` (lecture SQL de la définition). Elle est inscrite en
`E2E_HORS` (`deploy/preprod/fadi-preprod`, `tests/run.sh`) et tourne dans le shard `complements` de la CI.

| Lot | Vérification |
|---|---|
| Zone | Zone P.118 créée, aire PostGIS comparée à l'aire Lambert |
| L02 | Découpage PostGIS par les communes : commune attendue intersectée, aire de la zone, aire couverte bornée ; relecture et recalcul identiques |
| L03 | Diagramme ouvert dans Études (interface réelle, FR 1 280) : trois calques, brouillon enregistré, ordre relu, publication figée, écriture refusée sur la publication |
| L01 | Définition relue en base, valide pour `geospatial-diagram/1` ; zone, révision et versions identiques au jeu |
| L05 | Raster visible : refus motivé sur l'altitude seule, dans l'API et dans le panneau (Alt+N). Révision sans le raster : SVG relu par DOMParser (groupes dans l'ordre, aucune image, fond non inclus, attributions des fiches), deux remises identiques, PDF, DXF (calques), calque seul |
| L04 | Verdict de chaque gabarit calculé par le modèle pur sur les preuves réelles (repère, empreinte, qualification) et les terrains publiés de la zone ; l'API (feuille sans terrain) et l'interface « Mise en page » doivent le rendre à l'identique, et une famille non admise affiche « Indisponible » |
| L10a | Si `timeline-diagramme.ts` est sur la base : la définition P.118 n'a pas de timeline (« absente », rien n'est inventé). Une timeline de démonstration déclarée par la recette (présentation seulement, sur les calques réels) est acceptée par le contrat et rejouée à l'identique. Sinon : `non-integre` |
| L06 à L09, L10b, L11 | `a-completer` : la vérification prévue par le plan GDE est notée, sans aucune assertion |
| EN 390 | Diagramme et refus d'export en anglais, sans débordement |

**Rapport** : `OUT/gde-p118-rapport.json` et `.md`.

- Il donne une ligne par lot : SHA de la base, état, preuves. Les colonnes « accepté » et « déployé » restent vides : elles
  appartiennent au maître d'ouvrage et à la Release.
- Seul `echec` fait échouer la recette. Les états `non-integre` et `a-completer` ne sont jamais comptés comme vérifiés.
- Les mesures de L13 (appels de dessin, `window.fadiMesures3D`, mémoire, temps de trame) restent à `null`, avec la mention
  « non mesurées (L13) ».

## Contrôles

- **Hors navigateur** : empreintes du manifeste et des fichiers, chargement des modules purs (contrat, export, gabarits),
  `resoudrePlan`, `node --check`, égalité `E2E_DEFAUT` = CI sans les recettes de `E2E_HORS` (script de `tests/run.sh`).
- **Non jouée par l'auteur** : la recette elle-même, faute de PostgreSQL et de Chromium sur le poste. Elle est à attester
  par l'intégration.
- **L10a** n'était pas sur la base d'origine : la recette le marquait `non-integre` jusqu'à son report.

## Report sur main (22.12.2026)

- Les six commits L13a sont reportés sans réécriture sur `origin/main` `e3747d47` augmenté de GDE-L11 (export GLB,
  migrations 0079 à 0081). Conflits résolus en gardant les deux côtés : `E2E_HORS` (`deploy/preprod/fadi-preprod`,
  `tests/run.sh`, où `geodata-gde-catalogue`, `planche-site-dispersion` et `atelier-sous-sections` étaient entrés entre-temps)
  et les points de reprise du chantier.
- Sur cette base, `gabarits-plan.ts` (L04) et `timeline-diagramme.ts` (L10a) sont présents : la recette les vérifie au lieu
  de les marquer `non-integre`. Les fonctions qu'elle charge (`gabaritsPlan`, `resoudrePlan`, `lireTimeline`,
  `chapitresTimeline`, `etatTimeline`, `lireDefinitionDiagramme`, `calqueDxf`), la route `diagrammes/terrains` et l'écran
  « Mise en page » (`.gd-gabarit`, « Indisponible ») existent sur main.
- Contrôles hors navigateur refaits : empreintes du manifeste et des trois fiches (zone et calques), `node --check`,
  `E2E_HORS` égal à la liste de `tests/run.sh` et inclus dans la CI. La recette reste à jouer par l'intégration.
- L06 à L09, L10b et L11 restent `a-completer` : leur vérification sur P.118 est la suite de L13 (L13b).
- Artefacts publics de la CI : le rapport ne garde que l'origine des sorties hors de l'application et la référence de la
  zone (identifiant et révision) ; les captures masquent le dessin du diagramme (plan SVG, aperçu 3D, carte) par un aplat.
  Ni coordonnée ni cadrage du site n'y est écrit.
