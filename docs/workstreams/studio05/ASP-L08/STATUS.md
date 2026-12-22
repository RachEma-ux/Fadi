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
- Départ de la distance directe : site retenu dans le contexte de l’étude, révision exacte (sinon non évalué), ou saisie libre WGS 84 sans contexte. En réseau, le nœud de départ est désigné par l’utilisateur ; aucun accrochage automatique.
- Valeurs : mètres, ou durée en minutes et secondes. Motifs de refus affichés « Non évalué : … ». Champ d’offre absent : « Non documenté ». Capacité d’accueil et isochrones : non évaluées.

## Vérifications

- Vitest : `apps/api/src/lib/geodata/mobilite.test.ts`, `apps/api/src/routes/geodata/mobilite.test.ts` (pilote SQL simulé), `MobiliteServices.test.tsx`, `independance.test.ts` étendu.
- TypeScript strict de apps/api et apps/web.
- Chromium : `apps/web/e2e/studio05-mobilite.mjs` à 1 280 px et 390 px, réponses HTTP de recette.

Aucune migration. La présence de couches compatibles en préproduction reste à contrôler.
