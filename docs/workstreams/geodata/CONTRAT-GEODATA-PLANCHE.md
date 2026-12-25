# Contrat d'échange entre GeoData et la Planche

Document de référence unique (demande STU-815, 25 décembre 2026). Il décrit ce qui passe de GeoData à la Planche du Sandbox,
par quelle adresse, sous quels droits, et ce que la Planche garde. L'essai
[`contrat-geodata-planche.test.ts`](../../../apps/web/src/lib/contrats-projet/contrat-geodata-planche.test.ts) échoue si le code
appelle une adresse absente du tableau, ou si le tableau en cite une que le code n'appelle plus.

## Principes

1. **Un seul sens.** La Planche lit GeoData et n'y écrit jamais. Les trois adresses en `POST` portent une question trop longue
   pour une adresse (profil, document K1, couches d'un jeu) ; elles n'enregistrent aucune donnée de dessin.
2. **Aucun import croisé.** Ni l'un ni l'autre n'importe le code de l'autre (`scripts/frontieres.json`). L'échange passe par
   l'API, sur la session du compte. Ce qui est commun vit dans `packages/geodata-model`, `apps/web/src/lib/contrats-projet` et
   `apps/web/src/lib/sites`.
3. **GeoData ne connaît pas le dessin.** Il reçoit une emprise, un point ou un document de site, jamais un objet de la Planche.
4. **Copie datée, jamais un lien vivant.** La Planche pose ce qu'elle a lu avec la version, la source, la licence et
   l'attribution. Une version nouvelle ne change pas un dessin ; il faut relire.
5. **Rien de partiel, rien d'inventé.** Une réponse trop grande ou incomplète est refusée entière. Une valeur absente reste
   « non évaluée » : pas de hauteur d'étage supposée, pas de largeur de voie, pas de trou de relief comblé.

## Adresses lues par la Planche

| Adresse | Donne | Droits exigés de la version | Bornes et refus |
|---|---|---|---|
| `GET /geodata/api/emplacements` | Emplacements enregistrés du compte | Espace personnel | 500 au plus |
| `GET /geodata/api/emplacements/:id` | Un emplacement ; ouvert aussi par `/sandbox?emplacement-geodata=<id>` | Espace personnel | 404 s'il est absent ou à un tiers |
| `GET /geodata/api/catalogue` | Couches consultables, avec droits, version et emprise | Consultation | Par pages ; une liste coupée est annoncée |
| `GET /geodata/api/couches/:id/objets-emprise` | Objets exacts d'une couche dans l'emprise, et leur provenance | Consultation et export ; capacité de prix pour une source de prix | 0,02° de côté, 5 000 objets : 413 au-delà, sans objet ; 409 si une zone OpenStreetMap n'est pas lue |
| `GET /geodata/api/contexte/jeux` | Jeux de contexte du compte | Espace personnel | |
| `GET /geodata/api/contexte/jeux/:id/etat` | Bornage du jeu et état de chaque couche, recompté | Espace personnel | |
| `POST /geodata/api/contexte/jeux/:id/import` | Objets des couches prêtes, à la révision vue | Consultation et export de chaque couche | 409 si le jeu ou une couche a changé ; jamais une partie |
| `GET /geodata/api/terrain/jeux` | Reliefs publiés qui recoupent une emprise | Consultation | |
| `POST /geodata/api/terrain/profil` | Un rang de la grille : points et altitudes, ou `null` | Calcul | Version et empreinte imposées et vérifiées quand une version locale existe |
| `GET /geodata/api/terrain/point` | Altitude d'un point, avec sa source | Calcul | |
| `POST /geodata/api/terrain/k1` | Document K1 relu, rangs recalculés au serveur | Consultation, calcul, stockage, partage, export, téléchargement | Demandes comptées par minute ; 403 si une version n'est plus transmissible |
| `POST /geodata/api/terrain/k1/contours` | Contours d'une couche du contexte K1, découpés à l'emprise du site | Les six mêmes | Même limite |

Une adresse nouvelle s'ajoute ici dans la même modification que son appel.

## Repères et unités

- GeoData répond en WGS 84 (EPSG:4326), longitude puis latitude, en degrés ; altitudes en mètres.
- La Planche convertit elle-même, par le plan tangent à son Emplacement et le nord vrai déclaré (`versDessin`, `depuisDessin`
  dans `terrain-site.ts`). Aucune autre conversion.
- Une altitude ne devient une cote que si la source et le ±0,00 du dessin ont le même système vertical. Sinon la lecture est
  refusée, sans conversion.

## Formats

| Format | Déclaré par | Rôle |
|---|---|---|
| Document K1 (`FORMAT_K1`) | `packages/geodata-model` | Site, repère, relief et contexte d'un même lieu |
| `geodata.enveloppe-site/1` | `contrats.ts` | Site du document K1 ; voir [G25](G25-CONTRAT-SITE.md) |

Un format inconnu est refusé. Un changement de sens prend un numéro nouveau ; un format n'est déclaré qu'à un seul endroit.

## Ce que la Planche garde dans le dessin

- **Relief** (`terrain-site`) et **contexte du site** (`contexte-site`) : géométrie posée, version, source, licence,
  attribution, emprise lue. Un jeu de contexte ajoute son identifiant et sa révision.
- **Relief K1** : le fichier reste en mémoire de la vue et il est relu avant d'être reposé ; seule sa référence est gardée.
- Un crédit absent est demandé, jamais rempli. Un export du dessin porte les crédits des données posées.

## Site de projet : une base commune, hors de cet échange

Le site (parcelle, données déclarées, altimétrie) n'appartient ni à GeoData ni à la Planche. Il vit dans les tables `sites_*`,
derrière `/sites/api`, avec un client partagé (`apps/web/src/lib/sites/`). GeoData, la Planche et l'étape 01 ouvrent le même
site, à la révision attendue : une sauvegarde sur une révision dépassée est refusée. Un projet, comme une Planche, ne suit qu'un
site à la fois. L'étape 01 le remplit ou le reprend par la route de son projet (voir `docs/architecture.md`).

## Refus lus par la Planche

`401` : compte à reconnecter. `403` : droit retiré ou absent. `404` : GeoData fermé, ou objet absent ou d'un tiers, sans
distinction. `409` : état changé, à relire. `413` : emprise trop chargée, à réduire. Aucun refus n'efface ce qui est déjà posé.

## Hors contrat

La projection d'un dessin vers GeoData, le fond mondial de relief à l'export et toute lecture par un visiteur sans compte.
