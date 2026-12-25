# GEO-OSM : voirie et bâti OpenStreetMap lus à l'emprise

Lot GEO-OSM (22.12.2026). Plan, maquette et retouches visés par le coordinateur le 22.12.2026. Base : tête de #895
(F09.9), dont la route `objets-emprise` lit ces couches.

## Ce que fait le lot

- **Mailles fixes** de 0,01° (environ 1,1 km), alignées sur une grille mondiale (`packages/geodata-model/src/osm-emprise.ts`).
  Une lecture porte toujours sur le **bloc de 3 × 3 mailles** (0,03°, environ 3,3 km) aligné sur la grille qui contient le
  centre de la vue. Une requête au fournisseur ne porte que sur une maille entière.
- **Deux couches** : « Voirie (OpenStreetMap) » (`highway` carrossable, classée principale, secondaire, desserte ; `road` et
  toute autre valeur restent « classe non évaluée », jamais en desserte ; les chemins piétons ne sont pas lus) et « Bâti
  voisin (OpenStreetMap) » (`building`, polygones fermés et multipolygones dont chaque anneau est fermé ; un bâtiment ouvert
  ou un multipolygone ambigu est écarté et compté, jamais réparé ; `height` et `building:levels` gardés tels quels).
- **Cache en base** (migration **0126**, tables `geodata_osm_mailles` et `geodata_osm_requetes`) : une maille lue sert
  30 jours sans nouvelle requête ; une maille servie depuis le cache ne sort pas ; une relecture qui échoue garde la maille
  lue et le dit.
- **Rien d'inventé, rien de tronqué** : une maille sans fournisseur, en panne, au quota, à plus de 5 000 objets ou à
  réponse trop lourde (10 Mo, comptés en octets pendant la lecture, arrêt immédiat) est « non évaluée » avec son motif, grisée et hachurée sur la carte ; jamais une maille vide.
- **Route** `GET /geodata/api/osm/:couche/mailles?bbox=…&mode=vue|bloc`.
- **Qualification (règle du 22.12.2026, coordinateur sous délégation de Roch)** : la fiche de connecteur
  `docs/geodata/sources/connecteurs/osm-contexte-emprise.json`, relue en PR, qualifie la **source** (producteur, licence,
  attribution, droits par usage, conditions lues le 2026-12-22, hôte autorisé), jamais l'exactitude ni l'exhaustivité des
  objets : mention « Contenu OpenStreetMap, non vérifié » avec la base OSM de chaque maille. Sans fiche valide, ou si
  consultation et stockage (lecture) ou consultation et export (catalogue, Planche) n'y sont pas `autorise`, la couche est
  inactive avec le motif. Empreinte SHA-256 de la fiche journalisée à chaque requête et gardée sur chaque maille lue, puis
  sur le contexte posé dans la Planche. Règle générale : `docs/geodata/CONNECTEURS-A-LA-DEMANDE.md`.
- **Planche (F09.9)** : les deux couches sont annoncées au catalogue, qualifiées par la fiche de connecteur, avec `highway` ou
  `building` exposés, et une emprise égale aux mailles déjà lues. `objets-emprise` les sert depuis le cache. Si une maille
  de l'emprise n'est pas lue (ou plus valide), la réponse est **409** et nomme chaque maille à lire avec son motif, jamais
  une liste partielle. Test de bout en bout : `apps/web/src/lib/contrats-projet/contexte-osm-planche.test.ts`.
- **Interface** (maquette visée) : rubrique « Contexte OpenStreetMap (lu à l'emprise) » en tête des vecteurs du Catalogue,
  résumé d'une ligne par couche, bouton de lecture et états « Non évaluée » toujours visibles, détail plié (base, dates,
  mailles, confidentialité, budget), légende sur la carte (dont « Classe non évaluée »), attribution liée.

## Confidentialité des sites privés

Sortie réseau `osm-contexte` (`SORTIES_RESEAU`). Sans site privé actif, le bloc de la vue est lu. Site privé actif :
aucune requête n'est paramétrée par la vue, seul le cache est servi. Le geste explicite « Lire par emprise anonymisée »
demande le bloc entier, maille par maille. Texte affiché : « Seul le bloc de 3,3 km est transmis au fournisseur Overpass, ni la
position exacte ni le contour du site. »

**Ce que les comptes ont en commun** (G7-016), déclaré dans la fiche de chaque couche :
- le quota du jour est celui du fournisseur, commun à tous les comptes. Il se compte de minuit à minuit, **heure
  suisse** (`debutJourSuisse`), heure d'été comprise ; le motif « Quota du jour vers le fournisseur atteint. » cesse
  avec lui ;
- après une saturation (429 ou erreur 5xx), l'attente de 60 s vaut pour tous les comptes.

Un compte peut donc apprendre que d'autres lisent des cartes, jamais où ni qui. Texte affiché : « Le quota du jour et
l'attente après saturation du fournisseur sont communs à tous les comptes. Un compte peut apprendre que d'autres lisent
des cartes, jamais où ni qui. »

## Fournisseur : règles relues à la source

