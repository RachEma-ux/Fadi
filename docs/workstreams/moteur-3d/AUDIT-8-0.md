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

## Matrice GDE-01 à GDE-14 au code de main (lot E08, 25.12.2026)

Relevé sur `main@fc211bfcc`. La matrice du haut reste celle du premier lot, à `6861110`. Recettes : `apps/web/e2e/`, vertes en CI
([exécution 51839468562](https://github.com/RachEma-ux/Fadi/actions/runs/51839468562)). « P.118 » renvoie à `gde-p118` :
9 lots vérifiés, 6 partiels, 0 échec ([fiche](GDE-L13b-P118.md)). Une exigence n'est dite prouvée que si rien n'y manque.

| Exigence | Code | Preuve | État et manque |
|---|---|---|---|
| GDE-01 zone et découpage | `decoupage.ts`, `contrat-diagramme-ce01.ts` | `geodata-gde-decoupage` : cercle, rectangle, polygone, trou, multipolygone, 5 002 objets ; P.118 L02 vérifié | **Prouvé** |
| GDE-02 identité, droits, unités | `contrats-diagramme.ts`, `crs-diagramme.ts` | `geodata-diagrammes.test.ts` (10, avec base) ; P.118 L01 vérifié | **Prouvé** |
| GDE-03 calques et styles | `composition.ts`, `presentation-diagramme.ts` | `geodata-gde-calques`, FR et EN, 1 280 et 390 px ; P.118 L03 vérifié | **Prouvé** |
| GDE-04 plans 2D | `gabarits-plan.ts`, `cadre-diagramme.ts` | `geodata-gde-gabarits` ; P.118 L04 vérifié | **Prouvé** à l'écran ; export de la feuille composée : voir GDE-11 |
| GDE-05 axonométrie | `axonometrie-diagramme.ts`, `DiagrammeAxonometrie.tsx` | `gde-axonometrie` ; retour au plan contrôlé sur P.118 | **En partie** : sur P.118, brouillon analytique non créé depuis l'écran, ouverture sans WebGL2 non jouée. Lot à créer « Recettes P.118 » |
| GDE-06 éclaté et empilement | `presentation-diagramme.ts` | `gde-eclate` ; sur P.118, retour à 0 : même fichier | **En partie** : sur P.118, réglage de l'écran et borne haute non joués. Lot à créer « Recettes P.118 » |
| GDE-07 catalogue | `catalogue-thematique.ts` | `geodata-gde-catalogue` : 36 familles, motifs d'indisponibilité, refus 422 | **En partie** : aucune famille disponible sur la sélection P.118. Lots E14 à E21 |
| GDE-08 symboles et repères | `annotations-plan.ts` | `gde-annotations`, FR et EN | **En partie** : statuts estimé, mesuré et calculé non joués sur P.118. Lot E23 |
| GDE-09 récit | `timeline-diagramme.ts` | `gde-timeline` : lectures identiques, aucune requête, mouvement réduit | **En partie** : aucun récit enregistré sur P.118. Lot à créer « Recettes P.118 ». Calques animés de la présentation : troisième tête 3D |
| GDE-10 révisions | `routes/geodata/diagrammes.ts` | `geodata-diagrammes-stockage.test.ts` et `geodata-diagrammes-reference.test.ts` ; `geodata-gde-gabarits` : 409 puis nouvelle preuve | **Prouvé** |
| GDE-11 exports | `export-diagramme.ts`, `gltf-ecriture.ts`, `routes/geodata/exports.ts` | `geodata-gde-exports`, `geodata-gde11` (huit verdicts), `gde-glb` ; P.118 L05 et L11 vérifiés | **En partie** : feuille composée en SVG, PDF et DXF, PR #956 (lot E22) ; refus de droit d'un GLB non joué sur P.118, lot à créer « Recettes P.118 » |
| GDE-12 GeoData et Studio | `DiagrammeEtude`, Studio 05 | `studio-gde`, `geodata-gde-sans-webgl`, FR et EN ; P.118 en anglais à 390 px vérifié | **Prouvé** |
| GDE-13 P.118 | `gde-p118.mjs`, `donnees/gde-p118.json` | Recette ci-dessus ; ce qui manque est nommé par la recette | **En partie** : six lots partiels, répartis dans les lignes ci-dessus |
| GDE-14 réemploi et mesures | Files, caches et stockage existants ([ADR-COMPUTE-01](../../continuity/decisions/ADR-COMPUTE-01.md)) | `registre-caches.test.ts`, `exports-diagramme-debit.test.ts` | **En partie** : aucune comparaison avant et après du diagramme. Lots E03 et E26 |

Six exigences prouvées, huit en partie, aucune sans code.

Essais de la spécification : T01 à T04, T06, T07, T09 et T12 ont une recette ou un essai vert. T05 l'a sur jeu d'essai, en partie
sur P.118. T08 : annulation, résultat périmé et panne sont prouvés dans le navigateur ; la suite serveur arrive avec la PR #955.
T10 (comparaison avant et après) et T11 (chaîne GeoData, diagramme, Studio, Portfolio jouée d'un bout à l'autre) restent à prouver :
E03 et E26 pour T10 ; E11 et E59 préparent T11, dont la recette revient au lot à créer « Recettes P.118 »
([contenu](CRITERES-ACCEPTATION.md)).
