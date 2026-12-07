# Mission Design Source — attribution des lots V1 (proposition)

7 décembre 2026, 6 h 50 heure suisse. Plan : `Fadi-Mission-Design-Source-Plan-Implementation-V1.md`. **Statut : validée par le coordinateur le 7 décembre 2026 à 6 h 38 (§5).**

## 1. Tableau d'attribution

| PR | Lots | Auteur | Branche | Mission | Revue croisée | Ordre / échéance proposée (heure suisse) |
|---|---|---|---|---|---|---|
| PR-docs | concept V4.2, plan, attribution, missions | Fil « Planifier le concept Regroupement-Exploration V4.2 » | `claude/project-thread-1p6b3t` | — | Codex (relecteur) | au signal de la veille |
| PR-S0 | SRC-0a + 0b (audit, maquette 8 écrans) | **Dot** | `claude/project-thread-38ykf3-src-0ab` | `analyses/missions/SRC-0ab-mission.md` | Codex C | après le renvoi S21 de 8 h : plan 8 h 30, audit 10 h, maquettes 11 h 30 (V02 et C5 décalés d'environ 2 h 30, à arbitrer) |
| PR-S1 | SRC-0c + 0d + 0e (données, base, API, sélection croisée) | **Codex C** | `codex/src-0cde-donnees-regroupement` | `SRC-0cde-mission.md` | Fil voie B | plan 30 min après PRÊT ; en parallèle de PR-S0 |
| PR-S2 | SRC-1a + 1b + 1c (quatre blocs, trois axes, téléphone) | **Dot** | `claude/project-thread-38ykf3-src-1abc` | `SRC-1abc-mission.md` | Codex A | après porte M et PR-S1 |
| PR-S3 | SRC-2a + 2b + 2c (qualification, fiches) | **Dot** | `claude/project-thread-38ykf3-src-2abc` | `SRC-2abc-mission.md` | Codex A | après fusion PR-S2 |
| PR-S4 | SRC-3a + 3b (territoire, Bloc) | **Codex C** | `codex/src-3ab-territoire-bloc` | `SRC-3ab-mission.md` | Fil cas 4 | base dès PR-S1, interface après PR-S3 ; schéma Bloc = décision du coordinateur |
| PR-S5 | SRC-4a + 4b + SRC-5 (retenues, grille des modes, Carte, Tableau, acquisitions) | **Codex D** | `codex/src-4ab-5-retenues-presentation` | `SRC-4ab-5-mission.md` | Dot | après fusion PR-S3 |
| PR-S6 | SRC-4c (Diagramme, Série, Profil) | **Fil voie B (Compute)** | `claude/project-thread-ri1z3y-src-4c` | `SRC-4c-mission.md` | Codex B | après fusion PR-S5 |
| PR-S6b | SRC-4d (mode 3D) | **Fil voie A (moteur 3D)** | `claude/project-thread-506oj1-src-4d` | `SRC-4d-mission.md` | Codex A | après A10 ; d'ici là mode désactivé avec motif |
| PR-S7 | SRC-6a + 6b (qualification, essais réels) | **Codex E** | `codex/src-6ab-qualification-essais` | `SRC-6ab-mission.md` | Fil voie B | 6a dès PR-S1 ; 6b après PR-S5 |
| PR-S8 | SRC-7 (recette, CI, non-régression) | **Fil intégrateur (patchs de Dot)** | `claude/project-thread-38ykf3-src-7` | `SRC-7-mission.md` | Codex D | en dernier ; seule branche sur `ci.yml` à ce moment |

Le fil intégrateur intègre aussi les patchs de Dot (PR-S0, S2, S3) sur les branches `claude/project-thread-38ykf3-src-*` et ouvre leurs PR au signal de la veille.

## 2. Règles de repli

- Règle « boucle PRÊT » (Roch, 7.12 5 h 42) : une session Codex qui n'a pas posté `PRÊT` à **8 h 30** perd son lot ; le coordinateur le réattribue (proposition : Codex C → Dot après PR-S0 ; Codex D → Dot ; Codex E → fil voie B). Un lot déjà repris n'est pas rendu.
- Un auteur par branche ; un autre regard pour la revue ; la veille fusionne ; au plus 3 PR en CI ; une seule branche à la fois sur `PageGeoData.tsx`, `en.json`, `ci.yml`.

## 3. Consigne commune (à poster dans #692 après validation)

Pour chaque lot : (1) créer la branche indiquée depuis `origin/main` ; (2) premier commit = fichier de mission `analyses/missions/<lot>-mission.md` (copie de celui de la PR-docs) + plan d'exécution `analyses/missions/<lot>-plan-execution.md`, **avant le code** ; (3) poster le plan dans #692 et attendre le visa ; (4) un commit par sous-lot, 2-3 sous-lots par PR, rebase avant `[PR PRÊTE]`.

## 4. Points à trancher par le coordinateur

1. E1 : maquette V4.2 absente du dépôt et du Drive : demander les 8 écrans à Roch, ou accepter la reconstitution par Dot (SRC-0b) avec visa coordinateur.
2. E2 / E3 : liste des natures des 109 références et `matrice-metier.json` absents : les demander à Roch, ou accepter la reconstitution contrôlée (SRC-0c).
3. Priorité de Dot : insérer PR-S0 avant V02 (11 h) et C5 (13 h) ?
4. Codex C reçoit-il la zone SU (SourcePanel) maintenant que SU-1 à SU-7 sont sur main (repli prévu le 6.12) ?

## 5. Décisions du coordinateur (7 décembre 2026, 6 h 38 heure suisse)

- Attribution **validée** telle que proposée, repli de 8 h 30 compris.
- Dot fait PR-S0 en premier (plan 8 h 30) ; V02 et C5 glissent d'autant.
- Codex C prend la zone `SourcePanel` (SU-1 à SU-7 sont sur main ; repli du reste de GeoData dans Codex C).
- E1, E2, E3 : le coordinateur demande à Roch la maquette des 8 écrans, la liste des natures des 109 références et `matrice-metier.json`. **Sans réponse à 8 h**, Dot reconstitue (dans PR-S0) en marquant chaque fichier et chaque valeur « reconstitué » ; chaque valeur est contrôlée contre les comptes du §4.3 du concept ; **rien n'entre en base avant le visa du coordinateur** (Codex C charge 0d/0e seulement après ce visa).
