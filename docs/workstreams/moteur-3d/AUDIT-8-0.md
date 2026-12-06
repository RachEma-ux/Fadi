# Audit 8.0 — premier parcours 2D

Main observé à 6861110, spécification à aa975a4. État de référence du lot avant modification.

| Exigences | Code et réemploi | Écart et dépendance | Preuve attendue |
|---|---|---|---|
| GDE-01, 02, 04 | etudes.ts fournit ZoneRecue avec géométrie RFC 7946, identifiant, révision et provenance. geojson.ts valide les anneaux. | Produire un plan de situation du contour dans Études. Le masque et le découpage analytique restent distincts. | T01–03, trous et multipolygones |
| GDE-03, 07, 08 | composition.ts porte ordre, style, opacité et filtres par version. | Résoudre la composition et les sources avant les gabarits multicouches et annotations. | T03, T07 |
| GDE-05, 06, 09 | Vue 3D Studio et lecteur C2, ADR-MOTEUR3D-01. | Attendre les étapes 5/7 pour les repères et la scène, puis le portage C2 pour la narration. | T05, T06, T10 |
| GDE-10, 11 | Les routes etudes.ts et exports.ts distinguent révision et autorisation de sortie. | Conserver la révision au rendu. Un export vectoriel doit vérifier les droits côté serveur. | T03, T04, T07 |
| GDE-12, 13 | Panneau Études de GeoData, zones reçues par l’API. p118-parcel.json fournit quatre bornes S01 en WGS 84, leur ordre et la notice de transformation. | Afficher les zones réellement lues. Recette locale P.118 exécutée sur la zone issue de ces quatre bornes. Transfert Studio/Portfolio restant. | T09, T11 |
| GDE-14 | Intersections et aires dans PostGIS, rendu local pour le contour. | Aucun job pour l’affichage. Inventaire CE-00 complet et mesures comparables encore ouverts. | T08, T10, T12 |

### Vérification du contour P.118

Le fichier `apps/api/src/data/examples/p118-parcel.json` donne les bornes géographiques de S01 extraites de la source 8.19.0. La recette importe en espace privé les positions déjà converties, dans l’ordre vertexOrder. Elle conserve la notice de l’hypothèse EPSG:26191 et la précision de 7 m. Aucun jeu de coordonnées n’est copié dans le bundle web.

La commande `FADI_RECETTE_JETABLE=oui CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/geodata-diagramme-p118.mjs` s’exécute avec l’API, PostGIS et Mailpit locaux configurés comme pour la recette GeoData. En fournissant OUT, la recette enregistre la capture du contour. Observé en Chromium à 390 × 844, WebGL désactivé : lecture en base, révision 1, quatre segments et ouverture au clavier. Une seconde vérification sur zone synthétique couvre le trou.
