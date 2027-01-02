# GeoData — exploitation et données

Module autonome des projets (ADR-GEODATA-01, ADR-GEODATA-02). Page `/geodata`, API `/geodata/api`, tables `geodata_*`.

Formats remis, relus et refusés, avec leurs écarts : [allers-retours.md](allers-retours.md).

## Configuration

| Variable | Effet | Défaut |
| --- | --- | --- |
| `GEODATA_ENABLED` | `false` ferme toute l'API GeoData (404) ; la page affiche alors ses états d'erreur. Désactivation fonctionnelle sans migration. | activé |
| `GEODATA_FONDS` | Fonds raster autorisés, JSON `[{ "id": "plan-x", "libelle": "…", "tuiles": ["https://…/{z}/{x}/{y}.png"], "attribution": "…", "export": false, "zoomMax": 19 }]`. Ne déclarer qu'un fournisseur dont les conditions (usage, quotas, attribution, export) sont qualifiées. Une entrée invalide est ignorée. | fond neutre seul |
| `GEODATA_TILE_RATE_LIMIT` | Requêtes de tuiles par minute et par adresse : tuiles vectorielles, étiquettes, images raster, terrain et courbes de niveau (X-257). Les autres requêtes GeoData gardent la limite de l'API (`API_RATE_LIMIT`, 300). | 3000 |

Aucun géocodeur externe n'est appelé (D-GD-05) : recherche locale des unités et coordonnées « lon … lat … ».

## Rôles GeoData

Trois rôles distincts, jamais déduits d'un rôle de projet ou de plateforme : `gestionnaire-donnees` (prépare),
`responsable-publication` (publie, retire), `administrateur` (attribue les rôles par l'API `/geodata/api/admin/roles`).
Aucun n'implique les autres. Désigner d'abord les **comptes Fadi** (adresses de connexion) qui les reçoivent.

## Outils d'exploitation (image de production)

Les deux outils sont compilés dans l'image, à côté du serveur, comme `create-admin.mjs`, et s'exécutent avec la base et
le compte applicatif du conteneur (`DATABASE_URL`, sans DDL) — aucun secret à recopier :

```sh
# Rôles (amorçage ; ensuite l'administrateur GeoData passe par l'API)
docker compose --env-file .env.deploy exec app node apps/api/dist/geodata-role.js --email <compte> --role administrateur
docker compose --env-file .env.deploy exec app node apps/api/dist/geodata-role.js --email <compte> --role gestionnaire-donnees
docker compose --env-file .env.deploy exec app node apps/api/dist/geodata-role.js --email <compte> --role responsable-publication

# Limites administratives du Maroc (HCP, RGPH 2024) : préparation (rapport de contrôle affiché), puis publication après examen.
docker compose --env-file .env.deploy exec app node apps/api/dist/geodata-reference.js --fiche hcp-rgph2024-population-regions --preparateur <gestionnaire>
docker compose --env-file .env.deploy exec app node apps/api/dist/geodata-reference.js --fiche hcp-rgph2024-population-regions --preparateur <gestionnaire> --publier-par <responsable>

# Toutes les fiches livrées d'un coup (HCP, OpenStreetMap, OurAirports, rasters) : une déjà importée n'est pas recréée.
docker compose --env-file .env.deploy exec app node apps/api/dist/geodata-reference.js --fiche toutes --preparateur <gestionnaire> --publier-par <responsable>
```

En préproduction, le conteneur s'appelle `fadi-preprod-app-1` (`sudo docker exec fadi-preprod-app-1 node apps/api/dist/…`).
Le contrôle CI `image` exécute `geodata-role.js` dans le conteneur construit et vérifie la présence des fiches.

## Terrain haute résolution : catalogue et import contrôlé (lot TER-02, Issue #381)

Plan et décisions : `docs/workstreams/geodata/terrain/` (`PLAN.md`, `DECISIONS.md`, `TER-02.md`). Les fichiers d'altitudes
vivent dans le volume nommé `fadi-preprod-terrain` (dérogation D-GD-29 décidée, TER-D5) : `depot/`, `travail/`,
`originaux/<sha256>` (lecture seule), `derives/` ; la base garde fiche, empreinte, en-tête lu, état et événements
(`geodata_terrain_*`). L'API monte le volume en lecture seule ; seul le service à usage unique `terrain-import` (profil
`terrain`) y écrit. Quota : `GEODATA_TERRAIN_QUOTA_GO` — en préproduction `PREPROD_GEODATA_TERRAIN_QUOTA_GO`, **30 Go**
par défaut (TER-D7 révisée le 3 novembre 2026 : `/mnt/data`, racine des données Docker, porte aussi la base et les
sauvegardes de la production) ; 60 Go hors préproduction si la variable est absente.

