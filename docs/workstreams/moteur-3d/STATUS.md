# Noyau 3D partagé (moteur-3d) — Statut

Mis à jour : 2026-12-07 (UTC).

## État

**Accepté** pour la décision d’architecture le 3 décembre 2026. L’étape 1 est fusionnée (PR #559) ; aucun code 3D déplacé par cette étape.

## CE-04, Voie B : lot B4 (7.12.2026)

- B4a : `lib/calcul/gestionnaire-ressources.ts` (C05 neutre, générique sur l'identifiant de moteur, catalogue injecté) ; `modules/studio/chargement/gestionnaire-ressources.ts` garde l'API Studio et injecte `moteurs.ts`. TR-EX-032 (`manager-exact.test.ts`) contrôle les deux fichiers.
- B4b : `lib/calcul/manifold.ts` (manifold-3d chargé une fois par page, conversion maillage ↔ manifold, booléens génériques) ; adaptateurs Atelier et Sandbox recomposés sur ce noyau. Garde d'indépendance du Sandbox : `lib/calcul/manifold` admis.
- Preuves locales : typecheck, tests web 2047 verts, `check-module-deps` ; recettes `planche-lots-4-6`, `planche-volume-compose`, `planche-reduire-maillage` vertes avant rebase. OCCT Atelier / Studio non engagé (option B, après B5).

## CE-02 / CE-03, Voie B : lots B2 et B3 (7.12.2026) — fusionnée (#756)

- `apps/web/src/lib/calcul/` (ADR-COMPUTE-01) : `ordonnanceur.ts`, `empreinte.ts`, `transferts.ts` (C01, C04, C11, déplacés tels quels), `enveloppe-worker.ts` et `hote-worker.ts` (C02, sans `STUDIO_TOOL_IDS`), `pool.ts` (cœur de C03 : `executeurGroupe` avec accompagnement injecté ; le singleton de ressources et `TRAITEMENTS_STUDIO` restent dans Studio), `protocole-worker.ts`. Anciens chemins Studio = relais `export *` (imports, essais de caractérisation et registre inchangés).
- Pilote B3 : la réduction de maillage de la Planche Sandbox passe par `HoteWorker` (un hôte par calcul, délai 5 s, arrêt garanti, annulation) au lieu de son Worker ad hoc.

## CE-00 / CE-01, Voie B : lots B0e et B1 (6.12.2026) — fusionnée (#752)

- `ce-00/B0E-SERVEUR-LOCAL.md` (+ `b0e-essais.sh`, sortie brute) : essais du serveur en local, **non qualifiants** (PostgreSQL 16 local, sans conteneurs). Constat principal : API et travailleur terrain arrêtés à la coupure de la base (correctif [PR #751](https://github.com/RachEma-ux/Fadi/pull/751)). Constat séparé des exports : X1 accusé d'écriture perdu (relevé par Dot), X2 aucun plafond de tentatives, X3 transaction ouverte pendant `gdal_translate`.
- `ADR-COMPUTE-01` **Accepté** (coordinateur, mode auto délégué, 6 décembre 2026 à 22 h 06, heure suisse) : vocabulaire des tâches, trois plans d'exécution, dossier neutre `apps/web/src/lib/calcul/`. Règle `frontieres.json` (lib/calcul ↛ modules, routes, lib/api, lib/auth-context, lib/access, lib/moteur-3d ; lib/moteur-3d ↛ lib/calcul), essai dans `scripts/check-frontieres.test.mjs` (43/43).

## CE-00, Voie B : lots B0a à B0c (PR #748, 6.12.2026) — fusionnée

- `ce-00/B0A-INVENTAIRE.md` : C01 à C34 de l'audit Compute V2 vérifiés à `main@743dbb78` (C23 déplacé dans `lib/moteur-3d`), C35 à C48 nouveaux (Workers Planche, documents Atelier, service worker, files, synchro, acquisitions, temps réel, surveillance, purge, commande terrain, prix).
- `ce-00/B0B-GRAPHE-DEPENDANCES.md` et `b0b-graphe.py` (graphe reproductible) ; `ce-00/B0C-ALGORITHMES.md` (doublons relevés : position du soleil, adaptateurs Manifold, clients OCCT).
- Essais B0e (local, non qualifiant) : l'API et le travailleur terrain s'arrêtaient à la coupure de la base ; correctif en PR séparée. Plafond de tentatives des exports et transaction ouverte pendant `gdal_translate` : constats séparés, préalables du B0e qualifié.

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

## Mission Dot, lot 09 (6.12.2026)

- Qualification du réemploi solaire F17 pour Studio versée dans `QUALIFICATION-09-SOLEIL-F17.md` (texte de Dot, #692) : garder l'instant UTC dans le résultat, le fuseau ne sert qu'à présenter l'heure locale. Aucun code Studio, Planche ni export modifié.
- Recette `recette-09-soleil-utc.mts` (SHA-256 215cfec5… vérifié) : 5/5 sous `TZ=UTC` et 5/5 sous `TZ=Africa/Casablanca`, rejouée sur la branche reportée sur `main@3b6d779`.
- Retour définitif du Maroc à GMT le 20.09.2026 (décret 2.26.530, tzdata IANA 2026c) : 6ᵉ cas Node et recette Chromium en CI `apps/web/e2e/moteur3d-soleil-casablanca.mjs` : l'application suit le tzdata du navigateur (décalage = `Intl` à chaque instant), +60 le 19.09, instant UTC conservé, aucune date de changement affirmée. Le Chromium 141 de la CI (base antérieure à 2026c) garde +60 le 21.09 ; la première version de la recette, qui affirmait 0, était rouge (#747, run 47700741631).
