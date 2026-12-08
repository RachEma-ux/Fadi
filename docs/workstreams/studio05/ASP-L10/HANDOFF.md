# Intégration

Intégrer après ASP-L04. Les indices 11 et 12 de la liste Analyser rendent `ContraintesSite` avec les références du brouillon et la famille `eau-risques` ou `regles`. Le serveur monte `contraintesSiteRouter` dans le routeur authentifié GeoData. Aucun changement de schéma SQL.

Contrôles depuis la racine du dépôt :

```sh
node_modules/.bin/vitest run apps/api/src/lib/studio05/contraintes.test.ts
CHROMIUM_PATH=/usr/bin/chromium BASE_URL=http://localhost:5510 node apps/web/e2e/studio05-contraintes.mjs
docker run -d --rm --name asp-l10-recette --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgis/postgis:16-3.5
# Une fois l'extension PostGIS initialisée, le générateur utilise une URL sans serveur ; psql opère dans le conteneur.
DATABASE_URL=postgresql://localhost:1/unused node_modules/.bin/tsx docs/workstreams/studio05/ASP-L10/recette-postgis.mts | docker exec -i asp-l10-recette psql -q -U postgres -d postgres
docker stop asp-l10-recette
```

Le scénario Chromium interagit avec les vrais composants React et simule les réponses HTTP. SQL et navigateur ont des fixtures distinctes. La recette complète doit utiliser le serveur intégré et la source autorisée de l’environnement de destination.
