# Écarts Fadi — contexte (voirie et bâti) depuis l'emplacement (F09.9)

Référence de la commande « Charger le contexte depuis l'emplacement » de la Planche (feuille de route F09 : « Contexte
bâti et voirie chargés depuis l'emplacement par le serveur »). Plan et maquette visés par le coordinateur le
21 décembre 2026 (#847). Périmètre : **voirie**, lue dans une couche publiée par GeoData (pour P.118, la couche
OpenStreetMap `osm-p118-voirie` de GL-OSM-R2) ; **bâti** lu depuis une couche surfacique publiée **et qualifiée**
(tranche bâti, visa du coordinateur du 22 décembre 2026), sinon **non évalué (non lu par cette commande)**. Le
chargement par fichier (extension Contexte, #534) reste inchangé.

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

## § 1 bis — Modes de la commande (T12-6)

Décision du coordinateur du 22 décembre 2026 (revue E-27 de T12-6, #884) : la commande a **deux modes**, choisis dans
sa boîte par deux boutons (groupe « Origine du contexte », `aria-pressed`, atteignables au clavier par Tab puis Entrée
ou Espace) :

- **Côté libre** (F09.9) : le carré de côté saisi autour de l'Emplacement, décrit au § 1.
- **Jeu de contexte** (T12-6) : un jeu préparé dans GeoData (« Mettre à disposition ») est relu avec son bornage et
  l'état recompté de chaque couche ; une couche au rôle déclaré est posée selon ce rôle, une couche au rôle non déclaré
  attend un choix (« Rôle non déclaré ») et n'est pas posée sans lui. Un jeu dont le côté n'est pas entier reste listé
  avec son côté exact (750,5 m). L'attribution OpenStreetMap de la fiche de source accompagne tout comptage tiré d'OSM,
  refus d'import compris.

Un mode n'est pas une commande : il n'a ni entrée au registre (`registre-sandbox.ts`, commentaire et témoin de
`registre-sandbox.test.ts`), ni raccourci, ni entrée de menu propre ; on l'atteint par la commande existante
(Ctrl+Maj+Espace, Maj+T, Maj+W).

## § 2 — Écarts déclarés

- **Route GeoData ajoutée** (écart à la règle initiale « aucun code GeoData modifié », accepté au visa) : aucune route
  existante ne rendait de géométrie exacte (`/couches/:id/vue` rend des codes, `/objets/:code` une enveloppe, les tuiles
  sont quantifiées, `/diagrammes/fond` est simplifié et lié à une zone). Lecture seule, aucune migration, aucun contexte
  de projet.
- **Largeur des voies** : jamais supposée (« non évaluée »), un axe reste un axe.
- **Bâti** : proposé seulement depuis une couche de polygones dont la version est **qualifiée** (une version provisoire
  ou sans qualification n'est pas proposée), consultable et exportable, **et qui expose la balise OSM `building`** : la
  qualification porte sur la version, pas sur l'usage, et une couche de communes ou de parcelles ne devient pas du bâti
  (revue E-27). Un objet sans `building`, ou `building=no`, est écarté et compté ; désigné d'office s'il est seul, « Sans bâti »
  toujours possible. Chaque anneau (Polygon, MultiPolygon, cours comprises) est posé en arêtes au sol, sans face.
  **Hauteur** : du seul attribut OSM `height` écrit en mètres (« 12 », « 12.5 », « 12 m ») ; pieds, virgule, plage,
  liste ou absence : « non évaluée », avec l'écrit de la source gardé. Une hauteur évaluée ajoute le contour haut et
  les arêtes verticales (aucune face). **Niveaux** : `building:levels` relu comme un nombre entier, **jamais converti
  en hauteur** (aucune hauteur d'étage supposée). Provenance du bâti (couche, version, licence, attribution) gardée
  dans le groupe à côté de celle de la voirie. Sans couche bâtie qualifiée dans l'emprise : « Non évalué (aucune couche
  bâtie qualifiée dans l'emprise) » ; sans choix : motif `non-lu`.
- **Voirie attestée** (avis E-27 Claude, règle 7) : une couche n'est proposée comme voirie que si sa version est
  **qualifiée** et qu'elle expose la balise OSM `highway` ; chaque axe doit porter `highway`, sinon il est écarté et
  compté. Une couche linéaire qui ne se déclare pas voirie (« Canaux d'eau », cours d'eau, lignes électriques) n'est
  jamais supposée en être : le panneau la compte (« couche(s) linéaire(s) écartée(s) ») et, sans voirie qualifiée,
  affiche un refus explicite (« la voirie n'est pas évaluée »). `building` n'est retenu que comme texte différent de
  `no` ; ses valeurs (`roof`, `ruins`…) sont reprises telles que la source les déclare (écart déclaré).
- **Formes dégénérées** : une ligne dont tous les sommets sont confondus n'est pas un axe, un anneau de moins de trois
  sommets distincts ou d'aire nulle écarte son emprise ; un segment nul n'est jamais posé. Une lecture sans axe ni
  emprise utilisable est refusée (« vide ») et ne remplace pas le contexte en place.
- **Réponse tardive** : une lecture n'est affichée et posable que pour la demande qui l'a produite (côté, emplacement,
  couches) ; changer le côté ou une couche pendant la lecture la jette, la pose prend toujours le côté de la lecture.
- **Propriétés servies** : la route ne rend que les propriétés que la couche expose (`proprietes_exposees` de sa
  fiche), valeurs scalaires telles quelles ; rien n'est converti côté serveur.
- **Hauteur** : les axes sont posés au sol du dessin (z = 0), sans drapage sur le terrain chargé.
- **Ponts (GEO-034)** : une voie est un pont si elle porte la balise `bridge` (autre que `no`), ou `pont` = « oui », écrit
  par la lecture à l'emprise pour chaque voie ; si aucune voie lue ne le dit, les ponts sont « non évalués », pas absents.
  **Hauteur au-dessus de la voie franchie** : du seul attribut `maxheight:physical` (hauteur libre physique sous
  l'ouvrage), en mètres, porté par la voie qui passe dessous ; le pont y est posé, un montant à chaque bout. `height`
  désigne sur un pont la hauteur de l'ouvrage, `layer` un ordre de superposition et `maxheight` une limite de
  circulation : aucun des trois ne donne la hauteur du pont. Voie franchie en tunnel, relevé absent, illisible, relevés
  différents ou voie qui passe sous plusieurs ponts : hauteur « non évaluée », tracé en tirets, à plat. Les tirets sont un
  dessin, sans mesure de l'ouvrage. Une zone lue avant cette balise reste muette sur ses ponts jusqu'à sa relecture.
- **Bâti du site (GEO-007)** : dans une variante, le panneau « Variantes » compte et masque les bâtiments du contexte qui
  ont une surface commune avec la limite cadastrale posée. Un contact (moins de 2 cm, l'arrondi des coordonnées lues) ne
  compte pas. La variante masque le groupe entier du contexte et porte une copie sans ces bâtiments : le contexte de la
  base n'est jamais modifié, « Réafficher » et la base le ramènent, « Retenir » ne l'efface pas. Un contexte rechargé
  refait le compte des variantes qui masquaient. Un contexte posé avant ce lot est à recharger pour être compté.
- **Bornes** : côté ≤ 1 000 m dans la Planche et emprise ≤ 0,02° (vérifiée aussi dans la Planche ; le serveur admet une
  marge d'arrondi de 1e-6°, une emprise écrite pile à 0,02° restant valide), 5 000 objets côté serveur ; tenue de la
  lecture, pas des règles métier. Solution provisoire validée pour P. 118 bis (sélection par l'utilisateur plus tard).
- **Largeur des voies (GL-OSM)** : sans balise `width` comme avec une largeur non interprétable, la propriété
  `motif_largeur` et l'indicateur de la fiche disent le même motif, `non-evaluee`.
- **Arêtes sans face** : `ajouterSegments` reçoit l'option `sansFaces` (défaut inchangé) pour qu'une boucle d'axes ne
  devienne pas une surface.

## § 3 — Contrôles

Tests : `contexte-site.test.ts` (modèle pur), `contexte-geodata.test.ts` (couches retenues, réponse relue),
`objets-emprise.test.ts` (validation sans base), scénario « F09.9 » de `geodata-diagrammes.scenarios.ts` (base jetable),
registre (raccourci, icône, barre). Recette `apps/web/e2e/planche-contexte-emplacement.mjs`, FR 1 280 px et EN 390 px (voirie seule, puis voirie et
bâti qualifié : couche provisoire écartée, une hauteur évaluée, une non évaluée malgré ses niveaux).
