# Studio 05 — HANDOFF

Mis à jour : 2026-12-22 (UTC).

## Point de reprise

Reprendre la revue des lots ASP-L00 et ASP-L01 dans #788 sur la base 8903e129.

## Dernier état vérifié

La navigation et le cadrage sont exécutés par Chromium. Le scénario de catalogue utilise des réponses HTTP simulées.

## Prochaine action

Importer en préproduction des couches au profil ASP-L08 pour la recette authentifiée. Exécuter le parcours sur une source autorisée après intégration de la persistance L03.

## Tests et preuves

Voir ASP-L00/STATUS.md, ASP-L01/STATUS.md et apps/web/e2e/studio05-analyse-sites.mjs. ASP-L07 : ASP-L07/STATUS.md et apps/web/e2e/studio05-soleil.mjs. ASP-L08 : ASP-L08/STATUS.md et apps/web/e2e/studio05-mobilite.mjs.

## Risques et blocages

La CI de main est rouge et la parité visuelle complète reste à vérifier.

## Arrêt sûr

Les branches de lots et les références d’origine sont conservées pour relecture.
