# LOD-2 · Backlog du témoin P.118

Le [plan](LOD-2-plan-execution.md) relève les preuves sur `main@930a80b3` et les complète avec la matrice LOD-0 revue. Les dates du tableau sont en UTC. La recette intégrée pour P118-01 à P118-12 attend la livraison de PR-S5. [Visa LOD-2](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7483746253)

| ID | Tâche | État | Preuve ou dépendance | Mis à jour |
| --- | --- | --- | --- | --- |
| LOD-2 | Fiche de mission | fait | Commit local `1d065da0` · [mandat](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7476008103) | 2026-12-07 08:22 |
| LOD-2 | Plan et repérage des douze preuves | fait | [Plan](LOD-2-plan-execution.md) · sources à `930a80b3` | 2026-12-07 08:22 |
| P118-01 | Vérifier contour et repère | bloqué | Source S01 à qualifier, CRS hypothétique et fichier privé autorisé attendu pour la preuve réelle | 2026-12-07 08:22 |
| P118-02 | Vérifier la correspondance des six niveaux | à faire | Six niveaux typés dans Atelier, six documents ordonnés dans Studio · datum et reprise P.118 dans Planche à vérifier | 2026-12-07 13:41 |
| P118-03 | Qualifier les épaisseurs de murs et dalles | en cours | Import Atelier rejoué · dalles et épaisseur relevées dans l’import, contours sans épaisseur dans Studio · preuve BET attendue | 2026-12-07 13:41 |
| P118-04 | Tracer les hôtes des ouvertures jusqu’à l’IFC | à faire | Hôtes vérifiés dans l’import Atelier et le convertisseur Studio · continuité IFC et reprise P.118 dans Planche à vérifier | 2026-12-07 13:41 |
| P118-05 | Qualifier escalier principal, trémie et noyau | bloqué | D-LOD-2 sur la sémantique du noyau · noyau natif absent des trois environnements · `core-zone` reste zone ou tracé · occurrence de classe escalier par volée dans un groupe commun vérifiée en Atelier | 2026-12-07 13:41 |
| P118-06 | Vérifier fermeture et volume des espaces | à faire | Pièces et espaces distincts dans Atelier, contours et étiquettes dans Studio · volume 3D de chaque espace à vérifier | 2026-12-07 13:41 |
| P118-07 | Qualifier éléments structurels par discipline | bloqué | Poteaux indicatifs typés dans Atelier et absents de la conversion Studio · modèle structurel du projet non évalué | 2026-12-07 13:41 |
| P118-08 | Vérifier l’alignement architecture–structure | bloqué | Trame synthétique et poteaux typés dans Atelier · repère, modèle structurel et tolérances à qualifier | 2026-12-07 13:41 |
| P118-09 | Rejouer les collisions de la révision cible | en cours | Tests purs verts · [E2E P2 vert à `930a80b3`](https://github.com/RachEma-ux/Fadi/actions/runs/47775986934/job/146483256697) · bilan rejoué sur la révision 1 de la façade (`p118-collisions-revision.test.ts` : 0 collision d'architecture sur 211 baies, 220 murs, 32 escaliers, 6 dalles ; contre-épreuve trémie retirée) · coordination architecture–structure non évaluée (aucune ontologie active sur l'exemple) | 2026-12-25 12:55 |
| P118-10 | Valider plans, coupes et façades coordonnés | à faire | Tests des projections rejoués · recette transversale et revue de vues à faire | 2026-12-07 08:22 |
| P118-11 | Valider l’IFC et documenter la fidélité | à faire | Corpus IFC et `IfcStair` Atelier repérés · `IfcStairFlight` non évalué · classes, édition, coordonnées et lecture tierce à contrôler | 2026-12-07 13:41 |
| P118-12 | Vérifier l’historique au travers des modules | à faire | Recettes Atelier et Studio repérées · séquence sur références communes à jouer | 2026-12-07 08:22 |
| LOD-2/P2 | Requalifier le moteur P2 existant | en cours | Tests purs et [E2E P2 verts sur `930a80b3`](https://github.com/RachEma-ux/Fadi/actions/runs/47775986934/job/146483256697) · cohérence en concurrence et isolation croisée à confirmer | 2026-12-07 09:14 |
| LOD-2/BCF | Auditer le sujet, l’objet, le point de vue et l’import-export | fait | [Audit et écarts](LOD-2-plan-execution.md#audit-bcf) · tests purs et API simulée verts | 2026-12-07 08:22 |
| LOD-2/BCF | Trancher un éventuel lot complémentaire | fait | [LOD-5 ouvert après LOD-2](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7483763365), avec réemploi de `guidIfc` et témoin aller-retour | 2026-12-07 13:37 |
| LOD-2 | Actualiser les cases objet après LOD-0 | fait | [Rapport LOD-0](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7477145566) et [correctif de volée revu](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7482032247) · matrice finale vérifiée par empreinte et cases rapprochées dans le plan | 2026-12-07 13:41 |
| LOD-2 | Visa et préparation de la recette transversale | bloqué | [Visa de la fiche, du plan et du backlog](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7483746253) · livraison de PR-S5, révisions et sources retenues attendues | 2026-12-07 13:41 |
| LOD-2 | Cycle final, FEU VERT, fusion par la veille, préproduction et mémoire | à faire | Preuves par case et journal daté après réalisation autorisée | 2026-12-07 08:22 |
