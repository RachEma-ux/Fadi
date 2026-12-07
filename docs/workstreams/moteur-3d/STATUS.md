# Noyau 3D partagé (moteur-3d) — Statut

Mis à jour : 2026-12-06 (UTC).

## État

**Accepté** pour la décision d’architecture le 3 décembre 2026. L’étape 1 est fusionnée (PR #559) ; aucun code 3D déplacé par cette étape.

## Contrats K2 à K5 (Dot, #692, 6.12.2026)

- K2 (Atelier/Planche → Studio, métré F11), K3 (Studio → Atelier/Planche), K4 (livrables de modèle vers Parcours) et K5 (études Studio vers Parcours) : contrats en lecture seule, sans route, sans publication ni accès. Notes `CONTRATS-K2-K4.md`, `CONTRATS-K3-K5.md`.
- K2 rangé sous `apps/web/src/lib/contrats-projet/` (et non `modules/studio/`) : frontière AX18/AX19 respectée (`sandbox/independance.test.ts` vert). Tests des quatre contrats verts, branche `claude/project-thread-38ykf3-studio-k` sur `main@50a866b`.

## Mission Dot, lot 07 (PR #744, 6.12.2026)

- `verifierPreuveAnalytique` (geodata-model) refuse sans exception une entrée non typée, incomplète, de nature inconnue ou à preuve mal formée ; zéro reste distinct de l'absence. Tests geodata-model 438 verts sur la branche reportée sur `main@a13d87b`.
- Inventaire de qualification des 36 gabarits versé dans `QUALIFICATION-36-GABARITS.md` (texte de Dot, #692) : inventaire seulement, aucun gabarit déclaré qualifié par cette PR.

## Étape 2 — Navigation partagée, proposée

Baseline `main@3527869`. Les deux copies JavaScript/TypeScript de la navigation ont été comparées à l’octet avant extraction.
Atelier et Sandbox consomment `apps/web/src/lib/moteur-3d/navigation.ts`. Le type est défini dans ce module pur et réexporté
par les entrées UI existantes. Les valeurs par défaut et préférences restent dans leurs hôtes. Le garde Sandbox autorise
ce seul fichier en plus des bibliothèques déjà admises. CAD-07 vérifie C10 à son nouvel emplacement. Les recettes navigateur hôtes et P.118 restent à vérifier en CI.

## Faits vérifiés

- `apps/web/src/modules/atelier/nouveau/navigation.ts` et `apps/web/src/modules/sandbox/navigation.ts` sont identiques
  (100 lignes, `diff` vide sur `main@0510cf7`).
- `three` figure dans `paquetsInterdits` de la règle « modèle pur » (`scripts/frontieres.json`).
- `window.fadiMesures3D` est lu 62 fois dans 5 recettes (`apps/web/e2e/atelier-nouveau.mjs`, `atelier-canevas.mjs`,
  `atelier-complements.mjs`, `parcours-scenario.mjs`, `planche-lot-7.mjs`).
- Règle `lib/moteur-3d` ajoutée à `frontieres.json` et couverte par `scripts/check-frontieres.test.mjs` (preuves dans la PR).

## Points ouverts

- PR #559 fusionnée le 3 décembre 2026 à 17:44 UTC (merge 3423fc05). Déploiement préprod non vérifié.
- Étapes 2 à 6 non engagées.

## Liens de suivi

- Issue : https://github.com/RachEma-ux/Fadi/issues/558
- Branche de tâche : `docs/558-noyau-3d-adr`
- Pull Request : [#559](https://github.com/RachEma-ux/Fadi/pull/559) (étape 1).

## Préconditions de clôture

- Six étapes fusionnées avec CI verte, acceptées par le maître d'ouvrage.
- Documentation et `HANDOFF.md` mis à jour.

## Priorité Geospatial Diagram Engine — 4 décembre 2026

- Issue mère [#682](https://github.com/RachEma-ux/Fadi/issues/682) : capacité transversale des deux moteurs, extension 8 ; travaux indépendants 2D et audit en parallèle, étapes 2–5 protégées.
- [Spécification Geospatial Diagram Engine V1](GEOSPATIAL-DIAGRAM-ENGINE.md) ; [complément 3D Engine et Compute Engine](3D-ENGINE-ET-COMPUTE-ENGINE.md) ; [mandat Codex](CODEX-MISSION-GEOSPATIAL-DIAGRAM.md).

Baseline de préparation : `main@a3504a08`. Issue #682 créée ; spécification, complément moteur et mandat soumis en PR documentaire. Aucun code applicatif ni test exécuté pour ce lot. L'implémentation n'est pas livrée. Confirmer HEAD/CI et approbations avant reprise.

### Étape 3 — Désignation et ressources GPU

La navigation de l’étape 2 est intégrée dans main par #690 (ca2b60fd). L’étape 3 déplace la table triangle–objet et les fonctions GPU avec leurs tests dans `lib/moteur-3d`. Studio garde sa scène incrémentale et appelle les mêmes fonctions. La matrice EX-101 suit les deux primitives à leur nouvel emplacement. Le suivi de la CI et la recette navigateur restent associés à la PR de l’étape 3.

## Incrément 2D des zones GeoData

Implémenté sur branche de travail : aperçu du contour depuis Études, avec référence de zone et révision. Contour P.118 vérifié sur base jetable. Transfert Studio en attente. Voir [l’audit 8.0](AUDIT-8-0.md).

Tests synthétiques du contrat et du tracé : 4 réussis avec Vitest.

Vérifié : recette Chromium P.118 à 390 × 844 sur PostGIS local et sans WebGL, avec la commande du rapport AUDIT-8-0.md. Typecheck et build réussis.

CE-01 : proposition de résolution pour zone, composition, analyse, rendu et export documentée pour revue. L’historique des zones reste à arbitrer.

Point Mission Dot du 5 décembre : audit initial et matrice sur main 3527869, [preuves et limites](MISSION-DOT-FADI.md). Aucun lot d’implémentation n’est déclaré livré par ce document.

## Voie D2 / S04–P01 — tranche de réception privée (7.12.2026)

- Base GitHub vérifiée `339b047936dea5305b4e6d5f5634a92b668643f4` (`-studio-k`), visa #692 / 7469707046. Maquette avant code : [Portfolio](MAQUETTE-D2-PORTFOLIO.md).
- Validation K4/K5 mutualisée dans domain-model, façades Web conservées. Route privée par dossier et volet dans la vue d’ensemble du Parcours, en dehors des 21 étapes. Une version enregistre des références et empreintes immuables, pas une copie des conclusions ou fichiers ; relecture autorisée à chaque consultation. Le registre n’est pas simulé par le produit.
- **Activation des résultats en attente de source métier qualifiée** : les dossiers Studio approuvent un manifeste de publication mais pas l'ensemble dossier + conclusions exactes K5 ; aucun registre K4 de cette portée n’est raccordé. Document, scénario S03, visa d’observation et partage de projet ne constituent pas une décision K4/K5.
- Migration additive `0042_portfolio_projet.sql` réservée par Claude (#692 / 7470121075), séparée de l’autorité métier. Aucun stockage n’est créé opportunément par la route ; sans table ou sans autorité, elle reste non évaluée et aucune écriture n’est acceptée.
