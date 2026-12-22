# État ASP-L08 — Mobilité et services

Mis à jour : 2026-12-22 (UTC).

Les familles 07 « Mobilité et accès » et 08 « Équipements et services » (indices 6 et 7) affichent `MobiliteServices` au lieu de « Résultat indisponible ».

## Route

`POST /geodata/api/studio05/mobilite`, sous les gardes GeoData existantes (activation, session, garde des sites privés, `no-store`). Méthodes :

- `offre` : catégorie, portée, horaires et accessibilité de l’équipement ;
- `directe` : distance géodésique `ST_Distance` sur la géographie WGS 84 entre le point de départ et l’équipement ;
- `distance-reseau` et `temps-reseau` : plus court chemin (Dijkstra) sur un graphe orienté, en longueur géodésique des arcs ou en `duree_s`, pour un mode (`marche`, `pmr`, `velo`, `voiture`). Un trajet PMR n’emprunte que des arcs PMR explicites.

Chaque source doit être consultable par l’espace, avoir le droit de calcul (sinon 403 `usage-refuse`), être qualifiée, datée et non synthétique (sinon `source-inadaptee`). Le résultat cite source, producteur, période, version et empreinte de chaque version employée. Au-delà de 2 000 arcs par couche et par mode, l’extraction est refusée en entier (`reseau-trop-grand`), jamais tronquée.

## Profil des données

Lu uniquement dans les propriétés publiées par le producteur :

- équipement (point) : `categorie` et `portee_service` requises ; `horaires`, `accessibilite` facultatives ;
- raccord au réseau : `noeud_acces` et `couche_reseau` (égale à la couche réseau choisie) ;
- arc (ligne) : `noeud_depart`, `noeud_arrivee`, `mode`, et `duree_s` numérique positive pour le temps.

## Interface

- Catalogue lu en entier par `apiRequest` (pages successives), filtré sur les mêmes critères que la route.
- Départ de la distance directe : site retenu dans le contexte de l’étude, révision exacte (sinon non évalué), ou saisie libre WGS 84 sans contexte. En réseau, le nœud de départ est désigné par l’utilisateur et contrôlé par le serveur (voir « Correctif du 22.12.2026 »).
- Valeurs : mètres, ou durée en minutes et secondes. Motifs de refus affichés « Non évalué : … ». Champ d’offre absent : « Non documenté ». Capacité d’accueil et isochrones : non évaluées.

## Vérifications

- Vitest : `apps/api/src/lib/geodata/trajets-acces.test.ts`, `apps/api/src/routes/geodata/mobilite.test.ts` (pilote SQL simulé), `MobiliteServices.test.tsx`, `independance.test.ts` étendu.
- TypeScript strict de apps/api et apps/web.
- Chromium : `apps/web/e2e/studio05-mobilite.mjs` à 1 280 px et 390 px, réponses HTTP de recette.

Aucune migration. La présence de couches compatibles en préproduction reste à contrôler.

## Correctif du 22.12.2026 (relecture et maquette validée)

- P1 : `apps/api/src/lib/geodata/mobilite.ts` et ses tests sont rétablis à l’identique de main (producteur G15 : `blocagesMobilite`, `isochroneNoeuds`) ; la garde `scripts/validation/gde-l09-0-sources.test.mjs` repasse. Le moteur des trajets vit dans `apps/api/src/lib/geodata/trajets-acces.ts`.
- P2 : sur réseau, la requête porte le site du contexte de l’étude (`site: { id, revision }`). Le serveur relit le site du compte (404 sinon), exige la révision exacte (`revision-site`) et une position évaluée (`position-site-non-evaluee`). Le nœud demandé doit exister parmi les extrémités des arcs du mode (`depart-hors-reseau`) et être le nœud de ce réseau le plus proche de la position du site (`depart-non-autorise`). Sans site du contexte, l’écran déclare le départ sur réseau non évalué.
- P2 : témoin DB-3 `apps/api/src/routes/geodata-trajets-acces-postgis.test.ts` (requêtes de la route sur PostGIS réel), inscrit à la liste fermée de `scripts/check-api-tests-db3.mjs`. Joué le 22.12.2026 sur une base locale jetable PostgreSQL 16.16 + PostGIS 3.4.2, en propriétaire et en rôle applicatif : 3/3.
- Motif plié : sections « Paramètres du calcul », « Résultat » et « Isochrones » pliées par défaut, résumé d’une ligne (`SectionPliee.tsx`).
