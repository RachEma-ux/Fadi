# Écarts Fadi — contexte (voirie) depuis l'emplacement (F09.9)

Référence de la commande « Charger le contexte depuis l'emplacement » de la Planche (feuille de route F09 : « Contexte
bâti et voirie chargés depuis l'emplacement par le serveur »). Plan et maquette visés par le coordinateur le
21 décembre 2026 (#847). Périmètre : **voirie seule**, lue dans une couche publiée par GeoData (pour P.118, la couche
OpenStreetMap `osm-p118-voirie` de GL-OSM-R2) ; bâti **non évalué (non lu par cette commande)**. Le chargement par
fichier (extension Contexte, #534) reste inchangé.

## § 1 — Commande, panneau, lecture

- **Charger le contexte depuis l'emplacement** : Ctrl+Maj+Espace, Maj+T, Maj+W (porte Site), icône Tabler `map-down`,
  entrée dans Outils, section du panneau Site à côté de « Fusionner le levé », « Poser la parcelle », « Limite par
  coordonnées » et « Placer à sa position ».
- **Emprise** : carré de côté saisi (300 m par défaut, au plus 1 000 m) centré sur l'Emplacement, axes du dessin ; son
  emprise WGS 84 contient ses quatre coins (`empriseAutour`, conversion **explicite** `depuisDessin`). Sans Emplacement
  ni nord déclaré, la commande ne lit rien. Selon la latitude et la rotation du nord, 1 000 m peuvent dépasser la borne
  serveur de 0,02° : `empriseAutour` rend alors `null` et le panneau dit « Emprise trop grande à cette latitude : réduisez
  le côté » (même message si le serveur rejette la demande, 400), sans rien chercher.
- **Couche** : `GET /geodata/api/catalogue` ; ne sont proposées que les couches **linéaires** vectorielles qui
  recoupent l'emprise et dont la version autorise consultation **et** export. Aucune couche n'est désignée dans le code :
  une seule retenue est prise et son titre s'affiche sur la ligne « Couche », plusieurs se choisissent dans une liste.
  Les couches dont la source est une source de prix (`geodata_prix_sources`) ne sont lues qu'avec la capacité
  `prix-exporter` ; sans elle, la route répond comme pour une couche inconnue (404).
- **Provenance avant et après** : source, version, licence, attribution de la couche ; une valeur absente est « non
  évaluée ».
- **Lecture** : `GET /geodata/api/couches/:id/objets-emprise?version=&bbox=` rend les objets exacts (sept décimales, ni
  découpe ni simplification). Refus (404) : « Non évalué (lecture refusée) » ; au-delà de 5 000 objets (413) : réduire
  l'emprise ; rien n'est tronqué.
- **Pose** : les LineString et MultiLineString passent sommet par sommet par `versDessin` et deviennent des arêtes au sol
  (z = 0), **sans face**, dans un groupe verrouillé « Voirie GeoData » qui garde couche, version, licence, attribution,
  emprise, côté, nombre d'axes et d'objets écartés. Les autres géométries sont comptées « écartées », jamais converties.
  Un seul pas d'annulation, revérifié à la confirmation ; un nouveau chargement remplace ce seul groupe. Aperçu : axes
  et emprise tracés en `currentColor` (thème clair ou sombre), emprise affichée « 300 par 300 m, repère local ».

## § 2 — Écarts déclarés

- **Route GeoData ajoutée** (écart à la règle initiale « aucun code GeoData modifié », accepté au visa) : aucune route
  existante ne rendait de géométrie exacte (`/couches/:id/vue` rend des codes, `/objets/:code` une enveloppe, les tuiles
  sont quantifiées, `/diagrammes/fond` est simplifié et lié à une zone). Lecture seule, aucune migration, aucun contexte
  de projet.
- **Largeur des voies** : jamais supposée (« non évaluée »), un axe reste un axe.
- **Bâti** : non lu par cette commande, affiché « Non évalué (non lu par cette commande) » et gardé dans le groupe avec
  le motif `non-lu` ; aucun volume, aucune hauteur par défaut. L'état du bâti dans la source n'est pas jugé ici.
- **Hauteur** : les axes sont posés au sol du dessin (z = 0), sans drapage sur le terrain chargé.
- **Bornes** : côté ≤ 1 000 m dans la Planche et emprise ≤ 0,02° (vérifiée aussi dans la Planche), 5 000 objets côté
  serveur ; tenue de la lecture, pas des règles métier.
- **Arêtes sans face** : `ajouterSegments` reçoit l'option `sansFaces` (défaut inchangé) pour qu'une boucle d'axes ne
  devienne pas une surface.

## § 3 — Contrôles

Tests : `contexte-site.test.ts` (modèle pur), `contexte-geodata.test.ts` (couches retenues, réponse relue),
`objets-emprise.test.ts` (validation sans base), scénario « F09.9 » de `geodata-diagrammes.scenarios.ts` (base jetable),
registre (raccourci, icône, barre). Recette `apps/web/e2e/planche-contexte-emplacement.mjs`, FR 1 280 px et EN 390 px.