Réglage par l'environnement, **sans aucune valeur par défaut dans le code** : `OSM_OVERPASS_URL` (https),
`OSM_OVERPASS_BUDGET_JOUR` (requêtes par jour), `OSM_OVERPASS_CONTACT` (facultatif, adresse https publique du service ; une adresse
électronique est refusée). Deux connexions au plus ; requêtes POST ; un 429 ou une erreur 5xx suspend les requêtes 60 s.
User-Agent : `Fadi-GeoData/1.0 (contexte OpenStreetMap a l'emprise)`, sans donnée personnelle.

- **overpass-api.de (FOSSGIS) : exclu**, refusé par le code. Lu le 22.12.2026 :
  - [wiki OSM, « Overpass API »](https://wiki.openstreetmap.org/wiki/Overpass_API) : « Usage in websites and apps that only
    use OpenStreetMap data … is strongly discouraged », « Usage in commercial apps and websites is against the usage policy
    in pretty much all cases » ;
  - [conditions FOSSGIS](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) : pas de « substantial part
    of an online offering », User-Agent identifiant l'application, deux connexions au plus, adresses des services à ne pas
    coder en dur.
- **private.coffee : retenu pour la préproduction** (décision du coordinateur du 22.12.2026), 50 requêtes par jour,
  2 connexions au plus, `OSM_OVERPASS_CONTACT` vide. Réglage **après fusion et sur son accord seulement**.
  [Conditions](https://overpass.private.coffee/) (« Terms of Use », mises à jour le 10 avril 2026), lues le 22.12.2026 :
  - « Use our endpoints in any project requiring access to OpenStreetMap data, including commercial use. No registration
    needed » ;
  - obligations : requêtes optimisées, requêtes simultanées limitées, aucune donnée personnelle, crédit à OpenStreetMap ;
  - interdits : usage illégal, atteinte au service, haine et violence, projets militaires ;
  - bonnes pratiques : User-Agent nommant le projet, POST, prévenir au-delà de 10 requêtes par seconde ou 10 simultanées ;
  - service « as is », sans garantie, arrêt possible à tout moment ; journaux de 48 h (préfixe IP, User-Agent, Referer).

## Licence et attribution

ODbL 1.0. Attribution « © contributeurs OpenStreetMap (ODbL) », liée à
[openstreetmap.org/copyright](https://www.openstreetmap.org/copyright), avec un lien « signaler une erreur »
([fixthemap](https://www.openstreetmap.org/fixthemap)), sur chaque couche du Catalogue et dans la légende de la carte. Dans
la Planche, la provenance posée porte la même attribution. Les calques OSM ne font pas partie de la carte enregistrée :
ils sont retirés de l'image exportée (export PNG, impression), qui ne contient donc aucune donnée OSM.

## Limites connues

- Les captures de l'application réelle (1280 et 390 px) n'ont pas pu être faites sur le serveur de travail (aucun
  navigateur) : elles se font à l'intégration.
- Les tests qui demandent la base (stockage PostgreSQL) ne tournent qu'en CI ; la logique est testée avec un stockage en
  mémoire et un transport simulé, sans appel réseau réel.
- Les deux couches sont déclarées par le connecteur (`COUCHES_OSM_EMPRISE`) et qualifiées par une fiche de connecteur, non
  par une fiche importée : leurs objets ne sont pas une version publiée immuable, mais le cache des mailles, daté par
  maille (base OpenStreetMap de chaque maille) et rattaché à l'empreinte de la fiche en vigueur à sa lecture.

## E34 — végétation, eau et vue 3D (25.12.2026)

- Deux couches de plus par le même connecteur (même fiche, même cache par espace, même quota) : `vegetation` et `eau`
  (`packages/geodata-model/src/osm-emprise.ts`, migration 0188). Lecture : `requeteOverpass`, `lireReponseOverpass` ;
  service : `selectionObjetsOsm`, `reponseObjetsEmpriseOsm` ; serveur : `lireMaillesOsm`.
- Non lus : arbres isolés, alignements d'arbres, bassins de rétention (`landuse=basin`), mer (trait de côte).
- Légende : « non lu » tant que toutes les zones ne sont pas lues ; « aucun objet lu » ensuite, jamais « absent ».
- Couleurs : carte (`renduColorgram2D`), volumes (`renduColorgram3D`) et légende (`couleursPeintes2D`) lisent le même
  style appliqué. Volumes : hauteur `height` de la source seulement ; sans elle, bâtiment à plat et compté.
- L'image exportée et l'impression restent un plan à plat, sans ce contexte.
- Lecture en échec : trois reprises automatiques (2, 6 puis 18 s), puis arrêt ; « Réessayer » (R sur la carte de la couche)
  repart de zéro, un autre bloc de la vue est lu une fois. Le geste explicite d'un site privé n'est jamais rejoué seul.
- Relation dont une ligne membre n'a pas de rôle : écartée et comptée, contour ou trou n'étant pas attesté.
- En 3D, l'éclairage de la carte nuance la couleur des volumes ; la légende donne la couleur du rôle.