En préproduction, `terrain-import` ne se lance **que** par `fadi-preprod` (garde d'isolation, rôles, copie figée du commit
approuvé, fichier d'environnement existant, journal `fadi-preprod show <run> terrain.log`) — jamais par un `docker compose`
direct. Fiches : noms de la liste fermée `docs/geodata/terrain/*.json` du commit approuvé ; aucune adresse ni chemin.

```sh
sudo fadi-preprod terrain --etat                                     # versions, états, motifs, étiquettes (opérateur admis)
# Administrateur seulement (écritures : sortie vers la source, disque partagé avec la production, décision de publication) :
sudo fadi-preprod terrain --telecharger gedtm30-v1-2-benslimane      # original d'une fiche livrée → depot/ (empreinte contrôlée)
sudo fadi-preprod terrain --importer gedtm30-v1-2-benslimane --par <gestionnaire-donnees>
sudo fadi-preprod terrain --lever <gdtv_…> --par <responsable-publication> --motif "…" \
    --reference-libelle "…" --reference-source "…" [--reference-code EPSG:nnnn]   # décision consignée (TER-D13)
# Travailleur GDAL (terrain-worker, TER-03) : voir « Traitement et porte qualité » ci-dessous.
```

La garde tient une **liste fermée** des services (`db`, `migrate`, `app`, `recette`, `terrain-import`, `terrain-worker`) :
tout autre service, quel que soit son profil, est refusé.

Hors préproduction (développement) : `npm run geodata:terrain -- --etat` etc., mêmes options.

Traitement et porte qualité (TER-03, TER-D6) : le service `terrain-worker` (image applicative + GDAL 3.6.2 épinglé,
profil `terrain`) calcule pour chaque version prête au traitement le COG d'altitude (relu et comparé cellule à cellule à
l'original), la pente et l'ombrage en COG, la couverture exacte en WGS 84 et les courbes de niveau à l'équidistance permise
(TER-D17) ; la version passe en attente de revue avec un rapport « non évaluée ».

```sh
# Préproduction : par fadi-preprod seulement (garde, rôles, copie figée) ; administrateur.
sudo fadi-preprod terrain worker --essai-gdal                    # essai du travailleur (fixture « test seulement »)
sudo fadi-preprod terrain worker --traiter [<gdtv_…>] [--par <gestionnaire-donnees>]   # dérivés, couverture, courbes → revue
sudo fadi-preprod terrain worker --controler <gdtv_…> --points <nom> --methode "…" --par <gestionnaire-donnees> \
    [--cible-rmsez 0.10 --cible-p95 0.20 [--cible-classe sol-nu]]   # rapport qualité depuis /opt/fadi-preprod/controles/<nom>.csv
sudo fadi-preprod terrain worker --decider <gdtv_…> --decision accepte|quarantaine|retire --motif "…" --par <responsable-publication>
```

Points de contrôle en préproduction (emplacement fermé, TER-D20) : l'administrateur dépose le CSV sur le VPS dans
`/opt/fadi-preprod/controles/<nom>.csv` (dossier `root` 0700, fichier `root` 0600, ≤ 10 Mo), par exemple
`sudo install -d -m 0700 /opt/fadi-preprod/controles && sudo install -m 0600 releve.csv /opt/fadi-preprod/controles/releve-gnss.csv`.
`--points` ne prend que `<nom>` (jamais un chemin) ; `fadi-preprod` refuse un lien, un fichier modifiable par d'autres ou
trop gros, journalise l'empreinte SHA-256 du CSV et le transmet au conteneur sur l'entrée standard (`--points /dev/stdin`) :
aucun montage de l'hôte, aucun chemin dans le conteneur.
Hors préproduction (développement) : `npm run geodata:terrain -- --controler <id> --points <csv> --methode "…" --par …`.
Services (TER-04, `docs/workstreams/geodata/terrain/TER-04.md`) sous `/geodata/api/terrain` : `jeux`, `point`, `profil`,
`statistiques`, `tuiles/:version/:style/:z/:x/:y`, `courbes/:version/:z/:x/:y` (MVT), `exports` ; seules les versions
publiées sont servies. Publication et retour arrière : `sudo fadi-preprod terrain worker --publier <gdtv_…> --motif "…" --par <responsable-publication>` (ou
`POST /geodata/api/terrain/versions/:id/publier`). Exports préparés par le travailleur : `sudo fadi-preprod terrain worker --exports`, ou
`sudo fadi-preprod terrain worker --continu 30` (traitements et exports en boucle, conteneur détaché unique arrêté par
`sudo fadi-preprod terrain worker --arreter`, TER-D20). À chaque changement d'image, à la montée comme au retour arrière,
`migrate` et `up` arrêtent ce conteneur puis le relancent sur la nouvelle image avec la même pause ; si la relance échoue,
le journal donne la commande à passer. Une exécution unique (`--exports`, `--traiter`) prend le verrou des autres commandes. Drapeau : `GEODATA_TERRAIN_ENABLED=false` ferme les services.

Le travailleur valide `GEODATA_TERRAIN_EXPORT_DUREE_HEURES` au démarrage de `--exports` ou `--continu`. En préproduction,
`PREPROD_GEODATA_TERRAIN_EXPORT_DUREE_HEURES` est transmis au seul `terrain-worker`. Le défaut est de 24 h si la variable
est absente. Une valeur renseignée doit être un entier décimal positif dans la borne `integer` de PostgreSQL. Une valeur
vide ou invalide arrête le démarrage. La durée commence à la publication du fichier et l’échéance `expireLe` est conservée
en base. Un export déjà prêt garde son échéance.

Plans d'acquisition (SU-5) : un plan autorisé puis lancé attend son travailleur. Sans lui, il reste « en cours ».

```sh
sudo fadi-preprod terrain acquisitions --continu 60   # administrateur : en boucle, une pause de 60 s (5 à 3600) entre deux relevés
sudo fadi-preprod terrain acquisitions --etat         # opérateur admis : en marche ou non, cadence, dernières lignes
sudo fadi-preprod terrain acquisitions --arreter      # l'exécution en cours rend sa place ; le plan reprend au prochain lancement
```

Un seul travailleur à la fois (`fadi-preprod-acquisitions`). Un déploiement le relance à la même cadence sur le nouveau
commit ; s'il était arrêté, il le reste.

Fiches de connecteur (G04) : une fiche qualifiée dont la version porte `connecteur` (adresses épinglées, empreintes) déclare
aussi `normalisation` : `crs`, `axes` (`xy` ou `yx`) et `unites` par propriété. L'original est archivé tel quel, la version
préparée à part, puis publiée par la procédure habituelle. Une déclaration absente, ou une partie de fiche que cette
préparation n'écrit pas (indicateurs, superficie, archives, territoire, tableau, annexes, qualification, raster), arrête
l'exécution avec sa raison. **Aucune fiche livrée ne porte encore de connecteur** : les adresses et empreintes restent à
qualifier source par source.

Fond mondial à la demande (TER-09, `docs/workstreams/geodata/terrain/TER-09.md`) : fiches **distantes**
`gedtm30-v1-2-mondial` (MNT) et `copernicus-glo30-mondial` (MNS, dalles 1° × 1°), lues par plages HTTP dans l'emprise
affichée seulement, par le seul service `terrain-distant` (réseaux `front` + `internal`, aucune base, cache
`cache-distant/` du volume borné par `PREPROD_GEODATA_TERRAIN_CACHE_QUOTA_GO`, éviction LRU, budget
`PREPROD_GEODATA_TERRAIN_DISTANT_*`). Liste fermée des services de la garde : `db`, `migrate`, `app`, `recette`,
`terrain-import`, `terrain-worker`, `terrain-distant`.

Occupation du sol à 10 m : la fiche « occupation du sol » du catalogue thématique lit par le même service les tuiles
d'origine ESA WorldCover 2021 (`esa-worldcover.s3.eu-central-1.amazonaws.com`), autour de la zone seulement et jusqu'à
4 millions de cellules (environ 17 km de côté au Maroc). L'édition publiée `esa-worldcover-mar-occupation-sol` commande :
droits, légende, millésime ; la retirer ferme aussi cette lecture. Au-delà du plafond, sur un serveur sans
`GEODATA_TERRAIN_DISTANT_URL` ou pour un site privé actif, la grille publiée de 1,1 km sert. Elle sert aussi quand le service
est arrêté ou date d'une version qui ne connaît pas cette source ; la fiche dit alors que la lecture à 10 m est indisponible.
Source muette : « non évalué ». La liste fermée des sources est dans l'image du service : le relancer (`--arreter` puis
`--demarrer`) après une mise à jour de l'application ouvre la lecture à 10 m.

```sh
sudo fadi-preprod terrain distant --demarrer | --arreter | --vider   # administrateur (conteneur fadi-preprod-terrain-distant)
sudo fadi-preprod terrain distant --etat                             # opérateur admis : cache, budget, compteurs
sudo fadi-preprod terrain --importer gedtm30-v1-2-mondial --par <gestionnaire-donnees>   # en-tête lu à la source, rien de déposé
```

Ensuite même cycle que toute version (levée consignée, `worker --traiter`, `--decider`, `--publier`) ; procédure complète
dans `TER-09.md`. Service arrêté ou source injoignable : « indisponible », jamais une valeur.

Points de contrôle : CSV `id;x;y;z;classe;incertitude` dans le repère natif de la version, points **indépendants** (exclus
de l'ajustement) ; biais, RMSEz et P95 (rang le plus proche) exactement comme au plan ; un point sans valeur du modèle est
exclu et listé. La publication (accepté → publié) vient avec le lot TER-04.

Cycle de vie (TER-D12) : déposé → validation → rejeté | quarantaine | prêt au traitement → revue → accepté → publié →
remplacé | retiré. Une référence verticale inconnue, un datum incompatible, un NoData inconnu ou un écart avec la fiche
mettent la version en quarantaine ; un fichier mal formé est rejeté (jamais archivé). Rien n'est deviné ni corrigé.

## Chaîne d'import de référence (D-GD-04, D-GD-07)

Réception → empreinte SHA-256 comparée à la fiche → lecture (GeoJSON CRS84, ou GeoPackage EPSG:4326 lu sans GDAL) →
contrôles (validation partagée, codes texte uniques et présents) → version **en préparation** → publication séparée
(un droit `inconnu` pour la consultation ou les tuiles, ou des contrôles en échec, bloquent la publication).

- `--fiche` : chemin d'une fiche, ou nom d'une fiche qualifiée (`docs/geodata/sources/<nom>.json`, embarquées dans
  l'image sous `apps/api/dist/geodata-sources/`). Sans `--fichier`, la donnée est téléchargée depuis l'adresse de la fiche
  et son empreinte vérifiée.
- **Relance** : une empreinte déjà importée pour la même source ne crée pas de nouvelle version ; avec `--publier-par`,
  la version restée **en préparation** est alors publiée, aux mêmes conditions (rôle, contrôles réussis, droits). La
  publication peut aussi se faire par l'API : `POST /geodata/api/admin/versions/:id/publier` (compte responsable).
- **Emprise couverte** (migration 0129) : au moment de publier par l'API, le responsable peut déclarer la zone que la source
  renseigne vraiment : `{ "empriseCouverte": { "geometrie": <Polygon ou MultiPolygon WGS 84>, "base": "<ce qui la fonde>" } }`.
  Elle est figée avec la version. Une version publiée sans elle la reçoit une seule fois, depuis ☰ › Administration GeoData ›
  « Emprise couverte » ou `POST /geodata/api/admin/versions/:id/emprise-couverte` (migration 0186). Sans déclaration, ou avec une publication par `--publier-par`, elle reste nulle et la
  couverture est « non évaluée » ; elle n'est jamais déduite de l'étendue des objets.
- Attendu pour le pilote : ADM1 12 unités, empreinte `6c4e3e25…129f` ; ADM2 75 unités, empreinte `5b3f09cb…1714`. Ces
  limites représentent l'année 2017 (geoBoundaries, d'après OpenStreetMap) : elles ne sont pas un découpage officiel.

Développement (dépôt complet) : `npm run geodata:role --workspace=@fadi/api -- …` et
`npm run geodata:import-reference --workspace=@fadi/api -- --fiche <nom ou chemin> …`.

Fiches de source : `docs/geodata/sources/*.json` (producteur, adresse, empreinte, période, licence, attribution, droits par
usage, précision, conditions). Le jeu `apps/api/test-corpus/geodata/synthetique-unites.*` est **synthétique** (tests et
recette uniquement), n'est pas embarqué dans l'image et ne doit jamais être publié sur un environnement réel.

Fiches de connecteur à la demande : `docs/geodata/sources/connecteurs/*.json` (règle du 22.12.2026, sources lues par
zones à la demande sans version importée ; ce qu'elles qualifient et ce qu'elles ne qualifient pas :
[CONNECTEURS-A-LA-DEMANDE.md](CONNECTEURS-A-LA-DEMANDE.md)).

## Données lourdes hors du suivi Git (X-343)

Les fichiers de données de 500 000 octets et plus de `sources/donnees/` ne sont plus suivis par Git, sauf ceux que la liste
nomme dans `suivis` : ils restent des fichiers ordinaires du dépôt et n'entrent dans aucune archive. Les sources provisoires
restent suivies : leurs droits ne sont pas établis, elles n'entrent jamais dans une archive publiée. `docs/geodata/donnees-lourdes.json` garde pour chacun son chemin, sa taille, son empreinte SHA-256 et son archive ;
les fiches, qui portent la même empreinte, restent suivies et ne changent pas.

- **Remettre les fichiers** : `npm run geodata:donnees`. La construction de l'API (donc l'image), les essais de l'API,
  `npm run dev:api` et `npm run geodata:import-reference` le font d'eux-mêmes. Un fichier introuvable ou altéré arrête la
  construction : une image sans lui marquerait ses données « retirées » en base.
