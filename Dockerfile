# syntax=docker/dockerfile:1
# Fadi — image de production : l'API (bundle esbuild) sert aussi l'application construite (WEB_DIST).
# Un seul processus, un seul port (3001) ; la base PostgreSQL/PostGIS est un service à part (voir docker-compose.yml).

FROM node:22-bookworm-slim AS build
WORKDIR /src
# Données lourdes de GeoData, hors du suivi Git (X-343) : téléchargées et contrôlées dans une couche à part, gardée en cache
# tant que la liste ne change pas, même si les dépendances changent. Un déploiement courant ne télécharge donc rien.
COPY scripts/geodata/donnees-lourdes.mjs scripts/geodata/
COPY docs/geodata/donnees-lourdes.json docs/geodata/
RUN node scripts/geodata/donnees-lourdes.mjs
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/domain-model/package.json packages/domain-model/
COPY packages/core-geometry/package.json packages/core-geometry/
COPY packages/atelier-model/package.json packages/atelier-model/
COPY packages/planche-model/package.json packages/planche-model/
COPY packages/geometry-exact/package.json packages/geometry-exact/
RUN npm ci --no-audit --no-fund
COPY . .
RUN NODE_OPTIONS=--max-old-space-size=6144 npm run build

FROM node:22-bookworm-slim AS deps
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/domain-model/package.json packages/domain-model/
COPY packages/core-geometry/package.json packages/core-geometry/
COPY packages/atelier-model/package.json packages/atelier-model/
COPY packages/planche-model/package.json packages/planche-model/
COPY packages/geometry-exact/package.json packages/geometry-exact/
# Dépendances d'exécution de l'API seulement (le bundle garde les paquets npm externes ; @node-rs/argon2 est natif).
RUN npm ci --omit=dev --no-audit --no-fund --ignore-scripts

FROM node:22-bookworm-slim
# Version servie par GET /version : `docker build --build-arg FADI_COMMIT=<sha> --build-arg FADI_BUILD_DATE=<ISO UTC>`.
ARG FADI_COMMIT=inconnu
ARG FADI_BUILD_DATE=inconnu
ENV NODE_ENV=production \
    FADI_COMMIT=${FADI_COMMIT} \
    FADI_BUILD_DATE=${FADI_BUILD_DATE} \
    PORT=3001 \
    WEB_DIST=/app/apps/web/dist \
    MIGRATE_ON_START=1 \
    TRUST_PROXY=1
WORKDIR /app
# Même disposition que le dépôt : certaines dépendances de l'API ne sont pas hissées (apps/api/node_modules).
COPY --from=deps /src/node_modules ./node_modules
COPY --from=deps /src/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /src/apps/api/package.json ./apps/api/package.json
COPY --from=build /src/apps/api/dist ./apps/api/dist
# Amorçage du premier administrateur (docs/workstreams/users-management/RUNBOOK.md, étape 6).
COPY --from=build /src/apps/api/scripts/create-admin.mjs ./apps/api/scripts/create-admin.mjs
COPY --from=build /src/apps/web/dist ./apps/web/dist
# Volume du terrain haute résolution (TER-02, TER-D5) : point de montage possédé par le compte applicatif, pour qu'un
# volume nommé vide en hérite (originaux, dérivés, dépôt) ; aucun montage de l'hôte.
# Copie des courriels de recette (préproduction seulement, MAIL_CAPTURE_RECETTE) : même principe, volume nommé.
RUN mkdir -p /data/terrain /data/courriels && chown node:node /data/terrain /data/courriels
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD ["node", "-e", "fetch('http://localhost:3001/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/api/dist/server.js"]
