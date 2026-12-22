# Reprise ASP-L08

Base : ASP-L07 sur `9b04bffb`. Moteur `apps/api/src/lib/geodata/mobilite.ts`, route `apps/api/src/routes/geodata/mobilite.ts` (montée dans `routes/geodata/index.ts` après le terrain), composant `apps/web/src/modules/studio/analyse-sites/MobiliteServices.tsx`, textes `messages-mobilite.ts`, styles `mobilite.css`.

- Tests API : depuis apps/api, `../../node_modules/.bin/vitest run --maxWorkers=1 src/lib/geodata/mobilite.test.ts src/routes/geodata/mobilite.test.ts`.
- Tests web : depuis apps/web, `../../node_modules/.bin/vitest run --maxWorkers=1 src/modules/studio/analyse-sites/`.
- Recette : servir apps/web/dist, puis `BASE_URL=… node apps/web/e2e/studio05-mobilite.mjs` (`OUT=…` pour les captures).
- En préproduction, importer des couches autorisées et datées au profil de STATUS.md, puis rejouer avec une session ; vérifier à nouveau le refus après retrait du droit de calcul.
- Les isochrones surfaciques et la capacité d’accueil demandent des méthodes et des données distinctes, hors de ce lot.

## Reprise après le correctif du 22.12.2026

- Ne pas réécrire `lib/geodata/mobilite.ts` : il porte le producteur G15. Le moteur ASP-L08 est `lib/geodata/trajets-acces.ts` (le nom évite « studio » dans le noyau GeoData, garde GEO 04).
- Le témoin DB-3 `geodata-trajets-acces-postgis` tourne en CI seulement ; ses requêtes sont celles de la route (`SQL_EQUIPEMENT`, `SQL_NOEUD_DEPART`, `SQL_ARCS`).
