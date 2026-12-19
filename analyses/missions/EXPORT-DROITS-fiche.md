# Lot léger : droits revalidés à la restitution d'un export terrain (fiche courte)

Format « lot léger » (`SRC-BACKLOG.md` §2) : cette fiche tient lieu de plan et de backlog. Exécutant : fil « Inventorier le Compute Engine (CE-00) ». Heures suisses.

- **Origine** : constat de la fiche B6e de Codex B (`82a0aec3`, #692 7475555928), vérifié sur `main` : `GET /terrain/exports/:id/fichier` vérifie le demandeur, l'état prêt et l'échéance, pas les droits de la source. Un export prêt restait téléchargeable jusqu'à 24 h après le retrait d'un droit ou de la source.
- **Décision** : coordinateur, 7.12 8 h 55 : correctif court, mêmes contrôles que `demanderExport`, refus si un droit est retiré ou la source suspendue, un essai ; après la fusion de #753 ; petite PR à part, en tête de file au signal de la veille.
- **But** : à chaque téléchargement, revalider la source (version servie, consultation autorisée) et les usages `export` et `telechargement` ; refus 403 motivé et journalisé.
- **Décision du coordinateur (7.12, 9 h 03)** : une version **remplacée** par une publication plus récente reste restituable (version immuable, droits déclarés inchangés) ; `demanderExport` exige `publie`, la restitution admet `publie` et `remplace`. Une version **retirée**, en quarantaine ou dans tout autre état est refusée (`source_indisponible`).
- **Fichiers** : `apps/api/src/lib/geodata/terrain/services.ts` (`sourceRestituable`), `apps/api/src/routes/geodata/terrain.ts` (route de restitution), `apps/api/src/routes/geodata-terrain-services.test.ts` (essai sur base).
- **Constat (7.12, 13 h 45)** : les droits déclarés d'une version publiée sont figés en base ; en pratique, un téléchargement refusé vient d'une version retirée ou plus servie. La revalidation des usages reste, comme le demande la décision (mêmes contrôles que `demanderExport`), en défense si les règles d'usage changent.
- **Risque** : faible ; une requête de plus par téléchargement ; aucun changement de schéma, aucune migration.

| Id | Tâche | État | Preuve | Mis à jour |
|---|---|---|---|---|
| X4-1 | `sourceRestituable` et revalidation dans la route, refus journalisé | fait | commit de ce lot | 7.12, 9 h 05 |
| X4-2 | Essai sur base : export prêt → 200 ; version remplacée → 200 ; version retirée → 403 `source_indisponible` ; journal (succès, succès, refus). Les droits déclarés d'une version sont figés par le déclencheur `geodata_terrain_version_controle` : un « droit retiré » ne se simule pas par UPDATE (rouge CI de #777 sur 1383e519), seul l'état change | fait (CI seule, DB-3) | `geodata-terrain-services.test.ts` | 7.12, 13 h 45 |
| X4-3 | Typecheck, tests API hors base, build, frontières | fait | typecheck vert ; API hors base 1 347 verts (39 suites sur base = garde DB-3, jouées en CI) ; build et check-module-deps verts | 7.12, 9 h 05 |
| X4-4 | Rebase après la fusion de #753, PR au signal de la veille, CI verte, revue croisée, fusion | en cours : PR #777 ouverte (main 3b599ce1) | https://github.com/RachEma-ux/Fadi/pull/777 | 7.12, 13 h 45 |
