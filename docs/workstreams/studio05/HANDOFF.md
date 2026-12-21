# Studio 05 — HANDOFF

Mis à jour : 2026-12-21 (UTC).

## Point de reprise

Reprendre la revue des lots ASP-L00 et ASP-L01 dans #788 sur la base 8903e129.

## Dernier état vérifié

La navigation et le cadrage sont exécutés par Chromium. Le scénario de catalogue utilise des réponses HTTP simulées.

## Prochaine action

Exécuter le parcours sur une source autorisée après intégration de la persistance L03.

## Tests et preuves

Voir ASP-L00/STATUS.md, ASP-L01/STATUS.md et apps/web/e2e/studio05-analyse-sites.mjs. ASP-L10 : ASP-L10/HANDOFF.md (routeur non monté, panneau et traductions au fragment d'intégration ; P2 du raccord du panneau consigné) et suite DB-3 apps/api/src/routes/geodata-contraintes-site-postgis.test.ts.

## Risques et blocages

La CI de main est rouge et la parité visuelle complète reste à vérifier.

## Arrêt sûr

Les branches de lots et les références d’origine sont conservées pour relecture.
