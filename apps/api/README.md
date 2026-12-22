# @fadi/api

API REST du projet Fadi · Parcours. Node.js, Express 5, TypeScript strict,
PostgreSQL + PostGIS via Drizzle ORM.

## Pourquoi PostGIS, et où exactement

Une seule colonne est une géométrie PostGIS : `projects.parcel_footprint`
(polygone WGS84, SRID 4326) — la parcelle, repère géographique/cadastral.
La géométrie du bâtiment (murs, niveaux, prismes, repère **local**) n'est
**pas** stockée comme géométrie spatiale : elle est manipulée par
`@parcours/core-geometry` côté application et persistée comme JSON typé par
`@parcours/domain-model` (`architectural_objects.properties`). Mélanger les
deux serait exactement l'erreur de repères que `docs/architecture.md`
interdit (voir `packages/domain-model/src/entities.ts`, `Coordinate`).

## Démarrage local

Nécessite PostgreSQL 16+ avec l'extension PostGIS installée (paquet
`postgresql-16-postgis-3` sous Debian/Ubuntu, ou l'image Docker
`postgis/postgis`).

```sh
# Une fois : créer le rôle et la base de dev (adapter le mot de passe).
sudo -u postgres psql -c "CREATE ROLE fadi WITH LOGIN PASSWORD 'change-me';"
sudo -u postgres psql -c "CREATE DATABASE fadi OWNER fadi;"

cp .env.example .env            # adapter DATABASE_URL au mot de passe choisi
npm run db:migrate --workspace=@fadi/api
npm run dev --workspace=@fadi/api   # écoute sur :3001
```

Le frontend (`npm run dev` à la racine) relaie `/auth`, `/projects`,
`/examples`, `/library`, `/notifications` et `/health` vers `:3001` via le proxy Vite (voir
`apps/web/vite.config.ts`) — pas de configuration CORS à faire en local.
`npm run build` produit `dist/server.js` (esbuild) avec `dist/data/**` et
`dist/db/init.sql` ; `node dist/server.js` lit `DATABASE_URL`, `WEB_ORIGIN`,
`PORT`, `AUTH_RATE_LIMIT`, `API_RATE_LIMIT` (voir `.env.example`).

## Tests

```sh
# Depuis la racine : garde et intégration entièrement simulées, sans base.
npm run test:db-guard
```

Les douze suites API d'intégration conservent leurs scénarios contre une
vraie base Postgres — volontairement pas de mock de la couche base de données, parce que
l'autorisation par ressource (propriétaire, éditeur, lecteur, réservation
d'édition) et la sérialisation des écritures sont justement ce qui doit
être vérifié, et un mock les masquerait. Elles sont désormais fermées par
défaut : `TEST_DATABASE_URL` explicite et attestation indépendante obligatoire,
sans repli sur `DATABASE_URL`. Le registre d'autorités du lot DB-1/2 est vide.
Le provisionnement, l'enrôlement de clé et les essais réels relèvent du lot
DB-3 avec accord distinct ; créer une base nommée `fadi_test` ou définir
`NODE_ENV=test` ne suffit pas. Ne pas lancer les anciennes commandes de
migration, d'intégration ou de recette pour contourner cette barrière.
Voir [le contrat et les limites DB-1/2](src/testing/README.md).

## Modèle de sécurité (voir aussi `references/security.md` de la skill)

- Mots de passe : Argon2id (`@node-rs/argon2`), paramètres alignés sur les
  recommandations OWASP 2025/2026. Longueur minimale seule imposée (8
  caractères) — une règle de « complexité » pousse souvent vers des mots de
  passe plus faibles et prévisibles (NIST SP 800-63B).
- Sessions : cookie `httpOnly`, `SameSite=Lax`, `Secure` en production,
  identifiant aléatoire stocké côté serveur (table `sessions`), jamais de
  JWT côté client — pas de surface XSS supplémentaire à protéger.
- Autorisation : **chaque** route d'un projet recharge le projet et le rôle
  de l'utilisateur en une jointure (`src/lib/owned-project.ts`,
  `projectOr404(req, res, need)`) et déclare ce qu'elle exige — `read`,
  `comment`, `write` ou `owner`. Sans accès : 404 ; rôle insuffisant : 403
  avec le motif ; édition réservée par quelqu'un d'autre : 423 avec
  l'échéance. « Connecté » seul ne suffit jamais. Les transactions qui
  relisent un état pour le réécrire verrouillent d'abord la ligne du projet
  (`lockProject`, `FOR UPDATE`), puis les contrôles par champ (`baseline`)
  et par version (`expectedVersion`) refusent (409) une écriture fondée sur
  une lecture périmée — jamais d'écrasement silencieux.
