# Noyau 3D partagé (moteur-3d) — Reprise de session

Mis à jour : 2026-12-07 (UTC).

## Point de reprise

- Chantier : moteur-3d
- Issue : https://github.com/RachEma-ux/Fadi/issues/558
- PR #559 (étape 1) fusionnée ; issue #558 ouverte. Nouvelle issue #682 pour Geospatial Diagram Engine ; vérifier la PR documentaire et les autres branches en cours.
- Dernier commit vérifié : à relever en début de session ; ne pas réutiliser un SHA périmé.

## Checkpoint CE-04, Voie B (7.12.2026)

- PR #756 (B2 + B3) fusionnée le 7.12 (`849aeda5`). B4 rebasée sur ce main, seule dans sa PR (décision du coordinateur : pas de regroupement avec B2 + B3).
- B4a : cycle de vie des moteurs (C05) dans `apps/web/src/lib/calcul/gestionnaire-ressources.ts`, catalogue injecté par l'hôte ; Studio garde `GestionnaireRessources` (même constructeur). B4b : `lib/calcul/manifold.ts`, chargement unique de manifold-3d et booléens génériques composés par les deux Planches.
- Dernière preuve : typecheck, tests web (286 fichiers, 2047 verts), `check-module-deps` verts en local sur `main@849aeda5` + B4.
- Prochaine action : CI verte et relecture, fusion par la veille ; puis B5 (dans #753), OCCT option B en une PR, B6a + b. Aucun gain de performance revendiqué avant B0d.

## Checkpoint CE-02 / CE-03, Voie B (7.12.2026) — fusionné (#756)

- PR #748 (B0a à B0c) et #752 (B0e, B1, ADR-COMPUTE-01 acceptée) fusionnées ; main `a8edb7f0`. PR #751 (robustesse PostgreSQL) fusionnée ; #753 (X1, exports) en file.
- Branche `claude/project-thread-ri1z3y` repartie de `main@a8edb7f0` : B2 (ordonnanceur, empreintes, transferts, enveloppe des messages, hôte de Worker et cœur du groupe de Workers déplacés dans `apps/web/src/lib/calcul/`, relais `export *` aux anciens chemins Studio, câblage Studio injecté) et B3 (protocole côté Worker dans `lib/calcul`, pilote Sandbox « Réduire le maillage » sur l'hôte commun).
- Dernière preuve : typecheck, tests web, build, `check-module-deps` et recettes `planche-reduire-maillage`, `planche-objets-lourds`, `planche-lots-4-6`, `planche-volume-compose` verts en local sur la pile.
- Prochaine action : CI verte et relecture Codex, fusion par la veille ; puis B4 (gestionnaire de ressources C05, Manifold partagé), B5 après #753, OCCT option B en deux PR. Aucun gain de performance revendiqué avant B0d.

## Checkpoint Mission Dot 07 (6.12.2026)

- Branche `claude/project-thread-38ykf3-m07`, [PR #744](https://github.com/RachEma-ux/Fadi/pull/744) : garde analytique GeoData et inventaire des 36 gabarits.
- Dernière preuve : tests geodata-model 438 verts, typecheck vert, frontières conformes (branche reportée sur main).
- Fusionnée le 6.12.2026 (3b6d779) ; les lots Mission Dot suivants (09, 11, 12-13, 14, 17) partent un à un.

## Dernier état vérifié

- ADR-MOTEUR3D-01 « Accepté » le 3 décembre par le maître d’ouvrage ; règle `lib/moteur-3d` dans `frontieres.json` ; dossier `lib/moteur-3d/` pas encore créé
  (il naît à l'étape 2 avec son premier fichier).

## Prochaine action

- La [PR #559](https://github.com/RachEma-ux/Fadi/pull/559) est fusionnée ; vérifier CI et préprod avant toute conclusion de livraison.
- Après fusion de l’étape 1 et accord distinct sur l’étape 2 : déplacer `navigation.ts` dans `apps/web/src/lib/moteur-3d/`, supprimer
  les deux copies, rejouer les tests de navigation et les recettes Atelier / Planche.

Point étape 2 : branche `feat/558-navigation-partagee`, baseline `3527869`. Rejouer les recettes Atelier et Planche
sur le SHA de la PR et contrôler le chargement initial. L’étape 3 garde sa PR et son jalon propres, avec picking/GPU Studio.

## Tests et preuves

- `node scripts/check-module-deps.mjs`, `node --test scripts/check-frontieres.test.mjs`, `node scripts/check-continuity.mjs`.

## Risques et blocages

- Étape 5 (lecteur de scène) touche le cœur de la 3D de l'Atelier : comportement et mesures inchangés exigés.
- Le noyau importé hors d'un fichier chargé à la demande ferait entrer three.js dans le paquet principal.

## Arrêt sûr

- Aucune mutation de production sans autorisation. Vérifier le HEAD Git et les tests avant chaque reprise.

## Priorité Geospatial Diagram Engine — 4 décembre 2026

- Issue mère [#682](https://github.com/RachEma-ux/Fadi/issues/682) : capacité transversale des deux moteurs, extension 8 ; travaux indépendants 2D et audit en parallèle, étapes 2–5 protégées.
- [Spécification Geospatial Diagram Engine V1](GEOSPATIAL-DIAGRAM-ENGINE.md) ; [complément 3D Engine et Compute Engine](3D-ENGINE-ET-COMPUTE-ENGINE.md) ; [mandat Codex](CODEX-MISSION-GEOSPATIAL-DIAGRAM.md).

Reprise P0 : suivre le mandat Codex, vérifier `main` et la PR documentaire liée à l'Issue #682 (numéro de PR à relever), poursuivre audit/contrats indépendants puis implémentation par lots selon autorisations. Baseline de rédaction : `a3504a08c1032f8ba4af80a766beaa0266b6d8c5`. Pas de test de code effectué dans ce lot documentaire.

### Étape 3 — Point de reprise

Branche `feat/558-picking-gpu`, base `ca2b60fd` après #690. Vérifier les recettes Studio avant de préparer l’initialisation commune WebGL2/WebGPU de l’étape 4.

## Incrément 2D des zones GeoData

Reprendre sur feat/682-diagramme-2d, basée sur aa975a4. Consulter AUDIT-8-0.md. Relancer la recette P.118 sur une base locale jetable avec les bornes géographiques déjà présentes dans le dépôt. Voir [l’audit 8.0](AUDIT-8-0.md).

La PR aval #686 ajoute le test clavier du plan dans la recette GeoData. Les quatre tests du modèle passent.

Preuves locales : typecheck, build, quatre tests de géométrie/contrat et recette Chromium P.118 réussis. La recette générale API exige l’attestation de base DB-3. NEXT-READY : relier une composition versionnée et ses couches consultables à la définition de diagramme après validation CE-01.

La proposition CE-01 se trouve dans le complément des deux moteurs. La réouverture d’une composition historique nécessite un arbitrage sur les révisions de zone disponibles ; le démonstrateur utilise la révision active. Le test P.118 peut produire une capture de la figure par la variable OUT.

Reprendre le [volet Mission Dot](MISSION-DOT-FADI.md) au SHA de référence qui y est indiqué. Revérifier #683, #686, #688 et #558, puis poursuivre les sous-lots indépendants autorisés.

## Checkpoint Mission Dot 09 (6.12.2026)

- Branche `claude/project-thread-38ykf3-m09` : qualification du réemploi solaire F17 (documentaire, script de recette synthétique).
- Dernière preuve : recette 5/5 sous TZ=UTC et sous TZ=Africa/Casablanca, branche reportée sur main.
- PR #747 ; retenue par le coordinateur jusqu'à la preuve Chromium du retour du Maroc à GMT (20.09.2026), ajoutée (recette `moteur3d-soleil-casablanca.mjs`, tranche complements).
- Recette corrigée : elle vérifie que l'application suit le tzdata du navigateur (Chromium 141 de la CI antérieur à tzdata 2026c, garde +60 le 21.09) au lieu d'affirmer la date du changement. Suite : rien, attendre la CI et la fusion par la veille.
- Prochaine action : CI verte, fusion par la veille ; lots suivants 11, 12-13, 14, 17 un à un.
