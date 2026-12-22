# État ASP-L11 — Scénarios de site (Sandbox et Dessin)

Mis à jour : 2026-12-22 (UTC).

Une étude Studio 05 enregistrée reçoit, sur demande explicite, un segment physique choisi dans une source Sandbox (00, planche du compte) ou Dessin et modélisation (01, variante d’un projet où le compte a le droit d’export). Le reçu fige la révision de l’étude, le producteur, la source et sa révision de tête, l’auteur de la source, l’identifiant du segment, et le segment dans son repère et son unité natifs. La source n’est jamais écrite.

## Base de données

Migration `0125_studio05_scenarios.sql` : table `studio05_scenarios`, clé étrangère vers `studio05_etudes_versions` (suppression en cascade avec l’étude à la purge du compte), reçu unique sur (étude, révision, producteur, source, incarnation, révision de la source, segment), reçu immuable tant que l’étude existe. L’incarnation est celle de la planche Sandbox : une planche recréée sous le même identifiant est une autre source ; elle est absente pour une source Dessin. L’identifiant de l’auteur est effacé (`NULL`) dans la transaction qui anonymise son compte (`anonymiseAccountIn`), seule modification admise par la garde du reçu ; un reçu créé ensuite ne l’inscrit pas. Le reçu ne porte aucune empreinte, et son unicité ne dépend pas de l’auteur. Le segment est contrôlé par la base (deux points distincts, repère du producteur, mètres, aucune autre clé) et les contraintes sont nommées (`_fk`, `_uq`, `_ck`). Table nouvelle : pas d’index bloquant ni de contrainte sur une table existante ; droits par les privilèges par défaut.

## Routes

- `GET /studio05/api/scenarios/sources/:producteur` et `GET /studio05/api/scenarios/sources/:producteur/:id` : sources accessibles et segments pris en charge (repère, unité).
- `POST /studio05/api/studies/:id/scenarios` : transaction, verrous partagés sur l’étude et la source, contrôle des deux révisions et de l’incarnation de la planche (409), géométrie non prise en charge (422), reçu (201) ou rejeu (200).
- `GET /studio05/api/studies/:id/scenarios` : reçus dont la source reste accessible au compte, droits relus à chaque lecture ; l’identifiant de l’auteur n’est pas renvoyé, seulement sa disponibilité (`auteurDisponible`), que le tableau signale.

Segments pris en charge : arêtes de la racine d’une planche (repère `local-3d`, m) et lignes d’un document `studio-document/1` (repère `local-2d`, m). Les autres géométries et la transformation vers le repère du site restent non évaluées : elles exigent un adaptateur qualifié.

## Interface

Section « Scénarios de site » du panneau Études (onglet Cadrer), pliée par défaut avec un résumé d’une ligne, ouverte seulement pour une révision enregistrée et non modifiée. Lectures et écritures par le client API partagé, sans `useQuery`.

## Vérifications

- Vitest : `apps/api/src/lib/studio05-scenarios.test.ts`, `apps/api/src/routes/analyse-sites-scenarios.test.ts` (pilote PostgreSQL simulé), `ScenariosSite.test.tsx`, `independance.test.ts` étendu.
- PostgreSQL : suite DB-3 `apps/api/src/routes/analyse-sites-scenarios-postgres.test.ts` (verrous partagés de la source Dessin, droit d’export perdu puis rendu, envois simultanés, planche recréée, contraintes, immuabilité, effacement de l’auteur à l’anonymisation de son compte, suppression avec l’étude). Ses cinq scénarios sont passés le 22.12 sur PostgreSQL 16 local par l’application et le rôle `fadi_app` ; la suite elle-même n’a pas encore été jouée : elle attend une CI avec la base attestée. Elle remplace `recette-postgres.sql`.
- TypeScript strict de apps/api et apps/web.
- Chromium : `apps/web/e2e/studio05-scenarios.mjs` à 1 280 px et 390 px, réponses HTTP de recette.
- `schema-ecart.test.ts` et les tests d’intégration de la persistance attendent la même CI (base de test signée).
