# Audit 8.0 — premier parcours 2D

Main observé à 6861110, spécification à aa975a4. État de référence du lot avant modification.

| Exigences | Code et réemploi | Écart et dépendance | Preuve attendue |
|---|---|---|---|
| GDE-01, 02, 04 | etudes.ts fournit ZoneRecue avec géométrie RFC 7946, identifiant, révision et provenance. geojson.ts valide les anneaux. | Produire un plan de situation du contour dans Études. Le masque et le découpage analytique restent distincts. | T01–03, trous et multipolygones |
| GDE-03, 07, 08 | composition.ts porte ordre, style, opacité et filtres par version. | Résoudre la composition et les sources avant les gabarits multicouches et annotations. | T03, T07 |
| GDE-05, 06, 09 | Vue 3D Studio et lecteur C2, ADR-MOTEUR3D-01. | Attendre les étapes 5/7 pour les repères et la scène, puis le portage C2 pour la narration. | T05, T06, T10 |
| GDE-10, 11 | Les routes etudes.ts et exports.ts distinguent révision et autorisation de sortie. | Conserver la révision au rendu. Un export vectoriel doit vérifier les droits côté serveur. | T03, T04, T07 |
| GDE-12, 13 | Panneau Études de GeoData, zones reçues par l’API. Les exemples natifs P.118 concernent le modèle et le programme. | Afficher les zones réellement lues. Recette P.118 à établir sur une zone qualifiée. Transfert Studio/Portfolio restant. | T09, T11 |
| GDE-14 | Intersections et aires dans PostGIS, rendu local pour le contour. | Aucun job pour l’affichage. Inventaire CE-00 complet et mesures comparables encore ouverts. | T08, T10, T12 |
