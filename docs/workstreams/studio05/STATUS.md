# Studio 05 — STATUS

Mis à jour : 2026-12-08 (UTC).

## État

Les seize lots ont un candidat assemblé ; la première paire est en revue dans la PR #789. J0 et J6 restent ouverts.

## Faits vérifiés

127 tests ciblés passent sur la composition du commit 1337b94f. Les deux suites protégées par DB-3 demandent un runner attesté. La recette QA-21 de L06 utilise deux comptes, Chromium, l’API et une base PostGIS neuve. Quarante-deux écrans Chromium contrôlés sur six formats. Origine, Fin et flèches vérifiées. Voir les bilans de L00 et L01.

## Points ouverts

La comparaison pixel à pixel et les validations sur matériel mobile sont ouvertes. Les journaux de #789 constatent deux refus distincts : le tas Node arrive à sa limite et le stockage des artefacts GitHub Actions est saturé. Aucun déploiement préproduction confirmé.

## Liens de suivi

Issue #788 pour la première paire, #786 pour le plan et #787 pour ses références.

## Préconditions de clôture

Revoir les écarts visuels et la CI du dernier SHA avant de transmettre à la préproduction.
