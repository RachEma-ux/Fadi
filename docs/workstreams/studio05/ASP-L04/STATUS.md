# État ASP-L04

Le composant des familles 02–05 utilise les API du compte connecté. Les tests ciblés vérifient géométrie multipartite, refus d’un repère incompatible, surfaces distinctes, NoData, ruptures de référence verticale et transmission du transect. Le test HTTP intercepte la requête côté client. La disponibilité de données terrain en préproduction reste à vérifier sur la cible.

Recette locale :

- `cd apps/web && ../../node_modules/.bin/vitest run src/modules/studio/analyse-sites src/modules/geodata/independance.test.ts src/lib/auth-purge.test.ts` : 31 tests répartis sur quatre fichiers, toutes réussies.
- `BASE_URL=http://127.0.0.1:5504 CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/studio05-terrain.mjs` : Chromium 156.0.8078.79, vrai shell et réponses HTTP de recette. Sélection versionnée, sélection périmée, lacune et datum affichés.
- Dans `packages/geodata-model`, `vitest run src/terrain/services.test.ts src/terrain/analyse.test.ts src/site-prive.test.ts` : 36 tests du modèle natif réussis. La suite PostGIS/GDAL protégée DB-3 nécessite une attestation de base de test.
