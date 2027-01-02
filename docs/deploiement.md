# Déploiement durable de Fadi

Ce document décrit l'hébergement permanent de l'application (URL stable, base persistante, sauvegardes, restauration
vérifiée). Il complète `README.md` (développement) et `.github/workflows/builder-deploy.yml` (instance temporaire de
démonstration : 5 à 30 minutes, base jetable — à garder pour les démonstrations, jamais pour le travail courant).

## Ce qui est livré dans le dépôt

| Élément | Rôle |
|---|---|
| `Dockerfile` | Image de production : l'API (bundle esbuild) **sert aussi l'application construite** (`WEB_DIST`) — un seul processus, un seul port (3001), même origine. Plus de `vite preview` (outil de développement). Le schéma idempotent est appliqué par le service de migration à usage unique `migrate` (`MIGRATE_ONLY=1`) avant le démarrage de l'application, qui tourne avec `MIGRATE_ON_START=0` (D-7) ; garde-fous de la migration : chantier [bases-de-donnees](workstreams/bases-de-donnees/PLAN.md), BD-5. |
| `docker-compose.yml` | Application + base PostgreSQL/PostGIS persistante (volume `fadi-db`) + relais HTTPS automatique (Caddy, Let's Encrypt) + service de **sauvegarde quotidienne** (`pg_dump` format custom, 14 jours conservés, volume `fadi-backups`). |
| `.env.deploy.example` | Les deux réglages à fournir : `FADI_DOMAIN`, `POSTGRES_PASSWORD`. |
| `scripts/backup.sh` | Sauvegarde horodatée + rotation. |
| `scripts/restore.sh` | Restauration d'une sauvegarde dans une base : rôles, contenu, propriétaires et droits, puis contrôle des droits. |
| `scripts/verify-restore.sh` | **Procédure de restauration vérifiée** : sauvegarde → restauration dans une base neuve → comparaison du nombre de lignes de chaque table et des empreintes de contenu (étapes, magasin de l'Atelier). Exécutée par la CI à chaque commit sur la base remplie par le scénario de bout en bout. |
| `GET /health` | Sonde : `{"status":"ok","db":"ok"}` si l'API et sa base répondent, 503 sinon (orchestrateur, client). |
| CI, job `image` | Construit l'image, la démarre contre une base PostGIS et sonde `/health`, `/accueil` (repli SPA), `/projects` (401) et une inscription. |

## Ce qui reste à faire par vous (hors du dépôt)

L'hébergement permanent demande ce que ce dépôt ne peut pas contenir : **une machine ou un service d'hébergement, un nom
de domaine et leurs identifiants**. Trois voies, par ordre de simplicité :

1. **Une machine (VPS) avec Docker** — recommandé pour commencer : tout est dans `docker-compose.yml`.
2. **Un hébergeur de conteneurs** (Fly.io, Railway, Render, Scaleway Containers…) : construire l'image du `Dockerfile`,
   fournir `DATABASE_URL` d'une base PostgreSQL **avec PostGIS** gérée par l'hébergeur, `WEB_ORIGIN`, `TRUST_PROXY=1`,
   `NODE_ENV=production`. Les sauvegardes sont alors celles de la base gérée (vérifier qu'elles existent et tester une
   restauration avec `scripts/restore.sh`).
3. **Un serveur d'agence existant** avec PostgreSQL : `npm ci && npm run build`, puis
   `WEB_DIST=apps/web/dist DATABASE_URL=… WEB_ORIGIN=https://… NODE_ENV=production TRUST_PROXY=1 MIGRATE_ON_START=1 node apps/api/dist/server.js`
   derrière un relais TLS (Caddy, nginx), sous un gestionnaire de service (systemd).

## Mise en route (voie 1 : machine avec Docker)

```sh
git clone https://github.com/RachEma-ux/Fadi.git && cd Fadi
cp .env.deploy.example .env.deploy     # FADI_DOMAIN (le domaine pointe sur cette machine, ports 80/443 ouverts), POSTGRES_PASSWORD
docker compose --env-file .env.deploy up -d --build
docker compose --env-file .env.deploy ps          # db (healthy), app, proxy, backup
curl -s https://$FADI_DOMAIN/health                 # {"status":"ok","db":"ok"}
```

Première connexion : créer un compte (`/inscription`), importer l'exemple P.118 depuis l'accueil, ou importer une
archive JSON (« Importer ») exportée d'une instance précédente — y compris d'une instance temporaire Builder Deploy
avant sa fin (« Outils du projet » → « Sauvegarder projet JSON »).

Mise à jour : faire d'abord une sauvegarde à la demande (section suivante), puis
`git pull && docker compose --env-file .env.deploy up -d --build`. Le service `migrate` applique le schéma
(`apps/api/src/db/init.sql`, idempotent) avant le démarrage de `app`. Seuls la base de départ modifiée et les fichiers numérotés
non encore appliqués (`apps/api/src/db/migrations/`, table `schema_migrations`) sont joués ; la migration cède vite si une
transaction de l'application tient un verrou (`MIGRATION_LOCK_TIMEOUT`, 5 s, essais espacés, puis échec franc : relancer). Le déploiement automatique de la production (`deploy/prod/fadi-prod-auto`) fait lui-même ce dump préalable.

Catalogues de données (BD-9.6, D-BD-6, D-GD-29) : la bibliothèque des bâtiments, les profils et le moteur Harmonie et la
répartition programmatique sont lus par l'API **en base** (tables `catalogues`, `catalogue_versions`), jamais depuis les
fichiers de l'image. Le service `migrate` les charge juste après les migrations, depuis les fichiers qualifiés livrés
(`dist/data/*.json`, extraits de `apps/api/src/data/`) : chaque fichier est archivé tel quel (octets, taille, empreinte
SHA-256), en version immuable, puis publié ; une empreinte déjà publiée ne change rien (journal
« Catalogues : … inchangée »). Recharger sans migrer : `docker compose --env-file .env.deploy run --rm migrate`, ou
`node apps/api/dist/catalogues-charger.js` avec `DATABASE_MIGRATION_URL` (`npm run db:catalogues:charger` en
développement ; `npm run db:migrate` le fait aussi). Sans catalogue en base, les écrans concernés affichent « Catalogue
de référence non chargé en base de données » (API : 503 `catalogue_non_charge`), sans repli sur une copie embarquée.
`fadi_app` n'a que la lecture sur ces tables.

## Sauvegardes

- Le service `backup` écrit chaque jour `fadi-<horodatage>.dump` dans le volume `fadi-backups` et garde
  `BACKUP_KEEP_DAYS` jours (14 par défaut).
- **Copie hors machine** (obligatoire pour qu'une sauvegarde serve à quelque chose) : synchroniser le volume vers un
  stockage externe, par exemple chaque nuit :
  `docker run --rm -v fadi_fadi-backups:/backups -v $HOME/.config/rclone:/config/rclone rclone/rclone sync /backups remote:fadi-backups`
  (ou `rsync` vers une autre machine). Vérifier régulièrement que la copie contient le fichier du jour.
- Sauvegarde à la demande : `docker compose --env-file .env.deploy exec backup fadi-backup db fadi fadi /backups`.
- Les pièces jointes des étapes et les fichiers de l'outil Parcelle sont **dans la base** (`step_files`, `parcels`) :
  une sauvegarde de la base est complète — **tant que** `FADI_STOCKAGE` vaut `base` et qu'aucune reprise vers le stockage
  objet n'a été faite. Sinon, le compartiment S3 est sauvegardé à part (section « Stockage des fichiers » ci-dessous et
  `docs/sauvegarde-pitr.md`, § 6).

## Restauration (procédure)

La restauration se fait **d'abord dans une base de contrôle**, jamais directement dans la base courante. Elle garde les
**propriétaires et les droits** : l'API se connecte en `fadi_app`, une base restaurée sans eux lui est fermée. La migration ne
les rétablit pas : elle ne rejoue `init.sql` que si ce fichier a changé, et sur une base déjà migrée seulement son
dernier bloc, propriétaires et droits D-7 (rejoué en entier, le socle rendait à des fonctions et des index leur forme
d'avant les migrations ; GEO-599). `scripts/restore.sh` charge donc les rôles, puis
le contenu, et refuse de se dire terminé si un droit manque.

Il faut deux fichiers du même horodatage, écrits ensemble par `scripts/backup.sh` : `fadi-<horodatage>.dump` et
`fadi-roles-<horodatage>.sql` (rôles, sans aucun mot de passe). Le second ne sert que sur un serveur PostgreSQL neuf.

1. **Garder l'état actuel**, même cassé (il peut servir à comprendre l'incident) :
   `docker compose --env-file .env.deploy exec backup fadi-backup db fadi fadi /backups`.
2. Choisir la sauvegarde et la copier dans le conteneur de la base, avec le fichier des rôles et le script :
   `docker compose --env-file .env.deploy exec backup ls -l /backups`, puis
   `docker compose --env-file .env.deploy exec -T backup tar -C /backups -c fadi-<horodatage>.dump fadi-roles-<horodatage>.sql | docker compose --env-file .env.deploy exec -T db tar -C /tmp -x`
   et `docker compose --env-file .env.deploy cp scripts/restore.sh db:/tmp/restore.sh`.
3. **Restaurer dans une base de contrôle** `fadi_restore`, par le socket de la base (aucun mot de passe à donner) :
   `docker compose --env-file .env.deploy exec db sh -c 'S=/var/run/postgresql; dropdb -h $S -U fadi --if-exists fadi_restore && createdb -h $S -U fadi fadi_restore && sh /tmp/restore.sh $S fadi fadi_restore /tmp/fadi-<horodatage>.dump'`
   (hors Docker : `PGPASSWORD=… sh scripts/restore.sh <hôte> fadi fadi_restore <fichier.dump>` ; le rôle doit être
   super-utilisateur). La dernière ligne doit être « restauration terminée », précédée de « propriétaires et droits présents ».
4. **Contrôler** la base restaurée : nombre de projets et d'utilisateurs, date de la dernière révision Studio, par exemple
   `psql -h db -U fadi -d fadi_restore -c "SELECT count(*) FROM projects; SELECT max(created_at) FROM studio_revisions;"`.
5. **Basculer** : arrêter l'application (`docker compose --env-file .env.deploy stop app`), puis renommer les bases depuis
   la base `postgres` (aucune connexion ouverte sur `fadi`) :
   `psql -h db -U fadi -d postgres -c "ALTER DATABASE fadi RENAME TO fadi_avant_restauration" -c "ALTER DATABASE fadi_restore RENAME TO fadi"`.
6. **Rejouer la migration** (migrations absentes de la sauvegarde ; sur un serveur neuf, mots de passe des rôles) :
   `docker compose --env-file .env.deploy run --rm migrate`.
7. Redémarrer : `docker compose --env-file .env.deploy start app`, puis `curl -s https://$FADI_DOMAIN/health`.
8. Vérifier : se connecter, ouvrir un projet, l'Atelier (révision du modèle, empreinte dans l'en-tête du projet).
   Supprimer `fadi_avant_restauration` et les copies de `/tmp` du conteneur seulement une fois la reprise acceptée.

Noter l'heure de début et de fin de la procédure : c'est le temps de remise en service (RTO) réellement mesuré.

Pour **répéter la vérification** sans toucher à la base courante (restauration dans une base de contrôle, comparaison
ligne à ligne et par empreintes) :
`PGPASSWORD=… sh scripts/verify-restore.sh <hôte> fadi fadi fadi_restore_check` — c'est ce que la CI exécute à chaque
commit sur la base remplie par le scénario (projets, étapes, modèle de l'Atelier, pièces jointes, commentaires).

## Variables d'environnement de l'API

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | PostgreSQL avec PostGIS. |
| `WEB_ORIGIN` | Origine(s) autorisée(s) (CORS) — l'URL publique ; sans effet quand l'application est servie par l'API elle-même. |
| `WEB_DIST` | Dossier du build de l'application à servir (`apps/web/dist`) ; absent = API seule (développement avec `vite`). |
| `MIGRATE_ON_START` | `1` : applique `init.sql` au démarrage. `docker-compose.yml` le met à `0` pour `app` : la migration passe par le service à usage unique `migrate` (`MIGRATE_ONLY=1`), seul à recevoir `DATABASE_MIGRATION_URL` (D-7). |
| `TRUST_PROXY` | `1` derrière un relais TLS (adresse du client, cookie `secure`). |
| `NODE_ENV` | `production` : cookie de session `secure` (HTTPS obligatoire). |
| `PORT` | 3001 par défaut. |
| `CONTACT_RETENTION_ENABLED` | Effacement des contacts sans compte 2 ans après la clôture de leurs projets (OP-2). Activé en production par `docker-compose.yml` (D-BD-4) ; `0` le coupe. |
| `FADI_RETENTION_SESSIONS_JOURS`, `FADI_RETENTION_JETONS_JOURS`, `FADI_RETENTION_COURRIELS_JOURS` | Purge horaire des sessions expirées ou révoquées, des jetons de compte expirés ou utilisés et des courriels traités (BD-6.1). Vide : 30 jours (D-BD-11) ; un entier change la durée (2 jours au moins pour les courriels, 1 000 000 au plus) ; `desactive` coupe la catégorie. |
| `FADI_STOCKAGE` | Où sont écrits les nouveaux fichiers (pièces des étapes, exports de l'Atelier, volumes figés, photos de la messagerie) : `base` (défaut, colonne bytea) ou `s3` (stockage objet). Toute autre valeur : refus de démarrer. |
| `FADI_S3_ENDPOINT`, `FADI_S3_REGION`, `FADI_S3_BUCKET`, `FADI_S3_ACCESS_KEY_ID`, `FADI_S3_SECRET_ACCESS_KEY` | Service compatible S3 (BD-9.1, D-BD-8 : hébergé en Suisse ; hébergeur non choisi, aucune valeur dans le dépôt). Tout ou rien : obligatoires avec `FADI_STOCKAGE=s3`, et à garder renseignées tant que des fichiers sont dans le compartiment, même revenu à `base`. `https://` exigé en production. |
| `FADI_S3_FORCE_PATH_STYLE` | `1` (défaut) : adressage `https://hote/compartiment/cle` ; `0` : sous-domaine du compartiment, si l'hébergeur l'exige. |
| `AUTH_RATE_LIMIT`, `API_RATE_LIMIT` | Ne servent qu'aux tests ; ne pas définir en production (20 / 15 min et 300 / min). |
| `GEODATA_AXONOMETRIE_RATE_LIMIT` | Lectures de la vue 3D d'un diagramme par compte et par minute (60 par défaut). |

## Stockage des fichiers (BD-9.1, D-BD-8)

Par défaut, les fichiers restent dans la base (`bytea`). La décision D-BD-8 du maître d'ouvrage prévoit un stockage
objet compatible S3 hébergé en Suisse ; le dépôt fournit le mécanisme, pas l'hébergeur ni ses identifiants.

Tables concernées : `step_files`, `drawing_exports`, `volumes`, `com_pieces`. **Jamais** `geodata_fichiers` (archivage
en base exigé, D-GD-29) ni `geodata_rasters`. Une ligne porte soit son contenu, soit une clé d'objet
(`objet_cle`, adressée par le contenu : `<table>/<2 caractères>/<sha256>`), avec l'empreinte SHA-256 et la taille en
base (migration `0010_fichiers_stockage_objet.sql`). La lecture suit l'emplacement réel : l'API sert un objet en flux
(sans le garder en mémoire), vérifié contre la taille et l'empreinte de la base ; un écart interrompt la réponse.

Mise en service, d'abord en préproduction avec un compartiment qui lui est propre :

1. Créer le compartiment chez l'hébergeur retenu, avec **versionnement et réplication** (`docs/sauvegarde-pitr.md`, § 6),
   et une clé d'accès limitée à ce compartiment (lecture, écriture, liste, suppression).
2. Renseigner les cinq variables `FADI_S3_*` (et `FADI_S3_FORCE_PATH_STYLE` si besoin) dans `.env.deploy`
   (préproduction : `PREPROD_FADI_S3_*` dans le fichier d'environnement de l'hôte), laisser `FADI_STOCKAGE=base`, redéployer :
   l'API valide la configuration au démarrage (message explicite et refus de démarrer sinon) et l'affiche dans son journal.
3. Essai de la reprise (rien n'est écrit ; vérifie aussi l'accès au compartiment) :
   `docker compose --env-file .env.deploy exec app node apps/api/dist/fichiers-vers-objet.js`
   (développement : `npm run db:fichiers-vers-objet`).
4. Passer `FADI_STOCKAGE=s3` et redéployer : les nouveaux fichiers vont dans le compartiment.
5. Reprise des fichiers existants, hors pic, par lots : `… fichiers-vers-objet.js --appliquer [--lot 50] [--max N]
   [--table step_files]`. Chaque objet déposé est relu en entier (taille et SHA-256) avant que le bytea soit vidé, par un
   `UPDATE` conditionné au même contenu ; une ligne incohérente est signalée et laissée en base. Relançable à volonté.
6. Valider les contraintes posées `NOT VALID` par la migration : `npm run db:validate-constraints`.
7. Périodiquement : `… fichiers-vers-objet.js --orphelins` (essai), puis `--orphelins --appliquer` pour supprimer les
   objets qu'aucune ligne ne cite plus (fichiers supprimés, projets effacés, volumes nettoyés) et plus anciens que
   `--age-heures` (24 par défaut). Les objets ne sont jamais supprimés avec leur ligne, car deux lignes au même contenu
   partagent un objet. Tant que ce balayage n'a pas tourné, un fichier effacé dans l'application reste dans le compartiment.

Retour arrière :

- Revenir à `FADI_STOCKAGE=base` (sans nouvelle image) : les nouveaux fichiers retournent en base ; les fichiers déjà
  déplacés restent lus dans le compartiment, d'où l'obligation de garder les variables `FADI_S3_*`.
- Revenir à une **image antérieure à BD-9.1** n'est possible que si aucune ligne n'a de clé d'objet
  (`SELECT count(*) FROM step_files WHERE objet_cle IS NOT NULL`, idem pour les trois autres tables) : l'ancien code
  attend `content` partout. Il n'existe pas encore d'outil de rapatriement (objet → bytea) : à écrire avant d'en avoir
  besoin si ce retour doit rester possible.

### Copie des dérivés de terrain (E28)

Éteinte par défaut, et indépendante de `FADI_STOCKAGE` : `FADI_STOCKAGE=s3` seul ne change rien au terrain.

| Variable | Rôle |
|---|---|
| `FADI_TERRAIN_DERIVES` | `volume` (défaut) : rien ne change. `miroir` : le volume terrain reste écrit et lu comme avant, et le travailleur terrain copie en plus dans le compartiment (`geodata_terrain/derives/…`, `geodata_terrain/exports/…`) les dérivés des versions et les exports prêts. Exige `FADI_S3_*` complet ; toute autre valeur : refus de démarrer. À poser sur l'API **et** sur le travailleur terrain, qui doit pouvoir joindre le service. |

- **Identité** : même clé que sur le volume, même taille, même SHA-256 que la base. Un fichier altéré n'est jamais copié.
- **Droits** : le compartiment reste privé. Si le fichier d'un export manque sur le volume, l'API le rend depuis la copie, après
  les mêmes contrôles (demandeur, échéance, source encore servie, droits `export` et `telechargement`).
- **Purge** : un export expiré, en échec ou remplacé part des deux endroits au même tour. Un dérivé n'est jamais effacé, comme
  sur le volume. Sur un compartiment avec versions, une règle de cycle de vie doit aussi retirer les anciennes versions.
- **Un compartiment par installation** : deux installations qui partageraient le même effaceraient chacune les exports de l'autre.
- **Durée** : cinq minutes au plus par passe, appel en cours compris ; la suivante reprend au fichier où elle s'est arrêtée. Un
  fichier qu'une passe entière ne suffit pas à copier est nommé : le copier à la main (`--derives-objet`, deux heures au plus).
- **Refus** : un fichier refusé par le service est nommé et les autres continuent ; trois refus de suite valent une panne.
- **Fichier illisible** sur le volume (disque, droits) : nommé avec son code, sauté, relu à la passe suivante ; les autres sont
  copiés. L'état de la copie et les fichiers en défaut sont consignés à chaque changement dans le journal GeoData.
- **Panne** : le terrain continue sur le volume ; la passe s'arrête, le travailleur l'écrit dans son journal et dans le journal
  GeoData (`terrain.derives.copie`), puis reprend dix minutes plus tard ou dès qu'un fichier change.
- **À la main** (travailleur terrain) : `npm run geodata:terrain -- --derives-objet` fait une passe et affiche le bilan (code 1
  s'il y a un défaut) ; `--rapatrier` remet sur le volume les dérivés perdus, vérifiés, sans jamais remplacer un fichier présent.
- **Hors de la copie** : les originaux et le dépôt (couverts par la sauvegarde du volume), le cache distant. Un fichier de plus de
  5 Gio est signalé, non copié.
- **Retour arrière** : retirer le réglage. Aucune donnée ne dépend de la copie ; les objets déjà déposés restent à effacer.

Limites connues : l'export d'archive d'un projet (pièces des étapes, volumes Studio) relit les objets et les intègre à
l'archive (format inchangé, toujours en mémoire, constat Q6 non traité ici) ; à l'import, ces fichiers sont écrits selon
`FADI_STOCKAGE` (volumes Studio : toujours en base, la reprise les déplace ensuite). Les outils de comparaison
`scripts/migration/migration-lib.mjs` et `scripts/validation/studio-compare-restore.mjs` lisent `content` et ne
connaissent pas encore les fichiers déplacés.

## Ce que l'instance temporaire ne fait pas

`Builder Deploy` démarre une base jetable, applique le schéma, sert l'application par l'API et publie une URL
`*.trycloudflare.com` pour la durée choisie ; rien n'est conservé ensuite. Elle sert aux démonstrations et aux revues ;
le travail de projet se fait sur l'instance durable.
