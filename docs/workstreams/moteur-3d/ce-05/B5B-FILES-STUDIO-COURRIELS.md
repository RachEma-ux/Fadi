# CE-05, Voie B — B5-b : jobs Studio (C32) et file des courriels (C22) sous bail

Mis à jour : 2026-12-20 (UTC). Lot confié par le coordinateur le 20.12 (suite de CE-05 « files PostgreSQL », après les
exports du terrain du lot B5, PR [#753](https://github.com/RachEma-ux/Fadi/pull/753), migration 0040). Plan visé le
20.12 ; décision du coordinateur : **un essai interrompu passe en `echec` « interrompu », sans relance**. Migrations
**0101** (jobs Studio) et **0102** (courriels), numéros confirmés par le fil de la file.

## 1. Modèle de référence (#753, exports du terrain)

| Propriété | Exports du terrain (C18, `geodata/terrain/exports.ts`) |
| --- | --- |
| Prise | Transaction courte, `FOR UPDATE SKIP LOCKED`, bail (`bail_expire_le`) + jeton (`bail_jeton`), `tentatives + 1` |
| Travail | Hors transaction, bail renouvelé par une connexion distincte |
| Issue | Écrite seulement si `bail_jeton` = jeton de la prise |
| Plafond | `TENTATIVES_EXPORT_MAX` prises sans issue → `echec` motivé |
| Reprise | Ligne au bail échu reprise au tour suivant (génération figée) |

## 2. Relevé sur `main@465f026c`

### C32 — jobs serveur Studio (`apps/api/src/lib/studio-jobs.ts`)

- **Pas une file** : l'essai (`essai-commandes`, EX-045) est calculé de façon synchrone dans la requête, **à l'intérieur
  de la transaction** qui tient le verrou d'accès du projet (`lockedAccess` → `verrouillerProjetStudio`), recalcul exact
  OCCT compris (`revaliderBooleensStudio`). Une connexion du pool et le verrou du projet sont tenus pendant tout le
  calcul du noyau.
- L'état `en-calcul` existe au contrat (`StudioJobStatus`) et la surveillance le compte (règle
  `job.en-calcul-persistant`), mais **aucun code ne l'écrit** : la ligne naît `termine` ou `echec`.
- Aucun bail, aucun plafond de prises, aucune reprise.
- **Aucune idempotence** : l'enveloppe porte un `requestId`, mais deux envois identiques créent deux jobs (et deux calculs
  exacts).
- `simulation-migration` (`studio-migrations.ts`) suit le même schéma synchrone ; hors du périmètre de ce lot (calcul
  sans noyau exact, ligne écrite `termine` dans la transaction de la simulation).

### C22 — file des courriels (`apps/api/src/lib/mailer/outbox.ts`)

- Prise en transaction courte (`SKIP LOCKED`), échéance repoussée de 5 minutes (`BAIL_ENVOI_MS`) : **bail sans jeton**.
- L'issue (`sent`, échec) est écrite sous la seule condition `status = 'pending'` : une instance lente revenue après la
  fin de son bail **écrit encore l'issue** alors que le message a été repris ailleurs.
- Les tentatives ne sont comptées **qu'à l'échec** : un envoi qui fait tomber le processus ne compte rien, le message est
  repris **sans fin** (constat X2 de B0e, transposé).
- Envoi « au moins une fois » : un arrêt entre la remise SMTP et l'écriture de l'issue renvoie le message à la fin du bail.

## 3. Écarts et parades

| # | Écart | Parade (ce lot) |
| --- | --- | --- |
| S1 | Calcul exact dans la transaction verrouillée | Prise en transaction courte (droits, tête, rejeu, insertion `en-calcul`), calcul **hors transaction**, issue en transaction courte |
| S2 | `en-calcul` jamais écrit | Le job naît `en-calcul` avec bail et jeton ; la surveillance existante le voit enfin |
| S3 | Pas d'issue gardée | `UPDATE … WHERE status = 'en-calcul' AND bail_jeton = <jeton>` ; bail perdu → issue refusée, job relu |
| S4 | Pas de reprise | `reprendreJobsStudioInterrompus` (boucle `studio_jobs_reprise`, une fois par bail, déclarée à la surveillance) : bail échu → `echec`, motif `interrompu`, sans relance ; `SKIP LOCKED` |
| S5 | Pas de plafond | `PRISES_MAX_ESSAI = 1` : un essai n'est jamais relancé (personne n'attend plus sa réponse) |
| S6 | Pas d'idempotence | Colonne `request_id` ; même `requestId` sur la variante : même contenu et même auteur → job existant rendu **sans recalcul** (même après avance de la tête) ; sinon 409 `request_conflict` (règle des écritures Studio). Pas de course : la prise tient le verrou du projet |
| S7 | Erreur inattendue du noyau | Job inscrit `echec` avec le motif **fixe** `erreur_interne` par le détenteur ; le message brut de l'exception va au seul journal du serveur (`studio_job_erreur_interne`, borné à 300 caractères), jamais dans le résultat du job ; puis erreur 500 comme avant |
| C1 | Issue écrite sans jeton | Colonne `bail_jeton` ; prise = jeton neuf ; issue seulement par le détenteur (`marquerEnvoye`, `marquerEchec`) |
| C2 | Interruptions non comptées | Tentative comptée **à la prise** ; au-delà de `MAX_ATTEMPTS` (3, valeur existante) prises sans issue : `failed`, motif `interrompu`, charge effacée |

