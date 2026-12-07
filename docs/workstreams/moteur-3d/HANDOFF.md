# Noyau 3D partagé (moteur-3d) — Reprise de session

Mis à jour : 2026-12-06 (UTC).

## Point de reprise

- Chantier : moteur-3d
- Issue : https://github.com/RachEma-ux/Fadi/issues/558
- PR #559 (étape 1) fusionnée ; issue #558 ouverte. Nouvelle issue #682 pour Geospatial Diagram Engine ; vérifier la PR documentaire et les autres branches en cours.
- Dernier commit vérifié : à relever en début de session ; ne pas réutiliser un SHA périmé.

## Checkpoint contrats K2 à K5 (6.12.2026)

- Branche `claude/project-thread-38ykf3-studio-k` : contrats K2+K4 puis K3+K5 (patchs de Dot, #692), une seule PR.
- K2 déplacé dans `lib/contrats-projet/` pour respecter la frontière Studio / Sandbox.
- Prochaine action : PR au signal de la veille, CI verte, fusion par la file.

## Checkpoint Mission Dot 07 (6.12.2026)

- Branche `claude/project-thread-38ykf3-m07`, [PR #744](https://github.com/RachEma-ux/Fadi/pull/744) : garde analytique GeoData et inventaire des 36 gabarits.
- Dernière preuve : tests geodata-model 438 verts, typecheck vert, frontières conformes (branche reportée sur main).
- Prochaine action : CI verte et relecture Codex, puis fusion par la veille ; les lots Mission Dot suivants (09, 11, 12-13, 14, 17) partent un à un.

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

## Reprise D2 / S04–P01 (7.12.2026)
- Voir [maquette](MAQUETTE-D2-PORTFOLIO.md) et STATUS. Base exacte `339b0479`, après K2–K5. Dictionnaire EN cumulatif avec D1 ; pas de dépendance de code aux scénarios S03.
- Stockage : `apps/api/src/db/migrations/0042_portfolio_projet.sql` réservé dans #7470121075. Vérifier l'ordre à l'intégration avec les migrations des autres voies ; la version précédente de l'application ignore la table, aucun retour arrière destructif.
- Pour activer des sources : fournir `AutoritePortfolio` portée dossier/projet par les décisions qualifiées, vérifier rôle et accès individuel dans les trois opérations, relire séparément décision et contenu exact, traiter retrait/péremption, refuser sans trace probante. Le montage application prend volontairement l'autorité non qualifiée ; pas de mode de démonstration activable en production.
- `parcours-portfolio.mjs` prouve le fonctionnement produit **sans** autorité : grille, clavier, mobile, auth, refus. `apps/api/scripts/recette-portfolio-fixture.mts` est réservé à la boucle locale et à une base réellement jetable D2 ; seul ce banc injecte l’autorité de synthèse pour qualifier transactions, concurrence, historique et retraits. Son succès ne prouve pas l’existence d'une approbation réelle.
