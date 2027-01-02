# Base de données : fiabilité et performance — Reprise de session

Mis à jour : 2027-01-02 (UTC).

## Saisies gardées pendant la session (02.01.2027)

- **Implémenté, en PR, non fusionné** : les saisies en cours restent d'un écran à l'autre tant que la session dure, et la déconnexion voulue
  prévient avant de les effacer ([plan](PLAN.md)). Essais et recettes du lot joués en local ; DB-3 et recettes de bout en bout : CI.

## Point de reprise

- Chantier : base-donnees
- Issue : [#384](https://github.com/RachEma-ux/Fadi/issues/384).
- Branche / PR actives : branches locales empilées `docs/base-donnees-plan` → `fix/bd-1-garde-fous` → `feat/bd-2-migrations` → `feat/bd-3-index` → `perf/bd-4-requetes` → `ops/bd-5-6-exploitation-rgpd` → `feat/bd-7-navigateur` → `feat/bd-8-geodata` → `feat/bd-decisions-proprietaire` (non poussées) ; à vérifier sur GitHub.
- Dernier commit vérifié : `b9d9897` pour l'audit ; relever le HEAD de `main` en début de session, ne pas réutiliser un SHA périmé.

## Dernier état vérifié

- Audit terminé (`audit/`), plan établi (`PLAN.md`) ; BD-1 à BD-3 et BD-4 (sauf 4.3 partiel, 4.6, 4.8) implémentés localement ; BD-5 / BD-6 (part dépôt), BD-7 (sauf 7.1, 7.3) et BD-8 (8.1, 8.2, 8.5, 8.4 et 8.7 en partie) aussi (voir `STATUS.md`). `init.sql` est gelé : toute évolution passe par `db/migrations/`.

- BD-7.4, exception après une expiration simple de la session (PR #975) : ce qui n'est pas encore envoyé attend sept jours au plus le retour du même compte (`apps/web/src/lib/mise-de-cote.ts`) ; toute autre fin de session efface tout. Une écriture reste au compte qui l'a commencée (`apps/api/src/middleware/compte-des-envois.ts`). Les six conditions sont au `PLAN.md`.

- BD-7.4, suite (PR #979) : les autres saisies non envoyées (Harmonie, commentaires, demandes, invitations, messages) sont gardées d'un écran à l'autre tant que la session dure (`apps/web/src/lib/saisie-gardee.ts`). Détail au `PLAN.md`.

## Prochaine action

- 2027-01-02, BD-7.4 : PR #975 fusionnée (`cd435b951`). CI de la PR #979, DB-3 comprises, puis fusion. Ses migrations : 0179, 0180, 0185, 0186, 0190, 0196, 0200 et 0201 ; 0196 et 0200 valident les contraintes posées `NOT VALID` avant elles. Une route qui contrôle elle-même le compte affiché utilise `X-Fadi-Compte-Affiche` : `X-Fadi-Compte` est réservé à l'empreinte que la page pose sur chaque écriture.
- 2026-12-21, BD-1.7 précisé (clé MapTiler conservée par compte dans le navigateur, branche `claude/project-thread-oqwwa8`, voir `STATUS.md`) : CI de la PR, fusion, puis constat sur le téléphone du maître d'ouvrage.
- PR #385 : CI verte sur `d68883d` (2026-11-03). Attendre l'acceptation et la fusion par le maître d'ouvrage ; si `main` avance, refusionner et relancer la CI. Après fusion : constater en préproduction `schema_migrations` (0001–0011), `admin.schema_applications` et les catalogues ; BD-0.2 (mesures, dont doublons d'e-mail à la casse près) ; Healthchecks sur le VPS.

## Tests et preuves

- Audit : mesures sur base jetable consignées dans `audit/01-schema-index.md` § 0 et § 4 (requêtes reproductibles).
- BD-1 : tests purs ajoutés (`apply-schema`, `pool-config`, `volumes-gc-planifie`, `purge-stockage-compte`), test DB `atelier-commands` (bascule BD-1.8) à faire tourner en CI ; mesure du `lock_timeout` sur base jetable (STATUS).

## Risques et blocages

- Décisions D-BD-1 à D-BD-12 prises le 2026-11-02 et mises en œuvre (STATUS). À faire par l'administrateur : hébergeur
  S3 suisse, timers de sauvegarde, répétition de la montée PostgreSQL 18 en préproduction, seconde machine du standby.
- Objets S3 orphelins : seul un balayage manuel les retire (planification à décider, RGPD).

- Les coûts de requêtes sont estimés, pas mesurés : BD-0.3 (`pg_stat_statements`) avant BD-4.
- `CREATE INDEX CONCURRENTLY` impossible dans `init.sql` tant que BD-2 n'est pas livré.
- Avant tout déploiement touchant `bascule.ts`, vérifier `to_regclass('public.atelier_store')` en production.
- BD-1.4 : vérifier qu'aucune purge de journal ne passe par `fadi_app` avant les `REVOKE`.

## Arrêt sûr

- Aucune mutation de production sans autorisation. Vérifier le HEAD Git et les tests avant chaque reprise.
