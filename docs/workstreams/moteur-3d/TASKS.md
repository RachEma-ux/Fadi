# Noyau 3D partagé (moteur-3d) — Tâches

## À faire

Manques relevés le 25.12.2026 sur `main@fc211bfcc` ([relevé](CRITERES-ACCEPTATION.md)) ; lots du plan ENGINES-100.

- [x] Rendu et performance : triangles de P.118 expliqués, comparaison avant et après ([DESSIN-P118](ce-07/DESSIN-P118.md)). (E03)
- [x] Budgets approuvés, dessins contrôlés en CI ; réactivité, image et mémoire mesurées ([DESSIN-P118](ce-07/DESSIN-P118.md)). (E26)
- [x] Repères : écart entre parcelle et bâtiment sur points de contrôle. (E07)
- [ ] Repères : relief du site remis à l'Atelier (PLA-015, en relecture), puis à la Planche. (K1-M1, K1-M2)
- [ ] Données : provenance des cartes d'ombre, registre des sources contrôlé en CI, licences et millésimes. (E04, E33, E58)
- [ ] Calcul : documents et images hors du fil principal, travaux repris après un arrêt (PR #955) ; réseau coupé et deux serveurs. (E27)
- [ ] « Recettes P.118 du moteur 3D » (E66) : J5 (visite de P.118 en CI, après la PR #956), J6 (lots partiels des diagrammes), T11 (chaîne complète). ([contenu](CRITERES-ACCEPTATION.md))

## En cours

- [ ] E08 — Relevé des critères ; à cocher une fois sur main.
- [ ] Lots E03, E04, E10 et troisième tête 3D, en local.

## Terminé

- [x] MOTEUR_3D-01 à 06 — Étapes 1 à 6 sur main : décision, navigation, désignation et ressources GPU, création du moteur avec repli
  déclaré, lecteur commun, portage du lecteur de présentation. État par vue : matrice de convergence de [STATUS](STATUS.md).
- [x] GDE-8.0 — Audit des exigences GDE-01 à GDE-14 au code de main, le 25.12.2026. ([audit](AUDIT-8-0.md))

## Bloqué

- Rien n'est bloqué. Reportés après la version 1 par décision : levé de géomètre (Q04) et mesure sur vraie carte graphique (Q11).

## Critères de sortie

- Chaque tâche liée à une preuve, une Issue et une PR si elle modifie le dépôt.
- Étapes 2 à 5 : recettes e2e qui lisent `window.fadiMesures3D` vertes, appels de dessin du projet P.118 inchangés,
  three.js absent du paquet principal.

## Priorité Geospatial Diagram Engine — 4 décembre 2026

- Issue mère [#682](https://github.com/RachEma-ux/Fadi/issues/682) : capacité transversale des deux moteurs, extension 8 ; travaux indépendants 2D et audit en parallèle, étapes 2–5 protégées.
- [Spécification Geospatial Diagram Engine V1](GEOSPATIAL-DIAGRAM-ENGINE.md) ; [complément 3D Engine et Compute Engine](3D-ENGINE-ET-COMPUTE-ENGINE.md) ; [mandat Codex](CODEX-MISSION-GEOSPATIAL-DIAGRAM.md).

- [x] GDE-8.1–8.3 : contrats, calques sémantiques, premier flux 2D et gabarits, sur main (GDE-L01 à L04).
- [ ] GDE-8.4–8.11 : axonométrie, éclaté, styles, catalogue, récit, exports et intégration sur main (GDE-L05 à L12) ; recette P.118 (GDE-L13) avec six lots partiels.

## Incrément 2D des zones GeoData

Suivi 8.3 : contour de zone consultable dans Études. Restent les couches versionnées, composition enregistrée et export autorisé. Voir [l’audit 8.0](AUDIT-8-0.md).

Le plan comprend une barre d’échelle indicative au centre de la projection.

P.118 : vérification du contour S01 effectuée par la recette geodata-diagramme-p118.mjs. Les couches analytiques et le transfert vers Studio restent ouverts.

- [ ] Mission Dot : compléter la caractérisation CE-00 et qualifier les contrats après l’audit initial du [volet de pilotage](MISSION-DOT-FADI.md).
- [x] Voie B, CE-00 : B0a [inventaire C01–C48](ce-00/B0A-INVENTAIRE.md), B0b [graphe](ce-00/B0B-GRAPHE-DEPENDANCES.md), B0c [algorithmes](ce-00/B0C-ALGORITHMES.md) (PR #748, fusionnée).
- [x] Voie B, B0e local ([rapport non qualifiant](ce-00/B0E-SERVEUR-LOCAL.md)) et B1 ([ADR-COMPUTE-01](../../continuity/decisions/ADR-COMPUTE-01.md) accepté, règle de frontière) : PR #752 fusionnée ; B0e joué en préproduction : [série du 1.1.2027](ce-00/B0E-PREPROD-2027-01-01.md), en partie pour le processeur, les entrées-sorties et les quotas.
- [x] Voie B, B2 + B3 (primitives neutres dans `lib/calcul`, pilote Sandbox) : PR #756 fusionnée.
- [x] Voie B, B4 (gestionnaire de ressources C05 neutre, Manifold partagé) : [#770 fusionnée](https://github.com/RachEma-ux/Fadi/pull/770).
- [x] Voie B, B4 OCCT navigateur, tranche 1. Worker commun intégré sur la branche Claude en `4f73913b`. Base de la tranche 2 après report de main en `94b483c0`. [Quittance d’intégration](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877498590)
- [ ] Voie B, B4 OCCT navigateur, tranche 2. Client commun implémenté et contrôlé localement sur `d62a4de3`. Attestation CI et verdict du cycle complet dans #692. [Fiche B4 et preuves](../../../analyses/missions/voie-b-lot-4-mission.md#exécution-et-preuves-de-la-tranche-2) · [Visa client commun](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877432899)
- [x] Voie B, B0d. [Référence Studio P.118](ce-00/B0D-MESURES-REFERENCE.md), avec cinq paires valides sur le banc Cloud. [Intégration B0d](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872856498)
- [x] Voie B, B7a. [Rejeu](ce-07/B7A-PROTOCOLE-P118.md) et [répétabilité](ce-07/B7A-ETAPE-3-REPETABILITE.md) exercés sur le produit `77c9e5a9`. Le report rassemble leurs preuves sur la branche Compute. La recette fonctionnelle de la cible passe 53/53. [Intégration B7a](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874514050) · [Visa du report](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7882399142)
- [ ] Voie B, B8.0 à B8.4 (sauf B8.2b et B8.3b), B9, B3-b, B5-b et index 0105 : sur `claude/project-thread-md3w9j`, à fusionner après #914.
- [ ] Voie B, suite (en local, une PR après l'autre) : B2 + B3 (primitives neutres dans `lib/calcul`, pilote Sandbox), B4 (gestionnaire de ressources C05, Manifold partagé), correctif X1 des exports (après #751), B5 (exports sous bail, plafond, hors transaction), puis OCCT option B en deux PR (Worker commun, client commun) ; option C fermée le 25 décembre 2026, voir plus bas.
- [x] Voie B, économie de Studio 06 : pas de calcul hors du fil. Un scénario compte 61 flux au plus ; le taux de rendement et la valeur actuelle se calculent alors en 0,06 ms (p95 sur 2 000 essais, conteneur local, 25 décembre 2026). À revoir si cette limite change.
- [x] Voie B, OCCT option C (une seule instance pour l'Atelier et Studio) : fermé le 25 décembre 2026, avec la mesure qui le justifie. [Bilan B2 à B6, section 4](ce-07/BILAN-B2-B6-ET-QUALIFICATION.md#4-mesures-du-25-décembre-2026)
- [x] Voie B, bilan B2 à B6 et qualification des données et des appareils : [fiche](ce-07/BILAN-B2-B6-ET-QUALIFICATION.md). Taux de réutilisation des caches mesuré dans le [registre](ce-06/REGISTRE-CACHES.md).
- [x] Voie B, avant B7c : version et empreinte attendues par `studio-mesures-p118.mjs` mises à jour (conversion en version 6) et [référence P.118 refaite](ce-07/B7A-PROTOCOLE-P118.md) le 25 décembre 2026.
- [x] Voie B, Planche : scène de présentation préparée dans un Worker (0,21 à 0,40 s auparavant dans le fil principal sur un projet réel).
