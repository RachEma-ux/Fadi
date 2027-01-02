# CE-00, lot B0e en local : comportement du serveur (non qualifiant)

| Référence | Valeur |
|---|---|
| Plan | `analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md`, §3, lot B0e (bloquant : accès préprod en lecture) |
| Décision | Coordinateur, 6.12.2026 21 h 37 : B0e fait en local, **déclaré non qualifiant** ; porte B0 → B1 option A (B0e qualifié reste préalable de B3, B5, B6, B7) |
| Révision | `main@743dbb78`, API construite par `npm run build -w apps/api` |
| Environnement | Conteneur cloud, 4 processeurs, 16 Go ; PostgreSQL 16.15 local (la préprod tourne en PostgreSQL 17 avec PostGIS) ; Node 22.23.5 ; API et base sur la même machine, sans Docker ni limites de conteneur |
| Essais rejouables | [`b0e-essais.sh`](b0e-essais.sh) (base locale exigée, lectures de `pg_stat_activity` seulement ; API démarrée sans travaux de fond ni migration : `ACCOUNT_WORKERS=0`, `STUDIO_SURVEILLANCE=0`, `GEODATA_IMPORT_AUTO=non`, `EXTENSIONS_DEPOT_AUTO=non`) ; sortie de trois passages : [`b0e-essais-sortie.txt`](b0e-essais-sortie.txt) |
| Limite des passages consignés | Les trois passages de la sortie ont été faits **avant** que le script ne coupe ces travaux (relecture Codex de la PR) : l'import automatique et le dépôt des extensions tournaient au démarrage et ont pu écrire dans la base locale jetable et peser sur E1 et E2. Les constats de comportement (§3) n'en dépendent pas ; les durées sont à rejouer avec le script actuel, puis sur la préprod |

**Ce rapport ne vaut pas qualification.** Les durées dépendent de cette machine ; seules les conclusions de comportement (vivant ou arrêté, connexions rendues ou non) sont transposables, et encore à confirmer sur la préprod (Docker, limites du Compose, PostgreSQL 17).

## 1. Réglages de connexion relevés dans le code

