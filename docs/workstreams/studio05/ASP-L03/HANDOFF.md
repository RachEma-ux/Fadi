# Reprise ASP-L03

Tester la composition après ASP-L01 et ASP-L02. Appliquer la migration additive 0052 avec le migrateur Fadi. La version précédente de l’application ignore les trois tables ajoutées. Exécuter depuis la racine du dépôt :

```sh
npm test -w @fadi/web -- src/lib/prefixes-api.test.ts src/modules/studio/analyse-sites/configuration.test.ts
npm test -w @fadi/api -- src/db/migrations.test.ts src/lib/geodata/archive-fichiers.test.ts
npm test -w @fadi/api -- src/routes/studio05.test.ts
npm run typecheck -w @fadi/api
npm run typecheck -w @fadi/web
npm run build -w @fadi/api
CHROMIUM_PATH=/usr/bin/chromium BASE_URL=http://localhost:4533 node apps/web/e2e/studio05-analyse-sites.mjs
```

Le test des routes exige une cible jetable attestée par DB-3. Chromium charge le shell sur un serveur Vite local et intercepte les réponses API. Pour une recette avec données, charger une source et son artefact qualifiés via la chaîne GeoData, puis appeler `POST /studio05/api/catalogues` en gestionnaire avec `{ catalogue, versionGeoData, archive }` selon le contrat ASP-L02. Vérifier le retrait du droit de consultation après réouverture d’une étude épinglée, puis la migration sur deux vrais exports du prototype (antérieur et postérieur au globe).