- **Emplacements**, dans l'ordre : `GEODATA_DONNEES_ARCHIVE` (archive ou dossier local, pour une machine sans réseau),
  historique Git du clone, archive publiée (Release GitHub `donnees-geodata-<édition>`, en prérelease), version figée du
  dépôt. Chaque octet est contrôlé, d'où qu'il vienne ; un fichier différent sur le disque n'est jamais écrasé. Avec plusieurs
  archives et sans réseau, les extraire dans un même dossier et donner ce dossier.
- **Image Docker** : elle ne voit ni l'historique Git ni `GEODATA_DONNEES_ARCHIVE` ; elle lit l'archive publiée, puis la
  version figée. Ce téléchargement a sa propre couche, gardée en cache tant que la liste ne change pas : les déploiements
  suivants ne téléchargent rien. Si le réseau manque alors que la couche n'est pas en cache, la construction s'arrête et la
  version servie reste en place ; relancer suffit.
- **Ajouter ou remplacer** un fichier lourd : le déposer à son chemin, puis
  `npm run geodata:donnees -- --preparer donnees-geodata-<édition>`. L'archive est écrite à la racine (ignorée par Git) ; la
  publier **avant** la PR sous l'adresse écrite dans la liste, en **prérelease** : la production ne lit que la dernière
  Release complète. Une archive publiée n'est jamais remplacée ni supprimée. Elle porte `LICENCES.md`, tiré des
  fiches, avec l'adresse de chaque licence ; un fichier sans fiche, dont la fiche refuse le partage ou dont la licence n'a
  pas d'adresse connue de l'outil, est refusé.
- **Retirer** un fichier, ou le remplacer par une édition de moins de 500 000 octets, que Git suit à nouveau :
  `npm run geodata:donnees -- --retirer donnees/<fichier>`.
- L'historique Git garde les anciennes copies : la copie de travail et les clones tronqués sont allégés, pas un clone
  complet. Ne pas réécrire l'historique tant que l'archive `donnees-geodata-1` n'est pas publiée.

## Sources ouvertes livrées avec leurs données (D-GD-12)

Couches vectorielles d'OpenStreetMap (ODbL) et d'OurAirports (domaine public), préparées par
`scripts/geodata/extraire_sources.py` (pyosmium ; extraits PBF régionaux d'OpenStreetMap, empreinte et date consignées) :
objets restreints au territoire de geoBoundaries MAR ADM1, GeoJSON déterministe dans `docs/geodata/sources/donnees/`,
fiche qualifiée à côté (`version.fichier`, empreinte contrôlée à l'import, aucun téléchargement en production). Une couche
de plus de 5 000 objets n'est pas écrite (borne V1) ; les couches raster (relief, climat, sols, imagerie) n'entrent pas
dans GeoData V1. Ces données sont collaboratives : ni exhaustives ni officielles.
Depuis D-GD-45, les administrations, hôpitaux et cliniques et gares d'OpenStreetMap ne sont plus des couches propres : ils
sont fusionnés avec le MTNRA dans la base des services publics (voir plus bas), sans aucun objet en double.

**Mise à jour des couches OpenStreetMap (GWS-570).** Cadence proposée : tous les trois mois, la première semaine de janvier,
avril, juillet et octobre ; plus tôt si une erreur gênante est signalée. Les extraits en place datent du 23 octobre 2026 :
prochain passage en janvier 2027. Procédure manuelle, jamais un téléchargement par le serveur :

1. télécharger les deux extraits (`morocco.osm.pbf`, `western_sahara.osm.pbf`), noter leur date et leur SHA-256 ;
2. lancer `extraire_sources.py --pbf … --pbf … --sortie <dossier neuf>`, puis `preparer_services_publics.py --excel <fichier du MTNRA archivé>` ;
3. comparer au jeu en place : nombre d'objets par couche ; un écart de plus de 20 % ou une couche vide se regarde à la
   main avant d'aller plus loin ; une couche de plus de 5 000 objets n'est pas écrite ;
4. remplacer fiches et données dans une demande de fusion ; l'import crée une nouvelle version, l'ancienne reste citée par
   les cartes et sert au retour arrière.

## Catégories du catalogue et disposition (D-GD-14)

La carte occupe tout l'espace. En haut à gauche : bouton « Données » (catalogue en surimpression : sections par
catégorie repliables, compte « actives / total », bascule Vecteurs / Imagerie ; onglets Couches et Légende). Barre
d'outils verticale **flottante**, à droite par défaut (zoom, nord, position, plein écran, mesurer une distance ou une
surface, zone, annotation, légende) : la poignée du haut la déplace (glisser ou flèches du clavier, double-clic pour la
remettre à droite) ; elle reste dans la carte et sa position est mémorisée dans ce navigateur. En haut à
droite : menu ☰ — Données, Mes cartes, Études, Importer, Exporter.

Menu ☰ → « Données » : catégories communes à tous les comptes. Avec le rôle « gestionnaire-donnees » (ou
« administrateur ») : créer, renommer, monter / descendre, supprimer une catégorie ; ranger une couche commune dans une
catégorie, l'en déplacer ou l'en retirer (elle revient alors à son thème). Supprimer une catégorie ne supprime aucune
couche. API : `GET/POST /geodata/api/categories`, `PATCH/DELETE /categories/:id`, `PUT /categories-ordre`,
`PUT /categories/:id/sources/:sourceId`, `DELETE /categories-sources/:sourceId` ; chaque modification est journalisée.

## Contours et limites administratives (D-GD-16)

Le contour d'une entité prend sa couleur (couleur unie ou une couleur par entité) et reste opaque même
quand l'opacité du remplissage est à 0 % : régler l'opacité à 0 % montre les seules limites. Les contours passent
au-dessus de tous les remplissages. Entre couches de limites administratives, la région est au-dessus (contour le plus
épais), puis la province, puis la commune, quel que soit l'ordre des couches ; le rang vient de la source (ADM1, ADM2,
niveau administratif OpenStreetMap).

## Sources provisoires et prix des quartiers (D-GD-54)

