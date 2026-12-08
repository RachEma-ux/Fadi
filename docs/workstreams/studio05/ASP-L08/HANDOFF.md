# Raccord et recette ASP-L08

- Après L01, conserver l’import de MobiliteServices dans AnalyseSites et l’afficher pour les indices 6 et 7, avec `key={famille}` et `offreSeule={famille === 7}`. Garder les autres familles indépendantes. Monter mobiliteRouter sous les gardes GeoData existantes.
- Tests du moteur et de la route Express : `node_modules/.bin/vitest run --maxWorkers=1 apps/api/src/lib/geodata/mobilite.test.ts apps/api/src/routes/geodata/mobilite.test.ts`. Le pilote SQL de la suite de route est simulé.
- Depuis apps/web, démarrer Vite, puis depuis la racine `BASE_URL=http://localhost:5208 CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/studio05-mobilite.mjs`. Chromium 156.0.8078.79 passe dans le shell React avec HTTP de recette. Le scénario couvre les deux familles, l’effacement d’un résultat obsolète, le mode PMR et les détails non documentés.
- Pour la recette en préproduction, importer des couches autorisées datées correspondant au profil de STATUS.md et répéter avec authentification. Vérifier à nouveau le calcul après retrait des droits source. Le maintien d’un résultat après fermeture relève du raccord à la persistance du parcours global.