- Entrées : validées par schéma Zod sur chaque route qui accepte un corps.
- En-têtes : Helmet (CSP désactivée — cette API ne sert que du JSON, jamais
  de HTML, donc une CSP n'a pas d'effet utile ici).
- Débit : `express-rate-limit`, plus strict sur `/auth` (anti credential
  stuffing, `AUTH_RATE_LIMIT`) que sur le reste de l'API (`API_RATE_LIMIT`).
- Erreurs : jamais de stack trace renvoyée au client ; log structuré côté
  serveur uniquement.
- Messages d'erreur d'authentification volontairement identiques, qu'un
  compte existe ou non — éviter l'énumération d'utilisateurs.

### Limites connues, à ne pas perdre de vue

- Pièces jointes : 25 Mo par fichier (`STEP_FILE_LIMIT`), octets bruts
  jamais interprétés, toujours servies en pièce jointe (`attachment`,
  `nosniff`, `application/octet-stream` sauf images / audio / vidéo / PDF /
  texte) ; archives de projet : 32 Mo à l'import (`ARCHIVE_IMPORT_LIMIT`).
  Clés des fournisseurs de cartes (T11) : les clés gérées par l'admin
  (page `/admin/cartes`, API `/admin/fournisseurs-carte`) sont scellées au
  serveur (`secret-box` v2, liées à leur ligne) et ne sont jamais rendues en
  clair par l'administration. Deux natures, selon le mode du fournisseur :
  la clé serveur (`cle-api`, mode `relais`) ne sert qu'au relais
  `/geodata/api/fonds-relais` et ne quitte jamais le serveur ; le jeton
  navigateur (`jeton-navigateur`, mode `cle-derivee`) n'est accepté qu'avec
  la confirmation, à la pose, qu'il est restreint à l'origine de Fadi chez le
  fournisseur. Cette confirmation est l'attestation de l'admin et le seul
  contrôle d'origine fait par Fadi : le serveur ne peut pas vérifier la
  restriction, que seul le fournisseur (MapTiler) applique. Les tuiles amont
  ne sont lues que sur la liste fermée des hôtes exacts du fournisseur
  (`HOTES_FOURNISSEURS`, seul `api.maptiler.com` aujourd'hui), avec une
  échéance totale et un corps refusé coupé ; les modèles d'adresse saisis
  doivent suivre l'une des formes admises pour ce fournisseur
  (`MODELES_FOURNISSEURS` : `maps/{style}/…/{z}/{x}/{y}` ou
  `tiles/{tileset}/{z}/{x}/{y}`, image seulement, `?key={cle}`).
  Le jeton navigateur sort par deux chemins seulement, tous deux réservés à
  un compte GeoData actif (espace ouvert ou rôle GeoData) :
  - `GET /geodata/api/espace?usage=fond` : les adresses de tuiles des fonds
    à jeton n'y figurent que si l'usage `fond` est déclaré et que le compte
    était déjà actif avant cette requête (l'espace que ce GET crée au premier
    accès ne compte pas) ; sinon ces fonds sont omis, rien n'est remis ;
  - `GET /geodata/api/cle-maptiler?usage=` (usages validés : `fond`,
    `altimetrie`, `parcelle` ; `no-store`), gardé ensuite en mémoire de la
    page, jamais dans son stockage.
  Chaque remise est inscrite à `geodata_journal` (action
  `fournisseur_carte.jeton_remis`) avec l'usage, jamais la valeur ; sont
  aussi inscrits les refus de `/cle-maptiler` pour usage invalide ou compte
  non éligible. L'absence de jeton fourni (404 `non_fournie`) n'est pas
  journalisée.
  Les clés personnelles des utilisateurs restent dans le navigateur, en
  repli, et ne transitent jamais par l'API. Les appels au service se font
  depuis le navigateur ; seuls les résultats contrôlés sont enregistrés,
  datés et sourcés.
- **`trust proxy` n'est pas activé** : si l'API est déployée derrière un
  reverse proxy, `express-rate-limit` verra l'IP du proxy pour toutes les
  requêtes (débit partagé) tant que `app.set("trust proxy", ...)` n'est pas
  configuré avec la bonne valeur pour cette topologie précise — volontairement
  non activé ici pour ne pas introduire un risque de usurpation d'IP sans
  connaître l'infrastructure réelle de déploiement.
- `npm audit` est vide (dépendances de production et de développement),
  Vitest 5 compris ; le fichier de verrouillage est figé par `npm ci` en CI.