Une fiche peut déclarer une source **provisoire** (`version.qualification` : `{ "etat": "provisoire", "motif", "decision" }`),
admise par une décision du maître d'ouvrage pour une étape de développement. Ces fiches vivent dans
`docs/geodata/sources/provisoires/` et ne sont importées, archivées, publiées et servies que si
`GEODATA_SOURCES_PROVISOIRES=oui` (préproduction par défaut ; jamais en production : sans ce réglage la chaîne d'import
les refuse et l'API ne les sert pas, même présentes en base). L'interface les signale partout (badge « Source provisoire »,
qualification dans la fiche de la couche, avertissement dans la fiche d'information).

Seule source provisoire livrée : **Prix des quartiers (FeenWay, provisoire)** — 1 368 quartiers, 58 villes, prix moyen /
minimal / maximal au m² (DH/m²) et indice de confiance tels qu'affichés par FeenWay le 31 octobre 2026 ; catégorie
« Immobilier et foncier » ; export, téléchargement, partage et usage commercial refusés. Import manuel :

```sh
GEODATA_SOURCES_PROVISOIRES=oui node apps/api/dist/geodata-reference.js --fiche feenway-prix-quartiers --livraison
```

Afficher : pastille « Immobilier et foncier » — le prix moyen au m² devient l'indicateur actif, écrit sur chaque quartier,
couches colorées en 5 classes (jaune → rouge) avec leur légende sur la carte (D-GD-55 ; case « Colorer selon
l'indicateur » dans le panneau Couches).

Sources futures de prix : déclarer la source dans `scripts/geodata/sources-prix/` puis
`python3 -I scripts/geodata/preparer_prix_quartiers.py --declaration scripts/geodata/sources-prix/<source>.json` (schéma
commun, mêmes indicateurs : rien à changer dans le code) ; procédure complète dans `scripts/geodata/sources-prix/README.md`.

## Barre du bas sur téléphone (D-GD-52)

Au téléphone, une barre en bas de l'écran donne Carte (Alt+X), Chercher (Alt+R), Couches (Alt+C) et Enregistrer
(Alt+E).

## Synthèse d'une entité et fiabilité déclarée (D-GD-50, D-GD-51)

La fiche d'une région ou d'une province donne, pour l'indicateur actif, le min, la moyenne simple et le max de ses
subdivisions, avec la source. Elle affiche aussi la fiabilité déclarée par la source (indice de confiance de l'entité,
précision, période, date de récupération) ; ce qui n'est pas déclaré est « Non évalué ».

## Pastilles de thème (D-GD-48)

En haut de la carte, une pastille par catégorie du catalogue affiche ou masque d'un clic toutes ses couches ; son badge
compte les objets dessinés dans la vue. « Thèmes » (Alt+T) replie la bande.

## À proximité (D-GD-49)

La fiche d'un objet compte, pour chaque couche de points affichée, les objets à moins de 250 m à 5 km (rayon au choix)
et donne le plus proche. Route `GET /geodata/api/couches/:id/objets/:code/proximite?rayon=500&couches=a,b`.

## État des couches (D-GD-47)

Dans le panneau Couches, chaque couche visible dit si elle charge, combien de ses objets sont dessinés dans la vue, ou
qu'aucun objet n'est dans la vue.

## Plan / Satellite (D-GD-46)

Le globe de la mini-barre (Alt+S) bascule entre la vue satellite et la vue plan du fournisseur réglé dans Paramètres.
Sans clé MapTiler, aucun fond satellite n'existe : le bouton est désactivé et le dit.

## Recherche de la carte (D-GD-35)

La recherche (nom, code HCP, « lon … lat … ») s'ouvre par la **loupe** de la mini-barre placée sous la barre d'outils
(Alt+R) : barre flottante à gauche de la loupe, même champ et même logique qu'auparavant. Échap, un nouvel appui sur la
loupe ou un clic sur la carte la referment ; le texte saisi est gardé. La barre au-dessus de la carte ne porte plus de
champ de recherche (Fond, Fournisseurs, Enregistrer et menu restent).

## Mini-barre, menu « Cartes » et collections (D-GD-36)

Sous la loupe, la mini-barre porte **Enregistrer** (même action que le bouton de la barre) et **Fond de carte** (liste des
mêmes fonds que le sélecteur). Le menu ☰ regroupe sous **Cartes** : Mes cartes, Collection et Fournisseurs (Partager :
bientôt). Une **collection** est un ensemble ordonné de références vers des cartes enregistrées (atlas) ; concept, modèle
de données et API : [`docs/workstreams/geodata/COLLECTIONS.md`](../workstreams/geodata/COLLECTIONS.md).

## Onglets et tableau de bord RGPH 2024 (D-GD-37)

La barre au-dessus de la carte est une barre d'onglets : **Cartes thématiques** (la carte), **Chiffres clés 2024**,
**Tableaux RGPH 2024**, **CEE 2024**, **Concepts et définitions** ; ☰ à droite. Chaque onglet a son adresse
(`/geodata/chiffres-cles`…) ; la carte reste telle quelle quand on revient. La zone affichée est celle sélectionnée sur
la carte (ou le niveau de la barre territoriale), sinon le Royaume du Maroc ; un filtre de zone la change. L'état
d'enregistrement de la carte est la pastille de l'icône Enregistrer. Données, calculs déclarés et données manquantes :
[`docs/workstreams/geodata/TABLEAU-DE-BORD.md`](../workstreams/geodata/TABLEAU-DE-BORD.md).

## Lecture de l'emprise (D-GD-40)

- **Synthèse de la vue** (barre d'outils, Alt+V) : pour chaque couche d'objets visible, « N dans la vue sur T » (objets
  lus en base qui recoupent la vue) ; avec un indicateur actif, min, moyenne simple et max des entités évaluées de la vue
  et nombre d'entités non évaluées. Route `GET /geodata/api/couches/:id/vue?bbox=ouest,sud,est,nord`.
- **Regrouper les points** (case par couche de points, barre d'outils, Alt+G) : grappes numérotées calculées dans les
  tuiles (`/tuiles/…?regrouper=1`) jusqu'au zoom 13 ; un clic sur une grappe s'en rapproche.
- **Adresse de la vue** : la carte ouverte, les couches et l'indicateur actif s'écrivent dans le fragment de l'adresse,
  jamais la position (D-GD-61). Rechargement et retour arrière reprennent la dernière vue depuis la session de l'onglet.
  « Copier l'adresse de cette vue » (Alt+K) propose « Sans la position » ou « Avec la position » (`#v=…`) ; un
  destinataire ne voit que les couches qu'il peut déjà consulter.
- **Zoom** affiché en permanence en bas à gauche de la carte.

## Services publics : MTNRA et OpenStreetMap fusionnés (D-GD-43, D-GD-45)

Sources :
- « Coordonnées alphanumériques des administrations disponibles sur le portail maps.service-public.ma » (Ministère de la
  Transition numérique et de la Réforme de l'Administration, data.gov.ma, données de mai 2022, ODbL), fichier
  `donnees-geoportail-open-data-2022.xlsx` (SHA-256 `7d1a4d30…a6f920`, 17 499 lignes, 17 473 points retenus) ;
- extraits OpenStreetMap « administrations », « hôpitaux et cliniques » et « gares » (2 495 objets, ODbL).

**Une seule base, sans doublon** : 19 797 objets en 13 couches `services-publics-<région>` (Casablanca-Settat découpée
par province sous la borne de 5 000 objets), catégorie « Équipements et services ». Propriété `source` : `mtnra`,
`mtnra+osm` (objet OSM apparié et fusionné dans le point du MTNRA, dont les attributs priment, référence `osm`) ou
`osm` (objet ajouté). Règle d'appariement : moins de 150 m, même famille, même échelon, natures compatibles, au moins la
moitié des mots distinctifs en commun, ou nom identique. Un objet à plusieurs candidats est gardé et marqué
`doublon_probable`. Dans la source MTNRA, 22 lignes sans point lisible et 4 lignes strictement identiques à une précédente
sont écartées, et 16 paires de même nom au même point sont gardées et marquées `doublon_probable`. Le rattachement est
noté sur chaque objet (`rattachement`), avec le rapprochement provincial du RGPH (`province_hcp`, `concordance`) pour les
objets du MTNRA. Champs tels que publiés, jamais corrigés. Régénération (fichier MTNRA hors dépôt, empreinte contrôlée ;
une copie réenregistrée par un tableur est refusée) :

```sh
python3 -I scripts/geodata/preparer_services_publics.py --excel donnees-geoportail-open-data-2022.xlsx
```

Chaque point porte aussi son rapprochement avec le RGPH, sans correction : `province_hcp` (province du RGPH de même nom)
et `concordance` (`concorde`, `discorde`, `non-appariee`). L'original est archivé tel quel
(`donnees/mtnra-services-publics-2022-origine.xlsx`).

**Douars (compléments, D-GD-43).** L'annexe des douars reprend les deux feuilles du fichier HCP « Population et ménages
par douars » jointes par le code : nationalité, état civil, état matrimonial, type de logement et distances moyennes aux
équipements, affichés en trois tableaux dans la fiche de la commune rurale. Régénération seule :
`python3 -I scripts/geodata/douars_hcp.py --douars <fichier.xlsx>` (original archivé dans
`donnees/hcp-rgph2024-douars-origine.xlsx`).

## Zone d'étude qui filtre (D-GD-41)

Dans **Études**, « Filtrer par cette zone » limite la carte, la table attributaire et la synthèse de la vue aux objets
qui recoupent la zone ; une puce « Zone d'étude : nom × » s'affiche en haut de la carte, Alt+Z retire ou rétablit le
filtre, et la zone est écrite dans l'adresse de la vue. Le tableau de bord n'est pas filtré (territoires entiers) : pour
une zone libre, « Analyser » donne l'analyse figée.

## Fil de navigation administrative dans la mini-barre (D-GD-38)

La mini-barre porte, de haut en bas : **Loupe**, **Enregistrer**, **≡** (« Navigation administrative ») et **Fond**. ≡
déplie le fil « Maroc › Régions › … › Retour » en panneau à gauche de la mini-barre (plié par défaut). Un seul panneau
(recherche, fil ou fonds) est ouvert à la fois ; le fil reste ouvert pendant la sélection par clics et se ferme par ≡ ou
Échap ; il garde son état d'un onglet à l'autre.

## Fiche d'information : tableaux croisés Milieu × Sexe (D-GD-39)

Un indicateur décliné par milieu et par sexe (population légale, population municipale, taux…) s'affiche en tableau
croisé : lignes Urbain, Rural, Ensemble ; colonnes Ensemble, Masculin, Féminin ; sans défilement horizontal. Les
couleurs des catégories sont celles des légendes des graphiques (palette `--gd-cat-*`). Un écart Urbain + Rural ≠
Ensemble ou Masculin + Féminin ≠ Ensemble est signalé sous le tableau, jamais corrigé.

## Sélection par nombre de clics (D-GD-34 ; D-GD-42 : niveaux réels de l'endroit lus en base)

Des clics rapides au même endroit de la carte montrent les niveaux un par un, du plus élémentaire au plus global, en
suivant les niveaux réels de l'endroit lus en base (D-GD-42) : arrondissement, préfecture d'arrondissements, commune,
préfecture, région à Casablanca (5 clics) ; arrondissement, commune, préfecture, région dans les autres communes à
arrondissements (4) ; commune, province, région ailleurs (3) (600 ms au plus entre deux clics — plus que le double-clic
du navigateur, car deux tapes humaines sur téléphone sont séparées de 350 à 450 ms ; au-delà, ou si le pointeur a bougé
de plus de 16 px, on recommence). Couches de limites visibles : seuls leurs niveaux comptent ; l'entité du premier clic
est la plus fine touchée, ses parents sont lus des liens parent → enfant en base. Carte vierge : les unités du pays courant qui contiennent le
point (`GET /territoires/:pays/point?lon=&lat=`) ; l'entité est affichée seule (contour et mise en évidence), sans
couche ajoutée. Le double-clic et la double-tape ne zooment plus ; un clic hors de toute entité efface la sélection ; les
outils (dessin, mesure) gardent leurs clics. Téléphone : la fiche (volet du bas, qui recouvre la carte) ne s'ouvre
qu'une fois la série de tapes terminée, la sélection restant immédiate. Logique pure :
`geodata-model/src/selection-clics.ts`.

## Découpage administratif en base, niveaux infra-communaux (D-GD-42)

Niveaux (`geodata_niveaux_administratifs`), entités et liens parent → enfant (`geodata_entites_administratives`) sont en
base ; aucun niveau ni territoire dans le code. Données : `docs/geodata/sources/decoupage/` (fichier HCP tel quel, table
des niveaux, entités produites par `python3 scripts/geodata/decoupage_hcp.py --excel <fichier HCP>`). Import **unique**,
une fois, sur le serveur :

```
docker compose --env-file .env.deploy exec app node apps/api/dist/geodata-reference.js --decoupage MA
```

Relancé sur le même fichier : « déjà importé », rien n'est fait. Nouveau fichier HCP : relancer le script, livrer, puis
relancer la commande (mise à jour par code, sans doublon, bilan). Le démarrage de l'API ne lance jamais cet import ;
avant lui, les couches HCP sont publiées mais la barre territoriale attend (avis dans la quittance). Contours : union de
bas en haut suivant les liens (`construire_niveaux.py`). Détail : `docs/workstreams/geodata/DECOUPAGE-INFRA-COMMUNAL.md`.

## Régions et provinces construites à partir des communes (D-GD-33)

Les contours des régions et des provinces / préfectures ne viennent plus d'une source indépendante : ils sont **construits
par union des communes** OpenStreetMap rattachées à leur code HCP (`scripts/geodata/construire_niveaux.py`, appelé en fin
de `preparer_hcp.py` ; relançable seul : `python3 scripts/geodata/construire_niveaux.py [--intervalle 20] [--mapshaper …]`,
mapshaper via npm). La topologie partagée est accrochée, simplifiée **une seule fois** (intervalle 20 m, petites formes
conservées) et nettoyée ; province = union des communes de son code, région = union des provinces. Les tuiles
(`/tuiles/:couche/:z/:x/:y`) et le contour du territoire (`/territoires/…`) ne simplifient plus séparément : une limite de
région ou de province se superpose exactement aux limites des communes à tout zoom. Comptes et contrôles (lacunes,
chevauchements, communes sans contour) : `docs/workstreams/geodata/CONTOURS-NIVEAUX.md`. Le fichier des communes peut
être remplacé par un fichier officiel du HCP sans changer la logique.

## Navigation par niveaux (D-GD-19 ; barre territoriale du lot H)

Le fil « Maroc › Région › Province » du lot B est remplacé par la barre territoriale permanente (lot H, D-GD-28,
ci-dessous), lue en base. Restent du lot B : « Voir ses … » dans la fiche d'une entité (Alt+↓ ; nom du niveau inférieur
lu dans le découpage en base, jamais dans le code), Retour (Alt+↑) et le filtrage des couches de la carte par le chemin
courant — pour les seules couches dont la version forme le découpage du pays courant. Une couche à codes HCP sans
découpage en base garde le repli du lot B (chemin lu dans les couches).

## Import automatique au déploiement et quittance (D-GD-23)

Avec `GEODATA_IMPORT_AUTO_PAR=<compte GeoData>` (préproduction : `PREPROD_GEODATA_IMPORT_AUTO_PAR` dans
`/opt/fadi-preprod/env/.env.preprod`), l'API importe et publie au démarrage, en arrière-plan, les fiches livrées qui ne
sont pas encore en base (même empreinte = rien n'est refait), puis applique les retraits de
`sources/donnees/retraits-sources.json`. État : `GET /version/donnees` (`desactive`, `en-cours`, `termine` + bilan,
`echec` + dernière erreur). Les imports manuels (`geodata-reference.js --fiche …`) restent possibles.

## Accord des nombres dans les messages

- **Ce qu'une personne lit à l'écran** (interface, refus d'un import, rapport d'un fichier) : singulier et pluriel
  écrits (« 1 colonne », « 3 colonnes »), jamais « (s) », avec les deux traductions dans `en.json`.
- **Journaux d'exploitation** (sortie des scripts, démarrage du serveur, rapport d'import au déploiement) : « (s) »
  reste admis. Ils ne sont pas traduits, et le début de certaines lignes est relu par l'import automatique
  (`import-auto.ts`) : ne pas le reformuler sans adapter cette lecture.
- Un message de journal repris à l'écran suit la première règle.

## Libellés sur la carte (lot C, D-GD-24)

Case « Libellés » de chaque couche (panneau Couches) ou bouton « Libellés » de la barre d'outils (Alt+L, toutes les
couches vectorielles visibles) : le nom de chaque entité, et rien d'autre (la valeur de l'indicateur actif est un texte
distinct, D-GD-32 ci-dessous). Points d'étiquette : `GET /geodata/api/etiquettes/:couche/:z/:x/:y`. Glyphes : Noto Sans
Regular (OFL), plages latines, servis par l'application (`/geodata/glyphes/…`, licence `/licences/noto-sans/`).

## Coloration des couches (D-GD-32)

La liste « Coloration » d'une couche ne propose que deux modes de style : **Couleur unie** et **Une couleur par entité**.
Aucun indicateur ne s'y choisit et aucun code ne colore une couche d'après un indicateur : la classification par classes
du lot D (D-GD-25) est retirée de l'interface ; une carte enregistrée avant D-GD-32 avec une coloration thématique
revient à la couleur unie à l'ouverture (`sansColorationThematique`). Les fonctions pures de classification et de
palettes restent dans `geodata-model` (sans usage dans l'interface).

## Rubrique « Indicateurs » du catalogue (lot F, D-GD-26 ; D-GD-31, D-GD-32)

Catalogue › Vecteurs › **Indicateurs** (après « Géologie », même style que les autres rubriques) : recherche sans accents
ni casse (chaque mot au début d'un mot ; Échap vide la recherche), neuf thèmes avec leurs compteurs puis les familles,
réunion des indicateurs de toutes les couches vectorielles du catalogue. Le choix d'un indicateur se fait **uniquement**
ici. Choisir une famille rend sa déclinaison (modalité, milieu, sexe réglables en dessous) active sur **toutes** les
couches chargées qui portent cet indicateur (reconnu par sa clé thème / famille / modalité / milieu / sexe, jamais par son
identifiant) ; un seul indicateur actif à la fois ; une couche chargée ensuite le reçoit aussi. L'indicateur ne recolore
**jamais** la couche : sa **valeur** s'affiche, abrégée, sur chaque entité, dans un texte propre (couche de rendu
`-valeurs`, sous le point d'étiquette), tant que la case « Afficher l'indicateur — [nom] » de la carte de couche est
cochée (cochée par défaut, y compris sur une couche chargée après ; décochée : valeurs masquées, indicateur mémorisé ;
une couche retirée puis rechargée repart cochée). « Libellés (nom) » et « Afficher l'indicateur » sont deux textes
indépendants (nom au-dessus du point, valeur au-dessous), sans état ni logique partagés : aucun texte, nom seul, valeur
seule ou les deux. L'indicateur actif n'est pas enregistré avec la carte. Hors périmètre : choix de l'entité par la barre
territoriale, multi-indicateurs.

## Mini-carte de situation et impression (lot G, D-GD-27)

Barre d'outils : « Mini-carte de situation » (Alt+M) montre l'emprise de la vue sur les limites administratives ; un clic
y recentre la carte. « Imprimer la carte » (Alt+I) imprime une carte enregistrée, après le même contrôle des droits que
l'export ; la mini-carte figure en encart si elle est affichée.

## Export de la carte : image de taille choisie, feuille SVG ou PDF (E64, GEO-105, GEO-107, GEO-108)

Volet « Exporter » d'une carte enregistrée. PNG : taille de la vue, 1 920 × 1 080, 2 560 × 1 440, 3 840 × 2 160 ou autre
(480 à 8 000 pixels par côté) ; le fichier fait exactement cette taille, légende et attributions comprises. SVG et PDF :
feuille A4 ou A3 en millimètres, à l'échelle, composée par le serveur (`POST /geodata/api/exports`, champ `feuille`) après
le même contrôle des droits. Projection azimutale équidistante centrée sur la feuille ; l'écart d'échelle calculé s'affiche
avant l'export, l'écart relu dans le fichier après. Le fond, les étiquettes, les hachures d'absence et la palette Colorgram
n'y sont pas ; une couche matricielle est refusée par son nom. Débit : 20 feuilles par minute et par compte
(`GEODATA_EXPORT_FEUILLE_RATE_LIMIT`). Aucun fichier n'est gardé au serveur.

Textes du PDF hors de la police incorporée (arabe, tifinagh, chinois…) : le serveur les nomme dans `feuille.lignesImages` et
leur garde une place ; le navigateur les dessine avec les polices de l'appareil (lettres liées, sens de lecture) et y met
leur image à 1 200 points par pouce. Le texte reste copiable. Sans police pour ces lettres, l'export est refusé avec sa raison. Le SVG garde toujours le texte.

## Navigation territoriale (lot H, D-GD-28)

Au-dessus de la carte, en permanence : pays, puis une liste par niveau (Région › Province ou préfecture › Commune ›
Arrondissement pour le Maroc) et Retour (Alt+↑). Elle ne dépend d'aucune couche affichée : le découpage est en base
(`geodata_pays`, `geodata_territoires`), chargé par la chaîne d'import depuis les fiches qui déclarent `territoire`
(`pays`, `nomPays`, `rang` 1–4, `niveau` { `singulier`, `pluriel` }, `parent` : `codes-hcp` ou `inclusion`). API :
`GET /geodata/api/territoires`, `…/territoires/:pays/unites?parent=`, `…/territoires/:pays/unites/:code?rang=`
(ancêtres, nombre d'enfants, contour simplifié, attribution), et
`GET /geodata/api/territoires/recherche?q=` (unités de tous les niveaux et lieux nommés des couches communes publiées,
chacun avec son territoire ; le globe de Studio 05 s'en sert).

## Une seule source par niveau administratif (D-GD-30)

Sous « Limites administratives », une couche par niveau : régions, provinces et préfectures, communes, arrondissements
(RGPH 2024). Chaque couche porte tous les contours d'origine (geoBoundaries pour régions et provinces, OpenStreetMap
pour communes et arrondissements) avec les noms, codes et valeurs du HCP là où le rattachement existe ; un contour sans
rattachement garde ses attributs d'origine. Les fiches geoBoundaries sont dans `sources/references/` (contours pour
`preparer_hcp.py`, jamais importées) et leurs anciennes versions sont retirées par `donnees/retraits-sources.json`.
Les métadonnées d'une source (titre, thème…) suivent la fiche à chaque démarrage, même sans nouvelle version.

## Interface et base de données (D-GD-29)

L'application ne contient aucune donnée : elle lit la base par l'API. Au démarrage de l'API, l'outil d'import copie
chaque fichier livré du dossier `docs/geodata/sources/` dans `geodata_fichiers` (rôle `fiche`, `donnees`,
`correspondance`, `extrait` ou `declaration` ; SHA-256 ; contenu compressé par PostgreSQL), puis prépare et publie
toutes les fiches livrées **par la livraison elle-même** (`--livraison`, aucun compte ni réglage :
`preparee_par` / `publiee_par` nuls, journal « livraison »), applique les retraits déclarés et écrit le découpage
territorial. `GEODATA_IMPORT_AUTO_PAR=<courriel>` fait la même chose au nom d'un compte GeoData ;
`GEODATA_IMPORT_AUTO=non` coupe tout (CI). À la main : `node apps/api/dist/geodata-reference.js --archiver --fiche toutes
--livraison`. Base neuve sans compte : 53 versions, 121 fichiers, découpage MA en 61 s ; redémarrage 1 s.

## Fiche territoriale (D-GD-22)

La fiche d'une entité range ses indicateurs par thème ; une famille déclinée devient un tableau (modalités ×
milieu × sexe ; « … » sans objet, « . » non publiée, motif au survol). La fiche d'une commune donne les chiffres de ses
arrondissements ; celle d'une commune rurale, ses douars (annexe `donnees/hcp-rgph2024-douars.tsv` de la fiche des
communes, table `geodata_douars`, noms en arabe tels que publiés). « Imprimer la fiche » (Alt+P) imprime la fiche seule.

## Fonds de carte et fournisseurs (D-GD-15)

Paramètres → « Fournisseurs de fonds de carte » : MapTiler est intégré et fournisseur par défaut (Satellite, Satellite et
noms, Plan, Topographique), avec la clé saisie dans « Connexion MapTiler ». « Ajouter un fournisseur » saisit un autre
service par son adresse de tuiles XYZ en https (`{z}`, `{x}`, `{y}`, et `{cle}` avec sa clé), son attribution et un zoom
maximal facultatif ; chaque fournisseur se modifie, se désactive ou se supprime (MapTiler se désactive seulement), et le
fournisseur par défaut se choisit (ou le fond neutre). Ces réglages et les clés restent dans le navigateur : la carte
enregistrée ne garde que l'identifiant du fond. Une nouvelle carte s'ouvre sur le premier fond du fournisseur par défaut
quand sa clé est présente. Un fond de fournisseur n'est pas exportable (conditions non établies) : exporter sur le fond
neutre.

## Couches raster (D-GD-13)

Fiche avec `couche.raster` (`unite`, `grandeur`, `palette` parmi `viridis`, `relief`, `precipitations`, `temperature`,
`vegetation`, `sols`, `population`, `energie`, `eau`, `gris` ; `min`/`max` facultatifs, sinon 2ᵉ et 98ᵉ centiles ; ou
`classes` `{ valeur, libelle, couleur }`) et données GeoTIFF mono-bande en EPSG:4326. La grille est ramenée au plus à
4 000 000 cellules (plus proche voisin, consigné dans la version), stockée figée, servie en tuiles PNG
(`/geodata/api/raster/:couche/{z}/{x}/{y}.png`, droit « tuiles » exigé) ; `GET /geodata/api/raster/:couche/valeur?lon&lat`
donne la valeur au point (`null` = non évaluée). Sur la carte : légende en dégradé ou par classes, toucher la carte lit la
valeur de la couche raster visible la plus haute.

Population légale RGPH 2024 du HCP (D-GD-17) : fichiers de hcp.ma sous CC BY 4.0, rattachés aux contours par
`scripts/geodata/preparer_hcp.py --excel <fichier HCP>` ; tables de correspondance dans `sources/correspondances/`
(une ligne par rattachement, méthode et statut ; `hcp-rgph2024-communes-manuel.csv` pour les liens relus à la main, avec
leur justification). Quatre fiches : `hcp-rgph2024-population-regions`, `-provinces`, `-communes` et
`hcp-rgph2024-arrondissements` (lot A2 : `--indicateurs <fichier HCP>` ajoute les 648 indicateurs démographiques et
socio-économiques, livrés dans un tableau `donnees/<clé>.csv` déclaré par `version.tableau` ; « … » = sans objet,
« . » = non publiée, jamais zéro). Contours des arrondissements : OpenStreetMap niveau 10
(`donnees/osm-mar-arrondissements.geojson`, extrait par `extraire_sources.py`, sans fiche propre : il ne sert qu'au
rattachement). Indicateurs communaux complémentaires (D-GD-20) : `--logement`, `--transport` et `--cee` ajoutent le parc
de logement urbain 2024, le mode de transport domicile – travail (RGPH 2024) et la CEE 2023/2024 (lecture :
`scripts/geodata/sources_hcp_communales.py`). Priorité HCP (D-GD-18) : quand une donnée existe dans le HCP et dans OpenStreetMap, celle du HCP est
retenue ; les extraits OSM des communes, villes et arrondissements n'ont plus de fiche importable (fiches consignées dans
`donnees/osm-extraits.json`) et la couche `hcp-rgph2024-villes` porte les effectifs du HCP sur les points OSM.
Un indicateur « Superficie calculée » est produit par GeoData (ellipsoïde WGS 84) : c'est un résultat calculé, pas une
superficie officielle.

Tables de correspondance lues en base (CPT-328 / CPT-329, D-GD-29, migration 0146) : l'application ne code plus aucune
correspondance. Deux fichiers du dossier `sources/correspondances/` (en-tête `domaine,cle,tableau,valeur,libelle,unite,
ordre,source`), archivés tels quels dans `geodata_fichiers`, sont chargés dans `geodata_correspondances` par
`geodata-reference --archiver` (donc à chaque démarrage avec l'import automatique) ; même empreinte : rien n'est réécrit ;
nouveau fichier : ses domaines sont remplacés en une transaction ; une seule ligne fautive refuse le fichier entier.
Lecture : `GET /geodata/api/correspondances?domaine=…` (personne connectée, liste fermée de domaines, 500 lignes au plus).

| Fichier | Domaines | Source des lignes |
| --- | --- | --- |
| `feenway-barometre-correspondances.csv` (SHA-256 `d056e128…6ea3c`) | `feenway.type_bien`, `feenway.transaction`, `feenway.niveau`, `feenway.unite` | « choix de Fadi » pour toutes : les clés sont les termes du baromètre FeenWay archivé (`property_type`, `transaction`, `geographic_level`) ; leur rattachement aux types, transactions et niveaux de Fadi, et les unités attendues, sont arrêtés par Fadi, jamais attribués à FeenWay. |
| `hcp-rgph2024-douars-colonnes.csv` (SHA-256 `92e4f941…750e4f3`) | `hcp.douars.colonne`, `hcp.douars.type` (X-392, migration 0171) | Colonnes de l'annexe des douars (`donnees/hcp-rgph2024-douars.tsv`). Libellé repris de l'en-tête du fichier d'origine du HCP (`donnees/hcp-rgph2024-douars-origine.xlsx`, « Population et ménages par douars », octobre 2025) : source HCP (15 lignes). Libellé abrégé par Fadi (état civil, six distances) : « choix de Fadi » (7 lignes). Les titres des trois tableaux sont des regroupements de Fadi. Types de douar (`groupé`, `éclaté`, `dispersé`, valeurs de la colonne `type` de l'annexe) : libellés « Douar groupé », « Douar éclaté », « Douar dispersé » repris mot pour mot des définitions du fichier d'origine : source HCP (3 lignes) ; sans table, la fiche montre la valeur publiée. |

Sans table en base : l'import d'une annexe de prix publiés est refusé, le baromètre est bloqué (motif
`correspondances`) et la fiche affiche les compléments des douars « non évalués ». Rien n'est deviné.

## Prix immobiliers (Concept Prix v1.1, lots P2 à P6)

Deux couches indépendantes : **valeurs immobilières de référence officielles** (`officielle`) et **prix immobiliers
affichés dans les annonces** (`annonces`). Tout vit en base (D-GD-29) ; une base vide donne des états vides explicites
(PRX01). Sources et blocages : `docs/workstreams/geodata/PRIX-SOURCES.md` ; points d'extension :
`docs/workstreams/geodata/PRIX-INVENTAIRE.md`.

**Tables** (`apps/api/src/db/init.sql`, additives) : `geodata_prix_sources` (registre ; statut et origine du statut,
changements journalisés `prix.source.statut`), `geodata_prix_agregats_publies` (agrégats publiés par un tiers, annexe
d'une version, figés avec elle), `geodata_prix_editions`, `geodata_prix_lots` (clé d'idempotence = SHA-256 du fichier +
version de l'analyseur + source, fichier archivé dans `geodata_fichiers`, rôle `import-prix`), `geodata_prix_zones` et
`geodata_prix_valeurs_officielles` (formes unique, fourchette, terrain + construction, conditionnelle ; texte d'origine ;
validité `verifiee` / `non-verifiee` / `historique`), `geodata_prix_observations` (unicité source, annonce, date),
`geodata_prix_quarantaine`, `geodata_prix_rattachements`, `geodata_prix_decisions_doublons` (ajout seul),
`geodata_prix_instantanes` (immuables, empreinte unique, manifeste), `geodata_prix_cellules`, `geodata_prix_biens`
(tous les biens d'un instantané) et `geodata_prix_biens_observations` (lien bien ↔ observation : méthode `identifiant`,
`empreinte` ou `decision`, confiance `certaine`, `forte` ou `revue` ; figés avec l'instantané),
`geodata_prix_publications` (un pointeur actif par couche et produit ; publication, retour, retrait en ajout seul),
`geodata_prix_decisions_rattachement` (décisions de revue des rattachements, en ajout seul). Montants en `numeric` ;
absent = NULL, jamais 0 (un montant publié nul n'est retenu que si l'éditeur affiche lui-même 0, sinon erreur
`montant-nul`). `geodata_prix_sources.amont` : sources amont d'une source dérivée (FeenWay : Avito, Mubawab, portails
candidats) ; `geodata_prix_agregats_publies.prix_m2_approximatif` : prix au m² abrégé (≈) comme le prix médian.

**Import.** Au démarrage (`--archiver`) ou par `geodata-reference.js --prix-sources` : `prix/prix-sources.json` est
archivé (rôle `prix`) puis chargé dans `geodata_prix_sources` (même empreinte : rien n'est réécrit ; un statut posé par
l'administration n'est pas levé par un rechargement). Une fiche peut porter l'annexe `version.annexes.prixPublies`
(CSV d'en-tête `ENTETES_FEENWAY`, empreinte contrôlée, comprise dans l'empreinte de la version) : lignes validées par
`lireAgregatsFeenway`, niveau ville rattaché à l'objet dont la propriété `ville_source` porte ce nom, quartiers
commerciaux non rattachés (PRX06). Baromètre FeenWay livré : 66 lignes, 16 rattachées à la commune 6141010.
Observations : `POST /prix/imports` (aperçu puis validation avec la clé d'idempotence ; source au produit
`observations` et au statut `active` ou `autorisee`, sinon refus 409 avec le motif du registre — aucune source réelle ne
l'est aujourd'hui). Colonnes : `annonce_id, observe_le, transaction, type_bien, etat_bien, prix, monnaie, periode,
surface, base_surface, localite, precision, empreinte` (CSV à en-tête ou JSON liste d'objets, 10 Mo et 50 000 lignes
au plus). `precision` = code d'un niveau du découpage en base ; le rattachement n'est jamais plus fin. **Règle unique
des nombres** (`prix` et `surface`, celle de `parserMontant` : `lireNombreObservation`) : espaces = milliers, virgule
= décimale, point = milliers s'il sépare des groupes de trois chiffres (« 450.000 » = 450 000), sinon décimal ;
« 1,250,000 », une abréviation (K, M) ou une unité dans la cellule sont illisibles → quarantaine `montant-illisible` /
`surface-illisible` (distincte de `prix-absent`). Numéro de ligne de la quarantaine = ligne physique du fichier
(en-tête = 1) ; rang de l'objet pour un JSON. Même (source, annonce, date) déjà en base avec un autre contenu →
quarantaine `conflit-reimport` (la première version reste). Une source **dérivée** (agrégateur) n'est jamais combinée
avec une autre source dans un instantané : refus 409 `source_derivee_combinee`.
Valeurs officielles : `POST /prix/officielles/imports` (gestionnaire de données ; même aperçu puis validation ; source
au produit `valeurs-officielles` active ou autorisée, sinon 409 avec le motif du registre — aucune ne l'est
aujourd'hui ; `edition.validite` déclarée `verifiee`, `non-verifiee` ou `historique`, jamais déduite, et inchangeable
pour une édition existante). Colonnes (`COLONNES_VALEURS_OFFICIELLES`) : `zone_code, zone_libelle, zone_description,
territoire, geometrie, crs, categorie_originale, type_bien, etat_bien, transaction, base_surface, forme, valeur,
valeur_min, valeur_max, valeur_terrain, valeur_construction, condition, texte_original, monnaie, unite, date_debut,
date_fin, page_ou_ligne` ; géométrie GeoJSON en WGS 84 déclaré (`EPSG:4326`, `CRS84`), aucune reprojection ; le
territoire proposé est gardé à part (`territoire_propose`), la zone attend toujours la revue.

**Routes** (`/geodata/api`, `routes/geodata/prix.ts`) — lecture pour tout compte connecté : `GET /prix/sources`,
`GET /prix/couches` (états, `motifs` en codes stables — liste fermée `MOTIFS_COUCHE_PRIX` du modèle —, `details` en
texte, `capacites`), `GET /prix/agregats-publies` (`code`, `versionId`, `transaction`, `type` ; **fail closed** : seule
une fiche déclarée par une source du registre au produit `agregat-publie`, active ou autorisée, est servie ; une ligne
non rattachée porte sa `correspondance` revue, s'il y en a une), `GET /prix/cellules` (`code`, `niveau`,
`transaction`, `type`, `base` ; instantané publié seulement ; jamais la lignée), `GET /prix/comparaison` (`code`,
`type`, `transaction`, `base` ; refus avec `motif` codé — `MOTIFS_COMPARAISON_PRIX` — et `coucheEnCause` : couche,
état, motif), `GET /prix/officielles/zones/:id` (zone officielle : identifiant, géométrie ou description d'origine,
revue, édition et validité, valeurs sous leur forme et leur texte d'origine ; 409 sans valeur si la source ou
l'édition n'est pas autorisée) ; la fiche d'objet porte `prixPublies`. Réservé : `GET /prix/observations`,
`/prix/lots`, `/prix/lots/:id/quarantaine`, `/prix/instantanes`, `/prix/publications/:couche`,
`GET /prix/rattachements?etat=a-revoir|revus` (file de revue : observations ambiguës ou non rattachées, zones
officielles, libellés publiés non rattachés — quartiers commerciaux FeenWay — sans décision ; ou historique) (rôles
GeoData) ; `POST /prix/imports`, `POST /prix/officielles/imports`, `POST /prix/instantanes` (gestionnaire de données) ;
`POST /prix/doublons/decisions` et `POST /prix/rattachements/:id/decision { decision: validee|refusee, territoire:
{ pays, code }, motif }` (capacité `prix-reviser`, gestionnaire de données ; territoire de la hiérarchie en base, jamais
plus fin que la précision d'une observation — 409 `precision_insuffisante` ; une correspondance libellé → unité
administrative n'existe que par une décision validée, jamais automatique ; la ligne publiée reste inchangée) ; `POST /prix/instantanes/:id/publier { attendu, motif }` et
`POST /prix/publications/:couche/retour { attendu, instantaneId?, motif }` (responsable de publication ; pointeur
attendu périmé → 409 consigné, PRX11) ; `POST /prix/sources/:cle/statut { statut, motif }` (administrateur ; une
suspension retire les publications construites avec la source, masque ses agrégats **et** sa couche GeoData
générique, PRX13) ; `GET /prix/export?format=csv&produit=agregats|cellules[&versionId=…]` (rôles GeoData, droit
« export » de la source, attribution et identifiants d'édition ou d'instantané dans chaque ligne ; rien de consultable
→ 404 ; cellules texte commençant par `=`, `+`, `-`, `@` préfixées d'une apostrophe, nombres intacts). Toutes les
réponses portent `Cache-Control: private, no-store`.

**Suspension d'une source (PRX13).** Le statut d'une source du registre gouverne aussi la couche GeoData générique de
la fiche qu'elle déclare (`fiche_geodata`, ex. `feenway-barometre-casablanca` et ses indicateurs) : tant que la source
n'est ni `active` ni `autorisee`, la version n'est plus consultable (`VERSION_CONSULTABLE` : catalogue, tuiles, fiche
d'objet, tableaux, export de carte). Le retrait est réversible — la version publiée, immuable, n'est pas modifiée ; le
rétablissement de la source la rend de nouveau consultable — et journalisé (`prix.fiche.retrait`,
`prix.fiche.retablissement`, versions concernées). **Export : règle unique** — l'export de carte (`POST /exports`)
d'une couche liée au registre des prix exige la même capacité que `GET /prix/export` (`prix-exporter`, rôle GeoData)
**et** le droit « export » de sa version ; la consultation seule ne peut exporter ni l'une ni l'autre.

**Concurrence.** Un verrou unique des sources (`verrouillerSourcesPrix`) est pris d'abord par la publication et le
retour arrière, la construction d'un instantané, le changement de statut d'une source et le rechargement du registre
(ordre : sources, puis couche ou construction, puis lignes) : une publication concurrente d'une suspension voit la
suspension et est refusée ; un import tient la ligne de sa source en partage.

**Sauvegarde et restauration (PRX14).** `lib/geodata/prix/sauvegarde.ts` : `sauvegarderPrix` exporte les tables de la
chaîne (`TABLES_PRIX_SAUVEGARDEES`, ordre des clés étrangères, empreinte SHA-256) ; `restaurerPrix` les réinsère à
l'identique dans des tables vides (refus si une table n'est pas vide ou si l'empreinte diffère) et recale les
séquences. Les agrégats publiés suivent leur version GeoData ; `geodata_fichiers` et les comptes ne sont pas concernés.

**Essais.** Sans base : `apps/api/src/lib/geodata/prix/prix.test.ts`, `src/db/geodata-sources.test.ts` ; base
attestée (DB-3) : `src/routes/geodata-prix.test.ts` (scénarios `geodata-prix.scenarios.ts`, PRX01 à PRX14 dont la
restauration, fiche FeenWay et registre réels, jeux d'observations et de valeurs officielles synthétiques créés dans la
base de test seulement ; horloge des prix figée au 31 octobre 2026 par `figerHorloge`, aucun résultat ne dépend de la
date d'exécution).

## Sauvegarde, restauration, retrait

- Les tables `geodata_*` sont dans le schéma `public` : couvertes par les sauvegardes et la restauration existantes de la
  base (`scripts/backup.sh`, `scripts/verify-restore.sh`) ; les fichiers de référence ne sont pas stockés (adresse et
  empreinte conservées : retéléchargement vérifiable). Les fiches d'export (HTML) sont en base, expirées après 30 jours.
- Le contenu d'une version publiée ou retirée ne s'efface pas non plus, même par une commande SQL directe (migration 0189) :
  couches, objets, indicateurs, valeurs, grilles, douars, fiches de concepts, tableaux de bord et agrégats de prix. Une
  version en préparation s'efface ; une version privée part avec son espace.
- Un contour va jusqu'à 10 000 points sur toutes les routes qui en reçoivent un (corps de 1 Mo, `lib/geodata/corps-contour.ts`).
- L'emprise couverte publiée se relit par `GET /geodata/api/admin/versions/:id/emprise` (préparation ou publication
  seulement) ; publier un contour avec altitudes répond par un avertissement, elles sont retirées.
- **Volume de terrain (GWS-425).** `sudo fadi-preprod terrain-backup` : dump de la base, puis copie de `originaux/` et
  `derives/` dans `fadi-preprod-backups` (`terrain/objets/<sha256>`, `terrain-<horodatage du dump>.sha256`) ; un contenu
  déjà copié ne l'est pas deux fois. `sudo fadi-preprod terrain-restore-check` restaure ce dump dans une base jetable, les
  fichiers dans un dossier jetable, et compare chaque fichier connu de la base (taille, SHA-256). Le cache distant, le
  dépôt et les exports ne sont pas copiés : relus à la source ou expirés après 24 h. La copie est sur le même disque que la
  préproduction : elle protège d'une erreur, pas de la perte du disque. Aucune rotation : rien n'est effacé tout seul.
- **Restaurer pour de bon** (administrateur, décision écrite) : arrêter l'application et les services du terrain, restaurer
  le dump, puis `scripts/terrain-sauvegarde.sh restaurer <sauvegardes> <horodatage> <dossier vide>`, et
  `comparer-base` avant de remettre les fichiers dans le volume.
- **Vieux calculs** : `sudo fadi-preprod terrain-vieux` liste les dérivés remplacés, retirés, rejetés ou orphelins et leur
  taille. Passage à blanc seulement ; une version remplacée sert encore au retour arrière.
- **Quotas relevés en préproduction le 25.12.2026 (PLA-069, GWS-426)** : volume 30 Go, cache distant 10 Go, 300 lectures par
  minute, 5 Go par jour, 6 à la fois : ce sont les valeurs reçues par les conteneurs en marche. Occupation : 411 Mo, dont
  410 de cache (1 638 blocs), un original (0,6 Mo) et trois dérivés (0,8 Mo). Temps de réponse des tuiles : non mesuré.
- **Service terrain-distant après un redémarrage (GWS-442)** : il ne repart pas seul. Les unités
  `deploy/preprod/systemd/fadi-preprod-terrain-distant.{service,timer}` le relancent ; elles ne sont pas installées, la fin
  de la phase d'essai restant à décider par le maître d'ouvrage.
- Une version publiée est immuable et ne s'efface pas (déclencheurs) ; un retrait (`POST /geodata/api/admin/versions/:id/retirer`,
  motif obligatoire) rend son contenu inaccessible, les cartes gardent la référence et affichent le motif.
- Retour arrière applicatif : `GEODATA_ENABLED=false` ; les tables additives restent en place (aucune perte de cartes).

## Journal

`geodata_journal` : acteur, action, ressource, résultat — jamais de coordonnée, de contenu de fichier ni de secret.

## Sections du volet Études et présentation de Source (25.12.2026)

Le volet **Études** range son contenu en six sections pliées à l'ouverture, chacune avec son résumé : outil de la carte,
tampon ponctuel, zone par coordonnées, zones et annotations, couche analysée, analyses. `?etudes=<section>` (`outil`,
`tampon`, `coordonnees`, `zones`, `couche`, `analyses`) ouvre la section nommée ; un tracé en cours, un diagramme à ouvrir
ou une zone créée ouvre la sienne. Une section pliée garde la saisie en cours et le dit dans son résumé.

Dans **Source**, chaque mode de présentation porte une icône et son état écrit : « actif » ou « disponible ». Une
disponibilité inconnue porte une icône, jamais un caractère.
