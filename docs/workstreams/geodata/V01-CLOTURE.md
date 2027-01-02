# V01 — Validation de la parité ArchiMap / ArchiMap parity validation

**Base / Baseline** : `main@cc22d74c` (20 décembre 2026). Référence d'exigences : [matrice G01](G01-MATRICE-CONFORMITE.tsv) (140 identifiants, audit à `743dbb78`). Lot documentaire et de contrôle : aucun changement de produit, de schéma, de données, de catalogue ni de workflow CI.

Le plan (§4, voie C) demande, pour V01, que chaque exigence soit « recettée ou en blocage qualifié ». La [matrice de clôture](V01-MATRICE-CLOTURE.tsv) reprend les 140 identifiants de G01, dans le même ordre, avec le lot du plan qui les porte, un verdict, une preuve et un constat. **Aucun taux de parité n'est publié.** La parité avec ArchiMap reste **non évaluée** sur toutes les lignes : l'inventaire authentifié d'ArchiMap n'a pas été consulté (porte INT-10). La matrice ne peut donc pas être « close » au sens du plan, et V01 reste ouvert.

## Règle de verdict

- **recettée** : au moins un test du dépôt, joué et vert à `cc22d74c`, asserte l'essentiel de la recette de la ligne. Les limites qui restent sont écrites dans le constat.
- **blocage qualifié** : tous les autres cas, avec un seul motif tiré de la liste fermée ci-dessous. Une preuve citée qui n'a pas été jouée ici est notée comme telle, jamais comme verte.

| Motif | Sens | Lignes |
|---|---|---:|
| `SOURCE_DROIT` | Source, droit ou qualification externe requis (G02, G08, G12, G13, G15, G16, G23, G24 rendent un blocage motivé) | 52 |
| `LOT_NON_LIVRE` | Lot du plan non fusionné sur main : G11, G14, G18, G21, G22 | 28 |
| `REEMPLOI_NON_RACCORDE` | Capacité présente hors GeoData (Planche, Studio, Atelier), raccord non livré | 11 |
| `RECETTE_NAVIGATEUR_NON_JOUEE` | Preuve par recette Chromium (`apps/web/e2e/geodata*.mjs`), non jouée pour ce lot | 6 |
| `RECETTE_BASE_NON_JOUEE` | Preuve par test API sur PostGIS jetable, refusé sans base (`TARGET_REQUIRED`) | 8 |
| `TEST_PROPRE_ABSENT` | Fonction présente, aucun test n'asserte la recette entière | 3 |
| `FONCTION_ABSENTE` | Aucune fonction GeoData identifiée, ou une partie manque (« Partiel » dans le constat) | 7 |
| **Recettées** | A02, A09, A11, A14, B07, B18, B24, C01, C02, C03, C05, C06, D03, D04, D07, K01, T02, T03, T05, V02, X01, X03, X04, X06, X10 | 25 |
| **Total** | | **140** |

Les lignes recettées ne valent pas parité : elles disent seulement que la recette décrite par G01 est assertée par un test vert, à ce SHA ou à celui de la reprise ci-dessous. X01, X03 et X04 sont recettées par le lot E64, à la tête de ce lot.

## Reprise du 25 décembre 2026 : vingt-cinq lignes essayées

