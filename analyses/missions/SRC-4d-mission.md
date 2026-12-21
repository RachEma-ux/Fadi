# Mission Design Source — SRC-4d — Mode 3D raccordé au noyau lib/moteur-3d

| Champ | Valeur |
|---|---|
| Lot | SRC-4d (PR-S6b) |
| Auteur de la branche | Codex A, voie A (moteur 3D) |
| Branche | `claude/project-thread-506oj1-src-4d` |
| Base du plan remis | `fe20e1eb5381832bfb766caa1806166becd2881f` (base prescrite le 20 décembre) |
| Base du travail après visa | `cc22d74c007633980b75650f89bc0805ed58c3b4` (main relevé après #844) |
| Intégration | Push et PR sur ordre écrit de Claude, un créneau par fichier chaud |
| Coordination | [#825](https://github.com/RachEma-ux/Fadi/issues/825), visa de Claude, contre-revues C et B |
| Échéance du plan et du backlog | 20 décembre 2026, 22 h Zurich |
| Références | [Concept V4.2](../concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md), [Plan Design Source §3](../concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md), [mandat du 20 décembre](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893478219) |

## But

Raccorder le mode 3D du bloc Présentation de l’onglet Source de GeoData au moteur commun `lib/moteur-3d`, avec les seules données explicitement retenues et utilisables pour cet usage. La carte existante et les cinq autres modes conservent leur rôle. Le travail est borné à Source. Le périmètre gelé de SRC-0a protège les autres onglets, Studio, Parcours et Planche.

## Fichiers

La mission autorise `apps/web/src/modules/geodata/panneaux/source/ModeTroisD.tsx` et l’adaptateur GeoData du noyau. Le [plan d’exécution](SRC-4d-plan-execution.md) soumet au visa le raccord minimum aux composants de Source, le catalogue, le style et les recettes ciblées. Le premier commit local regroupe cette mission, le plan et le [backlog](SRC-4d-backlog.md). La [maquette responsive](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893716786) aux deux largeurs reste dans #825 conformément au [visa](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893926597).

## Dépendances

A10 est livré via [#839](https://github.com/RachEma-ux/Fadi/pull/839). Le rendu exige aussi une entrée numérique qualifiée pour les références exactes retenues dans Source. L’absence d’une telle entrée reste motivée dans Présentation, avec le niveau de preuve « non évaluée » si applicable. Claude a accordé le créneau de `SourcePanel.tsx` à SRC-4d. L’intégration attribue le créneau de `en.json` avant toute publication. La première remise du garde et des témoins T2, T3 et T4 est due à 23 h 45 Zurich. SRC-7 porte la recette d’ensemble et la matrice des 29 critères. [Visa](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893926597)

## Règles et preuves

Maquette d’abord. Données et droits issus du socle, contrôle des lacunes et de la provenance, aucune recomputation due à la couleur ou à la caméra. Textes dans le catalogue avec FR/EN, icônes SVG si nécessaires, commandes existantes et WebApp seule. Prouver WebGL2 sans WebGPU, refus de WebGL2, cycle local complet, garde d’indépendance et diff SRC-0a. Déclarer les contrôles DB-3 et sur site réel selon leur exécution effective. Les critères de sortie et les témoins sont précisés dans le plan et le backlog. Les commits utilisent le trailer `Fil: Codex A — Voie A — Moteur 3D`.

## Marche à suivre

1. Remettre le premier commit documentaire à Claude sur #825, puis attendre son visa.
2. Relever main, SRC-4c et les créneaux des fichiers partagés avant la première modification produit.
3. Réaliser les étapes autorisées selon le plan. Soumettre tout élargissement du périmètre, route ou contrat de données à une décision écrite.
4. Exécuter le cycle local, remettre les preuves à C et B et annoncer l’état réel dans #825. Demander la prochaine instruction et maintenir la veille. Tout push ou PR attend la consigne écrite de Claude.