| Processus | Pool | Réglages | Écouteur d'erreur |
|---|---|---|---|
| API (`apps/api/src/db/client.ts`, `pool-options.ts`) | Unique, `application_name` = `fadi-api` | `max` 10 (`DB_POOL_MAX`), inactif 30 s, connexion 10 s, `statement_timeout` 120 s, `idle_in_transaction_session_timeout` 120 s | Oui, sur le pool (connexions inactives) |
| Travailleur terrain et acquisitions (`apps/api/src/db/geodata-terrain.ts`, modes `--continu` et `--acquisitions`) | `new Pool({ connectionString })` local à la commande | Valeurs par défaut de `pg` : aucun délai de requête ni de transaction inactive | **Non** ; une connexion est gardée pendant toute la boucle, pauses comprises |
| Import automatique (`geodata-reference.js --exclusif`, processus enfant de l'API) | `Client` dédié qui garde le verrou de session | Défaut | Non (processus court) |
| Outils ponctuels (migrations, catalogues, contraintes) | `max: 1` | Défaut, `statement_timeout = 0` pour la validation des contraintes | Sans objet |

## 2. Essais de l'API (trois passages)

| Essai | Résultat |
|---|---|
| E1 démarrage jusqu'à `/health` 200 | 1,0 à 1,3 s ; 3 connexions `fadi-api` au repos |
| E2 400 requêtes `/health`, 50 en parallèle | 400 réponses 200 sur 400 à chaque passage ; p50 7 à 20 ms, p95 41 à 62 ms ; **10 connexions au plus** : le plafond du pool tient |
| E3 base arrêtée pendant que l'API tourne | Passages 1 et 2 : `/health` répond 503 en 10 ms, puis 200 en 20 ms dès la base relancée, sans relancer l'API. **Passage 3 : le processus de l'API s'est arrêté** |
| E4 arrêt propre (SIGTERM) | Fin en 1,5 s, connexions rendues (0 restante) |
| E5 arrêt brutal (SIGKILL) | 1 connexion encore vue 0,5 s après, puis libérée ; redémarrage en 1,0 à 1,4 s |

### Arrêt de l'API à la perte de la base (constat principal)

Essai répété à part (base arrêtée 1 s après le démarrage, puis 2 s d'attente) :

- après 200 requêtes en parallèle : **API arrêtée 8 fois sur 8** ;
- sans charge préalable : **API arrêtée 2 fois sur 4**.

Journal de l'arrêt : `Error: Connection terminated unexpectedly`, `Unhandled 'error' event`, émis par un `Client` de `pg` (`pg/lib/client.js`, version `pg` 8.16.3, `pg-pool` 3.14.0). Les erreurs des connexions inactives sont bien journalisées par l'écouteur du pool (« Connexion inactive à la base perdue », code 57P01) ; l'arrêt vient d'un second événement d'erreur que rien n'écoute. La cause exacte (connexion prise au moment de la coupure ou double événement d'une connexion déjà retirée du pool) n'est pas établie ici.

Effet en préprod, d'après `deploy/preprod/compose.yml` : le service `app` a `restart: unless-stopped`, Docker le relance ; à confirmer par B0e qualifié (durée d'indisponibilité, journaux).

## 3. Essai du travailleur terrain

`node apps/api/dist/geodata-terrain.js --continu 5` sur un volume vide, base arrêtée 4 s après le démarrage : **travailleur arrêté 3 fois sur 3** (`Unhandled 'error' event`). Le service `terrain-worker` du Compose a `restart: "no"` : en préprod, une coupure de la base arrêterait les traitements et les exports du terrain jusqu'au prochain déploiement. Constat local, à confirmer sur la préprod.

## 4. Files et reprise, relevés dans le code

| File | Prise | Pendant le travail | Arrêt brutal du processus | Nombre d'essais |
|---|---|---|---|---|
| Courriels (C22, `mailer/outbox.ts`) | Transaction courte `SKIP LOCKED`, échéance repoussée de 5 min (bail) | Envoi hors transaction | Le message redevient éligible à la fin du bail | 3, attente croissante |
| Exports terrain (C18, `terrain/exports.ts`) | `FOR UPDATE SKIP LOCKED` dans une transaction | **La transaction reste ouverte pendant `gdal_translate`** (verrou de ligne gardé) | Annulation de la transaction : l'export revient « en attente » et sera repris | **Aucun compteur** : un export qui fait tomber le travailleur serait repris sans fin |
| Traitements terrain (C17, `terrain/traitement.ts`) | `pg_advisory_lock` de session par version | Verrou gardé pendant le calcul | Verrou libéré à la fermeture de la connexion | Réexécution contrôlée (idempotence SHA-256) |
| Acquisitions (C43, `acquisitions/execution.ts`) | `FOR UPDATE SKIP LOCKED`, bail de 30 min renouvelé au tiers | Travail hors transaction | Bail expiré : l'exécution revient à la file | Selon l'adaptateur |
| Jobs Studio (C32, `studio-jobs.ts`) | Ligne `en-calcul` | Recalcul par le noyau exact du serveur | Non caractérisé ici | — |
| Import automatique (C33) | `pg_try_advisory_lock` de session, une instance | Processus enfant | Verrou libéré à la fermeture | Au démarrage suivant |

Le travailleur terrain n'a pas de délai de transaction : un `gdal_translate` long garde la transaction de l'export ouverte sans limite ; sur l'API, la même transaction serait coupée à 120 s.

### Constat séparé des exports terrain (C18)

Trois défauts de `traiterUnExport`, hors de la PR de robustesse (#751) :

| # | Défaut | Source | Traitement |
|---|---|---|---|
| X1 | **Accusé du COMMIT perdu** : si le COMMIT réussit mais que son accusé se perd, le `catch` efface le répertoire ; l'export reste « prêt » sans fichier | relevé par Dot (#692, 6 décembre 2026) | PR courte après #751 : sur perte de connexion, les octets sont gardés et l'erreur remonte ; au tour suivant, sur une connexion neuve, `reconcilierExports` relit l'état (« prêt » gardé, « en attente » libre effacé et refait, « en attente » verrouillé ailleurs gardé) |
| X2 | **Aucun plafond d'essais** : un export qui fait tomber le travailleur serait repris sans fin | B0e, §4 | B5 (réservation courte + bail + plafond, comme C22 et C43) |
| X3 | **Transaction ouverte pendant `gdal_translate`** (verrou de ligne et connexion gardés, sans délai côté travailleur) | B0e, §4 | B5 (travail hors transaction) ; préalable du B0e qualifié |

## 5. Ce qui reste pour B0e qualifié (préprod)

Série jouée le 1er janvier 2027 : [B0E-PREPROD-2027-01-01.md](B0E-PREPROD-2027-01-01.md) dit ce qui est prouvé et ce qui manque encore.

- Rejouer E1 à E5 et l'essai du §3 dans les conteneurs (limites 2 Gio / 2 CPU et 3 Gio / 2 CPU), PostgreSQL 17 + PostGIS, avec la base distante d'un autre conteneur.
- Mesurer la durée d'indisponibilité de l'API relancée par Docker après une coupure de la base.
- Vérifier le nombre réel de connexions (API, travailleur, import) contre `max_connections`.
- Charge avec l'API active pendant un traitement terrain (CPU, mémoire, I/O).

## 6. Suites proposées (hors CE-00, à décider)

Les deux arrêts sur coupure de la base et l'absence de compteur d'essais des exports sont des défauts de robustesse, pas des choix de contrat. Ils relèvent d'une correction ciblée (écouteur d'erreur sur les connexions prises, réglages du pool du travailleur, compteur d'essais des exports, politique de redémarrage du travailleur) à confier par le coordinateur, et non du contrat B1.

## Mémoire des calculs à part (25 décembre 2026, conteneur local, 4 processeurs)

Mesure locale, non qualifiante : programmes lancés seuls, sans trafic. Mémoire résidente relevée toutes les 0,05 à 0,5 s,
chaque scénario une fois.

| Travail | Mémoire au plus |
| --- | ---: |
| Import de toutes les fiches GeoData (`--fiche toutes --livraison`, base neuve, 42 s) | 321 Mo |
| Un métré, Planche réelle de 3,4 Mo | 200 Mo |
| Un contenu de projet lu avec sa copie, même Planche | 205 Mo |
| Une lecture IFC de 1,3 Mo | 315 Mo |
| Deux places ensemble : métré et contenu, ou deux contenus | 411 Mo |
| Une lecture IFC, avec deux lecteurs de contenus restés ouverts | 765 Mo |

- Un lecteur de contenus reste ouvert 60 s après sa dernière lecture et garde environ 200 Mo ; il ne compte pas dans les
  deux places de calcul.
- Les lecteurs s'arrêtent d'eux-mêmes au-delà de 1 536 Mo ensemble. L'import des fiches n'entre pas dans cette surveillance.
- Non évalué : la mémoire de l'API elle-même sous charge, un fichier à la taille limite, et le serveur de préproduction.

## 7. Banc isolé : plus de secret à poser (25.12.2026)

Le workflow `b0e-serveur.yml` n'utilise plus `B0E_POSTGRES_PASSWORD`. Le conteneur jetable démarre, vide et en boucle
locale, avec un mot de passe d'amorçage déduit du numéro de passage ; avant toute migration, `b0e-serveur.mjs` le remplace
par 32 octets tirés au sort, gardés en mémoire et transmis par l'entrée standard de `psql`. Il disparaît avec le conteneur.

Joué deux fois dans le conteneur cloud (Docker, `postgis/postgis:16-3.4`, variables GitHub simulées) : E1 à E5 et reprise
du travailleur observés, amorce refusée après le remplacement, conteneur détruit. **Le workflow lui-même n'a pas encore
tourné** : il ne se lance que depuis `main`.
