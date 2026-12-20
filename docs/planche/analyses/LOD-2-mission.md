# Mission LOD-2 · Témoin P.118, coordination P2 et BCF

| Champ | Valeur |
| --- | --- |
| Attribution | Codex D · `codex/lod-2-p118` |
| Base du relevé | `origin/main@930a80b38726b12870f466ba9865d730265a118c` |
| Mandat | [Consigne du chef de mission LOD 300](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7476008103) |
| Échéance | Plan et backlog à 13 h, heure de Zurich, dans #692 |
| Priorité et autorisation | PR-S5 reste prioritaire. Le mandat immédiat porte sur les documents. L’implémentation attend le visa et la livraison de PR-S5. Push et PR au signal de la veille. |

## Objectif et périmètre

Faire de P.118 un témoin d’acceptation commun pour l’architecture, la structure, GeoData, IFC et les documents émis. Requalifier la coordination P2 existante et vérifier les capacités BCF livrées. La matrice LOD-0 de Dot complète les cases relatives aux objets après remise de son rapport.

1. Contour cadastral et système de coordonnées vérifiés.
2. Sous-sol, rez-de-chaussée, mezzanine et trois étages.
3. Épaisseurs de murs et dalles.
4. Portes, fenêtres et baies hébergées.
5. Escalier principal et noyau d’ascenseur.
6. Espaces fermés et volumes.
7. Éléments de structure et discipline.
8. Alignement architecture-structure.
9. Scénarios de collision contrôlés.
10. Plans, coupes et façades coordonnés.
11. Validation IFC et fidélité d’échange documentée.
12. Enregistrer, rouvrir, annuler et rétablir de façon cohérente.

Pour chaque case, relever la preuve existante sur `main` ou le manque. Une preuve sur une fixture synthétique établit le comportement couvert par le test. Une dimension de P.118 doit se retrouver dans `apps/api/src/data/examples/p118-*.json` ou `packages/atelier-model/src/studio/exemples/p118.ts` avec son statut, son unité et son chemin. Une valeur absente se lit « non évalué ».

Rejouer les témoins de `packages/atelier-model/src/coordination.ts`, `docs/atelier/recette-p2.md` et `docs/atelier-cahier-p2.md`. Conserver le moteur P2 existant. Pour BCF, examiner le lien sujet–objet par identifiant stable, le point de vue et l’import-export dans `packages/atelier-model/src/echanges/bcf.ts`, `packages/atelier-model/src/studio/echanges/bcf-observations.ts` et `apps/api/src/lib/studio-observations-bcf.ts`. Soumettre les limites et la décision éventuelle de lot complémentaire au coordinateur.

## Livrables et validation

Le premier commit contient cette fiche. `LOD-2-plan-execution.md` relève les sources, les douze cases, la requalification P2 et l’audit BCF. `LOD-2-backlog.md` suit chaque tâche avec son identifiant, son état, la preuve et sa date ou échéance.

1. Fiche, plan et backlog visés, tâches menées à terme.
2. Maquette visée si une évolution touche l’affichage.
3. Tests et recettes verts. Toute nouvelle recette est inscrite à `ci.yml` et à `E2E_DEFAUT` après accord.
4. FEU VERT de la revue croisée.
5. PR fusionnée par la veille et `main` verte.
6. Préproduction contrôlée.
7. Backlog de mission et mémoire datés.
