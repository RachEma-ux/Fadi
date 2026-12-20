# SU-5 — Historique de la branche `claude/geodata-su5-acquisition`

Heures en heure suisse (CET).

## Origine

Branche créée depuis `claude/geodata-su1-registre-en-base` (`b87a0093`, PR #706 en CI) le 5 décembre 2026. Lu avant
d'écrire : AGENTS.md, CLAUDE.md, `SU-1/` (mission, plan, historique), le code SU-1 (`geodata-model/src/registre/`,
`lib/geodata/registre-sources.ts`, route du diagnostic), `terrain/acquisition.ts`, `distant.ts`, `stockage.ts`,
`import.ts`, `exports.ts` (file `SKIP LOCKED`), `import-auto.ts`, `geodata-reference.ts`, `acces.ts`, `droits.ts`,
`terrain/TER-09.md` (gardes de sortie réseau). La garde de confidentialité de SU-3 (autre branche, non fusionnée) n'est
pas importée : point d'accroche `GardeSortie`.

## Journal

- **18 h 42** — `cf017a16` : modèle pur `plan-acquisition.ts` (25 tests), capacités `preparer-acquisition` /
  `autoriser-acquisition`, migration 0027, `lib/geodata/acquisitions/` (fiches approuvées, plans, travailleur et
  adaptateurs), `acquerir(…, { maxOctets })`, `dejaImporteDepuisFiche`, durée de vie du cache distant (`ttlMs`, test
  ajouté à `distant.test.ts`), `geodata-terrain --acquisitions`, routes ; `acquisitions.test.ts` (14 tests, sans base ni
  réseau).
- **18 h 45 – 18 h 50** — recette locale sur PostgreSQL 16.15 jetable (`/tmp`, port privé, sans PostGIS ; `users`,
  `geodata_espaces`, `geodata_roles`, `geodata_journal`, `geodata_fichiers` recréés d'après `init.sql`, puis 0023, 0024 et
  0027 appliquées sans erreur), script hors dépôt appelant les fonctions de `lib/geodata/acquisitions/` avec un adaptateur
  double (aucun réseau) :
  - registre réel chargé (109 sources, 737 liens) ; source `MA-HCP-RGPH` sans activation : plan **refusé**, motifs
    `source, version, couverture, qualite, droit:consultation, droit:stockage, droit:commercial, droit:telechargement` ;
  - activation refusée sans usage commercial autorisé par la fiche, refusée sur une fiche inconnue (deux refus
    **journalisés**, correction faite pendant la recette : le refus était annulé avec la transaction) ; activation sur
    `lucerne-dtm2024-mnt-1150337` (`version_ref` = empreinte de la fiche) ; deuxième activation 409 ;
    `autorisation_exploitation = true` toujours refusé par le CHECK de SU-1 ;
  - chemin nominal : refusé → réévalué (brouillon admissible) → autorisé → transition sautée 409 → lancé → exécution
    prise par le travailleur → terminé ; provenance `plan.cree → plan.evalue → plan.evaluer → plan.autoriser →
    plan.lancer → execution.demarree → execution.terminee`, adresse **construite depuis la fiche** et empreinte consignées ;
  - panne de l'adaptateur → exécution et plan échoués ; reprise → tentative 2 ; bail expiré simulé → reprise et
    terminée ; tentatives `[1 echouee, 2 terminee]` ; annulation avant la prise → rien n'est exécuté ; plan annulé non
    relançable (409) ;
  - fiche différente de l'activation → motif `version` ; portée privée → `confidentialite, portee`, plan invisible d'un
    autre espace ; activation révoquée → lancement refusé (motif `source`), aucune exécution créée ;
  - CHECK : refus sans motif, durée de cache hors hybride, adresse de provenance sans fiche, activation sans usage
    commercial autorisé — tous refusés.
- **18 h 52** — `fcfefa46` : routes montées, suite DB-3 `routes/geodata-acquisitions.test.ts` (listée dans
  `scripts/check-api-tests-db3.mjs`), onglet Source (`PlansAcquisition.tsx`, client, 38 entrées `en.json`),
  `MISSION.md`, `PLAN.md`.
- **18 h 53 – 19 h 00** — vérifications :
  - `npm run typecheck` (dont `check-module-deps`) : 0 erreur ;
  - `geodata-model` : 41 fichiers, 335 tests réussis ;
  - API (`vitest run`, rapport JSON) : 156 fichiers, **1 280 tests réussis, aucun échec** ; 35 suites refusées par la
    garde DB-3 (`TARGET_REQUIRED`), dont la nouvelle `geodata-acquisitions.test.ts` et `schema-ecart.test.ts` ;
    `check-api-tests-db3.mjs` signale, comme sur la branche de départ, des suites refusées hors liste (environnement local
    sans base attestée), aucune nouvelle à part celle de SU-5 qui est listée ;
  - `sql-interpolation-garde` et `migrations.test.ts` (contrôle BD-2.5 des migrations) réussis dans la suite API ;
  - web : 270 fichiers, 1 965 tests réussis (2 ignorés) ;
  - `node --test` des scripts (continuité, frontières, garde DB-3) : 29 réussis ; `check-continuity` : OK ;
  - `npm run build` : réussi.

## Non exécuté sur ce poste

- Suite DB-3 `geodata-acquisitions.test.ts` et `schema-ecart.test.ts` (base attestée de la CI requise).
- Recette e2e `apps/web/e2e/geodata.mjs` (non étendue à SU-5 ; PostGIS et démon Docker absents) et
  `interface-anglais.mjs` ; contrôle de montée de version des migrations (`scripts/validation/migration-montee-version.mjs`).
- Aucun téléchargement réel : les adaptateurs ont tourné avec des doubles ; l'adaptateur terrain réel n'a pas été exercé
  contre un fournisseur.
| 2026-12-06 | 01 h 25 | Superviseur : SU-3 fusionné (#707) — la garde de sortie des acquisitions passe aussi par `sortieRefusee` (site privé actif dans le contexte de la requête = aucune requête externe) ; test ajouté. Main (après #706, #707) fusionné dans la branche. |
