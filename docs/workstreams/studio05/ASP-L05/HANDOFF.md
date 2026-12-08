# Reprise ASP-L05

Base 8903e1296a538d17cfeadc2229ecba6b8803696d. Le lot ajoute la route POST /geodata/api/ratios-spatiaux et le composant RatiosSpatiaux. Le raccord L01 est dans raccord-shell.patch et a été vérifié dans un worktree jetable sur le shell à 070e283e. En cas de changement de structure, monter le composant exporté par défaut dans le panneau résultat quand famille === 5. Le panneau hors de cette famille conserve son état existant.

## Reproduire les contrôles

Depuis la racine du dépôt avec les dépendances du verrou installées :

~~~sh
npm test --workspace @fadi/api -- src/lib/geodata/ratio-spatial.test.ts src/routes/geodata/ratio-spatial.test.ts
npm run typecheck --workspace @fadi/api
npm run build --workspace @fadi/api
~~~

Pour le moteur réel, démarrer un conteneur de recette isolé puis attendre sa disponibilité. La recette crée uniquement des tables temporaires pendant une transaction annulée.

~~~sh
docker run --rm -d --name studio05-l05-spatial --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust postgis/postgis:16-3.5
docker exec studio05-l05-spatial pg_isready -U postgres
set -o pipefail
node --experimental-strip-types docs/workstreams/studio05/ASP-L05/recette-postgis.mts | docker exec -i studio05-l05-spatial psql -X -U postgres
docker stop studio05-l05-spatial
~~~

Après application du raccord, la recette navigateur sert l’onglet Analyser de L01 en boucle locale et ferme son serveur en sortie.

~~~sh
git apply docs/workstreams/studio05/ASP-L05/raccord-shell.patch
CHROMIUM_PATH=/usr/bin/chromium node docs/workstreams/studio05/ASP-L05/recette-shell.mjs
~~~

Les résultats et leurs limites figurent dans STATUS.md. Le superviseur conserve la responsabilité de la PR, de sa revue et de la publication.
