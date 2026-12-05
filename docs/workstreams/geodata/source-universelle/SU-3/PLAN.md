# SU-3 — Plan et choix structurants

Mis à jour : 5 décembre 2026, 18 h 20 (heure suisse).

## Constat avant réalisation (`main@b446dbe8`)

- GeoData a déjà : emplacements (`geodata_emplacements`, panneau « Emplacements Projets »), zones d'étude
  (`geodata_zones`, outils de dessin), import GeoJSON personnel (versions privées publiées dans l'espace), lecture de site
  (« Que sait-on d'ici ? »), terrain distant (TER-09, seule sortie du **serveur** vers un fournisseur), fonds de carte des
  fournisseurs (tuiles demandées par le **navigateur**).
- Une base partagée **`sites_projet`** existe depuis le 27 novembre 2026 (`/sites/api`, bouton « Sites » de GeoData, menu
  « Sites » de la Planche, étape 01 du Parcours) : zone indicative `Polygon` simple, fichiers archivés tels quels,
  liens vers un projet. Elle ne couvre ni le multipolygone, ni les périmètres d'analyse, ni l'activation d'une garde.
- Le lecteur KML de la Planche (`packages/sandbox-planche-model/src/kml.ts`) est hors des frontières de GeoData
  (`independance.test.ts` interdit `@parcours/sandbox-planche-model` et `modules/sandbox`).

## Choix retenus

| # | Choix | Raison |
| --- | --- | --- |
| C1 | Table dédiée **`geodata_sites`** (migration `0023_geodata_sites.sql`, `init.sql` gelé), dans l'espace personnel. | Un site n'est pas une couche : l'import personnel publie une version immuable versionnée au catalogue de l'espace (source, licence, droits), inadaptée à un objet éditable avec périmètres et état actif. `sites_projet` ne peut pas être référencé depuis le noyau GeoData (GEO 04 : tables `geodata_*` → `users` / `geodata_*` seulement, aucun mot « projet » dans le code), sa zone est un `Polygon` simple et son `PUT` remplace le contenu en bloc (les autres modules effaceraient la géométrie multipolygonale). |
| C2 | Lecteur KML / KMZ **propre à GeoData** (`kml-site.ts`), pur, sans dépendance ajoutée : XML minimal, ZIP lu par le répertoire central, `DecompressionStream("deflate-raw")` borné, CRC contrôlé. | Les frontières interdisent le lecteur de la Planche ; celui-ci pose sa lecture dans un dessin, celui de GeoData rend une géométrie de site. ~200 lignes, testées sur fixtures synthétiques. |
| C3 | Le fichier n'est **jamais** envoyé : lu dans le navigateur, l'utilisateur coche les polygones ; seule `{ nom, origine, geometrie, perimetres }` part à `/geodata/api/sites`. | Exigence du maître d'ouvrage ; test statique `site-prive-ops.test.ts` (une seule lecture du fichier, par le lecteur pur ; appels API du volet en liste fermée). |
| C4 | Périmètres = **cercles centrés sur le centre du site** (centroïde indicatif), rayon déclaré en mètres ; `null` = non défini. | Aucune distance par défaut (aucune constante dans le code) ; un tampon autour du contour exigerait un calcul géodésique non demandé. La forme est déclarée (`FORME_PERIMETRE`). Ordre non croissant signalé, jamais bloquant. |
| C5 | Garde **côté serveur, faisant autorité** : un site **actif** par espace (index unique partiel) ; l'intergiciel `gardeSitesPrives` (toute l'API GeoData) lit l'état en base (cache 5 s, invalidé à chaque (dés)activation) et ouvre un contexte `AsyncLocalStorage` ; le client `ClientServiceDistant` (seul point de sortie du serveur vers une origine distante) refuse **avant tout appel**. | Ne dépend d'aucun en-tête du client ; couvre point, profil, statistiques, plage, tuiles et courbes du terrain distant, et la lecture « Que sait-on d'ici ? ». Le refus devient « indisponible » avec son motif, jamais une valeur. |
| C6 | Entrée « Site de projet » dans la **mini-barre** (sous « Emplacements Projets »), icône propre, **Alt+B**, volet `site-prive` ; `BarreOutilsCarte.tsx` non touché (lot Colorgram CG-B). | Règle « icône, place, raccourci », contrôlée par `barre-outils.test.ts` et `raccourcis.test.ts`. |
| C7 | Le site est montré sur la carte (calque hors composition), **masqué à l'export et à l'impression** ; puce « Site privé actif » sur la carte. | Une image exportée ne révèle jamais le contour privé. |

## Ce qui est garanti / ce qui ne l'est pas

- **Garanti** : le fichier KML / KMZ ne quitte pas le navigateur ; tant qu'un site privé est actif, le serveur ne fait
  aucune requête vers un fournisseur externe pour les requêtes de ce compte (test `distant.test.ts`, « garde de
  confidentialité des sites privés (SU-3) » : aucune requête à l'origine, aucune au service `terrain-distant`) ; le site
  n'apparaît dans aucun export de carte ni au catalogue ; le journal ne garde ni coordonnée ni nom.
- **Non garanti (déclaré à l'interface)** : les tuiles d'un fond de fournisseur (MapTiler, XYZ, fonds du serveur) sont
  demandées **par le navigateur** et révèlent la zone affichée — le volet le dit et propose le fond neutre ; un site
  **inactif** n'ouvre pas la garde ; une lecture déjà en cache côté serveur reste servie (aucune sortie).

## Choix à faire valider par le maître d'ouvrage

1. **Convergence avec `sites_projet`** : garder deux objets (site privé GeoData / site de la base partagée) ou faire
   évoluer la base partagée (multipolygone, périmètres, garde) et y rattacher GeoData. Recommandation : convergence dans un
   lot dédié, après décision, car elle touche l'étape 01, la Planche et le schéma partagé.
2. Forme des périmètres (cercle centré, C4) ou tampon autour du contour.
3. Activation explicite (C5) plutôt qu'automatique à l'ouverture d'un site.
4. Raccourci Alt+B.
