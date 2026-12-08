# Studio 05 — recette de l’assemblage du 8 décembre 2026

Code vérifié : `cee7fd3370f690c675be26a99c75eef255881ebb`. Base : `8903e1296a538d17cfeadc2229ecba6b8803696d`. Node 24.22.3, Chromium 156.0.8078.79. Les 16 missions et leurs plans sont dans les répertoires ASP-L00 à ASP-L15.

| Vérification | Résultat |
|---|---|
| `npm run build` et typecheck API | Compilation web/API et contrôle API réussis, avec `NODE_OPTIONS=--max-old-space-size=4096`. Le build web inclut le contrôle TypeScript. |
| Suites Vitest modifiées exécutables sans cible attestée | 21 suites, 127 tests réussis. Les routes studio05 et geodata-champs avec accès PostgreSQL restent à éprouver avec une cible DB-3 attestée. |
| Chromium sur le build servi | Sept parcours réussis : ouverture sans projet et publication de la révision relue, risques, environnement, mobilité, représentation, récit et terrain. Les réponses HTTP sont simulées. |
| Performance sur le même build | 20 montages et démontages par format. À 1440×1000, entrée p95 123,7 ms ; à 390×844, 128,3 ms. Temps de trame p95 16,8 ms aux deux formats. Une première passe sur serveur de développement pendant compilation avait mesuré 33,3 ms pour un budget de 33 ms. |
| Test natif palettes et études | QA-21 de L06 : deux comptes, API locale et 39 migrations sur PostGIS jetable. Le deuxième compte reçoit 404 pour l’étude du premier. Après reconnexion, l’étude retrouve ses couleurs enregistrées et le compte sa palette privée. Voir ASP-L06/STATUS.md pour l’empreinte de cette composition. |
| Contrôle du dépôt | `git diff --check` et `node scripts/check-continuity.mjs --changed-base origin/main` réussis. |

Les résultats synthétiques ne qualifient pas les données privées d’un projet. J0 et J6 restent ouverts pour les pixels de référence, les validations sur appareil et la recette des données en environnement intégré. L’adoption par Parcours est raccordée ; 00/01, 04 et 06 attendent un contrat d’adoption compatible.

La première paire est dans la [PR de revue #789](https://github.com/RachEma-ux/Fadi/pull/789). Le contrôle de matrice et le dernier contrôle du protocole Studio réussissent. Le [journal du job e2e p2](https://github.com/RachEma-ux/Fadi/actions/runs/48016600025/job/147307042987) signale l’épuisement du tas Node, puis celui du quota de stockage des artefacts. Un contrôle local sur la base de main avec Node 22.15.0 et 3072 Mio de tas passe. Le paramétrage de CI partagé attend décision. Le déploiement en préproduction reste en attente.