Vingt-cinq lignes ont reçu un essai chacune, sur le critère écrit pour elles. Douze passent « recettée » (A09, A14, B07, B18, B24, C01, D07, X10, puis D03, D04, V02 et X06 à l'arrivée de leur fonction). Treize restent en « blocage qualifié », motif `FONCTION_ABSENTE` : leur constat commence par « Partiel », dit ce qui est prouvé et ce qui manque. L'essai d'une ligne partielle affirme l'absence ; il échoue le jour où la fonction arrive, et la ligne est alors à relire.

À la réunion d’E65 et d’E60, les témoins A04 et A05 vérifient le nouveau contrat des formes et de la place des sites. Les deux lignes attendent le résultat sur la base de CI. L01 et L08 suivent aussi les strates et le 3DM d’E65. Le téléchargement reste à vérifier sur la composition, et SKP reste absent. Le bilan du 25 décembre conserve ses résultats historiques.

Essais : `packages/geodata-model/src/archimap.test.ts`, `packages/sandbox-planche-model/src/archimap-fabrication.test.ts`, `apps/api/src/lib/geodata/archimap-glb.test.ts` et la recette `apps/web/e2e/geodata-archimap.mjs`, jouée en local sur un vrai serveur et une base jetable, puis en CI. Une recette ne vaut preuve que si la CI la lance. Les décomptes du tableau des motifs tiennent compte de cette reprise ; le reste de la note décrit toujours `cc22d74c`.

Le même jour, cinq de ces dix-sept lignes passent « recettée » avec le lot « styles et vues de la carte » : C03, C05, C06, K01 et T03. Leur essai d'absence est remplacé par l'essai du critère, et la recette `apps/web/e2e/geodata-styles-vues.mjs` les constate, avec deux comptes, à 1280 et 390 pixels. Douze lignes restent partielles.

## Portes transversales rejouées à `cc22d74c`

| ID | Constat à ce SHA | État |
|---|---|---|
| INT-01 | `independance.test.ts` (web, 13 verts) et `geodata-independance.test.ts` (API, 4 verts), `check-module-deps` vert dans le typecheck. | Recettée |
| INT-02 | `carte/etat-moteur.test.ts` vert (8) ; navigation sans WebGL non rejouée sous Chromium. | Blocage : recette navigateur non jouée |
| INT-03 | `reference-site.test.ts` (6) et coordonnées étiquetées verts ; aucune transformation qualifiée, la conversion reste refusée. | Blocage : source ou qualification externe |
| INT-04 | Analyses G08 à G16 testées en blocage motivé ; aucun étalon scientifique publié. | Blocage : source ou qualification externe |
| INT-05 | Ordonnanceur Studio inchangé, non raccordé à GeoData. | Blocage : réemploi non raccordé |
| INT-06 | Reprise et quotas G03 testés en transport simulé (15 verts) ; pas de base ni de navigateur ici. | Blocage : recette base non jouée |
| INT-07 | G10 place les ancres de contexte (23 verts) ; G14 non livré, pas de mesure de trame. | Blocage : lot non livré |
| INT-08 | Aucune nouvelle mesure de performance GeoData (relève de V03). | Blocage : lot non livré (V03) |
| INT-09 | Recette `geodata-diagramme-p118.mjs` non jouée ; V02 dépend de S04 et P01. | Blocage : recette navigateur non jouée |
| INT-10 | Inventaire ArchiMap authentifié non consulté. | Blocage : source ou droit externe |
| INT-11 | `npm run typecheck` complet vert ; Vitest geodata-model 482/482, web GeoData 318/318, API GeoData 330 verts hors 14 fichiers sur base. CI et préproduction non attestées ici. | Blocage : recette base non jouée |

## Garde

`scripts/validation/v01-matrice.test.mjs`, raccordé à `npm run test:scripts`, refuse : un identifiant ajouté, retiré ou déplacé par rapport à G01 ; un verdict ou un motif hors liste ; une ligne recettée sans test existant, dont la recette n'est pas lancée par la CI (étape éteinte, échec avalé et simple mention refusés), ou que sa recette ne constate pas elle-même (`ligne("<identifiant>", "constat"`) ; un chemin de preuve introuvable ; un pourcentage ; une parité ArchiMap autre que « non évaluée ».

## Suite

Lever les blocages se fait lot par lot, et non dans V01 : livrer G11, G14, G18, G21 et G22 ; jouer les recettes Chromium et les tests sur base de la tête intégrée ; qualifier les sources (G02) ; consulter l'inventaire ArchiMap par accès légitime. V01 sera rejoué ensuite sur la même règle.

Les 48 références sans page de licence ont été reprises le 25 décembre 2026 et les 52 lignes `SOURCE_DROIT` recroisées avec le registre ([E58](source-universelle/E58/QUALIFICATION.md)) : aucun verdict ne change.
**English summary, 25 December 2026.** Twenty-five lines received one check each: eight are now accepted, seventeen stay blocked as partial, with what is proven and what is missing. The summary below describes `cc22d74c`.

**English summary.** V01 re-audits the 140 G01 requirements at `main@cc22d74c`. Five are accepted by a green test that asserts their acceptance check (A02, A11, C02, T02, T05). The other 135 carry exactly one qualified blocker from a closed list: external source or rights, plan lot not merged (G11, G14, G18, G21, G22), reuse not wired, browser or database acceptance not run here, missing dedicated test, or missing function. No parity rate is published. Parity with ArchiMap stays unevaluated because the authenticated inventory was not consulted (INT-10), so V01 remains open. A `node --test` guard wired into `test:scripts` keeps the matrix aligned with G01 and its closed lists.
