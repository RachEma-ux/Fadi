# GDE-L09.0 · Sources qualifiables des 36 familles de diagrammes

Préparation du lot GDE-L09 (catalogue thématique, spécification 8.7, exigence GDE-07) du plan de lots GDE V1, visé le 20.12.2026. Relevé sur `main@465f026c`, documentaire et garde seulement : aucun gabarit, aucune route, aucune donnée.

**Point de départ.** L'audit GDE-L00 (Codex D, commit `6b296557`, [remise #847](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7894446198), [visa](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7894605409)) constate pour GDE-07 : « Inventaire documentaire sans catalogue activable ni preuve de disponibilité, de droit ou de méthode pour toutes les familles. » Il ne relève pas les sources famille par famille. Ce lot comble cet écart à partir de l'inventaire de Dot, [`QUALIFICATION-36-GABARITS.md`](QUALIFICATION-36-GABARITS.md) (#744), dont il reprend les 36 familles, leurs domaines et leurs codes N / I / M sans les modifier.

## Table

[`GDE-L09-0-SOURCES.tsv`](GDE-L09-0-SOURCES.tsv), une ligne par famille : domaine, famille, code de Dot, état, producteur, fichier de test et intitulé du test qui le prouve, raccord (route ou écran qui l'appelle) et condition d'activation.

| État (liste fermée) | Sens | Familles |
|---|---|---|
| `producteur-raccorde` | Fonction testée sur main, appelée par une route ou un écran. Activable par L09 si la version est qualifiée et autorisée pour l'usage. | 11 : situation, localisation, topographie, courbes de niveau, pentes, ensoleillement, ombres, population, prix immobiliers, implantation, superposition |
| `producteur-non-raccorde` | Fonction testée sur main, qu'aucune route ni aucun écran n'appelle. Le raccord est un préalable. | 3 : occupation du sol (G16), isochrones (G15, étalon interne), densité (G08) |
| `blocage-qualifie` | Le code livré refuse explicitement, avec son motif. | 6 : transports (G15), végétation, bruit, risques naturels (G16), vent (G12), confort thermique (G13) |
| `import-generique` | Seule la chaîne générique d'import et de composition GeoData existe, sans producteur thématique. | 8 : parcellaire, usages des bâtiments, voirie, hiérarchie routière, équipements, hydrographie, activités, contraintes |
| `indisponible` | Ni producteur ni méthode sur main. | 8 : plein/vide, morphologie, hauteur, accessibilité, visibilité, demande immobilière, opportunités, synthèse multicritère |

## Constats

- Aucune famille n'est « livrée » au sens du plan. Même un producteur raccordé attend sa porte Q : la version, les droits par usage et l'unité sont vérifiés à l'exécution, sur la version choisie.
- Les modules de la voie G1 (#841 : G08, G12, G13, G15, G16, G23, G24) sont tous testés, mais aucune route ni aucun écran ne les appelle sur main. Pour la population et les prix, la consultation des valeurs HCP et les routes Prix restent raccordées. G23 (`demographie.ts`) et G24 (`prix/barometre.ts`) les complètent sans être appelés. Depuis B4 (22.12.2026), G08 (`statistiques-territoriales.ts`) et G23 (recensement seulement) sont appelés par `GET /couches/:id/objets/:code/statistiques` et la section « Statistiques du recensement » de la fiche.
- L'ensoleillement, les ombres et l'implantation sont calculés dans la Planche (F17, A11, C3) et ne sont pas des résultats GeoData versionnés. L09 devra les référencer par la révision de la Planche, ou attendre un résultat publié.
- Les suites de la population, des prix, des emplacements et du terrain par l'API réelle sont des suites DB-3 (PostGIS attesté). Les intitulés cités prouvent l'existence du test, pas son exécution ici.
- Ordre recommandé pour L09, d'après la qualification de Dot : situation, topographie, ensoleillement et ombres, superposition. Ce sont les familles déjà raccordées.

## Garde

`scripts/validation/gde-l09-0-sources.test.mjs`, raccordée à `npm run test:scripts`. Elle refuse : un en-tête ou une cellule vide ; une famille, un domaine ou un code N / I / M différents de l'inventaire de Dot, ou dans un autre ordre ; un état hors liste, ou le mot « livré » dans une condition ; un producteur ou un fichier de test introuvable ; un intitulé absent des `it(` / `test(` du fichier cité ; un producteur cité pour un état sans producteur ; un raccord absent pour un producteur raccordé, ou présent pour un autre état.

Contrôles joués : garde 5/5. Deux mutations, un état hors liste et un intitulé de test faux, rendent chacune un échec.

**English summary.** GDE-L09.0 maps the 36 diagram families from Dot's inventory to what `main@465f026c` can actually feed them: 11 wired producers, 3 tested but unwired, 6 qualified blocks, 8 generic imports only, 8 unavailable. Each producer cites an existing test. A `node --test` guard keeps the table aligned with the inventory and the code. It fills the GDE-07 gap recorded by the L00 audit.