Aucune valeur nouvelle : bail des jobs Studio = bail d'envoi des courriels (5 minutes, renouvelé pendant le calcul),
plafond des courriels = `MAX_ATTEMPTS` existant.

## 4. Contrats et compatibilité

- **Contrat HTTP inchangé** : `POST …/essais` reste synchrone et rend `201` avec le job (`termine` ou `echec`). Un rejeu
  concurrent d'un essai encore en calcul rend le job `en-calcul` (statut déjà prévu par `jobStudio`).
- Résultat d'un essai interrompu : `{ schema: "studio-essai/1", baseRevisionId, erreur: { error: "interrompu", message } }`.
- Migrations en expand pur (défauts constants, aucune réécriture, aucun index) :
  - `0101_studio_jobs_bail.sql` : `tentatives`, `bail_expire_le`, `bail_jeton`, `request_id` ;
  - `0102_mail_outbox_bail.sql` : `bail_jeton`.
  - suite de la revue (P2-1) : `0105_studio_jobs_request_unique.concurrent.sql`, index unique partiel
    `studio_jobs (variant_id, kind, request_id) WHERE request_id IS NOT NULL`, posé `CONCURRENTLY` (BD-2) ; une prise
    qui heurte l'index (code 23505, écriture concurrente hors du verrou) est rejouée une fois et rend le job existant
    (`prendreAvecRejeu`). Retour arrière : `DROP INDEX CONCURRENTLY studio_jobs_variante_requete_uq`.
- Retour arrière : l'image précédente ignore les colonnes ; elle n'écrit jamais `en-calcul` (un job laissé `en-calcul`
  par la nouvelle image reste lisible, repris au retour de la nouvelle image). Côté courriels, un message pris par la
  nouvelle image puis repris par l'ancienne peut voir une tentative comptée deux fois (abandon au pire plus tôt).

### Borne connue : calcul synchrone de plus d'un bail

Le bail d'un essai est renouvelé par une minuterie du processus API pendant le calcul. Le recalcul exact est
**synchrone** : tant qu'il occupe le fil du processus, la minuterie ne tourne pas. Un calcul synchrone qui dure plus que
le bail (`BAIL_JOB_STUDIO_MS`, 5 minutes) peut donc voir son bail échoir et être déclaré « interrompu » par la reprise
d'une autre instance (ou de la même, au tour suivant). À la fin du calcul, l'issue est alors **refusée** (le jeton ne
tient plus le bail) et **le résultat est perdu** : le job reste en `echec` « interrompu », et l'utilisateur relance un
nouvel essai (nouveau `requestId`). Ce cas suppose un calcul de plus de 5 minutes sur le fil de l'API ; il est déclaré
ici plutôt que masqué (revue de B5-b, 20.12).

## 5. Preuves

- Tests purs : `studio-jobs-bail.test.ts` (enchaînement, bail perdu, erreur inattendue, renouvellement, rejeu),
  `outbox-traitement.test.ts` (décision de prise), `studio-surveillance-workers.test.ts` (boucle `studio_jobs_reprise`).
- Tests sur base (DB-3) : `studio-jobs-bail.db3.test.ts` (issue, rejeu, conflit, tête avancée, reprise, `SKIP LOCKED`,
  détenteur tardif, rejeu d'un interrompu), `mailer/outbox-bail.db3.test.ts` (jeton, détenteur tardif, échecs et
  abandon, prises interrompues, `SKIP LOCKED`). Ajoutés à la liste fermée `scripts/check-api-tests-db3.mjs`.
- Jouées en local sur PostgreSQL 16 + PostGIS 3.4 jetable (conteneur), base migrée de 0000 à 0102, préparée par
  `scripts/db3/preparer-base-test.mjs` et signée par une **autorité locale enrôlée temporairement, jamais commitée**
  (la garde DB-1/2 vérifie tout le reste comme en CI). La CI DB-3 fait foi.
