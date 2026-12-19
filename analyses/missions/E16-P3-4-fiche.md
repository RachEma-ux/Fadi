# E-16 · Stabiliser le contrôle GeoData P3-4

Branche `codex/e16-geodata-p3-4`, créée depuis `origin/main@efebe80d8` et rebasée sur `origin/main@45ac0fe8e` après #773. Échéance initiale 7 décembre 2026, 11 h 15 à Zurich. [Diagnostic #772](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7477432146) et [visa du coordinateur](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7477579197).

La recette `apps/web/e2e/geodata.mjs` attendait un état `ok`, puis relisait le DOM. Une nouvelle tuile pouvait ramener la couche à `chargement` entre ces lectures. La recette attend maintenant chaque fin de zoom. Elle masque la couche synthétique avant le dernier zoom et attend la disparition de son ancien état de rendu. Elle la réaffiche au zoom final puis vérifie dans une seule observation l’état `ok` de cette couche et l’absence de couche vide. Le comptage PostGIS `6/6` reste séparé, avec un relevé déclenché par un zoom pendant que la couche est visible et une nouvelle requête au dernier zoom.

Le témoin se lance avec `CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/geodata-p3-4-temoin.mjs`. Il rejoue l’attente et la seconde lecture de l’ancien contrôle, puis exécute la nouvelle observation sur la même transition. La recette associe chaque réponse `/vue` à une requête déclenchée après la publication du zoom visé et dans une emprise différente du zoom immédiatement précédent.

| Id | Tâche | État | Preuve | Date et heure UTC |
| --- | --- | --- | --- | --- |
| P3-4.1 | Confirmer la course sur la recette de main avant correction | fait | Bloc d’origine rejoué sous Chromium avec transition injectée, 5 échecs sur 5 | 2026-12-07 09:19 |
| P3-4.2 | Synchroniser les quatre zooms et observer ensemble le dernier zoom et les états attendus | fait | Recette locale GeoData. Les deux contrôles P3-4 passent, compte de vue `0/6 → 6/6`, deux réponses HTTP 200 et couche `ok` au zoom `5.99` | 2026-12-07 09:47 |
| P3-4.3 | Confirmer le résultat et les cas d’échec du témoin | fait | Chromium. 5/5 transitions, 5/5 états invalides refusés, ancien état et ancienne réponse `/vue` écartés | 2026-12-07 09:38 |
| P3-4.4 | Rejouer le cycle local et préparer la remise à la veille | fait | Builds monorepo/API, typecheck et frontières verts. 8 913 tests exécutés réussis et 39 suites DB-3 non jouées (`TARGET_REQUIRED`). Recette GeoData complète sur PostGIS et Mailpit jetables. 343 contrôles réussis, 0 échec. | 2026-12-07 09:48 |
| P3-4.5 | Consigner la revue, l’intégration et la reprise de PR-S1 | à faire | Codex A et veille, via #692 | 2026-12-07 09:30 |
| P3-4.R1 | Verser au témoin le contraste entre les deux contrôles | fait | Chromium : 5/5 échecs de l’ancienne attente et lecture, 5/5 réussites de l’observation unique | 2026-12-07 09:57 |
| P3-4.R2 | Écarter une réponse du zoom précédent même si la requête démarre pendant le mouvement | fait | Le témoin Chromium compare le début de la requête à la fin du mouvement. La recette réelle confirme les trois HTTP 200 des zooms et celui du zoom final, puis `ok` à `5.99`. | 2026-12-07 10:12 |
| P3-4.R3 | Revalider après le report sur main | fait | 8 913 tests exécutés verts, 39 suites DB-3 non jouées. Builds, typecheck, témoin et intégration verts. Recette GeoData complète sur la base rebasée, 343 contrôles réussis et 0 échec. | 2026-12-07 10:12 |
